/**
 * @file packages/core/vitest/behaviors/colorControlServer.test.ts
 * @description This file contains the tests for colorControlServer.
 * @author Luca Liguori
 */

const NAME = 'ColorControlServer';
const MATTER_PORT = 13200;
const MATTER_CREATE_ONLY = true;

import { ColorControl } from '@matter/types/clusters/color-control';
import { OnOff } from '@matter/types/clusters/on-off';
import { Status } from '@matter/types/globals';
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

import { MatterbridgeColorControlServer } from '../../src/behaviors/colorControlServer.js';
import { bridge, bridgedNode, colorTemperatureLight, extendedColorLight, lightSensor, occupancySensor, onOffLight, powerSource } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';
import { expectCommand } from '../vitestUtils.js';

// Setup the test environment
await setupTest(NAME, false);

describe('MatterbridgeColorControlServer', () => {
  let light: MatterbridgeEndpoint;
  let enhancedLight: MatterbridgeEndpoint;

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

  test('Device type: enhancedLight', async () => {
    enhancedLight = new MatterbridgeEndpoint([onOffLight, bridge, powerSource], { id: 'enhancedLight' });
    enhancedLight.createDefaultBridgedDeviceBasicInformationClusterServer('Enhanced Light', 'SN87654321');
    enhancedLight.createDefaultPowerSourceWiredClusterServer();
    enhancedLight.createDefaultOnOffClusterServer(true);
    enhancedLight.createEnhancedColorControlClusterServer();
    enhancedLight.addRequiredClusterServers();
    expect(enhancedLight).toBeDefined();
    expect(await addBridgedDevice(aggregator, enhancedLight)).toBeTruthy();
  });

  test('ColorControl server', async () => {
    // Every ColorControl command honours the Options/ExecuteIfOff gate, so on an endpoint that is off they return
    // early without touching any attribute. Turn the light on first, otherwise the assertions below would be
    // asserting a no-op.
    await light.setAttribute(OnOff, 'onOff', true);

    // Each command below is asserted twice: expectCommand() proves the request reached the Matterbridge command
    // handler, and the attribute assertions after it prove the forwarder went on to call super.<command>(), which
    // is what actually applies the Matter state change. Without the second half, dropping the super call from a
    // forwarder would still pass.
    //
    // Every hue/saturation, x/y and color-temperature command settles ColorMode/EnhancedColorMode through
    // matter.js's setColorMode(). setColorMode() returns early when the mode is already the requested one, so each
    // rate/step command is preceded by forceColorMode() with a different mode: the assertion then only holds if
    // the command itself moved it back.
    // EnhancedColorMode is a superset of ColorMode (it adds EnhancedCurrentHueAndCurrentSaturation), and
    // setColorMode() writes both, so each ColorMode used here is paired with its EnhancedColorMode counterpart.
    const enhancedOf: Record<ColorControl.ColorMode, ColorControl.EnhancedColorMode> = {
      [ColorControl.ColorMode.CurrentHueAndCurrentSaturation]: ColorControl.EnhancedColorMode.CurrentHueAndCurrentSaturation,
      [ColorControl.ColorMode.CurrentXAndCurrentY]: ColorControl.EnhancedColorMode.CurrentXAndCurrentY,
      [ColorControl.ColorMode.ColorTemperatureMireds]: ColorControl.EnhancedColorMode.ColorTemperatureMireds,
    };
    const expectColorMode = (mode: ColorControl.ColorMode): void => {
      expect(light.getAttribute(ColorControl, 'colorMode')).toBe(mode);
      expect(light.getAttribute(ColorControl, 'enhancedColorMode')).toBe(enhancedOf[mode]);
    };
    const forceColorMode = async (mode: ColorControl.ColorMode): Promise<void> => {
      await light.setAttribute(ColorControl, 'colorMode', mode);
      await light.setAttribute(ColorControl, 'enhancedColorMode', enhancedOf[mode]);
      // The sentinel is only meaningful if it actually took effect.
      expectColorMode(mode);
    };

    const moveToHueRequest = getMoveToHueRequest(180, 0, false);
    await expectCommand(light, ColorControl, 'moveToHue', moveToHueRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectColorMode(ColorControl.ColorMode.CurrentHueAndCurrentSaturation);
    expect(light.getAttribute(ColorControl, 'currentHue')).toBe(180);

    const moveToSaturationRequest = getMoveToSaturationRequest(100, 0, false);
    await expectCommand(light, ColorControl, 'moveToSaturation', moveToSaturationRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectColorMode(ColorControl.ColorMode.CurrentHueAndCurrentSaturation);
    expect(light.getAttribute(ColorControl, 'currentSaturation')).toBe(100);

    const moveToHueAndSaturationRequest = getMoveToHueAndSaturationRequest(180, 100, 0, false);
    await expectCommand(light, ColorControl, 'moveToHueAndSaturation', moveToHueAndSaturationRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectColorMode(ColorControl.ColorMode.CurrentHueAndCurrentSaturation);
    expect(light.getAttribute(ColorControl, 'currentHue')).toBe(180);
    expect(light.getAttribute(ColorControl, 'currentSaturation')).toBe(100);

    const moveToColorRequest = getMoveToColorRequest(30000, 30000, 0, false);
    await expectCommand(light, ColorControl, 'moveToColor', moveToColorRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectColorMode(ColorControl.ColorMode.CurrentXAndCurrentY);
    expect(light.getAttribute(ColorControl, 'currentX')).toBe(30000);
    expect(light.getAttribute(ColorControl, 'currentY')).toBe(30000);

    const moveToColorTemperatureRequest = getMoveToColorTemperatureRequest(250, 0, false);
    await expectCommand(light, ColorControl, 'moveToColorTemperature', moveToColorTemperatureRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectColorMode(ColorControl.ColorMode.ColorTemperatureMireds);
    expect(light.getAttribute(ColorControl, 'colorTemperatureMireds')).toBe(250);

    await forceColorMode(ColorControl.ColorMode.ColorTemperatureMireds);
    const moveHueRequest = getMoveHueRequest(ColorControl.MoveMode.Up, 5, false);
    await expectCommand(light, ColorControl, 'ColorControl.moveHue', moveHueRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectColorMode(ColorControl.ColorMode.CurrentHueAndCurrentSaturation);

    await forceColorMode(ColorControl.ColorMode.ColorTemperatureMireds);
    const stepHueRequest = getStepHueRequest(ColorControl.StepMode.Up, 10, 3, false);
    await expectCommand(light, ColorControl, 'ColorControl.stepHue', stepHueRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectColorMode(ColorControl.ColorMode.CurrentHueAndCurrentSaturation);

    await forceColorMode(ColorControl.ColorMode.ColorTemperatureMireds);
    const moveSaturationRequest = getMoveSaturationRequest(ColorControl.MoveMode.Up, 5, false);
    await expectCommand(light, ColorControl, 'ColorControl.moveSaturation', moveSaturationRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectColorMode(ColorControl.ColorMode.CurrentHueAndCurrentSaturation);

    await forceColorMode(ColorControl.ColorMode.ColorTemperatureMireds);
    const stepSaturationRequest = getStepSaturationRequest(ColorControl.StepMode.Up, 10, 3, false);
    await expectCommand(light, ColorControl, 'ColorControl.stepSaturation', stepSaturationRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectColorMode(ColorControl.ColorMode.CurrentHueAndCurrentSaturation);

    await forceColorMode(ColorControl.ColorMode.ColorTemperatureMireds);
    const moveColorRequest = getMoveColorRequest(100, 100, false);
    await expectCommand(light, ColorControl, 'ColorControl.moveColor', moveColorRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectColorMode(ColorControl.ColorMode.CurrentXAndCurrentY);

    await forceColorMode(ColorControl.ColorMode.ColorTemperatureMireds);
    const stepColorRequest = getStepColorRequest(100, 100, 3, false);
    await expectCommand(light, ColorControl, 'ColorControl.stepColor', stepColorRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectColorMode(ColorControl.ColorMode.CurrentXAndCurrentY);

    await forceColorMode(ColorControl.ColorMode.CurrentXAndCurrentY);
    const moveColorTemperatureRequest = getMoveColorTemperatureRequest(ColorControl.MoveMode.Up, 5, 153, 500, false);
    await expectCommand(light, ColorControl, 'ColorControl.moveColorTemperature', moveColorTemperatureRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectColorMode(ColorControl.ColorMode.ColorTemperatureMireds);

    await forceColorMode(ColorControl.ColorMode.CurrentXAndCurrentY);
    const stepColorTemperatureRequest = getStepColorTemperatureRequest(ColorControl.StepMode.Up, 10, 3, 153, 500, false);
    await expectCommand(light, ColorControl, 'ColorControl.stepColorTemperature', stepColorTemperatureRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectColorMode(ColorControl.ColorMode.ColorTemperatureMireds);

    // StopMoveStep sets no ColorMode of its own: its observable effect is stopping an in-flight transition. matter.js
    // only runs transitions when managedTransitionTimeHandling is on (off by default, so every command above applied
    // its change immediately), so it is enabled just for this step and turned off again afterwards to leave no timer
    // running past the test.
    await light.setStateOf(MatterbridgeColorControlServer, { managedTransitionTimeHandling: true });
    await light.invokeBehaviorCommand(ColorControl, 'moveToHue', getMoveToHueRequest(0, 100, false));
    expect(light.getAttribute(ColorControl, 'remainingTime')).toBeGreaterThan(0);

    const stopMoveStepRequest = getStopMoveStepRequest(false);
    await expectCommand(light, ColorControl, 'ColorControl.stopMoveStep', stopMoveStepRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expect(light.getAttribute(ColorControl, 'remainingTime')).toBe(0);
    await light.setStateOf(MatterbridgeColorControlServer, { managedTransitionTimeHandling: false });
  });

  test('MoveColor sets each moving axis of CurrentX and CurrentY at once to its own limit', async () => {
    // Matter 1.6.1 Application Cluster § 3.2.8.12.4: the color moves continuously according to RateX and RateY. matter.js managed transitions move each axis
    // with a nonzero rate to its own limit, 0 or 65279: without them the same end point is applied at once and seen by the subscribeCommand listeners.
    await light.setAttribute(OnOff, 'onOff', true);
    let seen: [number | undefined, number | undefined] = [undefined, undefined];
    light.subscribeCommand(ColorControl, 'moveColor', (data) => {
      seen = [data.attributes.currentX, data.attributes.currentY];
    });
    const moveColor = async (x: number, y: number, rateX: number, rateY: number): Promise<[number | undefined, number | undefined]> => {
      // Already in xy mode: a switch from another mode would first convert the current color to CurrentX and CurrentY.
      await light.setAttribute(ColorControl, 'colorMode', ColorControl.ColorMode.CurrentXAndCurrentY);
      await light.setAttribute(ColorControl, 'enhancedColorMode', ColorControl.EnhancedColorMode.CurrentXAndCurrentY);
      await light.setAttribute(ColorControl, 'currentX', x);
      await light.setAttribute(ColorControl, 'currentY', y);
      seen = [undefined, undefined];
      await light.invokeBehaviorCommand(ColorControl, 'moveColor', getMoveColorRequest(rateX, rateY, false));
      expect(light.getAttribute(ColorControl, 'colorMode')).toBe(ColorControl.ColorMode.CurrentXAndCurrentY);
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
    ['hue and saturation', ColorControl.ColorMode.CurrentHueAndCurrentSaturation, ColorControl.EnhancedColorMode.CurrentHueAndCurrentSaturation],
    ['color temperature', ColorControl.ColorMode.ColorTemperatureMireds, ColorControl.EnhancedColorMode.ColorTemperatureMireds],
  ])('MoveColor with both rates at zero keeps the %s mode and the color', async (_name, colorMode, enhancedColorMode) => {
    // Matter 1.6.1 Application Cluster § 3.2.8.12.4: two zero rates have no effect other than stopping any previous command of the cluster.
    const expected = { colorMode, enhancedColorMode, currentHue: 100, currentSaturation: 120, currentX: 20480, currentY: 21000, colorTemperatureMireds: 300 };
    const names = Object.keys(expected) as (keyof typeof expected)[];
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
    await light.setAttribute(OnOff, 'onOff', true);
    await light.setAttribute(ColorControl, 'colorMode', ColorControl.ColorMode.CurrentHueAndCurrentSaturation);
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
    expect(light.getAttribute(ColorControl, 'colorMode')).toBe(ColorControl.ColorMode.CurrentHueAndCurrentSaturation);
  });

  test('The Matterbridge command handler runs before matter.js validates the command', async () => {
    // Every Matterbridge cluster server forwards to the plugin command handler first and only then calls super,
    // deliberately performing no pre-validation of its own: a plugin must see the command even when matter.js goes
    // on to reject it. StepHue with StepSize 0 is rejected by matter.js with INVALID_COMMAND (Matter 1.6.1
    // Matter 1.6.1 Application Cluster § 3.2.8.6.5), so it pins the ordering down from both sides.
    //
    // A dedicated endpoint is used because only the first handler registered for a command name is executed, and
    // the tests above already registered one for every ColorControl command on `light`.
    const validationLight = new MatterbridgeEndpoint([extendedColorLight, bridge, powerSource], { id: 'validationLight' });
    validationLight.createDefaultBridgedDeviceBasicInformationClusterServer('Validation Light', 'SN11223344');
    validationLight.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, validationLight)).toBeTruthy();
    await validationLight.setAttribute(OnOff, 'onOff', true);

    const stepHueCalls: Array<{ cluster: string; request: object }> = [];
    validationLight.addCommandHandler('ColorControl.stepHue', (data) => {
      stepHueCalls.push({ cluster: data.cluster, request: data.request });
    });

    const invalidStepHueRequest = getStepHueRequest(ColorControl.StepMode.Up, 0, 3, false);
    await expect(validationLight.invokeBehaviorCommand(ColorControl, 'stepHue', invalidStepHueRequest)).rejects.toMatchObject({ code: Status.InvalidCommand });

    // The handler ran with the rejected request...
    expect(stepHueCalls).toEqual([{ cluster: 'colorControl', request: invalidStepHueRequest }]);
    // ...and matter.js still refused to apply it.
    expect(validationLight.getAttribute(ColorControl, 'colorMode')).toBe(ColorControl.ColorMode.CurrentHueAndCurrentSaturation);
    expect(validationLight.getAttribute(ColorControl, 'currentHue')).toBe(0);
  });

  test('EnhancedColorControl server', async () => {
    const expectEnhancedColorAttributes = (expected: {
      colorMode: number;
      enhancedColorMode: number;
      currentHue: number;
      enhancedCurrentHue: number;
      currentSaturation: number;
      currentX: number;
      currentY: number;
      colorTemperatureMireds: number;
    }): void => {
      expect(enhancedLight.getAttribute(ColorControl.id, 'colorMode')).toBe(expected.colorMode);
      expect(enhancedLight.getAttribute(ColorControl.id, 'enhancedColorMode')).toBe(expected.enhancedColorMode);
      expect(enhancedLight.getAttribute(ColorControl.id, 'currentHue')).toBe(expected.currentHue);
      expect(enhancedLight.getAttribute(ColorControl.id, 'enhancedCurrentHue')).toBe(expected.enhancedCurrentHue);
      expect(enhancedLight.getAttribute(ColorControl.id, 'currentSaturation')).toBe(expected.currentSaturation);
      expect(enhancedLight.getAttribute(ColorControl.id, 'currentX')).toBe(expected.currentX);
      expect(enhancedLight.getAttribute(ColorControl.id, 'currentY')).toBe(expected.currentY);
      expect(enhancedLight.getAttribute(ColorControl.id, 'colorTemperatureMireds')).toBe(expected.colorTemperatureMireds);
    };

    const moveToHueRequest = getMoveToHueRequest(180, 0, false);
    // A non-enhanced hue command copies ColorMode 0 to EnhancedColorMode (Matter 1.6.1 Application Cluster § 3.2.7.13).
    await expectCommand(enhancedLight, ColorControl, 'moveToHue', moveToHueRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectEnhancedColorAttributes({
      colorMode: ColorControl.ColorMode.CurrentHueAndCurrentSaturation,
      enhancedColorMode: ColorControl.EnhancedColorMode.CurrentHueAndCurrentSaturation,
      currentHue: 180,
      enhancedCurrentHue: 0,
      currentSaturation: 0,
      currentX: 0,
      currentY: 0,
      colorTemperatureMireds: 500,
    });

    const enhancedMoveToHueRequest = getEnhancedMoveToHueRequest(32000, 0, false);
    await expectCommand(enhancedLight, ColorControl, 'enhancedMoveToHue', enhancedMoveToHueRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
      expect(data.attributes.enhancedCurrentHue).toBe(0);
    });
    expectEnhancedColorAttributes({
      colorMode: ColorControl.ColorMode.CurrentHueAndCurrentSaturation,
      enhancedColorMode: ColorControl.EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation,
      currentHue: 180,
      enhancedCurrentHue: 32000,
      currentSaturation: 0,
      currentX: 0,
      currentY: 0,
      colorTemperatureMireds: 500,
    });

    const moveToSaturationRequest = getMoveToSaturationRequest(100, 0, false);
    await expectCommand(enhancedLight, ColorControl, 'moveToSaturation', moveToSaturationRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectEnhancedColorAttributes({
      colorMode: ColorControl.ColorMode.CurrentHueAndCurrentSaturation,
      enhancedColorMode: ColorControl.EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation,
      currentHue: 180,
      enhancedCurrentHue: 32000,
      currentSaturation: 100,
      currentX: 0,
      currentY: 0,
      colorTemperatureMireds: 500,
    });

    const moveToHueAndSaturationRequest = getMoveToHueAndSaturationRequest(180, 100, 0, false);
    // Back to EnhancedColorMode 0 after the non-enhanced hue command (§ 3.2.7.13).
    await expectCommand(enhancedLight, ColorControl, 'moveToHueAndSaturation', moveToHueAndSaturationRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectEnhancedColorAttributes({
      colorMode: ColorControl.ColorMode.CurrentHueAndCurrentSaturation,
      enhancedColorMode: ColorControl.EnhancedColorMode.CurrentHueAndCurrentSaturation,
      currentHue: 180,
      enhancedCurrentHue: 32000,
      currentSaturation: 100,
      currentX: 0,
      currentY: 0,
      colorTemperatureMireds: 500,
    });

    const enhancedMoveToHueAndSaturationRequest = getEnhancedMoveToHueAndSaturationRequest(32000, 100, 0, false);
    await expectCommand(enhancedLight, ColorControl, 'enhancedMoveToHueAndSaturation', enhancedMoveToHueAndSaturationRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
      expect(data.attributes.enhancedCurrentHue).toBe(32000);
    });
    expectEnhancedColorAttributes({
      colorMode: ColorControl.ColorMode.CurrentHueAndCurrentSaturation,
      enhancedColorMode: ColorControl.EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation,
      currentHue: 180,
      enhancedCurrentHue: 32000,
      currentSaturation: 100,
      currentX: 0,
      currentY: 0,
      colorTemperatureMireds: 500,
    });

    const moveToColorRequest = getMoveToColorRequest(30000, 30000, 0, false);
    await expectCommand(enhancedLight, ColorControl, 'moveToColor', moveToColorRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectEnhancedColorAttributes({
      colorMode: ColorControl.ColorMode.CurrentXAndCurrentY,
      enhancedColorMode: ColorControl.EnhancedColorMode.CurrentXAndCurrentY,
      currentHue: 180,
      enhancedCurrentHue: 32000,
      currentSaturation: 100,
      currentX: 30000,
      currentY: 30000,
      colorTemperatureMireds: 500,
    });

    const moveToColorTemperatureRequest = getMoveToColorTemperatureRequest(250, 0, false);
    await expectCommand(enhancedLight, ColorControl, 'moveToColorTemperature', moveToColorTemperatureRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expectEnhancedColorAttributes({
      colorMode: ColorControl.ColorMode.ColorTemperatureMireds,
      enhancedColorMode: ColorControl.EnhancedColorMode.ColorTemperatureMireds,
      currentHue: 180,
      enhancedCurrentHue: 32000,
      currentSaturation: 100,
      currentX: 30000,
      currentY: 30000,
      colorTemperatureMireds: 250,
    });

    const enhancedMoveHueRequest = getEnhancedMoveHueRequest(ColorControl.MoveMode.Up, 5, false);
    await expectCommand(enhancedLight, ColorControl, 'ColorControl.enhancedMoveHue', enhancedMoveHueRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });

    const enhancedStepHueRequest = getEnhancedStepHueRequest(ColorControl.StepMode.Up, 10, 3, false);
    await expectCommand(enhancedLight, ColorControl, 'ColorControl.enhancedStepHue', enhancedStepHueRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
  });

  test('copies a ColorMode change to EnhancedColorMode', async () => {
    // Matter 1.6.1 Application Cluster § 3.2.7.13: matter.js 0.18.2 copies ColorMode to EnhancedColorMode for its own
    // commands and Matterbridge at startup, so a color mode written straight to the state used to leave it behind.
    const device = new MatterbridgeEndpoint([onOffLight, bridge, powerSource], { id: 'colorModeCopied' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('Color Mode Copied', 'SN-COLORMODECOPIED');
    device.createDefaultPowerSourceWiredClusterServer();
    device.createDefaultOnOffClusterServer(true);
    device.createEnhancedColorControlClusterServer();
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
    const modes = (): [unknown, unknown] => [device.getAttribute(ColorControl, 'colorMode'), device.getAttribute(ColorControl, 'enhancedColorMode')];
    const observed: [ColorControl.ColorMode, unknown][] = [];
    device.subscribeAttribute(ColorControl, 'colorMode', (newValue) => {
      observed.push([newValue, device.getAttribute(ColorControl, 'enhancedColorMode')]);
    });
    // createEnhancedColorControlClusterServer() starts in the enhanced hue mode.
    expect(modes()).toEqual([ColorControl.ColorMode.CurrentHueAndCurrentSaturation, ColorControl.EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation]);

    // setAttribute() copies the color mode that changed before commit so subscribers see both attributes in sync.
    expect(await device.setAttribute(ColorControl, 'colorMode', ColorControl.ColorMode.ColorTemperatureMireds)).toBe(true);
    expect(modes()).toEqual([ColorControl.ColorMode.ColorTemperatureMireds, ColorControl.EnhancedColorMode.ColorTemperatureMireds]);
    expect(observed.at(-1)).toEqual([ColorControl.ColorMode.ColorTemperatureMireds, ColorControl.EnhancedColorMode.ColorTemperatureMireds]);

    // setAttribute() copies CurrentXAndCurrentY before commit as well.
    expect(await device.setAttribute(ColorControl, 'colorMode', ColorControl.ColorMode.CurrentXAndCurrentY)).toBe(true);
    expect(modes()).toEqual([ColorControl.ColorMode.CurrentXAndCurrentY, ColorControl.EnhancedColorMode.CurrentXAndCurrentY]);
    expect(observed.at(-1)).toEqual([ColorControl.ColorMode.CurrentXAndCurrentY, ColorControl.EnhancedColorMode.CurrentXAndCurrentY]);

    // An enhanced hue command that changes ColorMode still keeps the EnhancedColorMode 3 it selected.
    const enhancedMoveToHueRequest = getEnhancedMoveToHueRequest(32000, 0, false);
    await expectCommand(device, ColorControl, 'enhancedMoveToHue', enhancedMoveToHueRequest, (data) => {
      expect(data.cluster).toBe('colorControl');
    });
    expect(modes()).toEqual([ColorControl.ColorMode.CurrentHueAndCurrentSaturation, ColorControl.EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation]);
    expect(observed.at(-1)).toEqual([ColorControl.ColorMode.CurrentHueAndCurrentSaturation, ColorControl.EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation]);

    // A plugin writing ColorMode 0 while in the enhanced hue mode leaves EnhancedColorMode at 3.
    expect(await device.setAttribute(ColorControl, 'colorMode', ColorControl.ColorMode.CurrentHueAndCurrentSaturation)).toBe(true);
    expect(modes()).toEqual([ColorControl.ColorMode.CurrentHueAndCurrentSaturation, ColorControl.EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation]);

    // A color mode reported back unchanged leaves the enhanced hue mode alone.
    expect(await device.updateAttribute(ColorControl, 'colorMode', ColorControl.ColorMode.CurrentHueAndCurrentSaturation)).toBe(false);
    expect(modes()).toEqual([ColorControl.ColorMode.CurrentHueAndCurrentSaturation, ColorControl.EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation]);

    // updateAttribute() copies the color mode that changed too.
    expect(await device.updateAttribute(ColorControl, 'colorMode', ColorControl.ColorMode.ColorTemperatureMireds)).toBe(true);
    expect(modes()).toEqual([ColorControl.ColorMode.ColorTemperatureMireds, ColorControl.EnhancedColorMode.ColorTemperatureMireds]);
    expect(observed.at(-1)).toEqual([ColorControl.ColorMode.ColorTemperatureMireds, ColorControl.EnhancedColorMode.ColorTemperatureMireds]);

    // A color mode copied back from the color temperature mode is in the hue/saturation mode again.
    expect(await device.updateAttribute(ColorControl, 'colorMode', ColorControl.ColorMode.CurrentHueAndCurrentSaturation)).toBe(true);
    expect(modes()).toEqual([ColorControl.ColorMode.CurrentHueAndCurrentSaturation, ColorControl.EnhancedColorMode.CurrentHueAndCurrentSaturation]);
    expect(observed.at(-1)).toEqual([ColorControl.ColorMode.CurrentHueAndCurrentSaturation, ColorControl.EnhancedColorMode.CurrentHueAndCurrentSaturation]);

    // A plugin changing ColorMode to 0 while EnhancedColorMode is already 3 leaves it at 3, as an enhanced hue command does.
    expect(await device.setAttribute(ColorControl, 'colorMode', ColorControl.ColorMode.ColorTemperatureMireds)).toBe(true);
    expect(await device.setAttribute(ColorControl, 'enhancedColorMode', ColorControl.EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation)).toBe(true);
    expect(await device.setAttribute(ColorControl, 'colorMode', ColorControl.ColorMode.CurrentHueAndCurrentSaturation)).toBe(true);
    expect(modes()).toEqual([ColorControl.ColorMode.CurrentHueAndCurrentSaturation, ColorControl.EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation]);
    expect(observed.at(-1)).toEqual([ColorControl.ColorMode.CurrentHueAndCurrentSaturation, ColorControl.EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation]);
  });

  test('should emit the command observable only when matter.js executes the command when the light is off', async () => {
    const device = new MatterbridgeEndpoint([onOffLight, bridge], { id: 'executeIfOffColor' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer('executeIfOffColor', 'SN-executeIfOffColor');
    device.createDefaultOnOffClusterServer(false);
    device.createEnhancedColorControlClusterServer();
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device)).toBeTruthy();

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
    expect(await addBridgedDevice(aggregator, noOnOffCluster)).toBeTruthy();
    await noOnOffCluster.setAttribute(ColorControl, 'colorTemperatureMireds', 200);
    const noClusterEmitted: string[] = [];
    noOnOffCluster.subscribeCommand('ColorControl', 'moveToColorTemperature', () => {
      noClusterEmitted.push('moveToColorTemperature');
    });
    await noOnOffCluster.invokeBehaviorCommand(ColorControl, 'moveToColorTemperature', getMoveToColorTemperatureRequest(300, 0, false));
    expect(noClusterEmitted).toEqual(['moveToColorTemperature']);
    expect(noOnOffCluster.getAttribute(ColorControl, 'colorTemperatureMireds')).toBe(300);
  });

  describe('StartUpColorTemperatureMireds', () => {
    /**
     * Adds a color temperature light with the given initial and startup mireds, then returns the resulting
     * ColorTemperatureMireds and ColorMode once the behavior has initialized.
     *
     * @param {string} id - Unique endpoint id.
     * @param {number} colorTemperatureMireds - The persisted ColorTemperatureMireds the endpoint starts from.
     * @param {number | null} startUpColorTemperatureMireds - The startup value to apply.
     *
     * @returns {Promise<{ mireds: unknown; colorMode: unknown }>} The attributes after initialization.
     */
    const addLight = async (id: string, colorTemperatureMireds: number, startUpColorTemperatureMireds: number | null): Promise<{ mireds: unknown; colorMode: unknown }> => {
      const device = new MatterbridgeEndpoint([colorTemperatureLight, bridge], { id });
      device.createDefaultBridgedDeviceBasicInformationClusterServer(id, `SN-${id}`);
      device.createCtColorControlClusterServer(colorTemperatureMireds, 147, 500, startUpColorTemperatureMireds);
      device.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
      return { mireds: device.getAttribute(ColorControl, 'colorTemperatureMireds'), colorMode: device.getAttribute(ColorControl, 'colorMode') };
    };

    it('applies the startup mireds and switches ColorMode', async () => {
      const { mireds, colorMode } = await addLight('suCtValue', 250, 300);
      expect(mireds).toBe(300);
      expect(colorMode).toBe(ColorControl.ColorMode.ColorTemperatureMireds);
    });

    it('crops the startup mireds to the physical range', async () => {
      expect((await addLight('suCtCropHigh', 250, 4000)).mireds).toBe(500);
      expect((await addLight('suCtCropLow', 250, 1)).mireds).toBe(147);
    });

    it('clamps a restored ColorTemperatureMireds outside the physical range', async () => {
      expect((await addLight('restoredCtHigh', 600, null)).mireds).toBe(500);
      expect((await addLight('restoredCtLow', 100, null)).mireds).toBe(147);
    });

    it('keeps the previous value when null', async () => {
      expect((await addLight('suCtNull', 250, null)).mireds).toBe(250);
    });

    it('leaves ColorTemperatureMireds untouched when the startup value already matches', async () => {
      expect((await addLight('suCtSame', 250, 250)).mireds).toBe(250);
    });

    it('switches ColorMode even when the startup value already matches', async () => {
      const device = new MatterbridgeEndpoint([colorTemperatureLight, bridge], { id: 'suCtSameMode' });
      device.createDefaultBridgedDeviceBasicInformationClusterServer('suCtSameMode', 'SN-suCtSameMode');
      device.behaviors.require(MatterbridgeColorControlServer.with(ColorControl.Feature.HueSaturation, ColorControl.Feature.ColorTemperature), {
        colorMode: ColorControl.ColorMode.CurrentHueAndCurrentSaturation,
        enhancedColorMode: ColorControl.EnhancedColorMode.CurrentHueAndCurrentSaturation,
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
      expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
      expect(device.getAttribute(ColorControl, 'colorTemperatureMireds')).toBe(250);
      expect(device.getAttribute(ColorControl, 'colorMode')).toBe(ColorControl.ColorMode.ColorTemperatureMireds);
      expect(device.getAttribute(ColorControl, 'enhancedColorMode')).toBe(ColorControl.EnhancedColorMode.ColorTemperatureMireds);
    });

    it('does not apply without the ColorTemperature feature', async () => {
      const device = new MatterbridgeEndpoint([bridgedNode, bridge], { id: 'suCtNoFeature' });
      device.createDefaultBridgedDeviceBasicInformationClusterServer('suCtNoFeature', 'SN-suCtNoFeature');
      device.behaviors.require(MatterbridgeColorControlServer.with(ColorControl.Feature.HueSaturation), {
        colorMode: ColorControl.ColorMode.CurrentHueAndCurrentSaturation,
        enhancedColorMode: ColorControl.EnhancedColorMode.CurrentHueAndCurrentSaturation,
        colorCapabilities: { xy: false, hueSaturation: true, colorLoop: false, enhancedHue: false, colorTemperature: false },
        options: { executeIfOff: false },
        numberOfPrimaries: null,
        currentHue: 10,
        currentSaturation: 20,
        remainingTime: 0,
      });
      device.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
      expect(device.getAttribute(ColorControl, 'currentHue')).toBe(10);
    });
  });
});
