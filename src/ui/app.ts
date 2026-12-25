import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';
import type {
  ArtifactItem,
  ArtifactType,
  ControlRoomState,
  ThreadItem,
  ThreadStatus,
  VerifyStatus,
} from '../types.js';

const THREAD_FILTERS = ['all', 'running', 'queued', 'waiting', 'done', 'blocked'] as const;
const ARTIFACT_FILTERS = ['all', 'prd', 'plan', 'design', 'code', 'diagram', 'report', 'other'] as const;

type ViewTab = 'threads' | 'artifacts';

let state: ControlRoomState = {
  version: 1,
  activeProject: 'default',
  projects: ['default'],
  threads: [],
  artifacts: [],
  updatedAt: new Date().toISOString(),
};

let activeTab: ViewTab = 'threads';
let statusFilter: (typeof THREAD_FILTERS)[number] = 'all';
let typeFilter: (typeof ARTIFACT_FILTERS)[number] = 'all';
let searchQuery = '';
let canSendMessage = false;
let canUpdateContext = false;
let canOpenLinks = false;

const el = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
};

const app = new App({ name: 'Threads Control Room', version: '0.1.0' }, {});

function showBanner(msg: string, isError = false): void {
  const b = el<HTMLDivElement>('banner');
  b.textContent = msg;
  b.classList.remove('hidden', 'error');
  if (isError) b.classList.add('error');
  window.setTimeout(() => {
    if (b.textContent === msg) b.classList.add('hidden');
  }, 4200);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractState(result: unknown): ControlRoomState | null {
  if (!result || typeof result !== 'object') return null;
  const sc = (result as { structuredContent?: Record<string, unknown> }).structuredContent;
  if (sc && sc.state && typeof sc.state === 'object') {
    return sc.state as ControlRoomState;
  }
  return null;
}

function buildLeanBrief(thread: ThreadItem, artifacts: ArtifactItem[]): string {
  const linked = artifacts.filter((a) => thread.artifactIds.includes(a.id));
  const lines = [
    `[Parallel Thread: ${thread.title}] (${thread.id})`,
    `Project: ${thread.project}${thread.branch ? ` | Branch: ${thread.branch}` : ''}`,
    `Goal & Brief: ${thread.brief}`,
  ];
  if (linked.length > 0) {
    lines.push('Relevant Artifacts (read only what you need):');
    for (const a of linked) {
      lines.push(`- [${a.type}] ${a.title}: ${a.path ?? a.uri ?? a.summary}`);
    }
  }
  lines.push(
    'Rules: Keep scope tight, verify changes with tests/build before finishing, then update this thread via thread_upsert (status: done, verifyStatus: passed/failed) and register any new artifacts.',
  );
  return lines.join('\n');
}

async function callTool<T = Record<string, unknown>>(
  name: string,
  args: Record<string, unknown>,
): Promise<T | null> {
  try {
    const res = await app.callServerTool({ name, arguments: args });
    const nextState = extractState(res);
    if (nextState) {
      state = nextState;
      render();
    }
    if ((res as { isError?: boolean }).isError) {
      const txt = (res.content?.[0] as { text?: string } | undefined)?.text ?? 'Tool error';
      showBanner(txt, true);
      return null;
    }
    return res as unknown as T;
  } catch (err) {
    showBanner(err instanceof Error ? err.message : String(err), true);
    return null;
  }
}

async function spawnBackgroundThread(thread: ThreadItem): Promise<void> {
  const projectArtifacts = state.artifacts.filter((a) => a.project === thread.project);
  const briefText = buildLeanBrief(thread, projectArtifacts);

  if (!canSendMessage) {
    try {
      await navigator.clipboard.writeText(briefText);
      showBanner('Global view cannot spawn threads directly — lean brief copied to clipboard!');
    } catch {
      showBanner('Open Threads in the conversation side pane to spawn parallel threads.', true);
    }
    return;
  }

  try {
    const res = await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text: briefText }],
      _meta: {
        'com.google.antigravity/message': { target: 'new' },
      },
    } as Parameters<typeof app.sendMessage>[0]);

    const meta = (res as { _meta?: Record<string, unknown> } | undefined)?._meta;
    const agyMeta = meta?.['com.google.antigravity/message'] as { conversationId?: string } | undefined;
    const conversationId = agyMeta?.conversationId;

    await callTool('thread_upsert', {
      id: thread.id,
      project: thread.project,
      title: thread.title,
      brief: thread.brief,
      status: 'running',
      conversationId,
      branch: thread.branch,
      tags: thread.tags,
      artifactIds: thread.artifactIds,
    });
    showBanner(
      conversationId
        ? `Spawned parallel thread (${conversationId.slice(0, 8)}...)`
        : 'Spawned parallel thread in background.',
    );
  } catch (err) {
    showBanner(err instanceof Error ? err.message : String(err), true);
  }
}

async function openArtifact(artifact: ArtifactItem): Promise<void> {
  const uri = artifact.uri;
  if (!uri) {
    showBanner('This artifact has no path or URL attached.', true);
    return;
  }

  const isFile = uri.startsWith('file://');
  const isWeb = uri.startsWith('http://') || uri.startsWith('https://');

  if (isFile || isWeb) {
    try {
      const extRequest = {
        method: 'com.google.antigravity/toggle-aux-pane',
        params: {
          tabType: isFile ? 'fileView' : 'browserView',
          uri,
        },
      };
      const result = await app.request(
        extRequest as unknown as Parameters<typeof app.request>[0],
        z.object({ isError: z.boolean().optional() }).passthrough(),
      );
      if (!result.isError) return;
    } catch {
      // Fallback below
    }
  }

  if (isWeb && canOpenLinks) {
    await app.openLink({ url: uri });
    return;
  }

  try {
    await navigator.clipboard.writeText(artifact.path ?? uri);
    showBanner('Path copied to clipboard.');
  } catch {
    showBanner(artifact.path ?? uri);
  }
}

async function attachArtifactToContext(artifact: ArtifactItem): Promise<void> {
  if (!canUpdateContext) {
    showBanner('Context attach is available in conversation side pane.', true);
    return;
  }
  const text = `[Artifact: ${artifact.title} (${artifact.type})]\n${artifact.path ? `Path: ${artifact.path}\n` : ''}${artifact.uri ? `URI: ${artifact.uri}\n` : ''}Summary: ${artifact.summary}`;
  await app.updateModelContext({
    content: [
      {
        type: 'text',
        text,
        _meta: {
          'com.google.antigravity/ui': {
            label: artifact.title,
            description: `${artifact.type} artifact`,
          },
        },
      } as NonNullable<Parameters<typeof app.updateModelContext>[0]['content']>[number],
    ],
  });
  showBanner(`Attached "${artifact.title}" to your next message.`);
}

function togglePanel(id: string, show?: boolean): void {
  const target = el<HTMLElement>(id);
  const all = ['projectForm', 'threadForm', 'artifactForm'];
  const shouldShow = show ?? target.classList.contains('hidden');
  for (const pid of all) {
    el<HTMLElement>(pid).classList.add('hidden');
  }
  if (shouldShow) target.classList.remove('hidden');
}

function render(): void {
  const project = state.activeProject;
  const projectThreads = state.threads.filter((t) => t.project === project);
  const projectArtifacts = state.artifacts.filter((a) => a.project === project);

  // Project select
  const select = el<HTMLSelectElement>('projectSelect');
  select.innerHTML = state.projects
    .map((p) => `<option value="${escapeHtml(p)}"${p === project ? ' selected' : ''}>${escapeHtml(p)}</option>`)
    .join('');

  // Stats
  el('statRunning').textContent = String(projectThreads.filter((t) => t.status === 'running').length);
  el('statQueued').textContent = String(projectThreads.filter((t) => t.status === 'queued').length);
  el('statWaiting').textContent = String(projectThreads.filter((t) => t.status === 'waiting').length);
  el('statDone').textContent = String(projectThreads.filter((t) => t.status === 'done').length);
  el('statVerified').textContent = String(projectThreads.filter((t) => t.verifyStatus === 'passed').length);
  el('statArtifacts').textContent = String(projectArtifacts.length);

  // Tabs & primary CTA
  el('tabThreads').classList.toggle('tab-active', activeTab === 'threads');
  el('tabArtifacts').classList.toggle('tab-active', activeTab === 'artifacts');
  el('tabThreads').setAttribute('aria-selected', String(activeTab === 'threads'));
  el('tabArtifacts').setAttribute('aria-selected', String(activeTab === 'artifacts'));
  el('threadsView').classList.toggle('hidden', activeTab !== 'threads');
  el('artifactsView').classList.toggle('hidden', activeTab !== 'artifacts');
  el('primaryActionBtn').textContent = activeTab === 'threads' ? '+ New Thread' : '+ Artifact';

  // Capability hint
  el('capabilityHint').textContent = canSendMessage
    ? 'Live side pane · background thread spawn ready'
    : 'Global view · copy brief mode';

  const spawnBtn = el<HTMLButtonElement>('spawnThreadSubmitBtn');
  spawnBtn.textContent = canSendMessage ? 'Save & Spawn Thread' : 'Save & Copy Brief';

  // Thread form artifact picker
  const pickWrap = el('thrArtifactPickWrap');
  const pick = el('thrArtifactPick');
  if (projectArtifacts.length === 0) {
    pickWrap.classList.add('hidden');
  } else {
    pickWrap.classList.remove('hidden');
    pick.innerHTML = projectArtifacts
      .map(
        (a) =>
          `<label class="chip-toggle"><input type="checkbox" name="thrArt" value="${escapeHtml(a.id)}" /> ${escapeHtml(a.title)} <span class="muted">(${escapeHtml(a.type)})</span></label>`,
      )
      .join('');
  }

  // Artifact form thread dropdown
  const artThread = el<HTMLSelectElement>('artThread');
  artThread.innerHTML = `<option value="">— None —</option>${projectThreads
    .map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.title)}</option>`)
    .join('')}`;

  // Filter pills
  const filterPills = el('filterPills');
  if (activeTab === 'threads') {
    filterPills.innerHTML = THREAD_FILTERS.map(
      (f) => `<button type="button" class="pill-btn${statusFilter === f ? ' active' : ''}" data-filter="${f}">${f}</button>`,
    ).join('');
  } else {
    filterPills.innerHTML = ARTIFACT_FILTERS.map(
      (f) => `<button type="button" class="pill-btn${typeFilter === f ? ' active' : ''}" data-filter="${f}">${f}</button>`,
    ).join('');
  }

  renderThreads(projectThreads, projectArtifacts);
  renderArtifacts(projectArtifacts, projectThreads);
}

function renderThreads(threads: ThreadItem[], artifacts: ArtifactItem[]): void {
  const q = searchQuery.trim().toLowerCase();
  const filtered = threads.filter((t) => {
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (!q) return true;
    return `${t.id} ${t.title} ${t.brief} ${t.summary ?? ''} ${t.tags.join(' ')}`.toLowerCase().includes(q);
  });

  const root = el('threadsView');
  if (filtered.length === 0) {
    root.innerHTML = `<div class="empty-state"><strong>No parallel threads yet</strong>Split a goal in the coordinator chat or click <code>+ New Thread</code> to spawn your first background thread.</div>`;
    return;
  }

  root.innerHTML = filtered
    .map((t) => {
      const linked = artifacts.filter((a) => t.artifactIds.includes(a.id));
      const artChips = linked
        .map(
          (a) =>
            `<button type="button" class="btn btn-ghost btn-sm" data-open-art="${escapeHtml(a.id)}">${escapeHtml(a.type)}: ${escapeHtml(a.title)}</button>`,
        )
        .join('');
      const metaParts = [`<code>${escapeHtml(t.id)}</code>`];
      if (t.branch) metaParts.push(`branch: <code>${escapeHtml(t.branch)}</code>`);
      if (t.conversationId) metaParts.push(`conv: <code>${escapeHtml(t.conversationId.slice(0, 8))}</code>`);
      if (t.tags.length > 0) metaParts.push(t.tags.map((tag) => `#${escapeHtml(tag)}`).join(' '));

      return `
        <article class="card" data-thread-id="${escapeHtml(t.id)}">
          <div class="card-top">
            <div class="card-title-group">
              <h3 class="card-title">${escapeHtml(t.title)}</h3>
              <div class="card-meta">${metaParts.join(' · ')}</div>
            </div>
            <div class="badges">
              <span class="badge badge-${t.status}">${escapeHtml(t.status)}</span>
              <span class="badge badge-${t.verifyStatus}">${escapeHtml(t.verifyStatus)}</span>
            </div>
          </div>
          <p class="card-body">${escapeHtml(t.summary || t.brief)}</p>
          ${artChips ? `<div class="card-actions">${artChips}</div>` : ''}
          <div class="card-actions">
            <button type="button" class="btn btn-primary btn-sm" data-spawn="${escapeHtml(t.id)}">${canSendMessage ? 'Spawn' : 'Copy Brief'}</button>
            <select class="control control-sm" data-status-select="${escapeHtml(t.id)}" aria-label="Thread status">
              ${(['queued', 'running', 'waiting', 'done', 'blocked'] as ThreadStatus[])
                .map((s) => `<option value="${s}"${t.status === s ? ' selected' : ''}>${s}</option>`)
                .join('')}
            </select>
            <select class="control control-sm" data-verify-select="${escapeHtml(t.id)}" aria-label="Verification status">
              ${(['unverified', 'passed', 'failed'] as VerifyStatus[])
                .map((v) => `<option value="${v}"${t.verifyStatus === v ? ' selected' : ''}>verify: ${v}</option>`)
                .join('')}
            </select>
            <button type="button" class="btn btn-ghost btn-sm" data-copy-brief="${escapeHtml(t.id)}">Brief</button>
            <button type="button" class="btn btn-ghost btn-sm btn-danger" data-del-thread="${escapeHtml(t.id)}">Delete</button>
          </div>
        </article>`;
    })
    .join('');
}

function renderArtifacts(artifacts: ArtifactItem[], threads: ThreadItem[]): void {
  const q = searchQuery.trim().toLowerCase();
  const filtered = artifacts.filter((a) => {
    if (typeFilter !== 'all' && a.type !== typeFilter) return false;
    if (!q) return true;
    return `${a.id} ${a.title} ${a.summary} ${a.path ?? ''} ${a.tags.join(' ')}`.toLowerCase().includes(q);
  });

  const root = el('artifactsView');
  if (filtered.length === 0) {
    root.innerHTML = `<div class="empty-state"><strong>Unified Artifacts Library is empty</strong>Register PRDs, plans, designs, diagrams, or reports so every parallel thread can build on them.</div>`;
    return;
  }

  root.innerHTML = filtered
    .map((a) => {
      const thread = a.threadId ? threads.find((t) => t.id === a.threadId) : undefined;
      const metaParts = [`<code>${escapeHtml(a.id)}</code>`];
      if (thread) metaParts.push(`thread: ${escapeHtml(thread.title)}`);
      if (a.path) metaParts.push(`<code>${escapeHtml(a.path)}</code>`);
      else if (a.uri) metaParts.push(`<code>${escapeHtml(a.uri)}</code>`);

      return `
        <article class="card" data-artifact-id="${escapeHtml(a.id)}">
          <div class="card-top">
            <div class="card-title-group">
              <h3 class="card-title">${escapeHtml(a.title)}</h3>
              <div class="card-meta">${metaParts.join(' · ')}</div>
            </div>
            <div class="badges">
              <span class="badge badge-type">${escapeHtml(a.type)}</span>
            </div>
          </div>
          <p class="card-body">${escapeHtml(a.summary)}</p>
          <div class="card-actions">
            ${a.uri ? `<button type="button" class="btn btn-primary btn-sm" data-open-art="${escapeHtml(a.id)}">Open</button>` : ''}
            ${canUpdateContext ? `<button type="button" class="btn btn-ghost btn-sm" data-attach-art="${escapeHtml(a.id)}">Attach to Chat</button>` : ''}
            <button type="button" class="btn btn-ghost btn-sm btn-danger" data-del-art="${escapeHtml(a.id)}">Delete</button>
          </div>
        </article>`;
    })
    .join('');
}

function bindEvents(): void {
  el('tabThreads').addEventListener('click', () => {
    activeTab = 'threads';
    render();
  });

  el('tabArtifacts').addEventListener('click', () => {
    activeTab = 'artifacts';
    render();
  });

  el('primaryActionBtn').addEventListener('click', () => {
    togglePanel(activeTab === 'threads' ? 'threadForm' : 'artifactForm');
  });

  el('newProjectBtn').addEventListener('click', () => {
    togglePanel('projectForm');
    el<HTMLInputElement>('projectNameInput').focus();
  });

  el('refreshBtn').addEventListener('click', () => {
    void callTool('app_get_state', {});
  });

  el('projectSelect').addEventListener('change', (e) => {
    const project = (e.target as HTMLSelectElement).value;
    void callTool('app_set_active_project', { project });
  });

  el('searchInput').addEventListener('input', (e) => {
    searchQuery = (e.target as HTMLInputElement).value;
    render();
  });

  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;

    const closeId = target.getAttribute('data-close');
    if (closeId) {
      togglePanel(closeId, false);
      return;
    }

    const filter = target.getAttribute('data-filter');
    if (filter) {
      if (activeTab === 'threads') statusFilter = filter as (typeof THREAD_FILTERS)[number];
      else typeFilter = filter as (typeof ARTIFACT_FILTERS)[number];
      render();
      return;
    }

    const spawnId = target.getAttribute('data-spawn');
    if (spawnId) {
      const thread = state.threads.find((t) => t.id === spawnId);
      if (thread) void spawnBackgroundThread(thread);
      return;
    }

    const copyId = target.getAttribute('data-copy-brief');
    if (copyId) {
      const thread = state.threads.find((t) => t.id === copyId);
      if (thread) {
        const text = buildLeanBrief(thread, state.artifacts.filter((a) => a.project === thread.project));
        void navigator.clipboard.writeText(text).then(
          () => showBanner('Lean brief copied.'),
          () => showBanner('Could not access clipboard.', true),
        );
      }
      return;
    }

    const delThreadId = target.getAttribute('data-del-thread');
    if (delThreadId) {
      void callTool('app_delete_thread', { id: delThreadId });
      return;
    }

    const openArtId = target.getAttribute('data-open-art');
    if (openArtId) {
      const art = state.artifacts.find((a) => a.id === openArtId);
      if (art) void openArtifact(art);
      return;
    }

    const attachArtId = target.getAttribute('data-attach-art');
    if (attachArtId) {
      const art = state.artifacts.find((a) => a.id === attachArtId);
      if (art) void attachArtifactToContext(art);
      return;
    }

    const delArtId = target.getAttribute('data-del-art');
    if (delArtId) {
      void callTool('app_delete_artifact', { id: delArtId });
    }
  });

  document.addEventListener('change', (e) => {
    const target = e.target as HTMLElement;
    const statusId = target.getAttribute('data-status-select');
    if (statusId && target instanceof HTMLSelectElement) {
      void callTool('app_update_thread_status', { id: statusId, status: target.value });
      return;
    }
    const verifyId = target.getAttribute('data-verify-select');
    if (verifyId && target instanceof HTMLSelectElement) {
      const thread = state.threads.find((t) => t.id === verifyId);
      if (thread) {
        void callTool('app_update_thread_status', {
          id: verifyId,
          status: thread.status,
          verifyStatus: target.value,
        });
      }
    }
  });

  el('projectForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = el<HTMLInputElement>('projectNameInput').value.trim();
    if (!name) return;
    el<HTMLInputElement>('projectNameInput').value = '';
    togglePanel('projectForm', false);
    void callTool('app_set_active_project', { project: name });
  });

  const submitThread = async (shouldSpawn: boolean) => {
    const title = el<HTMLInputElement>('thrTitle').value.trim();
    const brief = el<HTMLTextAreaElement>('thrBrief').value.trim();
    if (!title || !brief) return;

    const branch = el<HTMLInputElement>('thrBranch').value.trim() || undefined;
    const tagsRaw = el<HTMLInputElement>('thrTags').value;
    const tags = tagsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const artifactIds = Array.from(
      document.querySelectorAll<HTMLInputElement>('input[name="thrArt"]:checked'),
    ).map((i) => i.value);

    const res = await callTool<{ structuredContent?: { thread?: ThreadItem } }>('thread_upsert', {
      project: state.activeProject,
      title,
      brief,
      status: 'queued',
      branch,
      tags,
      artifactIds,
    });

    (el<HTMLFormElement>('threadForm')).reset();
    togglePanel('threadForm', false);

    const createdThread = res?.structuredContent?.thread;
    if (shouldSpawn && createdThread) {
      await spawnBackgroundThread(createdThread);
    }
  };

  el('threadForm').addEventListener('submit', (e) => {
    e.preventDefault();
    void submitThread(true);
  });

  el('saveThreadOnlyBtn').addEventListener('click', () => {
    void submitThread(false);
  });

  el('artifactForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = el<HTMLInputElement>('artTitle').value.trim();
    const type = el<HTMLSelectElement>('artType').value as ArtifactType;
    const summary = el<HTMLInputElement>('artSummary').value.trim();
    const artPath = el<HTMLInputElement>('artPath').value.trim() || undefined;
    const uri = el<HTMLInputElement>('artUri').value.trim() || undefined;
    const threadId = el<HTMLSelectElement>('artThread').value || undefined;
    if (!title || !summary) return;

    (el<HTMLFormElement>('artifactForm')).reset();
    togglePanel('artifactForm', false);
    void callTool('artifact_register', {
      project: state.activeProject,
      title,
      type,
      summary,
      path: artPath,
      uri,
      threadId,
    });
  });
}

function applyHostContext(): void {
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

  const caps = app.getHostCapabilities();
  canSendMessage = Boolean(caps?.message);
  canUpdateContext = Boolean(caps?.updateModelContext);
  canOpenLinks = Boolean(caps?.openLinks);
}

async function init(): Promise<void> {
  bindEvents();

  // Register handlers BEFORE connect() so no notification is missed
  app.ontoolresult = (result) => {
    const next = extractState(result);
    if (next) {
      state = next;
      render();
    }
  };

  app.onhostcontextchanged = (ctx) => {
    if (ctx.theme) applyDocumentTheme(ctx.theme);
    if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    render();
  };

  await app.connect();
  applyHostContext();
  render();
  await callTool('app_get_state', {});
}

init().catch((err) => {
  render();
  showBanner(err instanceof Error ? err.message : String(err), true);
});
