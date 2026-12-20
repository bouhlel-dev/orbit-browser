# Orbit benchmarks

Measured on the development machine and recorded here so regressions are
visible. Numbers are from **Milestone 1/2**; re-run the commands below after
changes and update the table.

## Environment

|          |                                              |
| -------- | -------------------------------------------- |
| OS       | Windows (desktop session, NTFS)              |
| CPU      | Development laptop class (see machine)       |
| Node.js  | v24.18.0                                     |
| pnpm     | 10.15.0                                      |
| Rust     | rustc 1.100.1 / cargo 1.100.1 (x86_64-pc-windows-gnu) |
| Electron | 38.8.6                                       |
| Build    | `electron-vite build` (production, minified) |

## Interaction budgets

| Path                                | Budget   | Measured                                              | How it is measured                                            |
| ----------------------------------- | -------- | ----------------------------------------------------- | ------------------------------------------------------------- |
| Omnibox ranking, 5,000 history rows (JS) | < 50 ms  | **14.8 ms** best / **17.3 ms** median / 30.2 ms worst | `node --experimental-strip-types` script, warm JIT, best-of-9 |
| Omnibox ranking, 5,000 history rows (Rust core, criterion) | < 50 ms | **26.2 ms** low / **27.0 ms** est / 28.0 ms high | `cargo bench -p orbit-core --bench ranking -- --noplot` (optimized, gnu) |
| Omnibox suggestion debounce         | -        | 30 ms                                                 | `Toolbar.tsx` before `omnibox:suggest`                        |
| Jump palette open                   | < 100 ms | < 1 frame + 20 ms focus timer                         | e2e timing, input -> visible                                  |
| Theme switch (CSS variables)        | < 300 ms | same frame (no React re-render)                       | token unit tests + e2e attribute assertion                    |
| Window -> usable shell (cold)       | < 3 s    | **~1.5 s** (Electron/Chromium startup dominates)      | boot trace: module load -> `boot:window-created`              |

The omnibox test hard-fails at 50 ms for 5,000 rows
(`packages/shared/src/omnibox.test.ts`), using the _best of three_ runs to
reduce noise from CI scheduling.

## Test suite

| Suite                                    | Count               | Wall time   |
| ---------------------------------------- | ------------------- | ----------- |
| `packages/shared`                        | 24                  | ~0.9 s      |
| `packages/ipc-contract`                  | 6                   | ~0.7 s      |
| `packages/ui-theme`                      | 7                   | ~0.8 s      |
| `crates/orbit-core` (Rust)               | 11                  | ~0.01 s     |
| Playwright e2e (real Electron, 1 worker) | 7                   | **~5 s**    |
| **Total**                                | **37 unit + 11 Rust + 7 e2e** |       |

The e2e suite launches the production entry (`out/main/index.js`) with an
isolated profile, `ORBIT_E2E=1` and hardware acceleration disabled.

## Bundle sizes (production)

| Artifact                           | Size            | Notes                                               |
| ---------------------------------- | --------------- | --------------------------------------------------- |
| `out/main/index.js`                | 185.4 kB        | bundles workspace packages; `sql.js` stays external |
| `out/main/sql-wasm.wasm`           | 688.3 kB        | copied next to the main bundle                      |
| `out/preload/index.js`             | 2.8 kB          | typed bridge only                                   |
| `out/renderer/assets/index-*.js`   | 880.3 kB        | React 19 + M3 utilities + app code, minified        |
| `out/renderer/assets/index-*.css`  | 170.9 kB        | M3 base styles + app styles (no decorative gradients) |
| `material-symbols-rounded-*.woff2` | 4.6 MB          | full icon set; subsetting is a later win            |
| Noto Sans JP subsets               | ~70-95 kB each  | loaded on demand by glyph range                     |

Renderer code-splitting and icon-font subsetting are planned before the
installer milestone; the shell currently favours a single fast local load.

## Reproduce

```bash
pnpm typecheck
pnpm test
pnpm e2e

# omnibox micro-benchmark (5,000 rows)
node --experimental-strip-types <script using packages/shared/src/omnibox.ts>

# Rust core tests + benchmark
cargo test -p orbit-core
cargo bench -p orbit-core --bench ranking -- --noplot

# sizes
Get-ChildItem apps/browser/out/main, apps/browser/out/preload
Get-ChildItem apps/browser/out/renderer/assets -Filter *.js
```

The benchmark harness writes the boot trace to
`<profile>/orbit-main.log` when `ORBIT_E2E=1`, including timestamps for
`module-loaded`, `app:ready`, `boot:db-open` and `boot:window-created`.
