/**
 * @file .agents/skills/chip-tool/scripts/preflight.mjs
 * @description Run the chip-tool skill preflight checks and print one JSON object.
 * @author Luca Liguori
 */

// Usage: node .agents/skills/chip-tool/scripts/preflight.mjs [--port 8283] [--password ''] [--storage ./temp] [--timeout 5000]
//
// Prints one JSON object on stdout: { status, chipTool, storage, frontend, settings, plugins, devices, matter, errors }.
// status:
// - NO_CHIP_TOOL: chip-tool is not on PATH (nothing else is checked);
// - NOT_RUNNING: the Matterbridge frontend is not reachable;
// - RUNNING: the frontend is reachable but no server node is paired to this CHIP Tool controller;
// - READY: ./temp holds CHIP Tool storage and a server node has a CHIP Tool fabric (vendor 0xFFF1).
// Each matter entry carries the full /api/matter response in `api`, pairing codes included. Uses only Node.js built-ins and the native WebSocket (Node.js 22+).

import fs from 'node:fs';
import path from 'node:path';

const CHIP_TOOL_VENDOR_ID = 0xfff1;
const STORAGE_FILE = /^(chip_tool_config(\..+)?\.ini|chip_tool_kvs(-wal|-shm)?|chip_tool_history)$/;

/**
 * Read a `--name value` command line option.
 *
 * @param {string} name - The option name without dashes.
 * @param {string} fallback - The default value.
 * @returns {string} The option value.
 */
function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && index + 1 < process.argv.length ? process.argv[index + 1] : fallback;
}

const port = Number(option('port', '8283'));
const password = option('password', '');
const timeout = Number(option('timeout', '5000'));
const storageDirectory = path.resolve(option('storage', 'temp'));

/** @type {{ status: string, chipTool: string | null, storage: object, frontend: string | null, settings: object | null, plugins: object[], devices: object[], matter: object[], errors: string[] }} */
const result = { status: 'NO_CHIP_TOOL', chipTool: null, storage: {}, frontend: null, settings: null, plugins: [], devices: [], matter: [], errors: [] };

/**
 * Find an executable on PATH without spawning a shell.
 *
 * @param {string} name - The executable name.
 * @returns {string | null} The absolute path or null.
 */
function which(name) {
  const extensions = process.platform === 'win32' ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';') : [''];
  for (const dir of (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    for (const extension of extensions) {
      const file = path.join(dir, name + extension);
      try {
        fs.accessSync(file, process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK);
        if (fs.statSync(file).isFile()) return file;
      } catch {
        // Not here
      }
    }
  }
  return null;
}

/**
 * Report whether a file exists and is readable.
 *
 * @param {string} file - The file path.
 * @returns {boolean} True when readable.
 */
function readable(file) {
  try {
    fs.accessSync(file, fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Log in to the frontend over HTTP with the password.
 *
 * @param {string} base - The frontend base URL.
 * @returns {Promise<boolean | null>} True when valid, false when refused, null when unreachable.
 */
async function login(base) {
  try {
    const response = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }), signal: AbortSignal.timeout(timeout) });
    const body = await response.json();
    return body?.valid === true;
  } catch {
    return null;
  }
}

/**
 * Open an authenticated WebSocket to the frontend and return a request function.
 *
 * @param {string} base - The frontend base URL.
 * @returns {Promise<{ request: (method: string, params?: object) => Promise<unknown>, close: () => void }>} The client.
 */
async function connect(base) {
  const url = new URL(base.replace(/^http/, 'ws'));
  url.searchParams.set('password', password);
  const ws = new WebSocket(url);
  /** @type {Map<number, { resolve: (value: unknown) => void, reject: (error: Error) => void }>} */
  const pending = new Map();
  let nextId = 1;
  ws.addEventListener('message', (event) => {
    let data;
    try {
      data = JSON.parse(String(event.data));
    } catch {
      return;
    }
    const entry = pending.get(data?.id);
    if (!entry || data.dst !== 'Frontend') return;
    pending.delete(data.id);
    if (data.success) entry.resolve(data.response);
    else entry.reject(new Error(`${data.method}: ${data.error ?? 'failed'}`));
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('WebSocket connect timeout')), timeout);
    ws.addEventListener('open', () => (clearTimeout(timer), resolve(undefined)), { once: true });
    ws.addEventListener('error', () => (clearTimeout(timer), reject(new Error('WebSocket connect error (wrong --password?)'))), { once: true });
  });
  const request = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => (pending.delete(id), reject(new Error(`${method}: timeout`))), timeout);
      pending.set(id, { resolve: (value) => (clearTimeout(timer), resolve(value)), reject: (error) => (clearTimeout(timer), reject(error)) });
      ws.send(JSON.stringify({ id, method, src: 'Frontend', dst: 'Matterbridge', params }));
    });
  return { request, close: () => ws.close() };
}

/**
 * Summarize a server node and attach the full /api/matter response, pairing codes included.
 *
 * @param {Record<string, any>} matter - The /api/matter response.
 * @returns {object} The summary with the response in `api`.
 */
function summarizeMatter(matter) {
  const recent = matter.advertising === true && Date.now() - Number(matter.advertiseTime ?? 0) < 15 * 60 * 1000;
  const fabrics = (matter.fabricInformations ?? []).map((f) => ({ fabricIndex: f.fabricIndex, rootVendorId: f.rootVendorId, rootVendorName: f.rootVendorName, label: f.label }));
  return {
    id: matter.id,
    serialNumber: matter.serialNumber,
    online: matter.online,
    commissioned: matter.commissioned,
    windowOpen: Number(matter.windowStatus ?? 0) !== 0 || recent,
    chipToolFabric: fabrics.some((f) => Number(f.rootVendorId) === CHIP_TOOL_VENDOR_ID),
    fabrics,
    api: matter,
  };
}

// 1. CHIP Tool on PATH
result.chipTool = which('chip-tool');
if (!result.chipTool) {
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  process.exit(0);
}

// 2. Controller storage in ./temp (inspected directly, CHIP Tool is not started)
fs.mkdirSync(storageDirectory, { recursive: true });
const storageFiles = fs.readdirSync(storageDirectory).filter((name) => STORAGE_FILE.test(name));
result.storage = { directory: storageDirectory, present: storageFiles.some((name) => name.endsWith('.ini') || name === 'chip_tool_kvs'), files: storageFiles };

// 3. Matterbridge frontend: log in with the (empty) password, then query over the WebSocket
result.status = 'NOT_RUNNING';
for (const base of [`http://localhost:${port}`, `http://[::1]:${port}`, `https://localhost:${port}`]) {
  const valid = await login(base);
  if (valid === null) continue;
  result.frontend = base;
  if (!valid) result.errors.push('/api/login: wrong password');
  break;
}

if (result.frontend) {
  result.status = 'RUNNING';
  let client;
  try {
    client = await connect(result.frontend);
    await client.request('/api/login', { password });
    const [settings, plugins, devices] = await Promise.all([client.request('/api/settings'), client.request('/api/plugins'), client.request('/api/devices')]);

    const info = /** @type {Record<string, any>} */ (settings)?.matterbridgeInformation ?? {};
    const directory = info.matterbridgeDirectory;
    result.settings = {
      profile: info.profile ?? null,
      bridgeMode: info.bridgeMode,
      matterbridgeVersion: info.matterbridgeVersion,
      matterbridgeDirectory: directory,
      matterPort: info.matterPort,
      fileLogger: info.fileLogger,
      matterFileLogger: info.matterFileLogger,
      matterbridgeLog: directory ? { path: path.join(directory, 'matterbridge.log'), readable: readable(path.join(directory, 'matterbridge.log')) } : null,
      matterLog: directory ? { path: path.join(directory, 'matter.log'), readable: readable(path.join(directory, 'matter.log')) } : null,
    };

    result.plugins = /** @type {Record<string, any>[]} */ (plugins ?? []).map((p) => ({ name: p.name, version: p.version, type: p.type, enabled: p.enabled, loaded: p.loaded, started: p.started, configured: p.configured, error: p.error, registeredDevices: p.registeredDevices }));

    result.devices = /** @type {Record<string, any>[]} */ (devices ?? []).map((d) => ({
      plugin: d.plugin,
      deviceName: d.deviceName,
      serialNumber: d.serialNumber,
      uniqueId: d.uniqueId,
      endpoint: d.number,
      id: d.id,
      deviceType: d.name,
      deviceTypeCode: typeof d.deviceType === 'number' ? `0x${d.deviceType.toString(16).padStart(4, '0')}` : undefined,
    }));

    // Server nodes: Matterbridge in bridge mode, one per enabled plugin in childbridge mode
    const nodeIds = info.bridgeMode === 'childbridge' ? result.plugins.filter((p) => p.enabled).map((p) => p.name) : ['Matterbridge'];
    for (const id of nodeIds) {
      try {
        result.matter.push(summarizeMatter(/** @type {Record<string, any>} */ (await client.request('/api/matter', { id }))));
      } catch (error) {
        result.errors.push(error instanceof Error ? error.message : String(error));
      }
    }
    if (result.storage.present && result.matter.some((m) => m.chipToolFabric)) result.status = 'READY';
  } catch (error) {
    result.errors.push(error instanceof Error ? error.message : String(error));
  } finally {
    client?.close();
  }
}

process.stdout.write(JSON.stringify(result, null, 2) + '\n');
process.exit(0);
