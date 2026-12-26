/**
 * @file packages/core/vitest/matterbridgeEndpoint-default.test.ts
 * @description This file contains the tests for the MatterbridgeEndpoint default cluster servers.
 * @author Luca Liguori
 */

/**
 * WARNING!!!
 * The tests in this unit are supposed to run sequentially because they depend on the Matterbridge/Matter state.
 * Is not possible for timing reasons to create and destroy a Matter node each test to keep isolation.
 */

const NAME = 'EndpointDefault';
const MATTER_PORT = 11200;
const MATTER_CREATE_ONLY = true;

import { AirQualityServer } from '@matter/node/behaviors/air-quality';
import { BooleanStateServer } from '@matter/node/behaviors/boolean-state';
import { CarbonDioxideConcentrationMeasurementServer } from '@matter/node/behaviors/carbon-dioxide-concentration-measurement';
import { CarbonMonoxideConcentrationMeasurementServer } from '@matter/node/behaviors/carbon-monoxide-concentration-measurement';
import { ColorControlBehavior, ColorControlServer } from '@matter/node/behaviors/color-control';
import { DescriptorBehavior } from '@matter/node/behaviors/descriptor';
import { FanControlServer } from '@matter/node/behaviors/fan-control';
import { FormaldehydeConcentrationMeasurementServer } from '@matter/node/behaviors/formaldehyde-concentration-measurement';
import { NitrogenDioxideConcentrationMeasurementServer } from '@matter/node/behaviors/nitrogen-dioxide-concentration-measurement';
import { OzoneConcentrationMeasurementServer } from '@matter/node/behaviors/ozone-concentration-measurement';
import { Pm1ConcentrationMeasurementServer } from '@matter/node/behaviors/pm1-concentration-measurement';
import { Pm10ConcentrationMeasurementServer } from '@matter/node/behaviors/pm10-concentration-measurement';
import { Pm25ConcentrationMeasurementServer } from '@matter/node/behaviors/pm25-concentration-measurement';
import { RadonConcentrationMeasurementServer } from '@matter/node/behaviors/radon-concentration-measurement';
import { SoilMeasurementServer } from '@matter/node/behaviors/soil-measurement';
import { TotalVolatileOrganicCompoundsConcentrationMeasurementServer } from '@matter/node/behaviors/total-volatile-organic-compounds-concentration-measurement';
import {
  ActivatedCarbonFilterMonitoring,
  AirQuality,
  BasicInformation,
  BooleanState,
  BooleanStateConfiguration,
  BridgedDeviceBasicInformation,
  ColorControl,
  DeviceEnergyManagement,
  DeviceEnergyManagementMode,
  DoorLock,
  ElectricalEnergyMeasurement,
  ElectricalGridConditions,
  ElectricalPowerMeasurement,
  FanControl,
  FixedLabel,
  FlowMeasurement,
  Groups,
  HepaFilterMonitoring,
  Identify,
  IlluminanceMeasurement,
  LevelControl,
  ModeSelect,
  OccupancySensing,
  OnOff,
  OtaSoftwareUpdateProvider,
  OtaSoftwareUpdateRequestor,
  PowerSource,
  PowerTopology,
  PressureMeasurement,
  PumpConfigurationAndControl,
  RelativeHumidityMeasurement,
  ResourceMonitoring,
  ScenesManagement,
  SmokeCoAlarm,
  SoilMeasurement,
  Switch,
  TemperatureAlarm,
  TemperatureMeasurement,
  Thermostat,
  ThermostatUserInterfaceConfiguration,
  UserLabel,
  ValveConfigurationAndControl,
  WaterTankLevelMonitoring,
  WindowCovering,
} from '@matter/types/clusters';
import { EndpointNumber } from '@matter/types/datatype';
import { Namespace, Status } from '@matter/types/globals';
import { flushAsync } from '@matterbridge/test-utils';
import {
  addBridgedDevice,
  addDevice,
  aggregator,
  createServerNode,
  createTestEnvironment,
  destroyTestEnvironment,
  flushServerNode,
  startServerNode,
  stopServerNode,
} from '@matterbridge/test-utils/vitest/matter';
import { loggerErrorSpy, loggerFatalSpy, loggerLogSpy, loggerWarnSpy, setDebug, setupTest } from '@matterbridge/test-utils/vitest/setup';
import { BLUE, db, er, hk, LogLevel, or } from 'node-ansi-logger';

import { MatterbridgeOccupancySensingServer } from '../src/behaviors/occupancySensingServer.js';
import {
  airPurifier,
  airQualitySensor,
  bridgedNode,
  contactSensor,
  doorLock,
  electricalSensor,
  fan,
  flowSensor,
  genericSwitch,
  humiditySensor,
  lightSensor,
  modeSelect,
  occupancySensor,
  onOffLight,
  powerSource,
  pressureSensor,
  pump,
  rainSensor,
  smokeCoAlarm,
  soilSensor,
  temperatureSensor,
  thermostat,
  waterFreezeDetector,
  waterLeakDetector,
  waterValve,
  windowCovering,
} from '../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../src/matterbridgeEndpoint.js';
import {
  capitalizeFirstLetter,
  featuresFor,
  getBehaviourTypeFromClusterClientId,
  getBehaviourTypeFromClusterServerId,
  getBehaviourTypesFromClusterClientIds,
  lowercaseFirstLetter,
  updateAttribute,
} from '../src/matterbridgeEndpointHelpers.js';

// Setup the test environment
await setupTest(NAME, false);

describe('Matterbridge ' + NAME, () => {
  beforeAll(async () => {
    // Setup the Matter test environment
    await createTestEnvironment();

    // Create the server node and aggregator
    await createServerNode(MATTER_PORT);

    // Start the server node if not in create-only mode
    if (!MATTER_CREATE_ONLY) await startServerNode();
  }, 30000);

  beforeEach(() => {
    // Clear all mocks
    vi.clearAllMocks();
  });

  afterEach(() => {
    expect(loggerWarnSpy).not.toHaveBeenCalled();
    expect(loggerErrorSpy).not.toHaveBeenCalled();
    expect(loggerFatalSpy).not.toHaveBeenCalled();
  });

  afterAll(async () => {
    // Stop or flush the server node depending on the create-only mode
    if (MATTER_CREATE_ONLY) await flushServerNode();
    else await stopServerNode();

    // Destroy the Matter test environment
    await destroyTestEnvironment();

    // Restore all mocks
    vi.restoreAllMocks();
  }, 30000);

  async function add(device: MatterbridgeEndpoint): Promise<void> {
    expect(device).toBeDefined();
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device)).toBe(true);
  }

  function thermostatOptions(id: string, create: (device: MatterbridgeEndpoint) => void): ReturnType<MatterbridgeEndpoint['getClusterServerOptions']> {
    const device = new MatterbridgeEndpoint(thermostat, { id });
    create(device);
    return device.getClusterServerOptions(Thermostat.id);
  }

  test('capitalizeFirstLetter', () => {
    const result = capitalizeFirstLetter('hello');
    expect(result).toBe('Hello');
    expect(capitalizeFirstLetter(null as any)).toBe(null);
  });

  test('lowercaseFirstLetter', () => {
    const result = lowercaseFirstLetter('Hello');
    expect(result).toBe('hello');
    expect(lowercaseFirstLetter(null as any)).toBe(null);
  });

  test('getBehaviourTypeFromClusterServerId', () => {
    expect(getBehaviourTypeFromClusterServerId(PowerSource.id)?.id).toBe('powerSource');
    expect(getBehaviourTypeFromClusterServerId(UserLabel.id)?.id).toBe('userLabel');
    expect(getBehaviourTypeFromClusterServerId(FixedLabel.id)?.id).toBe('fixedLabel');
    expect(getBehaviourTypeFromClusterServerId(BasicInformation.id)?.id).toBe('basicInformation');
    expect(getBehaviourTypeFromClusterServerId(BridgedDeviceBasicInformation.id)?.id).toBe('bridgedDeviceBasicInformation');
    expect(getBehaviourTypeFromClusterServerId(DeviceEnergyManagement.id)?.id).toBe('deviceEnergyManagement');
    expect(getBehaviourTypeFromClusterServerId(DeviceEnergyManagementMode.id)?.id).toBe('deviceEnergyManagementMode');
    expect(getBehaviourTypeFromClusterServerId(HepaFilterMonitoring.id)?.id).toBe('hepaFilterMonitoring');
    expect(getBehaviourTypeFromClusterServerId(ActivatedCarbonFilterMonitoring.id)?.id).toBe('activatedCarbonFilterMonitoring');
    expect(getBehaviourTypeFromClusterServerId(WaterTankLevelMonitoring.id)?.id).toBe('waterTankLevelMonitoring');
    expect(getBehaviourTypeFromClusterServerId(TemperatureAlarm.id)?.id).toBe('temperatureAlarm');
  });

  test('getBehaviourTypesFromClusterClientIds', () => {
    const clusterIds = [
      Identify.id,
      Groups.id,
      OnOff.id,
      LevelControl.id,
      ColorControl.id,
      OccupancySensing.id,
      ScenesManagement.id,
      DoorLock.id,
      ElectricalGridConditions.id,
      FanControl.id,
      FlowMeasurement.id,
      IlluminanceMeasurement.id,
      OtaSoftwareUpdateProvider.id,
      OtaSoftwareUpdateRequestor.id,
      PressureMeasurement.id,
      PumpConfigurationAndControl.id,
      RelativeHumidityMeasurement.id,
      TemperatureMeasurement.id,
      Thermostat.id,
      WindowCovering.id,
    ];
    const result = getBehaviourTypesFromClusterClientIds(clusterIds);
    expect(result).toHaveLength(20);
    expect(result.map((b) => (b as any).cluster?.id)).toEqual(clusterIds);
    expect(getBehaviourTypesFromClusterClientIds([0xffff as any])).toEqual([]);
  });

  test('getBehaviourTypeFromClusterClientId', () => {
    expect((getBehaviourTypeFromClusterClientId(Identify.id) as any)?.cluster?.id).toBe(Identify.id);
    expect((getBehaviourTypeFromClusterClientId(Groups.id) as any)?.cluster?.id).toBe(Groups.id);
    expect((getBehaviourTypeFromClusterClientId(OnOff.id) as any)?.cluster?.id).toBe(OnOff.id);
    expect((getBehaviourTypeFromClusterClientId(LevelControl.id) as any)?.cluster?.id).toBe(LevelControl.id);
    expect((getBehaviourTypeFromClusterClientId(ColorControl.id) as any)?.cluster?.id).toBe(ColorControl.id);
    expect((getBehaviourTypeFromClusterClientId(OccupancySensing.id) as any)?.cluster?.id).toBe(OccupancySensing.id);
    expect((getBehaviourTypeFromClusterClientId(ScenesManagement.id) as any)?.cluster?.id).toBe(ScenesManagement.id);
    expect((getBehaviourTypeFromClusterClientId(DoorLock.id) as any)?.cluster?.id).toBe(DoorLock.id);
    expect((getBehaviourTypeFromClusterClientId(ElectricalGridConditions.id) as any)?.cluster?.id).toBe(ElectricalGridConditions.id);
    expect((getBehaviourTypeFromClusterClientId(FanControl.id) as any)?.cluster?.id).toBe(FanControl.id);
    expect((getBehaviourTypeFromClusterClientId(FlowMeasurement.id) as any)?.cluster?.id).toBe(FlowMeasurement.id);
    expect((getBehaviourTypeFromClusterClientId(IlluminanceMeasurement.id) as any)?.cluster?.id).toBe(IlluminanceMeasurement.id);
    expect((getBehaviourTypeFromClusterClientId(OtaSoftwareUpdateProvider.id) as any)?.cluster?.id).toBe(OtaSoftwareUpdateProvider.id);
    expect((getBehaviourTypeFromClusterClientId(OtaSoftwareUpdateRequestor.id) as any)?.cluster?.id).toBe(OtaSoftwareUpdateRequestor.id);
    expect((getBehaviourTypeFromClusterClientId(PressureMeasurement.id) as any)?.cluster?.id).toBe(PressureMeasurement.id);
    expect((getBehaviourTypeFromClusterClientId(PumpConfigurationAndControl.id) as any)?.cluster?.id).toBe(PumpConfigurationAndControl.id);
    expect((getBehaviourTypeFromClusterClientId(RelativeHumidityMeasurement.id) as any)?.cluster?.id).toBe(RelativeHumidityMeasurement.id);
    expect((getBehaviourTypeFromClusterClientId(TemperatureMeasurement.id) as any)?.cluster?.id).toBe(TemperatureMeasurement.id);
    expect((getBehaviourTypeFromClusterClientId(Thermostat.id) as any)?.cluster?.id).toBe(Thermostat.id);
    expect((getBehaviourTypeFromClusterClientId(WindowCovering.id) as any)?.cluster?.id).toBe(WindowCovering.id);
    expect(getBehaviourTypeFromClusterClientId(0xffff as any)).toBeUndefined();
  });

  test('createDefaultIdentifyServer', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLight8', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    expect(device.hasAttributeServer(Identify, 'identifyTime')).toBe(true);
    expect(device.hasAttributeServer(Identify, 'identifyType')).toBe(true);

    await add(device);
  });

  test('createDefaultBasicInformationClusterServer', async () => {
    const productLabel = `Matterbridge ${'P'.repeat(70)}`;
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLight9', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    device.createDefaultBasicInformationClusterServer('OnOffLight', '1234', 0xfff1, 'Matterbridge', 0x8000, 'Light', 1.5, '', 1.5, '', productLabel, 'http://matterbridge.io', 1.5);
    expect(device.hasClusterServer(BasicInformation)).toBe(false);
    expect(device.hasClusterServer(BridgedDeviceBasicInformation)).toBe(false);
    expect(device.softwareVersion).toBe(1.5);
    expect(device.softwareVersionString).toBe('');
    expect(device.hardwareVersion).toBe(1.5);
    expect(device.hardwareVersionString).toBe('');
    expect(device.productLabel).toBe(productLabel);
    expect(device.productUrl).toBe('http://matterbridge.io');
    expect(device.configurationVersion).toBe(1.5);

    // Not bridged: the BasicInformation values are not valid for the BridgedDeviceBasicInformation cluster
    device.addRequiredClusterServers();
    expect(await addDevice(aggregator, device)).toBe(true);
  });

  test('createDefaultBridgedDeviceBasicInformationClusterServer', async () => {
    const productLabel = `Matterbridge ${'P'.repeat(70)}`;
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLight11', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    device.createDefaultBridgedDeviceBasicInformationClusterServer(
      'OnOffLight',
      '1234',
      0xfff1,
      'Matterbridge',
      'Light',
      1.5,
      '',
      1.5,
      '',
      productLabel,
      'http://matterbridge.io/device',
      1.5,
    );
    expect(device.hasClusterServer(BasicInformation)).toBe(false);
    expect(device.hasClusterServer(BridgedDeviceBasicInformation)).toBe(true);
    expect(device.productId).toBeUndefined();
    expect(device.softwareVersion).toBe(1.5);
    expect(device.softwareVersionString).toBe('');
    expect(device.hardwareVersion).toBe(1.5);
    expect(device.hardwareVersionString).toBe('');
    expect(device.productLabel).toBe(productLabel);
    expect(device.productUrl).toBe('http://matterbridge.io/device');
    expect(device.configurationVersion).toBe(1.5);

    await add(device);
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'softwareVersion')).toBe(1);
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'softwareVersionString')).toBe('1.0.0');
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'hardwareVersion')).toBe(1);
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'hardwareVersionString')).toBe('1.0.0');
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'productLabel')).toBe('P'.repeat(64));
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'productUrl')).toBe('https://matterbridge.io');
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'configurationVersion')).toBe(1);
    // ProductId has describedConform on BridgedDeviceBasicInformation since Matter 1.4: omitted here since not passed to createDefaultBridgedDeviceBasicInformationClusterServer().
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'productId')).toBeUndefined();
  });

  test('should limit the bridged device strings to their UTF-8 byte length when they have multibyte characters', async () => {
    const deviceName = '거실 화장실 온습도 센서'; // 13 characters, 33 bytes
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLight11-utf8' });
    device.createDefaultBridgedDeviceBasicInformationClusterServer(
      deviceName,
      '가'.repeat(11),
      0xfff1,
      '나'.repeat(11),
      '다'.repeat(11),
      1,
      '마'.repeat(22), // 66 bytes
      1,
      '바'.repeat(22), // 66 bytes
      '라'.repeat(22),
      'https://matterbridge.io/' + '사'.repeat(80), // 264 bytes
    );
    expect(device.deviceName).toBe(deviceName);

    await add(device);
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'nodeLabel')).toBe('거실 화장실 온습도 센');
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'serialNumber')).toBe('가'.repeat(10));
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'vendorName')).toBe('나'.repeat(10));
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'productName')).toBe('다'.repeat(10));
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'softwareVersionString')).toBe('1.0.0');
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'hardwareVersionString')).toBe('1.0.0');
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'productLabel')).toBe('라'.repeat(21));
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'productUrl')).toBe('https://matterbridge.io');
  });

  test('createDefaultBridgedDeviceBasicInformationClusterServer with a valid productId', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, {
      id: 'OnOffLight11-productId',
      tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }],
    });
    expect(device).toBeDefined();
    device.createDefaultBridgedDeviceBasicInformationClusterServer(
      'OnOffLight',
      '1234',
      0xfff1,
      'Matterbridge',
      'Light',
      1,
      '1.0.0',
      1,
      '1.0.0',
      'Light',
      'https://matterbridge.io',
      1,
      0x8000,
    );
    expect(device.productId).toBe(0x8000);

    await add(device);
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'productId')).toBe(0x8000);
  });

  test('createDefaultBridgedDeviceBasicInformationClusterServer with an out of range productId', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, {
      id: 'OnOffLight11-invalidProductId',
      tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }],
    });
    expect(device).toBeDefined();
    device.createDefaultBridgedDeviceBasicInformationClusterServer(
      'OnOffLight',
      '1234',
      0xfff1,
      'Matterbridge',
      'Light',
      1,
      '1.0.0',
      1,
      '1.0.0',
      'Light',
      'https://matterbridge.io',
      1,
      0x10000,
    );
    expect(device.productId).toBe(0x10000);

    await add(device);
    expect(device.getAttribute(BridgedDeviceBasicInformation.id, 'productId')).toBeUndefined();
  });

  test('createDefaultGroupsServer', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLight12', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    device.createDefaultGroupsClusterServer();
    expect(device.hasClusterServer(Groups)).toBe(true);

    await add(device);
  });

  test('createDefaultScenesClusterServer', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLight13', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    device.createDefaultScenesManagementClusterServer();
    expect(device.hasClusterServer(ScenesManagement)).toBe(true);

    await add(device);

    /*
    device.addRequiredClusterServers();
    expect(await matterbridge.aggregatorNode?.add(device)).toBeDefined();
    expect(device.lifecycle.isReady).toBeTruthy();
    expect(device.construction.status).toBe(Lifecycle.Status.Active);
    */
  });

  test('createDefaultOnOffClusterServer', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLight14', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    device.createDefaultOnOffClusterServer();
    expect(device.hasAttributeServer(OnOff, 'onOff')).toBe(true);
    expect(device.hasAttributeServer(OnOff, 'startUpOnOff')).toBe(true);

    // Exercise with empty list
    device.createDefaultBindingClusterServer();

    await add(device);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createOnOffClusterServer', async () => {
    const device = new MatterbridgeEndpoint(bridgedNode, { id: 'OnOffLight15', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    device.createOnOffClusterServer();
    expect(device.hasAttributeServer(OnOff, 'onOff')).toBe(true);
    expect(device.hasAttributeServer(OnOff, 'startUpOnOff')).toBe(false);

    await add(device);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDeadFrontOnOffClusterServer', async () => {
    const device = new MatterbridgeEndpoint(bridgedNode, { id: 'OnOffLight16', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    device.createDeadFrontOnOffClusterServer();
    expect(device.hasAttributeServer(OnOff, 'onOff')).toBe(true);
    expect(device.hasAttributeServer(OnOff, 'startUpOnOff')).toBe(false);

    await add(device);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultLevelControlServer', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLight17', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    device.createDefaultLevelControlClusterServer();
    expect(device.hasAttributeServer(LevelControl, 'currentLevel')).toBe(true);
    expect(device.hasAttributeServer(LevelControl, 'startUpCurrentLevel')).toBe(true);

    await add(device);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultColorControlClusterServer', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'DefaultLight', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultGroupsClusterServer();
    device.createDefaultOnOffClusterServer();
    device.createDefaultLevelControlClusterServer();
    device.createDefaultColorControlClusterServer(400);
    expect(device.hasAttributeServer(ColorControl, 'colorMode')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'enhancedColorMode')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentX')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentY')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentHue')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'enhancedCurrentHue')).toBe(false);
    expect(device.hasAttributeServer(ColorControl, 'currentSaturation')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'colorTemperatureMireds')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'startUpColorTemperatureMireds')).toBe(true);
    expect(device.behaviors.optionsFor(ColorControlBehavior)).toHaveProperty('currentX');
    expect((device.behaviors.optionsFor(ColorControlBehavior) as Record<string, boolean | number | bigint | string | object | null>).currentX).toBe(400);

    const options = device.getClusterServerOptions(ColorControl);
    if (options) options.currentX = 500;

    await updateAttribute(device, 'ColorControl', 'colorTemperatureMireds', 310);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`updateAttribute ${hk}colorControl.colorTemperatureMireds${er} error: Endpoint`));

    await add(device);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);

    loggerLogSpy.mockClear();
    await device.configureColorControlMode(ColorControl.ColorMode.ColorTemperatureMireds);
    await device.setAttribute(ColorControl.id, 'colorTemperatureMireds', 360, device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.INFO,
      expect.stringContaining(`${db}Set endpoint ${or}${device.id}${db}:${or}${device.number}${db} attribute ${hk}ColorControl${db}.${hk}colorTemperatureMireds${db}`),
    );
    expect(device.getAttribute(ColorControl.id, 'colorTemperatureMireds')).toBe(360);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);

    loggerLogSpy.mockClear();
    await updateAttribute(device, ColorControlServer, 'colorTemperatureMireds', 350, device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.INFO,
      expect.stringContaining(`${db}Update endpoint ${or}${device.id}${db}:${or}${device.number}${db} attribute ${hk}ColorControl${db}.${hk}colorTemperatureMireds${db}`),
    );
    expect(device.getAttribute(ColorControl.id, 'colorTemperatureMireds')).toBe(350);

    loggerLogSpy.mockClear();
    await updateAttribute(device, ColorControlServer, 'colorTemperatureMireds', 350, device.log);
    expect(loggerLogSpy).not.toHaveBeenCalled();
    expect(device.getAttribute(ColorControl.id, 'colorTemperatureMireds')).toBe(350);

    await updateAttribute(device, ColorControl, 'colorTemperatureMireds', 340);
    expect(device.getAttribute(ColorControl.id, 'colorTemperatureMireds')).toBe(340);
    await updateAttribute(device, ColorControl.id, 'colorTemperatureMireds', 330);
    expect(device.getAttribute(ColorControl.id, 'colorTemperatureMireds')).toBe(330);
    await updateAttribute(device, 'ColorControl', 'colorTemperatureMireds', 320);
    expect(device.getAttribute(ColorControl.id, 'colorTemperatureMireds')).toBe(320);
    await updateAttribute(device, 'colorControl', 'colorTemperatureMireds', 310);
    expect(device.getAttribute(ColorControl.id, 'colorTemperatureMireds')).toBe(310);
    await updateAttribute(device, 'color', 'colorTemperatureMireds', 310);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`updateAttribute ${hk}colorTemperatureMireds${er} error: cluster not found`));
    await updateAttribute(device, 'colorControl', 'colorTemperature', 310);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`updateAttribute error: Attribute ${hk}colorTemperature${er} not found on cluster`));

    const colorCapabilities = device.getAttribute(ColorControl.id, 'colorCapabilities') as {
      hueSaturation: boolean;
      enhancedHue: boolean;
      colorLoop: boolean;
      xy: boolean;
      colorTemperature: boolean;
    };
    expect(await device.updateAttribute('colorControl', 'colorCapabilities', colorCapabilities)).toBe(false);
    colorCapabilities.colorTemperature = false;
    expect(await device.updateAttribute('colorControl', 'colorCapabilities', colorCapabilities)).toBe(true);

    loggerLogSpy.mockClear();
    const newColorCapabilities = { ...colorCapabilities, hueSaturation: !colorCapabilities.hueSaturation };
    expect(await device.updateAttribute('colorControl', 'colorCapabilities', newColorCapabilities, device.log)).toBe(true);
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.INFO,
      expect.stringContaining(`${db}Update endpoint ${or}${device.id}${db}:${or}${device.number}${db} attribute ${hk}ColorControl${db}.${hk}colorCapabilities${db}`),
    );

    await device.configureColorControlMode(ColorControl.ColorMode.CurrentHueAndCurrentSaturation);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);

    await device.configureColorControlMode(ColorControl.ColorMode.CurrentXAndCurrentY);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);

    expect(device.hasAttributeServer(ColorControl, 'colorMode')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentX')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentY')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentHue')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentSaturation')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'colorTemperatureMireds')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'startUpColorTemperatureMireds')).toBe(true);
    expect(device.getAttribute(ColorControl.id, 'currentX')).toBe(500);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
    // Errors logged on purpose by this test
    expect(loggerErrorSpy).toHaveBeenCalledTimes(3);
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining(
        `updateAttribute ${hk}colorControl.colorTemperatureMireds${er} error: Endpoint ${or}DefaultLight${er}:${or}undefined${er} is in the ${BLUE}inactive${er} state`,
      ),
    );
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining(`updateAttribute ${hk}colorTemperatureMireds${er} error: cluster not found on endpoint ${or}DefaultLight${er}`),
    );
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining(`updateAttribute error: Attribute ${hk}colorTemperature${er} not found on cluster 0x0300:colorControl on endpoint ${or}DefaultLight${er}`),
    );
    loggerErrorSpy.mockClear();
  });

  test('createEnhancedColorControlClusterServer', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'EnhancedLight' });
    expect(device).toBeDefined();
    device.createEnhancedColorControlClusterServer();
    device.addRequiredClusterServers();
    expect(device.hasAttributeServer(ColorControl, 'colorMode')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'enhancedColorMode')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentX')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentY')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentHue')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'enhancedCurrentHue')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentSaturation')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'colorTemperatureMireds')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'startUpColorTemperatureMireds')).toBe(true);

    await add(device);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);

    await device.configureEnhancedColorControlMode(ColorControl.EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);

    await device.configureEnhancedColorControlMode(ColorControl.EnhancedColorMode.CurrentHueAndCurrentSaturation);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);

    await device.configureEnhancedColorControlMode(ColorControl.EnhancedColorMode.CurrentXAndCurrentY);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);

    await device.configureEnhancedColorControlMode(ColorControl.EnhancedColorMode.ColorTemperatureMireds);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);
  });

  test('createXyColorControlClusterServer', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'XYLight' });
    expect(device).toBeDefined();
    device.createXyColorControlClusterServer();
    device.addRequiredClusterServers();
    expect(device.hasAttributeServer(ColorControl, 'colorMode')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentX')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentY')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentHue')).toBe(false);
    expect(device.hasAttributeServer(ColorControl, 'currentSaturation')).toBe(false);
    expect(device.hasAttributeServer(ColorControl, 'colorTemperatureMireds')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'startUpColorTemperatureMireds')).toBe(true);

    await add(device);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createHsColorControlClusterServer', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'HSLight' });
    expect(device).toBeDefined();
    device.createHsColorControlClusterServer();
    device.addRequiredClusterServers();
    expect(device.hasAttributeServer(ColorControl, 'colorMode')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentX')).toBe(false);
    expect(device.hasAttributeServer(ColorControl, 'currentY')).toBe(false);
    expect(device.hasAttributeServer(ColorControl, 'currentHue')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentSaturation')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'colorTemperatureMireds')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'startUpColorTemperatureMireds')).toBe(true);

    await add(device);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createCtColorControlClusterServer', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'CTLight' });
    expect(device).toBeDefined();
    device.createCtColorControlClusterServer();
    device.addRequiredClusterServers(); //
    expect(device.hasAttributeServer(ColorControl, 'colorMode')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'currentX')).toBe(false);
    expect(device.hasAttributeServer(ColorControl, 'currentY')).toBe(false);
    expect(device.hasAttributeServer(ColorControl, 'currentHue')).toBe(false);
    expect(device.hasAttributeServer(ColorControl, 'currentSaturation')).toBe(false);
    expect(device.hasAttributeServer(ColorControl, 'colorTemperatureMireds')).toBe(true);
    expect(device.hasAttributeServer(ColorControl, 'startUpColorTemperatureMireds')).toBe(true);

    await add(device);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultWindowCoveringClusterServer', async () => {
    const device = new MatterbridgeEndpoint(windowCovering, { id: 'LiftScreen' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultWindowCoveringClusterServer();
    expect(device.hasAttributeServer('WindowCovering', 'type')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'operationalStatus')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'mode')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'targetPositionLiftPercent100ths')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'currentPositionLiftPercent100ths')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'targetPositionTiltPercent100ths')).toBe(false);
    expect(device.hasAttributeServer('WindowCovering', 'currentPositionTiltPercent100ths')).toBe(false);

    await add(device);

    await device.setWindowCoveringTargetAsCurrentAndStopped();
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Set WindowCovering currentPositionLiftPercent100ths and targetPositionLiftPercent100ths to 0 and operationalStatus to Stopped.`),
    );
    expect(device.getAttribute(WindowCovering.id, 'targetPositionLiftPercent100ths')).toBe(device.getAttribute(WindowCovering.id, 'currentPositionLiftPercent100ths'));
    expect(device.getWindowCoveringStatus()).toBe(WindowCovering.MovementStatus.Stopped);
    await device.setWindowCoveringCurrentTargetStatus(50, 50, WindowCovering.MovementStatus.Closing);
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Set WindowCovering currentPositionLiftPercent100ths: 50, targetPositionLiftPercent100ths: 50 and operationalStatus: 2.`),
    );
    expect(device.getWindowCoveringStatus()).toBe(WindowCovering.MovementStatus.Closing);
    await device.setWindowCoveringStatus(WindowCovering.MovementStatus.Opening);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining(`Set WindowCovering operationalStatus: 1`));
    expect(device.getWindowCoveringStatus()).toBe(WindowCovering.MovementStatus.Opening);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining(`Get WindowCovering operationalStatus: 1`));
    await device.setWindowCoveringTargetAndCurrentPosition(50);
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Set WindowCovering currentPositionLiftPercent100ths: 50 and targetPositionLiftPercent100ths: 50.`),
    );
    expect(device.getAttribute(WindowCovering.id, 'targetPositionLiftPercent100ths')).toBe(50);
    expect(device.getAttribute(WindowCovering.id, 'currentPositionLiftPercent100ths')).toBe(50);
    // Return undefined when the operationalStatus is not a valid object.
    // oxlint-disable-next-line unicorn/no-useless-undefined
    const getAttributeSpy = vi.spyOn(device, 'getAttribute').mockReturnValueOnce(undefined);
    expect(device.getWindowCoveringStatus()).toBe(undefined);
    getAttributeSpy.mockRestore();
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultLiftTiltWindowCoveringClusterServer', async () => {
    const device = new MatterbridgeEndpoint(windowCovering, { id: 'TiltScreen' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultLiftTiltWindowCoveringClusterServer();
    expect(device.hasAttributeServer('WindowCovering', 'type')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'operationalStatus')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'mode')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'targetPositionLiftPercent100ths')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'currentPositionLiftPercent100ths')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'targetPositionTiltPercent100ths')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'currentPositionTiltPercent100ths')).toBe(true);

    await add(device);

    await device.setWindowCoveringTargetAsCurrentAndStopped();
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Set WindowCovering currentPositionTiltPercent100ths and targetPositionTiltPercent100ths to 0 and operationalStatus to Stopped.`),
    );
    expect(device.getAttribute(WindowCovering.id, 'targetPositionTiltPercent100ths')).toBe(device.getAttribute(WindowCovering.id, 'currentPositionTiltPercent100ths'));
    expect(device.getWindowCoveringStatus()).toBe(WindowCovering.MovementStatus.Stopped);
    await device.setWindowCoveringCurrentTargetStatus(50, 50, WindowCovering.MovementStatus.Closing);
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Set WindowCovering currentPositionLiftPercent100ths: 50, targetPositionLiftPercent100ths: 50 and operationalStatus: 2.`),
    );
    expect(device.getWindowCoveringStatus()).toBe(WindowCovering.MovementStatus.Closing);
    await device.setWindowCoveringStatus(WindowCovering.MovementStatus.Opening);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining(`Set WindowCovering operationalStatus: 1`));
    expect(device.getWindowCoveringStatus()).toBe(WindowCovering.MovementStatus.Opening);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining(`Get WindowCovering operationalStatus: 1`));
    await device.setWindowCoveringTargetAndCurrentPosition(50, 50);
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Set WindowCovering currentPositionLiftPercent100ths: 50 and targetPositionLiftPercent100ths: 50.`),
    );
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Set WindowCovering currentPositionTiltPercent100ths: 50 and targetPositionTiltPercent100ths: 50.`),
    );
    expect(device.getAttribute(WindowCovering.id, 'targetPositionLiftPercent100ths')).toBe(50);
    expect(device.getAttribute(WindowCovering.id, 'currentPositionLiftPercent100ths')).toBe(50);
    expect(device.getAttribute(WindowCovering.id, 'targetPositionTiltPercent100ths')).toBe(50);
    expect(device.getAttribute(WindowCovering.id, 'currentPositionTiltPercent100ths')).toBe(50);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultTiltWindowCoveringClusterServer', async () => {
    const device = new MatterbridgeEndpoint(windowCovering, { id: 'TiltOnlyScreen' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultTiltWindowCoveringClusterServer();
    expect(device.hasAttributeServer('WindowCovering', 'type')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'operationalStatus')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'mode')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'targetPositionLiftPercent100ths')).toBe(false);
    expect(device.hasAttributeServer('WindowCovering', 'currentPositionLiftPercent100ths')).toBe(false);
    expect(device.hasAttributeServer('WindowCovering', 'targetPositionTiltPercent100ths')).toBe(true);
    expect(device.hasAttributeServer('WindowCovering', 'currentPositionTiltPercent100ths')).toBe(true);

    await add(device);

    expect(device.getAttribute(WindowCovering.id, 'type')).toBe(WindowCovering.WindowCoveringType.TiltBlindTiltOnly);
    expect(device.getAttribute(WindowCovering.id, 'endProductType')).toBe(WindowCovering.EndProductType.TiltOnlyInteriorBlind);
    expect(device.getAttribute(WindowCovering.id, 'targetPositionTiltPercent100ths')).toBe(0);
    expect(device.getAttribute(WindowCovering.id, 'currentPositionTiltPercent100ths')).toBe(0);
    expect(device.getAttribute(WindowCovering.id, 'operationalStatus')).toEqual({
      global: WindowCovering.MovementStatus.Stopped,
      tilt: WindowCovering.MovementStatus.Stopped,
    });

    await device.setAttribute(WindowCovering, 'currentPositionTiltPercent100ths', 50, device.log);
    await device.setAttribute(WindowCovering, 'targetPositionTiltPercent100ths', 50, device.log);
    expect(device.getAttribute(WindowCovering.id, 'targetPositionTiltPercent100ths')).toBe(50);
    expect(device.getAttribute(WindowCovering.id, 'currentPositionTiltPercent100ths')).toBe(50);

    await device.setWindowCoveringStatus(WindowCovering.MovementStatus.Closing);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining(`Set WindowCovering operationalStatus: 2`));
    expect(device.getWindowCoveringStatus()).toBe(WindowCovering.MovementStatus.Closing);

    await device.setWindowCoveringTargetAsCurrentAndStopped();
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Set WindowCovering currentPositionTiltPercent100ths and targetPositionTiltPercent100ths to 50 and operationalStatus to Stopped.`),
    );
    expect(device.getAttribute(WindowCovering.id, 'targetPositionTiltPercent100ths')).toBe(device.getAttribute(WindowCovering.id, 'currentPositionTiltPercent100ths'));
    expect(device.getAttribute(WindowCovering.id, 'operationalStatus')).toEqual({
      global: WindowCovering.MovementStatus.Stopped,
      tilt: WindowCovering.MovementStatus.Stopped,
    });
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultWindowCoveringClusterServer, createDefaultLiftTiltWindowCoveringClusterServer and createDefaultTiltWindowCoveringClusterServer with a null initial position', async () => {
    const liftDevice = new MatterbridgeEndpoint(windowCovering, { id: 'LiftScreenNull' });
    liftDevice.createDefaultWindowCoveringClusterServer(null);
    await add(liftDevice);
    expect(liftDevice.getAttribute(WindowCovering.id, 'targetPositionLiftPercent100ths')).toBeNull();
    expect(liftDevice.getAttribute(WindowCovering.id, 'currentPositionLiftPercent100ths')).toBeNull();
    expect(liftDevice.getAttribute(WindowCovering.id, 'currentPositionLiftPercentage')).toBeNull();

    const liftTiltDevice = new MatterbridgeEndpoint(windowCovering, { id: 'TiltScreenNull' });
    liftTiltDevice.createDefaultLiftTiltWindowCoveringClusterServer(null, null);
    await add(liftTiltDevice);
    expect(liftTiltDevice.getAttribute(WindowCovering.id, 'targetPositionLiftPercent100ths')).toBeNull();
    expect(liftTiltDevice.getAttribute(WindowCovering.id, 'currentPositionLiftPercent100ths')).toBeNull();
    expect(liftTiltDevice.getAttribute(WindowCovering.id, 'currentPositionLiftPercentage')).toBeNull();
    expect(liftTiltDevice.getAttribute(WindowCovering.id, 'targetPositionTiltPercent100ths')).toBeNull();
    expect(liftTiltDevice.getAttribute(WindowCovering.id, 'currentPositionTiltPercent100ths')).toBeNull();
    expect(liftTiltDevice.getAttribute(WindowCovering.id, 'currentPositionTiltPercentage')).toBeNull();

    const tiltDevice = new MatterbridgeEndpoint(windowCovering, { id: 'TiltOnlyScreenNull' });
    tiltDevice.createDefaultTiltWindowCoveringClusterServer(null);
    await add(tiltDevice);
    expect(tiltDevice.getAttribute(WindowCovering.id, 'targetPositionTiltPercent100ths')).toBeNull();
    expect(tiltDevice.getAttribute(WindowCovering.id, 'currentPositionTiltPercent100ths')).toBeNull();
    expect(tiltDevice.getAttribute(WindowCovering.id, 'currentPositionTiltPercentage')).toBeNull();
  });

  test('createDefaultThermostatClusterServer', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoAuto' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultThermostatClusterServer();
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'outdoorTemperature')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'systemMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedHeatingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedCoolingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(false);
    expect(device.hasAttributeServer(ThermostatUserInterfaceConfiguration.id, 'temperatureDisplayMode')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: true,
      cooling: true,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: false,
      presets: false,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Auto);
    expect(device.getAttribute(Thermostat.id, 'acceptedCommandList')).toEqual([0]);
    expect(device.getAttribute(Thermostat.id, 'generatedCommandList')).toEqual([]);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('Thermostat occupiedCoolingSetpoint below MinCoolSetpointLimit should error', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoAutoConstraint' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultThermostatClusterServer();
    await add(device);

    // Default minCoolSetpointLimit is 0°C => 0 in Matter format (°C * 100)
    await expect(device.setAttribute(Thermostat.id, 'occupiedCoolingSetpoint', -100)).rejects.toThrow(/Constraint/i);
  });

  test('createDefaultThermostatClusterServer mutable with occupancy and outdoorTemperature', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoAutoMutableOccupancyOutdoor' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultThermostatClusterServer(22, 20, 24, 1, 0, 49, 1, 50, 18, 26, true, 20);
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'outdoorTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'systemMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(true);
    expect(device.hasAttributeServer(ThermostatUserInterfaceConfiguration.id, 'temperatureDisplayMode')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: true,
      cooling: true,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: true,
      presets: false,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Auto);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultThermostatClusterServer mutable with occupancy', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoAutoMutableOccupancy' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultThermostatClusterServer(22, 20, 24, 1, 0, 49, 1, 50, 18, 26, true);
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'outdoorTemperature')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'systemMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(true);
    expect(device.hasAttributeServer(ThermostatUserInterfaceConfiguration.id, 'temperatureDisplayMode')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: true,
      cooling: true,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: true,
      presets: false,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Auto);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultThermostatClusterServer mutable with outdoorTemperature', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoAutoMutableOutdoor' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultThermostatClusterServer(22, 20, 24, 1, 0, 49, 1, 50, undefined, undefined, undefined, 20);
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'outdoorTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'systemMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedHeatingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedCoolingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(false);
    expect(device.hasAttributeServer(ThermostatUserInterfaceConfiguration.id, 'temperatureDisplayMode')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: true,
      cooling: true,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: false,
      presets: false,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Auto);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultHeatingThermostatClusterServer', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoHeat' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultHeatingThermostatClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'outdoorTemperature')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'systemMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedHeatingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedCoolingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(false);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: false,
      cooling: false,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: false,
      presets: false,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Heat);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultHeatingThermostatClusterServer mutable with occupancy and outdoorTemperature', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoHeatMutableOccupancyOutdoor' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultHeatingThermostatClusterServer(undefined, undefined, 0, 50, undefined, false, null);
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'outdoorTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'systemMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedCoolingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: false,
      cooling: false,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: true,
      presets: false,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Heat);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultCoolingThermostatClusterServer', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoCool' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultCoolingThermostatClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'outdoorTemperature')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'systemMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedHeatingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedCoolingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(false);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: false,
      cooling: true,
      events: false,
      heating: false,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: false,
      presets: false,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Cool);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultCoolingThermostatClusterServer mutable with occupancy and outdoorTemperature', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoCoolMutableOccupancyOutdoor' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultCoolingThermostatClusterServer(undefined, undefined, 0, 50, undefined, false, null);
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'outdoorTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'systemMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedHeatingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: false,
      cooling: true,
      events: false,
      heating: false,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: true,
      presets: false,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Cool);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultPresetsThermostatClusterServer defaults', async () => {
    // await setDebug(true);
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoPresetsDefault' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultPresetsThermostatClusterServer();
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'outdoorTemperature')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'systemMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedHeatingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedCoolingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'numberOfPresets')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'activePresetHandle')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'presets')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'presetTypes')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: true,
      cooling: true,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: false,
      presets: true,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    await flushAsync(3, 10, 0);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Auto);
    expect(device.getAttribute(Thermostat.id, 'thermostatRunningState')).toEqual({
      cool: false,
      coolStage2: false,
      fan: false,
      fanStage2: false,
      fanStage3: false,
      heat: false,
      heatStage2: false,
    });
    expect(device.getAttribute(Thermostat.id, 'acceptedCommandList')).toEqual([0, 6, 254]);
    expect(device.getAttribute(Thermostat.id, 'generatedCommandList')).toEqual([253]);
    expect(device.getAttribute(Thermostat.id, 'numberOfPresets')).toBe(2);
    const retrievedPresets = device.getAttribute(Thermostat.id, 'presets');
    expect(retrievedPresets).toHaveLength(0);
    const retrievedPresetTypes = device.getAttribute(Thermostat.id, 'presetTypes');
    expect(retrievedPresetTypes).toHaveLength(2);
    expect(device.getCluster(Thermostat)).toMatchObject({
      absMinHeatSetpointLimit: 0,
      absMaxHeatSetpointLimit: 5000,
      absMinCoolSetpointLimit: 0,
      absMaxCoolSetpointLimit: 5000,
      occupiedCoolingSetpoint: 2500,
      occupiedHeatingSetpoint: 2100,
      minHeatSetpointLimit: 0,
      maxHeatSetpointLimit: 5000,
      minCoolSetpointLimit: 0,
      maxCoolSetpointLimit: 5000,
      minSetpointDeadBand: 0,
      numberOfPresets: 2,
      activePresetHandle: null,
      presets: [],
      presetTypes: [
        { presetScenario: Thermostat.PresetScenario.Occupied, numberOfPresets: 2, presetTypeFeatures: { automatic: false, supportsNames: true } },
        { presetScenario: Thermostat.PresetScenario.Unoccupied, numberOfPresets: 2, presetTypeFeatures: { automatic: false, supportsNames: true } },
      ],
    });
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultPresetsThermostatClusterServer', async () => {
    // await setDebug(false);
    const presetTypes: Thermostat.PresetType[] = [
      { presetScenario: Thermostat.PresetScenario.Occupied, numberOfPresets: 2, presetTypeFeatures: { automatic: false, supportsNames: true } },
      { presetScenario: Thermostat.PresetScenario.Unoccupied, numberOfPresets: 2, presetTypeFeatures: { automatic: false, supportsNames: true } },
    ];
    const presetsList: Thermostat.Preset[] = [
      { presetHandle: Uint8Array.from([0]), presetScenario: Thermostat.PresetScenario.Occupied, name: 'Occupied', coolingSetpoint: 2500, heatingSetpoint: 2100, builtIn: null },
      { presetHandle: Uint8Array.from([1]), presetScenario: Thermostat.PresetScenario.Unoccupied, name: 'Unoccupied', coolingSetpoint: 2700, heatingSetpoint: 1900, builtIn: null },
    ];
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoPresets' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultPresetsThermostatClusterServer(23, 21, 25, 2, 0, 48, 2, 50, undefined, undefined, undefined, undefined, Buffer.from([0]), presetsList, presetTypes);
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'outdoorTemperature')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'systemMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedHeatingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedCoolingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'numberOfPresets')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'activePresetHandle')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'presets')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'presetTypes')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: true,
      cooling: true,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: false,
      presets: true,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Auto);
    expect(device.getAttribute(Thermostat.id, 'numberOfPresets')).toBe(2);
    const retrievedPresets = device.getAttribute(Thermostat.id, 'presets');
    expect(retrievedPresets).toHaveLength(2);
    expect(JSON.stringify(Object.values(retrievedPresets[0].presetHandle))).toBe(JSON.stringify([0]));
    expect(retrievedPresets[0].presetScenario).toBe(Thermostat.PresetScenario.Occupied);
    expect(retrievedPresets[0].name).toBe('Occupied');
    expect(retrievedPresets[0].coolingSetpoint).toBe(2500);
    expect(retrievedPresets[0].heatingSetpoint).toBe(2100);
    expect(JSON.stringify(Object.values(retrievedPresets[1].presetHandle))).toBe(JSON.stringify([1]));
    expect(retrievedPresets[1].presetScenario).toBe(Thermostat.PresetScenario.Unoccupied);
    expect(retrievedPresets[1].name).toBe('Unoccupied');
    expect(retrievedPresets[1].coolingSetpoint).toBe(2700);
    expect(retrievedPresets[1].heatingSetpoint).toBe(1900);
    const retrievedPresetTypes = device.getAttribute(Thermostat.id, 'presetTypes');
    expect(retrievedPresetTypes).toHaveLength(2);
    expect(retrievedPresetTypes[0].presetScenario).toBe(Thermostat.PresetScenario.Occupied);
    expect(retrievedPresetTypes[0].numberOfPresets).toBe(2);
    expect(retrievedPresetTypes[1].presetScenario).toBe(Thermostat.PresetScenario.Unoccupied);
    expect(retrievedPresetTypes[1].numberOfPresets).toBe(2);
    expect(device.getCluster(Thermostat)).toMatchObject({
      absMinHeatSetpointLimit: 0,
      absMaxHeatSetpointLimit: 4800,
      absMinCoolSetpointLimit: 200,
      absMaxCoolSetpointLimit: 5000,
      occupiedCoolingSetpoint: 2500,
      occupiedHeatingSetpoint: 2100,
      minHeatSetpointLimit: 0,
      maxHeatSetpointLimit: 4800,
      minCoolSetpointLimit: 200,
      maxCoolSetpointLimit: 5000,
      minSetpointDeadBand: 20,
      presetTypes: [
        {
          presetScenario: Thermostat.PresetScenario.Occupied,
          numberOfPresets: 2,
          presetTypeFeatures: { automatic: false, supportsNames: true },
        },
        {
          presetScenario: Thermostat.PresetScenario.Unoccupied,
          numberOfPresets: 2,
          presetTypeFeatures: { automatic: false, supportsNames: true },
        },
      ],
      numberOfPresets: 2,
      activePresetHandle: Uint8Array.from([0]),
      presets: [
        {
          presetHandle: Uint8Array.from([0]),
          presetScenario: Thermostat.PresetScenario.Occupied,
          name: 'Occupied',
          coolingSetpoint: 2500,
          heatingSetpoint: 2100,
          builtIn: true,
        },
        {
          presetHandle: Uint8Array.from([1]),
          presetScenario: Thermostat.PresetScenario.Unoccupied,
          name: 'Unoccupied',
          coolingSetpoint: 2700,
          heatingSetpoint: 1900,
          builtIn: true,
        },
      ],
    });
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultPresetsThermostatClusterServer numberOfPresets reflects presetTypes capacity', async () => {
    const presetTypes: Thermostat.PresetType[] = [
      { presetScenario: Thermostat.PresetScenario.Occupied, numberOfPresets: 20, presetTypeFeatures: { automatic: false, supportsNames: true } },
    ];
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoPresetsCapacity' });
    device.createDefaultIdentifyClusterServer();
    device.createDefaultPresetsThermostatClusterServer(23, 21, 25, 2, 0, 48, 2, 50, undefined, undefined, undefined, undefined, undefined, [], presetTypes);
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();

    await addBridgedDevice(aggregator, device);
    // numberOfPresets must not report less than the capacity advertised in presetTypes.
    expect(device.getAttribute(Thermostat.id, 'numberOfPresets')).toBe(20);
  });

  test('createDefaultPresetsThermostatClusterServer with occupancy', async () => {
    const presetTypes: Thermostat.PresetType[] = [
      { presetScenario: Thermostat.PresetScenario.Occupied, numberOfPresets: 2, presetTypeFeatures: { automatic: false, supportsNames: true } },
      { presetScenario: Thermostat.PresetScenario.Unoccupied, numberOfPresets: 2, presetTypeFeatures: { automatic: false, supportsNames: true } },
    ];
    const presetsList: Thermostat.Preset[] = [
      { presetHandle: Uint8Array.from([0]), presetScenario: Thermostat.PresetScenario.Occupied, name: 'Occupied', coolingSetpoint: 2500, heatingSetpoint: 2100, builtIn: null },
      { presetHandle: Uint8Array.from([1]), presetScenario: Thermostat.PresetScenario.Unoccupied, name: 'Unoccupied', coolingSetpoint: 2700, heatingSetpoint: 1900, builtIn: null },
    ];
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoPresetsOccupancy' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultPresetsThermostatClusterServer(22, 20, 24, 2, 0, 48, 2, 50, 18, 26, true, undefined, Buffer.from([0]), presetsList, presetTypes);
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'numberOfPresets')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'presets')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'presetTypes')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: true,
      cooling: true,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: true,
      presets: true,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Auto);
    expect(device.getAttribute(Thermostat.id, 'numberOfPresets')).toBe(2);
    expect(device.getCluster(Thermostat)).toMatchObject({
      absMinHeatSetpointLimit: 0,
      absMaxHeatSetpointLimit: 4800,
      absMinCoolSetpointLimit: 200,
      absMaxCoolSetpointLimit: 5000,
      occupiedCoolingSetpoint: 2400,
      occupiedHeatingSetpoint: 2000,
      unoccupiedHeatingSetpoint: 1800,
      unoccupiedCoolingSetpoint: 2600,
      occupancy: { occupied: true },
      externallyMeasuredOccupancy: true,
      minHeatSetpointLimit: 0,
      maxHeatSetpointLimit: 4800,
      minCoolSetpointLimit: 200,
      maxCoolSetpointLimit: 5000,
      minSetpointDeadBand: 20,
      numberOfPresets: 2,
      activePresetHandle: Uint8Array.from([0]),
      presets: [
        {
          presetHandle: Uint8Array.from([0]),
          presetScenario: Thermostat.PresetScenario.Occupied,
          name: 'Occupied',
          coolingSetpoint: 2500,
          heatingSetpoint: 2100,
          builtIn: true,
        },
        {
          presetHandle: Uint8Array.from([1]),
          presetScenario: Thermostat.PresetScenario.Unoccupied,
          name: 'Unoccupied',
          coolingSetpoint: 2700,
          heatingSetpoint: 1900,
          builtIn: true,
        },
      ],
      presetTypes: [
        {
          presetScenario: Thermostat.PresetScenario.Occupied,
          numberOfPresets: 2,
          presetTypeFeatures: { automatic: false, supportsNames: true },
        },
        {
          presetScenario: Thermostat.PresetScenario.Unoccupied,
          numberOfPresets: 2,
          presetTypeFeatures: { automatic: false, supportsNames: true },
        },
      ],
    });
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultPresetsThermostatClusterServer with multiple preset scenarios', async () => {
    const presetsList: Thermostat.Preset[] = [
      {
        presetHandle: new Uint8Array([0]),
        presetScenario: Thermostat.PresetScenario.Occupied,
        name: 'Home',
        coolingSetpoint: 2300,
        heatingSetpoint: 2200,
        builtIn: true,
      },
      {
        presetHandle: new Uint8Array([1]),
        presetScenario: Thermostat.PresetScenario.Unoccupied,
        name: 'Away',
        coolingSetpoint: 2600,
        heatingSetpoint: 1800,
        builtIn: true,
      },
      {
        presetHandle: new Uint8Array([2]),
        presetScenario: Thermostat.PresetScenario.Sleep,
        name: 'Sleep',
        coolingSetpoint: 2100,
        heatingSetpoint: 1800,
        builtIn: true,
      },
      {
        presetHandle: new Uint8Array([3]),
        presetScenario: Thermostat.PresetScenario.Wake,
        name: 'Wake',
        coolingSetpoint: 2400,
        heatingSetpoint: 1900,
        builtIn: true,
      },
      {
        presetHandle: new Uint8Array([4]),
        presetScenario: Thermostat.PresetScenario.Vacation,
        name: 'Vacation',
        coolingSetpoint: 2700,
        heatingSetpoint: 1600,
        builtIn: true,
      },
      {
        presetHandle: new Uint8Array([5]),
        presetScenario: Thermostat.PresetScenario.GoingToSleep,
        name: 'GoingToSleep',
        coolingSetpoint: 2200,
        heatingSetpoint: 1850,
        builtIn: true,
      },
    ];

    const presetTypeDefinitions: Thermostat.PresetType[] = [
      {
        presetScenario: Thermostat.PresetScenario.Occupied,
        numberOfPresets: presetsList.filter((preset) => preset.presetScenario === Thermostat.PresetScenario.Occupied).length,
        presetTypeFeatures: { automatic: false, supportsNames: true },
      },
      {
        presetScenario: Thermostat.PresetScenario.Unoccupied,
        numberOfPresets: presetsList.filter((preset) => preset.presetScenario === Thermostat.PresetScenario.Unoccupied).length,
        presetTypeFeatures: { automatic: false, supportsNames: true },
      },
      {
        presetScenario: Thermostat.PresetScenario.Sleep,
        numberOfPresets: presetsList.filter((preset) => preset.presetScenario === Thermostat.PresetScenario.Sleep).length,
        presetTypeFeatures: { automatic: false, supportsNames: true },
      },
      {
        presetScenario: Thermostat.PresetScenario.Wake,
        numberOfPresets: presetsList.filter((preset) => preset.presetScenario === Thermostat.PresetScenario.Wake).length,
        presetTypeFeatures: { automatic: false, supportsNames: true },
      },
      {
        presetScenario: Thermostat.PresetScenario.Vacation,
        numberOfPresets: presetsList.filter((preset) => preset.presetScenario === Thermostat.PresetScenario.Vacation).length,
        presetTypeFeatures: { automatic: false, supportsNames: true },
      },
      {
        presetScenario: Thermostat.PresetScenario.GoingToSleep,
        numberOfPresets: presetsList.filter((preset) => preset.presetScenario === Thermostat.PresetScenario.GoingToSleep).length,
        presetTypeFeatures: { automatic: false, supportsNames: true },
      },
    ];

    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoPresetsMultiScenario' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultPresetsThermostatClusterServer(20, 18, 22, 1, 0, 35, 15, 50, 10, 30, false, 20.5, undefined, presetsList, presetTypeDefinitions);
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'outdoorTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'numberOfPresets')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'activePresetHandle')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'presets')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'presetTypes')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: true,
      cooling: true,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: true,
      presets: true,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Auto);
    expect(device.getAttribute(Thermostat.id, 'outdoorTemperature')).toBe(2050);
    expect(device.getAttribute(Thermostat.id, 'numberOfPresets')).toBe(6);
    expect(device.getAttribute(Thermostat.id, 'activePresetHandle')).toBeNull();
    expect(device.getAttribute(Thermostat.id, 'presets')).toHaveLength(6);
    expect(device.getAttribute(Thermostat.id, 'presetTypes')).toHaveLength(6);
    expect(device.getCluster(Thermostat)).toMatchObject({
      absMinHeatSetpointLimit: 0,
      absMaxHeatSetpointLimit: 3500,
      absMinCoolSetpointLimit: 1500,
      absMaxCoolSetpointLimit: 5000,
      occupiedCoolingSetpoint: 2200,
      occupiedHeatingSetpoint: 1800,
      unoccupiedHeatingSetpoint: 1000,
      unoccupiedCoolingSetpoint: 3000,
      occupancy: { occupied: false },
      externallyMeasuredOccupancy: true,
      outdoorTemperature: 2050,
      minHeatSetpointLimit: 0,
      maxHeatSetpointLimit: 3500,
      minCoolSetpointLimit: 1500,
      maxCoolSetpointLimit: 5000,
      minSetpointDeadBand: 10,
      numberOfPresets: 6,
      activePresetHandle: null,
      presets: [
        {
          presetHandle: Uint8Array.from([0]),
          presetScenario: Thermostat.PresetScenario.Occupied,
          name: 'Home',
          coolingSetpoint: 2300,
          heatingSetpoint: 2200,
          builtIn: true,
        },
        {
          presetHandle: Uint8Array.from([1]),
          presetScenario: Thermostat.PresetScenario.Unoccupied,
          name: 'Away',
          coolingSetpoint: 2600,
          heatingSetpoint: 1800,
          builtIn: true,
        },
        {
          presetHandle: Uint8Array.from([2]),
          presetScenario: Thermostat.PresetScenario.Sleep,
          name: 'Sleep',
          coolingSetpoint: 2100,
          heatingSetpoint: 1800,
          builtIn: true,
        },
        {
          presetHandle: Uint8Array.from([3]),
          presetScenario: Thermostat.PresetScenario.Wake,
          name: 'Wake',
          coolingSetpoint: 2400,
          heatingSetpoint: 1900,
          builtIn: true,
        },
        {
          presetHandle: Uint8Array.from([4]),
          presetScenario: Thermostat.PresetScenario.Vacation,
          name: 'Vacation',
          coolingSetpoint: 2700,
          heatingSetpoint: 1600,
          builtIn: true,
        },
        {
          presetHandle: Uint8Array.from([5]),
          presetScenario: Thermostat.PresetScenario.GoingToSleep,
          name: 'GoingToSleep',
          coolingSetpoint: 2200,
          heatingSetpoint: 1850,
          builtIn: true,
        },
      ],
      presetTypes: [
        {
          presetScenario: Thermostat.PresetScenario.Occupied,
          numberOfPresets: 1,
          presetTypeFeatures: { automatic: false, supportsNames: true },
        },
        {
          presetScenario: Thermostat.PresetScenario.Unoccupied,
          numberOfPresets: 1,
          presetTypeFeatures: { automatic: false, supportsNames: true },
        },
        {
          presetScenario: Thermostat.PresetScenario.Sleep,
          numberOfPresets: 1,
          presetTypeFeatures: { automatic: false, supportsNames: true },
        },
        {
          presetScenario: Thermostat.PresetScenario.Wake,
          numberOfPresets: 1,
          presetTypeFeatures: { automatic: false, supportsNames: true },
        },
        {
          presetScenario: Thermostat.PresetScenario.Vacation,
          numberOfPresets: 1,
          presetTypeFeatures: { automatic: false, supportsNames: true },
        },
        {
          presetScenario: Thermostat.PresetScenario.GoingToSleep,
          numberOfPresets: 1,
          presetTypeFeatures: { automatic: false, supportsNames: true },
        },
      ],
    });

    await device.setAttribute(Thermostat.id, 'minHeatSetpointLimit', 1300);
    expect(device.getAttribute(Thermostat.id, 'minHeatSetpointLimit')).toBe(1300);

    await device.setAttribute(Thermostat.id, 'maxHeatSetpointLimit', 3400);
    expect(device.getAttribute(Thermostat.id, 'maxHeatSetpointLimit')).toBe(3400);

    await device.setAttribute(Thermostat.id, 'minCoolSetpointLimit', 1800);
    expect(device.getAttribute(Thermostat.id, 'minCoolSetpointLimit')).toBe(1800);

    await device.setAttribute(Thermostat.id, 'maxCoolSetpointLimit', 3600);
    expect(device.getAttribute(Thermostat.id, 'maxCoolSetpointLimit')).toBe(3600);

    const expectHeatLimitsUnchanged = (): void => {
      expect(device.getAttribute(Thermostat.id, 'minHeatSetpointLimit')).toBe(1300);
      expect(device.getAttribute(Thermostat.id, 'maxHeatSetpointLimit')).toBe(3400);
    };

    const expectStableThermostatLimits = (): void => {
      expect(device.getCluster(Thermostat)).toMatchObject({
        minHeatSetpointLimit: 1300,
        maxHeatSetpointLimit: 3400,
        minCoolSetpointLimit: 1800,
        maxCoolSetpointLimit: 3600,
        minSetpointDeadBand: 10,
      });
    };

    // These writes intentionally violate Matter auto-mode limit coupling:
    // minHeat must stay <= minCool - deadBand, minCool must stay >= minHeat + deadBand,
    // and maxHeat must stay <= absMaxHeat while also respecting the cool-side deadBand rule.
    // Changed in matter.js 0.17.7 @Apollon said "Chip fixes a bug in the whole calculation and I adjusted"
    /*
    await expect(device.setAttribute(Thermostat.id, 'minHeatSetpointLimit', 1800)).rejects.toThrow(/minHeatSetpointLimit/i);
    expectHeatLimitsUnchanged();
    expectStableThermostatLimits();

    await expect(device.setAttribute(Thermostat.id, 'minCoolSetpointLimit', 1200)).rejects.toThrow(/minCoolSetpointLimit/i);
    expect(device.getAttribute(Thermostat.id, 'minCoolSetpointLimit')).toBe(1800);
    expectHeatLimitsUnchanged();
    expectStableThermostatLimits();

    await expect(device.setAttribute(Thermostat.id, 'maxHeatSetpointLimit', 3600)).rejects.toThrow(/maxHeatSetpointLimit/i);
    expectHeatLimitsUnchanged();
    expectStableThermostatLimits();

    // Failed setpoint validation must not roll the configured user limits back to Matter defaults.
    await expect(device.setAttribute(Thermostat.id, 'occupiedHeatingSetpoint', 1200)).rejects.toThrow(/occupiedHeatingSetpoint|Constraint/i);
    expectHeatLimitsUnchanged();
    expectStableThermostatLimits();

    await expect(device.setAttribute(Thermostat.id, 'occupiedCoolingSetpoint', 3700)).rejects.toThrow(/occupiedCoolingSetpoint|Constraint/i);
    expectHeatLimitsUnchanged();
    expectStableThermostatLimits();
    */

    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultSchedulesThermostatClusterServer defaults', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoSchedulesDefault' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultSchedulesThermostatClusterServer();
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'outdoorTemperature')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'systemMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedHeatingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedCoolingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'numberOfSchedules')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'numberOfScheduleTransitions')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'numberOfScheduleTransitionPerDay')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'activeScheduleHandle')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'schedules')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'scheduleTypes')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: true,
      cooling: true,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: true,
      occupancy: false,
      presets: false,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    await flushAsync(3, 10, 0);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Auto);
    expect(device.getAttribute(Thermostat.id, 'acceptedCommandList')).toEqual([0, 5, 254]);
    expect(device.getAttribute(Thermostat.id, 'generatedCommandList')).toEqual([253]);
    expect(device.getAttribute(Thermostat.id, 'numberOfSchedules')).toBe(10);
    expect(device.getAttribute(Thermostat.id, 'numberOfScheduleTransitions')).toBe(10);
    expect(device.getAttribute(Thermostat.id, 'numberOfScheduleTransitionPerDay')).toBeNull();
    const retrievedSchedules = device.getAttribute(Thermostat.id, 'schedules');
    expect(retrievedSchedules).toHaveLength(0);
    const retrievedScheduleTypes = device.getAttribute(Thermostat.id, 'scheduleTypes');
    expect(retrievedScheduleTypes).toHaveLength(1);
    expect(device.getCluster(Thermostat)).toMatchObject({
      absMinHeatSetpointLimit: 0,
      absMaxHeatSetpointLimit: 5000,
      absMinCoolSetpointLimit: 0,
      absMaxCoolSetpointLimit: 5000,
      occupiedCoolingSetpoint: 2500,
      occupiedHeatingSetpoint: 2100,
      minHeatSetpointLimit: 0,
      maxHeatSetpointLimit: 5000,
      minCoolSetpointLimit: 0,
      maxCoolSetpointLimit: 5000,
      minSetpointDeadBand: 0,
      numberOfSchedules: 10,
      numberOfScheduleTransitions: 10,
      numberOfScheduleTransitionPerDay: null,
      activeScheduleHandle: null,
      schedules: [],
      scheduleTypes: [
        {
          systemMode: Thermostat.SystemMode.Auto,
          numberOfSchedules: 10,
          scheduleTypeFeatures: { supportsSetpoints: true, supportsNames: true, supportsPresets: false, supportsOff: false },
        },
      ],
    });
  });

  test('createDefaultSchedulesThermostatClusterServer', async () => {
    const scheduleTypes: Thermostat.ScheduleType[] = [
      {
        systemMode: Thermostat.SystemMode.Auto,
        numberOfSchedules: 2,
        scheduleTypeFeatures: { supportsSetpoints: true, supportsNames: true, supportsPresets: false, supportsOff: false },
      },
    ];
    const schedulesList: Thermostat.Schedule[] = [
      {
        scheduleHandle: Uint8Array.from([0]),
        systemMode: Thermostat.SystemMode.Auto,
        name: 'Weekdays',
        transitions: [
          { dayOfWeek: { monday: true, tuesday: true, wednesday: true, thursday: true, friday: true }, transitionTime: 420, coolingSetpoint: 2500, heatingSetpoint: 2100 },
        ],
        builtIn: null,
      },
      {
        scheduleHandle: Uint8Array.from([1]),
        systemMode: Thermostat.SystemMode.Auto,
        name: 'Weekend',
        transitions: [{ dayOfWeek: { saturday: true, sunday: true }, transitionTime: 480, coolingSetpoint: 2700, heatingSetpoint: 1900 }],
        builtIn: null,
      },
    ];
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoSchedules' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultSchedulesThermostatClusterServer(
      23,
      21,
      25,
      2,
      0,
      48,
      2,
      50,
      undefined,
      undefined,
      undefined,
      undefined,
      Uint8Array.from([0]),
      schedulesList,
      scheduleTypes,
      5,
      3,
    );
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'numberOfSchedules')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'activeScheduleHandle')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'schedules')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: true,
      cooling: true,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: true,
      occupancy: false,
      presets: false,
      setback: false,
      thermostatSuggestions: false,
    });

    await addBridgedDevice(aggregator, device);
    expect(device.getAttribute(Thermostat.id, 'acceptedCommandList')).toEqual([0, 5, 254]);
    expect(device.getAttribute(Thermostat.id, 'generatedCommandList')).toEqual([253]);
    expect(device.getAttribute(Thermostat.id, 'numberOfSchedules')).toBe(2);
    expect(device.getAttribute(Thermostat.id, 'numberOfScheduleTransitions')).toBe(5);
    expect(device.getAttribute(Thermostat.id, 'numberOfScheduleTransitionPerDay')).toBe(3);
    const retrievedSchedules = device.getAttribute(Thermostat.id, 'schedules');
    expect(retrievedSchedules).toHaveLength(2);
    expect(JSON.stringify(Object.values(retrievedSchedules[0].scheduleHandle))).toBe(JSON.stringify([0]));
    expect(retrievedSchedules[0].name).toBe('Weekdays');
    expect(retrievedSchedules[0].builtIn).toBe(true);
    expect(JSON.stringify(Object.values(retrievedSchedules[1].scheduleHandle))).toBe(JSON.stringify([1]));
    expect(retrievedSchedules[1].name).toBe('Weekend');
    expect(device.getCluster(Thermostat)).toMatchObject({
      activeScheduleHandle: Uint8Array.from([0]),
      numberOfSchedules: 2,
      numberOfScheduleTransitions: 5,
      numberOfScheduleTransitionPerDay: 3,
      scheduleTypes: [
        {
          systemMode: Thermostat.SystemMode.Auto,
          numberOfSchedules: 2,
          scheduleTypeFeatures: { supportsSetpoints: true, supportsNames: true, supportsPresets: false, supportsOff: false },
        },
      ],
    });
  });

  test('should default missing schedule features but reject a non-array schedule type list', () => {
    const create = (types: Thermostat.ScheduleType[]): ReturnType<typeof thermostatOptions> =>
      thermostatOptions('ThermoScheduleTypes', (d) =>
        d.createDefaultSchedulesThermostatClusterServer(23, 21, 25, 2, 0, 48, 2, 50, undefined, undefined, undefined, undefined, null, [], types),
      );
    // @ts-expect-error Simulate plugin input missing the required feature bitmap.
    expect(create([{ systemMode: Thermostat.SystemMode.Auto, numberOfSchedules: 2 }])).toMatchObject({
      scheduleTypes: [{ scheduleTypeFeatures: { supportsSetpoints: true, supportsNames: true, supportsPresets: false, supportsOff: false } }],
    });
    // @ts-expect-error A JavaScript caller can pass null instead of a list.
    expect(() => create(null)).toThrow(TypeError);
  });

  test('createDefaultSchedulesThermostatClusterServer numberOfSchedules reflects scheduleTypes capacity', async () => {
    const scheduleTypes: Thermostat.ScheduleType[] = [
      {
        systemMode: Thermostat.SystemMode.Auto,
        numberOfSchedules: 20,
        scheduleTypeFeatures: { supportsSetpoints: true, supportsNames: true, supportsPresets: false, supportsOff: false },
      },
    ];
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoSchedulesCapacity' });
    device.createDefaultIdentifyClusterServer();
    device.createDefaultSchedulesThermostatClusterServer(23, 21, 25, 2, 0, 48, 2, 50, undefined, undefined, undefined, undefined, null, [], scheduleTypes);
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();

    await addBridgedDevice(aggregator, device);
    // numberOfSchedules must not report less than the capacity advertised in scheduleTypes.
    expect(device.getAttribute(Thermostat.id, 'numberOfSchedules')).toBe(20);
  });

  test('createDefaultThermostatSuggestionsClusterServer defaults', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoSuggestionsDefault' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultThermostatSuggestionsClusterServer();
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'outdoorTemperature')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'systemMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedHeatingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'unoccupiedCoolingSetpoint')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'occupancy')).toBe(false);
    expect(device.hasAttributeServer(Thermostat.id, 'numberOfPresets')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'activePresetHandle')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'presets')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'presetTypes')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'maxThermostatSuggestions')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'thermostatSuggestions')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'currentThermostatSuggestion')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'thermostatSuggestionNotFollowingReason')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: true,
      cooling: true,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: false,
      presets: true,
      setback: false,
      thermostatSuggestions: true,
    });

    await addBridgedDevice(aggregator, device);
    await flushAsync(3, 10, 0);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(Thermostat.SystemMode.Auto);
    expect(device.getAttribute(Thermostat.id, 'numberOfPresets')).toBe(2);
    expect(device.getAttribute(Thermostat.id, 'maxThermostatSuggestions')).toBe(5);
    const retrievedThermostatSuggestions = device.getAttribute(Thermostat.id, 'thermostatSuggestions');
    expect(retrievedThermostatSuggestions).toHaveLength(0);
    expect(device.getCluster(Thermostat)).toMatchObject({
      absMinHeatSetpointLimit: 0,
      absMaxHeatSetpointLimit: 5000,
      absMinCoolSetpointLimit: 0,
      absMaxCoolSetpointLimit: 5000,
      occupiedCoolingSetpoint: 2500,
      occupiedHeatingSetpoint: 2100,
      minHeatSetpointLimit: 0,
      maxHeatSetpointLimit: 5000,
      minCoolSetpointLimit: 0,
      maxCoolSetpointLimit: 5000,
      minSetpointDeadBand: 0,
      numberOfPresets: 2,
      activePresetHandle: null,
      presets: [],
      maxThermostatSuggestions: 5,
      thermostatSuggestions: [],
      currentThermostatSuggestion: null,
      thermostatSuggestionNotFollowingReason: null,
    });
  });

  test('createDefaultThermostatSuggestionsClusterServer', async () => {
    const presetTypes: Thermostat.PresetType[] = [
      { presetScenario: Thermostat.PresetScenario.Occupied, numberOfPresets: 2, presetTypeFeatures: { automatic: false, supportsNames: true } },
      { presetScenario: Thermostat.PresetScenario.Unoccupied, numberOfPresets: 2, presetTypeFeatures: { automatic: false, supportsNames: true } },
    ];
    const presetsList: Thermostat.Preset[] = [
      { presetHandle: Uint8Array.from([0]), presetScenario: Thermostat.PresetScenario.Occupied, name: 'Occupied', coolingSetpoint: 2500, heatingSetpoint: 2100, builtIn: null },
      {
        presetHandle: Uint8Array.from([1]),
        presetScenario: Thermostat.PresetScenario.Unoccupied,
        name: 'Unoccupied',
        coolingSetpoint: 2700,
        heatingSetpoint: 1900,
        builtIn: false,
      },
    ];
    const now = Math.floor(Date.now() / 1000);
    const thermostatSuggestions: Thermostat.ThermostatSuggestion[] = [
      { uniqueId: 0, presetHandle: Uint8Array.from([0]), effectiveTime: now - 1, expirationTime: now + 3600 },
      { uniqueId: 1, presetHandle: Uint8Array.from([1]), effectiveTime: now - 3600, expirationTime: now - 1 },
      { uniqueId: 2, presetHandle: Uint8Array.from([1]), effectiveTime: now + 1800, expirationTime: now + 3600 },
    ];
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoSuggestions' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultThermostatSuggestionsClusterServer(
      23,
      21,
      25,
      2,
      0,
      48,
      2,
      50,
      undefined,
      undefined,
      undefined,
      undefined,
      Uint8Array.from([0]),
      presetsList,
      presetTypes,
      thermostatSuggestions,
      thermostatSuggestions[1],
      null,
    );
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();
    expect(device.hasAttributeServer(Thermostat.id, 'maxThermostatSuggestions')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'thermostatSuggestions')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'currentThermostatSuggestion')).toBe(true);
    expect(featuresFor(device, 'Thermostat')).toEqual({
      autoMode: true,
      cooling: true,
      events: false,
      heating: true,
      localTemperatureNotExposed: false,
      matterScheduleConfiguration: false,
      occupancy: false,
      presets: true,
      setback: false,
      thermostatSuggestions: true,
    });

    await addBridgedDevice(aggregator, device);
    expect(device.getAttribute(Thermostat.id, 'maxThermostatSuggestions')).toBe(5);
    const retrievedThermostatSuggestions = device.getAttribute(Thermostat.id, 'thermostatSuggestions');
    expect(retrievedThermostatSuggestions.map((suggestion: Thermostat.ThermostatSuggestion) => suggestion.uniqueId)).toEqual([0, 2]);
    expect(JSON.stringify(Object.values(retrievedThermostatSuggestions[0].presetHandle))).toBe(JSON.stringify([0]));
    expect(retrievedThermostatSuggestions[0].uniqueId).toBe(0);
    expect(retrievedThermostatSuggestions[0].effectiveTime).toBe(now - 1);
    expect(retrievedThermostatSuggestions[0].expirationTime).toBe(now + 3600);
    const retrievedCurrentThermostatSuggestion = device.getAttribute(Thermostat.id, 'currentThermostatSuggestion');
    expect(retrievedCurrentThermostatSuggestion.uniqueId).toBe(0);
    expect(JSON.stringify(Object.values(retrievedCurrentThermostatSuggestion.presetHandle))).toBe(JSON.stringify([0]));
    expect(device.getAttribute(Thermostat.id, 'thermostatSuggestionNotFollowingReason')).toBeNull();

    expect(await device.setAttribute(Thermostat.id, 'presets', [presetsList[0]])).toBe(true);
    expect(device.getAttribute(Thermostat.id, 'thermostatSuggestions')).toHaveLength(1);
    expect(device.getAttribute(Thermostat.id, 'currentThermostatSuggestion')).toMatchObject({ uniqueId: 0 });
  });

  test('createDefaultThermostatSuggestionsClusterServer numberOfPresets reflects presetTypes capacity', async () => {
    const presetTypes: Thermostat.PresetType[] = [
      { presetScenario: Thermostat.PresetScenario.Occupied, numberOfPresets: 20, presetTypeFeatures: { automatic: false, supportsNames: true } },
    ];
    const device = new MatterbridgeEndpoint(thermostat, { id: 'ThermoSuggestionsCapacity' });
    device.createDefaultIdentifyClusterServer();
    device.createDefaultThermostatSuggestionsClusterServer(23, 21, 25, 2, 0, 48, 2, 50, undefined, undefined, undefined, undefined, null, [], presetTypes);
    device.createDefaultThermostatUserInterfaceConfigurationClusterServer();

    await addBridgedDevice(aggregator, device);
    // numberOfPresets must not report less than the capacity advertised in presetTypes.
    expect(device.getAttribute(Thermostat.id, 'numberOfPresets')).toBe(20);
  });

  test('createDefaultFanControlClusterServer', async () => {
    const device = new MatterbridgeEndpoint(fan, { id: 'Fan' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultGroupsClusterServer();
    device.createDefaultFanControlClusterServer();
    expect(device.hasAttributeServer(FanControl, 'fanMode')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'percentSetting')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'speedSetting')).toBe(false);

    await add(device);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).auto).toBe(true);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).step).toBe(true);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).multiSpeed).toBe(false);
    expect(device.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Off);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createBaseFanControlClusterServer', async () => {
    const device = new MatterbridgeEndpoint(fan, { id: 'Fan2' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultGroupsClusterServer();
    device.createBaseFanControlClusterServer();
    expect(device.hasAttributeServer(FanControl, 'fanMode')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'percentSetting')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'speedSetting')).toBe(false);
    expect(device.hasAttributeServer(FanControl, 'percentCurrent')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'speedCurrent')).toBe(false);
    expect(featuresFor(device, FanControlServer)).toEqual({ airflowDirection: false, auto: false, multiSpeed: false, rocking: false, step: false, wind: false });
    expect(featuresFor(device, FanControl)).toEqual({ airflowDirection: false, auto: false, multiSpeed: false, rocking: false, step: false, wind: false });
    expect(featuresFor(device, FanControl.id)).toEqual({ airflowDirection: false, auto: false, multiSpeed: false, rocking: false, step: false, wind: false });
    expect(featuresFor(device, 'FanControl')).toEqual({ airflowDirection: false, auto: false, multiSpeed: false, rocking: false, step: false, wind: false });

    await add(device);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).auto).toBe(false);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).step).toBe(false);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).multiSpeed).toBe(false);
    expect(device.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Off);
    // The featureless MatterbridgeFanControlServer applies the Fan Control attribute rules (Matter 1.6.1 Application Cluster § 4.4.6).
    await device.setAttribute(FanControl.id, 'percentSetting', 50);
    expect(device.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Medium);
    await device.setAttribute(FanControl.id, 'fanMode', FanControl.FanMode.Off);
    expect(device.getAttribute(FanControl.id, 'percentSetting')).toBe(0);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createMultiSpeedFanControlClusterServer', async () => {
    const device = new MatterbridgeEndpoint(fan, { id: 'Fan3' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultGroupsClusterServer();
    device.createMultiSpeedFanControlClusterServer();
    expect(device.hasAttributeServer(FanControl, 'fanMode')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'percentSetting')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'speedSetting')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'percentCurrent')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'speedCurrent')).toBe(true);
    expect(featuresFor(device, FanControlServer)).toEqual({ airflowDirection: false, auto: true, multiSpeed: true, rocking: false, step: true, wind: false });
    expect(featuresFor(device, FanControl)).toEqual({ airflowDirection: false, auto: true, multiSpeed: true, rocking: false, step: true, wind: false });
    expect(featuresFor(device, FanControl.id)).toEqual({ airflowDirection: false, auto: true, multiSpeed: true, rocking: false, step: true, wind: false });
    expect(featuresFor(device, 'FanControl')).toEqual({ airflowDirection: false, auto: true, multiSpeed: true, rocking: false, step: true, wind: false });

    await add(device);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).auto).toBe(true);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).step).toBe(true);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).multiSpeed).toBe(true);
    expect(device.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Off);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createCompleteFanControlClusterServer', async () => {
    const device = new MatterbridgeEndpoint(fan, { id: 'Fan4' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultGroupsClusterServer();
    device.createCompleteFanControlClusterServer();
    expect(device.hasAttributeServer(FanControl, 'fanMode')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'percentSetting')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'speedSetting')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'rockSupport')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'windSupport')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'airflowDirection')).toBe(true);
    expect(featuresFor(device, FanControlServer)).toEqual({ airflowDirection: true, auto: true, multiSpeed: true, rocking: true, step: true, wind: true });
    expect(featuresFor(device, FanControl)).toEqual({ airflowDirection: true, auto: true, multiSpeed: true, rocking: true, step: true, wind: true });
    expect(featuresFor(device, FanControl.id)).toEqual({ airflowDirection: true, auto: true, multiSpeed: true, rocking: true, step: true, wind: true });
    expect(featuresFor(device, 'FanControl')).toEqual({ airflowDirection: true, auto: true, multiSpeed: true, rocking: true, step: true, wind: true });

    await add(device);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).auto).toBe(true);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).step).toBe(true);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).multiSpeed).toBe(true);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).rocking).toBe(true);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).wind).toBe(true);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).airflowDirection).toBe(true);
    expect(device.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Off);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createOnOffFanControlClusterServer', async () => {
    const device = new MatterbridgeEndpoint(fan, { id: 'Fan5' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultGroupsClusterServer();
    device.createOnOffFanControlClusterServer();
    expect(device.hasAttributeServer(FanControl, 'fanMode')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'percentSetting')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'speedSetting')).toBe(false);
    expect(device.hasAttributeServer(FanControl, 'rockSupport')).toBe(false);
    expect(device.hasAttributeServer(FanControl, 'windSupport')).toBe(false);
    expect(device.hasAttributeServer(FanControl, 'airflowDirection')).toBe(false);
    expect(featuresFor(device, FanControlServer)).toEqual({ airflowDirection: false, auto: false, multiSpeed: false, rocking: false, step: false, wind: false });
    expect(featuresFor(device, FanControl)).toEqual({ airflowDirection: false, auto: false, multiSpeed: false, rocking: false, step: false, wind: false });
    expect(featuresFor(device, FanControl.id)).toEqual({ airflowDirection: false, auto: false, multiSpeed: false, rocking: false, step: false, wind: false });
    expect(featuresFor(device, 'FanControl')).toEqual({ airflowDirection: false, auto: false, multiSpeed: false, rocking: false, step: false, wind: false });

    await add(device);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).auto).toBe(false);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).step).toBe(false);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).multiSpeed).toBe(false);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).rocking).toBe(false);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).wind).toBe(false);
    expect((device.getAttribute(FanControl.id, 'featureMap') as Record<string, boolean>).airflowDirection).toBe(false);
    expect(device.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Off);
    // The featureless MatterbridgeFanControlServer rejects a FanMode outside the OffHigh FanModeSequence (Matter 1.6.1 Application Cluster § 4.4.6.1).
    await expect(device.setAttribute(FanControl.id, 'fanMode', FanControl.FanMode.Low)).rejects.toMatchObject({ code: Status.ConstraintError });
    await device.setAttribute(FanControl.id, 'fanMode', FanControl.FanMode.High);
    // Matter 1.6.1 Application Cluster § 4.4.6.3.1: FanMode High moves PercentSetting into the High range, which spans 1-100 for the OffHigh sequence.
    expect(device.getAttribute(FanControl.id, 'percentSetting')).toBeGreaterThan(0);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultHepaFilterMonitoringClusterServer', async () => {
    const device = new MatterbridgeEndpoint(airPurifier, { id: 'AirPurifier' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createBaseFanControlClusterServer();
    device.createDefaultHepaFilterMonitoringClusterServer();
    device.createDefaultActivatedCarbonFilterMonitoringClusterServer();
    expect(device.hasAttributeServer(FanControl, 'fanMode')).toBe(true);
    expect(device.hasAttributeServer(HepaFilterMonitoring, 'changeIndication')).toBe(true);
    expect(device.hasAttributeServer(ActivatedCarbonFilterMonitoring, 'changeIndication')).toBe(true);

    await add(device);
    expect(device.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Off);
    expect(device.getAttribute(HepaFilterMonitoring.id, 'changeIndication')).toBe(ResourceMonitoring.ChangeIndication.Ok);
    expect(device.getAttribute(ActivatedCarbonFilterMonitoring.id, 'changeIndication')).toBe(ResourceMonitoring.ChangeIndication.Ok);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultWaterTankLevelMonitoringClusterServer', async () => {
    // Water Tank Level Monitoring is only optional on the Humidifier/Dehumidifier device type (Matter 1.7, not yet
    // available in this SDK), so onOffLight is used here as a plain scaffold for the cluster server itself.
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'WaterTank' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultWaterTankLevelMonitoringClusterServer();
    expect(device.hasAttributeServer(WaterTankLevelMonitoring, 'changeIndication')).toBe(true);

    await add(device);
    expect(device.getAttribute(WaterTankLevelMonitoring.id, 'changeIndication')).toBe(ResourceMonitoring.ChangeIndication.Ok);
  });

  test('createDefaultTemperatureAlarmClusterServer', async () => {
    // Temperature Alarm is provisional in Matter 1.6.1 (Matter 1.6.1 Application Cluster § 2.17.3) and no device type lists it yet, so temperatureSensor
    // is used here as a plain scaffold for the cluster server itself.
    const device = new MatterbridgeEndpoint(temperatureSensor, { id: 'TempAlarm' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultTemperatureAlarmClusterServer();
    expect(device.hasAttributeServer(TemperatureAlarm, 'mask')).toBe(true);
    expect(device.hasAttributeServer(TemperatureAlarm, 'latch')).toBe(true);
    expect(device.hasAttributeServer(TemperatureAlarm, 'state')).toBe(true);
    expect(device.hasAttributeServer(TemperatureAlarm, 'supported')).toBe(true);
    expect(device.hasAttributeServer(TemperatureAlarm, 'criticalOverTemperatureThreshold')).toBe(true);
    expect(device.hasAttributeServer(TemperatureAlarm, 'criticalUnderTemperatureThreshold')).toBe(true);
    // MajorThreshold and MinorThreshold are not enabled, so their thresholds are absent.
    expect(device.hasAttributeServer(TemperatureAlarm, 'majorOverTemperatureThreshold')).toBe(false);
    expect(device.hasAttributeServer(TemperatureAlarm, 'minorUnderTemperatureThreshold')).toBe(false);

    await add(device);
    const noAlarm = {
      criticalOverTemperatureAlarm: false,
      majorOverTemperatureAlarm: false,
      minorOverTemperatureAlarm: false,
      minorUnderTemperatureAlarm: false,
      majorUnderTemperatureAlarm: false,
      criticalUnderTemperatureAlarm: false,
    };
    const criticalAlarms = { ...noAlarm, criticalOverTemperatureAlarm: true, criticalUnderTemperatureAlarm: true };
    expect(device.getAttribute(TemperatureAlarm.id, 'criticalOverTemperatureThreshold')).toBe(6000);
    expect(device.getAttribute(TemperatureAlarm.id, 'criticalUnderTemperatureThreshold')).toBe(-1000);
    // Matter 1.6.1 Application Cluster § 1.15.6.4: the Mask, Latch and State bits of an unsupported alarm are false.
    expect(device.getAttribute(TemperatureAlarm.id, 'supported')).toEqual(criticalAlarms);
    expect(device.getAttribute(TemperatureAlarm.id, 'mask')).toEqual(criticalAlarms);
    expect(device.getAttribute(TemperatureAlarm.id, 'latch')).toEqual(noAlarm);
    expect(device.getAttribute(TemperatureAlarm.id, 'state')).toEqual(noAlarm);
    expect(device.getAttribute(TemperatureAlarm.id, 'acceptedCommandList')).toEqual([0, 1]);
  });

  test('createDefaultDoorLockClusterServer', async () => {
    const device = new MatterbridgeEndpoint(doorLock, { id: 'Lock' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultDoorLockClusterServer();
    expect(device.hasAttributeServer(DoorLock, 'operatingMode')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'lockState')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'lockType')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'actuatorEnabled')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'numberOfWeekDaySchedulesSupportedPerUser')).toBe(false);
    expect(device.hasAttributeServer(DoorLock, 'numberOfYearDaySchedulesSupportedPerUser')).toBe(false);
    expect(device.hasAttributeServer(DoorLock, 'numberOfHolidaySchedulesSupported')).toBe(false);

    await add(device);
    expect(device.getAttribute(DoorLock.id, 'lockState')).toBe(DoorLock.LockState.Locked);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultDoorLockClusterServer with access schedules', async () => {
    const device = new MatterbridgeEndpoint(doorLock, { id: 'ScheduleLock' });
    device.createDefaultIdentifyClusterServer();
    device.createDefaultDoorLockClusterServer(DoorLock.LockState.Locked, DoorLock.LockType.DeadBolt, 0, 2, 3, 4);

    expect(device.hasAttributeServer(DoorLock, 'numberOfWeekDaySchedulesSupportedPerUser')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'numberOfYearDaySchedulesSupportedPerUser')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'numberOfHolidaySchedulesSupported')).toBe(true);

    await add(device);
    expect(device.getAttribute(DoorLock.id, 'numberOfWeekDaySchedulesSupportedPerUser')).toBe(2);
    expect(device.getAttribute(DoorLock.id, 'numberOfYearDaySchedulesSupportedPerUser')).toBe(3);
    expect(device.getAttribute(DoorLock.id, 'numberOfHolidaySchedulesSupported')).toBe(4);
  });

  test('createUserPinDoorLockClusterServer', async () => {
    const device = new MatterbridgeEndpoint(doorLock, { id: 'UserPinLock' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createUserPinDoorLockClusterServer();
    expect(device.hasAttributeServer(DoorLock, 'operatingMode')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'lockState')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'lockType')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'actuatorEnabled')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'numberOfWeekDaySchedulesSupportedPerUser')).toBe(false);
    expect(device.hasAttributeServer(DoorLock, 'numberOfYearDaySchedulesSupportedPerUser')).toBe(false);
    expect(device.hasAttributeServer(DoorLock, 'numberOfHolidaySchedulesSupported')).toBe(false);
    expect(device.hasAttributeServer(DoorLock, 'expiringUserTimeout')).toBe(false);
    expect(device.hasAttributeServer(DoorLock, 'numberOfRfidUsersSupported')).toBe(false);

    await add(device);
    expect(device.getAttribute(DoorLock.id, 'lockState')).toBe(DoorLock.LockState.Locked);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createUserPinDoorLockClusterServer with access schedules', async () => {
    const device = new MatterbridgeEndpoint(doorLock, { id: 'UserPinScheduleLock' });
    device.createDefaultIdentifyClusterServer();
    device.createUserPinDoorLockClusterServer(DoorLock.LockState.Locked, DoorLock.LockType.DeadBolt, 0, 4, 10, 2, 3, 4);

    expect(device.hasAttributeServer(DoorLock, 'numberOfWeekDaySchedulesSupportedPerUser')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'numberOfYearDaySchedulesSupportedPerUser')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'numberOfHolidaySchedulesSupported')).toBe(true);

    await add(device);
    expect(device.getAttribute(DoorLock.id, 'numberOfWeekDaySchedulesSupportedPerUser')).toBe(2);
    expect(device.getAttribute(DoorLock.id, 'numberOfYearDaySchedulesSupportedPerUser')).toBe(3);
    expect(device.getAttribute(DoorLock.id, 'numberOfHolidaySchedulesSupported')).toBe(4);
  });

  test('createUserPinDoorLockClusterServer with expiring user timeout', async () => {
    const device = new MatterbridgeEndpoint(doorLock, { id: 'UserPinExpiringUserLock' });
    device.createDefaultIdentifyClusterServer();
    device.createUserPinDoorLockClusterServer(DoorLock.LockState.Locked, DoorLock.LockType.DeadBolt, 0, 4, 10, undefined, undefined, undefined, 30);

    expect(device.hasAttributeServer(DoorLock, 'expiringUserTimeout')).toBe(true);

    await add(device);
    expect(device.getAttribute(DoorLock.id, 'expiringUserTimeout')).toBe(30);
  });

  test('createUserPinDoorLockClusterServer with RFID credential support', async () => {
    const device = new MatterbridgeEndpoint(doorLock, { id: 'UserPinRfidLock' });
    device.createDefaultIdentifyClusterServer();
    device.createUserPinDoorLockClusterServer(DoorLock.LockState.Locked, DoorLock.LockType.DeadBolt, 0, 4, 10, undefined, undefined, undefined, undefined, 10);

    expect(device.hasAttributeServer(DoorLock, 'numberOfRfidUsersSupported')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'minRfidCodeLength')).toBe(true);
    expect(device.hasAttributeServer(DoorLock, 'maxRfidCodeLength')).toBe(true);

    await add(device);
    expect(device.getAttribute(DoorLock.id, 'numberOfRfidUsersSupported')).toBe(10);
    expect(device.getAttribute(DoorLock.id, 'minRfidCodeLength')).toBe(8);
    expect(device.getAttribute(DoorLock.id, 'maxRfidCodeLength')).toBe(20);
    // See doorLockServer.test.ts "User RFID set and clear credential" for the SetCredential/GetCredentialStatus/ClearCredential round trip.
  });

  test('createUserPinDoorLockClusterServer with custom RFID code length', async () => {
    const device = new MatterbridgeEndpoint(doorLock, { id: 'UserPinRfidCodeLengthLock' });
    device.createDefaultIdentifyClusterServer();
    device.createUserPinDoorLockClusterServer(DoorLock.LockState.Locked, DoorLock.LockType.DeadBolt, 0, 4, 10, undefined, undefined, undefined, undefined, 5, 4, 10);

    await add(device);
    expect(device.getAttribute(DoorLock.id, 'numberOfRfidUsersSupported')).toBe(5);
    expect(device.getAttribute(DoorLock.id, 'minRfidCodeLength')).toBe(4);
    expect(device.getAttribute(DoorLock.id, 'maxRfidCodeLength')).toBe(10);
  });

  test('createDefaultModeSelectClusterServer', async () => {
    const device = new MatterbridgeEndpoint(modeSelect, { id: 'ModeSelect' });
    expect(device).toBeDefined();
    device.createDefaultModeSelectClusterServer(
      'Night mode',
      [
        { label: 'Led ON', mode: 0, semanticTags: [] },
        { label: 'Led OFF', mode: 1, semanticTags: [] },
      ],
      0,
      0,
    );
    expect(device.hasAttributeServer(ModeSelect, 'description')).toBe(true);
    expect(device.hasAttributeServer(ModeSelect, 'supportedModes')).toBe(true);
    expect(device.hasAttributeServer(ModeSelect, 'currentMode')).toBe(true);

    await add(device);
    expect(device.getAttribute(ModeSelect.id, 'currentMode')).toBe(0);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultValveConfigurationAndControlClusterServer', async () => {
    const device = new MatterbridgeEndpoint(waterValve, { id: 'Valve' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultValveConfigurationAndControlClusterServer();
    expect(device.hasAttributeServer(ValveConfigurationAndControl, 'currentState')).toBe(true);
    expect(device.hasAttributeServer(ValveConfigurationAndControl, 'targetState')).toBe(true);
    expect(device.hasAttributeServer(ValveConfigurationAndControl, 'currentLevel')).toBe(true);
    expect(device.hasAttributeServer(ValveConfigurationAndControl, 'targetLevel')).toBe(true);

    await add(device);
    expect(device.getAttribute(ValveConfigurationAndControl.id, 'currentState')).toBe(ValveConfigurationAndControl.ValveState.Closed);
    expect(device.getAttribute(ValveConfigurationAndControl.id, 'currentLevel')).toBe(0);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createOnOffValveConfigurationAndControlClusterServer', async () => {
    const device = new MatterbridgeEndpoint(waterValve, { id: 'OnOffValve' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createOnOffValveConfigurationAndControlClusterServer();
    expect(device.hasAttributeServer(ValveConfigurationAndControl, 'currentState')).toBe(true);
    expect(device.hasAttributeServer(ValveConfigurationAndControl, 'targetState')).toBe(true);
    expect(device.hasAttributeServer(ValveConfigurationAndControl, 'currentLevel')).toBe(false);
    expect(device.hasAttributeServer(ValveConfigurationAndControl, 'targetLevel')).toBe(false);

    await add(device);
    expect(device.getAttribute(ValveConfigurationAndControl.id, 'currentState')).toBe(ValveConfigurationAndControl.ValveState.Closed);
    expect(device.getAttribute(ValveConfigurationAndControl.id, 'featureMap')).toEqual({ timeSync: false, level: false });
  });

  test('createDefaultPumpConfigurationAndControlClusterServer', async () => {
    const device = new MatterbridgeEndpoint(pump, { id: 'Pump' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createOnOffClusterServer();
    device.createDefaultPumpConfigurationAndControlClusterServer();
    expect(device.hasAttributeServer(PumpConfigurationAndControl.id, 'operationMode')).toBe(true);
    expect(device.hasAttributeServer(PumpConfigurationAndControl.id, 'effectiveControlMode')).toBe(true);
    expect(device.hasAttributeServer(PumpConfigurationAndControl.id, 'effectiveOperationMode')).toBe(true);

    await add(device);
    expect(device.getAttribute(PumpConfigurationAndControl.id, 'operationMode')).toBe(PumpConfigurationAndControl.OperationMode.Normal);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultSmokeCOAlarmClusterServer', async () => {
    const device = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'SmokeAlarm' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultSmokeCOAlarmClusterServer();
    expect(device.hasAttributeServer(SmokeCoAlarm.id, 'smokeState')).toBe(true);
    expect(device.hasAttributeServer(SmokeCoAlarm.id, 'coState')).toBe(true);
    expect(device.hasAttributeServer(SmokeCoAlarm.id, 'batteryAlert')).toBe(true);
    expect(device.hasAttributeServer(SmokeCoAlarm.id, 'endOfServiceAlert')).toBe(true);

    await add(device);
    expect(device.getAttribute(SmokeCoAlarm.id, 'smokeState')).toBe(SmokeCoAlarm.AlarmState.Normal);
    expect(device.getAttribute(SmokeCoAlarm.id, 'coState')).toBe(SmokeCoAlarm.AlarmState.Normal);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultSmokeCOAlarmClusterServer with initial alarms', async () => {
    const smokeDevice = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'SmokeAlarmWarning' });
    smokeDevice.createDefaultIdentifyClusterServer();
    smokeDevice.createDefaultSmokeCOAlarmClusterServer(SmokeCoAlarm.AlarmState.Warning, SmokeCoAlarm.AlarmState.Critical);
    await add(smokeDevice);
    expect(smokeDevice.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.SmokeAlarm);

    const coDevice = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'CoAlarmCritical' });
    coDevice.createDefaultIdentifyClusterServer();
    coDevice.createDefaultSmokeCOAlarmClusterServer(SmokeCoAlarm.AlarmState.Normal, SmokeCoAlarm.AlarmState.Critical);
    await add(coDevice);
    expect(coDevice.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.CoAlarm);
  });

  test('createDefaultSmokeCOAlarmClusterServer smoke only', async () => {
    const device = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'SmokeAlarmSmokeOnly' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createSmokeOnlySmokeCOAlarmClusterServer();
    expect(device.hasAttributeServer(SmokeCoAlarm.id, 'smokeState')).toBe(true);
    expect(device.hasAttributeServer(SmokeCoAlarm.id, 'coState')).toBe(false);
    expect(device.hasAttributeServer(SmokeCoAlarm.id, 'batteryAlert')).toBe(true);
    expect(device.hasAttributeServer(SmokeCoAlarm.id, 'endOfServiceAlert')).toBe(true);

    await add(device);
    expect(device.getAttribute(SmokeCoAlarm.id, 'smokeState')).toBe(SmokeCoAlarm.AlarmState.Normal);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultSmokeCOAlarmClusterServer smoke only critical', async () => {
    const device = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'SmokeAlarmSmokeOnlyCritical' });
    device.createDefaultIdentifyClusterServer();
    device.createSmokeOnlySmokeCOAlarmClusterServer(SmokeCoAlarm.AlarmState.Critical);
    await add(device);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.SmokeAlarm);
  });

  test('createDefaultSmokeCOAlarmClusterServer co only', async () => {
    const device = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'SmokeAlarmCoOnly' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createCoOnlySmokeCOAlarmClusterServer();
    expect(device.hasAttributeServer(SmokeCoAlarm.id, 'smokeState')).toBe(false);
    expect(device.hasAttributeServer(SmokeCoAlarm.id, 'coState')).toBe(true);
    expect(device.hasAttributeServer(SmokeCoAlarm.id, 'batteryAlert')).toBe(true);
    expect(device.hasAttributeServer(SmokeCoAlarm.id, 'endOfServiceAlert')).toBe(true);

    await add(device);
    expect(device.getAttribute(SmokeCoAlarm.id, 'coState')).toBe(SmokeCoAlarm.AlarmState.Normal);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultSmokeCOAlarmClusterServer co only critical', async () => {
    const device = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'SmokeAlarmCoOnlyCritical' });
    device.createDefaultIdentifyClusterServer();
    device.createCoOnlySmokeCOAlarmClusterServer(SmokeCoAlarm.AlarmState.Critical);
    await add(device);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.CoAlarm);
  });

  test('createDefaultSwitchClusterServer', async () => {
    const device = new MatterbridgeEndpoint(genericSwitch, { id: 'SwitchMomentary' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultSwitchClusterServer();
    expect(device.hasAttributeServer(Switch.id, 'numberOfPositions')).toBe(true);
    expect(device.hasAttributeServer(Switch.id, 'currentPosition')).toBe(true);
    expect(device.hasAttributeServer(Switch.id, 'multiPressMax')).toBe(true);

    await device.triggerSwitchEvent('Single', device.log);
    await device.triggerSwitchEvent('Double', device.log);
    await device.triggerSwitchEvent('Long', device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Endpoint number not assigned on endpoint'));

    await add(device);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);

    await device.triggerSwitchEvent('Press', device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('triggerSwitchEvent Press error: Switch cluster with LatchingSwitch not found'));

    expect((device.getAttribute(Switch.id, 'featureMap') as Record<string, boolean>).momentarySwitch).toBe(true);
    expect((device.getAttribute(Switch.id, 'featureMap') as Record<string, boolean>).momentarySwitchRelease).toBe(true);
    expect((device.getAttribute(Switch.id, 'featureMap') as Record<string, boolean>).momentarySwitchLongPress).toBe(true);
    expect((device.getAttribute(Switch.id, 'featureMap') as Record<string, boolean>).momentarySwitchMultiPress).toBe(true);
    expect((device.getAttribute(Switch.id, 'featureMap') as Record<string, boolean>).latchingSwitch).toBe(false);

    loggerLogSpy.mockClear();
    await device.triggerSwitchEvent('Single', device.log);
    await device.triggerSwitchEvent('Double', device.log);
    await device.triggerSwitchEvent('Long', device.log);
    expect(loggerLogSpy).not.toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Endpoint number not assigned on endpoint'));
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
    // Errors logged on purpose by this test
    expect(loggerErrorSpy).toHaveBeenCalledTimes(4);
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('triggerSwitchEvent Single error: Endpoint number not assigned on endpoint SwitchMomentary:undefined'),
    );
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('triggerSwitchEvent Double error: Endpoint number not assigned on endpoint SwitchMomentary:undefined'),
    );
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(3, expect.stringContaining('triggerSwitchEvent Long error: Endpoint number not assigned on endpoint SwitchMomentary:undefined'));
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining('triggerSwitchEvent Press error: Switch cluster with LatchingSwitch not found on endpoint SwitchMomentary:'),
    );
    loggerErrorSpy.mockClear();
  });

  test('createDefaultMomentarySwitchClusterServer', async () => {
    const device = new MatterbridgeEndpoint(genericSwitch, { id: 'SwitchMomentarySingle' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultMomentarySwitchClusterServer();
    expect(device.hasAttributeServer(Switch.id, 'numberOfPositions')).toBe(true);
    expect(device.hasAttributeServer(Switch.id, 'currentPosition')).toBe(true);
    expect(device.hasAttributeServer(Switch.id, 'multiPressMax')).toBe(false);

    await device.triggerSwitchEvent('Single', device.log);
    await device.triggerSwitchEvent('Double', device.log);
    await device.triggerSwitchEvent('Long', device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Endpoint number not assigned on endpoint'));

    await add(device);
    // expect((matterbridge as any).frontend.getClusterTextFromDevice(device)).toBe('Position: 0');

    expect((device.getAttribute(Switch.id, 'featureMap') as Record<string, boolean>).momentarySwitch).toBe(true);
    expect((device.getAttribute(Switch.id, 'featureMap') as Record<string, boolean>).momentarySwitchRelease).toBe(false);
    expect((device.getAttribute(Switch.id, 'featureMap') as Record<string, boolean>).momentarySwitchLongPress).toBe(false);
    expect((device.getAttribute(Switch.id, 'featureMap') as Record<string, boolean>).momentarySwitchMultiPress).toBe(false);
    expect((device.getAttribute(Switch.id, 'featureMap') as Record<string, boolean>).latchingSwitch).toBe(false);

    loggerLogSpy.mockClear();
    await device.triggerSwitchEvent('Single', device.log);
    expect(loggerLogSpy).not.toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Endpoint number not assigned on endpoint'));
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.INFO,
      expect.stringContaining(`${db}Trigger endpoint ${or}${device.id}:${device.number}${db} event ${hk}Switch.SinglePress${db}`),
    );
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
    // Errors logged on purpose by this test
    expect(loggerErrorSpy).toHaveBeenCalledTimes(3);
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('triggerSwitchEvent Single error: Endpoint number not assigned on endpoint SwitchMomentarySingle:undefined'),
    );
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('triggerSwitchEvent Double error: Endpoint number not assigned on endpoint SwitchMomentarySingle:undefined'),
    );
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('triggerSwitchEvent Long error: Endpoint number not assigned on endpoint SwitchMomentarySingle:undefined'),
    );
    loggerErrorSpy.mockClear();
  });

  test('createDefaultLatchingSwitchClusterServer', async () => {
    const device = new MatterbridgeEndpoint(genericSwitch, { id: 'SwitchLatching' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultLatchingSwitchClusterServer();
    expect(device.hasAttributeServer(Switch.id, 'numberOfPositions')).toBe(true);
    expect(device.hasAttributeServer(Switch.id, 'currentPosition')).toBe(true);
    expect(device.hasAttributeServer(Switch.id, 'multiPressMax')).toBe(false);

    await device.triggerSwitchEvent('Press', device.log);
    await device.triggerSwitchEvent('Release', device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Endpoint number not assigned on endpoint'));

    await add(device);

    await device.triggerSwitchEvent('Single', device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('triggerSwitchEvent Single error: Switch cluster with MomentarySwitch not found'));

    expect((device.getAttribute(Switch.id, 'featureMap') as Record<string, boolean>).momentarySwitch).toBe(false);
    expect((device.getAttribute(Switch.id, 'featureMap') as Record<string, boolean>).latchingSwitch).toBe(true);

    loggerLogSpy.mockClear();
    await device.triggerSwitchEvent('Press', device.log);
    await device.triggerSwitchEvent('Release', device.log);
    expect(loggerLogSpy).not.toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Endpoint number not assigned on endpoint'));
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
    // Errors logged on purpose by this test
    expect(loggerErrorSpy).toHaveBeenCalledTimes(3);
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(1, expect.stringContaining('triggerSwitchEvent Press error: Endpoint number not assigned on endpoint SwitchLatching:undefined'));
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('triggerSwitchEvent Release error: Endpoint number not assigned on endpoint SwitchLatching:undefined'),
    );
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('triggerSwitchEvent Single error: Switch cluster with MomentarySwitch not found on endpoint SwitchLatching:'),
    );
    loggerErrorSpy.mockClear();
  });

  test('createDefaultBooleanStateServer', async () => {
    const device = new MatterbridgeEndpoint(contactSensor, { id: 'ContactSensor' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultBooleanStateClusterServer(false);
    expect(device.hasAttributeServer(BooleanState.id, 'stateValue')).toBe(true);
    expect(device.hasAttributeServer('BooleanState', 'StateValue')).toBe(true);

    let called = false;
    device.subscribeAttribute(
      BooleanState.id,
      'stateValue',
      (value) => {
        called = true;
      },
      device.log,
    );
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringContaining(`${db}Subscribed endpoint`));

    vi.clearAllMocks();
    await device.triggerEvent(BooleanStateConfiguration.id, 'stateChange', { stateValue: true });
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.ERROR,
      expect.stringContaining(`triggerEvent ${hk}stateChange${er} error: cluster not found on endpoint ${or}ContactSensor${er}:${or}undefined${er}`),
    );

    vi.clearAllMocks();
    await device.triggerEvent(BooleanState.id, 'stateChange', { stateValue: true });
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.ERROR,
      expect.stringContaining(`triggerEvent ${hk}booleanState.stateChange${er} error: Endpoint ${or}ContactSensor${er}:${or}undefined${er} is in the ${BLUE}inactive${er} state`),
    );

    vi.clearAllMocks();
    await device.setAttribute(BooleanState.id, 'stateValue', true);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`setAttribute ${hk}booleanState.stateValue${er} error: Endpoint`));

    await add(device);

    const stateChangeEvents: unknown[] = [];
    const stateChange = device.eventsOf('booleanState').stateChange;
    expect(stateChange).toBeDefined();
    stateChange?.on((event) => {
      stateChangeEvents.push(event);
    });

    expect(device.getAttribute(BooleanState.id, 'stateValue')).toBe(false);
    await device.setAttribute(BooleanState.id, 'stateValue', true);
    expect(called).toBe(true);
    expect(stateChangeEvents).toHaveLength(1);
    expect(stateChangeEvents[0]).toEqual({ stateValue: true });

    vi.clearAllMocks();
    await device.setAttribute(BooleanStateConfiguration.id, 'stateValue', true, device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`setAttribute ${hk}stateValue${er} error`));

    vi.clearAllMocks();
    await device.setAttribute(BooleanState.id, 'state', true, device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`setAttribute error: Attribute ${hk}state${er} not found`));

    vi.clearAllMocks();
    device.getAttribute(BooleanStateConfiguration.id, 'state', device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`getAttribute ${hk}state${er} error: cluster not found on endpoint`));

    vi.clearAllMocks();
    device.getAttribute(BooleanState.id, 'state', device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`getAttribute error: Attribute ${hk}state${er} not found`));

    device.subscribeAttribute(
      BooleanStateConfiguration.id,
      'stateValue',
      (value) => {
        //
      },
      device.log,
    );
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`subscribeAttribute ${hk}stateValue${er} error`));

    device.subscribeAttribute(
      BooleanState.id,
      'state',
      (value) => {
        //
      },
      device.log,
    );
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`subscribeAttribute error: Attribute ${hk}state${er} not found`));

    vi.clearAllMocks();
    await device.triggerEvent(BooleanState, 'stateChange', { stateValue: true }, device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringContaining(`${db}Trigger event ${hk}BooleanState${db}.${hk}stateChange${db} with`));

    vi.clearAllMocks();
    await device.triggerEvent(BooleanState.id, 'stateChange', { stateValue: true }, device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringContaining(`${db}Trigger event ${hk}BooleanState${db}.${hk}stateChange${db} with`));

    vi.clearAllMocks();
    await device.triggerEvent(BooleanStateServer, 'stateChange', { stateValue: true }, device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringContaining(`${db}Trigger event ${hk}BooleanState${db}.${hk}stateChange${db} with`));

    vi.clearAllMocks();
    await device.triggerEvent('BooleanState', 'stateChange', { stateValue: true }, device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringContaining(`${db}Trigger event ${hk}BooleanState${db}.${hk}stateChange${db} with`));

    vi.clearAllMocks();
    await device.triggerEvent('booleanState', 'stateChange', { stateValue: true }, device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringContaining(`${db}Trigger event ${hk}BooleanState${db}.${hk}stateChange${db} with`));

    vi.clearAllMocks();
    await device.triggerEvent(BooleanStateConfiguration.id, 'stateChange', { stateValue: true });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`triggerEvent ${hk}stateChange${er} error: cluster not found on endpoint`));

    vi.clearAllMocks();
    await device.triggerEvent(BooleanState.id, 'state', { stateValue: true });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`triggerEvent ${hk}state${er} error: cluster booleanState not found on endpoint`));
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
    // Errors logged on purpose by this test
    expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining(`triggerEvent ${hk}state${er} error: cluster booleanState not found on endpoint ${or}ContactSensor${er}`),
    );
    loggerErrorSpy.mockClear();
  });

  test('createDefaultBooleanStateConfigurationClusterServer for waterFreezeDetector', async () => {
    const device = new MatterbridgeEndpoint([waterFreezeDetector, powerSource], { id: 'WaterFreezeDetector' });
    expect(device).toBeDefined();
    expect(device.behaviors.optionsFor(DescriptorBehavior)).toEqual({
      deviceTypeList: [
        { deviceType: waterFreezeDetector.code, revision: waterFreezeDetector.revision },
        { deviceType: powerSource.code, revision: powerSource.revision },
      ],
    });
    device.createDefaultPowerSourceWiredClusterServer();
    expect(device.hasClusterServer(PowerSource.id)).toBe(true);
    device.createDefaultIdentifyClusterServer();
    device.createDefaultBooleanStateClusterServer();
    device.createDefaultBooleanStateConfigurationClusterServer();
    expect(device.hasAttributeServer(BooleanState.id, 'stateValue')).toBe(true);
    expect(device.hasAttributeServer(BooleanStateConfiguration.id, 'currentSensitivityLevel')).toBe(true);

    await add(device);

    expect(device.getAttribute(BooleanState.id, 'stateValue')).toBe(true);
    expect(device.getAttribute(BooleanStateConfiguration.id, 'currentSensitivityLevel')).toBe(1);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultBooleanStateConfigurationClusterServer for waterLeakDetector', async () => {
    const device = new MatterbridgeEndpoint([waterLeakDetector, powerSource], { id: 'WaterLeakDetector' });
    expect(device).toBeDefined();
    expect(device.behaviors.optionsFor(DescriptorBehavior)).toEqual({
      deviceTypeList: [
        { deviceType: waterLeakDetector.code, revision: waterLeakDetector.revision },
        { deviceType: powerSource.code, revision: powerSource.revision },
      ],
    });
    device.createDefaultPowerSourceReplaceableBatteryClusterServer();
    expect(device.hasClusterServer(PowerSource.id)).toBe(true);
    device.createDefaultIdentifyClusterServer();
    device.createDefaultBooleanStateClusterServer();
    device.createDefaultBooleanStateConfigurationClusterServer();
    expect(device.hasAttributeServer(BooleanState.id, 'stateValue')).toBe(true);
    expect(device.hasAttributeServer(BooleanStateConfiguration.id, 'currentSensitivityLevel')).toBe(true);

    await add(device);

    expect(device.getAttribute(BooleanState.id, 'stateValue')).toBe(true);
    expect(device.getAttribute(BooleanStateConfiguration.id, 'currentSensitivityLevel')).toBe(1);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultBooleanStateConfigurationClusterServer for rainSensor', async () => {
    const device = new MatterbridgeEndpoint([rainSensor, powerSource], { id: 'RainSensor' });
    expect(device).toBeDefined();
    expect(device.behaviors.optionsFor(DescriptorBehavior)).toEqual({
      deviceTypeList: [
        { deviceType: rainSensor.code, revision: rainSensor.revision },
        { deviceType: powerSource.code, revision: powerSource.revision },
      ],
    });
    device.createDefaultPowerSourceRechargeableBatteryClusterServer();
    expect(device.hasClusterServer(PowerSource.id)).toBe(true);
    device.createDefaultIdentifyClusterServer();
    device.createDefaultBooleanStateClusterServer();
    device.createDefaultBooleanStateConfigurationClusterServer();
    expect(device.hasAttributeServer(BooleanState.id, 'stateValue')).toBe(true);
    expect(device.hasAttributeServer(BooleanStateConfiguration.id, 'currentSensitivityLevel')).toBe(true);

    await add(device);

    expect(device.getAttribute(BooleanState.id, 'stateValue')).toBe(true);
    expect(device.getAttribute(BooleanStateConfiguration.id, 'currentSensitivityLevel')).toBe(1);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultPowerSourceRechargeableBatteryClusterServer forwards the optional rechargeable battery attributes', () => {
    const device = new MatterbridgeEndpoint([powerSource], { id: 'RechargeableBatteryAttributes' });
    device.createDefaultPowerSourceRechargeableBatteryClusterServer(80, PowerSource.BatChargeLevel.Ok, 24_000, PowerSource.BatReplaceability.Unspecified, 200_000, null, null, []);
    expect(device.getClusterServerOptions(PowerSource.id)).toMatchObject({
      batPercentRemaining: 160,
      batVoltage: 24_000,
      batCapacity: 200_000,
      batTimeToFullCharge: null,
      batChargingCurrent: null,
      activeBatChargeFaults: [],
    });
  });

  test('createDefaultDeviceEnergyManagementClusterServer', async () => {
    const device = new MatterbridgeEndpoint([powerSource], { id: 'DeviceEnergyManagement' });
    expect(device).toBeDefined();
    device.createDefaultPowerSourceWiredClusterServer();
    device.createDefaultDeviceEnergyManagementClusterServer();
    expect(device.hasClusterServer(PowerSource.id)).toBe(true);

    await add(device);

    expect(device.getAttribute(PowerSource.id, 'description')).toBe('AC Power');
    expect(device.getAttribute(PowerSource.id, 'status')).toBe(PowerSource.PowerSourceStatus.Active);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('power source wired', async () => {
    const device = new MatterbridgeEndpoint([powerSource], { id: 'PowerSourceWired' });
    expect(device).toBeDefined();
    device.createDefaultPowerSourceWiredClusterServer();
    expect(device.hasClusterServer(PowerSource.id)).toBe(true);

    await add(device);

    expect(device.getAttribute(PowerSource.id, 'description')).toBe('AC Power');
    expect(device.getAttribute(PowerSource.id, 'status')).toBe(PowerSource.PowerSourceStatus.Active);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('power source battery', async () => {
    const device = new MatterbridgeEndpoint([powerSource], { id: 'PowerSourceBattery' });
    expect(device).toBeDefined();
    device.createDefaultPowerSourceBatteryClusterServer();
    expect(device.hasClusterServer(PowerSource.id)).toBe(true);

    // Test endpointList with child device
    const temp = device.addChildDeviceType('temperature', temperatureSensor);
    temp.createDefaultIdentifyClusterServer();
    temp.createDefaultTemperatureMeasurementClusterServer(2200);

    await add(device);

    expect(device.getAttribute(PowerSource.id, 'description')).toBe('Primary battery');
    expect(device.getAttribute(PowerSource.id, 'status')).toBe(PowerSource.PowerSourceStatus.Active);
    expect(device.getAttribute(PowerSource.id, 'batVoltage')).toBe(1500);
    expect(device.getAttribute(PowerSource.id, 'batPercentRemaining')).toBe(200);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);

    await flushAsync(3, 10, 0);
  });

  test('power source replaceable', async () => {
    const device = new MatterbridgeEndpoint([powerSource], { id: 'PowerSourceReplaceable' });
    expect(device).toBeDefined();
    device.createDefaultPowerSourceReplaceableBatteryClusterServer();
    expect(device.hasClusterServer(PowerSource.id)).toBe(true);

    await add(device);

    expect(device.getAttribute(PowerSource.id, 'batChargeLevel')).toBe(PowerSource.BatChargeLevel.Ok);
    expect(device.getAttribute(PowerSource.id, 'batReplaceability')).toBe(PowerSource.BatReplaceability.UserReplaceable);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('power source rechargeable', async () => {
    const device = new MatterbridgeEndpoint([powerSource], { id: 'PowerSourceRechargeable' });
    expect(device).toBeDefined();
    device.createDefaultPowerSourceRechargeableBatteryClusterServer();
    expect(device.hasClusterServer(PowerSource.id)).toBe(true);

    await add(device);

    expect(device.getAttribute(PowerSource.id, 'batChargeLevel')).toBe(PowerSource.BatChargeLevel.Ok);
    expect(device.getAttribute(PowerSource.id, 'batChargeState')).toBe(PowerSource.BatChargeState.IsNotCharging);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('power source wired with Dc current type', async () => {
    const device = new MatterbridgeEndpoint([powerSource], { id: 'PowerSourceWiredDc' });
    expect(device).toBeDefined();
    device.createDefaultPowerSourceWiredClusterServer(PowerSource.WiredCurrentType.Dc);
    expect(device.hasClusterServer(PowerSource.id)).toBe(true);

    await add(device);

    expect(device.getAttribute(PowerSource.id, 'description')).toBe('DC Power');
  });

  test('energy measurements for electricalSensor', async () => {
    const device = new MatterbridgeEndpoint([electricalSensor], { id: 'ElectricalSensor' });
    expect(device).toBeDefined();
    device.createDefaultPowerTopologyClusterServer();
    device.createDefaultElectricalEnergyMeasurementClusterServer(500);
    device.createDefaultElectricalPowerMeasurementClusterServer();
    expect(device.hasClusterServer(PowerTopology.id)).toBe(true);
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'cumulativeEnergyReset')).toBe(true);
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'cumulativeEnergyImported')).toBe(true);
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'cumulativeEnergyExported')).toBe(true);
    expect(device.hasAttributeServer(ElectricalPowerMeasurement.id, 'voltage')).toBe(true);
    expect(device.hasAttributeServer(ElectricalPowerMeasurement.id, 'activeCurrent')).toBe(true);
    expect(device.hasAttributeServer(ElectricalPowerMeasurement.id, 'activePower')).toBe(true);
    expect(device.hasAttributeServer(ElectricalPowerMeasurement.id, 'frequency')).toBe(true);

    await add(device);

    expect(device.getAttribute(ElectricalEnergyMeasurement.id, 'cumulativeEnergyImported')).toEqual({ energy: 500 });
    expect(device.getAttribute(ElectricalPowerMeasurement.id, 'voltage')).toBe(null);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('create PowerTopology cluster servers with all supported features', async () => {
    const nodeDevice = new MatterbridgeEndpoint([electricalSensor], { id: 'NodeTopologyElectricalSensor' });
    const treeDevice = new MatterbridgeEndpoint([electricalSensor], { id: 'TreeTopologyElectricalSensor' });
    const setDevice = new MatterbridgeEndpoint([electricalSensor], { id: 'SetTopologyElectricalSensor' });
    const dynamicDevice = new MatterbridgeEndpoint([electricalSensor], { id: 'DynamicPowerFlowElectricalSensor' });
    const availableEndpoints = [EndpointNumber(1), EndpointNumber(2)];
    const activeEndpoints = [EndpointNumber(2)];

    expect(nodeDevice.createDefaultPowerTopologyClusterServer(PowerTopology.Feature.NodeTopology)).toBe(nodeDevice);
    expect(treeDevice.createDefaultPowerTopologyClusterServer()).toBe(treeDevice);
    expect(setDevice.createDefaultPowerTopologyClusterServer(PowerTopology.Feature.SetTopology, availableEndpoints)).toBe(setDevice);
    expect(dynamicDevice.createDefaultPowerTopologyClusterServer(PowerTopology.Feature.DynamicPowerFlow, availableEndpoints, activeEndpoints)).toBe(dynamicDevice);

    await add(setDevice);
    await add(dynamicDevice);

    expect(nodeDevice.hasAttributeServer(PowerTopology.id, 'availableEndpoints')).toBe(false);
    expect(treeDevice.hasAttributeServer(PowerTopology.id, 'availableEndpoints')).toBe(false);
    expect(setDevice.getAttribute(PowerTopology.id, 'availableEndpoints')).toEqual(availableEndpoints);
    expect(setDevice.hasAttributeServer(PowerTopology.id, 'activeEndpoints')).toBe(false);
    expect(dynamicDevice.getAttribute(PowerTopology.id, 'availableEndpoints')).toEqual(availableEndpoints);
    expect(dynamicDevice.getAttribute(PowerTopology.id, 'activeEndpoints')).toEqual(activeEndpoints);
  });

  test('energy measurements for electricalSensor apparent', async () => {
    const device = new MatterbridgeEndpoint([electricalSensor], { id: 'ApparentElectricalSensor' });
    expect(device).toBeDefined();
    device.createDefaultPowerTopologyClusterServer();
    device.createDefaultElectricalEnergyMeasurementClusterServer();
    device.createApparentElectricalPowerMeasurementClusterServer();
    expect(device.hasClusterServer(PowerTopology.id)).toBe(true);
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'cumulativeEnergyReset')).toBe(true);
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'cumulativeEnergyImported')).toBe(true);
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'cumulativeEnergyExported')).toBe(true);
    expect(device.hasAttributeServer(ElectricalPowerMeasurement.id, 'voltage')).toBe(true);
    expect(device.hasAttributeServer(ElectricalPowerMeasurement.id, 'apparentCurrent')).toBe(true);
    expect(device.hasAttributeServer(ElectricalPowerMeasurement.id, 'apparentPower')).toBe(true);
    expect(device.hasAttributeServer(ElectricalPowerMeasurement.id, 'frequency')).toBe(true);

    await add(device);

    expect(device.getAttribute(ElectricalEnergyMeasurement.id, 'cumulativeEnergyImported')).toBe(null);
    expect(device.getAttribute(ElectricalPowerMeasurement.id, 'voltage')).toBe(null);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createImportedElectricalEnergyMeasurementClusterServer', async () => {
    const device = new MatterbridgeEndpoint([electricalSensor], { id: 'ImportedElectricalSensor' });
    expect(device).toBeDefined();
    device.createImportedElectricalEnergyMeasurementClusterServer(1000);
    expect(device.hasClusterServer(ElectricalEnergyMeasurement.id)).toBe(true);
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'cumulativeEnergyImported')).toBe(true);
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'cumulativeEnergyExported')).toBe(false);

    await add(device);

    expect(device.getAttribute(ElectricalEnergyMeasurement.id, 'cumulativeEnergyImported')).toEqual({ energy: 1000 });
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createExportedElectricalEnergyMeasurementClusterServer', async () => {
    const device = new MatterbridgeEndpoint([electricalSensor], { id: 'ExportedElectricalSensor' });
    expect(device).toBeDefined();
    device.createExportedElectricalEnergyMeasurementClusterServer(2000);
    expect(device.hasClusterServer(ElectricalEnergyMeasurement.id)).toBe(true);
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'cumulativeEnergyExported')).toBe(true);
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'cumulativeEnergyImported')).toBe(false);

    await add(device);

    expect(device.getAttribute(ElectricalEnergyMeasurement.id, 'cumulativeEnergyExported')).toEqual({ energy: 2000 });
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);

    const deviceNull = new MatterbridgeEndpoint([electricalSensor], { id: 'ExportedElectricalSensorNull' });
    deviceNull.createExportedElectricalEnergyMeasurementClusterServer();
    await add(deviceNull);
    expect(deviceNull.getAttribute(ElectricalEnergyMeasurement.id, 'cumulativeEnergyExported')).toBe(null);
  });

  test('createDefaultElectricalEnergyMeasurementClusterServer with PeriodicEnergy', async () => {
    const endTimestamp = Math.floor(Date.now() / 1000);
    const startTimestamp = endTimestamp - 15 * 60;
    const periodicImported = { energy: 1500, startTimestamp, endTimestamp };
    const periodicExported = { energy: 500, startTimestamp, endTimestamp };

    const noPeriodic = new MatterbridgeEndpoint([electricalSensor], { id: 'NoPeriodicElectricalSensor' });
    noPeriodic.createDefaultElectricalEnergyMeasurementClusterServer(1000, 2000);
    expect(featuresFor(noPeriodic, ElectricalEnergyMeasurement)).toMatchObject({ importedEnergy: true, exportedEnergy: true, cumulativeEnergy: true, periodicEnergy: false });
    expect(noPeriodic.hasAttributeServer(ElectricalEnergyMeasurement.id, 'periodicEnergyImported')).toBe(false);
    expect(noPeriodic.hasAttributeServer(ElectricalEnergyMeasurement.id, 'periodicEnergyExported')).toBe(false);
    await add(noPeriodic);

    const device = new MatterbridgeEndpoint([electricalSensor], { id: 'PeriodicElectricalSensor' });
    expect(device.createDefaultElectricalEnergyMeasurementClusterServer(1000, 2000, periodicImported, null)).toBe(device);
    expect(featuresFor(device, ElectricalEnergyMeasurement)).toMatchObject({ importedEnergy: true, exportedEnergy: true, cumulativeEnergy: true, periodicEnergy: true });
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'periodicEnergyImported')).toBe(true);
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'periodicEnergyExported')).toBe(true);

    await add(device);

    expect(device.getAttribute(ElectricalEnergyMeasurement.id, 'cumulativeEnergyImported')).toEqual({ energy: 1000 });
    expect(device.getAttribute(ElectricalEnergyMeasurement.id, 'cumulativeEnergyExported')).toEqual({ energy: 2000 });
    expect(device.getAttribute(ElectricalEnergyMeasurement.id, 'periodicEnergyImported')).toEqual(periodicImported);
    expect(device.getAttribute(ElectricalEnergyMeasurement.id, 'periodicEnergyExported')).toBe(null);

    // Update the values and fire the events as documented in the remarks
    const cumulativeImported = { energy: 2500, endTimestamp };
    const cumulativeExported = { energy: 2500, endTimestamp };
    expect(await device.setAttribute(ElectricalEnergyMeasurement, 'cumulativeEnergyImported', cumulativeImported, device.log)).toBe(true);
    expect(await device.setAttribute(ElectricalEnergyMeasurement, 'cumulativeEnergyExported', cumulativeExported, device.log)).toBe(true);
    expect(
      await device.triggerEvent(ElectricalEnergyMeasurement, 'cumulativeEnergyMeasured', { energyImported: cumulativeImported, energyExported: cumulativeExported }, device.log),
    ).toBe(true);
    expect(await device.setAttribute(ElectricalEnergyMeasurement, 'periodicEnergyImported', periodicImported, device.log)).toBe(true);
    expect(await device.setAttribute(ElectricalEnergyMeasurement, 'periodicEnergyExported', periodicExported, device.log)).toBe(true);
    expect(
      await device.triggerEvent(ElectricalEnergyMeasurement, 'periodicEnergyMeasured', { energyImported: periodicImported, energyExported: periodicExported }, device.log),
    ).toBe(true);
    expect(device.getAttribute(ElectricalEnergyMeasurement.id, 'cumulativeEnergyImported')).toEqual(cumulativeImported);
    expect(device.getAttribute(ElectricalEnergyMeasurement.id, 'periodicEnergyExported')).toEqual(periodicExported);

    // Only one periodic value given: the other one is not set
    const onlyImported = new MatterbridgeEndpoint([electricalSensor], { id: 'PeriodicOnlyImportedElectricalSensor' });
    onlyImported.createDefaultElectricalEnergyMeasurementClusterServer(1000, 2000, periodicImported);
    expect(featuresFor(onlyImported, ElectricalEnergyMeasurement)).toMatchObject({ periodicEnergy: true });
    await add(onlyImported);
    expect(onlyImported.getAttribute(ElectricalEnergyMeasurement.id, 'periodicEnergyImported')).toEqual(periodicImported);
    expect(onlyImported.getAttribute(ElectricalEnergyMeasurement.id, 'periodicEnergyExported')).toBe(null);
  });

  test('createImportedElectricalEnergyMeasurementClusterServer with PeriodicEnergy', async () => {
    const endTimestamp = Math.floor(Date.now() / 1000);
    const periodicImported = { energy: 1500, startTimestamp: endTimestamp - 15 * 60, endTimestamp };
    const device = new MatterbridgeEndpoint([electricalSensor], { id: 'PeriodicImportedElectricalSensor' });
    expect(device.createImportedElectricalEnergyMeasurementClusterServer(1000, periodicImported)).toBe(device);
    expect(featuresFor(device, ElectricalEnergyMeasurement)).toMatchObject({ importedEnergy: true, exportedEnergy: false, cumulativeEnergy: true, periodicEnergy: true });
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'periodicEnergyImported')).toBe(true);
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'periodicEnergyExported')).toBe(false);

    await add(device);

    expect(device.getAttribute(ElectricalEnergyMeasurement.id, 'periodicEnergyImported')).toEqual(periodicImported);
    expect(await device.triggerEvent(ElectricalEnergyMeasurement, 'periodicEnergyMeasured', { energyImported: periodicImported }, device.log)).toBe(true);
  });

  test('createExportedElectricalEnergyMeasurementClusterServer with PeriodicEnergy', async () => {
    const device = new MatterbridgeEndpoint([electricalSensor], { id: 'PeriodicExportedElectricalSensor' });
    expect(device.createExportedElectricalEnergyMeasurementClusterServer(2000, null)).toBe(device);
    expect(featuresFor(device, ElectricalEnergyMeasurement)).toMatchObject({ importedEnergy: false, exportedEnergy: true, cumulativeEnergy: true, periodicEnergy: true });
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'periodicEnergyExported')).toBe(true);
    expect(device.hasAttributeServer(ElectricalEnergyMeasurement.id, 'periodicEnergyImported')).toBe(false);

    await add(device);

    expect(device.getAttribute(ElectricalEnergyMeasurement.id, 'periodicEnergyExported')).toBe(null);
    const endTimestamp = Math.floor(Date.now() / 1000);
    const periodicExported = { energy: 500, startTimestamp: endTimestamp - 15 * 60, endTimestamp };
    expect(await device.setAttribute(ElectricalEnergyMeasurement, 'periodicEnergyExported', periodicExported, device.log)).toBe(true);
    expect(await device.triggerEvent(ElectricalEnergyMeasurement, 'periodicEnergyMeasured', { energyExported: periodicExported }, device.log)).toBe(true);
    expect(device.getAttribute(ElectricalEnergyMeasurement.id, 'periodicEnergyExported')).toEqual(periodicExported);
  });

  test('createDefaultTemperatureMeasurementClusterServer', async () => {
    const device = new MatterbridgeEndpoint(temperatureSensor, { id: 'TemperatureSensor' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultTemperatureMeasurementClusterServer(21 * 100, null, null, 10);
    expect(device.hasClusterServer(TemperatureMeasurement.id)).toBe(true);
    expect(device.hasAttributeServer(TemperatureMeasurement.id, 'measuredValue')).toBe(true);

    await add(device);

    expect(device.getAttribute(TemperatureMeasurement.id, 'measuredValue')).toBe(2100);
    expect(device.getAttribute(TemperatureMeasurement.id, 'tolerance')).toBe(10);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultRelativeHumidityMeasurementClusterServer', async () => {
    const device = new MatterbridgeEndpoint(humiditySensor, { id: 'HumiditySensor' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultRelativeHumidityMeasurementClusterServer(50 * 100, null, null, 20);
    expect(device.hasClusterServer(RelativeHumidityMeasurement.id)).toBe(true);
    expect(device.hasAttributeServer(RelativeHumidityMeasurement.id, 'measuredValue')).toBe(true);

    await add(device);

    expect(device.getAttribute(RelativeHumidityMeasurement.id, 'measuredValue')).toBe(5000);
    expect(device.getAttribute(RelativeHumidityMeasurement.id, 'tolerance')).toBe(20);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultPressureMeasurementClusterServer', async () => {
    const device = new MatterbridgeEndpoint(pressureSensor, { id: 'PressureSensor' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultPressureMeasurementClusterServer(980, null, null, 30);
    expect(device.hasClusterServer(PressureMeasurement.id)).toBe(true);
    expect(device.hasAttributeServer(PressureMeasurement.id, 'measuredValue')).toBe(true);

    await add(device);

    expect(device.getAttribute(PressureMeasurement.id, 'measuredValue')).toBe(980);
    expect(device.getAttribute(PressureMeasurement.id, 'tolerance')).toBe(30);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultIlluminanceMeasurementClusterServer', async () => {
    const device = new MatterbridgeEndpoint(lightSensor, { id: 'LightSensor' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultIlluminanceMeasurementClusterServer(1000);
    expect(device.hasClusterServer(IlluminanceMeasurement.id)).toBe(true);
    expect(device.hasAttributeServer(IlluminanceMeasurement.id, 'measuredValue')).toBe(true);

    await add(device);

    expect(device.getAttribute(IlluminanceMeasurement.id, 'measuredValue')).toBe(1000);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultFlowMeasurementClusterServer', async () => {
    const device = new MatterbridgeEndpoint(flowSensor, { id: 'FlowSensor' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultFlowMeasurementClusterServer(20 * 10, null, null, 40);
    expect(device.hasClusterServer(FlowMeasurement.id)).toBe(true);
    expect(device.hasAttributeServer(FlowMeasurement.id, 'measuredValue')).toBe(true);

    await add(device);

    expect(device.getAttribute(FlowMeasurement.id, 'measuredValue')).toBe(200);
    expect(device.getAttribute(FlowMeasurement.id, 'tolerance')).toBe(40);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultOccupancySensingClusterServer', async () => {
    const device = new MatterbridgeEndpoint(occupancySensor, { id: 'OccupancySensor' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultOccupancySensingClusterServer(true);
    expect(device.hasClusterServer(MatterbridgeOccupancySensingServer)).toBe(true);
    expect(device.hasAttributeServer(MatterbridgeOccupancySensingServer, 'occupancy')).toBe(true);

    await add(device);

    expect(device.getAttribute(OccupancySensing.id, 'occupancy')).toEqual({ occupied: true });
    expect(device.getAttribute(OccupancySensing.id, 'holdTime')).toBe(30);
    expect(device.getAttribute(OccupancySensing.id, 'pirOccupiedToUnoccupiedDelay')).toBe(30);

    await device.setAttribute(OccupancySensing.id, 'holdTime', 1);
    expect(device.getAttribute(OccupancySensing.id, 'holdTime')).toBe(1);
    expect(device.getAttribute(OccupancySensing.id, 'pirOccupiedToUnoccupiedDelay')).toBe(1);

    await device.setAttribute(OccupancySensing.id, 'pirOccupiedToUnoccupiedDelay', 300);
    expect(device.getAttribute(OccupancySensing.id, 'holdTime')).toBe(300);
    expect(device.getAttribute(OccupancySensing.id, 'pirOccupiedToUnoccupiedDelay')).toBe(300);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultSoilMeasurementClusterServer', async () => {
    const device = new MatterbridgeEndpoint(soilSensor, { id: 'SoilSensor' });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultSoilMeasurementClusterServer(50);
    expect(device.hasClusterServer(SoilMeasurementServer)).toBe(true);
    expect(device.hasAttributeServer(SoilMeasurementServer, 'soilMoistureMeasuredValue')).toBe(true);

    await add(device);

    expect(device.getAttribute(SoilMeasurement, 'soilMoistureMeasuredValue')).toEqual(50);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });

  test('createDefaultAirQualityClusterServer', async () => {
    const device = new MatterbridgeEndpoint(airQualitySensor, { id: 'AirQualitySensor' });
    expect(device).toBeDefined();
    device
      .createDefaultIdentifyClusterServer()
      .createDefaultAirQualityClusterServer()
      .createDefaultTvocMeasurementClusterServer()
      .createDefaultCarbonMonoxideConcentrationMeasurementClusterServer()
      .createDefaultCarbonDioxideConcentrationMeasurementClusterServer()
      .createDefaultFormaldehydeConcentrationMeasurementClusterServer()
      .createDefaultPm1ConcentrationMeasurementClusterServer()
      .createDefaultPm25ConcentrationMeasurementClusterServer()
      .createDefaultPm10ConcentrationMeasurementClusterServer()
      .createDefaultOzoneConcentrationMeasurementClusterServer()
      .createDefaultRadonConcentrationMeasurementClusterServer()
      .createDefaultNitrogenDioxideConcentrationMeasurementClusterServer();
    expect(device.hasClusterServer(AirQualityServer)).toBe(true);
    expect(device.hasClusterServer(TotalVolatileOrganicCompoundsConcentrationMeasurementServer)).toBe(true);
    expect(device.hasClusterServer(CarbonMonoxideConcentrationMeasurementServer)).toBe(true);
    expect(device.hasClusterServer(CarbonDioxideConcentrationMeasurementServer)).toBe(true);
    expect(device.hasClusterServer(FormaldehydeConcentrationMeasurementServer)).toBe(true);
    expect(device.hasClusterServer(Pm1ConcentrationMeasurementServer)).toBe(true);
    expect(device.hasClusterServer(Pm25ConcentrationMeasurementServer)).toBe(true);
    expect(device.hasClusterServer(Pm10ConcentrationMeasurementServer)).toBe(true);
    expect(device.hasClusterServer(OzoneConcentrationMeasurementServer)).toBe(true);
    expect(device.hasClusterServer(RadonConcentrationMeasurementServer)).toBe(true);
    expect(device.hasClusterServer(NitrogenDioxideConcentrationMeasurementServer)).toBe(true);
    expect(device.hasAttributeServer(AirQualityServer, 'airQuality')).toBe(true);

    await add(device);

    expect(device.getAttribute(AirQuality.id, 'airQuality')).toBe(AirQuality.AirQualityEnum.Unknown);
    // (matterbridge.frontend as any).getClusterTextFromDevice(device);
  });
  test('thermostat cluster servers with occupancy, unoccupied setpoints and outdoor temperature variants', () => {
    // Occupancy without unoccupied setpoints falls back to the default unoccupied setpoints, and a null outdoor temperature is kept as null.
    expect(
      thermostatOptions('ThermoOccupiedNoSetpoints', (d) => d.createDefaultThermostatClusterServer(23, 21, 25, 0, 0, 50, 0, 50, undefined, undefined, true, null)),
    ).toMatchObject({
      unoccupiedHeatingSetpoint: 1900,
      unoccupiedCoolingSetpoint: 2700,
      outdoorTemperature: null,
    });
    expect(thermostatOptions('ThermoHeatingOccupied', (d) => d.createDefaultHeatingThermostatClusterServer(23, 21, 0, 50, 18, true, 15))).toMatchObject({
      unoccupiedHeatingSetpoint: 1800,
      outdoorTemperature: 1500,
    });
    expect(thermostatOptions('ThermoCoolingOccupied', (d) => d.createDefaultCoolingThermostatClusterServer(23, 25, 0, 50, 28, true, 30))).toMatchObject({
      unoccupiedCoolingSetpoint: 2800,
      outdoorTemperature: 3000,
    });
    expect(
      thermostatOptions('ThermoPresetsOccupied', (d) => d.createDefaultPresetsThermostatClusterServer(23, 21, 25, 0, 0, 50, 0, 50, undefined, undefined, true, null)),
    ).toMatchObject({
      unoccupiedHeatingSetpoint: 1900,
      unoccupiedCoolingSetpoint: 2700,
      outdoorTemperature: null,
    });
    expect(thermostatOptions('ThermoSchedulesOccupied', (d) => d.createDefaultSchedulesThermostatClusterServer(23, 21, 25, 0, 0, 50, 0, 50, 18, 28, true, 15))).toMatchObject({
      unoccupiedHeatingSetpoint: 1800,
      unoccupiedCoolingSetpoint: 2800,
      occupancy: { occupied: true },
      externallyMeasuredOccupancy: true,
      outdoorTemperature: 1500,
    });
    expect(
      thermostatOptions('ThermoSchedulesOccupiedNoSetpoints', (d) =>
        d.createDefaultSchedulesThermostatClusterServer(23, 21, 25, 0, 0, 50, 0, 50, undefined, undefined, false, null),
      ),
    ).toMatchObject({
      unoccupiedHeatingSetpoint: 1900,
      unoccupiedCoolingSetpoint: 2700,
      occupancy: { occupied: false },
      outdoorTemperature: null,
    });
    expect(thermostatOptions('ThermoSuggestionsOccupied', (d) => d.createDefaultThermostatSuggestionsClusterServer(23, 21, 25, 0, 0, 50, 0, 50, 18, 28, true, 15))).toMatchObject({
      unoccupiedHeatingSetpoint: 1800,
      unoccupiedCoolingSetpoint: 2800,
      occupancy: { occupied: true },
      externallyMeasuredOccupancy: true,
      outdoorTemperature: 1500,
    });
    expect(
      thermostatOptions('ThermoSuggestionsOccupiedNoSetpoints', (d) =>
        d.createDefaultThermostatSuggestionsClusterServer(23, 21, 25, 0, 0, 50, 0, 50, undefined, undefined, false, null),
      ),
    ).toMatchObject({
      unoccupiedHeatingSetpoint: 1900,
      unoccupiedCoolingSetpoint: 2700,
      occupancy: { occupied: false },
      outdoorTemperature: null,
    });
  });

  test('thermostat preset, schedule and suggestion lists with null handles and no preset types', () => {
    const preset: Thermostat.Preset = { presetHandle: null, presetScenario: Thermostat.PresetScenario.Occupied, heatingSetpoint: 2100, builtIn: true };

    // A null presetTypes list produces an empty list, and a null presetHandle is kept as null.
    expect(
      thermostatOptions('ThermoPresetsNoTypes', (d) =>
        d.createDefaultPresetsThermostatClusterServer(23, 21, 25, 0, 0, 50, 0, 50, undefined, undefined, undefined, undefined, null, [preset], null),
      ),
    ).toMatchObject({ numberOfPresets: 1, presets: [{ presetHandle: null }], presetTypes: [] });
    expect(
      thermostatOptions('ThermoSuggestionsNoTypes', (d) =>
        d.createDefaultThermostatSuggestionsClusterServer(23, 21, 25, 0, 0, 50, 0, 50, undefined, undefined, undefined, undefined, null, [preset], null),
      ),
    ).toMatchObject({ numberOfPresets: 1, presets: [{ presetHandle: null }], presetTypes: [] });

    // A null scheduleHandle is kept as null, and a schedule presetHandle is copied.
    const schedule: Thermostat.Schedule = { scheduleHandle: null, systemMode: Thermostat.SystemMode.Heat, presetHandle: new Uint8Array([1]), transitions: [], builtIn: false };
    expect(
      thermostatOptions('ThermoSchedulesNullHandle', (d) =>
        d.createDefaultSchedulesThermostatClusterServer(23, 21, 25, 0, 0, 50, 0, 50, undefined, undefined, undefined, undefined, null, [schedule]),
      ),
    ).toMatchObject({ schedules: [{ scheduleHandle: null, presetHandle: new Uint8Array([1]), transitions: [], builtIn: false }] });
  });

  test('createOnOffFanControlClusterServer with the fan on', () => {
    const device = new MatterbridgeEndpoint(fan, { id: 'OnOffFanOn' });
    device.createOnOffFanControlClusterServer(FanControl.FanMode.High);
    expect(device.getClusterServerOptions(FanControl.id)).toMatchObject({ fanMode: FanControl.FanMode.High, percentSetting: 100, percentCurrent: 100 });
  });

  test('configureColorControlMode and configureEnhancedColorControlMode ignore an out of range mode', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'ColorModeOutOfRange' });
    const setAttributeSpy = vi.spyOn(device, 'setAttribute');
    // oxlint-disable-next-line typescript/no-unsafe-enum-assignment
    await device.configureColorControlMode(3 as ColorControl.ColorMode);
    // oxlint-disable-next-line typescript/no-unsafe-enum-assignment
    await device.configureEnhancedColorControlMode(4 as ColorControl.EnhancedColorMode);
    expect(setAttributeSpy).not.toHaveBeenCalled();
  });

  test('setWindowCoveringTargetAsCurrentAndStopped with null current positions', async () => {
    const liftTilt = new MatterbridgeEndpoint(windowCovering, { id: 'WindowCoveringNullPositions' });
    liftTilt.createDefaultLiftTiltWindowCoveringClusterServer(null, null);
    await add(liftTilt);
    // A null current position is not copied to the target position.
    await liftTilt.setWindowCoveringTargetAsCurrentAndStopped();
    expect(liftTilt.getAttribute(WindowCovering, 'targetPositionLiftPercent100ths')).toBeNull();
    expect(liftTilt.getAttribute(WindowCovering, 'targetPositionTiltPercent100ths')).toBeNull();
    expect(liftTilt.getAttribute(WindowCovering, 'operationalStatus')).toEqual({
      global: WindowCovering.MovementStatus.Stopped,
      lift: WindowCovering.MovementStatus.Stopped,
      tilt: WindowCovering.MovementStatus.Stopped,
    });
  });

  test('setWindowCoveringCurrentTargetStatus on a tilt only server sets the tilt positions', async () => {
    const tiltOnly = new MatterbridgeEndpoint(windowCovering, { id: 'WindowCoveringTiltOnlyStatus' });
    tiltOnly.createDefaultTiltWindowCoveringClusterServer();
    await add(tiltOnly);
    // The server does not support the Lift feature: the positions go to the tilt axis and the lift field is not reported.
    await tiltOnly.setWindowCoveringCurrentTargetStatus(4000, 6000, WindowCovering.MovementStatus.Opening);
    expect(tiltOnly.getAttribute(WindowCovering, 'currentPositionTiltPercent100ths')).toBe(4000);
    expect(tiltOnly.getAttribute(WindowCovering, 'targetPositionTiltPercent100ths')).toBe(6000);
    expect(tiltOnly.getAttribute(WindowCovering, 'operationalStatus')).toEqual({ global: WindowCovering.MovementStatus.Opening, tilt: WindowCovering.MovementStatus.Opening });
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Set WindowCovering currentPositionTiltPercent100ths: 4000, targetPositionTiltPercent100ths: 6000 and operationalStatus: 1.`),
    );
  });
});
