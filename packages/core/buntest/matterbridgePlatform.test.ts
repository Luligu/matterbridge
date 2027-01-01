/**
 * @file packages/core/buntest/matterbridgePlatform.test.ts
 * @description This file contains the tests for the MatterbridgePlatform class.
 * @author Luca Liguori
 */

/* oxlint-disable typescript/prefer-nullish-coalescing */

const NAME = 'MatterbridgePlatform';
const MATTER_PORT = 7000;
const MATTER_CREATE_ONLY = true;

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, test, vi } from 'bun:test';
import path from 'node:path';

import { BasicInformation } from '@matter/types/clusters/basic-information';
import { BridgedDeviceBasicInformation } from '@matter/types/clusters/bridged-device-basic-information';
import { EndpointNumber } from '@matter/types/datatype';
import { Namespace } from '@matter/types/globals';
import { flushAsync } from '@matterbridge/test-utils';
import {
  addBridgedEndpoint,
  aggregator,
  addVirtualEndpoint,
  createServerNode,
  createTestEnvironment,
  destroyTestEnvironment,
  flushServerNode,
  getMatterbridge,
  removeAllBridgedEndpoints,
  removeBridgedEndpoint,
  startServerNode,
  stopServerNode,
} from '@matterbridge/test-utils/buntest/matter';
import { log, loggerDebugSpy, loggerLogSpy, loggerWarnSpy, setDebug, setupTest } from '@matterbridge/test-utils/buntest/setup';
import { BroadcastServer } from '@matterbridge/thread/server';
import type { PlatformMatterbridge, WorkerMessage } from '@matterbridge/types';
import { AnsiLogger, CYAN, db, er, LogLevel, nf, TimestampFormat, wr } from 'node-ansi-logger';
import { NodeStorageManager } from 'node-persist-manager';

import { bridgedNode, contactSensor, humiditySensor, powerSource, temperatureSensor } from '../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../src/matterbridgeEndpoint.js';
import { getSnapshot } from '../src/matterbridgeEndpointHelpers.js';
import { assertMatterbridgePlatform, isMatterbridgePlatform, MatterbridgePlatform } from '../src/matterbridgePlatform.js';
import { toApiClusters, toApiDevice } from '../src/matterNodeHelpers.js';
import { waitFor } from './bunUtils.js';

// Setup the test environment
await setupTest(NAME, false);

// Spy on the Matterbridge node helpers injected into the platform via setMatterNode.
const addBridgedEndpointMatterbridgeSpy = vi.fn(addBridgedEndpoint);
const removeBridgedEndpointMatterbridgeSpy = vi.fn(removeBridgedEndpoint);
const removeAllBridgedEndpointsMatterbridgeSpy = vi.fn(removeAllBridgedEndpoints);

describe('Matterbridge platform', () => {
  let matterbridge: PlatformMatterbridge;
  let platform: MatterbridgePlatform;
  const serverLog = new AnsiLogger({ logName: 'BroadcastServer', logTimestampFormat: TimestampFormat.TIME_MILLIS, logLevel: LogLevel.DEBUG });

  // The 'matterbridge' responder updates the shared instance when checkUpdates broadcasts the resolved versions.
  const matterbridgeServer = new BroadcastServer('matterbridge', serverLog);
  matterbridgeServer.on('broadcast_message', (msg: WorkerMessage) => {
    //
  });

  // The 'plugins' responder answers plugins_add and plugins_apipluginarray fetches and stores the added plugins.
  const pluginsServer = new BroadcastServer('plugins', serverLog);
  pluginsServer.on('broadcast_message', (msg: WorkerMessage) => {
    if (!pluginsServer.isWorkerRequest(msg)) return;
    if (msg.type === 'plugins_getschema') {
      pluginsServer?.respond({ type: 'plugins_getschema', src: 'plugins', dst: msg.src, id: msg.id, timestamp: msg.timestamp, result: { schema: {} } });
    } else if (msg.type === 'plugins_saveconfigfromjson') {
      pluginsServer.respond({ ...msg, result: { success: true } });
    }
  });

  async function registerDevice(deviceName: string, serialNumber: string, uniqueId: string | undefined, id: string | undefined, number?: number): Promise<MatterbridgeEndpoint> {
    const device = new MatterbridgeEndpoint([bridgedNode, powerSource], { id, number: number ? EndpointNumber(number) : undefined }, true);
    device.createDefaultBridgedDeviceBasicInformationClusterServer(deviceName, serialNumber);
    device.createDefaultPowerSourceBatteryClusterServer();
    if (uniqueId) device.uniqueId = uniqueId;
    await platform.registerDevice(device);
    return device;
  }

  beforeAll(async () => {
    // Setup the Matter test environment
    await createTestEnvironment();

    // Create the server node and aggregator
    await createServerNode(MATTER_PORT, undefined, 0, 0, 0);

    // Start the server node if not in create-only mode
    if (!MATTER_CREATE_ONLY) await startServerNode();

    matterbridge = { ...getMatterbridge(), log } as PlatformMatterbridge;
  });

  beforeEach(() => {
    // Clear all mocks before each test
    vi.clearAllMocks();
  });

  afterEach(async () => {
    // Clear debug mode after each test
    await setDebug(false);
  });

  afterAll(async () => {
    // Close the BroadcastServer responders
    matterbridgeServer?.close();
    pluginsServer?.close();

    // Stop or flush the server node depending on the create-only mode
    if (MATTER_CREATE_ONLY) await flushServerNode();
    else await stopServerNode();

    // Destroy the Matter test environment
    await destroyTestEnvironment();

    // Restore all mocks
    vi.restoreAllMocks();
  }, 30000);

  test('should have created an instance of MatterbridgePlatform', async () => {
    // @ts-expect-error access private constructor
    platform = new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Matterbridge platform' }), {
      name: 'test',
      type: 'type',
      version: '1.0.0',
      debug: false,
      unregisterOnShutdown: false,
    });
    // Should not be registered until setMatterNode is called
    expect(await platform.registerVirtualDevice('Virtual', 'switch', async () => Promise.resolve())).toBe(false);

    // Inject in the platform the Matterbridge node helpers using local spies
    // @ts-expect-error - setMatterNode is intentionally private
    platform.setMatterNode(addBridgedEndpointMatterbridgeSpy, removeBridgedEndpointMatterbridgeSpy, removeAllBridgedEndpointsMatterbridgeSpy, addVirtualEndpoint);

    // Add the platform to the Matterbridge environment
    expect(platform).toBeDefined();
    expect(platform).toBeInstanceOf(MatterbridgePlatform);
    expect(platform.name).toBe('test');
    expect(platform.context).toBeUndefined();
    expect(platform.getSelectDevices()).toHaveLength(0);
    expect(platform.getSelectEntities()).toHaveLength(0);
    expect(platform.ready).toBeInstanceOf(Promise);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Creating storage for plugin test'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Creating context for plugin test'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Loading selectDevice for plugin test'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Loading selectEntity for plugin test'));

    vi.clearAllMocks();
    await platform.ready;
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Created context for plugin test'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Loaded 0 selectDevice for plugin test'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Loaded 0 selectEntity for plugin test'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('MatterbridgePlatform for plugin test is fully initialized'));

    expect(() => assertMatterbridgePlatform(platform)).not.toThrow();
    expect(() => assertMatterbridgePlatform({})).toThrow();
    const [devices, selectDevices, selectEntities] = await Promise.all([
      matterbridgeServer.fetch({ type: 'platform_get_apidevices', src: 'matterbridge', dst: 'platform', params: { pluginName: platform.name, extended: false } }),
      matterbridgeServer.fetch({ type: 'platform_get_apiselectdevices', src: 'matterbridge', dst: 'platform', params: { pluginName: platform.name } }),
      matterbridgeServer.fetch({ type: 'platform_get_apiselectentities', src: 'matterbridge', dst: 'platform', params: { pluginName: platform.name } }),
    ]);
    expect(devices.result.devices).toEqual([]);
    expect(selectDevices.result.devices).toEqual(platform.getSelectDevices());
    expect(selectEntities.result.entities).toEqual(platform.getSelectEntities());
  });

  test('should ignore unsupported broadcast requests and requests for another plugin', async () => {
    const responseSpy = vi.fn();
    matterbridgeServer.on('broadcast_message', responseSpy);

    try {
      matterbridgeServer.request({ type: 'test_simple', src: 'matterbridge', dst: 'platform' });
      matterbridgeServer.request({ type: 'platform_get_apidevices', src: 'matterbridge', dst: 'platform', params: { pluginName: 'missing-plugin', extended: false } });
      matterbridgeServer.request({ type: 'platform_get_apiselectdevices', src: 'matterbridge', dst: 'platform', params: { pluginName: 'missing-plugin' } });
      matterbridgeServer.request({ type: 'platform_get_apiselectentities', src: 'matterbridge', dst: 'platform', params: { pluginName: 'missing-plugin' } });
      matterbridgeServer.request({
        type: 'platform_unregister_device',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: 'missing-plugin', serialNumber: 'missing-serial', uniqueId: 'missing-unique-id' },
      });
      matterbridgeServer.request({
        type: 'platform_rename_device',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: 'missing-plugin', serialNumber: 'missing-serial', uniqueId: 'missing-unique-id', label: 'New name' },
      });
      matterbridgeServer.request({
        type: 'platform_get_apiclusters',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: 'missing-plugin', number: 155, serialNumber: 'missing-serial', uniqueId: 'missing-unique-id' },
      });
      const current = await matterbridgeServer.fetch({
        type: 'platform_get_apidevices',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: platform.name, extended: false },
      });
      expect(current.result.devices).toEqual([]);
      expect(responseSpy).toHaveBeenCalledTimes(1);
      expect(responseSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'platform_get_apidevices' }));
    } finally {
      matterbridgeServer.off('broadcast_message', responseSpy);
    }
  });

  test('should validate and assert MatterbridgePlatform instances', async () => {
    // @ts-expect-error access private constructor
    const guardPlatform: MatterbridgePlatform = new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Matterbridge platform guard' }), {
      name: 'guard',
      type: 'type',
      version: '1.0.0',
      debug: false,
      unregisterOnShutdown: false,
    });
    await guardPlatform.ready;

    const brand = Object.getOwnPropertySymbols(guardPlatform).find((symbol) => symbol.description === 'MatterbridgePlatform.brand');

    expect(isMatterbridgePlatform(guardPlatform)).toBe(true);
    // oxlint-disable-next-line unicorn/no-useless-undefined
    expect(isMatterbridgePlatform(undefined)).toBe(false);
    expect(isMatterbridgePlatform(null)).toBe(false);
    expect(isMatterbridgePlatform('string')).toBe(false);

    const instanceWithoutBrand = Object.create(MatterbridgePlatform.prototype) as MatterbridgePlatform;
    Object.assign(instanceWithoutBrand, { name: 'missing-brand', type: 'AnyPlatform', version: '1.0.0', config: {} });
    expect(isMatterbridgePlatform(instanceWithoutBrand)).toBe(false);

    expect(brand).toBeDefined();
    if (!brand) throw new Error('MatterbridgePlatform brand symbol not found');

    const brandedWithoutInstance = {
      name: 'fake',
      type: 'AnyPlatform',
      version: '1.0.0',
      config: {},
      [brand]: true,
    };
    expect(isMatterbridgePlatform(brandedWithoutInstance)).toBe(false);

    // @ts-expect-error access private constructor
    const invalidShapePlatform: MatterbridgePlatform = new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Matterbridge platform invalid shape' }), {
      name: 'invalid-shape',
      type: 'type',
      version: '1.0.0',
      debug: false,
      unregisterOnShutdown: false,
    });
    await invalidShapePlatform.ready;
    Object.assign(invalidShapePlatform as unknown as { name: unknown }, { name: 123 });
    expect(isMatterbridgePlatform(invalidShapePlatform)).toBe(false);

    expect(() => assertMatterbridgePlatform(guardPlatform)).not.toThrow();
    expect(() => assertMatterbridgePlatform(brandedWithoutInstance, 'guard test')).toThrow('Invalid MatterbridgePlatform received in guard test');

    await invalidShapePlatform.onShutdown();
    await guardPlatform.onShutdown();
  });

  test('onStart should throw an error if not overridden', async () => {
    try {
      await platform.onStart('test reason');
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe('Plugins must override onStart.');
    }
  });

  it('should validate version', () => {
    // @ts-expect-error access private property
    matterbridge.matterbridgeVersion = '1.5.4';
    expect(platform.verifyMatterbridgeVersion('1.5.3', false)).toBe(true);
    expect(platform.verifyMatterbridgeVersion('1.5.4', false)).toBe(true);
    expect(platform.verifyMatterbridgeVersion('2.0.0', false)).toBe(false);
    expect(platform.verifyMatterbridgeVersion('2.0.0-dev.1', false)).toBe(false);
  });

  it('should validate version with unused versions', () => {
    // @ts-expect-error access private property
    matterbridge.matterbridgeVersion = '1.5.4';
    expect(platform.verifyMatterbridgeVersion('1.5', false)).toBe(true);
    expect(platform.verifyMatterbridgeVersion('1.5.3.5', false)).toBe(true);
  });

  it('should validate version with unused versions bis', () => {
    // @ts-expect-error access private property
    matterbridge.matterbridgeVersion = '1.5';
    expect(platform.verifyMatterbridgeVersion('1', false)).toBe(true);
    expect(platform.verifyMatterbridgeVersion('2', false)).toBe(false);
    expect(platform.verifyMatterbridgeVersion('1.5.0', false)).toBe(true);
    expect(platform.verifyMatterbridgeVersion('1.5.3.5', false)).toBe(false);
  });

  it('should validate version beta', () => {
    // @ts-expect-error access private property
    matterbridge.matterbridgeVersion = '1.5.4-dev.1';
    expect(platform.verifyMatterbridgeVersion('1.5.3', false)).toBe(true);
    expect(platform.verifyMatterbridgeVersion('1.5.4', false)).toBe(true);
    expect(platform.verifyMatterbridgeVersion('2.0.0', false)).toBe(false);
  });

  it('should validate with white and black list', () => {
    platform.config.whiteList = ['white1', 'white2', 'white3'];
    platform.config.blackList = ['black1', 'black2', 'black3'];
    expect(platform.validateDevice('white1')).toBe(true);
    expect(platform.validateDevice('black2')).toBe(false);
    expect(platform.validateDevice(['white1', 'black2'])).toBe(false);
    expect(platform.validateDevice('xDevice')).toBe(false);
    expect(platform.validateDevice('')).toBe(false);
  });

  it('should validate with white list', () => {
    platform.config.whiteList = ['white1', 'white2', 'white3'];
    platform.config.blackList = [];
    expect(platform.validateDevice('white1')).toBe(true);
    expect(platform.validateDevice('black2')).toBe(false);
    expect(platform.validateDevice(['white1', 'black2'])).toBe(true);
    expect(platform.validateDevice('xDevice')).toBe(false);
    expect(platform.validateDevice('')).toBe(false);
  });

  it('should validate with black list', () => {
    platform.config.whiteList = [];
    platform.config.blackList = ['black1', 'black2', 'black3'];
    expect(platform.validateDevice('whiteDevice')).toBe(true);
    expect(platform.validateDevice('whiteDevice')).toBe(true);
    expect(platform.validateDevice('black1')).toBe(false);
    expect(platform.validateDevice('black2')).toBe(false);
    expect(platform.validateDevice('black3')).toBe(false);
    expect(platform.validateDevice(['x', 'y', 'z'])).toBe(true);
    expect(platform.validateDevice(['x', 'y', 'z', 'black3'])).toBe(false);
    expect(platform.validateDevice('xDevice')).toBe(true);
    expect(platform.validateDevice('')).toBe(true);
  });

  it('should validate with no white and black list', () => {
    platform.config.whiteList = [];
    platform.config.blackList = [];
    expect(platform.validateDevice('whiteDevice')).toBe(true);
    expect(platform.validateDevice(['whiteDevice', '123456'])).toBe(true);
    expect(platform.validateDevice('blackDevice')).toBe(true);
    expect(platform.validateDevice(['blackDevice', '123456'])).toBe(true);
    expect(platform.validateDevice('')).toBe(true);
  });

  it('should validate with undefined list', () => {
    platform.config.entityWhiteList = undefined;
    platform.config.entityBlackList = undefined;
    platform.config.deviceEntityBlackList = undefined;

    expect(platform.validateEntity('any', 'whiteEntity')).toBe(true);
    expect(platform.validateEntity('any', 'whiteEntity')).toBe(true);
    expect(platform.validateEntity('any', 'blackEntity')).toBe(true);
    expect(platform.validateEntity('any', '')).toBe(true);

    platform.config.entityWhiteList = [];
    platform.config.entityBlackList = [];
    platform.config.deviceEntityBlackList = {};
  });

  it('should validate with empty list', () => {
    platform.config.entityWhiteList = [];
    platform.config.entityBlackList = [];
    platform.config.deviceEntityBlackList = {};

    expect(platform.validateEntity('any', 'whiteEntity')).toBe(true);
    expect(platform.validateEntity('any', 'blackEntity')).toBe(true);
    expect(platform.validateEntity('any', '')).toBe(true);

    platform.config.entityWhiteList = [];
    platform.config.entityBlackList = [];
    platform.config.deviceEntityBlackList = {};
  });

  it('should validate with entity black list', () => {
    platform.config.entityWhiteList = [];
    platform.config.entityBlackList = ['blackEntity'];
    platform.config.deviceEntityBlackList = {};

    expect(platform.validateEntity('any', 'whiteEntity')).toBe(true);
    expect(platform.validateEntity('any', 'blackEntity')).toBe(false);
    expect(platform.validateEntity('any', '')).toBe(true);

    platform.config.entityWhiteList = [];
    platform.config.entityBlackList = [];
    platform.config.deviceEntityBlackList = {};
  });

  it('should validate with entity white list', () => {
    platform.config.entityWhiteList = ['whiteEntity'];
    platform.config.entityBlackList = [];
    platform.config.deviceEntityBlackList = {};

    expect(platform.validateEntity('any', 'whiteEntity')).toBe(true);
    expect(platform.validateEntity('any', 'blackEntity')).toBe(false);
    expect(platform.validateEntity('any', '')).toBe(false);

    platform.config.entityWhiteList = [];
    platform.config.entityBlackList = [];
    platform.config.deviceEntityBlackList = {};
  });

  it('should not validate with entity white list if in black list', () => {
    platform.config.entityWhiteList = ['whiteEntity'];
    platform.config.entityBlackList = ['whiteEntity'];
    platform.config.deviceEntityBlackList = {};

    expect(platform.validateEntity('any', 'whiteEntity')).toBe(false);
    expect(platform.validateEntity('any', 'blackEntity')).toBe(false);
    expect(platform.validateEntity('any', '')).toBe(false);

    platform.config.entityWhiteList = [];
    platform.config.entityBlackList = [];
    platform.config.deviceEntityBlackList = {};
  });

  it('should validate with device entity black list and entity black list', () => {
    platform.config.entityBlackList = ['blackEntity'];
    platform.config.deviceEntityBlackList = { device1: ['blackEntityDevice1'] };
    expect(platform.validateEntity('any', 'whiteEntity')).toBe(true);
    expect(platform.validateEntity('any', 'blackEntity')).toBe(false);
    expect(platform.validateEntity('any', 'blackEntityDevice1')).toBe(true);
    expect(platform.validateEntity('any', '')).toBe(true);

    expect(platform.validateEntity('device1', 'whiteEntity')).toBe(true);
    expect(platform.validateEntity('device1', 'blackEntity')).toBe(false);
    expect(platform.validateEntity('device1', 'blackEntityDevice1')).toBe(false);
    expect(platform.validateEntity('device1', '')).toBe(true);

    platform.config.entityBlackList = [];
    platform.config.deviceEntityBlackList = {};
  });

  it('should not create storage manager without a name', () => {
    expect(() => {
      // @ts-expect-error access private constructor
      new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Matterbridge platform' }), {
        name: undefined as any,
        type: 'type',
        version: '1.0.0',
        debug: false,
        unregisterOnShutdown: false,
      });
    }).toThrow();
  });

  it('should not create storage manager with name empty', () => {
    expect(() => {
      // @ts-expect-error access private constructor
      new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Matterbridge platform' }), {
        name: '',
        type: 'type',
        version: '1.0.0',
        debug: false,
        unregisterOnShutdown: false,
      });
    }).toThrow();
  });

  it('should save the select', async () => {
    // @ts-expect-error access private constructor
    let platform: MatterbridgePlatform = new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Matterbridge platform' }), {
      name: 'matterbridge-test',
      type: 'type',
      version: '1.0.0',
      debug: false,
      unregisterOnShutdown: false,
    });
    await platform.ready;
    expect(platform.context).toBeDefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `MatterbridgePlatform for plugin matterbridge-test is fully initialized`);
    await platform.clearSelect();
    for (let i = 1; i <= 100; i++) {
      platform.setSelectDevice('serial' + i, 'name' + i);
      platform.setSelectEntity('name' + i, 'description' + i);
    }
    expect(platform.getSelectDevices()).toHaveLength(100);
    expect(platform.getSelectDevice('serial1')).toEqual({ serial: 'serial1', name: 'name1' });
    expect(platform.getSelectDevice('serial100')).toEqual({ serial: 'serial100', name: 'name100' });
    expect(platform.getSelectEntities()).toHaveLength(100);
    expect(platform.getSelectEntity('name1')).toEqual({ name: 'name1', description: 'description1' });
    expect(platform.getSelectEntity('name100')).toEqual({ name: 'name100', description: 'description100' });
    await platform.onShutdown();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Saving 100 selectDevice...`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Saving 100 selectEntity...`);
    loggerLogSpy.mockClear();

    // @ts-expect-error access private constructor
    platform = new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Matterbridge platform' }), {
      name: 'matterbridge-test',
      type: 'type',
      version: '1.0.0',
      debug: false,
      unregisterOnShutdown: false,
    });
    await platform.ready;
    expect(platform.context).toBeDefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `MatterbridgePlatform for plugin matterbridge-test is fully initialized`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Loading selectDevice for plugin matterbridge-test`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Loading selectEntity for plugin matterbridge-test`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Loaded 100 selectDevice for plugin matterbridge-test`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Loaded 100 selectEntity for plugin matterbridge-test`);
    expect(platform.getSelectDevices()).toHaveLength(100);
    expect(platform.getSelectDevice('serial1')).toEqual({ serial: 'serial1', name: 'name1' });
    expect(platform.getSelectDevice('serial100')).toEqual({ serial: 'serial100', name: 'name100' });
    expect(platform.getSelectEntities()).toHaveLength(100);
    expect(platform.getSelectEntity('name1')).toEqual({ name: 'name1', description: 'description1' });
    expect(platform.getSelectEntity('name100')).toEqual({ name: 'name100', description: 'description100' });
    await platform.clearSelect();
    await platform.onShutdown();
    // Test edge cases
    expect(platform.verifyMatterbridgeVersion('1.5.3')).toBe(true);
    expect(platform.verifyMatterbridgeVersion('1.5.3', true)).toBe(true);
    expect(platform.verifyMatterbridgeVersion('15.0.0')).toBe(false);
    expect(platform.verifyMatterbridgeVersion('15.0.0', true)).toBe(false);
  });

  test('should clear the selects', async () => {
    // @ts-expect-error access private constructor
    const platform: MatterbridgePlatform = new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Matterbridge platform' }), {
      name: 'matterbridge-test',
      type: 'type',
      version: '1.0.0',
      debug: false,
      unregisterOnShutdown: false,
    });
    await platform.ready;
    expect(platform.context).toBeDefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `MatterbridgePlatform for plugin matterbridge-test is fully initialized`);
    platform.setSelectDevice('serial1', 'name1', 'url1', 'hub');
    platform.setSelectDevice('serial1', 'name1', 'url1', 'hub', [{ name: 'name1', description: 'description1', icon: 'icon1' }]);
    platform.setSelectDeviceEntity('serial1', 'name1', 'description1', 'icon1');
    platform.setSelectEntity('name1', 'description1', 'hub');
    const selectDevices = platform.getSelectDevices();
    const selectEntities = platform.getSelectEntities();
    expect(selectDevices).toEqual([
      {
        plugin: platform.name,
        serialNumber: 'serial1',
        deviceName: 'name1',
        configUrl: 'url1',
        icon: 'hub',
        entities: [{ name: 'name1', description: 'description1', icon: 'icon1' }],
      },
    ]);
    expect(selectEntities).toEqual([{ plugin: platform.name, name: 'name1', description: 'description1', icon: 'hub' }]);
    // A second device and entity that sort first, so the response comparators run and reorder the lists.
    platform.setSelectDevice('serial0', 'name0', 'url0', 'hub');
    platform.setSelectEntity('name0', 'description0', 'hub');
    const selectDevicesSorted = platform.getSelectDevices().toReversed();
    const selectEntitiesSorted = platform.getSelectEntities().toReversed();
    expect(selectDevicesSorted.map((device) => device.deviceName)).toEqual(['name0', 'name1']);
    expect(selectEntitiesSorted.map((entity) => entity.name)).toEqual(['name0', 'name1']);
    const responseSpy = vi.fn();
    matterbridgeServer.on('broadcast_message', responseSpy);
    try {
      const [devices, entities] = await Promise.all([
        matterbridgeServer.fetch({ type: 'platform_get_apiselectdevices', src: 'matterbridge', dst: 'platform', params: { pluginName: platform.name } }),
        matterbridgeServer.fetch({ type: 'platform_get_apiselectentities', src: 'matterbridge', dst: 'platform', params: { pluginName: platform.name } }),
      ]);
      expect(devices.result.devices).toEqual(selectDevicesSorted);
      expect(entities.result.entities).toEqual(selectEntitiesSorted);
      expect(responseSpy).toHaveBeenCalledTimes(2);
    } finally {
      matterbridgeServer.off('broadcast_message', responseSpy);
    }
    await platform.clearSelect();
    await (platform as any).destroy();
  });

  for (const selectFrom of ['serial', 'name'] as const) {
    test(`should select and unselect devices by ${selectFrom} through broadcasts`, async () => {
      // @ts-expect-error access private constructor
      const selectionPlatform = new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Selection platform' }), {
        name: 'selection-test',
        type: 'type',
        version: '1.0.0',
        debug: false,
        unregisterOnShutdown: false,
        postfix: 'POST',
        whiteList: ['other'],
        blackList: [selectFrom === 'serial' ? 'serial1' : 'Device 1'],
      });
      await selectionPlatform.ready;
      const schemaSpy = vi.spyOn(selectionPlatform, 'getSchema').mockResolvedValue({ properties: { blackList: { selectFrom } } });
      const requestSpy = vi.spyOn(BroadcastServer.prototype, 'request');
      const params = { pluginName: selectionPlatform.name, serialNumber: 'serial1-POST', deviceName: 'Device 1' };
      const value = selectFrom === 'serial' ? 'serial1' : 'Device 1';
      try {
        for (let i = 0; i < 2; i++) {
          const response = await matterbridgeServer.fetch({ type: 'platform_select_device', src: 'matterbridge', dst: 'platform', params });
          expect(response.result.success).toBe(true);
          expect(selectionPlatform.config.whiteList).toEqual(['other', value]);
          expect(selectionPlatform.config.blackList).toEqual([]);
          expect(params.serialNumber).toBe('serial1-POST');
        }
        for (let i = 0; i < 2; i++) {
          const response = await matterbridgeServer.fetch({ type: 'platform_unselect_device', src: 'matterbridge', dst: 'platform', params });
          expect(response.result.success).toBe(true);
          expect(selectionPlatform.config.whiteList).toEqual(['other']);
          expect(selectionPlatform.config.blackList).toEqual([value]);
        }
        expect(requestSpy).toHaveBeenCalledWith(
          expect.objectContaining({ type: 'plugins_saveconfigfromjson', params: { name: selectionPlatform.name, config: selectionPlatform.config, restartRequired: true } }),
        );
        expect(requestSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'matterbridge_apisettings', params: { restartRequired: true } }));
        expect(requestSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'frontend_restartrequired', params: { snackbar: false, fixed: false } }));
        expect(requestSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'frontend_refreshrequired', params: { changed: 'plugins' } }));
        selectionPlatform.config.whiteList = [];
        await matterbridgeServer.fetch({ type: 'platform_select_device', src: 'matterbridge', dst: 'platform', params });
        expect(selectionPlatform.config.whiteList).toEqual([]);
        expect(selectionPlatform.config.blackList).toEqual([]);
      } finally {
        schemaSpy.mockRestore();
        requestSpy.mockRestore();
        // @ts-expect-error destroy is intentionally private
        await selectionPlatform.destroy();
      }
    });
  }

  test('should reject invalid selection broadcasts and ignore requests for another plugin', async () => {
    // @ts-expect-error access private constructor
    const selectionPlatform = new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Selection platform' }), {
      name: 'selection-test',
      type: 'type',
      version: '1.0.0',
      debug: false,
      unregisterOnShutdown: false,
      whiteList: ['other'],
      blackList: [],
    });
    await selectionPlatform.ready;
    const schemaSpy = vi.spyOn(selectionPlatform, 'getSchema').mockResolvedValue({});
    const params = { pluginName: selectionPlatform.name, serialNumber: 'serial1', deviceName: 'Device 1' };
    try {
      for (const type of ['platform_select_device', 'platform_unselect_device'] as const) {
        await expect(matterbridgeServer.fetch({ type, src: 'matterbridge', dst: 'platform', params })).rejects.toThrow('select undefined not supported');
        await expect(matterbridgeServer.fetch({ type, src: 'matterbridge', dst: 'platform', params: { ...params, serialNumber: '' } })).rejects.toThrow('Wrong parameters');
        await expect(matterbridgeServer.fetch({ type, src: 'matterbridge', dst: 'platform', params: { ...params, deviceName: '' } })).rejects.toThrow('Wrong parameters');
        schemaSpy.mockClear();
        matterbridgeServer.request({ type, src: 'matterbridge', dst: 'platform', params: { ...params, pluginName: 'another-plugin' } });
        await flushAsync();
        expect(schemaSpy).not.toHaveBeenCalled();
      }
      expect(selectionPlatform.config.whiteList).toEqual(['other']);
      expect(selectionPlatform.config.blackList).toEqual([]);
      schemaSpy.mockRejectedValue('Schema unavailable');
      await expect(matterbridgeServer.fetch({ type: 'platform_select_device', src: 'matterbridge', dst: 'platform', params })).rejects.toThrow('Schema unavailable');
      schemaSpy.mockResolvedValue({ properties: { blackList: { selectFrom: 'serial' } } });
      selectionPlatform.config.postfix = {};
      await expect(matterbridgeServer.fetch({ type: 'platform_select_device', src: 'matterbridge', dst: 'platform', params })).rejects.toThrow('postfix must be a string');
      selectionPlatform.config.postfix = undefined;
      const response = await matterbridgeServer.fetch({ type: 'platform_select_device', src: 'matterbridge', dst: 'platform', params });
      expect(response.result.success).toBe(true);
      expect(selectionPlatform.config.whiteList).toEqual(['other', 'serial1']);
    } finally {
      schemaSpy.mockRestore();
      // @ts-expect-error destroy is intentionally private
      await selectionPlatform.destroy();
    }
  });

  test('should clear the device selects', async () => {
    // @ts-expect-error access private constructor
    const platform: MatterbridgePlatform = new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Matterbridge platform' }), {
      name: 'matterbridge-test',
      type: 'type',
      version: '1.0.0',
      debug: false,
      unregisterOnShutdown: false,
    });
    await platform.ready;
    expect(platform.context).toBeDefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `MatterbridgePlatform for plugin matterbridge-test is fully initialized`);
    platform.setSelectDevice('serial1', 'name1', 'url1', 'hub');
    await platform.clearDeviceSelect('serial1');
    expect(platform.getSelectDevices()).toHaveLength(0);
    expect(platform.getSelectEntities()).toHaveLength(0);
    await (platform as any).destroy();
  });

  test('should clear the entity selects', async () => {
    // @ts-expect-error access private constructor
    const platform: MatterbridgePlatform = new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Matterbridge platform' }), {
      name: 'matterbridge-test',
      type: 'type',
      version: '1.0.0',
      debug: false,
      unregisterOnShutdown: false,
    });
    await platform.ready;
    expect(platform.context).toBeDefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `MatterbridgePlatform for plugin matterbridge-test is fully initialized`);
    platform.setSelectEntity('name1', 'description1', 'component');
    await platform.clearEntitySelect('name1');
    expect(platform.getSelectDevices()).toHaveLength(0);
    expect(platform.getSelectEntities()).toHaveLength(0);
    await (platform as any).destroy();
  });

  it('should update a not existing entity selects', async () => {
    // @ts-expect-error access private constructor
    const platform: MatterbridgePlatform = new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Matterbridge platform' }), {
      name: 'matterbridge-test',
      type: 'type',
      version: '1.0.0',
      debug: false,
      unregisterOnShutdown: false,
    });
    await platform.ready;
    expect(platform.context).toBeDefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `MatterbridgePlatform for plugin matterbridge-test is fully initialized`);
    await platform.clearSelect();
    expect(platform.getSelectDevices()).toHaveLength(0);
    expect(platform.getSelectEntities()).toHaveLength(0);

    platform.setSelectDevice('serial1', 'name1', 'url1', 'hub');
    expect(platform.getSelectDevices()).toHaveLength(1);
    expect(platform.getSelectEntities()).toHaveLength(0);
    expect(platform.getSelectDevice('serial1')?.entities).toEqual(undefined);

    platform.setSelectDeviceEntity('serial1', 'name2', 'description2', 'hub2');
    expect(platform.getSelectDevice('serial1')?.entities).toEqual([{ description: 'description2', icon: 'hub2', name: 'name2' }]);
    await (platform as any).destroy();
  });

  it('should update an existing entity selects', async () => {
    // @ts-expect-error access private constructor
    const platform: MatterbridgePlatform = new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Matterbridge platform' }), {
      name: 'matterbridge-test',
      type: 'type',
      version: '1.0.0',
      debug: false,
      unregisterOnShutdown: false,
    });
    await platform.ready;
    expect(platform.context).toBeDefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `MatterbridgePlatform for plugin matterbridge-test is fully initialized`);
    await platform.clearSelect();
    expect(platform.getSelectDevices()).toHaveLength(0);
    expect(platform.getSelectEntities()).toHaveLength(0);

    platform.setSelectDevice('serial1', 'name1', 'url1', 'hub', [{ name: 'name1', description: 'description1', icon: 'hub1' }]);
    expect(platform.getSelectDevices()).toHaveLength(1);
    expect(platform.getSelectEntities()).toHaveLength(0);
    expect(platform.getSelectDevice('serial1')?.entities).toEqual([{ description: 'description1', icon: 'hub1', name: 'name1' }]);

    platform.setSelectDeviceEntity('serial1', 'name2', 'description2', 'hub2');
    expect(platform.getSelectDevice('serial1')?.entities).toEqual([
      { description: 'description1', icon: 'hub1', name: 'name1' },
      { description: 'description2', icon: 'hub2', name: 'name2' },
    ]);
    await (platform as any).destroy();
  });

  test('should check checkNotLatinCharacters', async () => {
    const testDevice = new MatterbridgeEndpoint(contactSensor, { id: 'nonLatin' }, true);
    testDevice.createDefaultBasicInformationClusterServer('nonLatin조명', 'serial012345');
    testDevice.addRequiredClusterServers();
    await platform.registerDevice(testDevice);
    expect(platform.hasDeviceName('nonLatin조명')).toBeTruthy();
    expect(platform.hasDeviceName('none')).toBeFalsy();
    expect(platform.hasDeviceUniqueId(testDevice.uniqueId ?? 'none')).toBeTruthy();
  });

  test('checkEndpointNumbers should be empty', async () => {
    await (platform as any).clearEndpointNumbers();
    await platform.unregisterAllDevices();
    expect(await (platform as any).checkEndpointNumbers()).toBe(0);
    platform.log.logLevel = LogLevel.DEBUG;
  });

  test('checkEndpointNumbers should not validate without uniqueId', async () => {
    await (platform as any).clearEndpointNumbers();
    const testDevice = new MatterbridgeEndpoint(contactSensor, { id: 'test' }, true);
    testDevice.createDefaultBasicInformationClusterServer('test', 'serial01234');
    testDevice.addRequiredClusterServers();
    testDevice.uniqueId = 'test';
    await platform.registerDevice(testDevice);
    testDevice.uniqueId = undefined;
    expect(await (platform as any).checkEndpointNumbers()).toBe(0);
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`without uniqueId or maybeNumber`));
    testDevice.uniqueId = 'test';
    expect(await (platform as any).checkEndpointNumbers()).toBe(1);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Setting endpoint number for device ${CYAN}${testDevice.uniqueId}${db} to ${CYAN}${testDevice.maybeNumber}${db}`);
    await platform.unregisterDevice(testDevice);
  });

  test('checkEndpointNumbers should not be empty', async () => {
    const testDevice = new MatterbridgeEndpoint(contactSensor, { id: 'test', number: EndpointNumber(100) }, true);
    testDevice.createDefaultBasicInformationClusterServer('test', 'serial01234');
    testDevice.addRequiredClusterServers();
    await platform.registerDevice(testDevice);
    expect(platform.hasDeviceName('test')).toBeTruthy();
    expect(platform.hasDeviceName('none')).toBeFalsy();
    expect(platform.hasDeviceUniqueId(testDevice.uniqueId ?? 'none')).toBeTruthy();
    expect(platform.hasDeviceUniqueId('test')).toBeFalsy();

    // testDevice.number = 100;
    testDevice.uniqueId = 'test';
    expect(await (platform as any).checkEndpointNumbers()).toBe(1);
    expect(loggerWarnSpy).toHaveBeenCalled();
    await platform.unregisterDevice(testDevice);
  });

  test('checkEndpointNumbers should check the testDevice with child endpoints', async () => {
    await (platform as any).clearEndpointNumbers();
    await platform.unregisterAllDevices();
    const testDevice = new MatterbridgeEndpoint(contactSensor, { id: 'test', number: EndpointNumber(101) }, true);
    testDevice.createDefaultBasicInformationClusterServer('test', 'serial01234');
    testDevice.addRequiredClusterServers();
    const child1 = testDevice.addChildDeviceType('child1', temperatureSensor, undefined, true);
    child1.addRequiredClusterServers();
    child1.number = 201;
    const child2 = testDevice.addChildDeviceType('child2', humiditySensor, { tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 2, label: 'Humidity' }] }, true);
    child2.addRequiredClusterServers();
    child2.number = 202;
    const child3 = testDevice.addChildDeviceType('child3', humiditySensor, { tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 3, label: 'Humidity' }] }, true);
    child3.addRequiredClusterServers();
    await platform.registerDevice(testDevice);
    await testDevice.construction.ready;
    expect(testDevice.getChildEndpoints()).toHaveLength(3);
    vi.clearAllMocks();
    expect(await (platform as any).checkEndpointNumbers()).toBe(4);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Setting endpoint number for device ${CYAN}${testDevice.uniqueId}${db} to ${CYAN}${testDevice.maybeNumber}${db}`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Setting child endpoint number for device ${CYAN}${testDevice.uniqueId}${db}.${CYAN}child1${db} to ${CYAN}201${db}`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Setting child endpoint number for device ${CYAN}${testDevice.uniqueId}${db}.${CYAN}child2${db} to ${CYAN}202${db}`);
    await platform.unregisterDevice(testDevice);
  });

  test('checkEndpointNumbers should check the testDevice with child endpoints and log change', async () => {
    await platform.unregisterAllDevices();
    const testDevice = new MatterbridgeEndpoint(contactSensor, { id: 'test', number: EndpointNumber(101) }, true);
    testDevice.createDefaultBasicInformationClusterServer('test', 'serial01234');
    testDevice.addRequiredClusterServers();
    const child1 = testDevice.addChildDeviceType('child1', temperatureSensor, undefined, true);
    child1.addRequiredClusterServers();
    child1.number = 202;
    const child2 = testDevice.addChildDeviceType('child2', humiditySensor, { tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 2, label: 'Humidity' }] }, true);
    child2.addRequiredClusterServers();
    child2.number = 203;
    const child3 = testDevice.addChildDeviceType('child3', humiditySensor, { tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 3, label: 'Humidity' }] }, true);
    child3.addRequiredClusterServers();
    await platform.registerDevice(testDevice);
    await testDevice.construction.ready;
    expect(testDevice.getChildEndpoints()).toHaveLength(3);
    vi.clearAllMocks();
    expect(await (platform as any).checkEndpointNumbers()).toBe(4);
    expect(loggerWarnSpy).toHaveBeenCalled();
    expect(loggerDebugSpy).not.toHaveBeenCalledWith(`Setting child endpoint number for device ${CYAN}${testDevice.uniqueId}${db}.${CYAN}child1${db} to ${CYAN}202${db}`);
    expect(loggerDebugSpy).not.toHaveBeenCalledWith(`Setting child endpoint number for device ${CYAN}${testDevice.uniqueId}${db}.${CYAN}child2${db} to ${CYAN}203${db}`);
    await platform.unregisterDevice(testDevice);
    await platform.unregisterAllDevices();
  });

  test('saveConfig', async () => {
    const originalName = platform.name;
    platform.name = 'unknown';
    expect(platform.saveConfig(platform.config)).toBeUndefined();
    platform.name = originalName;
    expect(platform.saveConfig(platform.config)).toBeUndefined();
    await flushAsync(undefined, undefined, 10);
  });

  test('getSchema', async () => {
    expect(await platform.getSchema()).toEqual({});
  });

  test('setSchema', async () => {
    await setDebug(false);
    const originalName = platform.name;
    platform.name = 'unknown';
    expect(platform.setSchema({})).toBeUndefined();
    platform.name = originalName;
    expect(platform.setSchema({})).toBeUndefined();
    await flushAsync(undefined, undefined, 10);
  });

  test('wssSendRestartRequired', () => {
    expect(platform.wssSendRestartRequired()).toBeUndefined();
  });

  test('wssSendSnackbarMessage', () => {
    expect(platform.wssSendSnackbarMessage('Test message')).toBeUndefined();
  });

  test('onConfigure should log a message', async () => {
    await platform.onConfigure();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, 'Configuring platform test');
  });

  test('onAction should log a message', async () => {
    await platform.onAction('Test');
    await platform.onAction('Test', 'value', 'id', {} as any);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining(`doesn't override onAction.`), undefined);
  });

  test('onFetch should log a message and return undefined when not overridden', async () => {
    expect(await platform.onFetch('GET')).toBeUndefined();
    expect(await platform.onFetch('GET', 'myVar')).toBeUndefined();
    expect(await platform.onFetch('POST', 'myVar', { filter: 'a' })).toBeUndefined();
    expect(await platform.onFetch('PUT', 'myVar', { filter: 'a' }, { key: 'value' })).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining(`onFetch called:`));
  });

  test('onConfigChanged should log a message', async () => {
    await platform.onConfigChanged({} as any);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining(`doesn't override onConfigChanged`));
  });

  test('onChangeLoggerLevel should log a debug message if not overridden', async () => {
    await platform.onChangeLoggerLevel(LogLevel.DEBUG);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, "The plugin doesn't override onChangeLoggerLevel. Logger level set to: debug");
  });

  test('getDevice should return []', () => {
    expect(platform.getDevices()).toEqual([]);
  });

  test('setMatterNode should not set helpers', () => {
    // @ts-expect-error - setMatterNode is intentionally private and has already been called
    expect(platform.setMatterNode).toBeUndefined();
  });

  test('registerVirtualDevice', async () => {
    async function testCallback(): Promise<void> {}
    // @ts-expect-error access private property
    matterbridge.bridgeMode = 'bridge';
    expect(await platform.registerVirtualDevice('Virtual', 'switch', testCallback)).toBe(true);
  });

  test('registerDevice calls matterbridge.addBridgedEndpoint', async () => {
    await platform.unregisterAllDevices();
    const testDevice = new MatterbridgeEndpoint(powerSource);
    testDevice.createDefaultBasicInformationClusterServer('test', 'serial01234');
    testDevice.addRequiredClusterServers();
    await platform.registerDevice(testDevice);
    expect(platform.size()).toBe(1);
    expect(aggregator.parts.has(testDevice)).toBe(true);

    const savedMode = matterbridge.bridgeMode;
    const savedType = platform.type;
    // @ts-expect-error access private property
    matterbridge.bridgeMode = 'childbridge';
    platform.type = 'DynamicPlatform';
    const testDevice2 = new MatterbridgeEndpoint(powerSource);
    testDevice2.createDefaultBasicInformationClusterServer('test 2', 'serial0123445678');
    testDevice2.addRequiredClusterServers();
    await platform.registerDevice(testDevice2);
    expect(platform.size()).toBe(2);
    expect(aggregator.parts.has(testDevice2)).toBe(true);
    // @ts-expect-error access private property
    matterbridge.bridgeMode = savedMode;
    platform.type = savedType;
  });

  test('unregisterDevice calls matterbridge.removeBridgedEndpoint', async () => {
    await platform.unregisterAllDevices();
    expect(aggregator.parts.size).toBe(0);

    const testDevice = new MatterbridgeEndpoint(powerSource);
    testDevice.createDefaultBasicInformationClusterServer('test', 'serial01234');
    testDevice.addRequiredClusterServers();
    await platform.registerDevice(testDevice);
    await platform.unregisterDevice(testDevice);
    expect(platform.size()).toBe(0);
    expect(aggregator.parts.has(testDevice)).toBe(false);
  });

  test('registerDevice should log error if the device uniqueid is undefined', async () => {
    expect(platform.size()).toBe(0);

    const device = new MatterbridgeEndpoint(powerSource);
    await platform.registerDevice(device);
    expect(platform.size()).toBe(0);
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.ERROR,
      `Device with name ${CYAN}${device.deviceName}${er} has no uniqueId. Did you forget to call createDefaultBasicInformationClusterServer() or createDefaultBridgedDeviceBasicInformationClusterServer()? The device will not be added.`,
    );
  });

  test('registerDevice should log error if the device deviceName is undefined', async () => {
    await platform.unregisterAllDevices();
    expect(platform.size()).toBe(0);
    expect(aggregator.parts.size).toBe(0);

    const device = new MatterbridgeEndpoint(powerSource);
    expect(device).toBeDefined();
    expect(device.deviceName).toBeUndefined();
    device.createDefaultBasicInformationClusterServer('', 'serial01234');
    expect(device.deviceName).toBe('');
    expect(device.serialNumber).toBe('serial01234');
    await platform.registerDevice(device);
    expect(platform.size()).toBe(0);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Device with uniqueId ${CYAN}${device.uniqueId}${er} has no deviceName. The device will not be added.`);
  });

  test('registerDevice should log error if the device serialNumber is undefined', async () => {
    await platform.unregisterAllDevices();
    expect(platform.size()).toBe(0);
    expect(aggregator.parts.size).toBe(0);

    const device = new MatterbridgeEndpoint(powerSource);
    expect(device).toBeDefined();
    expect(device.serialNumber).toBeUndefined();
    device.createDefaultBasicInformationClusterServer('Device1234', '');
    expect(device.deviceName).toBe('Device1234');
    expect(device.serialNumber).toBe('');
    await platform.registerDevice(device);
    expect(platform.size()).toBe(0);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Device with uniqueId ${CYAN}${device.uniqueId}${er} has no serialNumber. The device will not be added.`);
  });

  test('registerDevice should add bridgeNode and BridgedDeviceBasicInformation if not present', async () => {
    await platform.unregisterAllDevices();
    expect(platform.size()).toBe(0);
    expect(aggregator.parts.size).toBe(0);

    const device = new MatterbridgeEndpoint(powerSource);
    expect(device).toBeDefined();
    expect(device.deviceTypes.has(bridgedNode.code)).toBeFalsy();
    device.createDefaultBasicInformationClusterServer('Device1234', '123456789');
    expect(device.deviceName).toBe('Device1234');
    expect(device.serialNumber).toBe('123456789');
    expect(device.uniqueId).toBeDefined();
    expect(device.hasClusterServer('BasicInformation')).toBeFalsy();
    expect(device.hasClusterServer('BridgedDeviceBasicInformation')).toBeFalsy();
    device.addRequiredClusterServers();
    await platform.registerDevice(device);
    expect(device.deviceTypes.has(bridgedNode.code)).toBeTruthy();
    expect(device.behaviors.supported).toHaveProperty('index');
    expect(getSnapshot(device.state.descriptor.deviceTypeList)).toEqual([
      { deviceType: powerSource.code, revision: powerSource.revision },
      { deviceType: bridgedNode.code, revision: bridgedNode.revision },
    ]);
    expect(device.hasClusterServer('BasicInformation')).toBeFalsy();
    expect(device.hasClusterServer('BridgedDeviceBasicInformation')).toBeTruthy();
    expect(platform.size()).toBe(1);

    await platform.unregisterAllDevices();
    expect(platform.size()).toBe(0);
    expect(aggregator.parts.size).toBe(0);
  });

  test('registerDevice should log error if the device name already exist', async () => {
    await platform.unregisterAllDevices();
    expect(platform.size()).toBe(0);
    expect(aggregator.parts.size).toBe(0);

    await registerDevice('test', 'serial01234', 'uniqueId0123', 'Test Id');
    expect(platform.size()).toBe(1);
    const device = new MatterbridgeEndpoint(powerSource, { id: 'Test Id' }, true);
    device.createDefaultBasicInformationClusterServer('test', 'serial01234');
    await platform.registerDevice(device);
    expect(platform.size()).toBe(1);
    expect(platform.getDevices()).toHaveLength(1);
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.ERROR,
      `Device with name ${CYAN}${device.deviceName}${er} is already registered. The device will not be added. Please change the device name.`,
    );
  });

  test('Device retrieval methods should return undefined for unregistered devices', async () => {
    await platform.unregisterAllDevices();
    expect(platform.size()).toBe(0);
    expect(aggregator.parts.size).toBe(0);

    const device = await registerDevice('test', 'serial01234', 'uniqueId0123', 'Test Id', 155);
    expect(platform.size()).toBe(1);
    expect(platform.getDevices()).toHaveLength(1);

    expect(platform.hasDeviceUniqueId('uniqueId0123')).toBeTruthy();
    expect(platform.hasDeviceUniqueId('unknown')).toBeFalsy();
    expect(platform.hasDeviceName('test')).toBeTruthy();
    expect(platform.hasDeviceName('unknown')).toBeFalsy();

    expect(platform.getDeviceByName('test')).toBeDefined();
    expect(platform.getDeviceByName('Test')).toBeUndefined();
    expect(platform.getDeviceByUniqueId(device.uniqueId || '')).toBeDefined();
    expect(platform.getDeviceByUniqueId('')).toBeUndefined();
    expect(platform.getDeviceBySerialNumber('serial01234')).toBeDefined();
    expect(platform.getDeviceBySerialNumber('')).toBeUndefined();
    expect(platform.getDeviceById('TestId')).toBeDefined();
    expect(platform.getDeviceById('Test Id')).toBeUndefined();
    expect(platform.getDeviceByOriginalId('Test Id')).toBeDefined();
    expect(platform.getDeviceByOriginalId('TestId')).toBeUndefined();
    expect(platform.getDeviceByNumber(EndpointNumber(155))).toBeDefined();
    expect(platform.getDeviceByNumber(EndpointNumber(10))).toBeUndefined();
    expect(platform.getDeviceByNumber(155)).toBeDefined();
    expect(platform.getDeviceByNumber(10)).toBeUndefined();

    expect(platform.getDevices()[0]).toBe(device);
    const apiDevices = platform
      .getDevices()
      .map((endpoint) => toApiDevice(endpoint))
      .filter((endpoint) => endpoint !== undefined);
    expect(apiDevices).toMatchObject([{ plugin: platform.name, id: device.id, number: 155, deviceName: 'test', serialNumber: 'serial01234', uniqueId: 'uniqueId0123' }]);
    const response = await matterbridgeServer.fetch({
      type: 'platform_get_apidevices',
      src: 'matterbridge',
      dst: 'platform',
      params: { pluginName: platform.name, extended: false },
    });
    expect(response.result.devices).toEqual(apiDevices);

    for (const extended of [false, true]) {
      const extendedResponse = await matterbridgeServer.fetch({
        type: 'platform_get_apidevices',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: platform.name, extended },
      });
      expect(extendedResponse.result.devices).toEqual([toApiDevice(device, extended)].filter((endpoint) => endpoint !== undefined));
    }

    const uniqueId = device.uniqueId;
    device.uniqueId = undefined;
    try {
      expect(platform.getDevices()).toHaveLength(1);
      const incomplete = await matterbridgeServer.fetch({
        type: 'platform_get_apidevices',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: platform.name, extended: false },
      });
      expect(incomplete.result.devices).toEqual([]);
    } finally {
      device.uniqueId = uniqueId;
    }
  });

  test('should return frontend API cluster attributes for a device and its child endpoint', async () => {
    const device = new MatterbridgeEndpoint(contactSensor, { id: 'Clusters', number: EndpointNumber(160) }, true);
    device.createDefaultBridgedDeviceBasicInformationClusterServer('Cluster device', 'CLUSTERS-001');
    device.addRequiredClusterServers();
    const child = device.addChildDeviceType('temperature', temperatureSensor, undefined, true);
    child.createDefaultTemperatureMeasurementClusterServer(2100);
    child.addRequiredClusterServers();
    child.number = 161;
    await platform.registerDevice(device);

    try {
      expect(() => structuredClone(toApiClusters(device, platform.log))).not.toThrow();
      const serialNumber = device.serialNumber;
      const uniqueId = device.uniqueId;
      if (!serialNumber || !uniqueId) throw new Error('Cluster test device identifiers not found');
      const response = await matterbridgeServer.fetch({
        type: 'platform_get_apiclusters',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: platform.name, number: device.number, serialNumber, uniqueId },
      });
      expect(toApiClusters(device, platform.log)).toEqual(response.result.clusters);
      expect(response.result.clusters).toMatchObject({
        plugin: platform.name,
        deviceName: 'Cluster device',
        serialNumber: 'CLUSTERS-001',
        uniqueId: device.uniqueId,
        number: 160,
        id: device.id,
        deviceTypes: [contactSensor.code, bridgedNode.code],
      });
      expect(response.result.clusters.clusters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            endpoint: '160',
            number: 160,
            id: 'main',
            deviceTypes: [contactSensor.code, bridgedNode.code],
            clusterName: 'BridgedDeviceBasicInformation',
            attributeName: 'serialNumber',
            attributeValue: 'CLUSTERS-001',
            attributeLocalValue: 'CLUSTERS-001',
          }),
          expect.objectContaining({
            endpoint: '161',
            number: 161,
            id: child.id,
            deviceTypes: [temperatureSensor.code],
            clusterName: 'TemperatureMeasurement',
            clusterId: '0x402',
            attributeName: 'measuredValue',
            attributeId: '0x00',
            attributeValue: '2100',
            attributeLocalValue: 2100,
          }),
          expect.objectContaining({
            id: 'main',
            clusterName: 'Descriptor',
            attributeName: 'deviceTypeList',
            attributeValue: expect.any(String),
            attributeLocalValue: getSnapshot(device.state.descriptor.deviceTypeList),
          }),
        ]),
      );

      for (const params of [
        { pluginName: platform.name, number: 9999, serialNumber, uniqueId },
        { pluginName: platform.name, number: device.number, serialNumber: 'missing-serial', uniqueId },
        { pluginName: platform.name, number: device.number, serialNumber, uniqueId: 'missing-unique-id' },
        { pluginName: platform.name, number: device.number, serialNumber: '', uniqueId },
        { pluginName: platform.name, number: device.number, serialNumber, uniqueId: '' },
      ]) {
        await expect(matterbridgeServer.fetch({ type: 'platform_get_apiclusters', src: 'matterbridge', dst: 'platform', params })).rejects.toThrow(
          'getApiCluster: no device found',
        );
      }

      device.uniqueId = undefined;
      try {
        expect(toApiClusters(device, platform.log)).toBeUndefined();
        await expect(
          matterbridgeServer.fetch({
            type: 'platform_get_apiclusters',
            src: 'matterbridge',
            dst: 'platform',
            params: { pluginName: platform.name, number: device.number, serialNumber, uniqueId },
          }),
        ).rejects.toThrow('getApiCluster: no device found');
        expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('getApiCluster: no device found'));
      } finally {
        device.uniqueId = uniqueId;
      }
    } finally {
      await platform.unregisterDevice(device);
    }
  });

  test('platform_unregister_device should acknowledge and unregister the device in the background', async () => {
    const snackbarSpy = vi.spyOn(platform, 'wssSendSnackbarMessage');
    const requestSpy = vi.spyOn(BroadcastServer.prototype, 'request');
    await platform.unregisterAllDevices();
    const device = await registerDevice('Unregister device', 'UNREGISTER-001', 'unregisterUniqueId', 'UnregisterDevice', 170);
    expect(platform.size()).toBe(1);

    const response = await matterbridgeServer.fetch({
      type: 'platform_unregister_device',
      src: 'matterbridge',
      dst: 'platform',
      params: { pluginName: platform.name, serialNumber: 'UNREGISTER-001', uniqueId: 'unregisterUniqueId' },
    });
    expect(response.result.success).toBe(true);
    await waitFor(() => platform.size() === 0);
    expect(removeBridgedEndpointMatterbridgeSpy).toHaveBeenCalledWith(platform.name, device);
    // Bun asymmetric matchers have no asymmetricMatch(): match the close snackbar request with a plain predicate
    const closeResetting = (message: any): boolean => message?.type === 'frontend_closesnackbarmessage' && message?.params?.message === 'Resetting the device...';
    await waitFor(() => requestSpy.mock.calls.some(([message]) => closeResetting(message)));
    expect(snackbarSpy).toHaveBeenCalledWith('Device Unregister device reset', 5, 'success');
    expect(requestSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'frontend_restartrequired', params: { snackbar: true, fixed: true } }));
    snackbarSpy.mockRestore();
    requestSpy.mockRestore();
  });

  test('platform_unregister_device should acknowledge and do nothing for an unknown device', async () => {
    await platform.unregisterAllDevices();
    const device = await registerDevice('Unregister device', 'UNREGISTER-002', 'unregisterUniqueId2', 'UnregisterDevice2', 171);
    const snackbarSpy = vi.spyOn(platform, 'wssSendSnackbarMessage');
    const requestSpy = vi.spyOn(BroadcastServer.prototype, 'request');

    try {
      const response = await matterbridgeServer.fetch({
        type: 'platform_unregister_device',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: platform.name, serialNumber: 'UNREGISTER-002', uniqueId: 'wrongUniqueId' },
      });
      expect(response.result.success).toBe(true);
      await flushAsync();
      expect(platform.size()).toBe(1);
      expect(removeBridgedEndpointMatterbridgeSpy).not.toHaveBeenCalled();
      expect(snackbarSpy).toHaveBeenCalledWith('Device UNREGISTER-002 not found', 5, 'warning');
      expect(requestSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'frontend_restartrequired' }));
      expect(requestSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'frontend_closesnackbarmessage', params: { message: 'Resetting the device...' } }));
      expect(loggerLogSpy).toHaveBeenCalledWith(
        LogLevel.WARN,
        `Unregister device: no device found with serialNumber ${CYAN}UNREGISTER-002${wr} and uniqueId ${CYAN}wrongUniqueId${wr}`,
      );
    } finally {
      snackbarSpy.mockRestore();
      requestSpy.mockRestore();
      await platform.unregisterDevice(device);
    }
  });

  test('platform_rename_device should acknowledge and persist the node label', async () => {
    const device = await registerDevice('Rename device', 'RENAME-001', 'renameUniqueId', 'RenameDevice', 172);
    const storageManager = new NodeStorageManager({ dir: path.join(matterbridge.matterbridgeDirectory, platform.name), logging: false });
    const storage = await storageManager.createStorage('nodeLabels');
    const snackbarSpy = vi.spyOn(platform, 'wssSendSnackbarMessage');
    const requestSpy = vi.spyOn(BroadcastServer.prototype, 'request');
    // Bun asymmetric matchers have no asymmetricMatch(): match the close snackbar request with a plain predicate
    const closeRenaming = (message: any): boolean => message?.type === 'frontend_closesnackbarmessage' && message?.params?.message === 'Renaming the device...';

    try {
      // Unknown devices and invalid names are acknowledged but not stored
      for (const params of [
        { pluginName: platform.name, serialNumber: 'RENAME-001', uniqueId: 'wrongUniqueId', label: 'Wrong device' },
        { pluginName: platform.name, serialNumber: 'RENAME-001', uniqueId: 'renameUniqueId', label: '' },
        { pluginName: platform.name, serialNumber: 'RENAME-001', uniqueId: 'renameUniqueId', label: 'x'.repeat(33) },
        { pluginName: platform.name, serialNumber: 'RENAME-001', uniqueId: 'renameUniqueId', label: '거실 화장실 온습도 센서' }, // 33 UTF-8 bytes
      ]) {
        const response = await matterbridgeServer.fetch({ type: 'platform_rename_device', src: 'matterbridge', dst: 'platform', params });
        expect(response.result.success).toBe(true);
      }
      await flushAsync();
      expect(await storage.get<unknown[]>('nodeLabels', [])).toEqual([]);
      expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.WARN, `Rename device: no device found with serialNumber ${CYAN}RENAME-001${wr} and uniqueId ${CYAN}wrongUniqueId${wr}`);
      const invalidNameWarning = `Rename device: the new name for device ${CYAN}Rename device${wr} must be 1 to 32 UTF-8 bytes long`;
      expect(loggerLogSpy.mock.calls.filter(([level, message]) => level === LogLevel.WARN && message === invalidNameWarning)).toHaveLength(3);
      expect(snackbarSpy).toHaveBeenCalledWith('Device RENAME-001 not found', 5, 'warning');
      expect(snackbarSpy).toHaveBeenCalledWith('The controller name must be 1 to 32 UTF-8 bytes long', 5, 'warning');
      expect(requestSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'frontend_restartrequired' }));
      expect(requestSpy.mock.calls.filter(([message]) => closeRenaming(message))).toHaveLength(4);
      requestSpy.mockClear();

      // A 32-byte name reaches Matter, but a failed write must not be saved or reported as successful
      const write = vi.spyOn(device, 'setAttribute').mockResolvedValueOnce(false);
      await matterbridgeServer.fetch({
        type: 'platform_rename_device',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: platform.name, serialNumber: 'RENAME-001', uniqueId: 'renameUniqueId', label: '😀'.repeat(8) },
      });
      await waitFor(() => requestSpy.mock.calls.some(([message]) => closeRenaming(message)));
      write.mockRestore();
      expect(snackbarSpy).toHaveBeenCalledWith('Failed to rename device Rename device', 5, 'error');
      expect(requestSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'frontend_restartrequired' }));
      expect(await storage.get<unknown[]>('nodeLabels', [])).toEqual([]);
      requestSpy.mockClear();

      const response = await matterbridgeServer.fetch({
        type: 'platform_rename_device',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: platform.name, serialNumber: 'RENAME-001', uniqueId: 'renameUniqueId', label: 'Renamed device' },
      });
      expect(response.result.success).toBe(true);
      await waitFor(() => requestSpy.mock.calls.some(([message]) => closeRenaming(message)));
      expect(await storage.get<unknown[]>('nodeLabels', [])).toEqual([{ uniqueId: 'renameUniqueId', label: 'Renamed device' }]);
      expect(device.getAttribute(BridgedDeviceBasicInformation, 'nodeLabel')).toBe('Renamed device');
      expect(snackbarSpy).toHaveBeenCalledWith('Device Rename device renamed to Renamed device', 5, 'success');
      expect(requestSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'frontend_restartrequired', params: { snackbar: true, fixed: true } }));

      // A device registered again with the same uniqueId gets the node label
      await platform.unregisterDevice(device);
      const renamed = await registerDevice('Rename device', 'RENAME-001', 'renameUniqueId', 'RenameDevice2', 173);
      expect(renamed.getAttribute(BridgedDeviceBasicInformation, 'nodeLabel')).toBe('Renamed device');
      await platform.unregisterDevice(renamed);

      // A failure setting the node label is logged and the device stays registered
      const setAttributeSpy = vi.spyOn(MatterbridgeEndpoint.prototype, 'setAttribute').mockRejectedValueOnce(new Error('Test nodeLabel error'));
      try {
        const failed = await registerDevice('Rename device', 'RENAME-001', 'renameUniqueId', 'RenameDevice3', 174);
        expect(platform.getDevices()).toContain(failed);
        expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Failed to set nodeLabel Renamed device for device Rename device: Test nodeLabel error'));
        await platform.unregisterDevice(failed);
      } finally {
        setAttributeSpy.mockRestore();
      }

      // Ignore oversized labels saved by earlier versions
      await storage.set('nodeLabels', [
        { uniqueId: 'renameUniqueId', label: 'Renamed device' },
        { uniqueId: 'legacy', label: '거실 화장실 온습도 센서' },
      ]);
      // @ts-expect-error access private constructor
      const reloaded: MatterbridgePlatform = new MatterbridgePlatform(matterbridge, new AnsiLogger({ logName: 'Matterbridge platform reloaded' }), {
        name: platform.name,
        type: 'type',
        version: '1.0.0',
        debug: false,
        unregisterOnShutdown: false,
      });
      await reloaded.ready;
      expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Loaded 1 nodeLabels for plugin ${platform.name}`);
      await (reloaded as any).destroy();

      // Renaming back to the device name removes the node label
      const restored = await registerDevice('Rename device', 'RENAME-001', 'renameUniqueId', 'RenameDevice4', 175);
      expect(restored.getAttribute(BridgedDeviceBasicInformation, 'nodeLabel')).toBe('Renamed device');
      requestSpy.mockClear();
      await matterbridgeServer.fetch({
        type: 'platform_rename_device',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: platform.name, serialNumber: 'RENAME-001', uniqueId: 'renameUniqueId', label: 'Rename device' },
      });
      await waitFor(() => requestSpy.mock.calls.some(([message]) => closeRenaming(message)));
      expect(await storage.get<unknown[]>('nodeLabels', [])).toEqual([]);
      expect(restored.getAttribute(BridgedDeviceBasicInformation, 'nodeLabel')).toBe('Rename device');

      // Renaming a device with a multibyte name over 32 UTF-8 bytes back to its truncated default removes the custom label
      const multibyte = await registerDevice('거실 화장실 온습도 센서', 'RENAME-UTF8-001', 'renameUtf8UniqueId', 'RenameDeviceUtf8', 178);
      requestSpy.mockClear();
      await matterbridgeServer.fetch({
        type: 'platform_rename_device',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: platform.name, serialNumber: 'RENAME-UTF8-001', uniqueId: 'renameUtf8UniqueId', label: '거실 센서' },
      });
      await waitFor(() => requestSpy.mock.calls.some(([message]) => closeRenaming(message)));
      expect(await storage.get<unknown[]>('nodeLabels', [])).toEqual([{ uniqueId: 'renameUtf8UniqueId', label: '거실 센서' }]);
      expect(multibyte.getAttribute(BridgedDeviceBasicInformation, 'nodeLabel')).toBe('거실 센서');

      requestSpy.mockClear();
      await matterbridgeServer.fetch({
        type: 'platform_rename_device',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: platform.name, serialNumber: 'RENAME-UTF8-001', uniqueId: 'renameUtf8UniqueId', label: '거실 화장실 온습도 센' },
      });
      await waitFor(() => requestSpy.mock.calls.some(([message]) => closeRenaming(message)));
      expect(await storage.get<unknown[]>('nodeLabels', [])).toEqual([]);
      expect(multibyte.getAttribute(BridgedDeviceBasicInformation, 'nodeLabel')).toBe('거실 화장실 온습도 센');
    } finally {
      snackbarSpy.mockRestore();
      requestSpy.mockRestore();
      await storage.set('nodeLabels', []);
      await storageManager.close();
      await platform.unregisterAllDevices();
    }
  });

  test('platform_rename_device should set the node label on the BasicInformation cluster', async () => {
    const device = await registerDevice('Rename basic device', 'RENAME-BASIC-001', 'renameBasicUniqueId', 'RenameBasicDevice', 176);
    // A device with BasicInformation instead of BridgedDeviceBasicInformation (a server mode device): it needs its own server node, so stub the cluster checks
    const hasClusterServerSpy = vi.spyOn(device, 'hasClusterServer').mockImplementation((cluster) => cluster === BasicInformation);
    const setAttributeSpy = vi.spyOn(device, 'setAttribute').mockResolvedValue(true);
    const storageManager = new NodeStorageManager({ dir: path.join(matterbridge.matterbridgeDirectory, platform.name), logging: false });
    const storage = await storageManager.createStorage('nodeLabels');
    const requestSpy = vi.spyOn(BroadcastServer.prototype, 'request');
    const closeRenaming = (message: any): boolean => message?.type === 'frontend_closesnackbarmessage' && message?.params?.message === 'Renaming the device...';

    try {
      const response = await matterbridgeServer.fetch({
        type: 'platform_rename_device',
        src: 'matterbridge',
        dst: 'platform',
        params: { pluginName: platform.name, serialNumber: 'RENAME-BASIC-001', uniqueId: 'renameBasicUniqueId', label: 'Renamed basic' },
      });
      expect(response.result.success).toBe(true);
      await waitFor(() => requestSpy.mock.calls.some(([message]) => closeRenaming(message)));
      expect(setAttributeSpy).toHaveBeenCalledWith(BasicInformation, 'nodeLabel', 'Renamed basic', expect.anything());
    } finally {
      hasClusterServerSpy.mockRestore();
      setAttributeSpy.mockRestore();
      requestSpy.mockRestore();
      await storage.set('nodeLabels', []);
      await storageManager.close();
      await platform.unregisterAllDevices();
    }
  });

  test('onShutdown should log a message', async () => {
    await platform.onShutdown('test reason');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, 'Shutting down platform test', 'test reason');
  });
});
