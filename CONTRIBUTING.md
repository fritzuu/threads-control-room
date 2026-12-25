# Contributing to Threads Control Room

Thanks for helping bring a fluid, open-source parallel threads workflow to Google Antigravity!

## Local Setup

```bash
npm install
npm run check
```

## Project Layout

- `plugin.json` — Official Antigravity plugin manifest (keep only supported top-level fields).
- `mcp_config.json` — Cross-platform MCP server configuration (`node` + `${PLUGIN_ROOT}` + `${PLUGIN_DATA}`).
- `src/types.ts` — Shared strict TypeScript types.
- `src/store.ts` — Atomic JSON persistence + Markdown snapshot generator.
- `src/server.ts` — MCP server (`@modelcontextprotocol/sdk` + Zod validation).
- `src/ui/` — Single-file MCP App UI (`@modelcontextprotocol/ext-apps`).
- `rules/AGENTS.md` & `skills/thread-coordinator/SKILL.md` — Coordinator workflow instructions.
- `dist/` — Pre-bundled zero-dependency outputs (`server.mjs` and `app.html`) committed so end users can install via `git clone` without running `npm install`.

## Workflow for PRs

1. Fork and create a feature branch (`feat/...` or `fix/...`).
2. Make focused changes in `src/`, `rules/`, `skills/`, or `docs/`.
3. Run `npm run check` (must pass `typecheck`, `build`, and `test`).
4. Commit the updated `dist/server.mjs` and `dist/app.html` whenever `src/` changes.
5. Open a PR describing **what changed**, **why**, and **how you verified it**.

## Good First Issues

See [ROADMAP.md](ROADMAP.md) for upcoming community-friendly improvements.
