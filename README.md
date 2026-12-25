# Threads Control Room

> **Claude-style Projects, Parallel Threads, and a Unified Artifacts Library — built natively as an open-source Google Antigravity plugin.**

Stop losing flow while vibe coding. Talk to one **Coordinator** conversation, split independent work into **parallel background threads**, share **lean token-efficient briefs**, verify each thread explicitly, and keep every PRD, plan, diagram, and report inside one **Unified Artifacts Library** right in Antigravity's side pane.

---

## Features

- **Parallel Background Threads:** Spawn real background conversations in the same project directly from the Control Room side pane (`target: "new"` via MCP Apps).
- **Unified Artifacts Library:** Register PRDs, plans, designs, code specs, diagrams, and reports once — any thread can reuse them or open them directly in the side pane (`toggle-aux-pane`).
- **Token-Lean by Design:** Attaches artifact paths and crisp scoped briefs instead of re-sending huge chat transcripts.
- **Verification Gate Badges:** Every thread tracks `unverified` / `passed` / `failed` separately from its task status (`queued` / `running` / `waiting` / `done` / `blocked`).
- **Project Switcher:** Separate boards per project/app inside the same persistent store (`${PLUGIN_DATA}`).
- **Markdown Snapshot Export:** Sync `docs/THREADS.md` into your repo with one tool call (`export_markdown`).
- **Cross-Platform & Zero Runtime Deps:** Pre-bundled `dist/server.mjs` and single-file `dist/app.html` run on **Node.js 18+** across **Windows, macOS, and Linux**.

---

## Quick Install

**Requirement:** [Node.js](https://nodejs.org/) `>= 18` and [Git](https://git-scm.com/).

### macOS & Linux

```bash
curl -fsSL https://raw.githubusercontent.com/fritzuu/threads-control-room/main/scripts/install.sh | bash
```

Or manually:

```bash
git clone https://github.com/fritzuu/threads-control-room.git ~/.gemini/config/plugins/threads-control-room
```

### Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/fritzuu/threads-control-room/main/scripts/install.ps1 | iex
```

Or manually:

```powershell
git clone https://github.com/fritzuu/threads-control-room.git "$env:USERPROFILE\.gemini\config\plugins\threads-control-room"
```

After installing, open **Google Antigravity**:
- Click **`+`** in the conversation side pane → select **Threads**.
- Or open **Threads Control Room** from the left sidebar (full-page view).

*(If the UI hasn't picked up the newly cloned plugin folder yet, refresh the UI or restart Antigravity once.)*

---

## How to Use (Vibe Coding Flow)

1. **Start a project board** in the **Threads** side pane (or ask the agent: *"Open Threads Control Room and start a project board for my app"*).
2. **Register key artifacts** (`docs/PRD.md`, `docs/PLAN.md`, `docs/DESIGN.md`) in the **Artifacts** tab.
3. **Split work into parallel threads:**
   - Either tell the Coordinator agent: *"Break this feature into parallel threads with lean briefs and track them in the Control Room."*
   - Or click **`+ New Thread`** in the side pane, attach only the relevant artifacts, and hit **Save & Spawn Thread** to launch a background conversation immediately.
4. **Verify before merging:** Track `verify: passed` badges and optionally run `export_markdown` to save a live snapshot at `docs/THREADS.md`.

---

## MCP Tools Reference

| Tool | Visibility | Purpose |
| :--- | :--- | :--- |
| `open_control_room` | model + app | Open the Control Room UI (`aux_pane` & `global` entrypoints) |
| `thread_upsert` | model + app | Create or update a thread (`status`, `verifyStatus`, `branch`, `conversationId`) |
| `thread_list` | model + app | List/filter threads with compact token-lean output |
| `artifact_register` | model + app | Add/update an artifact in the Unified Artifacts Library |
| `artifact_list` | model + app | Search/filter artifacts across the project |
| `export_markdown` | model + app | Export a readable Markdown snapshot (e.g. `docs/THREADS.md`) |
| `app_*` | app only | Fast UI operations (`app_get_state`, status toggle, delete, project switch) |

---

## Development & Contributing

```bash
git clone https://github.com/fritzuu/threads-control-room.git
cd threads-control-room
npm install
npm run check   # runs typecheck + build + tests
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [ROADMAP.md](ROADMAP.md) to help shape v0.2 and v0.3.

## License

[MIT](LICENSE)
