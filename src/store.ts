import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  ArtifactItem,
  ArtifactRegisterInput,
  ControlRoomState,
  ThreadItem,
  ThreadStatus,
  ThreadUpsertInput,
  VerifyStatus,
} from './types.js';

const DEFAULT_PROJECT = 'default';
const STATE_FILENAME = 'state.json';

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

export function normalizeProjectName(name?: string): string {
  const cleaned = (name ?? '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || DEFAULT_PROJECT;
}

export function createEmptyState(): ControlRoomState {
  return {
    version: 1,
    activeProject: DEFAULT_PROJECT,
    projects: [DEFAULT_PROJECT],
    threads: [],
    artifacts: [],
    updatedAt: nowIso(),
  };
}

function normalizeTags(tags?: string[]): string[] {
  if (!tags) return [];
  const seen = new Set<string>();
  for (const raw of tags) {
    const t = raw.trim().toLowerCase();
    if (t) seen.add(t);
  }
  return Array.from(seen).slice(0, 12);
}

export function toFileUri(filePath: string): string {
  const resolved = path.resolve(filePath);
  const posixPath = resolved.replace(/\\/g, '/');
  if (/^[a-zA-Z]:\//.test(posixPath)) {
    return `file:///${encodeURI(posixPath)}`;
  }
  return `file://${encodeURI(posixPath)}`;
}

export class ControlRoomStore {
  private readonly dataDir: string;
  private readonly statePath: string;

  constructor(dataDir: string) {
    this.dataDir = path.resolve(dataDir);
    this.statePath = path.join(this.dataDir, STATE_FILENAME);
    fs.mkdirSync(this.dataDir, { recursive: true });
  }

  load(): ControlRoomState {
    if (!fs.existsSync(this.statePath)) {
      const initial = createEmptyState();
      this.save(initial);
      return initial;
    }
    try {
      const raw = fs.readFileSync(this.statePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ControlRoomState>;
      const projects = Array.isArray(parsed.projects) && parsed.projects.length > 0
        ? Array.from(new Set(parsed.projects.map(normalizeProjectName)))
        : [DEFAULT_PROJECT];
      const activeProject = projects.includes(normalizeProjectName(parsed.activeProject))
        ? normalizeProjectName(parsed.activeProject)
        : projects[0]!;
      return {
        version: 1,
        activeProject,
        projects,
        threads: Array.isArray(parsed.threads) ? parsed.threads : [],
        artifacts: Array.isArray(parsed.artifacts) ? parsed.artifacts : [],
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : nowIso(),
      };
    } catch {
      const backupPath = `${this.statePath}.corrupt.${Date.now()}`;
      try {
        fs.copyFileSync(this.statePath, backupPath);
      } catch {
        // Ignore backup failure
      }
      const recovered = createEmptyState();
      this.save(recovered);
      return recovered;
    }
  }

  save(state: ControlRoomState): ControlRoomState {
    fs.mkdirSync(this.dataDir, { recursive: true });
    state.updatedAt = nowIso();
    const tmpPath = `${this.statePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.statePath);
    return state;
  }

  setActiveProject(projectName: string): ControlRoomState {
    const state = this.load();
    const normalized = normalizeProjectName(projectName);
    if (!state.projects.includes(normalized)) {
      state.projects.push(normalized);
    }
    state.activeProject = normalized;
    return this.save(state);
  }

  upsertThread(input: ThreadUpsertInput): { state: ControlRoomState; thread: ThreadItem; created: boolean } {
    const state = this.load();
    const project = normalizeProjectName(input.project ?? state.activeProject);
    if (!state.projects.includes(project)) {
      state.projects.push(project);
    }
    const ts = nowIso();
    const existingIndex = input.id
      ? state.threads.findIndex((t) => t.id === input.id)
      : -1;

    if (existingIndex >= 0) {
      const prev = state.threads[existingIndex]!;
      const updated: ThreadItem = {
        ...prev,
        project,
        title: input.title.trim(),
        brief: input.brief.trim(),
        status: input.status ?? prev.status,
        verifyStatus: input.verifyStatus ?? prev.verifyStatus,
        parentId: input.parentId ?? prev.parentId,
        branch: input.branch ?? prev.branch,
        conversationId: input.conversationId ?? prev.conversationId,
        summary: input.summary ?? prev.summary,
        tags: input.tags ? normalizeTags(input.tags) : prev.tags,
        artifactIds: input.artifactIds
          ? Array.from(new Set(input.artifactIds))
          : prev.artifactIds,
        updatedAt: ts,
      };
      state.threads[existingIndex] = updated;
      this.save(state);
      return { state, thread: updated, created: false };
    }

    const thread: ThreadItem = {
      id: input.id?.trim() || makeId('thr'),
      project,
      title: input.title.trim(),
      brief: input.brief.trim(),
      status: input.status ?? 'queued',
      verifyStatus: input.verifyStatus ?? 'unverified',
      parentId: input.parentId?.trim() || undefined,
      branch: input.branch?.trim() || undefined,
      conversationId: input.conversationId?.trim() || undefined,
      summary: input.summary?.trim() || undefined,
      tags: normalizeTags(input.tags),
      artifactIds: input.artifactIds ? Array.from(new Set(input.artifactIds)) : [],
      createdAt: ts,
      updatedAt: ts,
    };
    state.threads.unshift(thread);
    this.save(state);
    return { state, thread, created: true };
  }

  updateThreadStatus(
    id: string,
    status: ThreadStatus,
    verifyStatus?: VerifyStatus,
    summary?: string,
  ): { state: ControlRoomState; thread: ThreadItem | null } {
    const state = this.load();
    const target = state.threads.find((t) => t.id === id);
    if (!target) {
      return { state, thread: null };
    }
    target.status = status;
    if (verifyStatus) target.verifyStatus = verifyStatus;
    if (summary !== undefined) target.summary = summary.trim();
    target.updatedAt = nowIso();
    this.save(state);
    return { state, thread: target };
  }

  deleteThread(id: string): { state: ControlRoomState; deleted: boolean } {
    const state = this.load();
    const before = state.threads.length;
    state.threads = state.threads.filter((t) => t.id !== id);
    const deleted = state.threads.length !== before;
    if (deleted) {
      this.save(state);
    }
    return { state, deleted };
  }

  listThreads(filters?: {
    project?: string;
    status?: ThreadStatus;
    query?: string;
  }): ThreadItem[] {
    const state = this.load();
    const project = filters?.project ? normalizeProjectName(filters.project) : undefined;
    const query = filters?.query?.trim().toLowerCase();
    return state.threads.filter((t) => {
      if (project && t.project !== project) return false;
      if (filters?.status && t.status !== filters.status) return false;
      if (query) {
        const hay = `${t.id} ${t.title} ${t.brief} ${t.summary ?? ''} ${t.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  registerArtifact(
    input: ArtifactRegisterInput,
  ): { state: ControlRoomState; artifact: ArtifactItem; created: boolean } {
    const state = this.load();
    const project = normalizeProjectName(input.project ?? state.activeProject);
    if (!state.projects.includes(project)) {
      state.projects.push(project);
    }
    const ts = nowIso();
    const resolvedUri =
      input.uri?.trim() ||
      (input.path?.trim() ? toFileUri(input.path.trim()) : undefined);

    const existingIndex = input.id
      ? state.artifacts.findIndex((a) => a.id === input.id)
      : -1;

    if (existingIndex >= 0) {
      const prev = state.artifacts[existingIndex]!;
      const updated: ArtifactItem = {
        ...prev,
        project,
        title: input.title.trim(),
        type: input.type,
        summary: input.summary.trim(),
        path: input.path?.trim() ?? prev.path,
        uri: resolvedUri ?? prev.uri,
        threadId: input.threadId?.trim() ?? prev.threadId,
        tags: input.tags ? normalizeTags(input.tags) : prev.tags,
        updatedAt: ts,
      };
      state.artifacts[existingIndex] = updated;
      this.linkArtifactToThread(state, updated);
      this.save(state);
      return { state, artifact: updated, created: false };
    }

    const artifact: ArtifactItem = {
      id: input.id?.trim() || makeId('art'),
      project,
      title: input.title.trim(),
      type: input.type,
      summary: input.summary.trim(),
      path: input.path?.trim() || undefined,
      uri: resolvedUri,
      threadId: input.threadId?.trim() || undefined,
      tags: normalizeTags(input.tags),
      createdAt: ts,
      updatedAt: ts,
    };
    state.artifacts.unshift(artifact);
    this.linkArtifactToThread(state, artifact);
    this.save(state);
    return { state, artifact, created: true };
  }

  private linkArtifactToThread(state: ControlRoomState, artifact: ArtifactItem): void {
    if (!artifact.threadId) return;
    const thread = state.threads.find((t) => t.id === artifact.threadId);
    if (thread && !thread.artifactIds.includes(artifact.id)) {
      thread.artifactIds.push(artifact.id);
      thread.updatedAt = nowIso();
    }
  }

  deleteArtifact(id: string): { state: ControlRoomState; deleted: boolean } {
    const state = this.load();
    const before = state.artifacts.length;
    state.artifacts = state.artifacts.filter((a) => a.id !== id);
    const deleted = state.artifacts.length !== before;
    if (deleted) {
      for (const thread of state.threads) {
        thread.artifactIds = thread.artifactIds.filter((aid) => aid !== id);
      }
      this.save(state);
    }
    return { state, deleted };
  }

  listArtifacts(filters?: {
    project?: string;
    type?: ArtifactItem['type'];
    threadId?: string;
    query?: string;
  }): ArtifactItem[] {
    const state = this.load();
    const project = filters?.project ? normalizeProjectName(filters.project) : undefined;
    const query = filters?.query?.trim().toLowerCase();
    return state.artifacts.filter((a) => {
      if (project && a.project !== project) return false;
      if (filters?.type && a.type !== filters.type) return false;
      if (filters?.threadId && a.threadId !== filters.threadId) return false;
      if (query) {
        const hay = `${a.id} ${a.title} ${a.summary} ${a.path ?? ''} ${a.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  renderMarkdownSnapshot(project?: string): string {
    const state = this.load();
    const targetProject = project ? normalizeProjectName(project) : state.activeProject;
    const threads = state.threads.filter((t) => t.project === targetProject);
    const artifacts = state.artifacts.filter((a) => a.project === targetProject);

    const lines: string[] = [
      `# Threads & Artifacts — \`${targetProject}\``,
      '',
      `> Synced by **threads-control-room** at \`${nowIso()}\``,
      '',
      '## Parallel Threads',
      '',
    ];

    if (threads.length === 0) {
      lines.push('_No threads registered yet._');
    } else {
      lines.push('| ID | Title | Status | Verify | Branch | Summary |');
      lines.push('| :--- | :--- | :--- | :--- | :--- | :--- |');
      for (const t of threads) {
        const summary = (t.summary ?? t.brief).replace(/\|/g, '\\|').replace(/\s+/g, ' ').slice(0, 120);
        const branch = t.branch ? `\`${t.branch}\`` : '-';
        lines.push(`| \`${t.id}\` | ${t.title.replace(/\|/g, '\\|')} | \`${t.status}\` | \`${t.verifyStatus}\` | ${branch} | ${summary} |`);
      }
    }

    lines.push('', '## Unified Artifacts Library', '');

    if (artifacts.length === 0) {
      lines.push('_No artifacts registered yet._');
    } else {
      lines.push('| ID | Title | Type | Thread | Path / URI | Summary |');
      lines.push('| :--- | :--- | :--- | :--- | :--- | :--- |');
      for (const a of artifacts) {
        const loc = a.path ? `\`${a.path}\`` : a.uri ? a.uri : '-';
        const thr = a.threadId ? `\`${a.threadId}\`` : '-';
        const summary = a.summary.replace(/\|/g, '\\|').replace(/\s+/g, ' ').slice(0, 120);
        lines.push(`| \`${a.id}\` | ${a.title.replace(/\|/g, '\\|')} | \`${a.type}\` | ${thr} | ${loc} | ${summary} |`);
      }
    }

    lines.push('');
    return lines.join('\n');
  }

  exportMarkdown(outputPath: string, project?: string): { filePath: string; markdown: string } {
    const resolved = path.resolve(outputPath);
    if (!resolved.toLowerCase().endsWith('.md')) {
      throw new Error('export_markdown outputPath must end with .md');
    }
    const markdown = this.renderMarkdownSnapshot(project);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, markdown, 'utf8');
    return { filePath: resolved, markdown };
  }
}

export function summarizeStateForModel(state: ControlRoomState, project?: string): string {
  const target = project ? normalizeProjectName(project) : state.activeProject;
  const threads = state.threads.filter((t) => t.project === target);
  const artifacts = state.artifacts.filter((a) => a.project === target);

  const counts = {
    queued: 0,
    running: 0,
    waiting: 0,
    done: 0,
    blocked: 0,
  };
  for (const t of threads) counts[t.status] += 1;

  const lines = [
    `Project: ${target} | Threads: ${threads.length} (running:${counts.running}, queued:${counts.queued}, waiting:${counts.waiting}, done:${counts.done}, blocked:${counts.blocked}) | Artifacts: ${artifacts.length}`,
  ];
  if (threads.length > 0) {
    lines.push('Recent threads:');
    for (const t of threads.slice(0, 8)) {
      lines.push(`- [${t.id}] (${t.status}/${t.verifyStatus}) ${t.title}`);
    }
  }
  if (artifacts.length > 0) {
    lines.push('Recent artifacts:');
    for (const a of artifacts.slice(0, 6)) {
      lines.push(`- [${a.id}] (${a.type}) ${a.title}${a.path ? ` -> ${a.path}` : ''}`);
    }
  }
  return lines.join('\n');
}
