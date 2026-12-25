# Roadmap

## v0.1 — Foundation (Current)
- [x] Official Antigravity plugin bundle (`plugin.json`, `mcp_config.json`, `rules/`, `skills/`)
- [x] MCP App side pane (`aux_pane`) + sidebar (`global`) Control Room UI
- [x] Real background thread spawning via `target: "new"` (`sendMessage`)
- [x] Unified Artifacts Library with `toggle-aux-pane` file/URL preview
- [x] Verification Gate badges (`unverified` / `passed` / `failed`)
- [x] Cross-platform pre-bundled server (`dist/server.mjs`) & installers (macOS, Linux, Windows)
- [x] `export_markdown` snapshot (`docs/THREADS.md`)

## v0.2 — Deeper Thread Synergy (Good First Issues)
- [ ] Parent → child thread tree visualization in the Threads tab
- [ ] Artifact tags & drag-free quick reorder/pinning
- [ ] JSON import/export for sharing project boards across machines
- [ ] Keyboard shortcuts inside the Control Room (`n` new thread, `/` search)

## v0.3 — Multi-Branch Vibe Coding
- [ ] Optional Git worktree helper command to isolate parallel editing threads
- [ ] File-conflict warning when two `running` threads declare overlapping paths
- [ ] Auto-summary helper hook when a subagent completes
