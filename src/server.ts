import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { ControlRoomStore, summarizeStateForModel } from './store.js';

const APP_URI = 'ui://threads-control-room/app.html';
const APP_MIME = 'text/html;profile=mcp-app';

function parseArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith(prefix)) {
      return arg.slice(prefix.length);
    }
  }
  return undefined;
}

const dataDir =
  parseArg('data-dir') ||
  process.env.THREADS_DATA_DIR ||
  path.join(process.cwd(), '.threads-control-room');

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const appHtmlPath =
  process.env.THREADS_APP_HTML ||
  path.join(currentDir, 'app.html');

const store = new ControlRoomStore(dataDir);

const StatusEnum = z.enum(['queued', 'running', 'waiting', 'done', 'blocked']);
const VerifyEnum = z.enum(['unverified', 'passed', 'failed']);
const ArtifactTypeEnum = z.enum([
  'prd',
  'plan',
  'design',
  'code',
  'diagram',
  'report',
  'other',
]);

const OpenControlRoomSchema = z.object({
  project: z.string().min(1).max(80).optional(),
});

const ThreadUpsertSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  project: z.string().min(1).max(80).optional(),
  title: z.string().min(1).max(140),
  brief: z.string().min(1).max(2000),
  status: StatusEnum.optional(),
  verifyStatus: VerifyEnum.optional(),
  parentId: z.string().min(1).max(64).optional(),
  branch: z.string().min(1).max(120).optional(),
  conversationId: z.string().min(1).max(120).optional(),
  summary: z.string().max(1000).optional(),
  tags: z.array(z.string().min(1).max(40)).max(12).optional(),
  artifactIds: z.array(z.string().min(1).max(64)).max(24).optional(),
});

const ThreadListSchema = z.object({
  project: z.string().min(1).max(80).optional(),
  status: StatusEnum.optional(),
  query: z.string().max(120).optional(),
});

const ArtifactRegisterSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  project: z.string().min(1).max(80).optional(),
  title: z.string().min(1).max(140),
  type: ArtifactTypeEnum,
  summary: z.string().min(1).max(1000),
  path: z.string().max(500).optional(),
  uri: z.string().max(600).optional(),
  threadId: z.string().min(1).max(64).optional(),
  tags: z.array(z.string().min(1).max(40)).max(12).optional(),
});

const ArtifactListSchema = z.object({
  project: z.string().min(1).max(80).optional(),
  type: ArtifactTypeEnum.optional(),
  threadId: z.string().min(1).max(64).optional(),
  query: z.string().max(120).optional(),
});

const ExportMarkdownSchema = z.object({
  outputPath: z.string().min(1).max(500),
  project: z.string().min(1).max(80).optional(),
});

const AppUpdateStatusSchema = z.object({
  id: z.string().min(1).max(64),
  status: StatusEnum,
  verifyStatus: VerifyEnum.optional(),
  summary: z.string().max(1000).optional(),
});

const AppDeleteSchema = z.object({
  id: z.string().min(1).max(64),
});

const AppSetProjectSchema = z.object({
  project: z.string().min(1).max(80),
});

const TOOL_DEFINITIONS = [
  {
    name: 'open_control_room',
    title: 'Threads Control Room',
    description:
      'Open the Threads Control Room UI (Claude-style parallel threads & unified artifacts library). Pass optional project name to focus.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'Optional project name to focus.' },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: { resourceUri: APP_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Threads' },
          { type: 'global', title: 'Threads Control Room' },
        ],
      },
    },
  },
  {
    name: 'thread_upsert',
    title: 'Create or update parallel thread',
    description:
      'Create or update a thread in the Control Room registry with a lean brief, status, verification gate, branch, and conversationId.',
    inputSchema: {
      type: 'object',
      required: ['title', 'brief'],
      properties: {
        id: { type: 'string' },
        project: { type: 'string' },
        title: { type: 'string' },
        brief: { type: 'string' },
        status: { type: 'string', enum: ['queued', 'running', 'waiting', 'done', 'blocked'] },
        verifyStatus: { type: 'string', enum: ['unverified', 'passed', 'failed'] },
        parentId: { type: 'string' },
        branch: { type: 'string' },
        conversationId: { type: 'string' },
        summary: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        artifactIds: { type: 'array', items: { type: 'string' } },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: { resourceUri: APP_URI, visibility: ['model', 'app'] },
    },
  },
  {
    name: 'thread_list',
    title: 'List parallel threads',
    description: 'List tracked parallel threads with compact token-lean summaries.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string' },
        status: { type: 'string', enum: ['queued', 'running', 'waiting', 'done', 'blocked'] },
        query: { type: 'string' },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: { visibility: ['model', 'app'] },
    },
  },
  {
    name: 'artifact_register',
    title: 'Register artifact',
    description:
      'Register a PRD, plan, design doc, code spec, diagram, or report in the Unified Artifacts Library so other threads can reuse it.',
    inputSchema: {
      type: 'object',
      required: ['title', 'type', 'summary'],
      properties: {
        id: { type: 'string' },
        project: { type: 'string' },
        title: { type: 'string' },
        type: { type: 'string', enum: ['prd', 'plan', 'design', 'code', 'diagram', 'report', 'other'] },
        summary: { type: 'string' },
        path: { type: 'string' },
        uri: { type: 'string' },
        threadId: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: { resourceUri: APP_URI, visibility: ['model', 'app'] },
    },
  },
  {
    name: 'artifact_list',
    title: 'List artifacts',
    description: 'Search and filter artifacts in the Unified Artifacts Library.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string' },
        type: { type: 'string', enum: ['prd', 'plan', 'design', 'code', 'diagram', 'report', 'other'] },
        threadId: { type: 'string' },
        query: { type: 'string' },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: { visibility: ['model', 'app'] },
    },
  },
  {
    name: 'export_markdown',
    title: 'Export THREADS.md snapshot',
    description:
      'Write a human-readable Markdown snapshot (e.g. docs/THREADS.md) of active threads and artifacts.',
    inputSchema: {
      type: 'object',
      required: ['outputPath'],
      properties: {
        outputPath: { type: 'string', description: 'Absolute path ending in .md' },
        project: { type: 'string' },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: { visibility: ['model', 'app'] },
    },
  },
  {
    name: 'app_get_state',
    title: 'App: Get state',
    description: 'App-only tool returning the complete Control Room state.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    _meta: {
      ui: { visibility: ['app'] },
    },
  },
  {
    name: 'app_update_thread_status',
    title: 'App: Update thread status',
    description: 'App-only quick status/verification update.',
    inputSchema: {
      type: 'object',
      required: ['id', 'status'],
      properties: {
        id: { type: 'string' },
        status: { type: 'string', enum: ['queued', 'running', 'waiting', 'done', 'blocked'] },
        verifyStatus: { type: 'string', enum: ['unverified', 'passed', 'failed'] },
        summary: { type: 'string' },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: { visibility: ['app'] },
    },
  },
  {
    name: 'app_delete_thread',
    title: 'App: Delete thread',
    description: 'App-only tool to delete a thread.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string' } },
      additionalProperties: false,
    },
    _meta: {
      ui: { visibility: ['app'] },
    },
  },
  {
    name: 'app_delete_artifact',
    title: 'App: Delete artifact',
    description: 'App-only tool to delete an artifact.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string' } },
      additionalProperties: false,
    },
    _meta: {
      ui: { visibility: ['app'] },
    },
  },
  {
    name: 'app_set_active_project',
    title: 'App: Set active project',
    description: 'App-only tool to switch or create the active project.',
    inputSchema: {
      type: 'object',
      required: ['project'],
      properties: { project: { type: 'string' } },
      additionalProperties: false,
    },
    _meta: {
      ui: { visibility: ['app'] },
    },
  },
];

function okResult(text: string, structuredContent: Record<string, unknown>) {
  return {
    content: [{ type: 'text' as const, text }],
    structuredContent,
  };
}

function errorResult(message: string) {
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `Error: ${message}` }],
  };
}

const server = new Server(
  {
    name: 'threads-control-room',
    version: '0.1.0',
  },
  {
    capabilities: {
      tools: {},
      resources: {},
    },
  },
);

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: APP_URI,
      name: 'Threads Control Room App',
      description: 'Interactive side pane and global view for parallel threads and artifacts.',
      mimeType: APP_MIME,
      _meta: {
        ui: {
          prefersBorder: false,
        },
      },
    },
  ],
}));

server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
  if (req.params.uri !== APP_URI) {
    throw new Error(`Unknown resource URI: ${req.params.uri}`);
  }
  const html = fs.readFileSync(appHtmlPath, 'utf8');
  return {
    contents: [
      {
        uri: APP_URI,
        mimeType: APP_MIME,
        text: html,
      },
    ],
  };
});

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: TOOL_DEFINITIONS,
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const name = req.params.name;
  const rawArgs = req.params.arguments ?? {};

  try {
    switch (name) {
      case 'open_control_room': {
        const parsed = OpenControlRoomSchema.parse(rawArgs);
        const state = parsed.project ? store.setActiveProject(parsed.project) : store.load();
        return okResult(summarizeStateForModel(state, parsed.project), { state });
      }
      case 'thread_upsert': {
        const parsed = ThreadUpsertSchema.parse(rawArgs);
        const { state, thread, created } = store.upsertThread(parsed);
        const text = `${created ? 'Created' : 'Updated'} thread [${thread.id}] "${thread.title}" (${thread.status}/${thread.verifyStatus}) in project "${thread.project}".`;
        return okResult(text, { state, thread, created });
      }
      case 'thread_list': {
        const parsed = ThreadListSchema.parse(rawArgs);
        const threads = store.listThreads(parsed);
        const lines = threads.length === 0
          ? ['No matching threads found.']
          : threads.map(
              (t) =>
                `- [${t.id}] (${t.status}/${t.verifyStatus}) ${t.title}${t.branch ? ` @${t.branch}` : ''}`,
            );
        return okResult(lines.join('\n'), { threads, state: store.load() });
      }
      case 'artifact_register': {
        const parsed = ArtifactRegisterSchema.parse(rawArgs);
        const { state, artifact, created } = store.registerArtifact(parsed);
        const text = `${created ? 'Registered' : 'Updated'} artifact [${artifact.id}] (${artifact.type}) "${artifact.title}" in project "${artifact.project}".`;
        return okResult(text, { state, artifact, created });
      }
      case 'artifact_list': {
        const parsed = ArtifactListSchema.parse(rawArgs);
        const artifacts = store.listArtifacts(parsed);
        const lines = artifacts.length === 0
          ? ['No matching artifacts found.']
          : artifacts.map(
              (a) =>
                `- [${a.id}] (${a.type}) ${a.title}${a.path ? ` -> ${a.path}` : ''}`,
            );
        return okResult(lines.join('\n'), { artifacts, state: store.load() });
      }
      case 'export_markdown': {
        const parsed = ExportMarkdownSchema.parse(rawArgs);
        const { filePath } = store.exportMarkdown(parsed.outputPath, parsed.project);
        return okResult(`Exported snapshot to ${filePath}`, { filePath, state: store.load() });
      }
      case 'app_get_state': {
        const state = store.load();
        return okResult(summarizeStateForModel(state), { state });
      }
      case 'app_update_thread_status': {
        const parsed = AppUpdateStatusSchema.parse(rawArgs);
        const { state, thread } = store.updateThreadStatus(
          parsed.id,
          parsed.status,
          parsed.verifyStatus,
          parsed.summary,
        );
        if (!thread) return errorResult(`Thread not found: ${parsed.id}`);
        return okResult(`Updated ${thread.id} -> ${thread.status}/${thread.verifyStatus}`, {
          state,
          thread,
        });
      }
      case 'app_delete_thread': {
        const parsed = AppDeleteSchema.parse(rawArgs);
        const { state, deleted } = store.deleteThread(parsed.id);
        return okResult(deleted ? `Deleted thread ${parsed.id}` : `Thread not found: ${parsed.id}`, {
          state,
          deleted,
        });
      }
      case 'app_delete_artifact': {
        const parsed = AppDeleteSchema.parse(rawArgs);
        const { state, deleted } = store.deleteArtifact(parsed.id);
        return okResult(
          deleted ? `Deleted artifact ${parsed.id}` : `Artifact not found: ${parsed.id}`,
          { state, deleted },
        );
      }
      case 'app_set_active_project': {
        const parsed = AppSetProjectSchema.parse(rawArgs);
        const state = store.setActiveProject(parsed.project);
        return okResult(`Switched active project to ${state.activeProject}`, { state });
      }
      default:
        return errorResult(`Unknown tool: ${name}`);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return errorResult(message);
  }
});

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(`[threads-control-room] fatal: ${err instanceof Error ? err.stack : String(err)}\n`);
  process.exit(1);
});
