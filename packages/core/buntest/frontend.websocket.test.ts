/**
 * @file packages/core/buntest/frontend.websocket.test.ts
 * @description This file contains the bun tests for the Frontend websocket API.
 * @author Luca Liguori
 */

/* oxlint-disable typescript/no-misused-promises */
/* oxlint-disable typescript/explicit-function-return-type */

/**
 * WARNING!!!
 * The tests in this unit are supposed to run sequentially because they depend on the Matterbridge/Matter state.
 * Is not possible for timing reasons to create and destroy a Matter node each test to keep isolation.
 */

const MATTER_PORT = 9200;
const FRONTEND_PORT = 8286;
const NAME = 'FrontendWebsocket';

import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test, vi } from 'bun:test';
import path from 'node:path';

import { LogLevel as MatterLogLevel } from '@matter/general';
import { DeviceCommissioner } from '@matter/protocol';
import { Identify } from '@matter/types/clusters/identify';
import { EndpointNumber } from '@matter/types/datatype';
import { flushAsync } from '@matterbridge/test-utils';
import { HOMEDIR, loggerLogSpy, setDebug, setupTest } from '@matterbridge/test-utils/buntest/setup';
import { BroadcastServer } from '@matterbridge/thread';
import type { ApiPlugin, Device, WorkerMessage, WsMessageApiLog, WsMessageApiSystemUpdate } from '@matterbridge/types';
import { isApiRequest, isApiResponse, isBroadcast, BridgeStatus, plg } from '@matterbridge/types';
import { wait, waiter } from '@matterbridge/utils/wait';
import { CYAN, LogLevel, nf, rs, UNDERLINE, UNDERLINEOFF } from 'node-ansi-logger';
import { WebSocket } from 'ws';

import type { Frontend as FrontendType } from '../src/frontend.js';
import { Frontend } from '../src/frontend.js';
import { Matterbridge } from '../src/matterbridge.js';
import { onOffLight, onOffLightSwitch, onOffPlugInUnit, temperatureSensor } from '../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../src/matterbridgeEndpoint.js';
import { getServerNodeData, toApiDevice } from '../src/matterNodeHelpers.js';
import { type Plugin, PluginManager } from '../src/pluginManager.js';
import { destroyInstance } from './bunUtils.js';

// Inlined spies (jest equivalents lived in jestBroadcastServerSpy / jestFrontendSpy / jestPluginManagerSpy)
const requestBroadcastServerSpy = spyOn(BroadcastServer.prototype, 'request');
const fetchBroadcastServerSpy = spyOn(BroadcastServer.prototype, 'fetch');
const wssSendSnackbarMessageFrontendSpy = spyOn(Frontend.prototype, 'wssSendSnackbarMessage');
const wssSendCloseSnackbarMessageFrontendSpy = spyOn(Frontend.prototype, 'wssSendCloseSnackbarMessage');
const wssSendRefreshRequiredFrontendSpy = spyOn(Frontend.prototype, 'wssSendRefreshRequired');
const wssSendRestartNotRequiredFrontendSpy = spyOn(Frontend.prototype, 'wssSendRestartNotRequired');
const installPluginSpy = spyOn(PluginManager.prototype, 'install');
const uninstallPluginSpy = spyOn(PluginManager.prototype, 'uninstall');

// Spy on Matterbridge methods
const createServerNodeSpy = spyOn(Matterbridge.prototype as any, 'createServerNode');
const startServerNodeSpy = spyOn(Matterbridge.prototype as any, 'startServerNode');
const stopServerNodeSpy = spyOn(Matterbridge.prototype as any, 'stopServerNode');

// Setup the test environment
await setupTest(
  NAME,
  false,
  [
    '--frontend',
    FRONTEND_PORT.toString(),
    '--logger',
    'debug',
    '--matterlogger',
    'debug',
    '--debug',
    '--bridge',
    '--profile',
    'JestFrontendWebsocket',
    '--port',
    MATTER_PORT.toString(),
    '--passcode',
    '123456',
    '--discriminator',
    '3860',
  ],
  { MATTERBRIDGE_START_MATTER_INTERVAL_MS: '10', MATTERBRIDGE_PAUSE_MATTER_INTERVAL_MS: '10' },
);
process.argv.push('--homedir', HOMEDIR);

let ws: WebSocket;
let WS_ID = 10050;
let messageId = 0;
let messageMethod: string | undefined = '';
let messageResolve: (value: Record<string, any>) => void;

describe('Matterbridge frontend', () => {
  let matterbridge: Matterbridge;
  let frontend: FrontendType;

  beforeEach(() => {
    // Clear all mocks
    vi.clearAllMocks();
  });

  afterEach(() => {
    // Clear all mocks
    vi.clearAllMocks();
  });

  afterAll(() => {
    // Restore all mocks
    vi.restoreAllMocks();

    // logKeepAlives();
  });

  const onMessage = (event: WebSocket.MessageEvent) => {
    // console.log('Test ws received message:', event.data);
    const data = JSON.parse(event.data as string);
    expect(data).toBeDefined();
    if (data.id === messageId && (messageMethod ? data.method === messageMethod : true)) {
      if (messageResolve) messageResolve(data);
    }
  };

  const waitMessageId = async (id: number, method?: string, message?: Record<string, any>): Promise<Record<string, any>> => {
    return new Promise<Record<string, any>>((resolve) => {
      messageId = id;
      messageMethod = method;
      messageResolve = resolve;
      if (message) {
        // console.log('Test ws send message:', JSON.stringify(message));
        ws.send(JSON.stringify(message));
      }
    });
  };

  test('Matterbridge.loadInstance(true) -bridge mode', async () => {
    matterbridge = await Matterbridge.loadInstance(true);
    frontend = matterbridge.frontend;
    expect(matterbridge).toBeDefined();
    expect(frontend).toBeDefined();
    expect(matterbridge.bridgeMode).toBe('bridge');
    expect((matterbridge as any).initialized).toBe(true);

    // Clear the timeouts and intervals set by initialize to prevent them from running during tests
    expect((matterbridge as any).systemCheckTimeout).toBeDefined();
    expect((matterbridge as any).checkUpdateTimeout).toBeDefined();
    expect((matterbridge as any).checkUpdateInterval).toBeDefined();
    clearTimeout((matterbridge as any).systemCheckTimeout);
    clearTimeout((matterbridge as any).checkUpdateTimeout);
    clearInterval((matterbridge as any).checkUpdateInterval);

    // oxfmt-ignore
    await waiter('Initialize done', () => { return (matterbridge as any).initialized === true; });
    // oxfmt-ignore
    await waiter('Frontend Initialize done', () => { return (matterbridge as any).frontend.httpServer!==undefined; });
    // oxfmt-ignore
    await waiter('WebSocketServer Initialize done', () => { return (matterbridge as any).frontend.webSocketServer!==undefined; });
    // oxfmt-ignore
    await waiter('Matter server node started', () => { return (matterbridge as any).reachabilityTimeout; });
    // oxfmt-ignore
    await waiter('Matter server node started', () => { return matterbridge.serverNode?.lifecycle.isOnline === true; });

    await flushAsync(undefined, undefined, 0);

    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.INFO,
      `The frontend http server is listening on ${UNDERLINE}http://${matterbridge.systemInformation.ipv4Address}:${FRONTEND_PORT}${UNDERLINEOFF}${rs}`,
    );
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, `Starting Matterbridge server node`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, `Server node for Matterbridge is online`);
  }, 10000);

  test('Frontend is running on http', () => {
    expect((matterbridge as any).frontend.httpServer).toBeDefined();
    expect((matterbridge as any).frontend.httpsServer).toBeUndefined();
    expect((matterbridge as any).frontend.expressApp).toBeDefined();
    expect((matterbridge as any).frontend.webSocketServer).toBeDefined();
  });

  test('Add mock plugin 1', async () => {
    await matterbridge.plugins.add('./packages/core/src/mock/plugin1');
    const plugins: Plugin[] = matterbridge.plugins.array();
    expect(plugins).toBeDefined();
    expect(plugins.length).toBe(1);
    expect(plugins[0].name).toBe('matterbridge-mock1');
    expect(plugins[0].version).toBe('1.0.1');
    expect(plugins[0].description).toBe('Matterbridge mock plugin 1');
    expect((matterbridge as any).plugins.size).toBe(1);
    expect((matterbridge as any).plugins.has('matterbridge-mock1')).toBeTruthy();
    expect((matterbridge as any).plugins.get('matterbridge-mock1')).toBeDefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Added plugin ${plg}matterbridge-mock1${nf}`);
  });

  test('Add mock plugin 2', async () => {
    await matterbridge.plugins.add('./packages/core/src/mock/plugin2');
    const plugins: Plugin[] = matterbridge.plugins.array();
    expect(plugins).toBeDefined();
    expect(plugins.length).toBe(2);
    expect(plugins[1].name).toBe('matterbridge-mock2');
    expect(plugins[1].version).toBe('1.0.2');
    expect(plugins[1].description).toBe('Matterbridge mock plugin 2');
    expect((matterbridge as any).plugins.size).toBe(2);
    expect((matterbridge as any).plugins.has('matterbridge-mock2')).toBeTruthy();
    expect((matterbridge as any).plugins.get('matterbridge-mock2')).toBeDefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Added plugin ${plg}matterbridge-mock2${nf}`);
  });

  test('Add mock plugin 3', async () => {
    await matterbridge.plugins.add('./packages/core/src/mock/plugin3');
    const plugins: Plugin[] = matterbridge.plugins.array();
    expect(plugins).toBeDefined();
    expect(plugins.length).toBe(3);
    expect(plugins[2].name).toBe('matterbridge-mock3');
    expect(plugins[2].version).toBe('1.0.3');
    expect(plugins[2].description).toBe('Matterbridge mock plugin 3');
    expect((matterbridge as any).plugins.size).toBe(3);
    expect((matterbridge as any).plugins.has('matterbridge-mock3')).toBeTruthy();
    expect((matterbridge as any).plugins.get('matterbridge-mock3')).toBeDefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Added plugin ${plg}matterbridge-mock3${nf}`);
  });

  test('Load and start mock plugin 1', async () => {
    const plugin = matterbridge.plugins.get('matterbridge-mock1');
    expect(plugin).toBeDefined();
    if (plugin) await matterbridge.plugins.load(plugin, true, 'Jest test', true);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, expect.stringMatching(/^Loaded plugin/));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, expect.stringMatching(/^Started plugin/));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, expect.stringMatching(/^Configured plugin/));
    if (!plugin?.configJson) return;
    plugin.configJson.whiteList = [];
    plugin.configJson.blackList = [];
  });

  test('Load and start mock plugin 2', async () => {
    const plugin = matterbridge.plugins.get('matterbridge-mock2');
    expect(plugin).toBeDefined();
    if (plugin) await matterbridge.plugins.load(plugin, true, 'Jest test', true);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, expect.stringMatching(/^Loaded plugin/));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, expect.stringMatching(/^Started plugin/));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, expect.stringMatching(/^Configured plugin/));
    if (!plugin?.configJson) return;
    plugin.configJson.whiteList = [];
    plugin.configJson.blackList = [];
  });

  test('Load and start mock plugin 3', async () => {
    const plugin = matterbridge.plugins.get('matterbridge-mock3');
    expect(plugin).toBeDefined();
    if (plugin) await matterbridge.plugins.load(plugin, true, 'Jest test', true);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, expect.stringMatching(/^Loaded plugin/));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, expect.stringMatching(/^Started plugin/));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, expect.stringMatching(/^Configured plugin/));
    if (!plugin?.configJson) return;
    plugin.configJson.whiteList = [];
    plugin.configJson.blackList = [];
  });

  test('create an switch device: Switch 1 for plugin matterbridge-mock1', async () => {
    const device = new MatterbridgeEndpoint(onOffLightSwitch);
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer(0, Identify.IdentifyType.None);
    device.createDefaultGroupsClusterServer();
    device.createDefaultOnOffClusterServer(false);
    device.createDefaultBridgedDeviceBasicInformationClusterServer('Switch 1', 'SerialSwitch1', 1, 'VendorName', 'ProductName');
    device.addChildDeviceTypeWithClusterServer('Temperature:0', [temperatureSensor]);
    device.plugin = 'matterbridge-mock1';
    await matterbridge.addBridgedEndpoint('matterbridge-mock1', device);
    expect(device.maybeNumber as unknown).toBe(7);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Adding bridged endpoint/));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringMatching(/^Added and registered bridged endpoint/));
  });

  test('create an light device: Light 1 for plugin matterbridge-mock2', async () => {
    const device = new MatterbridgeEndpoint(onOffLight);
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer(0, Identify.IdentifyType.None);
    device.createDefaultGroupsClusterServer();
    device.createDefaultOnOffClusterServer(false);
    device.createDefaultBridgedDeviceBasicInformationClusterServer('Light 1', 'SerialLight1', 1, 'VendorName', 'ProductName');
    device.plugin = 'matterbridge-mock2';
    await matterbridge.addBridgedEndpoint('matterbridge-mock2', device);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Adding bridged endpoint/));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringMatching(/^Added and registered bridged endpoint/));
  });

  test('create an outlet device: Outlet 1 for plugin matterbridge-mock3', async () => {
    const device = new MatterbridgeEndpoint(onOffPlugInUnit);
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer(0, Identify.IdentifyType.None);
    device.createDefaultGroupsClusterServer();
    device.createDefaultOnOffClusterServer(false);
    device.createDefaultBridgedDeviceBasicInformationClusterServer('Outlet 1', 'SerialOutlet1', 1, 'VendorName', 'ProductName');
    device.plugin = 'matterbridge-mock3';
    await matterbridge.addBridgedEndpoint('matterbridge-mock3', device);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Adding bridged endpoint/));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringMatching(/^Added and registered bridged endpoint/));
  });

  test('create Websocket', async () => {
    ws = new WebSocket(`ws://localhost:${FRONTEND_PORT}`);
    expect(ws).toBeDefined();
    // oxfmt-ignore
    await waiter('Websocket connected', () => { return ws.readyState === WebSocket.OPEN; }, true, 5000, 100, true);
    expect(ws.readyState).toBe(WebSocket.OPEN);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringMatching(/WebSocketServer client ".*" connected to Matterbridge/));
    ws.addEventListener('message', onMessage);
    await flushAsync(undefined, undefined, 0);
  });

  test('Websocket API send bad json message', async () => {
    ws.send('This is not a JSON message');
    await wait(100);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringMatching(/^Error processing message/));
  });

  test('Websocket API send wrong message', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/settings', { id: WS_ID, dst: 'Matter', src: 'Jest test', method: '/api/settings', params: {} });
    expect(msg.error).toBe('Invalid message');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringMatching(/^Invalid message from websocket client/));
  });

  test('Websocket API send wrong method', async () => {
    const msg = await waitMessageId(++WS_ID, '/api', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api', params: {} });
    expect(msg.error).toBe('Invalid method');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringMatching(/^Invalid method from websocket client/));
  });

  test('Websocket API send /api/login with no nodeContext', async () => {
    const context = (matterbridge as any).nodeContext;
    (matterbridge as any).nodeContext = undefined;
    const msg = await waitMessageId(++WS_ID, '/api/login', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/login', params: { password: '' } });
    expect(msg.error).toBe('Internal error: nodeContext not found');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringMatching(/^Login nodeContext not found/));
    (matterbridge as any).nodeContext = context;
  });

  test('Websocket API send /api/login with empty password', async () => {
    await (matterbridge as any).nodeContext.set('password', '');
    const msg = await waitMessageId(++WS_ID, '/api/login', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/login', params: { password: '' } });
    expect(msg.success).toBe(true);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Login password valid/));
  });

  test('Websocket API send /api/login with password', async () => {
    await (matterbridge as any).nodeContext.set('password', '');
    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/login', params: { password: 'test' } }));
    const msg = await waitMessageId(WS_ID);
    expect(msg.success).toBe(true);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Login password valid/));
  });

  test('Websocket API send /api/login with wrong password', async () => {
    await (matterbridge as any).nodeContext.set('password', 'abcdef');
    const msg = await waitMessageId(++WS_ID, '/api/login', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/login', params: { password: '' } });
    expect(msg.error).toBe('Wrong password');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Error wrong password/));
    await (matterbridge as any).nodeContext.set('password', '');
  });

  test('Websocket API send ping', async () => {
    const msg = await waitMessageId(++WS_ID, 'pong', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: 'ping', params: {} });
    expect(msg.response).toBe('pong');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('Websocket API send /api/restart', async () => {
    const restart = spyOn(matterbridge as any, 'restartProcess').mockImplementationOnce(() => {
      // Simulate a successful command execution
    });
    const msg = await waitMessageId(++WS_ID, '/api/restart', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/restart', params: {} });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    expect(restart).toHaveBeenCalled();
  });

  test('Websocket API send /api/shutdown', async () => {
    const shutdown = spyOn(matterbridge as any, 'shutdownProcess').mockImplementationOnce(() => {
      // Simulate a successful command execution
    });
    const msg = await waitMessageId(++WS_ID, '/api/shutdown', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/shutdown', params: {} });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    expect(shutdown).toHaveBeenCalled();
  });

  test('Websocket API send /api/create-backup', async () => {
    spyOn(frontend, 'zip');
    const msg = await waitMessageId(++WS_ID, '/api/create-backup', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/create-backup', params: {} });
    expect(frontend.zip).toHaveBeenCalled();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    expect(msg.success).toBe(true);
  });

  test('Websocket API send /api/create-matterbridge-storage-backup', async () => {
    spyOn(frontend, 'zip').mockImplementationOnce(() => {
      // Simulate a successful backup creation
    });
    const msg = await waitMessageId(++WS_ID, '/api/create-matterbridge-storage-backup', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/create-matterbridge-storage-backup',
      params: {},
    });
    expect(frontend.zip).toHaveBeenCalled();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    expect(msg.success).toBe(true);
  });

  test('Websocket API send /api/create-matter-storage-backup', async () => {
    spyOn(frontend, 'zip').mockImplementationOnce(() => {
      // Simulate a successful backup creation
    });
    const msg = await waitMessageId(++WS_ID, '/api/create-matter-storage-backup', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/create-matter-storage-backup',
      params: {},
    });
    expect(frontend.zip).toHaveBeenCalled();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    expect(msg.success).toBe(true);
  });

  test('Websocket API send /api/create-plugin-backup', async () => {
    spyOn(frontend, 'zip').mockImplementationOnce(() => {
      // Simulate a successful backup creation
    });
    const msg = await waitMessageId(++WS_ID, '/api/create-plugin-backup', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/create-plugin-backup',
      params: {},
    });
    expect(frontend.zip).toHaveBeenCalled();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    expect(msg.success).toBe(true);
  });

  test('Websocket API send /api/create-config-backup', async () => {
    spyOn(frontend, 'zip').mockImplementationOnce(() => {
      // Simulate a successful backup creation
    });
    const msg = await waitMessageId(++WS_ID, '/api/create-config-backup', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/create-config-backup',
      params: {},
    });
    expect(frontend.zip).toHaveBeenCalled();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    expect(msg.success).toBe(true);
  });

  test('Websocket API send /api/unregister', async () => {
    const unregister = spyOn(matterbridge as any, 'unregisterAndShutdownProcess').mockImplementationOnce(() => {
      // Simulate a successful command execution
    });
    const msg = await waitMessageId(++WS_ID, '/api/unregister', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/unregister', params: {} });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    expect(unregister).toHaveBeenCalled();
  });

  test('Websocket API send /api/reset', async () => {
    const reset = spyOn(matterbridge as any, 'shutdownProcessAndReset').mockImplementationOnce(() => {
      // Simulate a successful command execution
    });
    const msg = await waitMessageId(++WS_ID, '/api/reset', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/reset', params: {} });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    expect(reset).toHaveBeenCalled();
  });

  test('Websocket API send /api/factoryreset', async () => {
    const reset = spyOn(matterbridge as any, 'shutdownProcessAndFactoryReset').mockImplementationOnce(() => {
      // Simulate a successful command execution
    });
    const msg = await waitMessageId(++WS_ID, '/api/factoryreset', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/factoryreset', params: {} });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    expect(reset).toHaveBeenCalled();
    expect(msg.success).toBe(true);
  });

  test('should send the reset snackbar and a success response when receiving /api/unregister-device', async () => {
    const id = ++WS_ID;
    const msg = await waitMessageId(id, '/api/unregister-device', {
      id,
      dst: 'Matterbridge',
      src: 'Frontend',
      method: '/api/unregister-device',
      params: { pluginName: 'matterbridge-test', serialNumber: 'test-device', uniqueId: 'test-device-unique-id' },
    });

    expect(wssSendSnackbarMessageFrontendSpy).toHaveBeenCalledTimes(1);
    expect(wssSendSnackbarMessageFrontendSpy).toHaveBeenCalledWith('Resetting the device...');
    expect(msg).toEqual({ id, method: '/api/unregister-device', src: 'Matterbridge', dst: 'Frontend', success: true });
    expect(requestBroadcastServerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'platform_unregister_device',
        dst: 'platform',
        params: { pluginName: 'matterbridge-test', serialNumber: 'test-device', uniqueId: 'test-device-unique-id' },
      }),
    );
  });

  test('should send the rename snackbar and a success response when receiving /api/rename-device', async () => {
    const id = ++WS_ID;
    const msg = await waitMessageId(id, '/api/rename-device', {
      id,
      dst: 'Matterbridge',
      src: 'Frontend',
      method: '/api/rename-device',
      params: { pluginName: 'matterbridge-test', serialNumber: 'test-device', uniqueId: 'test-device-unique-id', label: 'New controller name' },
    });

    expect(wssSendSnackbarMessageFrontendSpy).toHaveBeenCalledTimes(1);
    expect(wssSendSnackbarMessageFrontendSpy).toHaveBeenCalledWith('Renaming the device...');
    expect(msg).toEqual({ id, method: '/api/rename-device', src: 'Matterbridge', dst: 'Frontend', success: true });
    expect(requestBroadcastServerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'platform_rename_device',
        dst: 'platform',
        params: { pluginName: 'matterbridge-test', serialNumber: 'test-device', uniqueId: 'test-device-unique-id', label: 'New controller name' },
      }),
    );
  });

  test('Websocket API send /api/view-historypage', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/view-historypage', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/view-historypage', params: {} });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    expect(msg.success).toBe(true);
  });

  test('Websocket API send /api/download-historypage', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/download-historypage', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/download-historypage', params: {} });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    expect(msg.success).toBe(true);
  });

  test('should track the commissioning window of the bridge until matter.js closes it when it is opened at startup or by /api/matter', async () => {
    const serverNode = matterbridge.serverNode;
    if (!serverNode) throw new Error('No server node');
    // The window opened at startup by the online handler is tracked until it closes
    expect(serverNode.lifecycle.isCommissioned).toBe(false);
    expect(getServerNodeData(serverNode)).toMatchObject({ advertising: true });
    loggerLogSpy.mockClear();
    wssSendRefreshRequiredFrontendSpy.mockClear();
    // Closes the window as matter.js does on its timeout
    await serverNode.env.get(DeviceCommissioner).endCommissioning();
    expect(getServerNodeData(serverNode)).toMatchObject({ advertising: false, advertiseTime: 0 });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, `Commissioning window for server node ${serverNode.id} closed`);
    expect(wssSendRefreshRequiredFrontendSpy).toHaveBeenCalledWith('matter', { matter: expect.objectContaining({ advertising: false }) });

    // The window opened by /api/matter startCommission is tracked until it closes
    const msg = await waitMessageId(++WS_ID, '/api/matter', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/matter',
      params: { id: 'Matterbridge', startCommission: true },
    });
    expect(msg.success).toBe(true);
    expect(getServerNodeData(serverNode)).toMatchObject({ advertising: true });
    loggerLogSpy.mockClear();
    wssSendRefreshRequiredFrontendSpy.mockClear();
    await serverNode.env.get(DeviceCommissioner).endCommissioning();
    expect(getServerNodeData(serverNode)).toMatchObject({ advertising: false, advertiseTime: 0 });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, `Commissioning window for server node ${serverNode.id} closed`);
    expect(wssSendRefreshRequiredFrontendSpy).toHaveBeenCalledWith('matter', { matter: expect.objectContaining({ advertising: false }) });
  });

  test('Websocket API send /api/matter', async () => {
    let msg = await waitMessageId(++WS_ID, '/api/matter', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/matter', params: {} });
    expect(msg.error).toBe('Wrong parameter id in /api/matter');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));

    msg = await waitMessageId(++WS_ID, '/api/matter', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/matter', params: { id: 'unknown' } });
    expect(msg.error).toBe('Unknown server node id unknown in /api/matter');

    msg = await waitMessageId(++WS_ID, '/api/matter', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/matter',
      params: { id: 'Matterbridge', server: true, startCommission: true, stopCommission: true, advertise: true, removeFabric: 1 },
    });
    expect(msg.success).toBe(true);
  });

  test('Websocket API send /api/checkupdates', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/checkupdates', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/checkupdates', params: {} });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    expect(requestBroadcastServerSpy).toHaveBeenCalled();
  });

  test('Websocket API send /api/settings', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/settings', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/settings', params: {} });
    expect(msg.response.matterbridgeInformation).toBeDefined();
    expect(msg.response.systemInformation).toBeDefined();
    expect(fetchBroadcastServerSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'matterbridge_apisettings' }), expect.any(Number));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('should preserve Matterbridge flags and initial Matter settings in settings responses', async () => {
    const flags = {
      restartRequired: matterbridge.restartRequired,
      fixedRestartRequired: matterbridge.fixedRestartRequired,
      updateRequired: matterbridge.updateRequired,
    };
    try {
      matterbridge.restartRequired = true;
      matterbridge.fixedRestartRequired = true;
      matterbridge.updateRequired = true;
      const msg = await waitMessageId(++WS_ID, '/api/settings', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/settings', params: {} });
      expect(msg.response.matterbridgeInformation).toMatchObject({
        readOnly: matterbridge.readOnly,
        restartRequired: true,
        fixedRestartRequired: true,
        updateRequired: true,
        matterPort: MATTER_PORT,
        matterPasscode: 123456,
        matterDiscriminator: 3860,
      });
      expect(fetchBroadcastServerSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'matterbridge_apisettings' }), expect.any(Number));
    } finally {
      Object.assign(matterbridge, flags);
    }
  });

  test('Websocket API send /api/plugins', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/plugins', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/plugins', params: {} });
    expect(msg.response.length).toBe(3);
    expect(msg.response[0].name).toBe('matterbridge-mock1');
    expect(msg.response[1].name).toBe('matterbridge-mock2');
    expect(msg.response[2].name).toBe('matterbridge-mock3');
    expect(msg.response.every((plugin: ApiPlugin) => plugin.hasWhiteList && plugin.hasBlackList)).toBe(true);
    expect(fetchBroadcastServerSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'plugins_apipluginarray' }));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('should preserve plugin frontend paths in local plugin responses', async () => {
    const plugin = matterbridge.plugins.get('matterbridge-mock1');
    if (!plugin) throw new Error('Mock plugin 1 is not registered');
    const frontendPath = plugin.frontendPath;
    try {
      plugin.frontendPath = path.join(path.dirname(plugin.path), 'apps', 'frontend', 'build', 'index.html');
      const msg = await waitMessageId(++WS_ID, '/api/plugins', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/plugins', params: {} });
      expect(msg.response.find((item: ApiPlugin) => item.name === plugin.name)).toMatchObject({
        frontendPath: plugin.frontendPath,
        hasWhiteList: true,
        hasBlackList: true,
      });
      expect(fetchBroadcastServerSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'plugins_apipluginarray' }));
    } finally {
      plugin.frontendPath = frontendPath;
    }
  });

  test('Websocket API send /api/devices', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/devices', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/devices', params: {} });
    expect(msg.response.length).toBe(6);
    expect(msg.response).toEqual(JSON.parse(JSON.stringify(matterbridge.devices.baseArray())));
    expect(fetchBroadcastServerSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'devices_array', dst: 'devices', params: { pluginName: undefined } }), expect.any(Number));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('Websocket API send /api/devices with params', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/devices', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/devices',
      params: { pluginName: 'matterbridge-mock1' },
    });
    expect(msg.response.length).toBe(2);
    expect(msg.response.every((device: Device) => device.plugin === 'matterbridge-mock1')).toBe(true);
    expect(msg.response).toEqual(JSON.parse(JSON.stringify(matterbridge.devices.baseArray('matterbridge-mock1'))));
    expect(fetchBroadcastServerSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'devices_array', dst: 'devices', params: { pluginName: 'matterbridge-mock1' } }),
      expect.any(Number),
    );
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('Websocket API send /api/platform-devices without pluginName', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/platform-devices', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/platform-devices', params: {} });
    expect(msg.error).toBe('Wrong parameter pluginName in /api/platform-devices');
    expect(fetchBroadcastServerSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'platform_get_apidevices' }));
  });

  test('Websocket API send /api/platform-devices', async () => {
    // The platform answers with its own registered devices only (the endpoints added directly to matterbridge are not included)
    const platform = matterbridge.plugins.get('matterbridge-mock1')?.platform;
    if (!platform) throw new Error('Mock plugin 1 has no platform');
    for (const extended of [false, true]) {
      const expected = platform
        .getDevices()
        .map((device) => toApiDevice(device, extended))
        .filter((device) => device !== undefined);
      expect(expected.length).toBeGreaterThan(0);
      const msg = await waitMessageId(++WS_ID, '/api/platform-devices', {
        id: WS_ID,
        dst: 'Matterbridge',
        src: 'Jest test',
        method: '/api/platform-devices',
        params: { pluginName: 'matterbridge-mock1', extended },
      });
      expect(msg.success).toBe(true);
      expect(msg.pluginName).toBe('matterbridge-mock1');
      expect(msg.response).toEqual(JSON.parse(JSON.stringify(expected)));
      expect(fetchBroadcastServerSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: 'platform_get_apidevices', dst: 'platform', params: { pluginName: 'matterbridge-mock1', extended } }),
        expect.any(Number),
      );
    }
  });

  test('Websocket API send /api/platform-devices for a plugin without platform', async () => {
    ws.send(
      JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/platform-devices', params: { pluginName: 'matterbridge-unknown', extended: false } }),
    );
    const isFetchErrorLogged = () =>
      loggerLogSpy.mock.calls.some(([level, message]) => level === LogLevel.ERROR && message.startsWith('Error processing message') && message.includes('matterbridge-unknown'));
    expect(await waiter('platform-devices fetch error', isFetchErrorLogged, false, 5000, 100)).toBe(true);
  });

  test('Websocket API send /api/clusters without params', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/clusters', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/clusters', params: {} });
    expect(msg.error).toBe('Wrong parameter pluginName in /api/clusters');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('Websocket API send /api/clusters with wrong params', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/clusters', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/clusters',
      params: { pluginName: 'matterbridge-mock1' },
    });
    expect(msg.error).toBe('Wrong parameter number in /api/clusters');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
    for (const invalid of [undefined, '', 1]) {
      for (const parameter of ['serialNumber', 'uniqueId']) {
        const response = await waitMessageId(++WS_ID, '/api/clusters', {
          id: WS_ID,
          dst: 'Matterbridge',
          src: 'Jest test',
          method: '/api/clusters',
          params: { pluginName: 'matterbridge-mock1', number: 7, serialNumber: 'SN1', uniqueId: 'UID1', [parameter]: invalid },
        });
        expect(response.error).toBe(`Wrong parameter ${parameter} in /api/clusters`);
        expect(response.response).toBeUndefined();
      }
    }
  });

  test('Websocket API send /api/clusters with wrong endpoint', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/clusters', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/clusters',
      params: { pluginName: 'matterbridge-mock1', number: 15, serialNumber: 'missing-serial', uniqueId: 'missing-unique-id' },
    });
    expect(msg.error).toBe('Endpoint not found in /api/clusters');
    expect(msg.response).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('Websocket API send /api/clusters', async () => {
    const device = matterbridge.devices.array().find((device) => device.plugin === 'matterbridge-mock1' && device.number === 7);
    if (!device) throw new Error('Cluster test device not found');
    const msg = await waitMessageId(++WS_ID, '/api/clusters', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/clusters',
      params: { pluginName: device.plugin, number: device.number, serialNumber: device.serialNumber, uniqueId: device.uniqueId },
    });
    expect(msg.error).toBeUndefined();
    expect(msg.response).toBeDefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('Websocket API send /api/select-devices without plugin param', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/select-devices', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/select-devices', params: {} });
    expect(msg.error).toBe('Wrong parameter plugin in /api/select-devices');
    expect(msg.response).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('Websocket API send /api/select-devices with wrong plugin', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/select-devices', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/select-devices',
      params: { plugin: 'matterbridge_unknown' },
    });
    expect(msg.error).toBe('Plugin not found in /api/select-devices');
    expect(msg.response).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('Websocket API send /api/select-devices', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/select-devices', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/select-devices',
      params: { plugin: 'matterbridge-mock1' },
    });
    expect(msg.error).toBeUndefined();
    expect(msg.response.length).toBe(1);
    expect(msg.response).toEqual([
      {
        deviceName: 'Switch plugin 1',
        plugin: 'matterbridge-mock1',
        serialNumber: '0x123456789',
        configUrl: '192.168.0.0',
        icon: 'hub',
        entities: [
          {
            description: 'Switch',
            icon: 'matter',
            name: 'Switch',
          },
        ],
      },
    ]);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('Websocket API send /api/select-entities without plugin param', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/select-entities', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/select-entities', params: {} });
    expect(msg.error).toBe('Wrong parameter plugin in /api/select-entities');
    expect(msg.response).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('Websocket API send /api/select-entities with wrong plugin', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/select-entities', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/select-entities',
      params: { plugin: 'matterbridge_unknown' },
    });
    expect(msg.error).toBe('Plugin not found in /api/select-entities');
    expect(msg.response).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('Websocket API send /api/select-entities', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/select-entities', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/select-entities',
      params: { plugin: 'matterbridge-mock1' },
    });
    expect(msg.error).toBeUndefined();
    expect(msg.response).toEqual([{ description: 'Switch', icon: 'matter', name: 'Switch', plugin: 'matterbridge-mock1' }]);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringMatching(/^Received message from websocket client/));
  });

  test('Websocket API /api/install without params', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/install', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/install', params: {} });
    expect(msg.response).not.toBeDefined();
    expect(msg.error).toBe('Wrong parameter in /api/install');
  });

  test('Websocket API /api/install with wrong params', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/install', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/install', params: { packageName: 'matterbri' } });
    expect(msg.response).toBeUndefined();
    expect(msg.error).toBe('Wrong parameter in /api/install');
  });

  test('Websocket API /api/install', async () => {
    installPluginSpy.mockImplementationOnce(async (_packageName: string) => {
      return Promise.resolve(true);
    });
    expect((matterbridge as any).plugins.size).toBe(3);
    const msg = await waitMessageId(++WS_ID, '/api/install', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/install',
      params: { packageName: 'matterbridge-test', restart: false },
    });
    await flushAsync(undefined, undefined, 100);
    expect(msg.success).toBe(true);
    expect(msg.error).not.toBeDefined();
    expect(wssSendSnackbarMessageFrontendSpy).toHaveBeenCalledWith(`Installing package matterbridge-test...`, 0);
    expect((matterbridge as any).plugins.size).toBe(3);
  });

  test('Websocket API /api/uninstall with wrong params', async () => {
    const msg = await waitMessageId(++WS_ID, '/api/uninstall', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/uninstall',
      params: { packageName: 'matterbri' },
    });
    expect(msg.response).not.toBeDefined();
    expect(msg.error).toBe('Wrong parameter packageName in /api/uninstall');
  });

  test('Websocket API /api/uninstall', async () => {
    uninstallPluginSpy.mockImplementationOnce(async (packageName: string) => {
      return Promise.resolve(true);
    });
    expect((matterbridge as any).plugins.size).toBe(3);
    const msg = await waitMessageId(++WS_ID, '/api/uninstall', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/uninstall',
      params: { packageName: 'matterbridge-test' },
    });
    await flushAsync(undefined, undefined, 100);
    expect(msg.success).toBe(true);
    expect(msg.error).not.toBeDefined();
  });

  test('Websocket API /api/addplugin', async () => {
    const pluginNameOrPath = path.join('.', 'packages', 'core', 'src', 'mock', 'plugin4');
    const data = await waitMessageId(++WS_ID, '/api/addplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/addplugin', params: { pluginNameOrPath } });
    expect(data.error).toBeUndefined();
    expect(data.success).toBe(true);
    await waiter('matterbridge-mock4 loaded', () => {
      return matterbridge.plugins.get('matterbridge-mock4')?.loaded === true;
    });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringMatching(/^Added plugin/));

    // Wrong parameters
    await waitMessageId(++WS_ID, '/api/addplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/addplugin', params: { pluginNameOrPath: '' } });
    await waitMessageId(++WS_ID, '/api/addplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/addplugin', params: { pluginNameOrPath } });
    await waitMessageId(++WS_ID, '/api/addplugin', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/addplugin',
      params: { pluginNameOrPath: 'matterbridge-mock4' },
    });
  });

  test('Websocket API /api/restartplugin DynamicPlatform', async () => {
    stopServerNodeSpy.mockImplementationOnce(async () => {
      return Promise.resolve();
    });
    const pluginName = 'matterbridge-mock1';
    const plugin = matterbridge.plugins.get(pluginName);
    expect(plugin).toBeDefined();
    if (!plugin) return;
    plugin.restartRequired = true;
    const data = await waitMessageId(++WS_ID, '/api/restartplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/restartplugin', params: { pluginName } });
    expect(data.error).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.success).toBe(true);
    expect(wssSendSnackbarMessageFrontendSpy).toHaveBeenCalledWith(expect.stringMatching(/^Restarted plugin/), 5, 'success');
    expect(wssSendRefreshRequiredFrontendSpy).toHaveBeenCalledWith('plugins');
    expect(wssSendRefreshRequiredFrontendSpy).toHaveBeenCalledWith('devices');
    expect(plugin.restartRequired).toBe(false);
    expect(wssSendRestartNotRequiredFrontendSpy).toHaveBeenCalled();

    // Wrong parameters
    await waitMessageId(++WS_ID, '/api/restartplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/restartplugin', params: { pluginName: '' } });
  });

  test('Websocket API /api/restartplugin AccessoryPlatform', async () => {
    stopServerNodeSpy.mockImplementationOnce(async () => {
      return Promise.resolve();
    });
    const pluginName = 'matterbridge-mock4';
    const plugin = matterbridge.plugins.get(pluginName);
    expect(plugin).toBeDefined();
    if (!plugin) return;
    plugin.restartRequired = true;
    plugin.serverNode = {} as any;
    const data = await waitMessageId(++WS_ID, '/api/restartplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/restartplugin', params: { pluginName } });
    expect(data.error).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.success).toBe(true);
    expect(wssSendSnackbarMessageFrontendSpy).toHaveBeenCalledWith(expect.stringMatching(/^Restarted plugin/), 5, 'success');
    expect(wssSendRefreshRequiredFrontendSpy).toHaveBeenCalledWith('plugins');
    expect(wssSendRefreshRequiredFrontendSpy).toHaveBeenCalledWith('devices');
    expect(plugin.restartRequired).toBe(false);
    expect(wssSendRestartNotRequiredFrontendSpy).toHaveBeenCalled();

    // Wrong parameters
    await waitMessageId(++WS_ID, '/api/restartplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/restartplugin', params: { pluginName: '' } });
  });

  test('Websocket API /api/disableplugin', async () => {
    const pluginName = 'matterbridge-mock4';
    const data = await waitMessageId(++WS_ID, '/api/disableplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/disableplugin', params: { pluginName } });
    expect(data.error).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.success).toBe(true);
    await waiter('matterbridge-mock4 disabled', () => {
      return matterbridge.plugins.get('matterbridge-mock4')?.enabled === false;
    });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringMatching(/^Disabled plugin/));

    // Wrong parameters
    await waitMessageId(++WS_ID, '/api/disableplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/disableplugin', params: { pluginName: '' } });
  });

  test('Websocket API /api/enableplugin', async () => {
    const pluginName = 'matterbridge-mock4';
    const data = await waitMessageId(++WS_ID, '/api/enableplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/enableplugin', params: { pluginName } });
    expect(data.error).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.success).toBe(true);
    await waiter('matterbridge-mock4 enabled', () => {
      return matterbridge.plugins.get('matterbridge-mock4')?.enabled === true;
    });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringMatching(/^Enabled plugin/));

    // Wrong parameters
    await waitMessageId(++WS_ID, '/api/enableplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/enableplugin', params: { pluginName: '' } });
  });

  test('Websocket API /api/disableplugin /api/enableplugin device mode server', async () => {
    // Add a new plugin in device mode server
    const plugin = await matterbridge.plugins.add('./packages/core/src/mock/pluginserverdevice');
    expect(plugin).not.toBeNull();
    expect(plugin).toBeDefined();
    if (!plugin) return;
    await matterbridge.plugins.load(plugin, true, 'Jest test', true);
    expect(plugin.configured).toBe(true);

    startServerNodeSpy.mockImplementation(async () => {
      return Promise.resolve();
    });
    stopServerNodeSpy.mockImplementation(async () => {
      return Promise.resolve();
    });

    await waitMessageId(++WS_ID, '/api/disableplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/disableplugin', params: { pluginName: plugin.name } });
    expect(stopServerNodeSpy).toHaveBeenCalled();

    await waitMessageId(++WS_ID, '/api/enableplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/enableplugin', params: { pluginName: plugin.name } });
    expect(startServerNodeSpy).toHaveBeenCalled();

    startServerNodeSpy.mockRestore();
    stopServerNodeSpy.mockRestore();

    await matterbridge.plugins.shutdown(plugin.name, 'Jest test');
    await matterbridge.plugins.remove(plugin.name);
  }, 30000);

  test('Websocket API /api/save-plugin-config', async () => {
    const pluginName = 'matterbridge-mock4';
    const formData = { name: 'matterbridge-mock4', type: 'AccessoryPlatform', debug: false, unregisterOnShutdown: false, version: '1.2.2' };
    const data = await waitMessageId(++WS_ID, '/api/save-plugin-config', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/save-plugin-config',
      params: { pluginName, formData },
    });
    expect(data.error).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.success).toBe(true);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringMatching(/^Saving config for plugin/));

    // Wrong parameters
    await waitMessageId(++WS_ID, '/api/save-plugin-config', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/save-plugin-config',
      params: { pluginName: '', formData },
    });
    await waitMessageId(++WS_ID, '/api/save-plugin-config', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/save-plugin-config',
      params: { pluginName, formData: {} },
    });
    await waitMessageId(++WS_ID, '/api/save-plugin-config', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/save-plugin-config',
      params: { pluginName: 'matterbridge-notvalid', formData },
    });
  });

  test('Websocket API /api/removeplugin', async () => {
    (fetchBroadcastServerSpy as any).mockImplementationOnce(async (msg: WorkerMessage, timeout: number) => {
      return { result: { devices: [{ mode: 'server', uniqueId: '' }] } };
    });
    const pluginName = 'matterbridge-mock4';
    const data = await waitMessageId(++WS_ID, '/api/removeplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/removeplugin', params: { pluginName } });
    expect(data.error).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.success).toBe(true);
    await waiter('matterbridge-mock4 removed', () => {
      return matterbridge.plugins.get('matterbridge-mock4') === undefined;
    });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringMatching(/^Removed plugin/));

    // Wrong parameters
    await waitMessageId(++WS_ID, '/api/removeplugin', { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/removeplugin', params: { pluginName: '' } });
  });

  test('Websocket API /api/action with wrong plugin', async () => {
    const data = await waitMessageId(++WS_ID, '/api/action', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/action',
      params: { plugin: 'xyz', action: 'test' },
    });
    expect(data.success).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.error).toBeDefined();

    // Wrong parameters
    await waitMessageId(++WS_ID, '/api/action', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/action',
      params: { plugin: 'matterbridge-notvalid', action: 'test' },
    });
  });

  test('Websocket API /api/action with throw', async () => {
    const plugin = matterbridge.plugins.get('matterbridge-mock2');
    expect(plugin).toBeDefined();
    expect(plugin?.platform).toBeDefined();
    if (!plugin?.platform) return;
    spyOn(plugin.platform, 'onAction').mockImplementationOnce(async () => {
      throw new Error('Test error in action');
    });
    const data = await waitMessageId(++WS_ID, '/api/action', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/action',
      params: { plugin: 'matterbridge-mock2', action: 'test' },
    });
    expect(data.success).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.error).toBeDefined();
  });

  test('Websocket API /api/action', async () => {
    const data = await waitMessageId(++WS_ID, '/api/action', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/action',
      params: { plugin: 'matterbridge-mock2', action: 'test' },
    });
    expect(data.success).toBeTruthy();
    expect(data.response).toBeUndefined();
    expect(data.error).toBeUndefined();
  });

  test('Websocket API /api/config', async () => {
    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'unk', value: 'none' } }));
    let data = await waitMessageId(WS_ID, '/api/config');
    expect(data.id).toBe(WS_ID);
    expect(data.src).toBe('Matterbridge');
    expect(data.dst).toBe('Jest test');
    expect(data.method).toBe('/api/config');
    expect(data.params).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.error).toBe('Wrong parameter in /api/config');

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'unknown', value: 'none' } }));
    data = await waitMessageId(WS_ID);
    expect(data.error).toBe('Unknown parameter unknown in /api/config');

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setpassword', value: 'abc' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('password')).toBe('abc');

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setbridgemode', value: 'childbridge' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('bridgeMode')).toBe('childbridge');

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmbloglevel', value: 'Debug' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterbridgeLogLevel')).toBe(LogLevel.DEBUG);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmbloglevel', value: 'Info' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterbridgeLogLevel')).toBe(LogLevel.INFO);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmbloglevel', value: 'Notice' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterbridgeLogLevel')).toBe(LogLevel.NOTICE);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmbloglevel', value: 'Warn' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterbridgeLogLevel')).toBe(LogLevel.WARN);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmbloglevel', value: 'Error' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterbridgeLogLevel')).toBe(LogLevel.ERROR);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmbloglevel', value: 'Fatal' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterbridgeLogLevel')).toBe(LogLevel.FATAL);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmblogfile', value: true } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterbridgeFileLog')).toBe(true);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmblogfile', value: false } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterbridgeFileLog')).toBe(false);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmjloglevel', value: 'Debug' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterLogLevel')).toBe(MatterLogLevel.DEBUG);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmjloglevel', value: 'Info' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterLogLevel')).toBe(MatterLogLevel.INFO);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmjloglevel', value: 'Notice' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterLogLevel')).toBe(MatterLogLevel.NOTICE);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmjloglevel', value: 'Warn' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterLogLevel')).toBe(MatterLogLevel.WARN);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmjloglevel', value: 'Error' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterLogLevel')).toBe(MatterLogLevel.ERROR);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmjloglevel', value: 'Fatal' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterLogLevel')).toBe(MatterLogLevel.FATAL);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmjlogfile', value: true } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterFileLog')).toBe(true);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmjlogfile', value: false } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterFileLog')).toBe(false);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmdnsinterface', value: 'eth1' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('mattermdnsinterface')).toBe('eth1');

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setipv4address', value: 'localhost' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matteripv4address')).toBe('localhost');

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setipv6address', value: '::1' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matteripv6address')).toBe('::1');

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmatterport', value: '5550' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterport')).toBe(5550);
    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmatterport', value: '5000' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBeUndefined();
    expect(data.error).toBe('Invalid value: reset matter commissioning port to default 5540');
    expect(await matterbridge.nodeContext?.get('matterport')).toBe(5540);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmatterdiscriminator', value: '3040' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterdiscriminator')).toBe(3040);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmatterdiscriminator', value: '5000' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBeUndefined();
    expect(data.error).toBe('Invalid value: reset matter commissioning discriminator to default undefined');
    expect(await matterbridge.nodeContext?.get('matterdiscriminator')).toBe(undefined);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmatterpasscode', value: '20202026' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('matterpasscode')).toBe(20202026);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setmatterpasscode', value: '-11' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBeUndefined();
    expect(data.error).toBe('Invalid value: reset matter commissioning passcode to default undefined');
    expect(await matterbridge.nodeContext?.get('matterpasscode')).toBe(undefined);

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setvirtualmode', value: 'disabled' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('virtualmode')).toBe('disabled');

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setvirtualmode', value: 'light' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('virtualmode')).toBe('light');

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setvirtualmode', value: 'outlet' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('virtualmode')).toBe('outlet');

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setvirtualmode', value: 'switch' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('virtualmode')).toBe('switch');

    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setvirtualmode', value: 'mounted_switch' } }));
    data = await waitMessageId(WS_ID);
    expect(data.success).toBe(true);
    expect(await matterbridge.nodeContext?.get('virtualmode')).toBe('mounted_switch');
  }, 60000);

  test('Websocket API /api/config with invalid values does not change config', async () => {
    const ctx = matterbridge.nodeContext;
    // Cases that take no action and send no response on an invalid value: capture the value before, assert it is unchanged after.
    const noResponseCases: { name: string; value: unknown; key: string }[] = [
      { name: 'setpassword', value: 123, key: 'password' },
      { name: 'setbridgemode', value: 'invalidmode', key: 'bridgeMode' },
      { name: 'setmbloglevel', value: 'ab', key: 'matterbridgeLogLevel' },
      { name: 'setmblogfile', value: 'notbool', key: 'matterbridgeFileLog' },
      { name: 'setmjloglevel', value: 'ab', key: 'matterLogLevel' },
      { name: 'setmjlogfile', value: 'notbool', key: 'matterFileLog' },
      { name: 'setmdnsinterface', value: 123, key: 'mattermdnsinterface' },
      { name: 'setipv4address', value: 123, key: 'matteripv4address' },
      { name: 'setipv6address', value: 123, key: 'matteripv6address' },
    ];
    const before = new Map<string, unknown>();
    for (const c of noResponseCases) before.set(c.key, await ctx?.get(c.key));
    for (const c of noResponseCases) {
      ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: c.name, value: c.value } }));
    }

    // Numeric (non-string) values take the cond-expr false side (parsed value 0). They always respond (success or reset error).
    // Awaiting these also guarantees the fire-and-forget messages above were processed (in-order delivery).
    for (const name of ['setmatterport', 'setmatterdiscriminator', 'setmatterpasscode']) {
      ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name, value: 5550 } }));
      const data = await waitMessageId(WS_ID, '/api/config');
      expect(data.id).toBe(WS_ID);
    }

    // setvirtualmode always responds, even when the value is invalid (the guard just skips the state change).
    const virtualBefore = await ctx?.get('virtualmode');
    ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name: 'setvirtualmode', value: 123 } }));
    const vData = await waitMessageId(WS_ID);
    expect(vData.success).toBe(true);
    expect(await ctx?.get('virtualmode')).toBe(virtualBefore);

    for (const c of noResponseCases) expect(await ctx?.get(c.key)).toBe(before.get(c.key));
  }, 60000);

  test('Websocket API /api/config with empty mdns/ip values resets to all interfaces/addresses', async () => {
    for (const name of ['setmdnsinterface', 'setipv4address', 'setipv6address']) {
      ws.send(JSON.stringify({ id: ++WS_ID, dst: 'Matterbridge', src: 'Jest test', method: '/api/config', params: { name, value: '' } }));
      const data = await waitMessageId(WS_ID, '/api/config');
      expect(data.success).toBe(true);
    }
    expect(matterbridge.mdnsInterface).toBeUndefined();
    expect(matterbridge.ipv4Address).toBeUndefined();
    expect(matterbridge.ipv6Address).toBeUndefined();
  }, 60000);

  for (const method of ['/api/select', '/api/unselect'] as const) {
    for (const params of [
      {},
      { serialNumber: '0x123456789', deviceName: 'Switch plugin 1' },
      { pluginName: 'matterbridge-mock1', deviceName: 'Switch plugin 1' },
      { pluginName: 'matterbridge-mock1', serialNumber: '0x123456789' },
    ]) {
      test(`Websocket API ${method} rejects missing required parameters ${JSON.stringify(params)}`, async () => {
        const data = await waitMessageId(++WS_ID, method, { id: WS_ID, dst: 'Matterbridge', src: 'Jest test', method, params });
        expect(data.success).toBeUndefined();
        expect(data.response).toBeUndefined();
        expect(data.error).toBe(`Wrong parameters in ${method}`);
      });
    }
  }

  test('Websocket API /api/select with selectdevice and invalid plugin', async () => {
    const data = await waitMessageId(++WS_ID, '/api/select', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/select',
      params: { pluginName: 'matterbridge-invalid', serialNumber: '0x123456789', deviceName: 'Switch plugin 1' },
    });
    expect(data.success).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.error).toBeDefined();
  });

  test('Websocket API /api/unselect with unselectdevice and invalid plugin', async () => {
    const data = await waitMessageId(++WS_ID, '/api/unselect', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/unselect',
      params: { pluginName: 'matterbridge-invalid', serialNumber: '0x123456789', deviceName: 'Switch plugin 1' },
    });
    expect(data.success).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.error).toBeDefined();
  });

  test('Websocket API /api/unselect plugin matterbridge-mock1 with unselectdevice from name', async () => {
    const config = matterbridge.plugins.get('matterbridge-mock1')?.configJson;
    expect(config).toBeDefined();
    if (!config) return;
    config.postfix = 'JST';
    config.whiteList = ['Switch plugin 1'];
    expect(config.whiteList).toEqual(['Switch plugin 1']);
    expect(config.blackList).toEqual([]);
    const data = await waitMessageId(++WS_ID, '/api/unselect', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/unselect',
      params: { pluginName: 'matterbridge-mock1', serialNumber: '0x123456789', deviceName: 'Switch plugin 1' },
    });
    expect(data.success).toBeTruthy();
    expect(data.response).toBeUndefined();
    expect(data.error).toBeUndefined();
    expect(config.whiteList).toEqual([]);
    expect(config.blackList).toEqual(['Switch plugin 1']);
  });

  test('Websocket API /api/unselect plugin matterbridge-mock2 with unselectdevice from serial', async () => {
    const config = matterbridge.plugins.get('matterbridge-mock2')?.configJson;
    expect(config).toBeDefined();
    if (!config) return;
    config.postfix = 'JST';
    config.whiteList = ['0x123456789'];
    expect(config.whiteList).toEqual(['0x123456789']);
    expect(config.blackList).toEqual([]);
    const data = await waitMessageId(++WS_ID, '/api/unselect', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/unselect',
      params: { pluginName: 'matterbridge-mock2', serialNumber: '0x123456789', deviceName: 'Outlet plugin 2' },
    });
    expect(data.success).toBeTruthy();
    expect(data.response).toBeUndefined();
    expect(data.error).toBeUndefined();
    expect(config.whiteList).toEqual([]);
    expect(config.blackList).toEqual(['0x123456789']);
  });

  test('Websocket API /api/unselect plugin matterbridge-mock3 with unselectdevice', async () => {
    const config = matterbridge.plugins.get('matterbridge-mock3')?.configJson;
    expect(config).toBeDefined();
    expect(config?.whiteList).toEqual([]);
    expect(config?.blackList).toEqual([]);
    const data = await waitMessageId(++WS_ID, '/api/unselect', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/unselect',
      params: { pluginName: 'matterbridge-mock3', serialNumber: '0x123456789', deviceName: 'Light plugin 3' },
    });
    expect(data.success).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.error).toBeDefined();
    expect(config?.whiteList).toEqual([]);
    expect(config?.blackList).toEqual([]);
  });

  test('Websocket API /api/select plugin matterbridge-mock1 with selectdevice from name', async () => {
    const config = matterbridge.plugins.get('matterbridge-mock1')?.configJson;
    expect(config).toBeDefined();
    if (!config) return;
    config.postfix = 'JST';
    config.whiteList = ['DeviceXYZ'];
    expect(config.whiteList).toEqual(['DeviceXYZ']);
    expect(config.blackList).toEqual(['Switch plugin 1']);
    const data = await waitMessageId(++WS_ID, '/api/select', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/select',
      params: { pluginName: 'matterbridge-mock1', serialNumber: '0x123456789', deviceName: 'Switch plugin 1' },
    });
    expect(data.success).toBeTruthy();
    expect(data.response).toBeUndefined();
    expect(data.error).toBeUndefined();
    expect(config.whiteList).toEqual(['DeviceXYZ', 'Switch plugin 1']);
    expect(config.blackList).toEqual([]);
  });

  test('Websocket API /api/select plugin matterbridge-mock2 with selectdevice from serial', async () => {
    const config = matterbridge.plugins.get('matterbridge-mock2')?.configJson;
    expect(config).toBeDefined();
    if (!config) return;
    config.whiteList = ['SerialXYZ'];
    expect(config.whiteList).toEqual(['SerialXYZ']);
    expect(config.blackList).toEqual(['0x123456789']);
    const data = await waitMessageId(++WS_ID, '/api/select', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/select',
      params: { pluginName: 'matterbridge-mock2', serialNumber: '0x123456789', deviceName: 'Outlet plugin 2' },
    });
    expect(data.success).toBeTruthy();
    expect(data.response).toBeUndefined();
    expect(data.error).toBeUndefined();
    expect(config.whiteList).toEqual(['SerialXYZ', '0x123456789']);
    expect(config.blackList).toEqual([]);
  });

  test('Websocket API /api/select plugin matterbridge-mock3 with selectdevice', async () => {
    const config = matterbridge.plugins.get('matterbridge-mock3')?.configJson;
    expect(config).toBeDefined();
    expect(config?.whiteList).toEqual([]);
    expect(config?.blackList).toEqual([]);
    const data = await waitMessageId(++WS_ID, '/api/select', {
      id: WS_ID,
      dst: 'Matterbridge',
      src: 'Jest test',
      method: '/api/select',
      params: { pluginName: 'matterbridge-mock3', serialNumber: '0x123456789', deviceName: 'Light plugin 3' },
    });
    expect(data.success).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.error).toBeDefined();
    expect(config?.whiteList).toEqual([]);
    expect(config?.blackList).toEqual([]);
  });

  test('Websocket SendMessage', async () => {
    const spyWssBroadcastMessage = spyOn(Frontend.prototype, 'wssBroadcastMessage');
    matterbridge.frontend.wssSendLogMessage('', '', '', ``);
    expect(spyWssBroadcastMessage).not.toHaveBeenCalled();

    expect(ws).toBeDefined();
    expect(ws.readyState).toBe(WebSocket.OPEN);
    const received = new Promise((resolve) => {
      const onMessage = (event: WebSocket.MessageEvent) => {
        const data = JSON.parse(event.data as string);
        if (data.method === 'log') {
          ws.removeEventListener('message', onMessage);
          resolve(event.data);
        }
      };
      ws.addEventListener('message', onMessage);
    });
    matterbridge.frontend.wssSendLogMessage(
      'info',
      '12:45',
      'Frontend',
      `***${CYAN}Test message 01234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789${rs}`,
    );
    const response = await received;
    expect(response).toBeDefined();
    const data = JSON.parse(response as string) as WsMessageApiLog;
    expect(data).toBeDefined();
    expect(isBroadcast(data)).toBe(true);
    expect(isApiRequest(data)).toBe(false);
    expect(isApiResponse(data)).toBe(false);
    expect(data.id).toBe(0);
    expect(data.src).toBe('Matterbridge');
    expect(data.dst).toBe('Frontend');
    expect(data.response.level).toBe('info');
    expect(data.response.time).toBe('12:45');
    expect(data.response.name).toBe('Frontend');
    expect(data.response.message).toBe('Test message 01234567890123456789 ... 01234567890123456789');
    expect(data.method).toBe('log');
    expect(data.response).toEqual({ level: 'info', time: '12:45', name: 'Frontend', message: 'Test message 01234567890123456789 ... 01234567890123456789' });
    expect((data as any).error).toBeUndefined();
    expect(spyWssBroadcastMessage).toHaveBeenCalled();
    spyWssBroadcastMessage.mockRestore();
  });

  test('Websocket SendRefreshRequired', async () => {
    expect(ws).toBeDefined();
    expect(ws.readyState).toBe(WebSocket.OPEN);
    const received = new Promise((resolve) => {
      const onMessage = (event: WebSocket.MessageEvent) => {
        const data = JSON.parse(event.data as string);
        if (data.method === 'refresh_required') {
          ws.removeEventListener('message', onMessage);
          resolve(event.data);
        }
      };
      ws.addEventListener('message', onMessage);
    });
    matterbridge.frontend.wssSendRefreshRequired('matter');
    const response = await received;
    expect(response).toBeDefined();
    const data = JSON.parse(response as string);
    expect(data).toBeDefined();
    expect(data.id).toBe(0);
    expect(data.src).toBe('Matterbridge');
    expect(data.dst).toBe('Frontend');
    expect(data.method).toBe('refresh_required');
    expect(data.response).toEqual({ changed: 'matter' });
    expect(data.error).toBeUndefined();
  });

  test('Websocket SendRestartRequired', async () => {
    expect(ws).toBeDefined();
    expect(ws.readyState).toBe(WebSocket.OPEN);
    const received = new Promise((resolve) => {
      const onMessage = (event: WebSocket.MessageEvent) => {
        const data = JSON.parse(event.data as string);
        if (data.method === 'restart_required') {
          ws.removeEventListener('message', onMessage);
          resolve(event.data);
        }
      };
      ws.addEventListener('message', onMessage);
    });
    matterbridge.frontend.wssSendRestartRequired();
    const response = await received;
    expect(response).toBeDefined();
    const data = JSON.parse(response as string);
    expect(data).toBeDefined();
    expect(data.id).toBe(0);
    expect(data.src).toBe('Matterbridge');
    expect(data.dst).toBe('Frontend');
    expect(data.method).toBe('restart_required');
    expect(data.response).toEqual({ fixed: false });
    expect(data.error).toBeUndefined();
    expect(wssSendSnackbarMessageFrontendSpy).toHaveBeenCalledWith('Restart required', 0);
  });

  test('Websocket SendRestartNotRequired', async () => {
    expect(ws).toBeDefined();
    expect(ws.readyState).toBe(WebSocket.OPEN);
    const received = new Promise((resolve) => {
      const onMessage = (event: WebSocket.MessageEvent) => {
        const data = JSON.parse(event.data as string);
        if (data.method === 'restart_not_required') {
          ws.removeEventListener('message', onMessage);
          resolve(event.data);
        }
      };
      ws.addEventListener('message', onMessage);
    });
    matterbridge.frontend.wssSendRestartNotRequired();
    const response = await received;
    expect(response).toBeDefined();
    const data = JSON.parse(response as string);
    expect(data).toBeDefined();
    expect(data.id).toBe(0);
    expect(data.src).toBe('Matterbridge');
    expect(data.dst).toBe('Frontend');
    expect(data.method).toBe('restart_not_required');
    expect(data.params).toBeUndefined();
    expect(data.response).toBeUndefined();
    expect(data.error).toBeUndefined();
    expect(wssSendCloseSnackbarMessageFrontendSpy).toHaveBeenCalledWith('Restart required');
  });

  test('Websocket SendUpdateRequired', async () => {
    expect(ws).toBeDefined();
    expect(ws.readyState).toBe(WebSocket.OPEN);
    const received = new Promise((resolve) => {
      const onMessage = (event: WebSocket.MessageEvent) => {
        const data = JSON.parse(event.data as string);
        if (data.method === 'update_required') {
          ws.removeEventListener('message', onMessage);
          resolve(event.data);
        }
      };
      ws.addEventListener('message', onMessage);
    });
    matterbridge.frontend.wssSendUpdateRequired('3.3.0');
    const response = await received;
    expect(response).toBeDefined();
    const data = JSON.parse(response as string);
    expect(data).toBeDefined();
    expect(data.id).toBe(0);
    expect(data.src).toBe('Matterbridge');
    expect(data.dst).toBe('Frontend');
    expect(data.method).toBe('update_required');
    expect(data.response).toEqual({ version: '3.3.0', devVersion: false });
    expect(data.error).toBeUndefined();
  });

  test('Websocket SendPluginUpdateRequired', async () => {
    expect(ws).toBeDefined();
    expect(ws.readyState).toBe(WebSocket.OPEN);
    const received = new Promise((resolve) => {
      const onMessage = (event: WebSocket.MessageEvent) => {
        const data = JSON.parse(event.data as string);
        if (data.method === 'plugin_update_required') {
          ws.removeEventListener('message', onMessage);
          resolve(event.data);
        }
      };
      ws.addEventListener('message', onMessage);
    });
    matterbridge.frontend.wssSendPluginUpdateRequired('matterbridge-example', '1.2.3', true);
    const response = await received;
    expect(response).toBeDefined();
    const data = JSON.parse(response as string);
    expect(data).toBeDefined();
    expect(data.id).toBe(0);
    expect(data.src).toBe('Matterbridge');
    expect(data.dst).toBe('Frontend');
    expect(data.method).toBe('plugin_update_required');
    expect(data.response).toEqual({ plugin: 'matterbridge-example', version: '1.2.3', devVersion: true });
    expect(data.error).toBeUndefined();
  });

  test('Websocket SendPluginStatusUpdate', async () => {
    expect(ws).toBeDefined();
    expect(ws.readyState).toBe(WebSocket.OPEN);
    const received = new Promise((resolve) => {
      const onMessage = (event: WebSocket.MessageEvent) => {
        const data = JSON.parse(event.data as string);
        if (data.method === 'plugin_status_update') {
          ws.removeEventListener('message', onMessage);
          resolve(event.data);
        }
      };
      ws.addEventListener('message', onMessage);
    });
    matterbridge.frontend.wssSendPluginStatusUpdate('matterbridge-example', { enabled: true });
    const response = await received;
    expect(response).toBeDefined();
    const data = JSON.parse(response as string);
    expect(data).toBeDefined();
    expect(data.id).toBe(0);
    expect(data.src).toBe('Matterbridge');
    expect(data.dst).toBe('Frontend');
    expect(data.method).toBe('plugin_status_update');
    expect(data.response).toEqual({ plugin: 'matterbridge-example', status: { enabled: true } });
    expect(data.error).toBeUndefined();
  });

  test('Websocket SendMatterbridgeStatusUpdate', async () => {
    expect(ws).toBeDefined();
    expect(ws.readyState).toBe(WebSocket.OPEN);
    const received = new Promise((resolve) => {
      const onMessage = (event: WebSocket.MessageEvent) => {
        const data = JSON.parse(event.data as string);
        if (data.method === 'matterbridge_status_update') {
          ws.removeEventListener('message', onMessage);
          resolve(event.data);
        }
      };
      ws.addEventListener('message', onMessage);
    });
    matterbridge.frontend.wssSendMatterbridgeStatusUpdate('started');
    const response = await received;
    expect(response).toBeDefined();
    const data = JSON.parse(response as string);
    expect(data).toBeDefined();
    expect(data.id).toBe(0);
    expect(data.src).toBe('Matterbridge');
    expect(data.dst).toBe('Frontend');
    expect(data.method).toBe('matterbridge_status_update');
    expect(data.response).toEqual({ status: 'started' });
    expect(data.error).toBeUndefined();
  });

  test('Websocket SendSnackbarMessage', async () => {
    expect(ws).toBeDefined();
    expect(ws.readyState).toBe(WebSocket.OPEN);
    const received = new Promise((resolve) => {
      const onMessage = (event: WebSocket.MessageEvent) => {
        const data = JSON.parse(event.data as string);
        if (data.method === 'snackbar') {
          ws.removeEventListener('message', onMessage);
          resolve(event.data);
        }
      };
      ws.addEventListener('message', onMessage);
    });
    matterbridge.frontend.wssSendSnackbarMessage('Message');
    const response = await received;
    expect(response).toBeDefined();
    const data = JSON.parse(response as string);
    expect(data).toBeDefined();
    expect(data.id).toBe(0);
    expect(data.src).toBe('Matterbridge');
    expect(data.dst).toBe('Frontend');
    expect(data.method).toBe('snackbar');
    expect(data.response).toEqual({ message: 'Message', timeout: 5, severity: 'info' });
    expect(data.error).toBeUndefined();
  });

  test('Websocket SendCloseSnackbarMessage', async () => {
    expect(ws).toBeDefined();
    expect(ws.readyState).toBe(WebSocket.OPEN);
    const received = new Promise((resolve) => {
      const onMessage = (event: WebSocket.MessageEvent) => {
        const data = JSON.parse(event.data as string);
        if (data.method === 'close_snackbar') {
          ws.removeEventListener('message', onMessage);
          resolve(event.data);
        }
      };
      ws.addEventListener('message', onMessage);
    });
    matterbridge.frontend.wssSendCloseSnackbarMessage('Message');
    const response = await received;
    expect(response).toBeDefined();
    const data = JSON.parse(response as string);
    expect(data).toBeDefined();
    expect(data.id).toBe(0);
    expect(data.src).toBe('Matterbridge');
    expect(data.dst).toBe('Frontend');
    expect(data.method).toBe('close_snackbar');
    expect(data.response).toEqual({ message: 'Message' });
    expect(data.error).toBeUndefined();
  });

  test('Websocket SendAttributeChangedMessage', async () => {
    expect(ws).toBeDefined();
    expect(ws.readyState).toBe(WebSocket.OPEN);
    const received = new Promise((resolve) => {
      const onMessage = (event: WebSocket.MessageEvent) => {
        const data = JSON.parse(event.data as string);
        if (data.method === 'state_update') {
          ws.removeEventListener('message', onMessage);
          resolve(event.data);
        }
      };
      ws.addEventListener('message', onMessage);
    });
    matterbridge.frontend.wssSendAttributeChangedMessage('matterbridge-mock1', 'serial', 'unique', EndpointNumber(123), '123', 'cluster', 'attribute', 'value');
    const response = await received;
    expect(response).toBeDefined();
    const data = JSON.parse(response as string);
    expect(data).toBeDefined();
    expect(data.id).toBe(0);
    expect(data.src).toBe('Matterbridge');
    expect(data.dst).toBe('Frontend');
    expect(data.method).toBe('state_update');
    expect(data.response).toEqual({
      attribute: 'attribute',
      cluster: 'cluster',
      id: '123',
      number: 123,
      plugin: 'matterbridge-mock1',
      serialNumber: 'serial',
      uniqueId: 'unique',
      value: 'value',
    });
    expect(data.error).toBeUndefined();
  });

  test('Websocket BroadcastMessage', async () => {
    expect(ws).toBeDefined();
    expect(ws.readyState).toBe(WebSocket.OPEN);
    const received = new Promise((resolve) => {
      const onMessage = (event: WebSocket.MessageEvent) => {
        const data = JSON.parse(event.data as string);
        if (data.method === 'system_update') {
          ws.removeEventListener('message', onMessage);
          resolve(event.data);
        }
      };
      ws.addEventListener('message', onMessage);
    });
    const msg: WsMessageApiSystemUpdate = {
      id: 0,
      method: 'system_update',
      src: 'Matterbridge',
      dst: 'Frontend',
      success: true,
      response: {
        systemUptime: 'su',
        processUptime: 'pu',
        totalMemory: 'tm',
        freeMemory: 'fm',
        constrainedMemory: 'cm',
        rss: 'rss',
        heapTotal: 'ht',
        heapUsed: 'hu',
        external: 'ext',
        arrayBuffers: 'ab',
        cpuUsage: 1.23,
        processCpuUsage: 4.56,
      },
    };
    expect(isBroadcast(msg as any)).toBeTruthy();
    expect(isApiRequest(msg as any)).toBeFalsy();
    expect(isApiResponse(msg as any)).toBeFalsy();
    matterbridge.frontend.wssBroadcastMessage(msg);
    const response = await received;
    expect(response).toBeDefined();
    const data = JSON.parse(response as string);
    expect(data).toBeDefined();
    expect(data.id).toBe(0);
    expect(data.src).toBe('Matterbridge');
    expect(data.dst).toBe('Frontend');
    expect(data.method).toBe('system_update');
    expect(data.response).toEqual(msg.response);
    expect(data.error).toBeUndefined();
  });

  test('Remove mock plugin 1', async () => {
    expect((matterbridge as any).plugins.has('matterbridge-mock1')).toBeTruthy();
    await (matterbridge as any).plugins.remove('./packages/core/src/mock/plugin1');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Removed plugin ${plg}matterbridge-mock1${nf}`);
    expect((matterbridge as any).plugins.has('matterbridge-mock1')).toBeFalsy();
  });

  test('Remove mock plugin 2', async () => {
    expect((matterbridge as any).plugins.has('matterbridge-mock2')).toBeTruthy();
    await (matterbridge as any).plugins.remove('./packages/core/src/mock/plugin2');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Removed plugin ${plg}matterbridge-mock2${nf}`);
    expect((matterbridge as any).plugins.has('matterbridge-mock2')).toBeFalsy();
  });

  test('Remove mock plugin 3', async () => {
    expect((matterbridge as any).plugins.has('matterbridge-mock3')).toBeTruthy();
    await (matterbridge as any).plugins.remove('./packages/core/src/mock/plugin3');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Removed plugin ${plg}matterbridge-mock3${nf}`);
    expect((matterbridge as any).plugins.has('matterbridge-mock3')).toBeFalsy();
  });

  test('Plugins removed', async () => {
    // process.stdout.write(`${inspect((matterbridge as any).plugins.array(), { showHidden: false, colors: true, depth: 1 })}`);
    expect((matterbridge as any).plugins.size).toBe(0);
  });

  test('Matterbridge.destroyInstance() -bridge mode', async () => {
    // Destroy the Matterbridge instance
    await destroyInstance(matterbridge);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Stopping the frontend...`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Frontend app closed successfully`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `WebSocket server closed successfully`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Http server closed successfully`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Frontend stopped successfully`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, `Cleanup completed. Shutting down...`);

    // Close mDNS instance
    // await closeMdnsInstance(matterbridge);
  });
});
