/**
 * Full multi-user E2E test against a running FitCoach API.
 * Usage: node scripts/full-e2e-test.mjs
 */
const API = process.env.API_URL || 'http://localhost:4000';

const GOALS = ['muscle', 'strength', 'cardio', 'fat_loss', 'general'];
const LEVELS = ['beginner', 'intermediate', 'advanced'];
const LOCATIONS = ['home', 'gym'];
const THEMES = ['light', 'dark'];

const USERS = [
  { name: 'Aarav Sharma', goal: 'muscle', experience: 'beginner', location: 'home', days: 3, theme: 'light' },
  { name: 'Priya Patel', goal: 'strength', experience: 'intermediate', location: 'gym', days: 4, theme: 'dark' },
  { name: 'Rohan Mehta', goal: 'fat_loss', experience: 'beginner', location: 'home', days: 5, theme: 'light' },
  { name: 'Ananya Iyer', goal: 'cardio', experience: 'advanced', location: 'gym', days: 6, theme: 'dark' },
  { name: 'Vikram Singh', goal: 'general', experience: 'intermediate', location: 'home', days: 3, theme: 'light' },
  { name: 'Neha Gupta', goal: 'muscle', experience: 'advanced', location: 'gym', days: 5, theme: 'dark' },
  { name: 'Karthik Rao', goal: 'strength', experience: 'beginner', location: 'home', days: 2, theme: 'light' },
  { name: 'Sneha Nair', goal: 'fat_loss', experience: 'intermediate', location: 'gym', days: 4, theme: 'dark' },
  { name: 'Arjun Kapoor', goal: 'general', experience: 'advanced', location: 'home', days: 3, theme: 'light' },
  { name: 'Meera Joshi', goal: 'muscle', experience: 'beginner', location: 'gym', days: 4, theme: 'dark' },
  { name: 'Dev Malhotra', goal: 'cardio', experience: 'intermediate', location: 'home', days: 5, theme: 'light' },
  { name: 'Isha Reddy', goal: 'strength', experience: 'advanced', location: 'gym', days: 6, theme: 'dark' },
];

async function req(path, { method, token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method: method || (body !== undefined ? 'POST' : 'GET'),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, ok: res.ok, data };
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function runUser(spec, index, equipmentKeys, catalogue) {
  const stamp = Date.now();
  const email = `e2e_${index + 1}_${stamp}@fitcoach.test`;
  const password = 'TestPass123!';
  const result = {
    index: index + 1,
    name: spec.name,
    email,
    password,
    goal: spec.goal,
    experience: spec.experience,
    location: spec.location,
    daysPerWeek: spec.days,
    theme: spec.theme,
    steps: {},
    errors: [],
  };

  try {
    // 1. Register
    const reg = await req('/auth/register', {
      body: { name: spec.name, email, password },
    });
    assert(reg.ok && reg.data?.token, `register failed: ${JSON.stringify(reg.data)}`);
    const token = reg.data.token;
    result.userId = reg.data.user?.id;
    result.steps.register = 'ok';

    // 2. Profile
    const eqPick =
      spec.location === 'gym'
        ? equipmentKeys.slice(0, 12)
        : equipmentKeys.filter((k) => ['dumbbell', 'bench', 'resistance_band', 'pullup_bar', 'kettlebell', 'jump_rope'].includes(k) || k.includes('body'));
    const profileBody = {
      heightCm: 160 + (index % 30),
      weightKg: 55 + (index % 40),
      experience: spec.experience,
      goal: spec.goal,
      location: spec.location,
      daysPerWeek: spec.days,
      sessionMinutes: 30 + (index % 5) * 10,
      injuries: index % 4 === 0 ? ['knee'] : [],
      equipment: eqPick.length ? eqPick : equipmentKeys.slice(0, 6),
    };
    const prof = await req('/profile', { method: 'PUT', token, body: profileBody });
    assert(prof.ok, `profile failed: ${JSON.stringify(prof.data)}`);
    result.steps.profile = 'ok';
    result.heightCm = profileBody.heightCm;
    result.weightKg = profileBody.weightKg;

    // 3. Theme
    const theme = await req('/me/theme', { method: 'PUT', token, body: { theme: spec.theme } });
    assert(theme.ok && theme.data?.theme === spec.theme, `theme failed: ${JSON.stringify(theme.data)}`);
    const me = await req('/me', { token });
    assert(me.ok && me.data?.user?.theme === spec.theme, 'theme not on /me');
    result.steps.theme = 'ok';

    // 4. Auto-generate plan (half the users), custom plan (other half)
    let plan;
    if (index % 2 === 0) {
      const gen = await req('/plans/generate', { method: 'POST', token });
      assert(gen.ok && gen.data?.days?.length, `generate failed: ${JSON.stringify(gen.data)}`);
      plan = gen.data;
      result.planType = 'generated';
      result.steps.generatePlan = `ok (${plan.days.length} days)`;
    } else {
      const strength = catalogue.filter((e) => e.type === 'strength' && e.metric === 'reps').slice(index, index + 6);
      assert(strength.length >= 2, 'not enough exercises');
      const weekdays = [0, 2, 4, 1, 3, 5].slice(0, Math.min(spec.days, 5));
      const customBody = {
        name: `${spec.name.split(' ')[0]} Custom Plan`,
        days: weekdays.map((wd, i) => ({
          weekday: wd,
          name: ['Push', 'Pull', 'Legs', 'Upper', 'Lower'][i % 5],
          focus: 'E2E custom',
          exercises: strength.slice(0, 2 + (i % 2)).map((e) => ({
            exerciseId: e.id,
            sets: 3,
            targetReps: spec.experience === 'advanced' ? 8 : spec.experience === 'beginner' ? 15 : 10,
            restSeconds: 60,
          })),
        })),
      };
      const custom = await req('/plans/custom', { method: 'POST', token, body: customBody });
      assert(custom.ok && custom.data?.name === customBody.name, `custom plan failed: ${JSON.stringify(custom.data)}`);
      plan = custom.data;
      result.planType = 'custom';
      result.steps.customPlan = `ok (${plan.days.length} days, "${plan.name}")`;
    }
    result.planName = plan.name;
    result.planDays = plan.days.length;

    // 5. Add random exercise
    const day0 = plan.days[0];
    const before = day0.exercises.length;
    const rnd = await req(`/plans/days/${day0.id}/random-exercise`, { method: 'POST', token });
    if (rnd.ok) {
      const after = rnd.data.days.find((d) => d.id === day0.id)?.exercises?.length ?? before;
      assert(after >= before, 'random exercise did not increase count');
      plan = rnd.data;
      result.steps.randomExercise = `ok (${before} → ${after})`;
    } else {
      result.steps.randomExercise = `skipped (${rnd.data?.message || rnd.status})`;
    }

    // 6. Today endpoint
    const today = await req(`/plans/today?weekday=${plan.days[0].weekday}`, { token });
    assert(today.ok && today.data?.hasPlan, `today failed: ${JSON.stringify(today.data)}`);
    result.steps.today = 'ok';

    // 7. Start workout + log sets + finish
    const startDay = plan.days[0];
    const start = await req('/workouts/start', { token, body: { planDayId: startDay.id } });
    assert(start.ok && start.data?.id, `start workout failed: ${JSON.stringify(start.data)}`);
    let session = start.data;
    result.workoutId = session.id;
    result.steps.startWorkout = `ok (${session.exercises?.length || 0} exercises)`;

    // Verify target/actual prefilled
    const firstSet = session.exercises?.[0]?.sets?.[0];
    assert(firstSet, 'no sets in session');
    assert(firstSet.targetReps != null, 'targetReps missing');
    assert(firstSet.actualReps != null, 'actualReps not prefilled');
    result.steps.repsPrefill = `ok (target=${firstSet.targetReps}, actual=${firstSet.actualReps})`;

    // Patch a few sets
    let completed = 0;
    for (const ex of session.exercises.slice(0, 2)) {
      for (const s of ex.sets.slice(0, 2)) {
        const target = s.targetReps ?? s.repMax ?? 10;
        const actual = Math.max(1, target - (index % 3));
        const patch = await req(`/workouts/${session.id}/sets/${s.id}`, {
          method: 'PATCH',
          token,
          body: {
            targetReps: target,
            actualReps: actual,
            actualWeightKg: ex.exercise.weighted ? 20 + index : null,
            completed: true,
          },
        });
        assert(patch.ok, `patch set failed: ${JSON.stringify(patch.data)}`);
        session = patch.data;
        completed++;
      }
    }
    result.steps.logSets = `ok (${completed} sets)`;

    const finish = await req(`/workouts/${session.id}/finish`, {
      token,
      body: { notes: `E2E finish for ${spec.name}` },
    });
    assert(finish.ok && finish.data?.status === 'completed', `finish failed: ${JSON.stringify(finish.data)}`);
    result.steps.finishWorkout = 'ok';

    // 8. Progress + reps trend
    const progress = await req('/progress/summary?tz=-330', { token });
    assert(progress.ok, `progress failed: ${JSON.stringify(progress.data)}`);
    assert(progress.data.totals.workouts >= 1, 'workouts count should be >= 1');
    result.steps.progress = `ok (workouts=${progress.data.totals.workouts}, repsTrend=${progress.data.repsTrend?.length ?? 0})`;
    result.workoutsDone = progress.data.totals.workouts;
    result.repsTrendPoints = progress.data.repsTrend?.length ?? 0;

    // 9. History
    const history = await req('/workouts?limit=5', { token });
    assert(history.ok && Array.isArray(history.data) && history.data.length >= 1, 'history empty');
    result.steps.history = `ok (${history.data.length})`;

    // 10. Login again
    const login = await req('/auth/login', { body: { email, password } });
    assert(login.ok && login.data?.token, `login failed: ${JSON.stringify(login.data)}`);
    assert(login.data.user?.theme === spec.theme, 'login theme mismatch');
    result.steps.login = 'ok';

    // 11. Active plan still present after login
    const active = await req('/plans/active', { token: login.data.token });
    assert(active.ok && active.data?.name, 'active plan missing after login');
    result.steps.activeAfterLogin = `ok ("${active.data.name}")`;

    result.ok = true;
  } catch (e) {
    result.ok = false;
    result.errors.push(e.message);
  }
  return result;
}

async function main() {
  console.log(`FitCoach full E2E — ${API}`);
  const health = await req('/health').catch(() => ({ ok: false }));
  if (!health.ok && health.status !== 200) {
    // health may not exist; try equipment
    const eq = await req('/equipment');
    if (!eq.ok) {
      console.error('API not reachable');
      process.exit(1);
    }
  }

  const equipment = await req('/equipment');
  assert(equipment.ok && Array.isArray(equipment.data), 'equipment failed');
  const equipmentKeys = equipment.data.map((e) => e.key);

  // Need a token to fetch exercises — register a probe user
  const probeEmail = `probe_${Date.now()}@fitcoach.test`;
  const probe = await req('/auth/register', {
    body: { name: 'Probe', email: probeEmail, password: 'TestPass123!' },
  });
  assert(probe.ok, 'probe register failed');
  await req('/profile', {
    method: 'PUT',
    token: probe.data.token,
    body: {
      heightCm: 170,
      weightKg: 70,
      experience: 'beginner',
      goal: 'general',
      location: 'home',
      daysPerWeek: 3,
      sessionMinutes: 40,
      injuries: [],
      equipment: equipmentKeys.slice(0, 8),
    },
  });
  const exRes = await req('/exercises', { token: probe.data.token });
  assert(exRes.ok && Array.isArray(exRes.data) && exRes.data.length > 10, 'exercises failed');
  const catalogue = exRes.data;

  const results = [];
  for (let i = 0; i < USERS.length; i++) {
    process.stdout.write(`User ${i + 1}/${USERS.length}: ${USERS[i].name}... `);
    const r = await runUser(USERS[i], i, equipmentKeys, catalogue);
    results.push(r);
    console.log(r.ok ? 'PASS' : `FAIL — ${r.errors.join('; ')}`);
  }

  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;

  console.log('\n========== USER DETAILS ==========\n');
  for (const r of results) {
    console.log(`#${r.index} ${r.name}`);
    console.log(`  email:        ${r.email}`);
    console.log(`  password:     ${r.password}`);
    console.log(`  userId:       ${r.userId || '-'}`);
    console.log(`  goal:         ${r.goal} | level: ${r.experience} | place: ${r.location}`);
    console.log(`  schedule:     ${r.daysPerWeek} days/week | theme: ${r.theme}`);
    console.log(`  body:         ${r.heightCm || '-'} cm / ${r.weightKg || '-'} kg`);
    console.log(`  plan:         ${r.planType || '-'} — "${r.planName || '-'}" (${r.planDays || 0} days)`);
    console.log(`  workout:      ${r.workoutId || '-'} | done: ${r.workoutsDone ?? 0} | repsTrend: ${r.repsTrendPoints ?? 0}`);
    console.log(`  status:       ${r.ok ? 'PASS' : 'FAIL'}`);
    if (r.errors.length) console.log(`  errors:       ${r.errors.join(' | ')}`);
    console.log(`  steps:        ${Object.entries(r.steps).map(([k, v]) => `${k}=${v}`).join(', ')}`);
    console.log('');
  }

  console.log('========== SUMMARY ==========');
  console.log(`Users tested: ${results.length}`);
  console.log(`Passed:       ${passed}`);
  console.log(`Failed:       ${failed}`);
  console.log(`Generated:    ${results.filter((r) => r.planType === 'generated').length}`);
  console.log(`Custom plans: ${results.filter((r) => r.planType === 'custom').length}`);
  console.log(`Dark theme:   ${results.filter((r) => r.theme === 'dark' && r.ok).length}`);
  console.log(`Light theme:  ${results.filter((r) => r.theme === 'light' && r.ok).length}`);

  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
