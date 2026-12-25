/**
 * @file packages/core/vitest/behaviors/onOffServer.test.ts
 * @description This file contains the tests for onOffServer.
 * @author Luca Liguori
 */

const NAME = 'OnOffServer';
const MATTER_PORT = 13000;
const MATTER_CREATE_ONLY = true;

import { CommonNumberTag } from '@matter/node';
import { OnOffBaseServer } from '@matter/node/behaviors/on-off';
import { OnOff } from '@matter/types/clusters/on-off';
import { getOffWithEffectRequest, getOnWithTimedOffRequest } from '@matterbridge/test-utils/matter';
import {
  addBridgedDevice,
  addDevice,
  aggregator,
  createServerNode,
  createTestEnvironment,
  destroyTestEnvironment,
  flushServerNode,
  server,
  startServerNode,
  stopServerNode,
} from '@matterbridge/test-utils/vitest/matter';
import { setupTest } from '@matterbridge/test-utils/vitest/setup';

import { MatterbridgeOnOffServer } from '../../src/behaviors/onOffServer.js';
import { bridge, bridgedNode, extendedColorLight, lightSensor, occupancySensor, onOffLight, onOffPlugInUnit, powerSource } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';
import { getSemtag } from '../../src/matterbridgeEndpointHelpers.js';
import { expectCommand } from '../vitestUtils.js';

// Setup the test environment
await setupTest(NAME, false);

describe('MatterbridgeOnOffServer', () => {
  let light: MatterbridgeEndpoint;

  beforeAll(async () => {
    // Setup the Matter test environment
    await createTestEnvironment();

    // Create the server node and aggregator
    await createServerNode(MATTER_PORT);

    // Start the server node if not in create-only mode
    if (!MATTER_CREATE_ONLY) await startServerNode();
  });

  beforeEach(() => {
    // Clear all mocks
    vi.clearAllMocks();
  });

  afterAll(async () => {
    // Stop or flush the server node depending on the create-only mode
    if (MATTER_CREATE_ONLY) await flushServerNode();
    else await stopServerNode();

    // Destroy the Matter test environment
    await destroyTestEnvironment();

    // Restore all mocks
    vi.restoreAllMocks();
  });

  test('Device type: extendedLight', async () => {
    light = new MatterbridgeEndpoint([extendedColorLight, bridge, powerSource], { id: 'extendedColorLight' });
    light.createDefaultBridgedDeviceBasicInformationClusterServer('Extended Color Light', 'SN12345678');
    light.createDefaultPowerSourceWiredClusterServer();
    light.addRequiredClusterServers();
    expect(light).toBeDefined();

    light.addChildDeviceType('illuminance', lightSensor).addRequiredClusterServers();
    light.addChildDeviceType('motion', occupancySensor).addRequiredClusterServers();

    expect(await addBridgedDevice(aggregator, light)).toBeTruthy();
  });

  test('OnOff server', async () => {
    // `data.attributes` is the pre-command snapshot: the Matterbridge server forwards to the plugin handler before
    // calling super, so what the handler sees is the state the command is about to change. The assertion after
    // each expectCommand() is therefore the one that proves super ran and applied the change.
    const expectOnOff = (onOff: boolean): void => {
      expect(light.getAttribute(OnOff, 'onOff')).toBe(onOff);
    };

    expectOnOff(false);

    await expectCommand(light, OnOff, 'on', undefined, (data) => {
      expect(data.cluster).toBe('onOff');
      expect(data.attributes.onOff).toBe(false);
    });
    expectOnOff(true);

    await expectCommand(light, OnOff, 'off', undefined, (data) => {
      expect(data.cluster).toBe('onOff');
      expect(data.attributes.onOff).toBe(true);
    });
    expectOnOff(false);

    await expectCommand(light, OnOff, 'toggle', undefined, (data) => {
      expect(data.cluster).toBe('onOff');
      expect(data.attributes.onOff).toBe(false);
    });
    expectOnOff(true);

    // GlobalSceneControl defaults to true; reset it so offWithEffect() doesn't try to store the global scene.
    await light.setStateOf(OnOffBaseServer, { globalSceneControl: false });

    const offWithEffectRequest = getOffWithEffectRequest(OnOff.EffectIdentifier.DelayedAllOff, 0);
    await expectCommand(light, OnOff, 'OnOff.offWithEffect', offWithEffectRequest, (data) => {
      expect(data.cluster).toBe('onOff');
      expect(data.attributes.onOff).toBe(true);
    });
    expectOnOff(false);

    // GlobalSceneControl set to true makes onWithRecallGlobalScene() return early without touching the fabric-scoped scene APIs.
    await light.setStateOf(OnOffBaseServer, { globalSceneControl: true });

    await expectCommand(light, OnOff, 'OnOff.onWithRecallGlobalScene', undefined, (data) => {
      expect(data.cluster).toBe('onOff');
      expect(data.attributes.onOff).toBe(false);
    });
    expectOnOff(false);

    const onWithTimedOffRequest = getOnWithTimedOffRequest(false, 0, 0);
    await expectCommand(light, OnOff, 'OnOff.onWithTimedOff', onWithTimedOffRequest, (data) => {
      expect(data.cluster).toBe('onOff');
      expect(data.attributes.onOff).toBe(false);
    });
    expectOnOff(true);
  });

  test('should read pending onOff as true through the command context when On turns the light on', async () => {
    const device = new MatterbridgeEndpoint([extendedColorLight, bridge], { id: 'pendingOnOff' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('pendingOnOff', 'SN-pendingOnOff');
    device.createDefaultOnOffClusterServer(false);
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
    expect(device.getAttribute(OnOff, 'onOff')).toBe(false);

    let listenerCalls = 0;
    device.subscribeCommand(OnOff, 'on', ({ attributes, endpoint, context }) => {
      expect(attributes.onOff).toBe(true);
      expect(endpoint.agentFor(context).get(MatterbridgeOnOffServer).state.onOff).toBe(true);
      expect(endpoint.getAttribute(OnOff, 'onOff')).toBe(false);
      listenerCalls += 1;
    });

    await device.invokeBehaviorCommand(OnOff, 'on');

    expect(listenerCalls).toBe(1);
    expect(device.getAttribute(OnOff, 'onOff')).toBe(true);
  });

  test('should emit the command observables only when matter.js executes OnWithTimedOff and OnWithRecallGlobalScene', async () => {
    const device = new MatterbridgeEndpoint([extendedColorLight, bridge], { id: 'executeOnOff' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('executeOnOff', 'SN-executeOnOff');
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
    expect(device.getAttribute(OnOff, 'onOff')).toBe(false);

    const emitted: string[] = [];
    for (const command of ['on', 'onWithTimedOff', 'onWithRecallGlobalScene']) {
      device.subscribeCommand('OnOff', command, () => {
        emitted.push(command);
      });
    }
    const invoke = async (command: 'onWithTimedOff' | 'onWithRecallGlobalScene', request?: object): Promise<string[]> => {
      emitted.length = 0;
      await device.invokeBehaviorCommand(OnOff, command, request as never);
      return [...emitted];
    };

    // OnWithRecallGlobalScene with GlobalSceneControl TRUE: discarded, nothing is emitted.
    await device.setStateOf(OnOffBaseServer, { globalSceneControl: true });
    expect(await invoke('onWithRecallGlobalScene')).toEqual([]);
    expect(device.getAttribute(OnOff, 'onOff')).toBe(false);

    // OnWithTimedOff with AcceptOnlyWhenOn while off: discarded, nothing is emitted.
    expect(await invoke('onWithTimedOff', getOnWithTimedOffRequest(true, 10, 10))).toEqual([]);
    expect(device.getAttribute(OnOff, 'onOff')).toBe(false);

    // OnWithTimedOff in the delayed-off state (OffWaitTime > 0 while off): only OffWaitTime is lowered, nothing is emitted.
    await device.setAttribute(OnOff, 'offWaitTime', 50);
    expect(await invoke('onWithTimedOff', getOnWithTimedOffRequest(false, 10, 20))).toEqual([]);
    expect(device.getAttribute(OnOff, 'onOff')).toBe(false);
    // The delayed-off timer is already counting down from 20, one step every 100 ms, so a slow host may read a lower value.
    const offWaitTime = device.getAttribute(OnOff, 'offWaitTime');
    expect(offWaitTime).toBeLessThanOrEqual(20);
    expect(offWaitTime).toBeGreaterThan(0);
    // Parking OffWaitTime at 0 stops the delayed-off timer matter.js started.
    await device.setAttribute(OnOff, 'offWaitTime', 0);

    // OnWithTimedOff executed: the device turns on through on().
    expect(await invoke('onWithTimedOff', getOnWithTimedOffRequest(false, 0, 0))).toEqual(['on', 'onWithTimedOff']);
    expect(device.getAttribute(OnOff, 'onOff')).toBe(true);

    // OnWithTimedOff while already on: neither AcceptOnlyWhenOn nor OffWaitTime > 0 blocks execution.
    expect(await invoke('onWithTimedOff', getOnWithTimedOffRequest(true, 0, 0))).toEqual(['on', 'onWithTimedOff']);
    await device.setAttribute(OnOff, 'offWaitTime', 50);
    expect(await invoke('onWithTimedOff', getOnWithTimedOffRequest(false, 0, 20))).toEqual(['on', 'onWithTimedOff']);
    expect(device.getAttribute(OnOff, 'onOff')).toBe(true);
    expect(device.getAttribute(OnOff, 'offWaitTime')).toBe(0);

    // OnWithRecallGlobalScene with GlobalSceneControl FALSE: executed and emitted. The base server recall needs a fabric session,
    // so it is stubbed here: the stub does not call on(), hence only 'onWithRecallGlobalScene' is emitted.
    await device.setStateOf(OnOffBaseServer, { globalSceneControl: false });
    const base = Object.getPrototypeOf(MatterbridgeOnOffServer.prototype) as Record<'onWithRecallGlobalScene', () => Promise<void>>;
    const recall = vi.spyOn(base, 'onWithRecallGlobalScene').mockImplementation(async () => Promise.resolve());
    try {
      expect(await invoke('onWithRecallGlobalScene')).toEqual(['onWithRecallGlobalScene']);
      expect(recall).toHaveBeenCalledTimes(1);
    } finally {
      recall.mockRestore();
    }
  });

  describe('StartUpOnOff', () => {
    /**
     * Adds an OnOff light with the given initial OnOff state and StartUpOnOff value, then returns the OnOff
     * attribute as it stands once the behavior has initialized.
     *
     * @param {string} id - Unique endpoint id.
     * @param {boolean} onOff - The persisted OnOff value the endpoint starts from.
     * @param {OnOff.StartUpOnOff | null} startUpOnOff - The StartUpOnOff value to apply on startup.
     *
     * @returns {Promise<unknown>} The OnOff attribute after initialization.
     */
    const addLight = async (id: string, onOff: boolean, startUpOnOff: OnOff.StartUpOnOff | null): Promise<unknown> => {
      const device = new MatterbridgeEndpoint([extendedColorLight, bridge], { id });
      device.createDefaultBridgedDeviceBasicInformationClusterServer(id, `SN-${id}`);
      device.createDefaultOnOffClusterServer(onOff, false, 0, 0, startUpOnOff);
      device.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
      return device.getAttribute(OnOff, 'onOff');
    };

    it('applies On', async () => {
      expect(await addLight('suOnOffOn', false, OnOff.StartUpOnOff.On)).toBe(true);
    });

    it('applies Off', async () => {
      expect(await addLight('suOnOffOff', true, OnOff.StartUpOnOff.Off)).toBe(false);
    });

    it('applies Toggle', async () => {
      expect(await addLight('suOnOffToggle', false, OnOff.StartUpOnOff.Toggle)).toBe(true);
    });

    // Matter 1.6.1 Application Cluster § 1.5.6.6: Toggle must invert the previous state exactly once, including outside an aggregator.
    it.each([
      ['off', false],
      ['on', true],
    ] as const)('applies StartUpOnOff Toggle once on a direct ServerNode endpoint starting %s', async (label, initial) => {
      const tagList = [getSemtag(initial ? CommonNumberTag.Two : CommonNumberTag.One)];
      const device = new MatterbridgeEndpoint([onOffLight], { id: `suDirectToggle${label}`, mode: 'matter', tagList });
      device.createDefaultOnOffClusterServer(initial, false, 0, 0, OnOff.StartUpOnOff.Toggle);
      device.addRequiredClusterServers();
      expect(await addDevice(server, device)).toBeTruthy();
      expect(device.getAttribute(OnOff, 'onOff')).toBe(!initial);
    });

    it('keeps the previous value when null', async () => {
      expect(await addLight('suOnOffNull', true, null)).toBe(true);
    });

    it('leaves OnOff untouched when the startup value already matches', async () => {
      expect(await addLight('suOnOffSame', true, OnOff.StartUpOnOff.On)).toBe(true);
    });

    it('does not apply without the Lighting feature', async () => {
      const device = new MatterbridgeEndpoint([bridgedNode, bridge], { id: 'suOnOffNoLighting' });
      device.createDefaultBridgedDeviceBasicInformationClusterServer('suOnOffNoLighting', 'SN-suOnOffNoLighting');
      device.createOnOffClusterServer(false);
      device.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
      expect(device.getAttribute(OnOff, 'onOff')).toBe(false);
    });
  });
});
