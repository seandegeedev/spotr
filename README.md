# Spotr

A training companion for [Hevy](https://hevy.com): it reads your workout log and shows whether you are getting stronger and bigger, and by how much. You keep logging in Hevy. Spotr only reads from it.

Built with Nuxt, Postgres and Drizzle, for one user.

![Progress page with made-up data](docs/progress.png)

## Run it locally

You need Node 22, pnpm and a Postgres database.

```sh
pnpm install
cp .env.example .env    # then fill it in
pnpm db:migrate
pnpm dev
```

The sign-in page has a development sign-in, so GitHub isn't needed locally. It does need `NUXT_ALLOWED_GITHUB_ID`.

To try Spotr with made-up data instead of a Hevy account, set `DATABASE_URL` to an empty database and run `pnpm db:migrate`, then `pnpm db:demo`. Leave the Hevy key empty. Spotr then says that it couldn't check Hevy, which is expected.

`pnpm test` and `pnpm typecheck` run the checks. The tests need no database.

## Deploy

1. Create a Vercel project from this repository, and a Postgres database such as Neon.
2. Create a [GitHub OAuth app](https://github.com/settings/developers) with the callback `https://<address>/auth/github`.
3. Add every variable in `.env.example` to the project, for production only. Database changes are applied when production deploys.
4. Sign in. The first visit imports your whole Hevy history.
5. In [Hevy's developer settings](https://developers.hevy.com), add the webhook `https://<address>/api/webhooks/hevy`, with the value of `NUXT_HEVY_WEBHOOK_SECRET` as its authorization header.

The hourly check in `vercel.json` uses Vercel Schedules, which is in beta. Any scheduler can replace it by requesting `/api/cron/sync` with `Authorization: Bearer <CRON_SECRET>`.

## How it stays up to date

| When | What happens |
| --- | --- |
| You save a workout | Hevy calls the webhook, and Spotr fetches that workout |
| Every hour | Spotr applies edits and deletions, and refreshes exercises, routines and body measurements |
| You open Spotr | It checks for changes, at most once a minute |

Each webhook call and hourly check leaves a line in the host's logs. Neither says anything about the workout.

Tables copied from Hevy can be rebuilt at any time. What you enter in Spotr is kept in separate tables.

## Check-ins and setups

The check-in records what Hevy can't: sleep, energy, Samsung Health's sleep and energy scores, gym temperature, soreness and pain for the day, and the machine, attachment and grip for each exercise. It saves as you go, and shows up beside the sessions of that day.

A setup carries on to later sessions until you change it. Only sessions on the same setup are compared, while all of them count toward weekly sets. The seat position is a reminder and doesn't start a new comparison.

## How progress is measured

The best set of each session becomes one number: weight × (1 + reps to failure ÷ 30), where reps to failure is the reps you did plus those RPE says you had left. The formula is only used to compare sets that are within five reps of each other, where its error is small.

The trend is the median slope over the last six weeks, so one odd day can't decide it. It looks further back when those weeks hold fewer than six comparable sessions. Changes under 2% are flat, and sessions that disagree with each other are reported as up and down. Each exercise is also compared with its earlier best, which tells new progress apart from regaining strength after a break.

All thresholds are in `RULES` in `server/lib/progress.ts`.

## What to do next

The Progress page lists suggested changes, each with the sets behind it. Pain comes first, and an exercise that hurts gets no other suggestion. When several exercises decline while recovery is poor, a lighter week replaces the rest.

Weight goes up once every set reaches the top of your rep range. That is the rep range in your Hevy routine, or else the reps you usually top out at. Spotr reads your routines when it refreshes exercises, and never writes to Hevy.

A suggestion you accept or dismiss stays away for four weeks. The thresholds are in `SUGGESTION_RULES` in `server/lib/suggestions.ts`.

## Privacy

This repository is public. Never commit an API key, a real workout or body measurement, a real check-in, or a screenshot that shows them. Test and demo data are made up.
