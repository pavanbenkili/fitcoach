# FitCoach

A fitness app with a workout planner, a set-by-set tracker and an AI coach.

- **frontend/** Next.js 16 (App Router), React 19, Tailwind 3
- **backend/** NestJS 11, TypeORM, SQLite (sql.js), JWT auth

## What it does

1. **Onboarding.** Name, height, weight, goal (muscle, strength, cardio, fat loss, general), experience, days per week, session length, home or gym, equipment, and areas to avoid.
2. **Plan generator.** Builds a weekly split from your goal and schedule. It only uses exercises you have equipment for, skips ones that load an injured area, and fits each day to your time budget.
3. **Workout logger.** Log weight and reps per set and tick it off. A rest timer starts after each set, and the server records how long you actually rested. Next session's target weight goes up automatically when you hit the top of the rep range on every set.
4. **Progress.** Weekly volume, workouts and completion, personal bests (estimated 1RM), average rest, week streak and plain-language insights.
5. **AI coach.** Chat with an agent that reads your profile, plan and recent workouts. It can propose plan changes, but nothing changes until you press **Apply**.

## Run it locally

You need Node 20 or newer. Open two terminals.

**Backend**

```bash
cd backend
cp .env.example .env        # then set JWT_SECRET to a long random string
npm install
npm run start:dev           # http://localhost:4000
```

On first start it creates the SQLite file `fitcoach.db` and loads 25 equipment types and about 100 exercises.

**Frontend**

```bash
cd frontend
cp .env.example .env.local  # NEXT_PUBLIC_API_URL=http://localhost:4000
npm install
npm run dev                 # http://localhost:3000
```

Open http://localhost:3000, create an account and go through setup.

## Turn on the AI coach

Add your key to `backend/.env` and restart the backend:

```
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-sonnet-5-5
```

Without a key, the Coach tab still answers with a short summary from your own numbers.

How the agent is built (`backend/src/agent/`):

- `tools.ts` holds the system prompt and 6 tools: `get_profile`, `get_active_plan`, `search_exercises`, `get_recent_workouts`, `get_progress_summary`, `propose_plan_changes`.
- `agent.service.ts` runs the tool-calling loop (up to 8 rounds per message). The user id always comes from the login token, never from the model.
- Plan changes are saved as a **proposal** and validated (known exercises, sane sets and reps). They apply only when the user approves.
- Limit of 40 messages per user per hour.

## API overview

| Method | Path | Purpose |
| --- | --- | --- |
| POST | /auth/register, /auth/login | Sign up and sign in |
| GET | /me | User, profile and equipment |
| PUT | /profile | Save onboarding answers |
| GET | /equipment, /exercises | Catalogue |
| GET / POST | /plans/active, /plans/generate | Current plan, build a new one |
| POST | /plans/custom | Create a named custom weekly plan |
| POST | /plans/days/:dayId/random-exercise | Add a random exercise to a day |
| GET | /plans/today?weekday= | Today's workout |
| POST | /workouts/start | Start a day |
| PATCH | /workouts/:id/sets/:setId | Log target/actual reps or undo a set |
| POST | /workouts/:id/finish | Save the workout |
| GET | /progress/summary?tz= | Stats and insights |
| POST | /agent/chat | Talk to the coach |
| POST | /agent/proposals/:id/apply or /dismiss | Approve or reject a change |

## Before you ship it

- Set a strong `JWT_SECRET` and restrict `FRONTEND_URL` (CORS is open when it is empty).
- `synchronize: true` creates tables automatically. Switch to migrations for production.
- The login token is kept in `localStorage` to keep the starter simple. An httpOnly cookie is safer.
- Add rate limiting on `/auth/*`.
- The workout plan is rule-based, not medical advice. Keep the injury disclaimer in the UI.

## Notes

- The backend uses TypeORM rather than Prisma, because the build environment could not download Prisma's engine binaries.
- Weights are stored in kg. The UI accepts ft/in and lb during setup.
- Light and dark themes are built in, and follow the device by default.
