<div align="center">

# Tollab

**A fast academic dashboard for Technion students that keeps your data in your own browser.**

What you need today, your week, your whole semester on one map, and a page for every course. It needs no account, and syncs across your devices when you sign in.

[**Live at tollab.co.il →**](https://tollab.co.il)

[![CI](https://github.com/itabajah/Tollab/actions/workflows/deploy.yml/badge.svg)](https://github.com/itabajah/Tollab/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black.svg)](LICENSE)
[![React 19](https://img.shields.io/badge/React-19-black.svg)](https://react.dev)
[![Vite 8](https://img.shields.io/badge/Vite-8-black.svg)](https://vite.dev)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-black.svg)](https://www.typescriptlang.org)
[![tests](https://img.shields.io/badge/tests-1%2C500%2B-black.svg)](#testing--quality)
[![coverage ~96%](https://img.shields.io/badge/coverage-~96%25-black.svg)](#testing--quality)

</div>

![Today: the next class, the rest of the day, open homework and the week](docs/pictures/today.png)

---

## Why Tollab

Technion coursework is scattered across Cheesefork, the SAP catalog, Panopto, and a dozen browser tabs. Tollab pulls it into one place and keeps it there — **your data lives in your browser first**, so it's instant and works without a connection. Sign in with Google and it syncs across every device, merging edits made on each. No account is required to use it.

## Features

|                                 |                                                                                                                                                                                                                                                                                        |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 📅 **Week**                     | The week by the hour, with rooms, a live "now" line, and homework and exams above their day. Lectures are filled, tutorials outlined. Days off and overnight classes are handled.                                                                                                      |
| ✅ **Homework**                 | Type "גיליון 9 חדו"א יום ראשון 23:59" on any screen and Tollab finds the course, the day and the time. Notes, links, six sort orders, and undo instead of confirmation dialogs.                                                                                                        |
| 🗺️ **Semester map**             | Every week and course on one page: homework done, open or late, then midterms and Moed A and B.                                                                                                                                                                                        |
| 🎓 **Exam roadmap**             | All exams as one winding road: days between them, countdowns, what is behind you, a Moed filter, your own exams and the ones you leave out. Each stop shows the hours studied and recordings left. Two weeks before the exam period it takes over the Semester tab on phones.          |
| ☀️ **Today**                    | Opens first, in the color of the class you are in: room, time left, the rest of the day, and all open homework. In the exam period it turns to the next exam. With a playful quip.                                                                                                     |
| 🎥 **Recordings**               | Per-course tabs with inline YouTube/Panopto previews, natural-order sorting, and bulk import from a playlist or Panopto folder.                                                                                                                                                        |
| 📥 **Import screen**            | One place for a Cheesefork calendar (file or link, one semester or a range), updates from the public Technion catalog, and homework from Moodle. A preview shows every change before it is saved.                                                                                      |
| ✨ **Assistant**                | Optional. Tell it what changed, or give it a syllabus as a PDF or a photo, and it adds homework, exam dates and study time. What comes from a file waits until you accept it, and every change can be undone. Needs a Google sign-in.                                                  |
| 📊 **Statistics**               | Homework done and late, the weeks ahead, recordings, study hours, and what moves your average.                                                                                                                                                                                         |
| 🎨 **Six styles**               | Six looks to choose from in Settings, each in light and dark.                                                                                                                                                                                                                          |
| 💾 **Backup**                   | Save every profile to one file and open it in another browser. Opening one adds its profiles and never replaces yours.                                                                                                                                                                 |
| 🎓 **Grades**                   | Your average by the Technion's rules, a target, and the grade you still need to reach it.                                                                                                                                                                                              |
| 🎓 **Homework from Moodle**     | Open the calendar file Moodle exports and pick what to add. Opening a newer file later adds only what is new and moves changed due dates; ticks, notes and your own changes stay.                                                                                                      |
| 📝 **Midterms**                 | Imported from the Technion catalog or typed in, and shown wherever exams show.                                                                                                                                                                                                         |
| 🔎 **Course catalog**           | Search the semester's Technion catalog by name or number, and add a course with one group's classes and its exam dates.                                                                                                                                                                |
| ⏱️ **Study planner**            | Say how many hours each exam needs; the sessions are spread over the days before it, missed ones move on, and today's has a timer.                                                                                                                                                     |
| 📆 **Calendar export**          | Classes, exams, midterms and homework as an `.ics` file for the calendar on your phone.                                                                                                                                                                                                |
| ☁️ **Local-first + cloud sync** | Everything is saved in your browser first, so edits keep working if the connection drops while the page is open (loading the page itself needs a connection). Optional Google sign-in syncs all profiles through a single Realtime Database node with an item-by-item three-way merge. |
| 🌗 **Color means a course**     | Black and white with one color per course, all equally light, in light and dark. Made for phones and computers, for the keyboard, and for `prefers-reduced-motion`.                                                                                                                    |
| 🌍 **Three languages**          | English, Hebrew and Arabic, chosen in Settings, with Hebrew and Arabic laid out right to left. A first visit follows the browser. Homework can be typed in any of the three.                                                                                                           |
| 👥 **Profiles**                 | Keep multiple degrees/tracks side by side; each syncs independently.                                                                                                                                                                                                                   |

## Architecture

A strictly **layered** codebase — the import direction is one-way and **enforced by ESLint**, so `domain` can never reach for React or the store, and `services` can never import a feature:

```
domain/      Pure logic — no React / zustand / firebase / DOM.
             Zod schemas (the single source of truth), colors, semester /
             course / homework / recordings rules, calendar grid math,
             what Today shows, the semester map, reading typed homework,
             and the cloud merge.
      ▲
services/    Framework-free side effects. storage (v3 codec + export/import),
             sync (protocol / engine / backends), firebase adapters, and
             importers (Cheesefork ICS, Moodle ICS, Technion catalog, YouTube / Panopto).
      ▲
store/       Zustand stores + a session controller (persistence, profiles)
             and the sync host/controller wiring.
      ▲
features/    React feature slices: the screens (today, week, semester, exams,
             courses, course, first-visit) and what they share (homework, recordings,
             grades, study, semesters, settings, sync, layout, app).
components/   The UI kit (Button, Dialog, Toast, Confirm/Prompt, Field, icons…).
hooks/ lib/   Cross-cutting hooks and pure helpers (dates, video embeds, URL safety),
             and the texts in every language (lib/i18n).
```

**Time is injected, never read ad-hoc.** A single clock flows from the composition root through the session, stores, and a `useNow()` context, so every relative date is deterministic and testable — there are no stray `new Date()` calls in logic.

### Data flow

```
UI action → store mutation (stamps lastModified) → 250ms debounce → localStorage
                                                  ↘ notify sync → 750ms debounce → RTDB
RTDB change → echo-suppressed → three-way merge with local → applied to the UI
```

One Realtime Database node per user (`tollab/users/<uid>/data`) holds every profile. Merges compare this browser's data and the cloud's with the last copy both agreed on, item by item: changes to different items are all kept, a deletion on one device reaches the others, and an edit beats a deletion. What an older version of the app drops when it saves is put back (`domain/olderApp.ts`). If both sides changed the same field, the newer profile wins. Uploads are compare-and-swap, so a device never overwrites a cloud copy it hasn't seen.

## Tech stack

| Area       | Choice                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------ |
| Build / UI | **Vite 8**, **React 19**, **TypeScript** (strict + `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`) |
| Styling    | **Tailwind CSS v4** (CSS-first `@theme`), design tokens, light/dark via `[data-theme]`                       |
| State      | **Zustand v5** + **immer**; pure domain kept React-free                                                      |
| Validation | **Zod v4** — domain model → types, storage codec, import/export, cloud payload                               |
| Cloud      | **Firebase v13** (Auth + Realtime Database), sign-in with Google                                             |
| Primitives | **Radix UI**                                                                                                 |
| Testing    | **Vitest** (unit + jsdom component), **Playwright** E2E                                                      |
| Tooling    | **ESLint 10** flat config (lint-enforced boundaries) + **Prettier**, **pnpm**, Node ≥ 22                     |

## Getting started

```bash
pnpm install
pnpm dev            # Vite dev server on http://localhost:5173
```

Common scripts:

```bash
pnpm test           # unit + component tests
pnpm test:coverage  # with per-layer coverage gates
pnpm e2e            # Playwright on the built app (run `pnpm build` first)
pnpm verify         # typecheck + lint + format:check + coverage + build (the CI gate)
```

Cloud sync is optional. Without `VITE_FIREBASE_*` env vars the app keeps everything in the browser and the sync UI shows "unavailable". Copy `.env.example` to `.env.local` and fill in your Firebase web config to enable it locally.

> **Windows note:** if `node`/`pnpm` aren't on your `PATH`, prefix commands with the Node install dir, e.g. `pnpm` run from PowerShell with `C:\Program Files\nodejs` on `PATH`.

## Testing & quality

Quality is gated in CI on every PR, and again before every publish:

- **More than 1,500 unit & component tests** at **~96% line coverage**, with **per-layer coverage floors** (strictest in `domain/`, looser in `features/`) that fail the build if breached.
- **Playwright** end-to-end suite (Chromium) covering onboarding, courses, imports, saving, phones and all three languages.
- `pnpm verify` runs **typecheck → lint (zero warnings) → format check → coverage → build**, and CI additionally enforces a **450 KB gzipped bundle budget**. The reader for PDFs given to the assistant is not counted, because it is only downloaded when one is added.
- Enforced architecture: `domain → services → store → features` import boundaries are checked by ESLint, not convention.

## Privacy & data handling

Tollab is a personal, per-user app; your schedule lives in your browser and (optionally) in your own Firebase project.

- **Cloud sync** is scoped per user by Realtime Database rules — each account can read/write only `tollab/users/<uid>/data`.
- **Problem reports**: when the app crashes, or saving or syncing keeps failing, for someone who is signed in, it stores an error code, the place in the app's code, the build and the time under `tollab/problems/<uid>/<kind>`. Never an error's message, which could quote data. Only the project's owner can read them, in the Firebase console. They start working once the rules in `database.rules.json` are live; until then the database refuses them, and nothing else changes.
- **The assistant** is optional and only exists in a build with `VITE_ASSISTANT_URL`, which the published site has ([how to switch it off](workers/assistant/README.md#switch-the-assistant-off)). It is off until a student agrees to a page that says what is sent and to whom. Their question, the files they add and their semester (without grades, notes and links) go through the [gate](workers/assistant/), which answers only students signed in with Google and counts their messages, to Kotama, which runs the agent, and to the company that makes the AI model. The gate gets a pass that proves who is asking and opens nothing, [never the sign-in itself](workers/assistant/README.md#how-it-knows-who-is-asking). All of them are named in `src/lib/assistantCompanies.ts`; change them there when the agent changes, and everyone is asked again.
- **Content Security Policy**: `build/csp.ts` lists every site the built app may load from or connect to. Add new ones there, or the browser blocks them.
- **Imports** (Cheesefork ICS, YouTube playlists, Panopto folders) run through a CORS proxy because those hosts don't send permissive CORS headers. In development this is a same-origin dev-server proxy restricted to the specific import hosts. In production, point `VITE_CORS_PROXY` at your own [Cloudflare Worker](workers/cors-proxy/) — a free, host-allowlisted proxy you control; a link you paste to import then transits only that. If it isn't configured, imports fall back to free **public** proxies, which are unreliable (they rot without notice) and mean your link transits a third party — so configuring your own proxy is strongly recommended. Catalog enrichment fetches the public Technion dataset from GitHub directly (no proxy).

## Deployment

GitHub Actions builds `dist/` and publishes to **GitHub Pages** (custom domain via `public/CNAME`). Firebase web config is injected at build time from repository secrets (the Firebase web API key is a public client identifier — access control rests on the RTDB rules + Google Auth, not the key). Every merge into `main` publishes by itself once all checks pass; if a check fails or a Firebase setting is missing, the site stays as it was. The workflow can also be started by hand from the Actions tab. To publish only by hand, add the repository variable `PUBLISH_BY_HAND` with the value `true`; a merge then only runs the checks.

Realtime Database rules live in `database.rules.json` (referenced by `firebase.json`): deny-by-default with per-user isolation and a payload-shape check. Deploy them with the manual **Deploy Firebase Database Rules** workflow (needs `FIREBASE_TOKEN` + `FIREBASE_PROJECT_ID`) or locally via `npx firebase-tools deploy --only database`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the dev setup and the `pnpm verify` gate. Security reports: see [SECURITY.md](SECURITY.md).

## Acknowledgements

- A ground-up React/TypeScript rewrite of an earlier vanilla-JS app of the same name.
- Course data via the public [Technion SAP info dataset](https://github.com/michael-maltsev/technion-sap-info-fetcher).
- Schedule import built around [Cheesefork](https://cheesefork.cf) calendar exports.

## License

[MIT](LICENSE) © Ibrahim Tabajah
