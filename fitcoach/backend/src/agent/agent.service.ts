import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import Anthropic from '@anthropic-ai/sdk';
import { DataSource, In, Repository } from 'typeorm';
import { AgentMessage, Exercise, PlanExercise, Proposal, User } from '../db/entities';
import { serializeExercise } from '../exercises/serialize';
import { availableExercises } from '../plans/generator';
import { PlansService } from '../plans/plans.service';
import { ProfileService } from '../profile/profile.service';
import { ProgressService } from '../progress/progress.service';
import { WorkoutsService } from '../workouts/workouts.service';
import { systemPrompt, TOOLS } from './tools';

const MAX_TOOL_ROUNDS = 8;
const HOURLY_LIMIT = 40; // protects your API bill
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface ProposalOp {
  planExerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  restSeconds: number;
  exerciseId: string | null;
}

const clampInt = (n: unknown, lo: number, hi: number, fallback: number) => {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : fallback;
  return Math.max(lo, Math.min(hi, v));
};

@Injectable()
export class AgentService {
  private readonly log = new Logger('AgentService');
  private client: Anthropic | null = null;
  private readonly calls = new Map<string, number[]>();

  constructor(
    private readonly ds: DataSource,
    @InjectRepository(AgentMessage) private readonly messages: Repository<AgentMessage>,
    @InjectRepository(Proposal) private readonly proposals: Repository<Proposal>,
    @InjectRepository(Exercise) private readonly exercises: Repository<Exercise>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly profile: ProfileService,
    private readonly plans: PlansService,
    private readonly workouts: WorkoutsService,
    private readonly progress: ProgressService,
  ) {}

  private getClient(): Anthropic | null {
    if (!process.env.ANTHROPIC_API_KEY) return null;
    this.client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    return this.client;
  }

  private checkRate(userId: string) {
    const now = Date.now();
    const recent = (this.calls.get(userId) ?? []).filter((t) => now - t < 3_600_000);
    if (recent.length >= HOURLY_LIMIT) {
      throw new HttpException('You have reached the hourly limit for coach messages. Try again a bit later.', 429);
    }
    recent.push(now);
    this.calls.set(userId, recent);
  }

  // ------------------------------------------------------------------ chat

  async chat(userId: string, message: string) {
    this.checkRate(userId);
    const userMsg = await this.messages.save(
      this.messages.create({ userId, role: 'user', content: message.trim(), createdAt: new Date() }),
    );

    const client = this.getClient();
    if (!client) return { message: await this.fallbackReply(userId, userMsg) };

    const user = await this.users.findOneByOrFail({ id: userId });
    const history = (
      await this.messages.find({ where: { userId }, order: { createdAt: 'DESC' }, take: 14 })
    ).reverse();
    const convo = this.toApiMessages(history);
    const proposalIds: string[] = [];
    let reply = '';

    try {
      // The agent loop: the model asks for tools, we run them, send results back, repeat
      // until it answers with plain text.
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const res = await client.messages.create({
          model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
          max_tokens: 1500,
          system: systemPrompt(user.name, new Date().toISOString().slice(0, 10)),
          tools: TOOLS,
          messages: convo,
        });
        convo.push({ role: 'assistant', content: res.content });

        if (res.stop_reason !== 'tool_use') {
          reply = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim();
          break;
        }

        const results: Anthropic.ToolResultBlockParam[] = [];
        for (const block of res.content) {
          if (block.type !== 'tool_use') continue;
          let output: unknown;
          let isError = false;
          try {
            output = await this.runTool(userId, block.name, (block.input ?? {}) as Record<string, any>, proposalIds);
          } catch (e) {
            isError = true;
            output = { error: (e as Error).message };
          }
          results.push({
            type: 'tool_result',
            tool_use_id: block.id,
            content: JSON.stringify(output).slice(0, 14_000),
            is_error: isError,
          });
        }
        convo.push({ role: 'user', content: results });
      }
    } catch (e) {
      this.log.error(`Coach call failed: ${(e as Error).message}`);
      throw new BadGatewayException('The AI coach is unavailable right now. Please try again in a moment.');
    }

    if (!reply) reply = 'I got a bit tangled up on that one. Could you ask me again?';
    const saved = await this.messages.save(
      this.messages.create({
        userId,
        role: 'assistant',
        content: reply,
        proposalIds: proposalIds.join(','),
        createdAt: this.after(userMsg),
      }),
    );
    return { message: (await this.hydrate([saved]))[0] };
  }

  /** A timestamp that is guaranteed to sort after the given message. */
  private after(msg: AgentMessage) {
    return new Date(Math.max(Date.now(), msg.createdAt.getTime() + 1));
  }

  /** Used when no API key is set: still useful, built from the computed progress insights. */
  private async fallbackReply(userId: string, userMsg: AgentMessage) {
    const p = await this.progress.summary(userId, 0);
    const lines = p.insights.map((i) => `- ${i.text}`).join('\n');
    const saved = await this.messages.save(
      this.messages.create({
        userId,
        role: 'assistant',
        content:
          "The AI coach is not switched on yet. Whoever runs this app can enable it by adding an ANTHROPIC_API_KEY to the backend settings.\n\nMeanwhile, here is what your numbers say:\n" +
          lines,
        createdAt: this.after(userMsg),
      }),
    );
    return (await this.hydrate([saved]))[0];
  }

  /** Our stored chat -> the API format (alternating roles, starting with the user). */
  private toApiMessages(history: AgentMessage[]): Anthropic.MessageParam[] {
    const out: { role: 'user' | 'assistant'; content: string | any[] }[] = [];
    for (const m of history) {
      const role = m.role === 'assistant' ? 'assistant' : 'user';
      const last = out[out.length - 1];
      if (last && last.role === role && typeof last.content === 'string') last.content += `\n\n${m.content}`;
      else out.push({ role, content: m.content });
    }
    while (out.length && out[0].role !== 'user') out.shift();
    return out as Anthropic.MessageParam[];
  }

  // ----------------------------------------------------------------- tools

  async runTool(userId: string, name: string, input: Record<string, any>, proposalIds: string[]): Promise<unknown> {
    switch (name) {
      case 'get_profile': {
        const me = await this.profile.getMe(userId);
        return { name: me.user.name, ...me.profile, equipment: me.equipment };
      }
      case 'get_active_plan':
        return this.compactPlan(userId);
      case 'search_exercises':
        return this.searchExercises(userId, input.muscle, input.query);
      case 'get_recent_workouts':
        return this.workouts.recentDetailed(userId, clampInt(input.limit, 1, 10, 5));
      case 'get_progress_summary':
        return this.progress.summary(userId, 0);
      case 'propose_plan_changes':
        return this.propose(userId, input, proposalIds);
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  }

  private async compactPlan(userId: string) {
    const plan = await this.plans.getActiveEntity(userId);
    if (!plan) return { plan: null, note: 'The user has no plan yet.' };
    return {
      name: plan.name,
      goal: plan.goal,
      days: [...plan.days]
        .sort((a, b) => a.position - b.position)
        .map((d) => ({
          day: d.name,
          weekday: WEEKDAYS[d.weekday],
          exercises: [...d.exercises]
            .sort((a, b) => a.position - b.position)
            .map((pe) => ({
              planExerciseId: pe.id,
              name: pe.exercise.name,
              muscle: pe.exercise.muscle,
              unit: pe.exercise.type === 'steady_cardio' ? 'seconds (one block)' : pe.exercise.metric === 'time' ? 'seconds' : 'reps',
              sets: pe.sets,
              repMin: pe.repMin,
              repMax: pe.repMax,
              restSeconds: pe.restSeconds,
            })),
        })),
    };
  }

  private async searchExercises(userId: string, muscle?: string, query?: string) {
    const me = await this.profile.getMe(userId);
    if (!me.profile) return [];
    const pool = availableExercises(await this.exercises.find(), me.equipment, me.profile.experience, me.profile.injuries);
    const q = query?.toLowerCase();
    return pool
      .filter((e) => (!muscle || e.muscle === muscle) && (!q || e.name.toLowerCase().includes(q)))
      .slice(0, 15)
      .map((e) => {
        const s = serializeExercise(e);
        return {
          id: s.id,
          name: s.name,
          muscle: s.muscle,
          equipment: s.equipment,
          difficulty: s.difficulty,
          compound: s.compound,
          unit: e.type === 'steady_cardio' ? 'seconds (one block)' : e.metric === 'time' ? 'seconds' : 'reps',
        };
      });
  }

  /** Validates the model's suggestion, stores it as a pending proposal the user must approve. */
  private async propose(userId: string, input: Record<string, any>, proposalIds: string[]) {
    const summary = String(input.summary ?? '').trim().slice(0, 400);
    const changes: any[] = Array.isArray(input.changes) ? input.changes.slice(0, 12) : [];
    if (!summary || !changes.length) throw new Error('Provide a summary and at least one change.');

    const plan = await this.plans.getActiveEntity(userId);
    if (!plan) throw new Error('The user has no active plan.');
    const me = await this.profile.getMe(userId);
    if (!me.profile) throw new Error('The user has not finished onboarding.');

    const inPlan = new Map<string, { pe: PlanExercise; dayName: string }>();
    for (const d of plan.days) for (const pe of d.exercises) inPlan.set(pe.id, { pe, dayName: d.name });
    const allowed = new Map(
      availableExercises(await this.exercises.find(), me.equipment, me.profile.experience, me.profile.injuries).map((e) => [e.id, e]),
    );

    const fmt = (ex: Exercise, v: { sets: number; repMin: number; repMax: number; restSeconds: number }) => {
      if (ex.type === 'steady_cardio') return `${Math.round(v.repMax / 60)} min`;
      const range = v.repMin === v.repMax ? `${v.repMax}` : `${v.repMin}-${v.repMax}`;
      const unit = ex.metric === 'time' ? 's' : '';
      return `${v.sets} x ${range}${unit}, rest ${v.restSeconds}s`;
    };

    const ops: ProposalOp[] = [];
    const lines: string[] = [];
    for (const c of changes) {
      const hit = inPlan.get(String(c.planExerciseId));
      if (!hit) throw new Error(`Unknown planExerciseId "${c.planExerciseId}". Call get_active_plan to see valid ids.`);
      const { pe, dayName } = hit;
      const ex = pe.exercise;

      let target = ex;
      let exerciseId: string | null = null;
      if (c.swapToExerciseId) {
        const to = allowed.get(String(c.swapToExerciseId));
        if (!to) throw new Error('That exercise is not available for this user. Use search_exercises to get valid ids.');
        if (to.muscle !== ex.muscle) throw new Error(`A swap must train the same muscle (${ex.muscle}).`);
        if (to.metric !== ex.metric || to.type !== ex.type) throw new Error('A swap must use the same kind of measurement (reps vs time).');
        if (to.id !== ex.id) {
          target = to;
          exerciseId = to.id;
        }
      }

      const isTime = ex.metric === 'time';
      const next = {
        sets: clampInt(c.sets, 1, 8, pe.sets),
        repMin: clampInt(c.repMin, isTime ? 5 : 1, isTime ? 7200 : 50, pe.repMin),
        repMax: clampInt(c.repMax, isTime ? 5 : 1, isTime ? 7200 : 50, pe.repMax),
        restSeconds: clampInt(c.restSeconds, 0, 300, pe.restSeconds),
      };
      if (next.repMin > next.repMax) throw new Error('repMin must not be higher than repMax.');

      const before = { sets: pe.sets, repMin: pe.repMin, repMax: pe.repMax, restSeconds: pe.restSeconds };
      const same = JSON.stringify(before) === JSON.stringify(next);
      if (same && !exerciseId) continue; // nothing actually changes

      ops.push({ planExerciseId: pe.id, ...next, exerciseId });
      lines.push(
        exerciseId
          ? `${dayName}: swap ${ex.name} for ${target.name}${same ? '' : ` (${fmt(target, next)})`}`
          : `${dayName}: ${ex.name} ${fmt(ex, before)} -> ${fmt(ex, next)}`,
      );
    }
    if (!ops.length) throw new Error('These changes would not alter the plan.');

    const saved = await this.proposals.save(
      this.proposals.create({ userId, summary, data: JSON.stringify({ ops, lines }), status: 'pending' }),
    );
    proposalIds.push(saved.id);
    return {
      proposalId: saved.id,
      status: 'pending',
      lines,
      note: 'The user now sees a card with Apply and Dismiss buttons. Nothing changes until they tap Apply.',
    };
  }

  // ------------------------------------------------------- proposals (UI)

  async applyProposal(userId: string, id: string) {
    const proposal = await this.proposals.findOneBy({ id, userId });
    if (!proposal) throw new NotFoundException('Proposal not found');
    if (proposal.status !== 'pending') throw new BadRequestException(`This proposal was already ${proposal.status}.`);
    const { ops } = JSON.parse(proposal.data) as { ops: ProposalOp[] };

    await this.ds.transaction(async (m) => {
      for (const op of ops) {
        const pe = await m.findOne(PlanExercise, {
          where: { id: op.planExerciseId },
          relations: { planDay: { plan: true } },
        });
        if (!pe || pe.planDay.plan.userId !== userId || !pe.planDay.plan.active) continue; // plan changed since
        await m.update(PlanExercise, pe.id, {
          sets: op.sets,
          repMin: op.repMin,
          repMax: op.repMax,
          restSeconds: op.restSeconds,
          ...(op.exerciseId ? { exerciseId: op.exerciseId } : {}),
        });
      }
      await m.update(Proposal, proposal.id, { status: 'applied' });
    });
    return this.hydrateProposals([proposal.id]).then((r) => r[0]);
  }

  async dismissProposal(userId: string, id: string) {
    const proposal = await this.proposals.findOneBy({ id, userId });
    if (!proposal) throw new NotFoundException('Proposal not found');
    if (proposal.status === 'pending') await this.proposals.update(proposal.id, { status: 'dismissed' });
    return (await this.hydrateProposals([proposal.id]))[0];
  }

  // -------------------------------------------------------------- history

  async history(userId: string) {
    const rows = (await this.messages.find({ where: { userId }, order: { createdAt: 'DESC' }, take: 60 })).reverse();
    return this.hydrate(rows);
  }

  async clear(userId: string) {
    await this.messages.delete({ userId });
    return { ok: true };
  }

  private async hydrateProposals(ids: string[]) {
    if (!ids.length) return [];
    const rows = await this.proposals.findBy({ id: In(ids) });
    return ids
      .map((id) => rows.find((r) => r.id === id))
      .filter((r): r is Proposal => !!r)
      .map((r) => ({
        id: r.id,
        summary: r.summary,
        status: r.status,
        lines: (JSON.parse(r.data) as { lines: string[] }).lines,
      }));
  }

  private async hydrate(rows: AgentMessage[]) {
    const all = [...new Set(rows.flatMap((r) => (r.proposalIds ? r.proposalIds.split(',') : [])))];
    const byId = new Map((await this.hydrateProposals(all)).map((p) => [p.id, p]));
    return rows.map((r) => ({
      id: r.id,
      role: r.role as 'user' | 'assistant',
      content: r.content,
      createdAt: r.createdAt,
      proposals: (r.proposalIds ? r.proposalIds.split(',') : []).map((id) => byId.get(id)).filter(Boolean),
    }));
  }
}
