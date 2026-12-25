import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const serverPath = path.join(rootDir, 'dist', 'server.mjs');
const appHtmlPath = path.join(rootDir, 'dist', 'app.html');
const pluginJsonPath = path.join(rootDir, 'plugin.json');
const mcpConfigPath = path.join(rootDir, 'mcp_config.json');

function sendRpc(proc, msg) {
  proc.stdin.write(`${JSON.stringify(msg)}\n`);
}

function collectResponses(proc, expectedIds, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const found = new Map();
    let buffer = '';
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for RPC ids: ${Array.from(expectedIds).filter((id) => !found.has(id)).join(', ')}`));
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed.id !== undefined && expectedIds.has(parsed.id)) {
            found.set(parsed.id, parsed);
            if (found.size === expectedIds.size) {
              clearTimeout(timer);
              resolve(found);
            }
          }
        } catch {
          // ignore non-json stdout if any
        }
      }
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

test('plugin manifests and built assets are valid', () => {
  const plugin = JSON.parse(fs.readFileSync(pluginJsonPath, 'utf8'));
  assert.equal(plugin.name, 'threads-control-room');
  assert.ok(plugin.description.length > 10);
  assert.ok(fs.existsSync(path.join(rootDir, plugin.logo)));

  const allowedKeys = new Set([
    'name', 'displayName', 'description', 'version', 'author',
    'homepage', 'repository', 'logo', 'suggestedPrompts', 'disabled',
  ]);
  for (const key of Object.keys(plugin)) {
    assert.ok(allowedKeys.has(key), `Unexpected top-level field in plugin.json: ${key}`);
  }

  const mcp = JSON.parse(fs.readFileSync(mcpConfigPath, 'utf8'));
  assert.ok(mcp.mcpServers['control-room']);
  assert.equal(mcp.mcpServers['control-room'].command, 'node');

  assert.ok(fs.existsSync(serverPath), 'dist/server.mjs must exist');
  assert.ok(fs.existsSync(appHtmlPath), 'dist/app.html must exist');
  const html = fs.readFileSync(appHtmlPath, 'utf8');
  assert.ok(!html.includes('/*__INLINE_CSS__*/'), 'CSS placeholder must be replaced');
  assert.ok(!html.includes('/*__INLINE_JS__*/'), 'JS placeholder must be replaced');
});

test('MCP server supports end-to-end thread, artifact, resource, and markdown export', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'threads-cr-test-'));
  const exportPath = path.join(tmpDir, 'docs', 'THREADS.md');
  const proc = spawn(process.execPath, [serverPath, `--data-dir=${tmpDir}`], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  try {
    const ids = new Set([1, 2, 3, 4, 5, 6, 7]);
    const wait = collectResponses(proc, ids);

    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'test-client', version: '1.0.0' },
      },
    });
    sendRpc(proc, { jsonrpc: '2.0', method: 'notifications/initialized', params: {} });
    sendRpc(proc, { jsonrpc: '2.0', id: 2, method: 'resources/list', params: {} });
    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 3,
      method: 'resources/read',
      params: { uri: 'ui://threads-control-room/app.html' },
    });
    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'thread_upsert',
        arguments: {
          project: 'demo-app',
          title: 'Build Auth API',
          brief: 'Add JWT refresh flow and pass unit tests.',
          status: 'running',
          branch: 'feat/auth',
          tags: ['backend', 'auth'],
        },
      },
    });
    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'artifact_register',
        arguments: {
          project: 'demo-app',
          title: 'Auth PRD',
          type: 'prd',
          summary: 'Token lifecycle and refresh rotation rules.',
          path: path.join(tmpDir, 'PRD.md'),
        },
      },
    });
    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'thread_list',
        arguments: { project: 'demo-app', status: 'running' },
      },
    });
    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: {
        name: 'export_markdown',
        arguments: { project: 'demo-app', outputPath: exportPath },
      },
    });

    const res = await wait;

    assert.equal(res.get(2).result.resources[0].uri, 'ui://threads-control-room/app.html');
    assert.equal(res.get(3).result.contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.ok(res.get(3).result.contents[0].text.includes('Threads Control Room'));

    assert.equal(res.get(4).result.structuredContent.thread.title, 'Build Auth API');
    assert.equal(res.get(5).result.structuredContent.artifact.type, 'prd');
    assert.equal(res.get(6).result.structuredContent.threads.length, 1);

    assert.ok(fs.existsSync(exportPath));
    const md = fs.readFileSync(exportPath, 'utf8');
    assert.ok(md.includes('Build Auth API'));
    assert.ok(md.includes('Auth PRD'));
  } finally {
    proc.kill('SIGTERM');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
