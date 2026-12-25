import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const distDir = path.join(rootDir, 'dist');

async function build() {
  fs.mkdirSync(distDir, { recursive: true });

  // 1. Bundle MCP server into a single ESM file (runs on Node 18+ across Win/macOS/Linux)
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src/server.ts')],
    outfile: path.join(distDir, 'server.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node18',
    sourcemap: false,
    minify: false,
    banner: {
      js: `import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);`,
    },
  });

  // 2. Bundle MCP App UI script into memory
  const uiResult = await esbuild.build({
    entryPoints: [path.join(rootDir, 'src/ui/app.ts')],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'es2020',
    write: false,
    minify: true,
  });
  const bundledJs = uiResult.outputFiles[0].text;

  // 3. Inline CSS + JS into a single CSP-safe HTML document
  const htmlTemplate = fs.readFileSync(path.join(rootDir, 'src/ui/index.html'), 'utf8');
  const css = fs.readFileSync(path.join(rootDir, 'src/ui/styles.css'), 'utf8');

  const safeJs = bundledJs.replace(/<\/script>/gi, '<\\/script>');
  const finalHtml = htmlTemplate
    .replace('/*__INLINE_CSS__*/', () => css)
    .replace('/*__INLINE_JS__*/', () => safeJs);

  fs.writeFileSync(path.join(distDir, 'app.html'), finalHtml, 'utf8');

  const serverKb = (fs.statSync(path.join(distDir, 'server.mjs')).size / 1024).toFixed(1);
  const htmlKb = (fs.statSync(path.join(distDir, 'app.html')).size / 1024).toFixed(1);
  console.log(`Built dist/server.mjs (${serverKb} KB) and dist/app.html (${htmlKb} KB)`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
