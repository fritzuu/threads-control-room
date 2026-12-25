# Implementation Plan — `threads-control-room`

An open-source Google Antigravity plugin bringing a **Claude Projects + Parallel Threads + Unified Artifacts** workflow into Antigravity.

## Core Design Goals
- **One Coordinator, Many Parallel Threads:** Keep the main conversation clean as a coordinator while spawning isolated background threads (`target: "new"` via MCP App `sendMessage` and `invoke_subagent`).
- **Unified Artifacts Library:** Index PRDs, plans, designs, diagrams, code specs, and reports so every thread can discover and reuse prior outputs.
- **Token-Lean & Verification-First:** Short scoped briefs instead of full chat dumps, concise model-facing tool outputs, and explicit verification status (`unverified | passed | failed`) per thread.
- **Cross-Platform & Zero-Friction:** Pre-bundled `dist/server.mjs` and `dist/app.html` running on Node.js 18+ across Windows, macOS, and Linux with zero native addons.

## Milestones & Acceptance Criteria
- [x] **Environment & Repo Init:** Git repo initialized at `/Users/revanzhafran/Coding-Project/threads-control-room`.
- [x] **Server & Persistence (`src/types.ts`, `src/store.ts`, `src/server.ts`):**
  - Atomic JSON persistence under `--data-dir` (`${PLUGIN_DATA}`).
  - Strict Zod input validation on every MCP tool.
  - Project scoping, parent-child thread links, verification badges, artifact linking, and safe `docs/THREADS.md` export.
- [x] **Control Room UI (`src/ui/`):**
  - Built with `@modelcontextprotocol/ext-apps` (no hand-rolled `postMessage` bridge).
  - Self-contained single-file HTML (`dist/app.html`) respecting strict CSP.
  - Adapts automatically to Antigravity light/dark theme tokens.
  - Supports **Spawn Parallel Thread** (`target: "new"`), capability gating (graceful fallback on `global` view), quick status updates, **Artifacts Gallery**, and `toggle-aux-pane` file opening.
- [x] **Plugin Bundle & Community Docs:**
  - `plugin.json`, `mcp_config.json`, `assets/logo.svg`, `rules/AGENTS.md`, `skills/thread-coordinator/SKILL.md`.
  - `README.md` (Windows/macOS/Linux setup), `CONTRIBUTING.md`, `ROADMAP.md`, `LICENSE` (MIT), `.github/workflows/ci.yml`.
- [x] **Verification:**
  - `npm run typecheck`, `npm run build`, and `npm test` pass cleanly.
- [x] **Local Install & GitHub Publish:**
  - Symlinked into `~/.gemini/config/plugins/threads-control-room` and published to `fritzuu/threads-control-room`.
