# Threads Control Room — Coordinator Rules

When the `threads-control-room` plugin is enabled, follow this lightweight workflow to deliver Claude-style parallel threads with low token cost and high accuracy:

1. **Coordinator First:** For multi-part tasks, keep the main chat focused on scoping, delegation, and integration. Split independent work into parallel threads via `invoke_subagent` (or advise opening a spawned thread from the **Threads** side pane).
2. **Track in Control Room:** Register parallel tasks with `thread_upsert` (`queued` → `running` → `done`/`blocked`) and register shared outputs (PRDs, plans, designs, diagrams, reports) with `artifact_register`.
3. **Token-Lean Briefs:** When delegating to a child thread or subagent, send only: (a) the scoped goal, (b) relevant artifact paths/IDs, (c) explicit acceptance criteria, and (d) the verification command. Never copy-paste full conversation histories.
4. **Verification Gate:** Never mark a thread `verifyStatus: "passed"` without actually running tests, typechecks, lint, or visual checks. Keep unverified work marked `unverified` or `failed`.
5. **Sync Living Docs:** Call `export_markdown` (e.g. `docs/THREADS.md`) at milestone checkpoints so humans and external tools can read the latest board state from the repository.
