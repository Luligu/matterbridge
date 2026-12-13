/**
 * @file packages/core/vitest/behaviors/levelControlServer.test.ts
 * @description This file contains the tests for levelControlServer.
 * @author Luca Liguori
 */

const NAME = 'LevelControlServer';
const MATTER_PORT = 13100;
const MATTER_CREATE_ONLY = true;

import { LevelControl } from '@matter/types/clusters/level-control';
import { OnOff } from '@matter/types/clusters/on-off';
import { getMoveRequest, getMoveToLevelRequest, getStepRequest, getStopRequest } from '@matterbridge/test-utils/matter';
import {
  addBridgedDevice,
  aggregator,
  createServerNode,
  createTestEnvironment,
  destroyTestEnvironment,
  flushServerNode,
  startServerNode,
  stopServerNode,
} from '@matterbridge/test-utils/vitest/matter';
import { setupTest } from '@matterbridge/test-utils/vitest/setup';

import { bridge, bridgedNode, extendedColorLight, lightSensor, occupancySensor, onOffPlugInUnit, powerSource } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';
import { expectCommand } from '../vitestUtils.js';

// Setup the test environment
await setupTest(NAME, false);

describe('MatterbridgeLevelControlServer', () => {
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

  test('LevelControl server', async () => {
    // MoveToLevel is a no-op while the endpoint is off, so turn it on before walking through the level commands.
    await light.setAttribute(OnOff, 'onOff', true);

    // `data.attributes` is the pre-command snapshot: the Matterbridge server forwards to the plugin handler before
    // calling super, so what the handler sees is the level the command is about to change. The assertion after each
    // expectCommand() is therefore the one that proves super ran and applied the change.
    const expectCurrentLevel = (currentLevel: number): void => {
      expect(light.getAttribute(LevelControl, 'currentLevel')).toBe(currentLevel);
    };

    expectCurrentLevel(254);

    const moveToLevelRequest = getMoveToLevelRequest(100, 5, false);
    await expectCommand(light, LevelControl, 'moveToLevel', moveToLevelRequest, (data) => {
      expect(data.cluster).toBe('levelControl');
      expect(data.attributes.currentLevel).toBe(254);
    });
    expectCurrentLevel(100);

    const moveToLevelWithOnOffRequest = getMoveToLevelRequest(150, 3, false);
    await expectCommand(light, LevelControl, 'moveToLevelWithOnOff', moveToLevelWithOnOffRequest, (data) => {
      expect(data.cluster).toBe('levelControl');
      expect(data.attributes.currentLevel).toBe(100);
    });
    expectCurrentLevel(150);

    // With transitions unmanaged (the default), Move runs to the end of its range immediately.
    const moveRequest = getMoveRequest(LevelControl.MoveMode.Up, 5, false);
    await expectCommand(light, LevelControl, 'LevelControl.move', moveRequest, (data) => {
      expect(data.cluster).toBe('levelControl');
      expect(data.attributes.currentLevel).toBe(150);
    });
    expectCurrentLevel(254);

    const moveWithOnOffRequest = getMoveRequest(LevelControl.MoveMode.Down, 5, false);
    await expectCommand(light, LevelControl, 'LevelControl.moveWithOnOff', moveWithOnOffRequest, (data) => {
      expect(data.cluster).toBe('levelControl');
      expect(data.attributes.currentLevel).toBe(254);
    });
    expectCurrentLevel(1);

    // Matter 1.6.1 Application Cluster § 1.6.7.6: reaching minimum with MoveWithOnOff turns the light off.
    expect(light.getAttribute(OnOff, 'onOff')).toBe(false);
    const stepRequest = getStepRequest(LevelControl.StepMode.Up, 10, 3, false);
    // Ordinary Step cannot execute while off without ExecuteIfOff (Matter 1.6.1 Application Cluster § 1.6.4.1.3).
    await light.invokeBehaviorCommand(LevelControl, 'step', stepRequest);
    expectCurrentLevel(1);
    expect(light.getAttribute(OnOff, 'onOff')).toBe(false);

    await light.setAttribute(OnOff, 'onOff', true);
    await expectCommand(light, LevelControl, 'LevelControl.step', stepRequest, (data) => {
      expect(data.cluster).toBe('levelControl');
      expect(data.attributes.currentLevel).toBe(1);
    });
    expectCurrentLevel(11);

    const stepWithOnOffRequest = getStepRequest(LevelControl.StepMode.Down, 10, 3, false);
    await expectCommand(light, LevelControl, 'LevelControl.stepWithOnOff', stepWithOnOffRequest, (data) => {
      expect(data.cluster).toBe('levelControl');
      expect(data.attributes.currentLevel).toBe(11);
    });
    expectCurrentLevel(1);

    // Stop/StopWithOnOff cancel an in-flight transition; with none running they leave the level where it is.
    const stopRequest = getStopRequest(false);
    await expectCommand(light, LevelControl, 'LevelControl.stop', stopRequest, (data) => {
      expect(data.cluster).toBe('levelControl');
      expect(data.attributes.currentLevel).toBe(1);
    });
    expectCurrentLevel(1);

    const stopWithOnOffRequest = getStopRequest(false);
    await expectCommand(light, LevelControl, 'LevelControl.stopWithOnOff', stopWithOnOffRequest, (data) => {
      expect(data.cluster).toBe('levelControl');
      expect(data.attributes.currentLevel).toBe(1);
    });
    expectCurrentLevel(1);
  });

  test('should emit the command observable only when matter.js executes the command when the light is off', async () => {
    const device = new MatterbridgeEndpoint([extendedColorLight, bridge], { id: 'executeIfOffLevel' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('executeIfOffLevel', 'SN-executeIfOffLevel');
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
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
    expect(await addBridgedDevice(aggregator, noOnOffFeature)).toBeTruthy();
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
    expect(await addBridgedDevice(aggregator, noOnOffCluster)).toBeTruthy();
    const noClusterEmitted: string[] = [];
    noOnOffCluster.subscribeCommand('LevelControl', 'moveToLevel', () => {
      noClusterEmitted.push('moveToLevel');
    });
    await noOnOffCluster.invokeBehaviorCommand(LevelControl, 'moveToLevel', getMoveToLevelRequest(100, 0, false));
    expect(noClusterEmitted).toEqual(['moveToLevel']);
    expect(noOnOffCluster.getAttribute(LevelControl, 'currentLevel')).toBe(100);
  });

  test('should forward a WithOnOff command that changes OnOff only as itself, without the OnOff handlers and observables', async () => {
    const device = new MatterbridgeEndpoint([extendedColorLight, bridge], { id: 'withOnOffOnly' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('withOnOffOnly', 'SN-withOnOffOnly');
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device)).toBeTruthy();

    // Every handler and observable records its name, so the test sees both what runs and in which order.
    const handlers: string[] = [];
    const observables: string[] = [];
    for (const command of ['moveToLevelWithOnOff', 'moveWithOnOff', 'stepWithOnOff', 'stopWithOnOff'] as const) {
      device.addCommandHandler(`LevelControl.${command}`, () => {
        handlers.push(command);
      });
      device.subscribeCommand('LevelControl', command, () => {
        observables.push(command);
      });
    }
    for (const command of ['on', 'off', 'toggle'] as const) {
      device.addCommandHandler(`OnOff.${command}`, () => {
        handlers.push(command);
      });
      device.subscribeCommand('OnOff', command, () => {
        observables.push(command);
      });
    }
    const expectForwarded = (expected: string[]): void => {
      expect(handlers).toEqual(expected);
      expect(observables).toEqual(expected);
      handlers.length = 0;
      observables.length = 0;
    };
    const expectState = (onOff: boolean, currentLevel: number): void => {
      expect(device.getAttribute(OnOff, 'onOff')).toBe(onOff);
      expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(currentLevel);
    };
    await device.setAttribute(OnOff, 'onOff', false);
    await device.setAttribute(LevelControl, 'currentLevel', 50);
    expectForwarded([]);

    // MoveToLevelWithOnOff: turn on above MinLevel, then turn off at MinLevel.
    await device.invokeBehaviorCommand(LevelControl, 'moveToLevelWithOnOff', getMoveToLevelRequest(150, 0, false));
    expectForwarded(['moveToLevelWithOnOff']);
    expectState(true, 150);
    await device.invokeBehaviorCommand(LevelControl, 'moveToLevelWithOnOff', getMoveToLevelRequest(1, 0, false));
    expectForwarded(['moveToLevelWithOnOff']);
    expectState(false, 1);

    // MoveWithOnOff: Up turns on, Down reaches MinLevel and turns off.
    await device.invokeBehaviorCommand(LevelControl, 'moveWithOnOff', getMoveRequest(LevelControl.MoveMode.Up, 5, false));
    expectForwarded(['moveWithOnOff']);
    expectState(true, 254);
    await device.invokeBehaviorCommand(LevelControl, 'moveWithOnOff', getMoveRequest(LevelControl.MoveMode.Down, 5, false));
    expectForwarded(['moveWithOnOff']);
    expectState(false, 1);

    // StepWithOnOff: Up turns on, Down to MinLevel turns off.
    await device.invokeBehaviorCommand(LevelControl, 'stepWithOnOff', getStepRequest(LevelControl.StepMode.Up, 20, 0, false));
    expectForwarded(['stepWithOnOff']);
    expectState(true, 21);
    await device.invokeBehaviorCommand(LevelControl, 'stepWithOnOff', getStepRequest(LevelControl.StepMode.Down, 20, 0, false));
    expectForwarded(['stepWithOnOff']);
    expectState(false, 1);

    // Commands that do not change OnOff: already off at MinLevel, already on above it, and StopWithOnOff.
    await device.invokeBehaviorCommand(LevelControl, 'moveToLevelWithOnOff', getMoveToLevelRequest(1, 0, false));
    expectForwarded(['moveToLevelWithOnOff']);
    expectState(false, 1);
    await device.invokeBehaviorCommand(OnOff, 'on');
    expectForwarded(['on']);
    await device.invokeBehaviorCommand(LevelControl, 'moveToLevelWithOnOff', getMoveToLevelRequest(100, 0, false));
    expectForwarded(['moveToLevelWithOnOff']);
    expectState(true, 100);
    await device.invokeBehaviorCommand(LevelControl, 'stopWithOnOff', getStopRequest(false));
    expectForwarded(['stopWithOnOff']);
    expectState(true, 100);

    // The On/Off commands still reach the OnOff handlers and observables (observables inner command first for Toggle).
    await device.invokeBehaviorCommand(OnOff, 'off');
    expectForwarded(['off']);
    expectState(false, 100);
    await device.invokeBehaviorCommand(OnOff, 'toggle');
    expect(handlers).toEqual(['toggle', 'on']);
    expect(observables).toEqual(['on', 'toggle']);
    handlers.length = 0;
    observables.length = 0;
    expectState(true, 100);
  });

  describe('StartUpCurrentLevel', () => {
    /**
     * Adds a dimmable light with the given initial CurrentLevel and StartUpCurrentLevel, then returns the
     * CurrentLevel attribute as it stands once the behavior has initialized.
     *
     * @param {string} id - Unique endpoint id.
     * @param {number} currentLevel - The persisted CurrentLevel the endpoint starts from.
     * @param {number | null} startUpCurrentLevel - The StartUpCurrentLevel value to apply on startup.
     *
     * @returns {Promise<unknown>} The CurrentLevel attribute after initialization.
     */
    const addLight = async (id: string, currentLevel: number, startUpCurrentLevel: number | null): Promise<unknown> => {
      const device = new MatterbridgeEndpoint([extendedColorLight, bridge], { id });
      device.createDefaultBridgedDeviceBasicInformationClusterServer(id, `SN-${id}`);
      device.createDefaultLevelControlClusterServer(currentLevel, 1, 254, null, startUpCurrentLevel);
      device.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
      return device.getAttribute(LevelControl, 'currentLevel');
    };

    it('applies an explicit level', async () => {
      expect(await addLight('suLevelValue', 100, 200)).toBe(200);
    });

    it('applies the minimum level when 0', async () => {
      expect(await addLight('suLevelZero', 100, 0)).toBe(1);
    });

    it('keeps the previous value when null', async () => {
      expect(await addLight('suLevelNull', 100, null)).toBe(100);
    });

    it('leaves CurrentLevel untouched when the startup value already matches', async () => {
      expect(await addLight('suLevelSame', 100, 100)).toBe(100);
    });

    // Exercise a plugin-supplied range narrower than the standard Lighting range of 1..254.
    // Matter 1.6.1 Application Cluster § 1.6.6: CurrentLevel must remain within MinLevel..MaxLevel after startup.
    it.each([
      [5, 10],
      [150, 150],
      [230, 200],
    ] as const)('keeps CurrentLevel within 10..200 for StartUpCurrentLevel %i', async (startup, expected) => {
      const id = `suLevelRange${startup}`;
      const device = new MatterbridgeEndpoint([extendedColorLight, bridge], { id });
      device.createDefaultBridgedDeviceBasicInformationClusterServer(id, `SN-${id}`);
      device.createDefaultLevelControlClusterServer(100, 10, 200, null, startup);
      device.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
      expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(expected);
    });

    it('does not apply without the Lighting feature', async () => {
      const device = new MatterbridgeEndpoint([bridgedNode, bridge], { id: 'suLevelNoLighting' });
      device.createDefaultBridgedDeviceBasicInformationClusterServer('suLevelNoLighting', 'SN-suLevelNoLighting');
      device.createOnOffClusterServer(false);
      device.createLevelControlClusterServer(100);
      device.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
      expect(device.getAttribute(LevelControl, 'currentLevel')).toBe(100);
    });
  });
});
