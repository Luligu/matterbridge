/**
 * @file packages/core/vitest/matterbridgeEndpoint.test.ts
 * @description This file contains the tests for the MatterbridgeEndpoint class.
 * @author Luca Liguori
 */

/* oxlint-disable no-console */

/**
 * WARNING!!!
 * The tests in this unit are supposed to run sequentially because they depend on the Matterbridge/Matter state.
 * Is not possible for timing reasons to create and destroy a Matter node each test to keep isolation.
 */

const NAME = 'Endpoint';
const MATTER_PORT = 11000;
const MATTER_CREATE_ONLY = true;

import { Lifecycle } from '@matter/general';
import { DeviceClassification } from '@matter/model';
import { type ActionContext, Endpoint } from '@matter/node';
import { BasicInformationServer } from '@matter/node/behaviors/basic-information';
import { BooleanStateBehavior, BooleanStateServer } from '@matter/node/behaviors/boolean-state';
import { ColorControlBehavior } from '@matter/node/behaviors/color-control';
import { DescriptorBehavior, DescriptorServer } from '@matter/node/behaviors/descriptor';
import { EnergyPreferenceServer } from '@matter/node/behaviors/energy-preference';
import { GroupsBehavior, GroupsServer } from '@matter/node/behaviors/groups';
import { IdentifyBehavior, IdentifyServer } from '@matter/node/behaviors/identify';
import { LevelControlBehavior } from '@matter/node/behaviors/level-control';
import { OnOffBehavior, OnOffServer } from '@matter/node/behaviors/on-off';
import { TemperatureMeasurementServer } from '@matter/node/behaviors/temperature-measurement';
import { ThermostatBehavior, ThermostatServer } from '@matter/node/behaviors/thermostat';
import { ThermostatUserInterfaceConfigurationServer } from '@matter/node/behaviors/thermostat-user-interface-configuration';
import { TimeSynchronizationServer } from '@matter/node/behaviors/time-synchronization';
import { OnOffLightDevice } from '@matter/node/devices/on-off-light';
import {
  ActivatedCarbonFilterMonitoring,
  AirQuality,
  BasicInformation,
  BooleanState,
  BooleanStateConfiguration,
  BridgedDeviceBasicInformation,
  CarbonDioxideConcentrationMeasurement,
  CarbonMonoxideConcentrationMeasurement,
  ColorControl,
  Descriptor,
  DeviceEnergyManagement,
  DeviceEnergyManagementMode,
  DoorLock,
  ElectricalEnergyMeasurement,
  ElectricalPowerMeasurement,
  FanControl,
  FixedLabel,
  FlowMeasurement,
  FormaldehydeConcentrationMeasurement,
  Groups,
  HepaFilterMonitoring,
  Identify,
  IlluminanceMeasurement,
  LevelControl,
  NitrogenDioxideConcentrationMeasurement,
  OccupancySensing,
  OnOff,
  OperationalState,
  OzoneConcentrationMeasurement,
  Pm1ConcentrationMeasurement,
  Pm10ConcentrationMeasurement,
  Pm25ConcentrationMeasurement,
  PowerSource,
  PowerTopology,
  PressureMeasurement,
  PumpConfigurationAndControl,
  RadonConcentrationMeasurement,
  RelativeHumidityMeasurement,
  ScenesManagement,
  SmokeCoAlarm,
  SoilMeasurement,
  Switch,
  TemperatureAlarm,
  TemperatureMeasurement,
  Thermostat,
  ThermostatUserInterfaceConfiguration,
  TotalVolatileOrganicCompoundsConcentrationMeasurement,
  UserLabel,
  ValveConfigurationAndControl,
  WaterTankLevelMonitoring,
  WindowCovering,
} from '@matter/types/clusters';
import { EndpointNumber } from '@matter/types/datatype';
import { Namespace } from '@matter/types/globals';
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
import { loggerDebugSpy, loggerErrorSpy, loggerLogSpy, setupTest } from '@matterbridge/test-utils/vitest/setup';
import { BLUE, CYAN, db, er, hk, LogLevel, or } from 'node-ansi-logger';

import { MatterbridgeBindingServer } from '../src/behaviors/bindingServer.js';
import {
  airQualitySensor,
  bridgedNode,
  colorTemperatureLight,
  contactSensor,
  DeviceClasses,
  dishwasher,
  extractorHood,
  flowSensor,
  humiditySensor,
  laundryWasher,
  lightSensor,
  occupancySensor,
  onOffLight,
  onOffLightSwitch,
  onOffPlugInUnit,
  powerSource,
  pressureSensor,
  rainSensor,
  temperatureSensor,
  thermostat,
  waterLeakDetector,
} from '../src/matterbridgeDeviceTypes.js';
import { assertMatterbridgeEndpoint, isMatterbridgeEndpoint, MatterbridgeEndpoint } from '../src/matterbridgeEndpoint.js';
import { checkNotLatinCharacters, emitCommand, featuresFor, generateUniqueId, getAttributeId, getClusterId, invokeSubscribeHandler } from '../src/matterbridgeEndpointHelpers.js';
import type { SubscribeCommandData } from '../src/matterbridgeEndpointTypes.js';

// Setup the test environment
await setupTest(NAME, false);

describe('Matterbridge ' + NAME, () => {
  let device: MatterbridgeEndpoint;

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

  async function add(device: MatterbridgeEndpoint): Promise<void> {
    expect(device).toBeDefined();
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device)).toBe(true);
  }

  test('conversion of not latin characters', () => {
    // Should return false for Latin-based text (including accents)
    expect(checkNotLatinCharacters('Hello World')).toBe(false);
    expect(checkNotLatinCharacters('café au lait')).toBe(false);
    expect(checkNotLatinCharacters('München-2024')).toBe(false);
    expect(checkNotLatinCharacters('Tōkyō_2024')).toBe(false);
    expect(checkNotLatinCharacters("L'éclair du matin")).toBe(false);
    expect(checkNotLatinCharacters('São Paulo')).toBe(false);
    expect(checkNotLatinCharacters('Résumé and naïve')).toBe(false);

    // Should return false for numbers, dashes, and underscores
    expect(checkNotLatinCharacters('123456')).toBe(false);
    expect(checkNotLatinCharacters('Hello_123')).toBe(false);
    expect(checkNotLatinCharacters('test-underscore_')).toBe(false);
    expect(checkNotLatinCharacters('text-with-dash')).toBe(false);

    // Special characters should return false
    expect(checkNotLatinCharacters('.,><!?@#$%^&*(){}[]|')).toBe(false);
    expect(checkNotLatinCharacters('€¥£₹')).toBe(false); // Currency symbols
    expect(checkNotLatinCharacters('©®™✓✔︎')).toBe(false); // Copyright, trademarks
    expect(checkNotLatinCharacters('♥︎♡♦︎♠︎♣︎♜♞♟')).toBe(false); // Playing card & chess symbols
    expect(checkNotLatinCharacters('→↓↑←↔↕')).toBe(false); // Arrows
    expect(checkNotLatinCharacters('“”‘’')).toBe(false); // Quotes

    // Should return true for non-Latin scripts
    expect(checkNotLatinCharacters('Москва')).toBe(true); // Cyrillic (Russian)
    expect(checkNotLatinCharacters('조명 - 세탁실')).toBe(true); // Korean (Hangul)
    expect(checkNotLatinCharacters('東京')).toBe(true); // Chinese (Kanji)
    expect(checkNotLatinCharacters('こんにちは')).toBe(true); // Japanese (Hiragana)
    expect(checkNotLatinCharacters('مرحبا')).toBe(true); // Arabic
    expect(checkNotLatinCharacters('שלום')).toBe(true); // Hebrew
    expect(checkNotLatinCharacters('हिन्दी')).toBe(true); // Hindi (Devanagari)
    expect(checkNotLatinCharacters('ไทย')).toBe(true); // Thai script
    expect(checkNotLatinCharacters('ትግርኛ')).toBe(true); // Amharic (Ethiopian)

    // Should return true for mixed Latin and non-Latin
    expect(checkNotLatinCharacters('Hello 世界')).toBe(true); // English + Chinese
    expect(checkNotLatinCharacters('Bonjour, Москва')).toBe(true); // French + Russian
    expect(checkNotLatinCharacters('Test123 조명')).toBe(true); // English + Korean
  });

  test('encoding of non-Latin and Latin names into unique IDs', () => {
    // Sample names
    const latinNames = [
      'Hello World',
      'café au lait',
      'München-2024',
      'Tōkyō_2024',
      "L'éclair du matin",
      'São Paulo',
      'Résumé and naïve',
      '123456',
      'Hello_123',
      'test-underscore_',
      'text-with-dash',
    ];

    const specialChars = ['.,><!?@#$%^&*(){}[]|', '€¥£₹', '©®™✓✔︎', '♥︎♡♦︎♠︎♣︎♜♞♟', '→↓↑←↔↕', '“”‘’'];

    const nonLatinNames = [
      'Москва', // Cyrillic (Russian)
      '조명 - 세탁실', // Korean (Hangul)
      '東京', // Chinese (Kanji)
      'こんにちは', // Japanese (Hiragana)
      'مرحبا', // Arabic
      'שלום', // Hebrew
      'हिन्दी', // Hindi (Devanagari)
      'ไทย', // Thai script
      'ትግርኛ', // Amharic (Ethiopian)
      'Hello 世界', // English + Chinese
      'Bonjour, Москва', // French + Russian
      'Test123 조명', // English + Korean
    ];

    // Each name should produce a **consistent** hash
    const uniqueIds = new Map<string, string>();

    [...latinNames, ...specialChars, ...nonLatinNames].forEach((name) => {
      const hash = generateUniqueId(name);
      expect(hash).toHaveLength(32); // MD5 produces 32-char hex strings
      expect(uniqueIds.has(name)).toBe(false); // Ensure no duplicates
      uniqueIds.set(name, hash);
    });

    // The same input should generate the same hash
    uniqueIds.forEach((hash, name) => {
      expect(generateUniqueId(name)).toBe(hash);
    });

    // Different names should generate different hashes
    const hashes = [...uniqueIds.values()];
    const uniqueHashes = new Set(hashes);
    expect(uniqueHashes.size).toBe(hashes.length); // Ensure no hash collisions
  });

  test('constructor with non latin', () => {
    const nonLatinNames = [
      '버튼 - 작은방 (버튼-작은방)',
      '거실 공기 관리 - 샤오미 공기 청정기 속도 조절 (거실공기관리-샤오미공기청정기속도조절)',
      '난방 - 온도관리 방법 설정 (난방-온도관리방법설정)',
      '단후이 로봇청소기 예약/일정 (단후이로봇청소기예약/일정)',
      '단후이 로봇청소기 시계/지역시간 설정(mqtt) (단후이로봇청소기시계/지역시간설정(mqtt))',
      '애드온을 다시 시작(DuckDNS) (애드온을다시시작(DuckDNS))',
      '외출 중 기기 제어 - 외출 3시간 이상시 끄기 (외출중기기제어-외출3시간이상시끄기)',
      '메인 등(L1) 조명 자동 컨트롤 (메인등(L1)조명자동컨트롤)',
      '작은방 공기 관리 - 샤오미 공기 청정기 속도 조절 (작은방공기관리-샤오미공기청정기속도조절)',
      '알림 - haos 메모이 시용이 90% 이상으로 시스템을 재시작합니다 (알림-haos메모이시용이90%이상으로시스템을재시작합니다)',
      '알림 - 가스 검침기의 카운트를 다시 설정해 주세요 (알림-가스검침기의카운트를다시설정해주세요)',
      '알림 - 배달원이 고객님의 음식을 픽업했습니다 (알림-배달원이고객님의음식을픽업했습니다)',
      '알림 - 조리기기 관리가 수동으로 변경되었습니다 (알림-조리기기관리가수동으로변경되었습니다)',
      '알림 - 주문이 거의 도착했습니다 (알림-주문이거의도착했습니다)',
      '알림 - 현재 외부에는 비가 오고 있습니다 (알림-현재외부에는비가오고있습니다)',
      '알림 - NAS의 보안 위험이 감지 되었습니디.  보안 어드바이저를 확인해 주세요 (알림-NAS의보안위험이감지되었습니디보안어드바이저를확인해주세요)',
    ];
    let n = 1000;
    for (const name of nonLatinNames) {
      const device = new MatterbridgeEndpoint(onOffPlugInUnit, { id: name, number: EndpointNumber(n++) });
      expect(device).toBeDefined();
      expect(device.id).toBe(generateUniqueId(name));
      // await add(device);
    }
  });

  test('constructor id with non latin', () => {
    const nonLatinNames = [
      '버튼 - 작은방 (버튼-작은방)',
      '거실 공기 관리 - 샤오미 공기 청정기 속도 조절 (거실공기관리-샤오미공기청정기속도조절)',
      '난방 - 온도관리 방법 설정 (난방-온도관리방법설정)',
      '단후이 로봇청소기 예약/일정 (단후이로봇청소기예약/일정)',
      '단후이 로봇청소기 시계/지역시간 설정(mqtt) (단후이로봇청소기시계/지역시간설정(mqtt))',
      '애드온을 다시 시작(DuckDNS) (애드온을다시시작(DuckDNS))',
      '외출 중 기기 제어 - 외출 3시간 이상시 끄기 (외출중기기제어-외출3시간이상시끄기)',
      '메인 등(L1) 조명 자동 컨트롤 (메인등(L1)조명자동컨트롤)',
      '작은방 공기 관리 - 샤오미 공기 청정기 속도 조절 (작은방공기관리-샤오미공기청정기속도조절)',
      '알림 - haos 메모이 시용이 90% 이상으로 시스템을 재시작합니다 (알림-haos메모이시용이90%이상으로시스템을재시작합니다)',
      '알림 - 가스 검침기의 카운트를 다시 설정해 주세요 (알림-가스검침기의카운트를다시설정해주세요)',
      '알림 - 배달원이 고객님의 음식을 픽업했습니다 (알림-배달원이고객님의음식을픽업했습니다)',
      '알림 - 조리기기 관리가 수동으로 변경되었습니다 (알림-조리기기관리가수동으로변경되었습니다)',
      '알림 - 주문이 거의 도착했습니다 (알림-주문이거의도착했습니다)',
      '알림 - 현재 외부에는 비가 오고 있습니다 (알림-현재외부에는비가오고있습니다)',
      '알림 - NAS의 보안 위험이 감지 되었습니디.  보안 어드바이저를 확인해 주세요 (알림-NAS의보안위험이감지되었습니디보안어드바이저를확인해주세요)',
    ];
    let n = 2000;
    for (const name of nonLatinNames) {
      const device = new MatterbridgeEndpoint(onOffPlugInUnit, { id: name + 'bis', number: EndpointNumber(n++) });
      expect(device).toBeDefined();
      expect(device.id).toBe(generateUniqueId(name + 'bis'));
      // await add(device);
    }
  });

  test('should map App to the matter.js Application classification', () => {
    const device = new MatterbridgeEndpoint({ ...onOffLight, deviceClass: DeviceClasses.App }, { id: 'ApplicationClassification' });
    expect(device.type.deviceClass).toBe(DeviceClassification.Application);
  });

  test('constructor', async () => {
    const deviceType = onOffLight;
    const device = new MatterbridgeEndpoint(deviceType, { id: 'OnOffLight1' });
    expect(device).toBeDefined();
    expect(device.id).toBe('OnOffLight1');
    expect(device.type.name).toBe(deviceType.name.replace('-', '_'));
    expect(device.type.deviceType).toBe(deviceType.code);
    expect(device.type.deviceClass).toBe(deviceType.deviceClass.toLowerCase());
    expect(device.type.deviceRevision).toBe(deviceType.revision);
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge']);

    expect(device.behaviors.supported.descriptor).toBeDefined();
    expect(device.behaviors.has(DescriptorBehavior)).toBeTruthy();
    expect(device.behaviors.has(DescriptorServer)).toBeTruthy();
    expect(device.hasClusterServer(DescriptorBehavior)).toBeTruthy();
    expect(device.hasClusterServer(DescriptorServer)).toBeTruthy();
    expect(device.hasClusterServer(Descriptor)).toBeTruthy();
    expect(device.hasClusterServer(Descriptor.id)).toBeTruthy();
    expect(device.hasClusterServer(Descriptor.name)).toBeTruthy();

    expect(device.hasAttributeServer('Descriptor', 'DeviceTypeList')).toBe(true);
    expect(device.hasAttributeServer('descriptor', 'tagList')).toBe(false);
    expect(device.behaviors.optionsFor(DescriptorBehavior)).toEqual({ deviceTypeList: [{ deviceType: 256, revision: 4 }] });

    expect(() => assertMatterbridgeEndpoint(device)).not.toThrow();
    expect(() => assertMatterbridgeEndpoint({})).toThrow();

    await add(device);
  });

  test('isMatterbridgeEndpoint and assertMatterbridgeEndpoint', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLightGuard' });

    // Not an object.
    expect(isMatterbridgeEndpoint(null)).toBe(false);
    expect(isMatterbridgeEndpoint(void 0)).toBe(false);
    expect(isMatterbridgeEndpoint(0)).toBe(false);
    expect(isMatterbridgeEndpoint('MatterbridgeEndpoint')).toBe(false);

    // An object without the brand.
    expect(isMatterbridgeEndpoint({})).toBe(false);

    // An object with the brand but not a MatterbridgeEndpoint instance.
    const symbols = Object.getOwnPropertySymbols(device);
    expect(symbols.map((symbol) => symbol.description)).toContain('MatterbridgeEndpoint.brand');
    const branded: Record<symbol, unknown> = {};
    for (const symbol of symbols) branded[symbol] = true;
    expect(isMatterbridgeEndpoint(branded)).toBe(false);

    // A real MatterbridgeEndpoint instance.
    expect(isMatterbridgeEndpoint(device)).toBe(true);

    expect(() => assertMatterbridgeEndpoint(device)).not.toThrow();
    expect(() => assertMatterbridgeEndpoint({})).toThrow(new TypeError('Invalid MatterbridgeEndpoint received'));
    expect(() => assertMatterbridgeEndpoint({}, 'unit test')).toThrow(new TypeError('Invalid MatterbridgeEndpoint received in unit test'));
  });

  test('constructor with id', async () => {
    const deviceType = onOffLight;
    const device = new MatterbridgeEndpoint(deviceType, { id: 'OnOffLight1bis' });
    expect(device).toBeDefined();
    expect(device.id).toBe('OnOffLight1bis');
    expect(device.type.name).toBe(deviceType.name.replace('-', '_'));
    expect(device.type.deviceType).toBe(deviceType.code);
    expect(device.type.deviceClass).toBe(deviceType.deviceClass.toLowerCase());
    expect(device.type.deviceRevision).toBe(deviceType.revision);
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge']);

    expect(device.behaviors.supported.descriptor).toBeDefined();

    expect(device.hasAttributeServer('Descriptor', 'DeviceTypeList')).toBe(true);
    expect(device.hasAttributeServer('descriptor', 'tagList')).toBe(false);
    expect(device.behaviors.optionsFor(DescriptorBehavior)).toEqual({ deviceTypeList: [{ deviceType: 256, revision: 4 }] });

    await add(device);
  });

  test('constructor with number', async () => {
    const deviceType = onOffLight;
    const device = new MatterbridgeEndpoint(deviceType, { id: 'OnOffLight1ter', number: EndpointNumber(6000) });
    expect(device).toBeDefined();
    expect(device.id).toBe('OnOffLight1ter');
    expect(device.number).toBe(6000);
    expect(device.type.name).toBe(deviceType.name.replace('-', '_'));
    expect(device.type.deviceType).toBe(deviceType.code);
    expect(device.type.deviceClass).toBe(deviceType.deviceClass.toLowerCase());
    expect(device.type.deviceRevision).toBe(deviceType.revision);
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge']);

    expect(device.behaviors.supported.descriptor).toBeDefined();

    expect(device.hasAttributeServer('Descriptor', 'DeviceTypeList')).toBe(true);
    expect(device.hasAttributeServer('descriptor', 'tagList')).toBe(false);
    expect(device.behaviors.optionsFor(DescriptorBehavior)).toEqual({ deviceTypeList: [{ deviceType: 256, revision: 4 }] });

    await add(device);
  });

  test('constructor with tagList', async () => {
    const deviceType = onOffLight;
    const device = new MatterbridgeEndpoint(deviceType, { id: 'OnOffLight2', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light2' }] });
    expect(device).toBeDefined();
    expect(device.id).toBe('OnOffLight2');
    expect(device.type.name).toBe(deviceType.name.replace('-', '_'));
    expect(device.type.deviceType).toBe(deviceType.code);
    expect(device.type.deviceClass).toBe(deviceType.deviceClass.toLowerCase());
    expect(device.type.deviceRevision).toBe(deviceType.revision);
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge']);

    expect(device.behaviors.supported.descriptor).toBeDefined();

    expect(device.hasAttributeServer('Descriptor', 'deviceTypeList')).toBe(true);
    expect(device.hasAttributeServer('descriptor', 'TagList')).toBe(true);
    expect(device.behaviors.optionsFor(DescriptorBehavior)).toEqual({
      tagList: [{ mfgCode: null, namespaceId: 7, tag: 1, label: 'Light2' }],
      deviceTypeList: [{ deviceType: 256, revision: 4 }],
    });

    await add(device);
  });

  test('loadInstance', async () => {
    const deviceType = onOffLight;
    const device = await MatterbridgeEndpoint.loadInstance(deviceType, { id: 'OnOffLight3' });
    expect(device).toBeDefined();
    expect(device.id).toBe('OnOffLight3');
    expect(device.type.name).toBe(deviceType.name.replace('-', '_'));
    expect(device.type.deviceType).toBe(deviceType.code);
    expect(device.type.deviceClass).toBe(deviceType.deviceClass.toLowerCase());
    expect(device.type.deviceRevision).toBe(deviceType.revision);
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge']);

    expect(device.behaviors.supported.descriptor).toBeDefined();

    expect(device.hasAttributeServer('Descriptor', 'DeviceTypeList')).toBe(true);
    expect(device.hasAttributeServer('descriptor', 'tagList')).toBe(false);
    expect(device.behaviors.optionsFor(DescriptorBehavior)).toEqual({ deviceTypeList: [{ deviceType: 256, revision: 4 }] });

    expect(device.getDeviceTypes()).toEqual([deviceType]);

    await add(device);
  });

  test('serialize and deserialize', async () => {
    const device = new MatterbridgeEndpoint([onOffLight, bridgedNode, powerSource], { id: 'OnOffLight4', number: EndpointNumber(100) });
    expect(device).toBeDefined();
    device
      .createDefaultIdentifyClusterServer()
      .createDefaultBridgedDeviceBasicInformationClusterServer('OnOffLight', '1234', 0xfff1, 'Matterbridge', 'Light')
      .createDefaultGroupsClusterServer()
      // .createDefaultScenesClusterServer()
      .createDefaultOnOffClusterServer()
      .createDefaultPowerSourceWiredClusterServer();
    const serializedDevice = MatterbridgeEndpoint.serialize(device);
    let deserializedDevice: MatterbridgeEndpoint | undefined;
    if (serializedDevice) {
      deserializedDevice = MatterbridgeEndpoint.deserialize(serializedDevice);
    }
    expect(deserializedDevice).toBeDefined();

    await add(device);
  });

  test('serialize and deserialize basic information', () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLightBasicInformation', number: EndpointNumber(101) });
    device.createDefaultBasicInformationClusterServer(
      'OnOffLight',
      '1234',
      0xfff1,
      'Matterbridge',
      0x8000,
      'Light',
      2,
      '2.0.0',
      3,
      '3.0.0',
      'Matter Endpoint',
      'https://matterbridge.io/device',
      4,
    );

    const serializedDevice = MatterbridgeEndpoint.serialize(device);
    expect(serializedDevice).toBeDefined();
    if (!serializedDevice) return;

    // Basic Information is created on the root server node, so represent it explicitly in the serialized endpoint.
    serializedDevice.clusterServersId.push(BasicInformation.id);
    const deserializedDevice = MatterbridgeEndpoint.deserialize(serializedDevice);

    expect(deserializedDevice).toBeDefined();
    expect(deserializedDevice?.softwareVersion).toBe(2);
    expect(deserializedDevice?.softwareVersionString).toBe('2.0.0');
    expect(deserializedDevice?.hardwareVersion).toBe(3);
    expect(deserializedDevice?.hardwareVersionString).toBe('3.0.0');
    expect(deserializedDevice?.productLabel).toBe('Matter Endpoint');
    expect(deserializedDevice?.productUrl).toBe('https://matterbridge.io/device');
    expect(deserializedDevice?.configurationVersion).toBe(4);
  });

  test('serialize returns undefined for an incomplete device and deserialize falls back to the defaults', () => {
    expect(MatterbridgeEndpoint.serialize(new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLightNotSerializable' }))).toBeUndefined();

    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLightSerializeDefaults', number: EndpointNumber(102) });
    device.createDefaultBasicInformationClusterServer('OnOffLight', '5678');
    // Basic Information normally lives on the root server node: require it here to serialize it from the endpoint behaviors.
    device.behaviors.require(BasicInformationServer);
    const serializedDevice = MatterbridgeEndpoint.serialize(device);
    expect(serializedDevice?.clusterServersId).toEqual([BasicInformation.id]);
    if (!serializedDevice) return;

    const deserializedDevice = MatterbridgeEndpoint.deserialize({
      ...serializedDevice,
      vendorId: undefined,
      vendorName: undefined,
      productId: undefined,
      productName: undefined,
      clusterServersId: [BridgedDeviceBasicInformation.id, BasicInformation.id, OnOff.id],
    });
    expect(deserializedDevice).toBeDefined();
    expect(deserializedDevice?.hasClusterServer(BridgedDeviceBasicInformation.id)).toBe(true);
    expect(deserializedDevice?.hasClusterServer(OnOff.id)).toBe(false);
  });

  test('getClusterServerOptions returns undefined for a cluster the device does not have', () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLightNoOptions' });
    expect(device.getClusterServerOptions(Thermostat.id)).toBeUndefined();
  });

  test('forEachAttribute is a no-op until the device is active', () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLightNotActive' });
    device.createDefaultOnOffClusterServer();
    const callback = vi.fn();
    device.forEachAttribute(callback);
    expect(callback).not.toHaveBeenCalled();
  });

  test('should log child registration failures before and after installation', async () => {
    const parent = new MatterbridgeEndpoint(onOffPlugInUnit, { id: 'ChildRegistrationFailure' });
    const register = (): void => {
      parent.addChildDeviceType('plain', contactSensor);
      parent.addChildDeviceTypeWithClusterServer('clustered', contactSensor, [BooleanState.id]);
    };
    const addPart = vi.spyOn(parent.parts, 'add').mockImplementation(() => {
      throw new Error('part rejected');
    });
    try {
      register();
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringMatching(/addChildDeviceType: .*plain.*part rejected/));
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringMatching(/addChildDeviceTypeWithClusterServer: .*clustered.*part rejected/));
    } finally {
      addPart.mockRestore();
    }
    await add(parent);
    const addChild = vi.spyOn(parent, 'add').mockRejectedValue(new Error('child rejected'));
    try {
      register();
      await Promise.resolve();
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringMatching(/addChildDeviceType: .*plain.*child rejected/));
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringMatching(/addChildDeviceTypeWithClusterServer: .*clustered.*child rejected/));
      expect(parent.getChildEndpoints()).toHaveLength(0);
    } finally {
      addChild.mockRestore();
    }
  });

  test('addChildDeviceTypeWithClusterServer adds the missing cluster servers to an already added child', () => {
    const parent = new MatterbridgeEndpoint(onOffPlugInUnit, { id: 'OnOffPlugInUnitChildAlreadyAdded' });
    parent.addChildDeviceTypeWithClusterServer('contactChild', contactSensor, [BooleanState.id]);
    const child = parent.addChildDeviceTypeWithClusterServer('contactChild', contactSensor, [BooleanState.id, BooleanStateConfiguration.id]);
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`- endpoint ${CYAN}contactChild${db} already added!`));
    expect(child.hasClusterServer(BooleanStateConfiguration.id)).toBe(true);
  });

  test('hasClusterServer', async () => {
    const deviceType = onOffLight;
    const device = new MatterbridgeEndpoint(deviceType, { id: 'OnOffLight5', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge']);
    device.createDefaultIdentifyClusterServer();
    device.createDefaultGroupsClusterServer();
    device.createDefaultOnOffClusterServer();
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'identify', 'groups', 'onOff']);
    expect(device.hasClusterServer(DescriptorBehavior)).toBe(true);
    expect(device.hasClusterServer(DescriptorServer)).toBe(true);
    expect(device.hasClusterServer(Descriptor)).toBe(true);
    expect(device.hasClusterServer(Descriptor.id)).toBe(true);
    expect(device.hasClusterServer('Descriptor')).toBe(true);
    expect(device.hasClusterServer('descriptor')).toBe(true);
    expect(getClusterId(device, 'Descriptor')).toBe(0x1d);

    expect(device.hasClusterServer(IdentifyBehavior)).toBe(true);
    expect(device.hasClusterServer(IdentifyServer)).toBe(true);
    expect(device.hasClusterServer(Identify)).toBe(true);
    expect(device.hasClusterServer(Identify.id)).toBe(true);
    expect(device.hasClusterServer('Identify')).toBe(true);
    expect(device.hasClusterServer('identify')).toBe(true);
    expect(getClusterId(device, 'identify')).toBe(0x03);

    expect(device.hasClusterServer(GroupsBehavior)).toBe(true);
    expect(device.hasClusterServer(GroupsServer)).toBe(true);
    expect(device.hasClusterServer(Groups)).toBe(true);
    expect(device.hasClusterServer(Groups.id)).toBe(true);
    expect(device.hasClusterServer('Groups')).toBe(true);
    expect(device.hasClusterServer('groups')).toBe(true);
    expect(getClusterId(device, 'identify')).toBe(0x03);

    expect(device.hasClusterServer(IdentifyBehavior)).toBe(true);
    expect(device.hasClusterServer(IdentifyServer)).toBe(true);
    expect(device.hasClusterServer(ScenesManagement)).toBe(false);
    expect(device.hasClusterServer(ScenesManagement.id)).toBe(false);
    expect(device.hasClusterServer('ScenesManagement')).toBe(false);
    expect(device.hasClusterServer('scenesManagement')).toBe(false);

    expect(device.hasClusterServer(OnOffBehavior)).toBe(true);
    expect(device.hasClusterServer(OnOffServer)).toBe(true);
    expect(device.hasClusterServer(OnOff)).toBe(true);
    expect(device.hasClusterServer(OnOff.id)).toBe(true);
    expect(device.hasClusterServer('OnOff')).toBe(true);
    expect(device.hasClusterServer('onOff')).toBe(true);
    expect(getClusterId(device, 'onOff')).toBe(0x06);
    expect(getAttributeId(device, 'onOff', 'onOff')).toBe(0x00);
    expect(getAttributeId(device, 'onOff', 'startUpOnOff')).toBe(0x4003);

    expect(device.hasClusterServer(ThermostatBehavior)).toBe(false);
    expect(device.hasClusterServer(ThermostatServer)).toBe(false);
    expect(device.hasClusterServer(Thermostat)).toBe(false);
    expect(device.hasClusterServer(Thermostat.id)).toBe(false);
    expect(device.hasClusterServer('Thermostat')).toBe(false);
    expect(device.hasClusterServer('thermostat')).toBe(false);

    await add(device);
  });

  test('hasAttributeServer', async () => {
    const deviceType = onOffLight;
    const device = new MatterbridgeEndpoint(deviceType, { id: 'OnOffLight6', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge']);
    device.createDefaultIdentifyClusterServer();
    device.createDefaultGroupsClusterServer();
    device.createDefaultOnOffClusterServer();
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'identify', 'groups', 'onOff']);

    expect(() => device.hasAttributeServer(Descriptor.id, 'tagList')).not.toThrow();
    expect(device.hasAttributeServer(DescriptorBehavior, 'deviceTypeList')).toBe(true);
    expect(device.hasAttributeServer(DescriptorServer, 'deviceTypeList')).toBe(true);
    expect(device.hasAttributeServer(Descriptor, 'deviceTypeList')).toBe(true);
    expect(device.hasAttributeServer(Descriptor.id, 'tagList')).toBe(true);
    expect(device.hasAttributeServer('Descriptor', 'features')).toBe(false);
    expect(device.hasAttributeServer(Descriptor.id, 'identifyTime')).toBe(false);

    expect(device.hasAttributeServer(IdentifyBehavior, 'identifyTime')).toBe(true);
    expect(device.hasAttributeServer(IdentifyServer, 'identifyTime')).toBe(true);
    expect(device.hasAttributeServer(Identify, 'identifyTime')).toBe(true);
    expect(device.hasAttributeServer(Identify.id, 'identifyTime')).toBe(true);
    expect(device.hasAttributeServer('Identify', 'identifyTime')).toBe(true);
    expect(device.hasAttributeServer('Identify', 'identifyType')).toBe(true);
    expect(device.hasAttributeServer('identify', 'identifyTime')).toBe(true);
    expect(device.hasAttributeServer('identify', 'identifyType')).toBe(true);
    expect(device.hasAttributeServer('Identify', 'none')).toBe(false);

    expect(device.hasAttributeServer(OnOffBehavior, 'onOff')).toBe(true);
    expect(device.hasAttributeServer(OnOffServer, 'onOff')).toBe(true);
    expect(device.hasAttributeServer(OnOff, 'onOff')).toBe(true);
    expect(device.hasAttributeServer(OnOff.id, 'onOff')).toBe(true);
    expect(device.hasAttributeServer('OnOff', 'onOff')).toBe(true);
    expect(device.hasAttributeServer('onOff', 'onOff')).toBe(true);
    expect(device.hasAttributeServer('onOff', 'none')).toBe(false);

    expect(featuresFor(device, OnOffBehavior)).toEqual({
      deadFrontBehavior: false,
      lighting: true,
      offOnly: false,
    });
    expect(featuresFor(device, OnOffServer)).toEqual({
      deadFrontBehavior: false,
      lighting: true,
      offOnly: false,
    });
    expect(featuresFor(device, OnOff)).toEqual({
      deadFrontBehavior: false,
      lighting: true,
      offOnly: false,
    });
    expect(featuresFor(device, OnOff.id)).toEqual({
      deadFrontBehavior: false,
      lighting: true,
      offOnly: false,
    });
    expect(featuresFor(device, 'onOff')).toEqual({
      deadFrontBehavior: false,
      lighting: true,
      offOnly: false,
    });

    expect(featuresFor(device, 'unknown')).toEqual({});

    await add(device);
  });

  test('getClusterServerOptions', async () => {
    const device = new MatterbridgeEndpoint(colorTemperatureLight, {
      id: 'ColorLight1',
      tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'ColorLight' }],
    });
    expect(device).toBeDefined();
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge']);
    device.createDefaultIdentifyClusterServer();
    device.createDefaultGroupsClusterServer();
    device.createDefaultOnOffClusterServer();
    device.createDefaultLevelControlClusterServer();
    device.createDefaultColorControlClusterServer();
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'identify', 'groups', 'onOff', 'levelControl', 'colorControl']);
    expect(device.hasAttributeServer(DescriptorBehavior, 'deviceTypeList')).toBe(true);
    expect(device.hasAttributeServer(IdentifyBehavior, 'identifyTime')).toBe(true);
    expect(device.hasAttributeServer(OnOffBehavior, 'onOff')).toBe(true);
    expect(device.hasAttributeServer(LevelControlBehavior, 'currentLevel')).toBe(true);
    expect(device.hasAttributeServer(ColorControlBehavior, 'colorMode')).toBe(true);
    const options = device.getClusterServerOptions(ColorControlBehavior);
    expect(options).toBeDefined();
    // console.log('getClusterServerOptions(ColorControlBehavior)', options);
    expect(options).toEqual({
      colorMode: 0,
      enhancedColorMode: 0,
      colorCapabilities: {
        xy: true,
        hueSaturation: true,
        colorLoop: false,
        enhancedHue: false,
        colorTemperature: true,
      },
      options: { executeIfOff: false },
      numberOfPrimaries: null,
      currentX: 0,
      currentY: 0,
      currentHue: 0,
      currentSaturation: 0,
      colorTemperatureMireds: 500,
      colorTempPhysicalMinMireds: 147,
      colorTempPhysicalMaxMireds: 500,
      coupleColorTempToLevelMinMireds: 147,
      remainingTime: 0,
      startUpColorTemperatureMireds: null,
    });

    await add(device);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);
  });

  test('getClusterServerOptions CT', async () => {
    const device = new MatterbridgeEndpoint(colorTemperatureLight, {
      id: 'ColorLight2',
      tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'ColorLight' }],
    });
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultGroupsClusterServer();
    device.createDefaultOnOffClusterServer();
    device.createDefaultLevelControlClusterServer();
    device.createCtColorControlClusterServer();
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'identify', 'groups', 'onOff', 'levelControl', 'colorControl']);
    expect(device.hasAttributeServer(DescriptorBehavior, 'deviceTypeList')).toBe(true);
    expect(device.hasAttributeServer(IdentifyBehavior, 'identifyTime')).toBe(true);
    expect(device.hasAttributeServer(OnOffBehavior, 'onOff')).toBe(true);
    expect(device.hasAttributeServer(LevelControlBehavior, 'currentLevel')).toBe(true);
    expect(device.hasAttributeServer(ColorControlBehavior, 'colorMode')).toBe(true);
    const options = device.getClusterServerOptions(ColorControlBehavior);
    expect(options).toBeDefined();
    // console.log('getClusterServerOptions(ColorControlBehavior) CT', options);
    expect(options).toEqual({
      colorMode: 2,
      enhancedColorMode: 2,
      colorCapabilities: {
        xy: false,
        hueSaturation: false,
        colorLoop: false,
        enhancedHue: false,
        colorTemperature: true,
      },
      options: { executeIfOff: false },
      numberOfPrimaries: null,
      colorTemperatureMireds: 250,
      colorTempPhysicalMinMireds: 147,
      colorTempPhysicalMaxMireds: 500,
      coupleColorTempToLevelMinMireds: 147,
      remainingTime: 0,
      startUpColorTemperatureMireds: null,
    });

    await add(device);
  });

  test('addClusterServers', async () => {
    const device = new MatterbridgeEndpoint(onOffLight);
    expect(device).toBeDefined();
    expect(device.maybeId).toBe(undefined);
    expect(device.maybeNumber).toBe(undefined);
    device.addClusterServers([Identify.id, Groups.id, OnOff.id]);
    expect(device.hasClusterServer(DescriptorServer)).toBe(true);
    expect(device.hasClusterServer(IdentifyServer)).toBe(true);
    expect(device.hasClusterServer(GroupsServer)).toBe(true);
    expect(device.hasClusterServer(ScenesManagement)).toBe(false);
    expect(device.hasClusterServer(OnOffServer)).toBe(true);
    expect(device.getAllClusterServers()).toHaveLength(5);
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'identify', 'groups', 'onOff']);

    await add(device);
  });

  test('addClusterServers with all the supported clusters', async () => {
    const clusterIds = [
      PowerSource.id,
      Identify.id,
      Groups.id,
      ScenesManagement.id,
      OnOff.id,
      LevelControl.id,
      ColorControl.id,
      WindowCovering.id,
      Thermostat.id,
      ThermostatUserInterfaceConfiguration.id,
      FanControl.id,
      DoorLock.id,
      ValveConfigurationAndControl.id,
      PumpConfigurationAndControl.id,
      SmokeCoAlarm.id,
      Switch.id,
      OperationalState.id,
      BooleanState.id,
      BooleanStateConfiguration.id,
      TemperatureAlarm.id,
      PowerTopology.id,
      ElectricalPowerMeasurement.id,
      ElectricalEnergyMeasurement.id,
      TemperatureMeasurement.id,
      RelativeHumidityMeasurement.id,
      PressureMeasurement.id,
      FlowMeasurement.id,
      IlluminanceMeasurement.id,
      OccupancySensing.id,
      SoilMeasurement.id,
      AirQuality.id,
      HepaFilterMonitoring.id,
      ActivatedCarbonFilterMonitoring.id,
      WaterTankLevelMonitoring.id,
      CarbonMonoxideConcentrationMeasurement.id,
      CarbonDioxideConcentrationMeasurement.id,
      NitrogenDioxideConcentrationMeasurement.id,
      OzoneConcentrationMeasurement.id,
      FormaldehydeConcentrationMeasurement.id,
      Pm1ConcentrationMeasurement.id,
      Pm25ConcentrationMeasurement.id,
      Pm10ConcentrationMeasurement.id,
      RadonConcentrationMeasurement.id,
      TotalVolatileOrganicCompoundsConcentrationMeasurement.id,
      DeviceEnergyManagement.id,
      DeviceEnergyManagementMode.id,
    ];

    const device = new MatterbridgeEndpoint(onOffLight, { number: EndpointNumber(200) });
    expect(device).toBeDefined();
    device.addClusterServers(clusterIds);
    for (const clusterId of clusterIds) {
      expect(device.hasClusterServer(clusterId)).toBe(true);
    }
    expect(device.getAllClusterServers()).toHaveLength(clusterIds.length + 2); // + descriptor + matterbridge

    await add(device);
  });

  test('addFixedLabel', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'FixedLabel', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    device.addRequiredClusterServers();
    await device.addFixedLabel('composed', 'Light');
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'identify', 'groups', 'scenesManagement', 'onOff', 'fixedLabel']);
    expect(device.hasAttributeServer(FixedLabel, 'labelList')).toBe(true);
    expect(device.hasAttributeServer(UserLabel, 'labelList')).toBe(false);
    const options = device.getClusterServerOptions(FixedLabel);
    expect(options).toBeDefined();
    expect(options).toEqual({ labelList: [{ label: 'composed', value: 'Light' }] });

    expect(device.getAttribute(FixedLabel, 'labelList', device.log)).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`getAttribute ${hk}fixedLabel.labelList${er} error: Endpoint`));

    await add(device);

    await device.addFixedLabel('composed2', 'Light');
    const labelList = device.getAttribute(FixedLabel, 'labelList', device.log);
    expect(labelList).toEqual([
      { label: 'composed', value: 'Light' },
      { label: 'composed2', value: 'Light' },
    ]);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);
  });

  test('addUserLabel', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'UserLabel', tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }] });
    expect(device).toBeDefined();
    device.addRequiredClusterServers();
    await device.addUserLabel('composed', 'Light');
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'identify', 'groups', 'scenesManagement', 'onOff', 'userLabel']);
    expect(device.hasAttributeServer(FixedLabel, 'labelList')).toBe(false);
    expect(device.hasAttributeServer(UserLabel, 'labelList')).toBe(true);
    const options = device.getClusterServerOptions(UserLabel);
    expect(options).toBeDefined();
    expect(options).toEqual({ labelList: [{ label: 'composed', value: 'Light' }] });

    expect(device.getAttribute(UserLabel, 'labelList', device.log)).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`getAttribute ${hk}userLabel.labelList${er} error: Endpoint`));

    await add(device);

    await device.addUserLabel('composed2', 'Light');
    const labelList = device.getAttribute(UserLabel, 'labelList', device.log);
    expect(labelList).toEqual([
      { label: 'composed', value: 'Light' },
      { label: 'composed2', value: 'Light' },
    ]);
    // (matterbridge as any).frontend.getClusterTextFromDevice(device);
  });

  test('subscribeAttribute without await', async () => {
    const device = new MatterbridgeEndpoint(rainSensor, { id: 'RainSensorI' }, true);
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultBooleanStateClusterServer(true);
    expect(device.hasAttributeServer(IdentifyBehavior, 'identifyTime')).toBe(true);
    expect(device.hasAttributeServer(BooleanState, 'stateValue')).toBe(true);
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'identify', 'booleanState']);

    let newState = false;
    let oldState = false;
    let offlineState: boolean | undefined = false;
    const listener = (newValue: boolean, oldValue: boolean, context: ActionContext): void => {
      newState = newValue;
      oldState = oldValue;
      offlineState = context?.fabric === undefined;
    };
    device.subscribeAttribute('booleanState', 'stateValue', listener, device.log);

    await add(device);
    console.log('subscribeAttribute without await: add(device)', newState);

    await device.setAttribute(BooleanState, 'stateValue', false, device.log);
    expect(newState).toBe(false);
    expect(oldState).toBe(true);
    expect(offlineState).toBe(true);
    expect(device.getAttribute(BooleanStateServer, 'stateValue', device.log)).toBe(false);
    await device.setAttribute(BooleanState, 'stateValue', true, device.log);
    expect(newState).toBe(true);
    expect(oldState).toBe(false);
    expect(offlineState).toBe(true);
    // console.log('subscribeAttribute without await: state', newState);
    expect(device.getAttribute(BooleanStateBehavior, 'stateValue', device.log)).toBe(true);
    expect(device.getAttribute(BooleanStateServer, 'stateValue', device.log)).toBe(true);
    expect(device.getAttribute(BooleanState, 'stateValue', device.log)).toBe(true);
    expect(device.getAttribute(BooleanState.id, 'stateValue', device.log)).toBe(true);
    expect(device.getAttribute('BooleanState', 'stateValue', device.log)).toBe(true);
    // console.log('subscribeAttribute without await: state', newState);

    expect(device.construction.status).toBe(Lifecycle.Status.Active);
    expect(await invokeSubscribeHandler(device, 'booleanState', 'stateValue', false, true)).toBe(true);
    expect(newState).toBe(false);
    expect(oldState).toBe(true);
    expect(offlineState).toBe(false);
  });

  test('should notify subsequent attribute subscribers when a listener returns a value', async () => {
    const device = new MatterbridgeEndpoint(rainSensor, { id: 'RainSensorSubscribeAttributeReturnValue', number: EndpointNumber(303) });
    device.createDefaultBooleanStateClusterServer(true);
    await add(device);

    const values: boolean[] = [];
    const secondListener = vi.fn();
    device.subscribeAttribute(BooleanState, 'stateValue', (value) => values.push(value));
    device.subscribeAttribute(BooleanState, 'stateValue', secondListener);

    expect(await device.setAttribute(BooleanState, 'stateValue', false)).toBe(true);

    expect(values).toEqual([false]);
    expect(secondListener).toHaveBeenCalledTimes(1);
    expect(secondListener).toHaveBeenCalledWith(false, true, expect.anything());
  });

  test('subscribeAttribute with await', async () => {
    const device = new MatterbridgeEndpoint(rainSensor, { id: 'RainSensorII' }, true);
    expect(device).toBeDefined();
    device.createDefaultIdentifyClusterServer();
    device.createDefaultBooleanStateClusterServer(true);
    expect(device.hasAttributeServer(IdentifyBehavior, 'identifyTime')).toBe(true);
    expect(device.hasAttributeServer(BooleanState, 'stateValue')).toBe(true);
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'identify', 'booleanState']);

    expect(await invokeSubscribeHandler(device, 'booleanState', 'stateValue', false, true)).toBe(false);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`is in the ${BLUE}inactive${er} state`));

    await add(device);

    let newState = false;
    let oldState = false;
    let offlineState: boolean | undefined = false;
    const listener = (newValue: boolean, oldValue: boolean, context: ActionContext): void => {
      newState = newValue;
      oldState = oldValue;
      offlineState = context?.fabric === undefined;
    };

    device.subscribeAttribute('booleanStateXX', 'stateValue', listener, device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`subscribeAttribute ${hk}stateValue${er} error: cluster not found on endpoint`));

    device.subscribeAttribute('booleanState', 'stateValueXX', listener, device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`subscribeAttribute error: Attribute ${hk}stateValueXX${er} not found on Cluster`));

    expect(device.subscribeAttribute('booleanState', 'stateValue', listener, device.log)).toBe(device);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringContaining(`${db}Subscribed endpoint `));

    await device.setAttribute(BooleanState, 'stateValue', false, device.log);
    expect(newState).toBe(false);
    expect(oldState).toBe(true);
    expect(offlineState).toBe(true);
    expect(device.getAttribute(BooleanStateBehavior, 'stateValue', device.log)).toBe(false);
    expect(device.getAttribute(BooleanStateServer, 'stateValue', device.log)).toBe(false);
    expect(device.getAttribute(BooleanState, 'stateValue', device.log)).toBe(false);
    expect(device.getAttribute(BooleanState.id, 'stateValue', device.log)).toBe(false);
    expect(device.getAttribute('BooleanState', 'stateValue', device.log)).toBe(false);

    await device.setAttribute(BooleanState, 'stateValue', true, device.log);
    expect(newState).toBe(true);
    expect(oldState).toBe(false);
    expect(offlineState).toBe(true);
    expect(device.getAttribute(BooleanStateBehavior, 'stateValue', device.log)).toBe(true);
    expect(device.getAttribute(BooleanStateServer, 'stateValue', device.log)).toBe(true);
    expect(device.getAttribute(BooleanState, 'stateValue', device.log)).toBe(true);
    expect(device.getAttribute(BooleanState.id, 'stateValue', device.log)).toBe(true);
    expect(device.getAttribute('BooleanState', 'stateValue', device.log)).toBe(true);

    expect(device.construction.status).toBe(Lifecycle.Status.Active);

    expect(await invokeSubscribeHandler(device, 'notacluster', 'stateValue', false, true)).toBe(false);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`invokeSubscribeHandler ${hk}stateValue$Changed${er} error: cluster not found on endpoint`));

    expect(await invokeSubscribeHandler(device, 'booleanState', 'notanattribute', false, true)).toBe(false);
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.ERROR,
      expect.stringContaining(`invokeSubscribeHandler ${hk}notanattribute$Changed${er} error: cluster booleanState not found on endpoint`),
    );

    expect(await invokeSubscribeHandler(device, 'booleanState', 'stateValue', false, true)).toBe(true);
    expect(newState).toBe(false);
    expect(oldState).toBe(true);
    expect(offlineState).toBe(false);
  });

  test('subscribeCommand', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLightSubscribeCommand', number: EndpointNumber(300) });
    expect(device).toBeDefined();
    device.createDefaultOnOffClusterServer();

    const datas: SubscribeCommandData[] = [];
    const listener = (data: SubscribeCommandData): void => {
      datas.push(data);
    };

    device.subscribeCommand('onOffXX', 'on', listener, device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`subscribeCommand ${hk}on${er} error: cluster not found on endpoint`));

    device.subscribeCommand('onOff', 'onXX', listener, device.log);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`subscribeCommand error: Command ${hk}onXX${er} not found on Cluster`));

    expect(device.subscribeCommand(OnOffBehavior, 'onWithTimedOff', listener, device.log)).toBe(device);
    expect(device.subscribeCommand(OnOff, 'toggle', listener, device.log)).toBe(device);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringContaining(`${db}Subscribed endpoint `));

    await add(device);

    // The observable is reachable on the events object of the cluster like the native cluster events, with the internal $executed suffix.
    expect((device.events as Record<string, Record<string, unknown>>).onOff.toggle$executed).toBeDefined();
    // The bare command name is left untouched, so a command observable never collides with a native cluster event of the same name.
    expect((device.events as Record<string, Record<string, unknown>>).onOff.toggle).toBeUndefined();
    // A command with no subscriber has no observable on the events object of the cluster.
    expect((device.events as Record<string, Record<string, unknown>>).onOff.on$executed).toBeUndefined();

    // The cluster servers notify the subscribers with emitCommand() as the last action of the command implementation.
    // The listener receives the command, the cluster, the request, the endpoint and the action context of the invoke.
    await device.act((agent) => {
      emitCommand(device, 'onOff', 'toggle', {}, agent.context);
    });
    expect(datas).toEqual([{ command: 'toggle', cluster: 'onOff', request: {}, endpoint: device, attributes: expect.anything(), context: expect.anything() }]);

    await device.act((agent) => {
      emitCommand(device, 'onOff', 'onWithTimedOff', { onOffControl: { acceptOnlyWhenOn: false }, onTime: 10, offWaitTime: 10 }, agent.context);
    });
    expect(datas[1]).toEqual({
      command: 'onWithTimedOff',
      cluster: 'onOff',
      request: { onOffControl: { acceptOnlyWhenOn: false }, onTime: 10, offWaitTime: 10 },
      endpoint: device,
      attributes: expect.anything(),
      context: expect.anything(),
    });

    // The cluster and command names are normalized to camelCase before being forwarded to the listeners.
    await device.act((agent) => {
      emitCommand(device, 'OnOff', 'Toggle', {}, agent.context);
    });
    expect(datas[2]).toEqual({ command: 'toggle', cluster: 'onOff', request: {}, endpoint: device, attributes: expect.anything(), context: expect.anything() });

    // The emitCommand method resolves the cluster from a behavior id or from a Behavior.Type.
    await device.act((agent) => {
      device.emitCommand('onOff', 'toggle', {}, agent.context);
      device.emitCommand(OnOffBehavior, 'toggle', {}, agent.context);
    });
    expect(datas).toHaveLength(5);
    expect(datas[3]).toEqual({ command: 'toggle', cluster: 'onOff', request: {}, endpoint: device, attributes: expect.anything(), context: expect.anything() });
    expect(datas[4]).toEqual({ command: 'toggle', cluster: 'onOff', request: {}, endpoint: device, attributes: expect.anything(), context: expect.anything() });

    // Emitting a command that nobody subscribed to is a no-op.
    await device.act((agent) => {
      emitCommand(device, 'onOff', 'on', {}, agent.context);
    });
    expect(datas).toHaveLength(5);

    // A cluster with no events object on the endpoint cannot expose a command observable.
    const eventsSpy = vi.spyOn(device, 'events', 'get').mockReturnValue({});
    expect(device.subscribeCommand(OnOff, 'toggle', listener, device.log)).toBe(device);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`has no events on endpoint`));
    eventsSpy.mockRestore();
  });

  test('should notify subsequent command subscribers when a listener returns a value', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLightSubscribeCommandReturnValue', number: EndpointNumber(302) });
    device.createDefaultOnOffClusterServer();
    await add(device);

    const requests: SubscribeCommandData[] = [];
    const secondListener = vi.fn();
    device.subscribeCommand(OnOff, 'toggle', (data) => requests.push(data));
    device.subscribeCommand(OnOff, 'toggle', secondListener);

    await device.act((agent) => {
      emitCommand(device, 'onOff', 'toggle', {}, agent.context);
    });

    expect(requests).toHaveLength(1);
    expect(secondListener).toHaveBeenCalledTimes(1);
    expect(secondListener).toHaveBeenCalledWith(requests[0]);
  });

  test('should expose the pending behavior state as attributes of the command payload', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLightSubscribeCommandAttributes', number: EndpointNumber(304) });
    device.createDefaultOnOffClusterServer();
    await add(device);

    const seen: unknown[] = [];
    device.subscribeCommand(OnOff, 'toggle', (data) => {
      seen.push(data.attributes?.onOff);
    });

    await device.act((agent) => {
      // A pending write made inside the invoke transaction is visible to the listener through attributes before the commit.
      agent.get(OnOffBehavior).state.onOff = true;
      emitCommand(device, 'onOff', 'toggle', {}, agent.context);
    });

    expect(seen).toEqual([true]);
    expect(device.getAttribute(OnOff, 'onOff')).toBe(true);
  });

  test('subscribeCommand with the OffOnly OnOff cluster', async () => {
    const device = new MatterbridgeEndpoint(bridgedNode, { id: 'OnOffLightOffOnlySubscribeCommand', number: EndpointNumber(301) });
    expect(device).toBeDefined();
    device.createOffOnlyOnOffClusterServer();

    const datas: SubscribeCommandData[] = [];
    const listener = (data: SubscribeCommandData): void => {
      datas.push(data);
    };

    // Off is the only command the OffOnly feature keeps. On and Toggle are removed by its conformance, but subscribing to them is still accepted:
    // subscribeCommand() validates the command against the cluster schema, which lists every command of the cluster regardless of the enabled features.
    loggerLogSpy.mockClear();
    expect(device.subscribeCommand(OnOff, 'off', listener, device.log)).toBe(device);
    expect(device.subscribeCommand(OnOff, 'on', listener, device.log)).toBe(device);
    expect(device.subscribeCommand(OnOff, 'toggle', listener, device.log)).toBe(device);
    expect(loggerLogSpy).not.toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('subscribeCommand'));

    await add(device);

    // All three command observables are created, including the two that no controller will ever be able to invoke.
    const events = (device.events as Record<string, Record<string, unknown>>).onOff;
    expect(events.off$executed).toBeDefined();
    expect(events.on$executed).toBeDefined();
    expect(events.toggle$executed).toBeDefined();

    // Matter 1.6.1 Application Cluster § 1.5.6: with the OffOnly feature the On (0x01) and Toggle (0x02) commands are not supported, so AcceptedCommandList only contains Off (0x00).
    expect(device.getAttribute('onOff', 'featureMap')).toEqual({ lighting: false, deadFrontBehavior: false, offOnly: true });
    expect(device.getAttribute('onOff', 'acceptedCommandList')).toEqual([0]);

    // invokeBehaviorCommand() calls the behavior directly, so On and Toggle still run and change the state. The interaction layer applies
    // AcceptedCommandList conformance before calling the behavior on a network invoke.
    await device.invokeBehaviorCommand(OnOff, 'off');
    expect(device.getAttribute(OnOff, 'onOff')).toBe(false);
    await device.invokeBehaviorCommand(OnOff, 'on');
    expect(device.getAttribute(OnOff, 'onOff')).toBe(true);
    await device.invokeBehaviorCommand(OnOff, 'toggle');
    expect(device.getAttribute(OnOff, 'onOff')).toBe(false);

    // All three invokes notified the subscribers: MatterbridgeOnOffServer emits the command observable as the last action of each command
    // implementation, after forwarding to addCommandHandler() and after the state update. Toggle notifies twice because matter.js implements
    // OnOffServer.toggle() by delegating to off() or on(), which re-enters the override: the delegated command is emitted before toggle itself.
    expect(datas).toEqual([
      { command: 'off', cluster: 'onOff', request: {}, endpoint: device, attributes: expect.anything(), context: expect.anything() },
      { command: 'on', cluster: 'onOff', request: {}, endpoint: device, attributes: expect.anything(), context: expect.anything() },
      { command: 'off', cluster: 'onOff', request: {}, endpoint: device, attributes: expect.anything(), context: expect.anything() },
      { command: 'toggle', cluster: 'onOff', request: {}, endpoint: device, attributes: expect.anything(), context: expect.anything() },
    ]);

    datas.length = 0;
    await device.act((agent) => {
      emitCommand(device, 'onOff', 'off', {}, agent.context);
    });
    expect(datas).toEqual([{ command: 'off', cluster: 'onOff', request: {}, endpoint: device, attributes: expect.anything(), context: expect.anything() }]);
  });

  test('addCommandHandler', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLight7' });
    expect(device).toBeDefined();
    device.createDefaultOnOffClusterServer();
    expect(device.hasAttributeServer(OnOffBehavior, 'onOff')).toBe(true);
    expect(device.hasAttributeServer(LevelControlBehavior, 'currentLevel')).toBe(false);
    await add(device);

    let called = false;

    // consoleLogSpy.mockRestore();
    device.addCommandHandler('on', () => {
      called = true;
      console.log('OnOff.Cluster.on');
    });
    await device.executeCommandHandler('on', {}, 'onOff', device.stateOf(OnOffServer) as any, device);
    expect(called).toBe(true);

    called = false;
    device.addCommandHandler('off', () => {
      called = true;
      console.log('OnOff.Cluster.off');
    });
    await device.executeCommandHandler('off', {}, 'onOff', device.stateOf(OnOffServer) as any, device);
    expect(called).toBe(true);

    called = false;
    device.addCommandHandler('toggle', () => {
      called = true;
      console.log('OnOff.Cluster.toggle');
    });
    await device.executeCommandHandler('toggle', {}, 'onOff', device.stateOf(OnOffServer) as any, device);
    expect(called).toBe(true);

    await add(device);
  });

  test('addCommandHandler with data', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLight8' });
    expect(device).toBeDefined();
    device.createDefaultOnOffClusterServer();
    expect(device.hasAttributeServer(OnOffBehavior, 'onOff')).toBe(true);
    expect(device.hasAttributeServer(LevelControlBehavior, 'currentLevel')).toBe(false);
    await add(device);

    let called = false;

    // consoleLogSpy.mockRestore();
    device.addCommandHandler('on', (data) => {
      called = true;
      console.log('OnOff.Cluster.on', data);
      expect(data).toBeDefined();
      expect(data.request).toEqual({});
      expect(data.cluster).toBe('onOff');
      expect(data.attributes).toBeDefined();
      expect(data.attributes.onOff).toBe(false);
      expect(data.endpoint).toBe(device);
    });
    await device.invokeBehaviorCommand('onOff', 'on');
    await device.setAttribute(OnOff, 'onOff', false, device.log);
    await device.invokeBehaviorCommand(OnOffServer, 'on');
    await device.setAttribute(OnOff, 'onOff', false, device.log);
    await device.invokeBehaviorCommand(OnOff, 'on');
    expect(called).toBe(true);

    called = false;
    device.addCommandHandler('off', (data) => {
      called = true;
      console.log('OnOff.Cluster.off', data);
      expect(data).toBeDefined();
      expect(data.request).toEqual({});
      expect(data.cluster).toBe('onOff');
      expect(data.attributes).toBeDefined();
      expect(data.attributes.onOff).toBe(true);
      expect(data.endpoint).toBe(device);
    });
    await device.invokeBehaviorCommand('onOff', 'off');
    await device.setAttribute(OnOff, 'onOff', true, device.log);
    await device.invokeBehaviorCommand(OnOffServer, 'off');
    await device.setAttribute(OnOff, 'onOff', true, device.log);
    await device.invokeBehaviorCommand(OnOff, 'off');
    expect(called).toBe(true);

    called = false;
    device.addCommandHandler('toggle', (data) => {
      called = true;
      console.log('OnOff.Cluster.toggle', data);
      expect(data).toBeDefined();
      expect(data.request).toEqual({});
      expect(data.cluster).toBe('onOff');
      expect(data.attributes).toBeDefined();
      expect(data.endpoint).toBe(device);
    });
    await device.invokeBehaviorCommand('onOff', 'toggle');
    await device.invokeBehaviorCommand(OnOffServer, 'toggle');
    await device.invokeBehaviorCommand(OnOff, 'toggle');
    expect(called).toBe(true);
  });

  test('removeCommandHandler', async () => {
    const device = new MatterbridgeEndpoint(onOffLight, { id: 'OnOffLight9' });
    expect(device).toBeDefined();
    device.createDefaultOnOffClusterServer();
    expect(device.hasAttributeServer(OnOffBehavior, 'onOff')).toBe(true);
    await add(device);

    let called = false;
    const handler = (): void => {
      called = true;
    };

    device.addCommandHandler('on', handler);
    device.removeCommandHandler('on', handler);

    await device.executeCommandHandler('on', {}, 'onOff', device.stateOf(OnOffServer) as any, device);

    expect(called).toBe(false);
  });

  test('addRequiredClusterServers', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'Thermostat1' });
    expect(device).toBeDefined();
    device.addRequiredClusterServers();
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'identify', 'thermostat']);
    expect(device.hasClusterServer(DescriptorServer)).toBe(true);
    expect(device.hasClusterServer(IdentifyServer)).toBe(true);
    expect(device.hasClusterServer(GroupsServer)).toBe(false);
    expect(device.hasClusterServer(ScenesManagement)).toBe(false);
    expect(device.hasClusterServer(ThermostatServer)).toBe(true);
    expect(device.hasClusterServer(ThermostatUserInterfaceConfigurationServer)).toBe(false);
    expect(device.hasClusterServer(EnergyPreferenceServer)).toBe(false);
    expect(device.hasClusterServer(TimeSynchronizationServer)).toBe(false);

    await add(device);
  });

  test('addOptionalClusterServers', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'Thermostat2' });
    expect(device).toBeDefined();
    device.addRequiredClusterServers();
    device.addOptionalClusterServers();
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'identify', 'thermostat', 'groups', 'thermostatUserInterfaceConfiguration']);
    expect(device.hasClusterServer(DescriptorServer)).toBe(true);
    expect(device.hasClusterServer(IdentifyServer)).toBe(true);
    expect(device.hasClusterServer(GroupsServer)).toBe(true);
    expect(device.hasClusterServer(ScenesManagement)).toBe(false);
    expect(device.hasClusterServer(ThermostatServer)).toBe(true);
    expect(device.hasClusterServer(ThermostatUserInterfaceConfigurationServer)).toBe(true);
    // expect(device.hasClusterServer(EnergyPreferenceServer)).toBe(true);
    // expect(device.hasClusterServer(TimeSynchronizationServer)).toBe(true); /

    await add(device);
  });

  test('addRequiredClusters', async () => {
    const device = new MatterbridgeEndpoint(onOffLightSwitch, { id: 'OnOffSwitch1' });
    expect(device).toBeDefined();
    device.addRequiredClusters();
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'identify', 'binding']);
    expect(device.hasClusterServer(IdentifyServer)).toBe(true);
    expect(device.hasClusterServer(OnOffServer)).toBe(false);
    expect(device.behaviors.has(MatterbridgeBindingServer)).toBe(true);
    const clientList = (device.behaviors.optionsFor(MatterbridgeBindingServer) as { clientList?: number[] })?.clientList ?? [];
    expect(clientList).toContain(Identify.id);
    expect(clientList).toContain(OnOff.id);

    await add(device);
  });

  test('forEachAttribute Thermostat', async () => {
    const device = new MatterbridgeEndpoint(thermostat, { id: 'EachThermostat' });
    expect(device).toBeDefined();
    device.addRequiredClusterServers();
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'identify', 'thermostat']);

    await add(device);

    let count = 0;
    device.forEachAttribute((clusterName, clusterId, attributeName, attributeId, attributeValue) => {
      expect(clusterName).toBeDefined();
      expect(clusterId).toBeDefined();
      expect(attributeName).toBeDefined();
      expect(attributeId).toBeDefined();
      expect(attributeValue).toBeDefined();
      count++;
    });
    expect(count).toBe(46);
  });

  test('forEachAttribute DishWasher', async () => {
    const device = new MatterbridgeEndpoint(dishwasher, { id: 'EachDishWasher' });
    expect(device).toBeDefined();
    device.addRequiredClusterServers();
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'operationalState']);

    await add(device);

    let count = 0;
    // consoleWarnSpy.mockRestore();
    device.forEachAttribute((clusterName, clusterId, attributeName, attributeId, attributeValue) => {
      // console.warn('forEachAttribute', clusterName, clusterId, attributeName, attributeId, attributeValue);
      expect(clusterName).toBeDefined();
      expect(clusterId).toBeDefined();
      expect(attributeName).toBeDefined();
      expect(attributeId).toBeDefined();
      expect(attributeValue).toBeDefined();
      count++;
    });
    expect(count).toBe(29);
  });

  test('forEachAttribute LaundryWasher', async () => {
    const device = new MatterbridgeEndpoint(laundryWasher, { id: 'EachLaundryWasher' });
    expect(device).toBeDefined();
    device.createDeadFrontOnOffClusterServer();
    device.addRequiredClusterServers();
    expect(device.getAllClusterServerNames()).toEqual(['descriptor', 'matterbridge', 'onOff', 'operationalState']);

    await add(device);

    expect(device.hasClusterServer('OperationalState')).toBe(true);

    let count = 0;
    // consoleWarnSpy.mockRestore();
    device.forEachAttribute((clusterName, clusterId, attributeName, attributeId, attributeValue) => {
      // console.warn('forEachAttribute', clusterName, clusterId, attributeName, attributeId, attributeValue);
      expect(clusterName).toBeDefined();
      expect(clusterId).toBeDefined();
      expect(attributeName).toBeDefined();
      expect(attributeId).toBeDefined();
      expect(attributeValue).toBeDefined();
      count++;
    });
    expect(count).toBe(35);
  });

  test('forEachAttribute ExtractorHood', async () => {
    const device = new MatterbridgeEndpoint(extractorHood, { id: 'EachExtractorHood' });
    expect(device).toBeDefined();
    device.createOffOnlyOnOffClusterServer();
    device.createLevelControlClusterServer();
    device.createLevelTvocMeasurementClusterServer();
    device.addRequiredClusterServers();
    expect(device.getAllClusterServerNames()).toEqual([
      'descriptor',
      'matterbridge',
      'onOff',
      'levelControl',
      'totalVolatileOrganicCompoundsConcentrationMeasurement',
      'fanControl',
    ]);

    await add(device);

    let count = 0;
    // consoleWarnSpy.mockRestore();
    device.forEachAttribute((clusterName, clusterId, attributeName, attributeId, attributeValue) => {
      // console.warn('forEachAttribute', clusterName, clusterId, attributeName, attributeId, attributeValue);
      expect(clusterName).toBeDefined();
      expect(clusterId).toBeDefined();
      expect(attributeName).toBeDefined();
      expect(attributeId).toBeDefined();
      expect(attributeValue).toBeDefined();
      count++;
    });
    expect(count).toBe(50);
  });

  test('forEachAttribute AirQuality', async () => {
    const device = new MatterbridgeEndpoint(airQualitySensor, { id: 'EachAirQuality' });
    expect(device).toBeDefined();
    device.addRequiredClusterServers();
    device.addOptionalClusterServers();
    expect(device.getAllClusterServerNames()).toEqual([
      'descriptor',
      'matterbridge',
      'identify',
      'airQuality',
      'temperatureMeasurement',
      'relativeHumidityMeasurement',
      'carbonMonoxideConcentrationMeasurement',
      'carbonDioxideConcentrationMeasurement',
      'nitrogenDioxideConcentrationMeasurement',
      'ozoneConcentrationMeasurement',
      'formaldehydeConcentrationMeasurement',
      'pm1ConcentrationMeasurement',
      'pm25ConcentrationMeasurement',
      'pm10ConcentrationMeasurement',
      'radonConcentrationMeasurement',
      'totalVolatileOrganicCompoundsConcentrationMeasurement',
    ]);

    await add(device);

    // (matterbridge as any).frontend.getClusterTextFromDevice(device);

    let count = 0;
    device.forEachAttribute((clusterName, clusterId, attributeName, attributeId, attributeValue) => {
      // console.warn('forEachAttribute', clusterName, clusterId, attributeName, attributeId, attributeValue);
      expect(clusterName).toBeDefined();
      expect(clusterId).toBeDefined();
      expect(attributeName).toBeDefined();
      expect(attributeId).toBeDefined();
      expect(attributeValue).toBeDefined();
      count++;
    });
    expect(count).toBe(158);

    loggerLogSpy.mockClear();
    expect(await device.setAttribute(TemperatureMeasurementServer, 'measuredValue', 2500, device.log)).toBeTruthy();
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.INFO,
      expect.stringContaining(`${db}Set endpoint ${or}${device.id}${db}:${or}${device.number}${db} attribute ${hk}TemperatureMeasurement${db}.${hk}measuredValue${db}`),
    );

    loggerLogSpy.mockClear();
    expect(await device.setAttribute(TemperatureMeasurement, 'measuredValue', 2600, device.log)).toBeTruthy();
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.INFO,
      expect.stringContaining(`${db}Set endpoint ${or}${device.id}${db}:${or}${device.number}${db} attribute ${hk}TemperatureMeasurement${db}.${hk}measuredValue${db}`),
    );

    loggerLogSpy.mockClear();
    expect(await device.setAttribute(TemperatureMeasurement.id, 'measuredValue', 2700, device.log)).toBeTruthy();
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.INFO,
      expect.stringContaining(`${db}Set endpoint ${or}${device.id}${db}:${or}${device.number}${db} attribute ${hk}TemperatureMeasurement${db}.${hk}measuredValue${db}`),
    );

    loggerLogSpy.mockClear();
    expect(await device.setAttribute('TemperatureMeasurement', 'measuredValue', 2800, device.log)).toBeTruthy();
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.INFO,
      expect.stringContaining(`${db}Set endpoint ${or}${device.id}${db}:${or}${device.number}${db} attribute ${hk}TemperatureMeasurement${db}.${hk}measuredValue${db}`),
    );
  });

  test('create a OnOffOutletWithSensors device', () => {
    device = new MatterbridgeEndpoint(onOffPlugInUnit, { id: 'OnOffOutlet With Sensors' });
    expect(device).toBeDefined();
    device.addRequiredClusterServers();
    // await flushAsync();
  });

  test('add contact child to OnOffOutletWithSensors', () => {
    const childEndpoint = device.addChildDeviceType('contactChild-1', contactSensor, {
      number: EndpointNumber(35),
      tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Contact' }],
    });
    expect(childEndpoint).toBeDefined();
    childEndpoint.createDefaultIdentifyClusterServer();
    childEndpoint.createDefaultBooleanStateClusterServer(false);

    expect(device.getChildEndpointById('contactChild-1')).toBeDefined();
    expect(device.getChildEndpointByOriginalId('contactChild-1')).toBeDefined();
    expect(device.getChildEndpoints().length).toBe(1);
    // await flushAsync();
  });

  test('add motion child to OnOffOutletWithSensors', () => {
    const childEndpoint = device.addChildDeviceTypeWithClusterServer('occupancyChild-2', occupancySensor, [OccupancySensing.id]);
    expect(childEndpoint).toBeDefined();
    childEndpoint.createDefaultIdentifyClusterServer();
    childEndpoint.createDefaultOccupancySensingClusterServer(false);
    expect(device.getChildEndpointById('occupancyChild-2')).toBeDefined();
    expect(device.getChildEndpoints().length).toBe(2);

    // expect(device.addChildDeviceTypeWithClusterServer('occupancyChild-2', occupancySensor, [OccupancySensing.id])).toBeDefined();
    // expect(device.getChildEndpoints().length).toBe(2);
    // await flushAsync();
  });

  test('add illuminance child to OnOffOutletWithSensors', () => {
    const deviceType = lightSensor;
    const childEndpoint = device.addChildDeviceTypeWithClusterServer('illuminanceChild-3', [lightSensor], [IlluminanceMeasurement.id], {
      tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }],
    });
    expect(childEndpoint).toBeDefined();
    childEndpoint.createDefaultIlluminanceMeasurementClusterServer(200);
    expect(device.getChildEndpointById('illuminanceChild-3')).toBeDefined();
    expect(device.getChildEndpoints().length).toBe(3);
    // await flushAsync();
  });

  test('add temperature child to OnOffOutletWithSensors', () => {
    const childEndpoint = device.addChildDeviceTypeWithClusterServer('temperatureChild-4', temperatureSensor, [TemperatureMeasurement.id], {
      tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 4, label: 'Temperature' }],
    });
    expect(childEndpoint).toBeDefined();
    childEndpoint.createDefaultTemperatureMeasurementClusterServer(2500);
    expect(device.getChildEndpointById('temperatureChild-4')).toBeDefined();
    expect(device.getChildEndpoints().length).toBe(4);
    // await flushAsync();
  });

  test('add humidity child to OnOffOutletWithSensors', () => {
    const childEndpoint = device.addChildDeviceTypeWithClusterServer('humidityChild-5', [humiditySensor], [RelativeHumidityMeasurement.id], {
      tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 5, label: 'Humidity' }],
    });
    expect(childEndpoint).toBeDefined();
    childEndpoint.createDefaultRelativeHumidityMeasurementClusterServer(8000);
    expect(device.getChildEndpointById('humidityChild-5')).toBeDefined();
    expect(device.getChildEndpoints().length).toBe(5);
    // await flushAsync();
  });

  test('add pressure child to OnOffOutletWithSensors', () => {
    const childEndpoint = device.addChildDeviceTypeWithClusterServer('pressureChild-6', pressureSensor, [PressureMeasurement.id], {
      tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 6, label: 'Pressure' }],
    });
    expect(childEndpoint).toBeDefined();
    childEndpoint.createDefaultPressureMeasurementClusterServer(900);
    expect(device.getChildEndpointById('pressureChild-6')).toBeDefined();
    expect(device.getChildEndpoints().length).toBe(6);
    // await flushAsync();
  });

  test('add flow child to OnOffOutletWithSensors', () => {
    const childEndpoint = device.addChildDeviceTypeWithClusterServer('flowChild-7', [flowSensor], [FlowMeasurement.id]);
    expect(childEndpoint).toBeDefined();
    childEndpoint.createDefaultFlowMeasurementClusterServer(900);
    expect(device.getChildEndpointById('flowChild-7')).toBeDefined();
    expect(device.getChildEndpoints().length).toBe(7);
    // await flushAsync();
  });

  test('add multiple device types children to OnOffOutletWithSensors', () => {
    const childEndpoint = device.addChildDeviceType('multiChild-8', [temperatureSensor, humiditySensor, pressureSensor], {
      tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 8, label: 'Multi' }],
    });
    expect(childEndpoint).toBeDefined();
    childEndpoint.addRequiredClusterServers();
    expect(device.getChildEndpointById('multiChild-8')).toBeDefined();
    expect(device.getChildEndpoints().length).toBe(8);
    // await flushAsync();
  });

  test('add multiple device types children with required to OnOffOutletWithSensors', () => {
    const childEndpoint = device.addChildDeviceTypeWithClusterServer('multiChild-9', [temperatureSensor, humiditySensor, pressureSensor], [], {
      tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 9, label: 'Multi' }],
    });
    expect(childEndpoint).toBeDefined();
    expect(device.getChildEndpointById('multiChild-9')).toBeDefined();
    expect(device.getChildEndpoints().length).toBe(9);
    // await flushAsync();
  });

  test('add OnOffOutletWithSensors device to serverNode', async () => {
    expect(device).toBeDefined();
    await add(device);
    // await flushAsync();
    await device.construction.ready;
  });

  test('getChildEndpoint of OnOffOutletWithSensors by number', () => {
    expect(device.getChildEndpoint(EndpointNumber(35))).toBeDefined();
  });

  test('addChildDeviceType to OnOffOutletWithSensors with lifecycle installed', async () => {
    // A device type no sibling has: the endpoint needs no TagList
    const childEndpoint = device.addChildDeviceType('contactChild-2', waterLeakDetector, { number: EndpointNumber(36) });
    expect(childEndpoint).toBeDefined();
    childEndpoint.addRequiredClusterServers();
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`addChildDeviceType: ${CYAN}contactChild-2${db}`));
    expect(loggerDebugSpy).not.toHaveBeenCalledWith(expect.stringContaining(`- endpoint ${CYAN}contactChild-2${db} already added!`));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`- with lifecycle installed`));
    await childEndpoint.construction.ready;
    expect(device.getChildEndpointById('contactChild-2')).toBeDefined();
    expect(device.getChildEndpoint(EndpointNumber(36))).toBeDefined();
    expect(device.getChildEndpoints().length).toBe(10);
  });

  test('addChildDeviceType to OnOffOutletWithSensors with lifecycle installed and taglist', async () => {
    const childEndpoint = device.addChildDeviceType('contactChild-2bis', contactSensor, {
      number: EndpointNumber(46),
      tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }],
    });
    expect(childEndpoint).toBeDefined();
    childEndpoint.addRequiredClusterServers();
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`addChildDeviceType: ${CYAN}contactChild-2bis${db}`));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`- with tagList`));
    expect(loggerDebugSpy).not.toHaveBeenCalledWith(expect.stringContaining(`- endpoint ${CYAN}contactChild-2bis${db} already added!`));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`- with lifecycle installed`));
    await childEndpoint.construction.ready;
    expect(device.getChildEndpointById('contactChild-2bis')).toBeDefined();
    expect(device.getChildEndpoint(EndpointNumber(46))).toBeDefined();
    expect(device.getChildEndpoints().length).toBe(11);
  });

  test('addChildDeviceType to OnOffOutletWithSensors with lifecycle installed and taglist and already added', () => {
    const childEndpoint = device.addChildDeviceType('contactChild-2bis', contactSensor);
    expect(childEndpoint).toBeDefined();
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`addChildDeviceType: ${CYAN}contactChild-2bis${db}`));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`- endpoint ${CYAN}contactChild-2bis${db} already added!`));
    expect(childEndpoint.number).toBe(46);
    expect(device.getChildEndpoints().length).toBe(11);
  });

  test('addChildDeviceTypeWithClusterServer to OnOffOutletWithSensors with lifecycle installed', async () => {
    // A device type no sibling has: the endpoint needs no TagList
    const childEndpoint = device.addChildDeviceTypeWithClusterServer('contactChild-3', rainSensor, [BooleanState.id], { number: EndpointNumber(37) });
    expect(childEndpoint).toBeDefined();
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`addChildDeviceTypeWithClusterServer: ${CYAN}contactChild-3${db}`));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`- with lifecycle installed`));
    await childEndpoint.construction.ready;
    expect(device.getChildEndpointById('contactChild-3')).toBeDefined();
    expect(device.getChildEndpoint(EndpointNumber(37))).toBeDefined();
    expect(device.getChildEndpoints().length).toBe(12);
  });

  test('addChildDeviceTypeWithClusterServer to OnOffOutletWithSensors with lifecycle installed and taglist', async () => {
    const childEndpoint = device.addChildDeviceTypeWithClusterServer('contactChild-3bis', contactSensor, [BooleanState.id], {
      number: EndpointNumber(47),
      tagList: [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Light' }],
    });
    expect(childEndpoint).toBeDefined();
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`addChildDeviceTypeWithClusterServer: ${CYAN}contactChild-3bis${db}`));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`- with tagList`));
    expect(loggerDebugSpy).not.toHaveBeenCalledWith(expect.stringContaining(`- endpoint ${CYAN}contactChild-3bis${db} already added!`));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`- with lifecycle installed`));
    await childEndpoint.construction.ready;
    expect(device.getChildEndpointById('contactChild-3bis')).toBeDefined();
    expect(device.getChildEndpoint(EndpointNumber(47))).toBeDefined();
    expect(device.getChildEndpoints().length).toBe(13);
  });

  test('addChildDeviceTypeWithClusterServer to OnOffOutletWithSensors with lifecycle installed and taglist and already added', () => {
    const childEndpoint = device.addChildDeviceTypeWithClusterServer('contactChild-3bis', contactSensor);
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`addChildDeviceTypeWithClusterServer: ${CYAN}contactChild-3bis${db}`));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`- endpoint ${CYAN}contactChild-3bis${db} already added!`));
    expect(childEndpoint.number).toBe(47);
  });

  test('addChildDeviceTypeWithClusterServer to OnOffOutletWithSensors with lifecycle installed and taglist and already added 2', () => {
    const childEndpoint = device.addChildDeviceTypeWithClusterServer('contactChild-3bis', contactSensor);
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`addChildDeviceTypeWithClusterServer: ${CYAN}contactChild-3bis${db}`));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`- endpoint ${CYAN}contactChild-3bis${db} already added!`));
    expect(childEndpoint.number).toBe(47);
  });

  test('verify OnOffOutletWithSensors child endpoints', () => {
    const getChildDescriptorAttribute = (name: string, attribute: string): any => {
      const childEndpoint = device.getChildEndpointById(name);
      expect(childEndpoint).toBeDefined();
      if (!childEndpoint) return;
      // (matterbridge as any).frontend.getClusterTextFromDevice(childEndpoint);
      // oxlint-disable-next-line typescript/consistent-return
      return childEndpoint.getAttribute(Descriptor.id, attribute, device.log);
    };
    expect(getChildDescriptorAttribute('contactChild-1', 'deviceTypeList')).toEqual([{ deviceType: contactSensor.code, revision: contactSensor.revision }]);
    expect(getChildDescriptorAttribute('occupancyChild-2', 'deviceTypeList')).toEqual([{ deviceType: occupancySensor.code, revision: occupancySensor.revision }]);
    expect(getChildDescriptorAttribute('illuminanceChild-3', 'deviceTypeList')).toEqual([{ deviceType: lightSensor.code, revision: lightSensor.revision }]);
    expect(getChildDescriptorAttribute('temperatureChild-4', 'deviceTypeList')).toEqual([{ deviceType: temperatureSensor.code, revision: temperatureSensor.revision }]);
    expect(getChildDescriptorAttribute('humidityChild-5', 'deviceTypeList')).toEqual([{ deviceType: humiditySensor.code, revision: humiditySensor.revision }]);
    expect(getChildDescriptorAttribute('pressureChild-6', 'deviceTypeList')).toEqual([{ deviceType: pressureSensor.code, revision: pressureSensor.revision }]);
    expect(getChildDescriptorAttribute('flowChild-7', 'deviceTypeList')).toEqual([{ deviceType: flowSensor.code, revision: flowSensor.revision }]);
    expect(getChildDescriptorAttribute('multiChild-8', 'deviceTypeList')).toEqual([
      { deviceType: temperatureSensor.code, revision: temperatureSensor.revision },
      { deviceType: humiditySensor.code, revision: humiditySensor.revision },
      { deviceType: pressureSensor.code, revision: pressureSensor.revision },
    ]);
    expect(getChildDescriptorAttribute('multiChild-9', 'deviceTypeList')).toEqual([
      { deviceType: temperatureSensor.code, revision: temperatureSensor.revision },
      { deviceType: humiditySensor.code, revision: humiditySensor.revision },
      { deviceType: pressureSensor.code, revision: pressureSensor.revision },
    ]);
  });
});
