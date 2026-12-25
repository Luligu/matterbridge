/**
 * @file packages/core/buntest/behaviors/onOffServer.test.ts
 * @description This file contains the bun tests for onOffServer.
 * @author Luca Liguori
 */

const NAME = 'OnOffServer';
const MATTER_PORT = 13000;

import { describe, expect, spyOn, test } from 'bun:test';

import { CommonNumberTag } from '@matter/node';
import { OnOffBaseServer } from '@matter/node/behaviors/on-off';
import { OnOff } from '@matter/types/clusters/on-off';
import { addBridgedDevice, addDevice, aggregator, server } from '@matterbridge/test-utils/buntest/matter';
import { setupTest } from '@matterbridge/test-utils/buntest/setup';
import { getOffWithEffectRequest, getOnWithTimedOffRequest } from '@matterbridge/test-utils/matter';

import { MatterbridgeOnOffServer } from '../../src/behaviors/onOffServer.js';
import { bridge, bridgedNode, extendedColorLight, lightSensor, occupancySensor, onOffLight, powerSource } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';
import { getSemtag } from '../../src/matterbridgeEndpointHelpers.js';
import { expectCommand, recordCommand, useServerNode } from '../bunUtils.js';

await setupTest(NAME, false);

describe('MatterbridgeOnOffServer', () => {
  useServerNode(MATTER_PORT);

  test('every command reaches the plugin with the pre-command state, then the base server applies it', async () => {
    const light = new MatterbridgeEndpoint([extendedColorLight, bridge, powerSource], { id: 'extendedColorLight' });
    light.createDefaultBridgedDeviceBasicInformationClusterServer('Extended Color Light', 'SN12345678');
    light.createDefaultPowerSourceWiredClusterServer();
    light.addRequiredClusterServers();
    light.addChildDeviceType('illuminance', lightSensor).addRequiredClusterServers();
    light.addChildDeviceType('motion', occupancySensor).addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, light, 0, 0, 0, 0)).toBeTruthy();
    expect(light.getAttribute(OnOff, 'onOff')).toBe(false);

    /**
     * Invokes a command and checks the state the plugin saw before it and the OnOff value the server applied after it.
     *
     * @param {Parameters<typeof expectCommand>[2]} command - The command name.
     * @param {object | undefined} request - The command request.
     * @param {boolean} before - The OnOff value the plugin handler must see.
     * @param {boolean} after - The OnOff value once the command completed.
     * @returns {Promise<void>} Resolves once the command completed and was checked.
     */
    const step = async (command: Parameters<typeof expectCommand>[2], request: object | undefined, before: boolean, after: boolean): Promise<void> => {
      await expectCommand(light, OnOff, command, request, (data) => {
        expect(data.cluster).toBe('onOff');
        expect(data.attributes.onOff).toBe(before);
      });
      expect(light.getAttribute(OnOff, 'onOff')).toBe(after);
    };
    await step('on', undefined, false, true);
    await step('off', undefined, true, false);
    await step('toggle', undefined, false, true);
    // GlobalSceneControl false: offWithEffect does not store the global scene.
    await light.setStateOf(OnOffBaseServer, { globalSceneControl: false });
    await step('OnOff.offWithEffect', getOffWithEffectRequest(OnOff.EffectIdentifier.DelayedAllOff, 0), true, false);
    // GlobalSceneControl true: onWithRecallGlobalScene returns early and leaves OnOff off.
    await light.setStateOf(OnOffBaseServer, { globalSceneControl: true });
    await step('OnOff.onWithRecallGlobalScene', undefined, false, false);
    await step('OnOff.onWithTimedOff', getOnWithTimedOffRequest(false, 0, 0), false, true);
  });

  test('should read pending onOff as true through the command context when On turns the light on', async () => {
    const device = new MatterbridgeEndpoint([extendedColorLight, bridge], { id: 'pendingOnOff' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('pendingOnOff', 'SN-pendingOnOff');
    device.createDefaultOnOffClusterServer(false);
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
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
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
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
    const recall = spyOn(base, 'onWithRecallGlobalScene').mockImplementation(async () => Promise.resolve());
    try {
      expect(await invoke('onWithRecallGlobalScene')).toEqual(['onWithRecallGlobalScene']);
      expect(recall).toHaveBeenCalledTimes(1);
    } finally {
      recall.mockRestore();
    }
  });

  test.each([
    ['On', false, OnOff.StartUpOnOff.On, true],
    ['Off', true, OnOff.StartUpOnOff.Off, false],
    ['Toggle', false, OnOff.StartUpOnOff.Toggle, true],
    ['null (previous value)', true, null, true],
    ['On when already on', true, OnOff.StartUpOnOff.On, true],
  ] as const)('StartUpOnOff %s', async (label, onOff, startUpOnOff, expected) => {
    const id = `suOnOff${label.replace(/\W/g, '')}`;
    const device = new MatterbridgeEndpoint([extendedColorLight, bridge], { id });
    device.createDefaultBridgedDeviceBasicInformationClusterServer(id, `SN-${id}`);
    device.createDefaultOnOffClusterServer(onOff, false, 0, 0, startUpOnOff);
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    expect(device.getAttribute(OnOff, 'onOff')).toBe(expected);
  });

  test('should apply every command in the base server without the plugin handler when MATTERBRIDGE_CHIP_TEST is set', async () => {
    const device = new MatterbridgeEndpoint([extendedColorLight, bridge], { id: 'chipTestOnOff' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('chipTestOnOff', 'SN-chipTestOnOff');
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    const calls = (['on', 'off', 'toggle', 'OnOff.offWithEffect', 'OnOff.onWithRecallGlobalScene', 'OnOff.onWithTimedOff'] as const).map((command) =>
      recordCommand(device, command),
    );
    // The scene commands need a fabric session in the base server: stub them and check only the forwarding.
    const base = Object.getPrototypeOf(MatterbridgeOnOffServer.prototype) as Record<'offWithEffect' | 'onWithRecallGlobalScene', () => Promise<void>>;
    const offWithEffect = spyOn(base, 'offWithEffect').mockImplementation(async () => Promise.resolve());
    const onWithRecallGlobalScene = spyOn(base, 'onWithRecallGlobalScene').mockImplementation(async () => Promise.resolve());
    process.env.MATTERBRIDGE_CHIP_TEST = 'true';
    try {
      await device.invokeBehaviorCommand(OnOff, 'on');
      expect(device.getAttribute(OnOff, 'onOff')).toBe(true);
      await device.invokeBehaviorCommand(OnOff, 'off');
      expect(device.getAttribute(OnOff, 'onOff')).toBe(false);
      await device.invokeBehaviorCommand(OnOff, 'toggle');
      expect(device.getAttribute(OnOff, 'onOff')).toBe(true);
      await device.invokeBehaviorCommand(OnOff, 'offWithEffect', getOffWithEffectRequest(OnOff.EffectIdentifier.DelayedAllOff, 0));
      expect(offWithEffect).toHaveBeenCalledTimes(1);
      await device.invokeBehaviorCommand(OnOff, 'onWithRecallGlobalScene');
      expect(onWithRecallGlobalScene).toHaveBeenCalledTimes(1);
      await device.invokeBehaviorCommand(OnOff, 'off');
      await device.invokeBehaviorCommand(OnOff, 'onWithTimedOff', getOnWithTimedOffRequest(false, 0, 0));
      expect(device.getAttribute(OnOff, 'onOff')).toBe(true);
    } finally {
      delete process.env.MATTERBRIDGE_CHIP_TEST;
      offWithEffect.mockRestore();
      onWithRecallGlobalScene.mockRestore();
    }
    for (const recorded of calls) expect(recorded).toHaveLength(0);
  });

  // Matter 1.6.1 Application Cluster § 1.5.6.6: Toggle must invert the previous state exactly once, including outside an aggregator.
  test.each([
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

  test('StartUpOnOff does not apply without the Lighting feature', async () => {
    const device = new MatterbridgeEndpoint([bridgedNode, bridge], { id: 'suOnOffNoLighting' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('suOnOffNoLighting', 'SN-suOnOffNoLighting');
    device.createOnOffClusterServer(false);
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    expect(device.getAttribute(OnOff, 'onOff')).toBe(false);
  });
});
