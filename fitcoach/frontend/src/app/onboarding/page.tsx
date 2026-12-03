'use client';

import { Activity, ArrowLeft, Building2, Dumbbell, Flame, HeartPulse, House, Zap } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type ReactNode } from 'react';
import { Logo } from '@/components/Logo';
import { RequireAuth } from '@/components/RequireAuth';
import { Button, Chip, Field, inputClass, Notice, ProgressBar, Segmented, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import {
  CATEGORY_LABEL,
  cmToFtIn,
  ftInToCm,
  goalTitle,
  GOALS,
  INJURY_AREAS,
  kgToLb,
  lbToKg,
} from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import type { EquipmentItem, Experience, Goal, Me } from '@/lib/types';

interface Form {
  name: string;
  age: string;
  gender: '' | 'male' | 'female' | 'other';
  heightUnit: 'cm' | 'ft';
  heightCm: string;
  heightFt: string;
  heightIn: string;
  weightUnit: 'kg' | 'lb';
  weight: string;
  goal: Goal | '';
  experience: Experience | '';
  days: number;
  minutes: number;
  location: '' | 'home' | 'gym';
  equipment: string[];
  injuries: string[];
}

const STEPS = ['About you', 'Your goal', 'Your schedule', 'Where you train', 'Equipment', 'Review'];

const GOAL_ICONS: Record<Goal, typeof Dumbbell> = {
  muscle: Dumbbell,
  strength: Zap,
  cardio: HeartPulse,
  fat_loss: Flame,
  general: Activity,
};

const LEVELS: { key: Experience; title: string; blurb: string }[] = [
  { key: 'beginner', title: 'Beginner', blurb: 'New to training, or coming back after a long break' },
  { key: 'intermediate', title: 'Intermediate', blurb: 'Training regularly for the past 6 months or more' },
  { key: 'advanced', title: 'Advanced', blurb: 'Years of consistent, structured training' },
];

function initialForm(me: Me | null): Form {
  const p = me?.profile;
  return {
    name: me?.user.name ?? '',
    age: p?.age ? String(p.age) : '',
    gender: (p?.gender as Form['gender']) ?? '',
    heightUnit: 'cm',
    heightCm: p ? String(Math.round(p.heightCm)) : '',
    heightFt: '',
    heightIn: '',
    weightUnit: 'kg',
    weight: p ? String(Math.round(p.weightKg * 10) / 10) : '',
    goal: p?.goal ?? '',
    experience: p?.experience ?? '',
    days: p?.daysPerWeek ?? 3,
    minutes: p?.sessionMinutes ?? 45,
    location: p?.location ?? '',
    equipment: me?.equipment ?? [],
    injuries: p?.injuries ?? [],
  };
}

function readHeight(f: Form): number | null {
  const cm =
    f.heightUnit === 'cm' ? parseFloat(f.heightCm) : ftInToCm(parseFloat(f.heightFt || '0'), parseFloat(f.heightIn || '0'));
  return Number.isFinite(cm) && cm >= 100 && cm <= 250 ? Math.round(cm * 10) / 10 : null;
}

function readWeight(f: Form): number | null {
  const raw = parseFloat(f.weight);
  const kg = f.weightUnit === 'kg' ? raw : lbToKg(raw);
  return Number.isFinite(kg) && kg >= 30 && kg <= 300 ? Math.round(kg * 10) / 10 : null;
}

function validate(step: number, f: Form): string | null {
  if (step === 0) {
    if (!f.name.trim()) return 'Enter your name.';
    if (f.age && !(Number(f.age) >= 13 && Number(f.age) <= 100)) return 'Age must be between 13 and 100.';
    if (readHeight(f) === null) return 'Enter a height between 100 and 250 cm (about 3 ft 4 in to 8 ft 2 in).';
    if (readWeight(f) === null) return 'Enter a weight between 30 and 300 kg (about 66 to 660 lb).';
  }
  if (step === 1 && !f.goal) return 'Pick the goal that matters most right now.';
  if (step === 2 && !f.experience) return 'Choose your experience level.';
  if (step === 3 && !f.location) return 'Choose where you will train.';
  return null;
}

export default function OnboardingPage() {
  return (
    <RequireAuth needProfile={false}>
      <Wizard />
    </RequireAuth>
  );
}

function Wizard() {
  const { me, refresh } = useAuth();
  const router = useRouter();
  const editing = !!me?.profile;
  const equipmentQuery = useFetch<EquipmentItem[]>('/equipment');

  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>(() => initialForm(me));
  const [stepError, setStepError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setStepError(null);
    setForm((f) => ({ ...f, [key]: value }));
  };

  const last = step === STEPS.length - 1;

  function next() {
    const msg = validate(step, form);
    if (msg) return setStepError(msg);
    setStepError(null);
    setStep((s) => s + 1);
    window.scrollTo({ top: 0 });
  }
  function back() {
    setStepError(null);
    setStep((s) => s - 1);
    window.scrollTo({ top: 0 });
  }

  async function finish() {
    setError(null);
    setBusy(true);
    try {
      await api('/profile', {
        method: 'PUT',
        body: {
          name: form.name.trim(),
          age: form.age ? Number(form.age) : undefined,
          gender: form.gender || undefined,
          heightCm: readHeight(form),
          weightKg: readWeight(form),
          experience: form.experience,
          goal: form.goal,
          location: form.location,
          daysPerWeek: form.days,
          sessionMinutes: form.minutes,
          injuries: form.injuries,
          equipment: form.equipment,
        },
      });
      await refresh();
      // User designs their own plan — no auto-generated workouts.
      router.replace('/plan?design=1');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-5 pb-8 pt-6">
      <header className="mb-8 flex items-center justify-between">
        <Logo />
        {editing && (
          <Link href="/profile" className="text-sm font-medium text-muted hover:text-ink">
            Cancel
          </Link>
        )}
      </header>

      <div className="mb-8">
        <div className="mb-2 flex items-baseline justify-between text-sm text-muted">
          <span>
            Step {step + 1} of {STEPS.length}
          </span>
          <span>{STEPS[step]}</span>
        </div>
        <ProgressBar value={((step + 1) / STEPS.length) * 100} />
      </div>

      <main key={step} className="flex-1 animate-rise">
        {step === 0 && <StepAbout form={form} setForm={setForm} set={set} />}
        {step === 1 && <StepGoal form={form} set={set} />}
        {step === 2 && <StepSchedule form={form} set={set} />}
        {step === 3 && (
          <StepLocation
            form={form}
            onChoose={(loc) => {
              setStepError(null);
              const homeKeys = new Set((equipmentQuery.data ?? []).filter((e) => e.homeFriendly).map((e) => e.key));
              setForm((f) => ({
                ...f,
                location: loc,
                equipment: loc === 'gym' ? f.equipment : f.equipment.filter((k) => homeKeys.has(k)),
              }));
            }}
          />
        )}
        {step === 4 && <StepEquipment form={form} set={set} list={equipmentQuery.data} loading={equipmentQuery.loading} />}
        {step === 5 && <StepReview form={form} set={set} editing={editing} />}
      </main>

      <div className="mt-8 space-y-3">
        {(stepError || error) && <Notice>{stepError ?? error}</Notice>}
        <div className="flex gap-3">
          {step > 0 && (
            <Button variant="secondary" size="lg" onClick={back} icon={<ArrowLeft className="h-5 w-5" aria-hidden />} aria-label="Back" disabled={busy} />
          )}
          {last ? (
            <Button size="lg" className="flex-1" onClick={finish} loading={busy}>
              {editing ? 'Save and rebuild my plan' : 'Create my plan'}
            </Button>
          ) : (
            <Button size="lg" className="flex-1" onClick={next}>
              Continue
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ steps */

type SetFn = <K extends keyof Form>(key: K, value: Form[K]) => void;

function StepTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-7">
      <h1 className="text-3xl font-semibold leading-tight sm:text-4xl">{title}</h1>
      <p className="mt-2 text-muted">{subtitle}</p>
    </div>
  );
}

function StepAbout({
  form,
  setForm,
  set,
}: {
  form: Form;
  setForm: React.Dispatch<React.SetStateAction<Form>>;
  set: SetFn;
}) {
  const changeHeightUnit = (unit: Form['heightUnit']) =>
    setForm((f) => {
      if (unit === f.heightUnit) return f;
      if (unit === 'ft') {
        const cm = parseFloat(f.heightCm);
        if (Number.isFinite(cm) && cm > 0) {
          const { ft, inch } = cmToFtIn(cm);
          return { ...f, heightUnit: unit, heightFt: String(ft), heightIn: String(inch) };
        }
        return { ...f, heightUnit: unit };
      }
      const cm = ftInToCm(parseFloat(f.heightFt || '0'), parseFloat(f.heightIn || '0'));
      return { ...f, heightUnit: unit, heightCm: cm > 0 ? String(Math.round(cm)) : f.heightCm };
    });

  const changeWeightUnit = (unit: Form['weightUnit']) =>
    setForm((f) => {
      if (unit === f.weightUnit) return f;
      const v = parseFloat(f.weight);
      if (!Number.isFinite(v)) return { ...f, weightUnit: unit };
      const converted = unit === 'lb' ? kgToLb(v) : lbToKg(v);
      return { ...f, weightUnit: unit, weight: String(Math.round(converted * 10) / 10) };
    });

  return (
    <>
      <StepTitle title="Let's start with you" subtitle="We use this to size your workouts. You can change it any time." />
      <div className="space-y-6">
        <Field label="Your name" htmlFor="name">
          <input id="name" className={inputClass} value={form.name} onChange={(e) => set('name', e.target.value)} autoComplete="given-name" maxLength={60} />
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Age (optional)" htmlFor="age">
            <input id="age" type="number" inputMode="numeric" className={inputClass} value={form.age} onChange={(e) => set('age', e.target.value)} />
          </Field>
          <Field label="Gender (optional)">
            <div className="flex flex-wrap gap-2">
              {(['male', 'female', 'other'] as const).map((g) => (
                <Chip key={g} selected={form.gender === g} onClick={() => set('gender', form.gender === g ? '' : g)} className="h-12 flex-1 justify-center px-3">
                  {g === 'male' ? 'Male' : g === 'female' ? 'Female' : 'Other'}
                </Chip>
              ))}
            </div>
          </Field>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor={form.heightUnit === 'cm' ? 'height' : 'ft'} className="text-sm font-medium">
              Height
            </label>
            <Segmented<Form['heightUnit']> label="Height unit" value={form.heightUnit} onChange={changeHeightUnit} options={[{ value: 'cm', label: 'cm' }, { value: 'ft', label: 'ft / in' }]} />
          </div>
          {form.heightUnit === 'cm' ? (
            <input id="height" type="number" inputMode="decimal" className={inputClass} placeholder="175" value={form.heightCm} onChange={(e) => set('heightCm', e.target.value)} />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <input id="ft" type="number" inputMode="numeric" aria-label="Feet" className={inputClass} placeholder="5 ft" value={form.heightFt} onChange={(e) => set('heightFt', e.target.value)} />
              <input type="number" inputMode="numeric" aria-label="Inches" className={inputClass} placeholder="9 in" value={form.heightIn} onChange={(e) => set('heightIn', e.target.value)} />
            </div>
          )}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="weight" className="text-sm font-medium">
              Weight
            </label>
            <Segmented<Form['weightUnit']> label="Weight unit" value={form.weightUnit} onChange={changeWeightUnit} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} />
          </div>
          <input id="weight" type="number" inputMode="decimal" className={inputClass} placeholder={form.weightUnit === 'kg' ? '72' : '159'} value={form.weight} onChange={(e) => set('weight', e.target.value)} />
        </div>
      </div>
    </>
  );
}

function ChoiceCard({
  selected,
  onClick,
  icon,
  title,
  blurb,
}: {
  selected: boolean;
  onClick: () => void;
  icon?: ReactNode;
  title: string;
  blurb: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-4 rounded-2xl p-4 text-left ring-1 transition',
        selected ? 'bg-primary-soft ring-2 ring-primary' : 'bg-surface ring-line/60 hover:ring-line',
      )}
    >
      {icon && (
        <span className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-xl', selected ? 'bg-primary text-on-primary' : 'bg-soft text-ink')}>{icon}</span>
      )}
      <span className="min-w-0">
        <span className="block font-display text-lg font-semibold leading-snug">{title}</span>
        <span className="block text-[15px] text-muted">{blurb}</span>
      </span>
    </button>
  );
}

function StepGoal({ form, set }: { form: Form; set: SetFn }) {
  return (
    <>
      <StepTitle title="What is your main goal?" subtitle="Pick one for now. Your coach can shift the focus later." />
      <div className="space-y-3">
        {GOALS.map((g) => {
          const Icon = GOAL_ICONS[g.key];
          return <ChoiceCard key={g.key} selected={form.goal === g.key} onClick={() => set('goal', g.key)} icon={<Icon className="h-6 w-6" aria-hidden />} title={g.title} blurb={g.blurb} />;
        })}
      </div>
    </>
  );
}

function StepSchedule({ form, set }: { form: Form; set: SetFn }) {
  return (
    <>
      <StepTitle title="Your experience and schedule" subtitle="Be honest. A plan you can keep up beats a perfect one you skip." />
      <div className="space-y-8">
        <div className="space-y-3">
          <h2 className="text-sm font-medium">Experience level</h2>
          {LEVELS.map((l) => (
            <ChoiceCard key={l.key} selected={form.experience === l.key} onClick={() => set('experience', l.key)} title={l.title} blurb={l.blurb} />
          ))}
        </div>
        <div className="space-y-3">
          <h2 className="text-sm font-medium">Workouts per week</h2>
          <div className="flex flex-wrap gap-2">
            {[2, 3, 4, 5, 6].map((d) => (
              <Chip key={d} selected={form.days === d} onClick={() => set('days', d)} className="w-14 justify-center px-0">
                {d}
              </Chip>
            ))}
          </div>
        </div>
        <div className="space-y-3">
          <h2 className="text-sm font-medium">Time per workout</h2>
          <div className="flex flex-wrap gap-2">
            {[30, 45, 60, 75, 90].map((m) => (
              <Chip key={m} selected={form.minutes === m} onClick={() => set('minutes', m)}>
                {m} min
              </Chip>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function StepLocation({ form, onChoose }: { form: Form; onChoose: (loc: 'home' | 'gym') => void }) {
  return (
    <>
      <StepTitle title="Where will you train?" subtitle="This decides which equipment we ask about next." />
      <div className="space-y-3">
        <ChoiceCard selected={form.location === 'home'} onClick={() => onChoose('home')} icon={<House className="h-6 w-6" aria-hidden />} title="At home" blurb="Bodyweight, dumbbells, bands, or whatever you own" />
        <ChoiceCard selected={form.location === 'gym'} onClick={() => onChoose('gym')} icon={<Building2 className="h-6 w-6" aria-hidden />} title="At the gym" blurb="Machines, cables, barbells and more" />
      </div>
    </>
  );
}

function StepEquipment({
  form,
  set,
  list,
  loading,
}: {
  form: Form;
  set: SetFn;
  list: EquipmentItem[] | null;
  loading: boolean;
}) {
  const gym = form.location === 'gym';
  const visible = useMemo(() => (list ?? []).filter((e) => gym || e.homeFriendly), [list, gym]);
  const groups = (['free_weights', 'machines', 'accessories', 'cardio'] as const)
    .map((cat) => ({ cat, items: visible.filter((e) => e.category === cat) }))
    .filter((g) => g.items.length);

  const toggle = (key: string) =>
    set('equipment', form.equipment.includes(key) ? form.equipment.filter((k) => k !== key) : [...form.equipment, key]);

  return (
    <>
      <StepTitle
        title={gym ? 'What does your gym have?' : 'What do you have at home?'}
        subtitle={gym ? 'Tick everything you can use. Your plan only includes exercises you can actually do.' : 'No equipment? Skip this. Bodyweight workouts work well.'}
      />
      {loading && <Spinner />}
      {gym && visible.length > 0 && (
        <div className="mb-5 flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => set('equipment', visible.map((e) => e.key))}>
            Select all
          </Button>
          <Button size="sm" variant="ghost" onClick={() => set('equipment', [])}>
            Clear
          </Button>
        </div>
      )}
      <div className="space-y-6">
        {groups.map(({ cat, items }) => (
          <section key={cat}>
            <h2 className="mb-2.5 text-sm font-medium text-muted">{CATEGORY_LABEL[cat]}</h2>
            <div className="flex flex-wrap gap-2">
              {items.map((e) => (
                <Chip key={e.key} selected={form.equipment.includes(e.key)} onClick={() => toggle(e.key)}>
                  {e.name}
                </Chip>
              ))}
            </div>
          </section>
        ))}
      </div>
      {gym && form.equipment.length === 0 && !loading && (
        <p className="mt-6 text-sm text-muted">Nothing selected yet. With no equipment, your plan will use bodyweight exercises.</p>
      )}
    </>
  );
}

function StepReview({ form, set, editing }: { form: Form; set: SetFn; editing: boolean }) {
  const toggleInjury = (key: string) =>
    set('injuries', form.injuries.includes(key) ? form.injuries.filter((k) => k !== key) : [...form.injuries, key]);

  const rows: [string, string][] = [
    ['Goal', form.goal ? goalTitle(form.goal) : ''],
    ['Level', form.experience ? form.experience.charAt(0).toUpperCase() + form.experience.slice(1) : ''],
    ['Schedule', `${form.days} days a week, ${form.minutes} minutes each`],
    ['Training at', form.location === 'gym' ? `The gym (${form.equipment.length} equipment types)` : `Home (${form.equipment.length || 'no'} equipment types)`],
  ];

  return (
    <>
      <StepTitle title="Anything we should avoid?" subtitle="Select any area that bothers you. We will leave out exercises that load it." />
      <div className="flex flex-wrap gap-2">
        {INJURY_AREAS.map((a) => (
          <Chip key={a.key} selected={form.injuries.includes(a.key)} onClick={() => toggleInjury(a.key)}>
            {a.label}
          </Chip>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted">Nothing to avoid? Leave them all unselected. For pain or an injury, check with a doctor or physiotherapist first.</p>

      <dl className="mt-8 divide-y divide-line/60 rounded-2xl bg-surface ring-1 ring-line/50">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 px-4 py-3">
            <dt className="text-muted">{k}</dt>
            <dd className="text-right font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {editing && <p className="mt-4 text-sm text-muted">Saving builds a new plan from these answers and replaces your current one.</p>}
    </>
  );
}
