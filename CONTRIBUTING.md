# Contributing to Tollab

Thanks for your interest! This is a small, quality-gated codebase — the checks below are the same ones CI runs, so if `pnpm verify` is green your change will pass.

## Setup

- **Node ≥ 22** and **pnpm 11** (`packageManager` is pinned in `package.json`).

```bash
pnpm install
pnpm dev            # http://localhost:5173
```

## The one command that matters

```bash
pnpm verify
```

runs, in order: **typecheck → lint (zero warnings) → format check → coverage → build**. CI additionally runs the Playwright E2E suite and a 450 KB gzipped-bundle budget. Handy sub-commands:

```bash
pnpm test           # unit + component tests (Vitest)
pnpm test:watch     # watch mode
pnpm test:coverage  # with per-layer coverage floors
pnpm e2e            # Playwright (Chromium) on the built app: run `pnpm build` first
pnpm lint           # ESLint (--max-warnings 0)
pnpm format         # Prettier --write
```

## Ground rules

- **Respect the layers.** Imports flow one way and are enforced by ESLint:
  `domain → services → store → features`. `domain/` must stay free of React, zustand, and firebase; `services/` must not import the store or features.
- **Keep `domain/` pure and deterministic.** No `new Date()`/`Math.random()` in logic — take `now`/`today` as parameters and let the injected clock flow in. Zod schemas in `domain/model.ts` are the single source of truth; derive types from them.
- **Tests live next to code** (`*.test.ts[x]`). Add or update tests with every change; coverage floors are strictest in `domain/`. Prefer driving behavior through public APIs over asserting internals.
- **Accessibility & theming.** New UI must work in both light and dark themes, keep the monochrome identity (color only via course hues / status tokens), be keyboard-operable, and honor `prefers-reduced-motion`.
- **Every style.** Settings offers several styles (`src/lib/styles.ts`, colors in `src/styles/styles.css`). Use the color, radius and font tokens rather than fixed values, and check new UI in at least Classic, Petrol and Tiles.
- **Every text in three languages.** Texts live in `src/lib/i18n/en.ts`, `he.ts` and `ar.ts`; one that is missing in a language doesn't compile. Read `t` where the text is shown, never into a constant. Hebrew and Arabic pages run right to left, so use `ps-`/`pe-`/`start-`/`end-` and not `pl-`/`left-`.
- **Isolate user text (bidi).** Course names, locations and titles come from the Technion catalog and are usually Hebrew (RTL); the UI around them is in English, Hebrew or Arabic. Dropping one into app text unisolated lets the bidi algorithm reorder across the boundary and tear the app's own string apart. Render such values inside a `<bdi>`, or — in plain-text strings like a `title` tooltip — wrap them with `isolate()` from `src/lib/bidi.ts`.
- **Formatting is automated.** Don't hand-format; run `pnpm format`.

## Commits & PRs

- Conventional-commit style is used (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`).
- Keep PRs focused; make sure `pnpm verify` is green before opening one.
