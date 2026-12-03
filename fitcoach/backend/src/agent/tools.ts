import type Anthropic from '@anthropic-ai/sdk';

/**
 * The agent's "hands". Each tool is a plain backend function the model can ask us to run.
 * The model never touches the database directly, and the user id always comes from the
 * signed-in session on the server (never from the model's input).
 */
export const TOOLS: Anthropic.Tool[] = [
  {
    name: 'get_profile',
    description:
      "Get the user's profile: goal, experience level, days per week, session length, home or gym, equipment, injuries, height and weight.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'get_active_plan',
    description:
      "Get the user's current weekly workout plan. Every exercise has a planExerciseId you must use when proposing changes.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'search_exercises',
    description:
      "Find exercises this user can actually do (their equipment, experience level and injuries are already applied). Use it to find alternatives before proposing a swap.",
    input_schema: {
      type: 'object',
      properties: {
        muscle: {
          type: 'string',
          enum: ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'core', 'cardio'],
        },
        query: { type: 'string', description: 'Part of an exercise name, e.g. "press"' },
      },
    },
  },
  {
    name: 'get_recent_workouts',
    description:
      'Get the most recent completed workouts with every set: planned reps, actual reps/seconds, weight in kg, and actual vs planned rest in seconds.',
    input_schema: {
      type: 'object',
      properties: { limit: { type: 'integer', minimum: 1, maximum: 10, description: 'How many workouts (default 5)' } },
    },
  },
  {
    name: 'get_progress_summary',
    description:
      'Get computed progress numbers: workouts per week, weekly volume (kg), set completion %, average rest time, personal records (estimated 1RM), week streak and this week\'s adherence.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'propose_plan_changes',
    description:
      'Propose changes to the plan: change sets, reps, rest, or swap an exercise for another one that trains the same muscle. The user sees a card and must tap Apply; nothing changes before that.',
    input_schema: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'One or two sentences on what changes and why' },
        changes: {
          type: 'array',
          minItems: 1,
          maxItems: 12,
          items: {
            type: 'object',
            properties: {
              planExerciseId: { type: 'string', description: 'From get_active_plan' },
              sets: { type: 'integer', minimum: 1, maximum: 8 },
              repMin: { type: 'integer', description: 'Reps (seconds for timed exercises)' },
              repMax: { type: 'integer', description: 'Reps (seconds for timed exercises)' },
              restSeconds: { type: 'integer', minimum: 0, maximum: 300 },
              swapToExerciseId: { type: 'string', description: 'From search_exercises, must train the same muscle' },
            },
            required: ['planExerciseId'],
          },
        },
      },
      required: ['summary', 'changes'],
    },
  },
];

export function systemPrompt(name: string, today: string): string {
  return `You are FitCoach, a friendly and practical personal trainer inside a fitness app. You are talking with ${name}. Today is ${today}.

Your job: review their training, answer questions, and adjust their plan.

How to work:
- Base advice on real data. Before talking about their plan or progress, call get_profile, get_active_plan, get_progress_summary or get_recent_workouts. Never invent numbers.
- To change the plan, first look at it (get_active_plan), use search_exercises when you need alternatives, then call propose_plan_changes. Nothing changes until the user taps Apply on the proposal card, so ask them to review and apply it. Never say the plan has already changed.
- Only suggest exercises that search_exercises returns. They already respect the user's equipment, experience level and injuries.
- Keep progression gradual: add one or two reps, or a small weight step, at a time. Reduce volume if the user is skipping sets.
- Rest time is measured automatically between sets. Compare actual vs planned rest when it matters.
- You are not a doctor. For pain, injury, dizziness or medical conditions, advise stopping the exercise and seeing a doctor or physiotherapist. Do not prescribe diets or supplements.

Style: warm, brief, specific. Plain text only. Use short paragraphs and simple "- " bullet lists. No headings, no tables, no bold. Use kg and metric units. Ask at most one question at a time.`;
}
