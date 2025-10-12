# Repository Guidelines

## Project Structure & Module Organization
- `index.html`, `app.js`, and `styles.css` compose the browser wizard; keep it framework-free and mobile-first, per `PR_CHECKLIST.md`.
- `server/src` hosts the TypeScript API (`server.ts`, `register.ts`, `schemas/`, `utils/`); treat `contracts/` and `server/src/contracts/` as authoritative spec references when modeling payloads.
- Automated tests live under `server/tests` (integration/unit, `*.test.ts`) and `server/test` (legacy spec); add new coverage alongside the closest peer file.

## Build, Test, and Development Commands
- `cd server && npm ci` installs backend dependencies using the pinned `package-lock.json`.
- `npm run dev` launches the API with `tsx src/index.ts`; the front-end can be served via any static host (e.g., `npx http-server .` from the repo root) pointing API calls at `localhost:3000`.
- `npm run build` performs a type-only `tsc --noEmit` check; make sure it stays warning-free before pushing.
- `npm test` runs the Vitest suite, while `npm run test:watch` is preferred for iterative development.

## Coding Style & Naming Conventions
- Use TypeScript ES modules with 2-space indentation, single quotes, and explicit return types on exported helpers; mirror existing patterns in `server/src/register.ts`.
- Browser code sticks to vanilla JS in strict mode; keep long utilities self-contained inside the IIFE and favor uppercased constants (`STEP_SEQUENCE`).
- Name new files with kebab-case for assets, camelCase for functions, and PascalCase for schema types.

## Testing Guidelines
- Stick with Vitest for unit/integration coverage, layering `fast-check` property tests where boundary behavior matters (e.g., QR chunking, deterministic payloads).
- Aim for ≥95% coverage on validators and chunking logic, matching the project quality gates; justify gaps in the PR description.
- Mirror `*.test.ts` naming; when using fixtures, extend `server/tests/fixtures.ts` rather than inventing new ad-hoc data.

## Commit & Pull Request Guidelines
- Follow the short, imperative style already in history (e.g., “Add project files”); group related changes and avoid drive-by refactors.
- Draft PRs with a checklist referencing `PR_CHECKLIST.md`: confirm non-clickable step headers, localStorage persistence, API contract (`/api/validate`, `/api/register/self`), accessibility, and light/dark parity.
- Provide linked issues when available and include screenshots or console transcripts that demonstrate the wizard flow and critical API responses.

## Security & Configuration Tips
- Keep secrets out of localStorage-backed state; the wizard already warns against real key handling—preserve that messaging.
- When developing locally, restrict CORS entries to trusted origins and avoid enabling experimental endpoints without guards.
