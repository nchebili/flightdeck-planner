# FlightDeck Planner ✈️

A local-first, open-source study planner for aspiring private pilots with real schedules. FlightDeck takes study topics, estimated durations, prerequisites, availability windows and calendar commitments, then creates a practical study itinerary. Finish a study block, move it, or add a conflicting appointment, and the remaining work is scheduled again.

This project began with a simple question: **how do you fit private pilot training around a full-time job and frequent travel?** It is intentionally small, transparent, and usable without an account. The starter syllabus is illustrative; replace it with the topics and estimates from your chosen ground-school course and instructor.

![FlightDeck demo dashboard with fictional study data](docs/demo-dashboard.png)

## Features

- **Calendar-aware planning.** Choose weekly study windows, preferred block length, minimum block size, daily cap, planning horizon, and a buffer around appointments.
- **Adaptive schedule.** Earliest-target-date / priority ordering with prerequisite-aware allocation. Completed minutes are retained; incomplete work moves forward, and explicit moved sessions avoid their original slots. Started and elapsed sessions remain available for review so you can log actual work after the scheduled time.
- **Personal study backlog.** Add/edit/remove topics, priorities, deadlines, prerequisites, and estimates; track completed study and view a history.
- **Read-only Google Calendar integration.** Pull only busy intervals from selected calendars via Google Identity Services and the Calendar FreeBusy API. No event titles, locations, attendees, or permanent access tokens.
- **Offline calendar import.** Import a standard `.ics` file locally, including common recurrence rules, exceptions, all-day events and embedded time zones. Add busy blocks manually without connecting anything.
- **Calendar export.** Download the generated study itinerary as an `.ics` file to import into a separate dedicated study calendar.
- **Device-local data.** No backend, analytics, central accounts, or database. Demo data is fictional and clearly labeled.
- **Responsive interface.** Desktop and mobile layout, accessible native forms, keyboard focus states, and reduced-motion support.

## Quick start

Install Node.js 22.12+ (Node 24 recommended):

```sh
npm ci
npm run dev
```

Open the localhost URL shown by Vite. The first launch provides an example with fictional commitments. Click **Start my own plan**, select your preferred study windows, then import an `.ics` calendar or add busy blocks. Click **Study topics** to adjust the starter list to your own syllabus.

```sh
npm run build      # creates dist/
npm run preview    # serves the production build locally
npm test           # pure engine, calendar processing, state persistence tests
npx playwright install chromium
npm run test:e2e   # browser flows, includes mocked Google OAuth / FreeBusy
```

If using an installed compatible Chromium instead, set `CHROMIUM_PATH` to its executable before running the browser tests.

## Optional Google Calendar setup

The app needs **no Google project or credentials** if you use local calendar import or manual busy blocks. To enable live free/busy sync:

1. Create or select a Google Cloud project. Enable the [Google Calendar API](https://developers.google.com/workspace/calendar/api).
2. Set up the OAuth consent screen. For a personal test app, add yourself as a test user.
3. Create an OAuth client ID of type **Web application**; add the app's exact web origin under **Authorized JavaScript origins**, e.g. `http://localhost:5173` when visiting the app using that origin, or `https://your-user.github.io` for GitHub Pages. Use the actual scheme, host, and port from your address bar. No redirect URI or client secret is needed for the browser token model.
4. In FlightDeck > Calendar, enter the public client ID (ending in `.apps.googleusercontent.com`) and calendar IDs. `primary` is your own primary Google Calendar; for additional accessible calendars enter their calendar IDs separated by commas. The selected scope is limited to availability in your calendars.
5. Click **Connect to Google**. If this is the first time, the browser loads the identity library and asks you to click once more to open the consent popup. Authorize the read-only availability request. A successful result triggers a new study plan.
6. Refresh while connected or allow the visible browser tab to refresh approximately every three minutes. If your authorization expires, reconnect. Clear the connection and all cached Google availability from the Calendar screen when desired.

Official documents: [Google token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model), [Calendar freeBusy.query](https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query), [Calendar OAuth scopes](https://developers.google.com/workspace/calendar/api/auth). A publicly distributed Google OAuth client may require Google verification; keep your own client in testing mode for personal use, or use the included calendar file fallback.

## How scheduling works

The pure engine in `src/scheduler.js`:

1. Normalizes overlapping busy intervals and applies the configured buffer.
2. Calculates daily study windows in local time, ignoring dates before now.
3. Subtracts busy intervals and moved blocks.
4. Orders eligible unfinished study topics by target date, priority and original order. Prerequisites become eligible once their planned study is allocated; this is a projected order, not an instructor endorsement.
5. Allocates discrete study blocks within available windows and the daily time cap.
6. Reports remaining study that cannot fit, including missed targets and blocked prerequisites.

The scheduler is deterministic and does not use an LLM, network service or any hard-coded personal information. Its complexity depends on the horizon, tasks and busy intervals. It is intentionally a greedy allocation strategy rather than an optimal constraint solver. The plan is recalculated when tasks, calendar availability or preferences change.

```
src/
  scheduler.js       pure interval scheduling and progress logic
  calendar.js        .ics processing, Google FreeBusy adapter, export
  curriculum.js      editable illustrative starter study backlog
  state.js           local-first persistence and fictional demo
  main.js            application UI, actions and integration control
  style.css          responsive interface
tests/               unit and integration tests
e2e/                 Playwright browser flows
.github/workflows/   automated build and tests
```

## Boundaries and limitations

- This is a **personal ground-study organizer**, not a flight-school scheduler, aviation weather briefing, official logbook, regulatory compliance tool, navigation tool, or authority to fly. It does not book aircraft or instructors, determine training eligibility, or make go/no-go decisions. Confirm all training and safety matters with your instructor.
- Data is stored in browser local storage. It is not encrypted against another person who can access that browser profile. Export a private JSON backup if desired; never commit it to GitHub. No access tokens are stored.
- Imported calendar files are snapshots of the planning horizon, not live feeds. Reimport if changes occur or the horizon is extended. Unsupported or incomplete time zones fail without silently guessing. All-day and floating local time events use the browser time zone.
- Live Google access needs your own OAuth configuration. Only free/busy times are fetched, and sync works only within the open app while the short-lived token is active. No server-side background jobs or unattended refresh.
- Downloading a calendar does not modify your actual calendar. Repeatedly importing overlapping exports into the same calendar can create duplicates; use a dedicated study calendar that isn't included in the input busy calendars, and remove stale study events as appropriate.
- Study windows are based on the browser time zone. If traveling, review local availability settings and refresh/import your calendar after changing zones.
- Progress tracking reflects user-entered study completion, not official flight hours or certificate status.

## Deployment

`npm run build` outputs a fully static app in `dist/`. Serve that folder with any static host. To publish with GitHub Pages, set the repository's Pages source to **GitHub Actions**, and the included Pages workflow builds and deploys on a manual run from the default branch. No secrets are needed for the site build itself.

## Contributions

Open issues or pull requests for bugs, accessible UI refinements, additional calendar adapters, or scheduling improvements. Please use fictional sample data and do not attach private calendars, tokens, logbooks, medical records, or other sensitive information. Run the test suite before submitting changes.

MIT license. This project was developed with AI assistance.
