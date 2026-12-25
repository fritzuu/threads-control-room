---
name: thread-coordinator
description: >-
  Run a Claude-style Projects, Parallel Threads, and Unified Artifacts workflow
  in Google Antigravity using the Threads Control Room MCP App. Use when
  breaking a project into concurrent tasks, tracking parallel subagents or
  background conversations, registering shared artifacts, or keeping token usage
  lean while vibe coding.
---

# Thread Coordinator Workflow

Follow this 4-step loop whenever the user wants parallel, multi-threaded progress from a single coordinator conversation:

## 1. Scope & Check the Board
1. Call `thread_list` and `artifact_list` for the active project (or `open_control_room` so the user sees the live side pane).
2. Identify what already exists in the **Unified Artifacts Library** before generating anything new.

## 2. Decompose into Lean Parallel Threads
Split independent work into small, non-overlapping threads:
- **Never** let two parallel threads edit the same file unless isolated on separate branches/worktrees.
- Call `thread_upsert` for each task with:
  - `title`: crisp action phrase (3–6 words)
  - `brief`: scoped goal + acceptance criteria + exact verification command (**no full chat dump**)
  - `status`: `"running"` (or `"queued"` if waiting on a dependency)
  - `branch`: recommended feature branch (e.g. `feat/auth-refresh`)
  - `artifactIds`: only the artifacts this thread actually needs

Then delegate independent tasks concurrently with `invoke_subagent` (or let the user click **Spawn** in the **Threads** side pane to launch a background conversation via `target: "new"`).

## 3. Register Shared Outputs as Artifacts
Whenever a thread produces a reusable output (PRD, `PLAN.md`, `DESIGN.md`, diagram, prototype HTML, audit report):
1. Call `artifact_register` with its `type`, concise 1-line `summary`, `path` (or `uri`), and `threadId`.
2. Subsequent threads read that artifact directly instead of re-deriving context from chat history.

## 4. Verify & Close
Before marking a thread complete:
1. Confirm real verification ran (`test`, `typecheck`, `lint`, `build`, or headless visual QA).
2. Call `thread_upsert` with `status: "done"`, `verifyStatus: "passed"` (or `"failed"`), and a 1-sentence `summary`.
3. Optionally call `export_markdown` to update `docs/THREADS.md` in the repository.
