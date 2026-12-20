# Gomoku Arena (GA 1.0)

Gomoku Arena is a pure client-side browser game implementing international **RIF Gomoku** rules (15x15 intersections, **Swap2** opening, and **exact five-in-a-row** where overlines of six or more do not win). It runs completely locally in the browser with no backend, no accounts, no external fonts, and no telemetry, adapting seamlessly across desktop, tablet, and mobile screens.

## Project Background

- **Game Modes**: **Play vs Computer** (Easy, Medium, Hard) and **Two Players** (same device pass-and-play).
- **Game Styles**:
  - **Classic (Default)**: Kid-friendly immediate start. In Play vs Computer, choose **You (Black)** or **Computer (Black)** to go first and play right away (`Play Again` preserves your first-move preference). In Two Players, Player 1 starts as Black.
  - **Pro (Swap2)**: International RIF Gomoku Swap2 opening (place 3 stones -> opponent chooses Black, White, or Add Two Stones -> opener chooses colour -> White plays next; `Play Again` alternates opener).
- **Ruleset**: 15x15 intersections (`A1` bottom-left to `O15` top-right, centre `H8`), exact five-in-a-row wins, overlines (6+) continue play, no Renju forbidden moves.
- **UI & Accessibility**: British English (`en-GB`) interface, single sunlit honey-wood & playful toybox palette (warm wooden board, glossy 3D stones with coral-red last-move dot, chunky tactile pill controls), WCAG 2.2 AA contrast and target sizes, WAI-ARIA Grid Pattern with roving `tabindex`, touch tap-to-preview + tap-to-confirm, zoom and 4-way pan for small screens, and synthesized Web Audio feedback (muted by default).
- **Offline & Persistence**: Inline Web Worker bundled into the main static output so the game continues offline after initial load. Unfinished games and preferences persist in `localStorage` coordinated via Web Locks (`gomoku-arena:write`) for cross-tab safety.

## Architecture Overview

```text
src/
  domain/     Pure rules, 15x15 board coordinates, Swap2 state machine, replay, undo
  engine/     Pattern evaluator, VCF solver, Alpha-Beta + TT, Swap2 AI, Hint, sliced fallback
  worker/     Typed Stamp protocol, inline Web Worker, cancellation & budget coordinator
  platform/   localStorage repository, Web Locks, visibility/storage events, Web Audio synth
  app/        Single-commit command dispatcher, control derivation, modal & task lifecycle
  ui/         Native DOM + SVG board (viewBox 0 0 15 15) + ARIA grid, responsive layout, en-GB copy
  cli/        Standalone CLI tools for domain replay/inspection and AI engine evaluation
```

## Design Principles

- **Single Source of Truth**: Every committed move, opening choice, undo, or draw offer passes through a single pure domain reducer and event log (`RecordV1`).
- **Strict Layer Boundaries**: `src/domain/` has zero browser/DOM/clock/RNG dependencies. `src/engine/` depends only on `src/domain/`. Enforced via ESLint `no-restricted-imports`.
- **Code Simplicity**: Functions kept under 30 lines with cyclomatic complexity under 10, TypeScript strict mode (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), zero warnings.
- **Deterministic Verification**: Seeded PRNG (Mulberry32) enables reproducible AI games, property tests, tactical suites, and E2E tests.

## Dependency Setup & Build Instructions

Requires Node.js >= 20 and npm (this is a TypeScript/Vite web project; no Python runtime is required).

```bash
# Install dependencies
npm ci

# Start local development server
npm run dev

# Build production static bundle and verify size/offline constraints
npm run build
npm run verify:dist

# Preview production build locally
npm run preview
```

## Testing Instructions

```bash
# Static analysis (zero warnings)
npm run lint
npm run typecheck

# Unit, property, and integration tests
npm run test:unit
npm run test:property
npm run test:integration

# Coverage report (>= 90% threshold)
npm run test:coverage

# Mutation testing with StrykerJS (>= 85% threshold)
npm run test:mutation

# AI tactical & strength benchmarks
npm run bench:engine
npm run bench:matches

# Playwright E2E and WCAG 2.2 AA accessibility tests
npm run test:e2e
npm run test:a11y
```

## Deployment Instructions

Gomoku Arena builds to a static directory (`dist/`). Deploy `dist/` to any HTTPS static host (Cloudflare Pages, GitHub Pages, Netlify, Nginx, S3 + CloudFront).

### Cloudflare Pages

- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **Node version**: `NODE_VERSION=20` (or `>=20`)
- **Custom domain**: `https://gomoku.maxithome.com`
- **Headers & caching**: Configured via [public/_headers](public/_headers) (automatically copied to `dist/_headers` during `vite build`), matching `docs/TDD.md` §14.2:

```text
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; worker-src 'self' blob:; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

- `/index.html`: `Cache-Control: no-cache`
- `/assets/*`: `Cache-Control: public, max-age=31536000, immutable`

## Usage Examples

### Web UI
1. Open the app (`npm run dev` or `npm run preview`).
2. Select **Play vs Computer** (Easy / Medium / Hard) or **Two Players**.
3. Choose **Classic** (default - pick `You (Black)` or `Computer (Black)` as first move in CPU mode and play immediately) or **Pro (Swap2)** (tournament Swap2 opening), then click **Start Game**.
4. Use **Undo**, **Hint**, **Zoom in**, **Sound**, **How to Play**, and **More** (Offer Draw, Resign, Clear Local Data).
5. Keyboard controls: `Tab` into the board, Arrow keys to navigate intersections, `Enter` or `Space` to place, `Esc` to cancel preview or close dialogs.

### Standalone CLI Tools

```bash
# Inspect and validate Classic or Pro (Swap2) games
npm run cli:domain -- --help
npm run cli:domain -- --opening basic --moves "H8,I8,H9"
npm run cli:domain -- --opening swap2 --moves "H8,I8,H9" --add-two "G7,J9" --choose white

# Evaluate a position or run AI move calculation from CLI
npm run cli:engine -- --help
npm run cli:engine -- --level medium --moves "H8,I8,H9" --choose black --seed 42
```
