/**
 * @file .agents/skills/post-publish-check/api-check.mjs
 * @description Checks a running Matterbridge container through its frontend API: /api/login, /api/settings (version vs npm) and /api/plugins (all connected).
 * Usage: node api-check.mjs <latest|dev> [port] [timeoutSeconds]
 * Exit code: 0 when everything is ok, 1 otherwise.
 */

/* oxlint-disable no-console */
/* oxlint-disable unicorn/no-process-exit */

import { execFileSync } from 'node:child_process';

const tag = process.argv[2];
const port = process.argv[3] ?? '8283';
const timeoutSeconds = Number(process.argv[4] ?? 150);
if (tag !== 'latest' && tag !== 'dev') {
  console.error('Usage: node api-check.mjs <latest|dev> [port] [timeoutSeconds]');
  process.exit(2);
}
const base = `http://localhost:${port}`;
let failed = false;
const fail = (message) => {
  failed = true;
  console.log(`FAIL ${message}`);
};

// Expected version: the one published on npm for the dist-tag.
let expected = '';
try {
  expected = execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['view', `matterbridge@${tag}`, 'version'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim();
} catch (error) {
  fail(`npm view matterbridge@${tag} version: ${error.message}`);
}

const get = async (path, init) => {
  const response = await fetch(`${base}${path}`, { ...init, signal: AbortSignal.timeout(10000) });
  return response.json();
};

// Login first: the frontend authorizes by client IP and logs a warning for unauthorized requests.
// Retry until the frontend is listening (the container may have just started).
const deadline = Date.now() + timeoutSeconds * 1000;
let login;
for (;;) {
  try {
    login = await get('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: '' }) });
    break;
  } catch (error) {
    if (Date.now() > deadline) {
      fail(`/api/login unreachable: ${error.message}`);
      process.exit(1);
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}
console.log(`${login.valid ? 'ok  ' : 'FAIL'} /api/login valid=${login.valid}`);
if (!login.valid) fail('/api/login rejected the empty password');

// Settings: the running version must be the npm version for the tag.
try {
  const settings = await get('/api/settings');
  const info = settings.matterbridgeInformation ?? {};
  const version = info.matterbridgeVersion;
  const baseVersion = expected.split('-')[0];
  const versionStr = String(version ?? '');
  const match =
    Boolean(expected) &&
    (tag === 'latest' ? versionStr === expected : versionStr === expected || versionStr.startsWith(`${baseVersion}-dev-`) || versionStr.startsWith(`${baseVersion}-git-`));
  console.log(
    `${match ? 'ok  ' : 'FAIL'} /api/settings matterbridgeVersion=${version} npm@${tag}=${expected} mode=${info.bridgeMode} node=${settings.systemInformation?.nodeVersion}`,
  );
  if (!match) fail(`version ${version} does not match npm ${tag} ${expected}`);
} catch (error) {
  fail(`/api/settings: ${error.message}`);
}

// Plugins: poll until every plugin is connected (enabled, loaded, started, configured, no error).
const connected = (plugin) => plugin.enabled && plugin.loaded && plugin.started && plugin.configured && !plugin.error;
let plugins = [];
for (;;) {
  try {
    plugins = await get('/api/plugins');
    if (plugins.length > 0 && plugins.every(connected)) break;
  } catch {
    // keep polling until the deadline
  }
  if (Date.now() > deadline) break;
  await new Promise((resolve) => setTimeout(resolve, 5000));
}
const bad = plugins.filter((plugin) => plugin.enabled && !connected(plugin));
console.log(`${bad.length === 0 && plugins.length > 0 ? 'ok  ' : 'FAIL'} /api/plugins connected ${plugins.filter(connected).length}/${plugins.length}`);
for (const plugin of bad)
  fail(
    `plugin ${plugin.name} not connected ${JSON.stringify({ enabled: plugin.enabled, loaded: plugin.loaded, started: plugin.started, configured: plugin.configured, error: plugin.error })}`,
  );
if (plugins.length === 0) fail('/api/plugins returned no plugins');

process.exit(failed ? 1 : 0);
