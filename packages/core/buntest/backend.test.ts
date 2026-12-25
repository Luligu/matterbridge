/**
 * @file packages/core/buntest/backend.test.ts
 * @description This file contains the tests for the Backend class.
 * @author Luca Liguori
 */

const NAME = 'Backend';

import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'bun:test';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import tls from 'node:tls';

import { HOMEDIR, log, loggerDebugSpy, loggerErrorSpy, loggerInfoSpy, originalProcessArgv, setupTest } from '@matterbridge/test-utils/buntest/setup';
import { BroadcastServer } from '@matterbridge/thread/server';
import { type ApiClusters, type ApiDevice, type ApiMatter, type Device, NODE_STORAGE_DIR, type SharedMatterbridge, type WorkerMessage } from '@matterbridge/types';
import { getFreePort } from '@matterbridge/utils/port';
import { wait } from '@matterbridge/utils/wait';
import { LogLevel } from 'node-ansi-logger';
import { NodeStorage, NodeStorageManager } from 'node-persist-manager';

import { Backend } from '../src/backend.js';

// Setup the test environment
await setupTest(NAME, false);

const CERTS_DIR = path.join(HOMEDIR, 'certs');

const caCert = readFileSync(new URL('../src/mock/certs/ca.crt', import.meta.url), 'utf8');
const clientCert = readFileSync(new URL('../src/mock/certs/client.crt', import.meta.url), 'utf8');
const clientKey = readFileSync(new URL('../src/mock/certs/client.key', import.meta.url), 'utf8');

/**
 * Create the shared Matterbridge object used by the Backend.
 *
 * @param {string} [ipv4Address] - The ipv4 address of the system.
 * @param {string} [ipv6Address] - The ipv6 address of the system.
 * @returns {SharedMatterbridge} The shared Matterbridge object.
 */
function createSharedMatterbridge(ipv4Address: string = '', ipv6Address: string = ''): SharedMatterbridge {
  return {
    matterbridgeDirectory: HOMEDIR,
    rootDirectory: HOMEDIR,
    systemInformation: { ipv4Address, ipv6Address },
  } as unknown as SharedMatterbridge;
}

/**
 * Empty the certs directory and copy the given mock certificates into it.
 *
 * @param {Record<string, string>} files - Map of destination file name in the certs directory to the source file name in src/mock/certs.
 */
function setCerts(files: Record<string, string>): void {
  rmSync(CERTS_DIR, { recursive: true, force: true });
  mkdirSync(CERTS_DIR, { recursive: true });
  for (const [destination, source] of Object.entries(files)) {
    copyFileSync(new URL(`../src/mock/certs/${source}`, import.meta.url), path.join(CERTS_DIR, destination));
  }
}

const PEM_CERTS = { 'cert.pem': 'server.crt', 'key.pem': 'server.key', 'ca.pem': 'ca.crt' };

/**
 * Send a real GET request to the backend and collect the response.
 *
 * @param {string} url - The url to request.
 * @param {https.RequestOptions} [options] - The TLS options (ca, cert, key) for https requests.
 * @returns {Promise<{ statusCode: number | undefined; body: string }>} The status code and the body of the response.
 */
async function get(url: string, options: https.RequestOptions = {}): Promise<{ statusCode: number | undefined; body: string }> {
  const client = url.startsWith('https') ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.get(url, { ...options, agent: false }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => (body += chunk));
      // Resolve when the socket is closed: Bun on Windows crashes if the next connection starts while this one is still closing
      res.on('end', () => req.once('close', () => resolve({ statusCode: res.statusCode, body })));
    });
    req.on('error', reject);
  });
}

/**
 * Send a raw request on a plain or TLS socket and collect everything the server writes until it closes the socket.
 *
 * @param {number} port - The backend port.
 * @param {boolean} secure - True to use a TLS socket.
 * @param {string} request - The raw request to write.
 * @returns {Promise<string>} The raw response.
 */
async function rawRequest(port: number, secure: boolean, request: string): Promise<string> {
  const socket = secure ? tls.connect({ port, host: 'localhost', ca: caCert, servername: 'localhost' }) : net.connect({ port, host: 'localhost' });
  await once(socket, secure ? 'secureConnect' : 'connect');
  return new Promise((resolve) => {
    let response = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => (response += chunk));
    socket.on('error', () => resolve(response));
    socket.on('close', () => resolve(response));
    socket.write(request);
  });
}

/**
 * Open a real WebSocket connection to the backend.
 *
 * @remarks
 * Bun replaces the `ws` client with its native WebSocket and ignores the `ws` TLS options, so the native WebSocket is used directly with the TLS options in `tls`.
 *
 * @param {string} url - The WebSocket url.
 * @param {Bun.TLSOptions} [tls] - The TLS options (ca, cert, key) for wss connections.
 * @returns {Promise<WebSocket>} The open WebSocket client.
 */
async function connectWebSocket(url: string, tls: Bun.TLSOptions = {}): Promise<WebSocket> {
  const client = new WebSocket(url, { tls });
  return new Promise((resolve, reject) => {
    client.addEventListener('open', () => resolve(client), { once: true });
    client.addEventListener('error', (event) => reject(new Error(event.message || 'WebSocket error')), { once: true });
  });
}

/**
 * Close a WebSocket client and wait for the close event.
 *
 * @param {WebSocket} client - The WebSocket client to close.
 */
async function closeWebSocket(client: WebSocket): Promise<void> {
  const closed = new Promise((resolve) => client.addEventListener('close', resolve, { once: true }));
  client.close();
  await closed;
}

/**
 * Create an error with a system error code.
 *
 * @param {string} code - The error code.
 * @returns {NodeJS.ErrnoException} The error.
 */
function errnoError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(`Test error ${code}`), { code });
}

describe('Backend', () => {
  let backend: Backend | undefined;
  let port = 0;

  /**
   * Set process.argv, create a Backend on a free port and start it.
   *
   * @param {string[]} args - The command line arguments.
   * @param {SharedMatterbridge} [matterbridge] - The shared Matterbridge object.
   * @returns {Promise<Backend>} The listening Backend.
   */
  async function startBackend(args: string[], matterbridge: SharedMatterbridge = createSharedMatterbridge()): Promise<Backend> {
    process.argv = [...originalProcessArgv.slice(0, 2), ...args, '--debug-backend', '--verbose-backend'];
    port = await getFreePort();
    backend = new Backend(matterbridge);
    const listening = once(backend, 'server_listening');
    await backend.start(port);
    await listening;
    return backend;
  }

  /**
   * Set process.argv, create a Backend and start it expecting a server_error.
   *
   * @param {string[]} args - The command line arguments.
   * @returns {Promise<unknown>} The error emitted with server_error.
   */
  async function startBackendWithError(args: string[]): Promise<unknown> {
    process.argv = [...originalProcessArgv.slice(0, 2), ...args, '--debug-backend', '--verbose-backend'];
    port = await getFreePort();
    backend = new Backend(createSharedMatterbridge());
    const serverError = once(backend, 'server_error');
    await backend.start(port);
    const [error] = await serverError;
    return error;
  }

  beforeEach(async () => {
    // Clear all mocks
    vi.clearAllMocks();
    const storage = new NodeStorageManager({ dir: path.join(HOMEDIR, NODE_STORAGE_DIR), writeQueue: false, expiredInterval: undefined, logging: false });
    const context = await storage.createStorage('matterbridge');
    await context.set('password', 'testpassword');
    await context.close();
    await storage.close();
  });

  afterEach(async () => {
    await backend?.stop();
    backend?.destroy();
    backend = undefined;
  });

  afterAll(() => {
    // Restore all mocks
    vi.restoreAllMocks();
  });

  test('should load the stored password and close the archive when starting', async () => {
    const contextClose = vi.spyOn(NodeStorage.prototype, 'close');
    const storageClose = vi.spyOn(NodeStorageManager.prototype, 'close');
    try {
      const stderrSpy = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
      const instance = await startBackend(['--diagnostic']);
      expect(stderrSpy).toHaveBeenCalledWith(expect.stringMatching(/Backend: Loading storedPassword took \d+\.\d{2} ms/));
      stderrSpy.mockRestore();
      expect(instance.storedPassword).toBe('testpassword');
      expect(contextClose).toHaveBeenCalledTimes(1);
      expect(storageClose).toHaveBeenCalledTimes(1);
    } finally {
      contextClose.mockRestore();
      storageClose.mockRestore();
    }
  });

  test('should use an empty password when none is stored', async () => {
    const storage = new NodeStorageManager({ dir: path.join(HOMEDIR, NODE_STORAGE_DIR), writeQueue: false, expiredInterval: undefined, logging: false });
    const context = await storage.createStorage('matterbridge');
    await context.remove('password');
    await context.close();
    await storage.close();

    const instance = await startBackend([]);
    expect(instance.storedPassword).toBe('');
  });

  test('should answer get_log_level and set_log_level broadcast requests', async () => {
    process.argv = originalProcessArgv.slice(0, 2);
    backend = new Backend(createSharedMatterbridge());
    const manager = new BroadcastServer('manager', log);

    const getResponse = await manager.fetch({ type: 'get_log_level', src: 'manager', dst: 'frontend', params: undefined });
    expect(getResponse.result.logLevel).toBe(LogLevel.INFO);

    const setResponse = await manager.fetch({ type: 'set_log_level', src: 'manager', dst: 'frontend', params: { logLevel: LogLevel.DEBUG } });
    expect(setResponse.result.logLevel).toBe(LogLevel.DEBUG);
    expect((backend as any).log.logLevel).toBe(LogLevel.DEBUG);

    // A request of an unhandled type and a message that is not a request are ignored
    manager.request({ type: 'matterbridge_apisettings', src: 'manager', dst: 'frontend', params: {} });
    manager.broadcast({ type: 'get_log_level', src: 'manager', dst: 'frontend', result: { logLevel: LogLevel.INFO } });
    await wait(20);
    expect(loggerErrorSpy).not.toHaveBeenCalled();

    manager.close();
  });

  test.each(['', '--diagnostic', '--diagnostic-backend'])('should fetch API data with diagnostic flag %s', async (flag) => {
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    process.argv = [...originalProcessArgv.slice(0, 2), flag];
    backend = new Backend(createSharedMatterbridge());

    const matterServer = new BroadcastServer('matter', log);
    matterServer.on('broadcast_message', (msg: WorkerMessage) => {
      if (matterServer.isWorkerRequestOfType(msg, 'matter_apimatter')) {
        matterServer.respond({ ...msg, result: { matter: { id: msg.params.id } as unknown as ApiMatter } });
      }
    });
    const matterbridgeServer = new BroadcastServer('matterbridge', log);
    matterbridgeServer.on('broadcast_message', (msg: WorkerMessage) => {
      if (matterbridgeServer.isWorkerRequestOfType(msg, 'matterbridge_apisettings')) {
        matterbridgeServer.respond({ ...msg, result: { data: { test: 'settings' } as any, success: true } });
      }
    });
    const pluginsServer = new BroadcastServer('plugins', log);
    pluginsServer.on('broadcast_message', (msg: WorkerMessage) => {
      if (pluginsServer.isWorkerRequestOfType(msg, 'plugins_apipluginarray')) {
        pluginsServer.respond({ ...msg, result: { plugins: [{ name: 'plugin1' }] as any } });
      }
    });
    const deviceParamsSpy = vi.fn();
    const devicesServer = new BroadcastServer('devices', log);
    devicesServer.on('broadcast_message', (msg: WorkerMessage) => {
      if (devicesServer.isWorkerRequestOfType(msg, 'devices_array')) {
        deviceParamsSpy(msg.params);
        devicesServer.respond({ ...msg, result: { devices: msg.params.pluginName === 'plugin1' ? [{ plugin: 'plugin1' } as Device] : [] } });
      }
    });

    const clusters: ApiClusters = {
      plugin: 'plugin1',
      deviceName: 'Contact',
      serialNumber: 'SN1',
      uniqueId: 'UID1',
      number: 1,
      id: 'contact',
      deviceTypes: [0x15],
      clusters: [
        {
          endpoint: '1',
          number: 1,
          id: 'main',
          deviceTypes: [0x15],
          clusterName: 'BooleanState',
          clusterId: '0x45',
          attributeName: 'stateValue',
          attributeId: '0x00',
          attributeValue: 'false',
          attributeLocalValue: false,
        },
      ],
    };
    const clusterRequestSpy = vi.fn();
    const platformDevicesRequestSpy = vi.fn();
    const platformServer = new BroadcastServer('platform', log);
    platformServer.on('broadcast_message', (msg: WorkerMessage) => {
      if (platformServer.isWorkerRequestOfType(msg, 'platform_get_apiclusters')) {
        clusterRequestSpy(msg);
        if (msg.params.pluginName === 'plugin1') platformServer.respond({ ...msg, result: { clusters } });
        else platformServer.respond({ ...msg, error: 'Endpoint not found' });
      }
      if (platformServer.isWorkerRequestOfType(msg, 'platform_get_apidevices')) {
        platformDevicesRequestSpy(msg);
        if (msg.params.pluginName === 'plugin1') platformServer.respond({ ...msg, result: { devices: [{ plugin: 'plugin1' } as ApiDevice] } });
      }
    });

    expect(await backend.getApiMatter('Matterbridge')).toMatchObject({ id: 'Matterbridge' });
    expect(await backend.getApiSettings()).toMatchObject({ test: 'settings' });
    expect(await backend.getApiPlugins()).toMatchObject([{ name: 'plugin1' }]);
    expect(await backend.getDevices('plugin1')).toMatchObject([{ plugin: 'plugin1' }]);
    expect(deviceParamsSpy).toHaveBeenLastCalledWith({ pluginName: 'plugin1' });
    expect(await backend.getDevices()).toEqual([]);
    expect(deviceParamsSpy).toHaveBeenLastCalledWith({ pluginName: undefined });
    expect(await backend.getApiCluster('plugin1', 1, 'SN1', 'UID1')).toEqual(clusters);
    expect(clusterRequestSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        type: 'platform_get_apiclusters',
        src: 'frontend',
        dst: 'platform',
        params: { pluginName: 'plugin1', number: 1, serialNumber: 'SN1', uniqueId: 'UID1' },
      }),
    );
    await expect(backend.getApiCluster('missing-plugin', 1, 'SN1', 'UID1')).rejects.toThrow('Endpoint not found');
    expect(await backend.getApiDevices('plugin1')).toEqual([{ plugin: 'plugin1' } as ApiDevice]);
    expect(platformDevicesRequestSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'platform_get_apidevices', src: 'frontend', dst: 'platform', params: { pluginName: 'plugin1', extended: false } }),
    );
    expect(await backend.getApiDevices('plugin1', true)).toEqual([{ plugin: 'plugin1' } as ApiDevice]);
    expect(platformDevicesRequestSpy).toHaveBeenLastCalledWith(expect.objectContaining({ params: { pluginName: 'plugin1', extended: true } }));
    await expect(backend.generateDiagnostic()).resolves.toBeUndefined();

    for (const method of ['getApiMatter', 'getApiSettings', 'getApiPlugins', 'getDevices', 'getApiDevices', 'getApiCluster', 'generateDiagnostic']) {
      const timing = new RegExp(`Backend: ${method}\\(\\) took \\d+\\.\\d{2} ms`);
      expect(stderrSpy.mock.calls.some(([message]) => timing.test(String(message)))).toBe(Boolean(flag));
    }
    stderrSpy.mockRestore();
    matterServer.close();
    matterbridgeServer.close();
    pluginsServer.close();
    devicesServer.close();
    platformServer.close();
  });

  test('should serve http and ws when started without ssl', async () => {
    process.argv = [...originalProcessArgv.slice(0, 2), '--debug-backend', '--verbose-backend'];
    port = await getFreePort();
    backend = new Backend(createSharedMatterbridge());

    const listening = once(backend, 'server_listening');
    const wsListening = once(backend, 'websocket_server_listening');
    await backend.start(port);
    expect(await listening).toEqual(['http', port]);
    expect(await wsListening).toEqual(['ws']);
    expect((backend as any).httpServer).toBeDefined();
    expect((backend as any).httpsServer).toBeUndefined();

    const response = await get(`http://localhost:${port}/health`);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({ status: 'ok' });

    // Bun's WebSocket does not expose the 401 status: check the rejection and the server log
    await expect(connectWebSocket(`ws://localhost:${port}?password=wrong`)).rejects.toThrow();
    expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Invalid password [redacted]'));
    const client = await connectWebSocket(`ws://localhost:${port}?password=testpassword`);
    expect(client.readyState).toBe(WebSocket.OPEN);
    await closeWebSocket(client);
  });

  test('should serve https and wss when started with ssl', async () => {
    setCerts(PEM_CERTS);
    process.argv = [...originalProcessArgv.slice(0, 2), '--ssl', '--debug-backend', '--verbose-backend'];
    port = await getFreePort();
    backend = new Backend(createSharedMatterbridge());

    const listening = once(backend, 'server_listening');
    const wsListening = once(backend, 'websocket_server_listening');
    await backend.start(port);
    expect(await listening).toEqual(['https', port]);
    expect(await wsListening).toEqual(['wss']);
    expect((backend as any).httpServer).toBeUndefined();
    expect((backend as any).httpsServer).toBeDefined();
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('Loaded CA certificate file'));

    const response = await get(`https://localhost:${port}/health`, { ca: caCert, rejectUnauthorized: true });
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({ status: 'ok' });

    // Bun's WebSocket does not expose the 401 status: check the rejection and the server log
    await expect(connectWebSocket(`wss://localhost:${port}?password=wrong`, { ca: caCert, rejectUnauthorized: true })).rejects.toThrow();
    expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Invalid password [redacted]'));
    const client = await connectWebSocket(`wss://localhost:${port}?password=testpassword`, { ca: caCert, rejectUnauthorized: true });
    expect(client.readyState).toBe(WebSocket.OPEN);
    await closeWebSocket(client);
  });

  test('should be secure without client certificate when started with tls', async () => {
    setCerts(PEM_CERTS);
    await startBackend(['--tls']);
    expect(backend?.secure).toBe(true);
    expect(backend?.requestCert).toBe(false);
    expect((backend as any).httpsServer).toBeDefined();

    const response = await get(`https://localhost:${port}/health`, { ca: caCert, rejectUnauthorized: true });
    expect(response.statusCode).toBe(200);
  });

  test('should be secure and require a client certificate when started with mtls only', async () => {
    setCerts(PEM_CERTS);
    await startBackend(['--mtls']);
    expect(backend?.secure).toBe(true);
    expect(backend?.requestCert).toBe(true);

    await expect(get(`https://localhost:${port}/health`, { ca: caCert, rejectUnauthorized: true })).rejects.toThrow();
    const response = await get(`https://localhost:${port}/health`, { ca: caCert, cert: clientCert, key: clientKey, rejectUnauthorized: true });
    expect(response.statusCode).toBe(200);
  });

  test('should serve https without the ca certificate when ca.pem is missing', async () => {
    setCerts({ 'cert.pem': 'server.crt', 'key.pem': 'server.key' });
    await startBackend(['--ssl']);
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('ca.pem not loaded'));

    const response = await get(`https://localhost:${port}/health`, { ca: caCert, rejectUnauthorized: true });
    expect(response.statusCode).toBe(200);
  });

  test('should require a client certificate when started with ssl and mtls', async () => {
    setCerts(PEM_CERTS);
    process.argv = [...originalProcessArgv.slice(0, 2), '--ssl', '--mtls', '--debug-backend', '--verbose-backend'];
    port = await getFreePort();
    backend = new Backend(createSharedMatterbridge());

    const listening = once(backend, 'server_listening');
    const wsListening = once(backend, 'websocket_server_listening');
    await backend.start(port);
    expect(await listening).toEqual(['https', port]);
    expect(await wsListening).toEqual(['wss']);
    expect((backend as any).httpsServer).toBeDefined();

    // Without the client certificate the TLS handshake is rejected
    await expect(get(`https://localhost:${port}/health`, { ca: caCert, rejectUnauthorized: true })).rejects.toThrow();

    // With the client certificate the request succeeds
    const tlsOptions = { ca: caCert, cert: clientCert, key: clientKey, rejectUnauthorized: true };
    const response = await get(`https://localhost:${port}/health`, tlsOptions);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({ status: 'ok' });

    const client = await connectWebSocket(`wss://localhost:${port}?password=testpassword`, tlsOptions);
    expect(client.readyState).toBe(WebSocket.OPEN);
    await closeWebSocket(client);
  });

  test('should serve https and wss when started with ssl and a p12 certificate with passphrase', async () => {
    setCerts({ 'cert.p12': 'server.p12', 'cert.pass': 'server.pass' });
    process.argv = [...originalProcessArgv.slice(0, 2), '--ssl', '--debug-backend', '--verbose-backend'];
    port = await getFreePort();
    backend = new Backend(createSharedMatterbridge());

    const listening = once(backend, 'server_listening');
    const wsListening = once(backend, 'websocket_server_listening');
    await backend.start(port);
    expect(await listening).toEqual(['https', port]);
    expect(await wsListening).toEqual(['wss']);
    expect((backend as any).httpServer).toBeUndefined();
    expect((backend as any).httpsServer).toBeDefined();
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('Loaded p12 certificate file'));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('Loaded p12 passphrase file'));
    expect(loggerInfoSpy).not.toHaveBeenCalledWith(expect.stringContaining('Loaded certificate file'));

    const response = await get(`https://localhost:${port}/health`, { ca: caCert, rejectUnauthorized: true });
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({ status: 'ok' });

    const client = await connectWebSocket(`wss://localhost:${port}?password=testpassword`, { ca: caCert, rejectUnauthorized: true });
    expect(client.readyState).toBe(WebSocket.OPEN);
    await closeWebSocket(client);
  });

  test('should emit server_error when the p12 certificate cannot be read', async () => {
    setCerts({});
    // A directory named cert.p12 exists but cannot be read as a file
    mkdirSync(path.join(CERTS_DIR, 'cert.p12'));
    await startBackendWithError(['--ssl']);
    expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Error reading p12 certificate file'));
    expect((backend as any).httpsServer).toBeUndefined();
  });

  test('should emit server_error when the p12 passphrase is missing', async () => {
    setCerts({ 'cert.p12': 'server.p12' });
    await startBackendWithError(['--ssl']);
    expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Error reading p12 passphrase file'));
    expect((backend as any).httpsServer).toBeUndefined();
  });

  test('should emit server_error when the certificate is missing', async () => {
    setCerts({});
    await startBackendWithError(['--ssl']);
    expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Error reading certificate file'));
    expect((backend as any).httpsServer).toBeUndefined();
  });

  test('should emit server_error when the key is missing', async () => {
    setCerts({ 'cert.pem': 'server.crt' });
    await startBackendWithError(['--ssl']);
    expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Error reading key file'));
    expect((backend as any).httpsServer).toBeUndefined();
  });

  test('should emit server_error when the http server cannot be created', async () => {
    loggerDebugSpy.mockImplementation((message: string) => {
      if (message.startsWith('Creating HTTP server')) throw new Error('Test error');
    });
    try {
      await startBackendWithError([]);
    } finally {
      loggerDebugSpy.mockReset();
    }
    expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Failed to create HTTP server'));
    expect((backend as any).httpServer).toBeUndefined();
  });

  test('should emit server_error when the https server cannot be created', async () => {
    setCerts(PEM_CERTS);
    loggerDebugSpy.mockImplementation((message: string) => {
      if (message.startsWith('Creating HTTPS server')) throw new Error('Test error');
    });
    try {
      await startBackendWithError(['--ssl']);
    } finally {
      loggerDebugSpy.mockReset();
    }
    expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Failed to create HTTPS server'));
    expect((backend as any).httpsServer).toBeUndefined();
  });

  test('should log the listening addresses when the system addresses are known', async () => {
    await startBackend([], createSharedMatterbridge('192.168.1.100', 'fd00::100'));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('http://192.168.1.100'));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('http://[fd00::100]'));
    await backend?.stop();

    setCerts(PEM_CERTS);
    await startBackend(['--ssl'], createSharedMatterbridge('192.168.1.100', 'fd00::100'));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('https://192.168.1.100'));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('https://[fd00::100]'));
  });

  test('should bind to the address given with --bind', async () => {
    await startBackend(['--bind', '127.0.0.1'], createSharedMatterbridge('192.168.1.100', 'fd00::100'));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('bound to IPv4 127.0.0.1'));
    expect(loggerInfoSpy).not.toHaveBeenCalledWith(expect.stringContaining('http://192.168.1.100'));
    await backend?.stop();

    setCerts(PEM_CERTS);
    await startBackend(['--ssl', '--bind', '127.0.0.1'], createSharedMatterbridge('192.168.1.100', 'fd00::100'));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('bound to IPv4 127.0.0.1'));
    expect(loggerInfoSpy).not.toHaveBeenCalledWith(expect.stringContaining('https://192.168.1.100'));
  });

  for (const secure of [false, true]) {
    const protocol = secure ? 'https' : 'http';

    test(`should handle the ${protocol} websocket upgrade edge cases`, async () => {
      if (secure) setCerts(PEM_CERTS);
      const instance = await startBackend(secure ? ['--ssl'] : []);

      // Upgrade to a protocol other than websocket
      const notWebSocket = await rawRequest(port, secure, 'GET / HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: foo\r\n\r\n');
      expect(notWebSocket).toContain('400 Bad Request');
      expect(loggerErrorSpy).toHaveBeenCalledWith('WebSocket upgrade error: Invalid upgrade header foo');

      // Missing password
      const noPassword = await rawRequest(port, secure, 'GET / HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
      expect(noPassword).toContain('401 Unauthorized');
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Invalid password (empty)'));

      // Missing host header (allowed in HTTP/1.0)
      const noHost = await rawRequest(port, secure, 'GET / HTTP/1.0\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
      expect(noHost).toContain('401 Unauthorized');

      // Invalid host header makes the URL parsing throw
      const badHost = await rawRequest(port, secure, 'GET / HTTP/1.1\r\nHost: [\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
      expect(badHost).toContain('500 Internal Server Error');

      // Empty stored password accepts a connection without password
      instance.storedPassword = '';
      const client = await connectWebSocket(`${secure ? 'wss' : 'ws'}://localhost:${port}`, { ca: caCert, rejectUnauthorized: true });
      expect(client.readyState).toBe(WebSocket.OPEN);
      await closeWebSocket(client);
    });

    test(`should log the ${protocol} server errors`, async () => {
      if (secure) setCerts(PEM_CERTS);
      const instance = await startBackend(secure ? ['--ssl'] : []);
      const server = (instance as any)[secure ? 'httpsServer' : 'httpServer'] as net.Server;

      // A second backend on the same port fails with EADDRINUSE
      const second = new Backend(createSharedMatterbridge());
      const serverError = once(second, 'server_error');
      await second.start(port);
      const [error] = await serverError;
      expect((error as NodeJS.ErrnoException).code).toBe('EADDRINUSE');
      expect(loggerErrorSpy).toHaveBeenCalledWith(`Port ${port} is already in use`);
      await second.stop();
      second.destroy();

      // Errors emitted by the listening server
      const errors: unknown[] = [];
      instance.on('server_error', (err) => errors.push(err));
      server.emit('error', errnoError('EACCES'));
      server.emit('error', errnoError('EOTHER'));
      expect(loggerErrorSpy).toHaveBeenCalledWith(`Port ${port} requires elevated privileges`);
      expect(errors).toHaveLength(2);
    });
  }
});
