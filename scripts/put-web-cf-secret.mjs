// Stores the proxy key as the Cloudflare Worker secret PROXY_API_KEY for the phone page (web/cloudflare). The key comes from the
// generated proxy config (npm run proxy-config) and goes to wrangler on stdin: it is never printed, logged or written anywhere else.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '..');
const configPath = path.join(repo, 'electron', 'dataSources', 'proxyConfig.generated.cjs');
if (!existsSync(configPath)) {
  console.error('No generated proxy config. Run npm run proxy-config first.');
  process.exit(1);
}
const key = createRequire(import.meta.url)(configPath).PROXY_API_KEY;
if (!key) {
  console.error('The generated proxy config has no PROXY_API_KEY.');
  process.exit(1);
}

const child = spawn('npx', ['wrangler', 'secret', 'put', 'PROXY_API_KEY', '--config', 'web/cloudflare/wrangler.jsonc'], {
  cwd: repo,
  stdio: ['pipe', 'inherit', 'inherit'],
  shell: process.platform === 'win32',
});
child.stdin.end(key);
child.on('exit', (code) => process.exit(code ?? 1));
