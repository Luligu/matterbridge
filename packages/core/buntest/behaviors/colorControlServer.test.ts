/**
 * @file packages/core/buntest/behaviors/colorControlServer.test.ts
 * @description This file contains the bun tests for colorControlServer.
 * @author Luca Liguori
 */

const NAME = 'ColorControlServer';
const MATTER_PORT = 13200;

import { describe, expect, test } from 'bun:test';

import { ColorControl } from '@matter/types/clusters/color-control';
import { OnOff } from '@matter/types/clusters/on-off';
import { Status } from '@matter/types/globals';
import { addBridgedDevice, aggregator } from '@matterbridge/test-utils/buntest/matter';
import { setupTest } from '@matterbridge/test-utils/buntest/setup';
import {
  getEnhancedMoveHueRequest,
  getEnhancedMoveToHueAndSaturationRequest,
  getEnhancedMoveToHueRequest,
  getEnhancedStepHueRequest,
  getMoveColorRequest,
  getMoveColorTemperatureRequest,
  getMoveHueRequest,
  getMoveSaturationRequest,
  getMoveToColorRequest,
  getMoveToColorTemperatureRequest,
  getMoveToHueAndSaturationRequest,
  getMoveToHueRequest,
  getMoveToSaturationRequest,
  getStepColorRequest,
  getStepColorTemperatureRequest,
  getStepHueRequest,
  getStepSaturationRequest,
  getStopMoveStepRequest,
} from '@matterbridge/test-utils/matter';

import { MatterbridgeColorControlServer } from '../../src/behaviors/colorControlServer.js';
import { bridge, bridgedNode, colorTemperatureLight, extendedColorLight, onOffLight, powerSource } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';
import { expectCommand, recordCommand, useServerNode } from '../bunUtils.js';

await setupTest(NAME, false);

const { ColorMode, EnhancedColorMode, MoveMode, StepMode } = ColorControl;
type Command = Parameters<typeof expectCommand>[2];
const HS = ColorMode.CurrentHueAndCurrentSaturation;
const XY = ColorMode.CurrentXAndCurrentY;
const CT = ColorMode.ColorTemperatureMireds;
// setColorMode() writes both: EnhancedColorMode is a superset of ColorMode.
const enhancedOf: Record<ColorControl.ColorMode, ColorControl.EnhancedColorMode> = {
  [HS]: EnhancedColorMode.CurrentHueAndCurrentSaturation,
  [XY]: EnhancedColorMode.CurrentXAndCurrentY,
  [CT]: EnhancedColorMode.ColorTemperatureMireds,
};

/**
 * Creates and adds a bridged light.
 *
 * @param {string} id - The endpoint id.
 * @param {(endpoint: MatterbridgeEndpoint) => void} [configure] - Adds the cluster servers before the required ones.
 * @returns {Promise<MatterbridgeEndpoint>} The added light.
 */
async function addLight(id: string, configure?: (endpoint: MatterbridgeEndpoint) => void): Promise<MatterbridgeEndpoint> {
  const light = new MatterbridgeEndpoint(configure ? [onOffLight, bridge, powerSource] : [extendedColorLight, bridge, powerSource], { id });
  light.createDefaultBridgedDeviceBasicInformationClusterServer(id, `SN-${id}`);
  light.createDefaultPowerSourceWiredClusterServer();
  configure?.(light);
  light.addRequiredClusterServers();
  expect(await addBridgedDevice(aggregator, light, 0, 0, 0, 0)).toBeTruthy();
  return light;
}

/**
 * Invokes a ColorControl command through the plugin handler check, then checks the state matter.js applied.
 *
 * @param {MatterbridgeEndpoint} light - The light.
 * @param {Command} command - The command.
 * @param {object} request - The request.
 * @param {Record<string, unknown>} expected - The attributes expected after the command.
 * @returns {Promise<void>} Resolves once checked.
 */
async function step(light: MatterbridgeEndpoint, command: Command, request: object, expected: Record<string, unknown>): Promise<void> {
  await expectCommand(light, ColorControl, command, request, (data) => expect(data.cluster).toBe('colorControl'));
  expect(Object.fromEntries(Object.keys(expected).map((name) => [name, light.getAttribute(ColorControl.id, name)]))).toEqual(expected);
}

describe('MatterbridgeColorControlServer', () => {
  useServerNode(MATTER_PORT);

  test('should apply every command in the base server without the plugin handler when MATTERBRIDGE_CHIP_TEST is set', async () => {
    const light = await addLight('chipTestColor', (endpoint) => {
      endpoint.createDefaultOnOffClusterServer(true);
      endpoint.createEnhancedColorControlClusterServer();
    });
    const commands: [Command, string, object][] = [
      ['moveToHue', 'moveToHue', getMoveToHueRequest(180, 0, false)],
      ['ColorControl.moveHue', 'moveHue', getMoveHueRequest(MoveMode.Up, 5, false)],
      ['ColorControl.stepHue', 'stepHue', getStepHueRequest(StepMode.Up, 10, 0, false)],
      ['ColorControl.enhancedMoveToHue', 'enhancedMoveToHue', getEnhancedMoveToHueRequest(1000, 0, false)],
      ['ColorControl.enhancedMoveHue', 'enhancedMoveHue', getEnhancedMoveHueRequest(MoveMode.Up, 5, false)],
      ['ColorControl.enhancedStepHue', 'enhancedStepHue', getEnhancedStepHueRequest(StepMode.Up, 10, 0, false)],
      ['moveToSaturation', 'moveToSaturation', getMoveToSaturationRequest(100, 0, false)],
      ['ColorControl.moveSaturation', 'moveSaturation', getMoveSaturationRequest(MoveMode.Up, 5, false)],
      ['ColorControl.stepSaturation', 'stepSaturation', getStepSaturationRequest(StepMode.Up, 10, 0, false)],
      ['moveToHueAndSaturation', 'moveToHueAndSaturation', getMoveToHueAndSaturationRequest(180, 100, 0, false)],
      ['ColorControl.enhancedMoveToHueAndSaturation', 'enhancedMoveToHueAndSaturation', getEnhancedMoveToHueAndSaturationRequest(1000, 100, 0, false)],
      ['moveToColor', 'moveToColor', getMoveToColorRequest(30000, 30000, 0, false)],
      ['ColorControl.moveColor', 'moveColor', getMoveColorRequest(100, 100, false)],
      ['ColorControl.stepColor', 'stepColor', getStepColorRequest(100, 100, 0, false)],
      ['moveToColorTemperature', 'moveToColorTemperature', getMoveToColorTemperatureRequest(250, 0, false)],
      ['ColorControl.moveColorTemperature', 'moveColorTemperature', getMoveColorTemperatureRequest(MoveMode.Up, 5, 153, 500, false)],
      ['ColorControl.stepColorTemperature', 'stepColorTemperature', getStepColorTemperatureRequest(StepMode.Up, 10, 0, 153, 500, false)],
      ['ColorControl.stopMoveStep', 'stopMoveStep', getStopMoveStepRequest(false)],
    ];
    const calls = commands.map(([handler]) => recordCommand(light, handler));
    process.env.MATTERBRIDGE_CHIP_TEST = 'true';
    try {
      for (const [, command, request] of commands) await light.invokeBehaviorCommand(ColorControl, command as never, request as never);
    } finally {
      delete process.env.MATTERBRIDGE_CHIP_TEST;
    }
    for (const recorded of calls) expect(recorded).toHaveLength(0);
    // The last absolute command applied by the base server is still in place.
    expect(light.getAttribute(ColorControl, 'colorMode')).toBe(CT);
  });

  test('every command reaches the plugin, then matter.js applies it and settles ColorMode', async () => {
    const light = await addLight('extendedColorLight');
    // Every command honours Options.ExecuteIfOff: with the light off they would be no-ops.
    await light.setAttribute(OnOff, 'onOff', true);
    const mode = (colorMode: ColorControl.ColorMode): Record<string, unknown> => ({ colorMode, enhancedColorMode: enhancedOf[colorMode] });

    // Absolute moves: the target value is applied.
    await step(light, 'moveToHue', getMoveToHueRequest(180, 0, false), { ...mode(HS), currentHue: 180 });
    await step(light, 'moveToSaturation', getMoveToSaturationRequest(100, 0, false), { ...mode(HS), currentSaturation: 100 });
    await step(light, 'moveToHueAndSaturation', getMoveToHueAndSaturationRequest(180, 100, 0, false), { ...mode(HS), currentHue: 180, currentSaturation: 100 });
    await step(light, 'moveToColor', getMoveToColorRequest(30000, 30000, 0, false), { ...mode(XY), currentX: 30000, currentY: 30000 });
    await step(light, 'moveToColorTemperature', getMoveToColorTemperatureRequest(250, 0, false), { ...mode(CT), colorTemperatureMireds: 250 });

    // Rate and step commands: ColorMode is first forced elsewhere, so only the command itself can move it back
    // (setColorMode() returns early when the mode is already the requested one).
    const relative: [Command, object, ColorControl.ColorMode, ColorControl.ColorMode][] = [
      ['ColorControl.moveHue', getMoveHueRequest(MoveMode.Up, 5, false), CT, HS],
      ['ColorControl.stepHue', getStepHueRequest(StepMode.Up, 10, 3, false), CT, HS],
      ['ColorControl.moveSaturation', getMoveSaturationRequest(MoveMode.Up, 5, false), CT, HS],
      ['ColorControl.stepSaturation', getStepSaturationRequest(StepMode.Up, 10, 3, false), CT, HS],
      ['ColorControl.moveColor', getMoveColorRequest(100, 100, false), CT, XY],
      ['ColorControl.stepColor', getStepColorRequest(100, 100, 3, false), CT, XY],
      ['ColorControl.moveColorTemperature', getMoveColorTemperatureRequest(MoveMode.Up, 5, 153, 500, false), XY, CT],
      ['ColorControl.stepColorTemperature', getStepColorTemperatureRequest(StepMode.Up, 10, 3, 153, 500, false), XY, CT],
    ];
    for (const [command, request, forced, expected] of relative) {
      await light.setAttribute(ColorControl, 'colorMode', forced);
      await light.setAttribute(ColorControl, 'enhancedColorMode', enhancedOf[forced]);
      expect(light.getAttribute(ColorControl, 'colorMode')).toBe(forced);
      await step(light, command, request, mode(expected));
    }

    // StopMoveStep stops a running transition: transitions only run with managedTransitionTimeHandling on.
    await light.setStateOf(MatterbridgeColorControlServer, { managedTransitionTimeHandling: true });
    await light.invokeBehaviorCommand(ColorControl, 'moveToHue', getMoveToHueRequest(0, 100, false));
    expect(light.getAttribute(ColorControl, 'remainingTime')).toBeGreaterThan(0);
    await step(light, 'ColorControl.stopMoveStep', getStopMoveStepRequest(false), { remainingTime: 0 });
    await light.setStateOf(MatterbridgeColorControlServer, { managedTransitionTimeHandling: false });
  });

  test('MoveColor sets each moving axis of CurrentX and CurrentY at once to its own limit', async () => {
    // Matter 1.6.1 Application Cluster § 3.2.8.12.4: the color moves continuously according to RateX and RateY. matter.js managed transitions move each axis
    // with a nonzero rate to its own limit, 0 or 65279: without them the same end point is applied at once and seen by the subscribeCommand listeners.
    const light = await addLight('moveColorLight');
    await light.setAttribute(OnOff, 'onOff', true);
    let seen: [number | undefined, number | undefined] = [undefined, undefined];
    light.subscribeCommand(ColorControl, 'moveColor', (data) => {
      seen = [data.attributes.currentX, data.attributes.currentY];
    });
    const moveColor = async (x: number, y: number, rateX: number, rateY: number): Promise<[number | undefined, number | undefined]> => {
      // Already in xy mode: a switch from another mode would first convert the current color to CurrentX and CurrentY.
      await light.setAttribute(ColorControl, 'colorMode', XY);
      await light.setAttribute(ColorControl, 'enhancedColorMode', ColorControl.EnhancedColorMode.CurrentXAndCurrentY);
      await light.setAttribute(ColorControl, 'currentX', x);
      await light.setAttribute(ColorControl, 'currentY', y);
      seen = [undefined, undefined];
      await light.invokeBehaviorCommand(ColorControl, 'moveColor', getMoveColorRequest(rateX, rateY, false));
      expect(light.getAttribute(ColorControl, 'colorMode')).toBe(XY);
      expect(seen).toEqual([light.getAttribute(ColorControl, 'currentX'), light.getAttribute(ColorControl, 'currentY')]);
      return seen;
    };
    expect(await moveColor(20480, 21000, 100, 0)).toEqual([65279, 21000]);
    expect(await moveColor(20480, 21000, -100, 0)).toEqual([0, 21000]);
    expect(await moveColor(20480, 21000, 0, 100)).toEqual([20480, 65279]);
    expect(await moveColor(20480, 21000, 0, -100)).toEqual([20480, 0]);
    expect(await moveColor(20480, 20480, 100, -50)).toEqual([65279, 0]);
    expect(await moveColor(20480, 21000, -100, -100)).toEqual([0, 0]);
    expect(await moveColor(65279, 0, 100, -100)).toEqual([65279, 0]);
    // Both rates at zero only stop the movement: CurrentX and CurrentY do not change.
    expect(await moveColor(20480, 21000, 0, 0)).toEqual([20480, 21000]);
  });

  test.each([
    ['hue and saturation', HS],
    ['color temperature', CT],
  ] as const)('MoveColor with both rates at zero keeps the %s mode and the color', async (_name, colorMode) => {
    // Matter 1.6.1 Application Cluster § 3.2.8.12.4: two zero rates have no effect other than stopping any previous command of the cluster.
    const expected = {
      colorMode,
      enhancedColorMode: enhancedOf[colorMode],
      currentHue: 100,
      currentSaturation: 120,
      currentX: 20480,
      currentY: 21000,
      colorTemperatureMireds: 300,
    };
    const names = Object.keys(expected) as (keyof typeof expected)[];
    const light = await addLight(`moveColorZeroLight${colorMode}`);
    await light.setAttribute(OnOff, 'onOff', true);
    for (const name of names) await light.setAttribute(ColorControl, name, expected[name]);
    // The plugin receives moveColor, not stopMoveStep.
    const received: string[] = [];
    light.subscribeCommand(ColorControl, 'moveColor', (data) => {
      received.push(data.command);
    });
    light.subscribeCommand(ColorControl, 'stopMoveStep', (data) => {
      received.push(data.command);
    });
    await light.invokeBehaviorCommand(ColorControl, 'moveColor', getMoveColorRequest(0, 0, false));
    expect(received).toEqual(['moveColor']);
    expect(Object.fromEntries(names.map((name) => [name, light.getAttribute(ColorControl, name)]))).toEqual(expected);
  });

  test('MoveSaturation sets CurrentSaturation at once to its limit and MoveHue leaves CurrentHue unchanged', async () => {
    // Matter 1.6.1 Application Cluster § 3.2.8.8.4: the saturation stops at its limit, so 254 (Up) or 0 (Down) is applied at once.
    // Matter 1.6.1 Application Cluster § 3.2.8.5.4: the hue wraps around and goes on until stopped, so there is no end point and CurrentHue does not change.
    const light = await addLight('moveSaturationLight');
    await light.setAttribute(OnOff, 'onOff', true);
    await light.setAttribute(ColorControl, 'colorMode', HS);
    await light.setAttribute(ColorControl, 'enhancedColorMode', ColorControl.EnhancedColorMode.CurrentHueAndCurrentSaturation);
    await light.setAttribute(ColorControl, 'currentHue', 100);
    await light.setAttribute(ColorControl, 'currentSaturation', 100);
    let seen: number | undefined;
    light.subscribeCommand(ColorControl, 'moveSaturation', (data) => {
      seen = data.attributes.currentSaturation;
    });
    await light.invokeBehaviorCommand(ColorControl, 'moveSaturation', getMoveSaturationRequest(ColorControl.MoveMode.Up, 5, false));
    expect([seen, light.getAttribute(ColorControl, 'currentSaturation')]).toEqual([254, 254]);
    await light.invokeBehaviorCommand(ColorControl, 'moveSaturation', getMoveSaturationRequest(ColorControl.MoveMode.Down, 5, false));
    expect([seen, light.getAttribute(ColorControl, 'currentSaturation')]).toEqual([0, 0]);
    // MoveMode Stop only stops the movement: CurrentSaturation does not change.
    await light.invokeBehaviorCommand(ColorControl, 'moveSaturation', getMoveSaturationRequest(ColorControl.MoveMode.Stop, 0, false));
    expect([seen, light.getAttribute(ColorControl, 'currentSaturation')]).toEqual([0, 0]);
    await light.invokeBehaviorCommand(ColorControl, 'moveHue', getMoveHueRequest(ColorControl.MoveMode.Up, 5, false));
    expect(light.getAttribute(ColorControl, 'currentHue')).toBe(100);
    expect(light.getAttribute(ColorControl, 'colorMode')).toBe(HS);
  });

  test('the plugin handler runs before matter.js rejects an invalid command', async () => {
    // Matter 1.6.1 Application Cluster § 3.2.8.6.5: StepHue with StepSize 0 is INVALID_COMMAND.
    const light = await addLight('validationLight');
    await light.setAttribute(OnOff, 'onOff', true);
    const calls = recordCommand(light, 'ColorControl.stepHue');
    const request = getStepHueRequest(StepMode.Up, 0, 3, false);
    await expect(light.invokeBehaviorCommand(ColorControl, 'stepHue', request)).rejects.toMatchObject({ code: Status.InvalidCommand });
    expect(calls).toEqual([{ cluster: 'colorControl', endpoint: light, request }]);
    expect([light.getAttribute(ColorControl, 'colorMode'), light.getAttribute(ColorControl, 'currentHue')]).toEqual([HS, 0]);
  });

  test('the enhanced hue commands drive EnhancedCurrentHue and EnhancedColorMode', async () => {
    const light = await addLight('enhancedLight', (endpoint) => {
      endpoint.createDefaultOnOffClusterServer(true);
      endpoint.createEnhancedColorControlClusterServer();
    });
    const enhancedHS = { colorMode: HS, enhancedColorMode: EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation };
    // A non-enhanced hue command copies ColorMode 0 to EnhancedColorMode (Matter 1.6.1 Application Cluster § 3.2.7.13).
    const plainHS = { colorMode: HS, enhancedColorMode: EnhancedColorMode.CurrentHueAndCurrentSaturation };
    const state = { currentHue: 0, enhancedCurrentHue: 0, currentSaturation: 0, currentX: 0, currentY: 0, colorTemperatureMireds: 500 };
    const steps: [Command, object, Record<string, unknown>][] = [
      ['moveToHue', getMoveToHueRequest(180, 0, false), { ...plainHS, currentHue: 180 }],
      ['enhancedMoveToHue', getEnhancedMoveToHueRequest(32000, 0, false), { ...enhancedHS, enhancedCurrentHue: 32000 }],
      ['moveToSaturation', getMoveToSaturationRequest(100, 0, false), { ...enhancedHS, currentSaturation: 100 }],
      ['moveToHueAndSaturation', getMoveToHueAndSaturationRequest(180, 100, 0, false), plainHS],
      ['enhancedMoveToHueAndSaturation', getEnhancedMoveToHueAndSaturationRequest(32000, 100, 0, false), enhancedHS],
      ['moveToColor', getMoveToColorRequest(30000, 30000, 0, false), { colorMode: XY, enhancedColorMode: EnhancedColorMode.CurrentXAndCurrentY, currentX: 30000, currentY: 30000 }],
      [
        'moveToColorTemperature',
        getMoveToColorTemperatureRequest(250, 0, false),
        { colorMode: CT, enhancedColorMode: EnhancedColorMode.ColorTemperatureMireds, colorTemperatureMireds: 250 },
      ],
    ];
    // Each step changes only the attributes it names: the others keep their value from the previous steps.
    const expected: Record<string, unknown> = { ...state };
    for (const [command, request, changes] of steps) {
      Object.assign(expected, changes);
      await step(light, command, request, { ...expected });
    }
    // The enhanced rate commands are forwarded too.
    await step(light, 'ColorControl.enhancedMoveHue', getEnhancedMoveHueRequest(MoveMode.Up, 5, false), {});
    await step(light, 'ColorControl.enhancedStepHue', getEnhancedStepHueRequest(StepMode.Up, 10, 3, false), {});
  });

  test('copies a ColorMode change to EnhancedColorMode', async () => {
    // Matter 1.6.1 Application Cluster § 3.2.7.13: matter.js 0.18.2 copies ColorMode to EnhancedColorMode for its own
    // commands and Matterbridge at startup, so a color mode written straight to the state used to leave it behind.
    const light = await addLight('colorModeCopied', (endpoint) => {
      endpoint.createDefaultOnOffClusterServer(true);
      endpoint.createEnhancedColorControlClusterServer();
    });
    const modes = (): Record<string, unknown> => ({
      colorMode: light.getAttribute(ColorControl, 'colorMode'),
      enhancedColorMode: light.getAttribute(ColorControl, 'enhancedColorMode'),
    });
    const observed: { colorMode: ColorControl.ColorMode; enhancedColorMode: unknown }[] = [];
    light.subscribeAttribute(ColorControl, 'colorMode', (newValue) => {
      observed.push({ colorMode: newValue, enhancedColorMode: light.getAttribute(ColorControl, 'enhancedColorMode') });
    });
    // createEnhancedColorControlClusterServer() starts in the enhanced hue mode.
    expect(modes()).toEqual({ colorMode: HS, enhancedColorMode: EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation });

    // setAttribute() copies the color mode that changed before commit so subscribers see both attributes in sync.
    expect(await light.setAttribute(ColorControl, 'colorMode', CT)).toBe(true);
    expect(modes()).toEqual({ colorMode: CT, enhancedColorMode: EnhancedColorMode.ColorTemperatureMireds });
    expect(observed.at(-1)).toEqual({ colorMode: CT, enhancedColorMode: EnhancedColorMode.ColorTemperatureMireds });

    // setAttribute() copies CurrentXAndCurrentY before commit as well.
    expect(await light.setAttribute(ColorControl, 'colorMode', XY)).toBe(true);
    expect(modes()).toEqual({ colorMode: XY, enhancedColorMode: EnhancedColorMode.CurrentXAndCurrentY });
    expect(observed.at(-1)).toEqual({ colorMode: XY, enhancedColorMode: EnhancedColorMode.CurrentXAndCurrentY });

    // An enhanced hue command that changes ColorMode still keeps the EnhancedColorMode 3 it selected.
    await step(light, 'enhancedMoveToHue', getEnhancedMoveToHueRequest(32000, 0, false), {
      colorMode: HS,
      enhancedColorMode: EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation,
    });
    expect(observed.at(-1)).toEqual({ colorMode: HS, enhancedColorMode: EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation });

    // A plugin writing ColorMode 0 while in the enhanced hue mode leaves EnhancedColorMode at 3.
    expect(await light.setAttribute(ColorControl, 'colorMode', HS)).toBe(true);
    expect(modes()).toEqual({ colorMode: HS, enhancedColorMode: EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation });

    // A color mode reported back unchanged leaves the enhanced hue mode alone.
    expect(await light.updateAttribute(ColorControl, 'colorMode', HS)).toBe(false);
    expect(modes()).toEqual({ colorMode: HS, enhancedColorMode: EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation });

    // updateAttribute() copies the color mode that changed too.
    expect(await light.updateAttribute(ColorControl, 'colorMode', CT)).toBe(true);
    expect(modes()).toEqual({ colorMode: CT, enhancedColorMode: EnhancedColorMode.ColorTemperatureMireds });
    expect(observed.at(-1)).toEqual({ colorMode: CT, enhancedColorMode: EnhancedColorMode.ColorTemperatureMireds });

    // A color mode copied back from the color temperature mode is in the hue/saturation mode again.
    expect(await light.updateAttribute(ColorControl, 'colorMode', HS)).toBe(true);
    expect(modes()).toEqual({ colorMode: HS, enhancedColorMode: EnhancedColorMode.CurrentHueAndCurrentSaturation });
    expect(observed.at(-1)).toEqual({ colorMode: HS, enhancedColorMode: EnhancedColorMode.CurrentHueAndCurrentSaturation });

    // A plugin changing ColorMode to 0 while EnhancedColorMode is already 3 leaves it at 3, as an enhanced hue command does.
    expect(await light.setAttribute(ColorControl, 'colorMode', CT)).toBe(true);
    expect(await light.setAttribute(ColorControl, 'enhancedColorMode', EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation)).toBe(true);
    expect(await light.setAttribute(ColorControl, 'colorMode', HS)).toBe(true);
    expect(modes()).toEqual({ colorMode: HS, enhancedColorMode: EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation });
    expect(observed.at(-1)).toEqual({ colorMode: HS, enhancedColorMode: EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation });
  });

  test('should emit the command observable only when matter.js executes the command when the light is off', async () => {
    const device = new MatterbridgeEndpoint([onOffLight, bridge], { id: 'executeIfOffColor' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('executeIfOffColor', 'SN-executeIfOffColor');
    device.createDefaultOnOffClusterServer(false);
    device.createEnhancedColorControlClusterServer();
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();

    // Every command with OptionsMask/OptionsOverride: matter.js skips them silently while off unless the effective ExecuteIfOff is 1.
    const { MoveMode, StepMode } = ColorControl;
    const commands = [
      ['moveToHue', (executeIfOff: boolean): object => getMoveToHueRequest(180, 0, executeIfOff)],
      ['moveHue', (executeIfOff: boolean): object => getMoveHueRequest(MoveMode.Up, 5, executeIfOff)],
      ['stepHue', (executeIfOff: boolean): object => getStepHueRequest(StepMode.Up, 10, 0, executeIfOff)],
      ['enhancedMoveToHue', (executeIfOff: boolean): object => getEnhancedMoveToHueRequest(1000, 0, executeIfOff)],
      ['enhancedMoveHue', (executeIfOff: boolean): object => getEnhancedMoveHueRequest(MoveMode.Up, 5, executeIfOff)],
      ['enhancedStepHue', (executeIfOff: boolean): object => getEnhancedStepHueRequest(StepMode.Up, 10, 0, executeIfOff)],
      ['moveToSaturation', (executeIfOff: boolean): object => getMoveToSaturationRequest(100, 0, executeIfOff)],
      ['moveSaturation', (executeIfOff: boolean): object => getMoveSaturationRequest(MoveMode.Up, 5, executeIfOff)],
      ['stepSaturation', (executeIfOff: boolean): object => getStepSaturationRequest(StepMode.Up, 10, 0, executeIfOff)],
      ['moveToHueAndSaturation', (executeIfOff: boolean): object => getMoveToHueAndSaturationRequest(180, 100, 0, executeIfOff)],
      ['enhancedMoveToHueAndSaturation', (executeIfOff: boolean): object => getEnhancedMoveToHueAndSaturationRequest(1000, 100, 0, executeIfOff)],
      ['moveToColor', (executeIfOff: boolean): object => getMoveToColorRequest(30000, 30000, 0, executeIfOff)],
      ['moveColor', (executeIfOff: boolean): object => getMoveColorRequest(100, 100, executeIfOff)],
      ['stepColor', (executeIfOff: boolean): object => getStepColorRequest(100, 100, 0, executeIfOff)],
      ['moveToColorTemperature', (executeIfOff: boolean): object => getMoveToColorTemperatureRequest(250, 0, executeIfOff)],
      ['moveColorTemperature', (executeIfOff: boolean): object => getMoveColorTemperatureRequest(MoveMode.Up, 5, 153, 500, executeIfOff)],
      ['stepColorTemperature', (executeIfOff: boolean): object => getStepColorTemperatureRequest(StepMode.Up, 10, 0, 153, 500, executeIfOff)],
      ['stopMoveStep', (executeIfOff: boolean): object => getStopMoveStepRequest(executeIfOff)],
    ] as const;
    const names = commands.map(([command]) => command);
    const emitted: string[] = [];
    for (const command of names) {
      device.subscribeCommand('ColorControl', command, () => {
        emitted.push(command);
      });
    }
    const invokeAll = async (request: (command: (typeof commands)[number]) => object): Promise<string[]> => {
      await device.setAttribute(ColorControl, 'currentHue', 10);
      await device.setAttribute(ColorControl, 'currentSaturation', 10);
      await device.setAttribute(ColorControl, 'colorTemperatureMireds', 200);
      emitted.length = 0;
      for (const entry of commands) await device.invokeBehaviorCommand(ColorControl, entry[0], request(entry) as never);
      return [...emitted];
    };

    // ExecuteIfOff is 0 in the request (OptionsMask not set) and in the Options attribute: every command is skipped.
    expect(await invokeAll(([, request]): object => request(false))).toEqual([]);
    expect(device.getAttribute(ColorControl, 'currentHue')).toBe(10);
    expect(device.getAttribute(ColorControl, 'currentSaturation')).toBe(10);
    expect(device.getAttribute(ColorControl, 'colorTemperatureMireds')).toBe(200);
    // OptionsMask and OptionsOverride set ExecuteIfOff: every command is executed.
    expect(await invokeAll(([, request]): object => request(true))).toEqual(names);
    expect(device.getAttribute(ColorControl, 'currentSaturation')).toBe(100);
    expect(device.getAttribute(ColorControl, 'colorTemperatureMireds')).toBe(500);
    // The Options attribute sets ExecuteIfOff and OptionsMask is not set: every command is executed.
    await device.setAttribute(ColorControl, 'options', { executeIfOff: true });
    expect(await invokeAll(([, request]): object => request(false))).toEqual(names);
    expect(device.getAttribute(ColorControl, 'currentSaturation')).toBe(100);
    expect(device.getAttribute(ColorControl, 'colorTemperatureMireds')).toBe(500);
    // OptionsMask set with OptionsOverride 0 wins over the Options attribute: every command is skipped.
    const masked = { optionsMask: { executeIfOff: true }, optionsOverride: { executeIfOff: false } };
    expect(await invokeAll(([, request]): object => Object.assign(request(false), masked))).toEqual([]);
    expect(device.getAttribute(ColorControl, 'currentHue')).toBe(10);
    expect(device.getAttribute(ColorControl, 'currentSaturation')).toBe(10);
    expect(device.getAttribute(ColorControl, 'colorTemperatureMireds')).toBe(200);

    // With the light on every command is executed, whatever ExecuteIfOff is.
    await device.setAttribute(OnOff, 'onOff', true);
    expect(await invokeAll(([, request]): object => Object.assign(request(false), masked))).toEqual(names);
    expect(device.getAttribute(ColorControl, 'currentSaturation')).toBe(100);
    expect(device.getAttribute(ColorControl, 'colorTemperatureMireds')).toBe(500);

    // Without an OnOff cluster on the endpoint, commands always execute and emit.
    const noOnOffCluster = new MatterbridgeEndpoint([bridgedNode, bridge], { id: 'executeIfOffColorNoOnOff' });
    noOnOffCluster.createDefaultBridgedDeviceBasicInformationClusterServer('executeIfOffColorNoOnOff', 'SN-executeIfOffColorNoOnOff');
    noOnOffCluster.createEnhancedColorControlClusterServer();
    noOnOffCluster.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, noOnOffCluster, 0, 0, 0, 0)).toBeTruthy();
    await noOnOffCluster.setAttribute(ColorControl, 'colorTemperatureMireds', 200);
    const noClusterEmitted: string[] = [];
    noOnOffCluster.subscribeCommand('ColorControl', 'moveToColorTemperature', () => {
      noClusterEmitted.push('moveToColorTemperature');
    });
    await noOnOffCluster.invokeBehaviorCommand(ColorControl, 'moveToColorTemperature', getMoveToColorTemperatureRequest(300, 0, false));
    expect(noClusterEmitted).toEqual(['moveToColorTemperature']);
    expect(noOnOffCluster.getAttribute(ColorControl, 'colorTemperatureMireds')).toBe(300);
  });

  test.each([
    ['applies the startup value and switches ColorMode', 250, 300, 300],
    ['crops a startup value above the physical range', 250, 4000, 500],
    ['crops a startup value below the physical range', 250, 1, 147],
    ['clamps a restored value above the physical range', 600, null, 500],
    ['clamps a restored value below the physical range', 100, null, 147],
    ['keeps the previous value when null', 250, null, 250],
    ['leaves a matching value untouched', 250, 250, 250],
  ] as const)('StartUpColorTemperatureMireds %s', async (label, mireds, startUp, expected) => {
    const id = `suCt${label.replace(/\W/g, '')}`;
    const device = new MatterbridgeEndpoint([colorTemperatureLight, bridge], { id });
    device.createDefaultBridgedDeviceBasicInformationClusterServer(id.slice(0, 32), `SN-${id}`.slice(0, 32));
    device.createCtColorControlClusterServer(mireds, 147, 500, startUp);
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    expect(device.getAttribute(ColorControl, 'colorTemperatureMireds')).toBe(expected);
    if (startUp !== null) expect(device.getAttribute(ColorControl, 'colorMode')).toBe(CT);
  });

  test('StartUpColorTemperatureMireds switches ColorMode even when the value already matches', async () => {
    const device = new MatterbridgeEndpoint([colorTemperatureLight, bridge], { id: 'suCtSameMode' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('suCtSameMode', 'SN-suCtSameMode');
    device.behaviors.require(MatterbridgeColorControlServer.with(ColorControl.Feature.HueSaturation, ColorControl.Feature.ColorTemperature), {
      colorMode: HS,
      enhancedColorMode: EnhancedColorMode.CurrentHueAndCurrentSaturation,
      colorCapabilities: { xy: false, hueSaturation: true, colorLoop: false, enhancedHue: false, colorTemperature: true },
      options: { executeIfOff: false },
      numberOfPrimaries: null,
      colorTemperatureMireds: 250,
      colorTempPhysicalMinMireds: 147,
      colorTempPhysicalMaxMireds: 500,
      coupleColorTempToLevelMinMireds: 147,
      startUpColorTemperatureMireds: 250,
      remainingTime: 0,
    });
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    expect([
      device.getAttribute(ColorControl, 'colorTemperatureMireds'),
      device.getAttribute(ColorControl, 'colorMode'),
      device.getAttribute(ColorControl, 'enhancedColorMode'),
    ]).toEqual([250, CT, EnhancedColorMode.ColorTemperatureMireds]);
  });

  test('StartUpColorTemperatureMireds does not apply without the ColorTemperature feature', async () => {
    const device = new MatterbridgeEndpoint([bridgedNode, bridge], { id: 'suCtNoFeature' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('suCtNoFeature', 'SN-suCtNoFeature');
    device.behaviors.require(MatterbridgeColorControlServer.with(ColorControl.Feature.HueSaturation), {
      colorMode: HS,
      enhancedColorMode: EnhancedColorMode.CurrentHueAndCurrentSaturation,
      colorCapabilities: { xy: false, hueSaturation: true, colorLoop: false, enhancedHue: false, colorTemperature: false },
      options: { executeIfOff: false },
      numberOfPrimaries: null,
      currentHue: 10,
      currentSaturation: 20,
      remainingTime: 0,
    });
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    expect(device.getAttribute(ColorControl, 'currentHue')).toBe(10);
  });
});
