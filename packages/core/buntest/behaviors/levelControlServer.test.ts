/**
 * @file packages/core/buntest/behaviors/levelControlServer.test.ts
 * @description This file contains the bun tests for levelControlServer.
 * @author Luca Liguori
 */

const NAME = 'LevelControlServer';
const MATTER_PORT = 13100;

import { describe, expect, test } from 'bun:test';

import { LevelControlServer } from '@matter/node/behaviors/level-control';
import { LevelControl } from '@matter/types/clusters/level-control';
import { OnOff } from '@matter/types/clusters/on-off';
import { addBridgedDevice, aggregator } from '@matterbridge/test-utils/buntest/matter';
import { setupTest } from '@matterbridge/test-utils/buntest/setup';
import { getMoveRequest, getMoveToLevelRequest, getStepRequest, getStopRequest } from '@matterbridge/test-utils/matter';

import { bridge, bridgedNode, extendedColorLight, lightSensor, occupancySensor, powerSource } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';
import type { CommandHandlerPayload } from '../../src/matterbridgeEndpointCommandHandler.js';
import { expectCommand, recordCommand, useServerNode } from '../bunUtils.js';

await setupTest(NAME, false);

describe('MatterbridgeLevelControlServer', () => {
  useServerNode(MATTER_PORT);

  test('should apply every command in the base server without the plugin handler when MATTERBRIDGE_CHIP_TEST is set', async () => {
    const light = new MatterbridgeEndpoint([extendedColorLight, bridge], { id: 'chipTestLevel' });
    light.createDefaultBridgedDeviceBasicInformationClusterServer('chipTestLevel', 'SN-chipTestLevel');
    light.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, light, 0, 0, 0, 0)).toBeTruthy();
    await light.setAttribute(OnOff, 'onOff', true);
    const commands = ['moveToLevel', 'moveToLevelWithOnOff', 'move', 'moveWithOnOff', 'step', 'stepWithOnOff', 'stop', 'stopWithOnOff'] as const;
    const calls = commands.map((command) => recordCommand(light, command === 'moveToLevel' || command === 'moveToLevelWithOnOff' ? command : `LevelControl.${command}`));
    const level = (): unknown => light.getAttribute(LevelControl, 'currentLevel');
    process.env.MATTERBRIDGE_CHIP_TEST = 'true';
    try {
      await light.invokeBehaviorCommand(LevelControl, 'moveToLevel', getMoveToLevelRequest(100, 0, false));
      expect(level()).toBe(100);
      await light.invokeBehaviorCommand(LevelControl, 'moveToLevelWithOnOff', getMoveToLevelRequest(150, 0, false));
      expect(level()).toBe(150);
      await light.invokeBehaviorCommand(LevelControl, 'move', getMoveRequest(LevelControl.MoveMode.Up, 5, false));
      await light.invokeBehaviorCommand(LevelControl, 'stop', getStopRequest(false));
      await light.invokeBehaviorCommand(LevelControl, 'moveWithOnOff', getMoveRequest(LevelControl.MoveMode.Up, 5, false));
      await light.invokeBehaviorCommand(LevelControl, 'stopWithOnOff', getStopRequest(false));
      await light.invokeBehaviorCommand(LevelControl, 'moveToLevel', getMoveToLevelRequest(100, 0, false));
      await light.invokeBehaviorCommand(LevelControl, 'step', getStepRequest(LevelControl.StepMode.Up, 10, 0, false));
      expect(level()).toBe(110);
      await light.invokeBehaviorCommand(LevelControl, 'stepWithOnOff', getStepRequest(LevelControl.StepMode.Down, 20, 0, false));
      expect(level()).toBe(90);
    } finally {
      delete process.env.MATTERBRIDGE_CHIP_TEST;
    }
    for (const recorded of calls) expect(recorded).toHaveLength(0);
  });

  test('every command reaches the plugin with the pre-command level, then the base server applies it', async () => {
    const light = new MatterbridgeEndpoint([extendedColorLight, bridge, powerSource], { id: 'extendedColorLight' });
    light.createDefaultBridgedDeviceBasicInformationClusterServer('Extended Color Light', 'SN12345678');
    light.createDefaultPowerSourceWiredClusterServer();
    light.addRequiredClusterServers();
    light.addChildDeviceType('illuminance', lightSensor).addRequiredClusterServers();
    light.addChildDeviceType('motion', occupancySensor).addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, light, 0, 0, 0, 0)).toBeTruthy();
    await light.setAttribute(OnOff, 'onOff', true);
    const level = (): unknown => light.getAttribute(LevelControl, 'currentLevel');
    expect(level()).toBe(254);

    // [command, request, level the plugin sees, level after the command]
    const steps = [
      ['moveToLevel', getMoveToLevelRequest(100, 5, false), 254, 100],
      ['moveToLevelWithOnOff', getMoveToLevelRequest(150, 3, false), 100, 150],
      ['LevelControl.move', getMoveRequest(LevelControl.MoveMode.Up, 5, false), 150, 254],
      ['LevelControl.moveWithOnOff', getMoveRequest(LevelControl.MoveMode.Down, 5, false), 254, 1],
    ] as const;
    for (const [command, request, before, after] of steps) {
      await expectCommand(light, LevelControl, command, request, (data) => {
        expect(data.cluster).toBe('levelControl');
        expect(data.attributes.currentLevel).toBe(before);
      });
      expect(level()).toBe(after);
    }
    // moveWithOnOff down to the minimum turned the light off.
    expect(light.getAttribute(OnOff, 'onOff')).toBe(false);

    // step without OnOff does nothing while the light is off.
    const stepUp = getStepRequest(LevelControl.StepMode.Up, 10, 3, false);
    await light.invokeBehaviorCommand(LevelControl, 'step', stepUp);
    expect(level()).toBe(1);
    expect(light.getAttribute(OnOff, 'onOff')).toBe(false);

    await light.setAttribute(OnOff, 'onOff', true);
    const moreSteps = [
      ['LevelControl.step', stepUp, 1, 11],
      ['LevelControl.stepWithOnOff', getStepRequest(LevelControl.StepMode.Down, 10, 3, false), 11, 1],
      ['LevelControl.stop', getStopRequest(false), 1, 1],
      ['LevelControl.stopWithOnOff', getStopRequest(false), 1, 1],
    ] as const;
    for (const [command, request, before, after] of moreSteps) {
      await expectCommand(light, LevelControl, command, request, (data) => {
        expect(data.cluster).toBe('levelControl');
        expect(data.attributes.currentLevel).toBe(before);
      });
      expect(level()).toBe(after);
    }
  });

  test('should emit the command observable only when matter.js executes the command when the light is off', async () => {
    const device = new MatterbridgeEndpoint([extendedColorLight, bridge], { id: 'executeIfOffLevel' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('executeIfOffLevel', 'SN-executeIfOffLevel');
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    await device.setAttribute(OnOff, 'onOff', false);

    // The 'without On/Off' commands: matter.js skips them silently while off unless the effective ExecuteIfOff is 1.
    const commands = [
      ['moveToLevel', (executeIfOff: boolean): object => getMoveToLevelRequest(100, 0, executeIfOff)],
      ['move', (executeIfOff: boolean): object => getMoveRequest(LevelControl.MoveMode.Up, 5, executeIfOff)],
      ['step', (executeIfOff: boolean): object => getStepRequest(LevelControl.StepMode.Up, 10, 0, executeIfOff)],
      ['stop', (executeIfOff: boolean): object => getStopRequest(executeIfOff)],
    ] as const;
    const names = commands.map(([command]) => command);
    const emitted: string[] = [];
    for (const command of [...names, 'moveToLevelWithOnOff', 'moveWithOnOff', 'stepWithOnOff', 'stopWithOnOff']) {
      device.subscribeCommand('LevelControl', command, () => {
        emitted.push(command);
      });
    }
    const invokeAll = async (request: (command: (typeof commands)[number]) => object): Promise<string[]> => {
      await device.setAttribute(LevelControl, 'currentLevel', 50);
      emitted.length = 0;
      for (const entry of commands) await device.invokeBehaviorCommand(LevelControl, entry[0], request(entry) as never);
      return [...emitted];
    };

    // ExecuteIfOff is 0 in the request (OptionsMask not set) and in the Options attribute: every command is skipped.
    expect(await invokeAll(([, request]): object => request(false))).toEqual([]);
    expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(50);
    // OptionsMask and OptionsOverride set ExecuteIfOff: every command is executed.
    expect(await invokeAll(([, request]): object => request(true))).toEqual(names);
    expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(254);
    // The Options attribute sets ExecuteIfOff and OptionsMask is not set: every command is executed.
    await device.setAttribute(LevelControl, 'options', { executeIfOff: true, coupleColorTempToLevel: false });
    expect(await invokeAll(([, request]): object => request(false))).toEqual(names);
    expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(254);
    // OptionsMask set with OptionsOverride 0 wins over the Options attribute: every command is skipped.
    const masked = { optionsMask: { executeIfOff: true, coupleColorTempToLevel: false }, optionsOverride: { executeIfOff: false, coupleColorTempToLevel: false } };
    expect(await invokeAll(([, request]): object => Object.assign(request(false), masked))).toEqual([]);
    expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(50);

    // The 'with On/Off' variants are never skipped, so they always emit and apply, even while off.
    emitted.length = 0;
    await device.invokeBehaviorCommand(LevelControl, 'moveToLevelWithOnOff', getMoveToLevelRequest(100, 0, false));
    expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(100);
    await device.setAttribute(OnOff, 'onOff', false);
    await device.invokeBehaviorCommand(LevelControl, 'stepWithOnOff', getStepRequest(LevelControl.StepMode.Up, 10, 0, false));
    expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(110);
    await device.setAttribute(OnOff, 'onOff', false);
    await device.invokeBehaviorCommand(LevelControl, 'moveWithOnOff', getMoveRequest(LevelControl.MoveMode.Down, 5, false));
    await device.invokeBehaviorCommand(LevelControl, 'stopWithOnOff', getStopRequest(false));
    expect(emitted).toEqual(['moveToLevelWithOnOff', 'stepWithOnOff', 'moveWithOnOff', 'stopWithOnOff']);
    expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(1);

    // With the light on every command is executed, whatever ExecuteIfOff is.
    await device.setAttribute(OnOff, 'onOff', true);
    expect(await invokeAll(([, request]): object => Object.assign(request(false), masked))).toEqual(names);
    expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(254);

    // Without the OnOff feature, ExecuteIfOff still applies while OnOff is false (Matter 1.6.1 § 1.6.4.1.3, § 1.6.6.9; matter.js 0.18.2): skipped, no emission.
    const noOnOffFeature = new MatterbridgeEndpoint([bridgedNode, bridge], { id: 'executeIfOffLevelNoOnOffFeature' });
    noOnOffFeature.createDefaultBridgedDeviceBasicInformationClusterServer('executeIfOffLevelNoOnOffFeature', 'SN-executeIfOffLevelNoOnOffFeature');
    noOnOffFeature.createOnOffClusterServer(false);
    noOnOffFeature.createLevelControlClusterServer(50);
    noOnOffFeature.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, noOnOffFeature, 0, 0, 0, 0)).toBeTruthy();
    const noFeatureEmitted: string[] = [];
    noOnOffFeature.subscribeCommand('LevelControl', 'moveToLevel', () => {
      noFeatureEmitted.push('moveToLevel');
    });
    await noOnOffFeature.invokeBehaviorCommand(LevelControl, 'moveToLevel', getMoveToLevelRequest(100, 0, false));
    expect(noFeatureEmitted).toEqual([]);
    expect(noOnOffFeature.getAttribute(LevelControl, 'currentLevel')).toBe(50);

    // Without an OnOff cluster on the endpoint, commands always execute and emit.
    const noOnOffCluster = new MatterbridgeEndpoint([bridgedNode, bridge], { id: 'executeIfOffLevelNoOnOff' });
    noOnOffCluster.createDefaultBridgedDeviceBasicInformationClusterServer('executeIfOffLevelNoOnOff', 'SN-executeIfOffLevelNoOnOff');
    noOnOffCluster.createDefaultLevelControlClusterServer(50);
    noOnOffCluster.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, noOnOffCluster, 0, 0, 0, 0)).toBeTruthy();
    const noClusterEmitted: string[] = [];
    noOnOffCluster.subscribeCommand('LevelControl', 'moveToLevel', () => {
      noClusterEmitted.push('moveToLevel');
    });
    await noOnOffCluster.invokeBehaviorCommand(LevelControl, 'moveToLevel', getMoveToLevelRequest(100, 0, false));
    expect(noClusterEmitted).toEqual(['moveToLevel']);
    expect(noOnOffCluster.getAttribute(LevelControl, 'currentLevel')).toBe(100);
  });

  test.each([
    ['an explicit level', 100, 200, 200],
    ['0 (minimum level)', 100, 0, 1],
    ['null (previous value)', 100, null, 100],
    ['the current level', 100, 100, 100],
  ] as const)('StartUpCurrentLevel applies %s', async (label, currentLevel, startUpCurrentLevel, expected) => {
    const id = `suLevel${label.replace(/\W/g, '')}`;
    const device = new MatterbridgeEndpoint([extendedColorLight, bridge], { id });
    device.createDefaultBridgedDeviceBasicInformationClusterServer(id, `SN-${id}`);
    device.createDefaultLevelControlClusterServer(currentLevel, 1, 254, null, startUpCurrentLevel);
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(expected);
  });

  test('should run the OnOff handlers of a WithOnOff command in the context of the level command', async () => {
    const device = new MatterbridgeEndpoint([extendedColorLight, bridge], { id: 'withOnOffContext' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('withOnOffContext', 'SN-withOnOffContext');
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device)).toBeTruthy();

    // Each handler records its context, the OnOff attribute it receives, and the committed and pending CurrentLevel.
    const calls: { command: string; context: CommandHandlerPayload['context']; attributes: Record<string, unknown>; committedLevel: unknown; pendingLevel: unknown }[] = [];
    const record =
      (command: string) =>
      (data: CommandHandlerPayload): void => {
        const context = data.context;
        if (!context) throw new Error(`${command}: no context`);
        calls.push({
          command,
          context,
          attributes: { ...(data.attributes as Record<string, unknown>) },
          committedLevel: device.getAttribute(LevelControl, 'currentLevel'),
          pendingLevel: device.agentFor(context).get(LevelControlServer).state.currentLevel,
        });
      };
    device.addCommandHandler('LevelControl.moveToLevelWithOnOff', record('moveToLevelWithOnOff'));
    device.addCommandHandler('OnOff.on', record('on'));
    device.addCommandHandler('OnOff.off', record('off'));

    // Turn on: the OnOff.on handler runs after the level handler, in the same context, before the new level is applied.
    await device.setAttribute(OnOff, 'onOff', false);
    await device.setAttribute(LevelControl, 'currentLevel', 50);
    await device.invokeBehaviorCommand(LevelControl, 'moveToLevelWithOnOff', getMoveToLevelRequest(150, 0, false));
    expect(calls.map((call) => call.command)).toEqual(['moveToLevelWithOnOff', 'on']);
    const [levelOn, on] = calls;
    expect(on.context).toBe(levelOn.context);
    expect(on.context?.transaction).toBe(levelOn.context?.transaction);
    expect(on.context?.fabric).toBeDefined();
    expect(on.context?.fabric).toBe(levelOn.context?.fabric);
    expect(on.context?.subject).toEqual(levelOn.context?.subject);
    // The attributes are the On/Off cluster state, without the level; both the committed and the pending CurrentLevel are the old level.
    expect(on.attributes.onOff).toBe(false);
    expect(on.attributes.currentLevel).toBeUndefined();
    expect(on.committedLevel).toBe(50);
    expect(on.pendingLevel).toBe(50);
    expect(device.getAttribute(OnOff, 'onOff')).toBe(true);
    expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(150);

    // Turn off: the OnOff.off handler runs at commit, in the same context; the pending CurrentLevel is MinLevel, the committed one is still the old level.
    calls.length = 0;
    await device.invokeBehaviorCommand(LevelControl, 'moveToLevelWithOnOff', getMoveToLevelRequest(1, 0, false));
    expect(calls.map((call) => call.command)).toEqual(['moveToLevelWithOnOff', 'off']);
    const [levelOff, off] = calls;
    expect(off.context).toBe(levelOff.context);
    expect(off.context?.transaction).toBe(levelOff.context?.transaction);
    expect(off.context?.fabric).toBeDefined();
    expect(off.context?.fabric).toBe(levelOff.context?.fabric);
    expect(off.attributes.onOff).toBe(true);
    expect(off.committedLevel).toBe(150);
    expect(off.pendingLevel).toBe(1);
    expect(device.getAttribute(OnOff, 'onOff')).toBe(false);
    expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(1);

    // A plain On command gets its own context, so only the handler order tells it from a WithOnOff command.
    calls.length = 0;
    await device.invokeBehaviorCommand(OnOff, 'on');
    expect(calls.map((call) => call.command)).toEqual(['on']);
    expect(calls[0].context).not.toBe(levelOff.context);
  });

  test('StartUpCurrentLevel does not apply without the Lighting feature', async () => {
    const device = new MatterbridgeEndpoint([bridgedNode, bridge], { id: 'suLevelNoLighting' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('suLevelNoLighting', 'SN-suLevelNoLighting');
    device.createOnOffClusterServer(false);
    device.createLevelControlClusterServer(100);
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(100);
  });
});
