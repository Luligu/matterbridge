/**
 * @file packages/core/vitest/matterNodeHelpers.test.ts
 * @description This file contains the tests for matterNodeHelpers.
 * @author Luca Liguori
 */

/* oxlint-disable unicorn/no-useless-undefined */

const NAME = 'MatterNodeHelpers';

import { Lifecycle } from '@matter/general';
import type { ServerNode, SessionsBehavior } from '@matter/node';
import { TimeSynchronizationClient } from '@matter/node/behaviors/time-synchronization';
import type { ExposedFabricInformation } from '@matter/protocol';
import { ActivatedCarbonFilterMonitoring } from '@matter/types/clusters/activated-carbon-filter-monitoring';
import { AirQuality } from '@matter/types/clusters/air-quality';
import { ApplicationBasic } from '@matter/types/clusters/application-basic';
import { Binding } from '@matter/types/clusters/binding';
import { BooleanState } from '@matter/types/clusters/boolean-state';
import { BooleanStateConfiguration } from '@matter/types/clusters/boolean-state-configuration';
import { BridgedDeviceBasicInformation } from '@matter/types/clusters/bridged-device-basic-information';
import { ClosureControl } from '@matter/types/clusters/closure-control';
import { ColorControl } from '@matter/types/clusters/color-control';
import { Descriptor } from '@matter/types/clusters/descriptor';
import { DeviceEnergyManagement } from '@matter/types/clusters/device-energy-management';
import { DeviceEnergyManagementMode } from '@matter/types/clusters/device-energy-management-mode';
import { DoorLock } from '@matter/types/clusters/door-lock';
import { ElectricalEnergyMeasurement } from '@matter/types/clusters/electrical-energy-measurement';
import { ElectricalPowerMeasurement } from '@matter/types/clusters/electrical-power-measurement';
import { FanControl } from '@matter/types/clusters/fan-control';
import { FixedLabel } from '@matter/types/clusters/fixed-label';
import { FlowMeasurement } from '@matter/types/clusters/flow-measurement';
import { FormaldehydeConcentrationMeasurement } from '@matter/types/clusters/formaldehyde-concentration-measurement';
import { HepaFilterMonitoring } from '@matter/types/clusters/hepa-filter-monitoring';
import { IlluminanceMeasurement } from '@matter/types/clusters/illuminance-measurement';
import { LaundryWasherMode } from '@matter/types/clusters/laundry-washer-mode';
import { LevelControl } from '@matter/types/clusters/level-control';
import { MicrowaveOvenMode } from '@matter/types/clusters/microwave-oven-mode';
import { ModeSelect } from '@matter/types/clusters/mode-select';
import { OccupancySensing } from '@matter/types/clusters/occupancy-sensing';
import { OnOff } from '@matter/types/clusters/on-off';
import { OperationalState } from '@matter/types/clusters/operational-state';
import { OvenMode } from '@matter/types/clusters/oven-mode';
import { Pm1ConcentrationMeasurement } from '@matter/types/clusters/pm1-concentration-measurement';
import { Pm10ConcentrationMeasurement } from '@matter/types/clusters/pm10-concentration-measurement';
import { Pm25ConcentrationMeasurement } from '@matter/types/clusters/pm25-concentration-measurement';
import { PowerSource } from '@matter/types/clusters/power-source';
import { PressureMeasurement } from '@matter/types/clusters/pressure-measurement';
import { PumpConfigurationAndControl } from '@matter/types/clusters/pump-configuration-and-control';
import { RelativeHumidityMeasurement } from '@matter/types/clusters/relative-humidity-measurement';
import { RvcCleanMode } from '@matter/types/clusters/rvc-clean-mode';
import { RvcOperationalState } from '@matter/types/clusters/rvc-operational-state';
import { RvcRunMode } from '@matter/types/clusters/rvc-run-mode';
import { SmokeCoAlarm } from '@matter/types/clusters/smoke-co-alarm';
import { SoilMeasurement } from '@matter/types/clusters/soil-measurement';
import { Switch } from '@matter/types/clusters/switch';
import { TemperatureAlarm } from '@matter/types/clusters/temperature-alarm';
import { TemperatureMeasurement } from '@matter/types/clusters/temperature-measurement';
import { Thermostat } from '@matter/types/clusters/thermostat';
import { TotalVolatileOrganicCompoundsConcentrationMeasurement } from '@matter/types/clusters/total-volatile-organic-compounds-concentration-measurement';
import { UserLabel } from '@matter/types/clusters/user-label';
import { ValveConfigurationAndControl } from '@matter/types/clusters/valve-configuration-and-control';
import { WaterTankLevelMonitoring } from '@matter/types/clusters/water-tank-level-monitoring';
import { WindowCovering } from '@matter/types/clusters/window-covering';
import { setupTest } from '@matterbridge/test-utils/vitest/setup';
import type { Device } from '@matterbridge/types';
import { AnsiLogger, stringify } from 'node-ansi-logger';

import { MatterbridgeTimeSynchronizationServer } from '../src/behaviors/timeSynchronizationServer.js';
import type { MatterbridgeEndpoint } from '../src/matterbridgeEndpoint.js';
import {
  allowBasicCommissioning,
  clearAdvertisingNodes,
  deleteAdvertisingNode,
  getBatteryLevel,
  getClusterTextFromDevice,
  getPowerSource,
  getReachability,
  getServerNodeData,
  getVendorIdName,
  sanitizeFabricInformations,
  sanitizeSessionInformation,
  setAdvertisingNode,
  rootCameraEndpoint,
  rootCameraOptions,
  toApiClusters,
  toApiDevice,
  toDevice,
  truncateUtf8,
} from '../src/matterNodeHelpers.js';

const colorAttributes: Record<string, unknown> = { colorMode: 0 };

const labels: Record<string, unknown> = {};

const supportedModes = new Map<string, unknown>();

vi.mock('../src/matterbridgeEndpointHelpers.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/matterbridgeEndpointHelpers.js')>()),
  getAttribute: vi.fn((_device: unknown, cluster: string | { id: number }, attribute: string) => {
    if (cluster === 'colorControl') return colorAttributes[attribute];
    if (typeof cluster === 'string' && attribute === 'supportedModes') return supportedModes.get(cluster);
    if (typeof cluster === 'object' && attribute === 'labelList') return labels[cluster.id];
    return null;
  }),
  featuresFor: vi.fn((device: { getAttribute: (cluster: number, attribute: string) => unknown }, cluster: { id: number }) => device.getAttribute(cluster.id, 'featureMap') ?? {}),
}));

// Setup the test environment
await setupTest(NAME, false);

type Attribute = [clusterName: string, attributeName: string, value: unknown, clusterId: number, attributeId: number];

type ClusterLike = { id: number; name: string; attributes: Record<string, { id: number }> };

/**
 * Create an attribute entry as emitted by MatterbridgeEndpoint.forEachAttribute(), validated against the real matter.js cluster definition.
 *
 * @param {ClusterLike} cluster - The matter.js cluster.
 * @param {string} attributeName - The attribute name (must exist in the cluster).
 * @param {unknown} value - The attribute value.
 * @returns {Attribute} The attribute entry: behavior id (cluster name with lowercase first letter), attribute name, value, cluster id and attribute id.
 */
function at(cluster: ClusterLike, attributeName: string, value: unknown): Attribute {
  const attribute = cluster.attributes[attributeName];
  if (!attribute) throw new Error(`Attribute ${attributeName} not found in cluster ${cluster.name}`);
  return [cluster.name.charAt(0).toLowerCase() + cluster.name.slice(1), attributeName, value, cluster.id, attribute.id];
}

/**
 * Create a fake endpoint.
 *
 * @param {object} [options] - The fake endpoint options.
 * @param {boolean} [options.ready] - The lifecycle isReady value.
 * @param {boolean} [options.active] - Whether the construction status is active.
 * @param {number[]} [options.servers] - The cluster server ids present on the endpoint.
 * @param {Record<number, Record<string, unknown>>} [options.attributes] - The attributes by cluster id.
 * @param {MatterbridgeEndpoint[]} [options.children] - The child endpoints.
 * @param {Attribute[]} [options.list] - The attributes iterated by forEachAttribute.
 * @param {'server' | 'matter'} [options.mode] - The endpoint mode.
 * @param {boolean | undefined} [options.serverReachable] - The server node basicInformation reachable value.
 * @param {boolean | undefined} [options.ownerReachable] - The owner server node basicInformation reachable value.
 * @returns {MatterbridgeEndpoint} The fake endpoint.
 */
function fake(
  options: {
    ready?: boolean;
    active?: boolean;
    servers?: number[];
    attributes?: Record<number, Record<string, unknown>>;
    children?: MatterbridgeEndpoint[];
    list?: Attribute[];
    mode?: 'server' | 'matter';
    serverReachable?: boolean;
    ownerReachable?: boolean;
  } = {},
): MatterbridgeEndpoint {
  const { ready = true, active = true, servers = [], attributes = {}, children = [], list = [], mode, serverReachable, ownerReachable } = options;
  return {
    lifecycle: { isReady: ready },
    construction: { status: active ? Lifecycle.Status.Active : Lifecycle.Status.Inactive },
    mode,
    serverNode: serverReachable === undefined && mode !== 'server' ? undefined : { state: { basicInformation: { reachable: serverReachable } } },
    ownerOfType: () => (ownerReachable === undefined ? undefined : { state: { basicInformation: { reachable: ownerReachable } } }),
    hasClusterServer: (id: number) => servers.includes(id),
    getAttribute: (cluster: { id: number } | number, attribute: string) => attributes[typeof cluster === 'number' ? cluster : cluster.id]?.[attribute],
    getChildEndpoints: () => children,
    forEachAttribute: (callback: (clusterName: string, clusterId: number, attributeName: string, attributeId: number, value: unknown) => void) => {
      for (const [clusterName, attributeName, value, clusterId, attributeId] of list) callback(clusterName, clusterId, attributeName, attributeId, value);
    },
  } as unknown as MatterbridgeEndpoint;
}

/**
 * Get the cluster text of a fake endpoint with the given attributes.
 *
 * @param {Attribute[]} list - The attributes.
 * @returns {string} The cluster text.
 */
function text(...list: Attribute[]): string {
  return getClusterTextFromDevice(fake({ list }));
}

describe('matterNodeHelpers', () => {
  describe('toApiClusters', () => {
    /**
     * Creates a fresh API endpoint fixture without a Matter node or shared test state.
     *
     * @param {Attribute[]} list The attributes to iterate.
     * @param {MatterbridgeEndpoint[]} children The child endpoints.
     * @param {number} number The endpoint number.
     * @param {string} id The endpoint id.
     * @param {number} deviceType The descriptor device type.
     * @returns {MatterbridgeEndpoint} The endpoint fixture.
     */
    function endpoint(list: Attribute[] = [], children: MatterbridgeEndpoint[] = [], number = 5, id = 'contact', deviceType = 0x15): MatterbridgeEndpoint {
      return Object.assign(fake({ list, children }), {
        plugin: 'test-plugin',
        deviceName: 'Contact',
        serialNumber: 'CONTACT-001',
        uniqueId: 'contact-unique-id',
        number,
        maybeNumber: number,
        id,
        maybeId: id,
        state: { descriptor: { deviceTypeList: [{ deviceType, revision: 1 }] } },
      });
    }

    test('should serialize root and child attributes with their own endpoint metadata', () => {
      const child = endpoint([at(TemperatureMeasurement, 'measuredValue', 2100)], [], 6, 'temperature', 0x302);
      const device = endpoint([at(BooleanState, 'stateValue', false), at(BridgedDeviceBasicInformation, 'serialNumber', 'CONTACT-001')], [child]);
      const log = new AnsiLogger({ logName: 'ApiClusters' });

      expect(toApiClusters(device, log)).toEqual({
        plugin: 'test-plugin',
        deviceName: 'Contact',
        serialNumber: 'CONTACT-001',
        uniqueId: 'contact-unique-id',
        number: 5,
        id: 'contact',
        deviceTypes: [0x15],
        clusters: [
          {
            endpoint: '5',
            number: 5,
            id: 'main',
            deviceTypes: [0x15],
            clusterName: 'BooleanState',
            clusterId: '0x45',
            attributeName: 'stateValue',
            attributeId: '0x00',
            attributeValue: 'false',
            attributeLocalValue: false,
          },
          {
            endpoint: '5',
            number: 5,
            id: 'main',
            deviceTypes: [0x15],
            clusterName: 'BridgedDeviceBasicInformation',
            clusterId: '0x39',
            attributeName: 'serialNumber',
            attributeId: '0x0f',
            attributeValue: 'CONTACT-001',
            attributeLocalValue: 'CONTACT-001',
          },
          {
            endpoint: '6',
            number: 6,
            id: 'temperature',
            deviceTypes: [0x302],
            clusterName: 'TemperatureMeasurement',
            clusterId: '0x402',
            attributeName: 'measuredValue',
            attributeId: '0x00',
            attributeValue: '2100',
            attributeLocalValue: 2100,
          },
        ],
      });
    });

    test('should detach managed objects and binary values while preserving null, bigint and zero', () => {
      const managed = new Proxy({ entries: new Proxy([{ value: 42n }], {}) }, {});
      const bytes = Uint8Array.from([1, 2]);
      const device = endpoint([
        at(Descriptor, 'deviceTypeList', managed),
        at(Descriptor, 'serverList', bytes),
        at(TemperatureMeasurement, 'measuredValue', null),
        at(TemperatureMeasurement, 'minMeasuredValue', 42n),
        at(TemperatureMeasurement, 'maxMeasuredValue', 0),
      ]);
      const result = toApiClusters(device, new AnsiLogger({ logName: 'ApiClusters' }));
      expect(result?.clusters.map((attribute) => attribute.attributeValue)).toEqual([stringify(managed), stringify(bytes), stringify(null), '42', '0']);
      expect(result?.clusters.map((attribute) => attribute.attributeLocalValue)).toEqual([{ entries: [{ value: 42n }] }, bytes, null, 42n, 0]);
      expect(result?.clusters[0].attributeLocalValue).not.toBe(managed);
      expect(result?.clusters[1].attributeLocalValue).not.toBe(bytes);
      expect(structuredClone(result)).toEqual(result);
      managed.entries[0].value = 99n;
      bytes[0] = 9;
      expect(result?.clusters[0].attributeLocalValue).toEqual({ entries: [{ value: 42n }] });
      expect(result?.clusters[1].attributeLocalValue).toEqual(Uint8Array.from([1, 2]));
    });

    test('should omit undefined attributes and EveHistory transport fields on root and child endpoints', () => {
      const list: Attribute[] = [at(TemperatureMeasurement, 'measuredValue', undefined)];
      for (const name of ['configDataGet', 'configDataSet', 'historyStatus', 'historyEntries', 'historyRequest', 'historySetTime', 'rLoc']) {
        list.push(['EveHistory', name, Uint8Array.from([1]), 0x130a0001, 1]);
      }
      list.push(['EveHistory', 'other', 7, 0x130a0001, 2]);
      const device = endpoint(list, [endpoint(list, [], 6, 'temperature', 0x302)]);
      const result = toApiClusters(device, new AnsiLogger({ logName: 'ApiClusters' }));
      expect(result?.clusters.map((attribute) => ({ id: attribute.id, name: attribute.attributeName, value: attribute.attributeLocalValue }))).toEqual([
        { id: 'main', name: 'other', value: 7 },
        { id: 'temperature', name: 'other', value: 7 },
      ]);
    });

    test('should return undefined when required root metadata is missing', () => {
      for (const property of ['plugin', 'deviceName', 'serialNumber', 'uniqueId', 'maybeId', 'maybeNumber']) {
        const device = Object.assign(endpoint(), { [property]: undefined });
        const attributesSpy = vi.spyOn(device, 'forEachAttribute');
        expect(toApiClusters(device, new AnsiLogger({ logName: 'ApiClusters' }))).toBeUndefined();
        expect(attributesSpy).not.toHaveBeenCalled();
        attributesSpy.mockRestore();
      }
    });

    test('should log and skip children missing an id or number while retaining root attributes', () => {
      for (const property of ['maybeId', 'maybeNumber']) {
        const child = Object.assign(endpoint([], [], 6, 'temperature', 0x302), { [property]: undefined });
        const device = endpoint([at(BooleanState, 'stateValue', true)], [child]);
        const attributesSpy = vi.spyOn(child, 'forEachAttribute');
        const log = new AnsiLogger({ logName: 'ApiClusters' });
        const errorSpy = vi.spyOn(log, 'error');
        try {
          expect(toApiClusters(device, log)?.clusters).toHaveLength(1);
          expect(attributesSpy).not.toHaveBeenCalled();
          expect(errorSpy).toHaveBeenCalledTimes(1);
          expect(errorSpy).toHaveBeenCalledWith('getApiCluster: no child endpoint found for plugin test-plugin and endpoint number 5');
        } finally {
          attributesSpy.mockRestore();
          errorSpy.mockRestore();
        }
      }
    });

    test('should return an empty cluster list when no attributes are defined', () => {
      expect(toApiClusters(endpoint(), new AnsiLogger({ logName: 'ApiClusters' }))?.clusters).toEqual([]);
    });
  });

  describe('toApiDevice', () => {
    const metadata = {
      plugin: 'plugin',
      deviceType: 0x0100,
      name: 'OnOffLight',
      deviceName: 'Light',
      serialNumber: 'SN',
      uniqueId: 'unique',
      id: 'light',
      number: 5,
      productUrl: 'https://product',
      configUrl: 'https://config',
    };

    test('should convert a ready endpoint to the basic API device shape by default', () => {
      expect(toApiDevice(Object.assign(fake(), metadata))).toEqual({
        plugin: 'plugin',
        type: 'OnOffLight (0x0100)',
        number: 5,
        id: 'light',
        deviceName: 'Light',
        serialNumber: 'SN',
        productUrl: 'https://product',
        configUrl: 'https://config',
        uniqueId: 'unique',
        reachable: true,
        powerSource: undefined,
        batteryLevel: undefined,
        matter: undefined,
        cluster: '',
      });
    });

    test('should include live attributes and cluster text only when extended is true', () => {
      const device = Object.assign(
        fake({
          servers: [PowerSource.id],
          attributes: { [PowerSource.id]: { featureMap: { battery: true }, batChargeLevel: PowerSource.BatChargeLevel.Warning, batPercentRemaining: 150 } },
          list: [at(OnOff, 'onOff', true)],
        }),
        metadata,
      );
      const getAttributeSpy = vi.spyOn(device, 'getAttribute');
      const forEachAttributeSpy = vi.spyOn(device, 'forEachAttribute');
      expect(toApiDevice(device, false)).toEqual(toApiDevice(device));
      expect(getAttributeSpy).not.toHaveBeenCalled();
      expect(forEachAttributeSpy).not.toHaveBeenCalled();
      expect(toApiDevice(device, true)).toMatchObject({ reachable: false, powerSource: 'warning', batteryLevel: 75, cluster: getClusterTextFromDevice(device) });
      expect(toApiDevice(device, true)?.cluster).not.toBe('');
    });

    test('should skip endpoints that are not ready or lack required metadata', () => {
      expect(toApiDevice(Object.assign(fake({ ready: false }), metadata))).toBeUndefined();
      for (const property of ['plugin', 'deviceType', 'name', 'deviceName', 'serialNumber', 'uniqueId']) {
        expect(toApiDevice(Object.assign(fake(), metadata, { [property]: undefined }))).toBeUndefined();
      }
    });

    test('should omit Matter data when a server endpoint has no server node', () => {
      const device = Object.assign(fake(), metadata, { mode: 'server', serverNode: undefined });
      expect(toApiDevice(device, true)?.matter).toBeUndefined();
    });
  });

  describe('getReachability', () => {
    test('returns false when endpoint not ready/active', () => {
      expect(getReachability(fake())).toBe(false);
      expect(getReachability(fake({ ready: false }))).toBe(false);
      expect(getReachability(fake({ active: false }))).toBe(false);
    });

    test('uses the BridgedDeviceBasicInformation reachable attribute', () => {
      const id = BridgedDeviceBasicInformation.id;
      expect(getReachability(fake({ servers: [id], attributes: { [id]: { reachable: true } } }))).toBe(true);
      expect(getReachability(fake({ servers: [id], attributes: { [id]: { reachable: false } } }))).toBe(false);
    });

    test('uses the server node reachable value in server mode', () => {
      expect(getReachability(fake({ mode: 'server', serverReachable: true }))).toBe(true);
      expect(getReachability(fake({ mode: 'server', serverReachable: false }))).toBe(false);
    });

    test('uses the owner server node for endpoints added directly to it (matter mode and accessory)', () => {
      expect(getReachability(fake({ mode: 'matter', ownerReachable: true }))).toBe(true);
      expect(getReachability(fake({ mode: 'matter', ownerReachable: false }))).toBe(false);
      expect(getReachability(fake({ mode: 'matter' }))).toBe(false);
      expect(getReachability(fake({ ownerReachable: true }))).toBe(true); // accessory in childbridge mode: any mode, owned by the plugin server node
      expect(getReachability(fake({ ownerReachable: false }))).toBe(false);
    });

    test('returns false when nothing else applies', () => {
      expect(getReachability(fake({ mode: 'server' }))).toBe(false);
      expect(getReachability(fake())).toBe(false);
    });
  });

  describe('getPowerSource', () => {
    const id = PowerSource.id;

    test('returns undefined when endpoint not ready/active', () => {
      expect(getPowerSource(fake({ servers: [id], ready: false }))).toBeUndefined();
      expect(getPowerSource(fake({ servers: [id], active: false }))).toBeUndefined();
    });

    test('returns undefined without power source cluster', () => {
      expect(getPowerSource(fake())).toBeUndefined();
    });

    test('wired power source', () => {
      expect(getPowerSource(fake({ servers: [id], attributes: { [id]: { featureMap: { wired: true }, wiredCurrentType: PowerSource.WiredCurrentType.Ac } } }))).toBe('ac');
      expect(getPowerSource(fake({ servers: [id], attributes: { [id]: { featureMap: { wired: true }, wiredCurrentType: PowerSource.WiredCurrentType.Dc } } }))).toBe('dc');
    });

    test('battery power source', () => {
      const battery = (level: number): MatterbridgeEndpoint => fake({ servers: [id], attributes: { [id]: { featureMap: { battery: true }, batChargeLevel: level } } });
      expect(getPowerSource(battery(PowerSource.BatChargeLevel.Ok))).toBe('ok');
      expect(getPowerSource(battery(PowerSource.BatChargeLevel.Warning))).toBe('warning');
      expect(getPowerSource(battery(PowerSource.BatChargeLevel.Critical))).toBe('critical');
    });

    test('neither wired nor battery', () => {
      expect(getPowerSource(fake({ servers: [id], attributes: { [id]: { featureMap: {} } } }))).toBeUndefined();
    });

    test('looks into child endpoints', () => {
      const child = fake({ servers: [id], attributes: { [id]: { featureMap: { wired: true }, wiredCurrentType: PowerSource.WiredCurrentType.Dc } } });
      expect(getPowerSource(fake({ children: [fake(), child] }))).toBe('dc');
      expect(getPowerSource(fake({ children: [fake()] }))).toBeUndefined();
    });
  });

  describe('getBatteryLevel', () => {
    const id = PowerSource.id;

    test('returns undefined when endpoint not ready/active', () => {
      expect(getBatteryLevel(fake({ servers: [id] }))).toBeUndefined();
      expect(getBatteryLevel(fake({ servers: [id], ready: false }))).toBeUndefined();
      expect(getBatteryLevel(fake({ servers: [id], active: false }))).toBeUndefined();
    });

    test('returns the percentage from batPercentRemaining', () => {
      expect(getBatteryLevel(fake({ servers: [id], attributes: { [id]: { featureMap: { battery: true }, batPercentRemaining: 200 } } }))).toBe(100);
      expect(getBatteryLevel(fake({ servers: [id], attributes: { [id]: { featureMap: { battery: true }, batPercentRemaining: 101 } } }))).toBe(50.5);
    });

    test('returns undefined for invalid value, no battery feature or no cluster', () => {
      expect(getBatteryLevel(fake({ servers: [id], attributes: { [id]: { featureMap: { battery: true }, batPercentRemaining: null } } }))).toBeUndefined();
      expect(getBatteryLevel(fake({ servers: [id], attributes: { [id]: { featureMap: { wired: true } } } }))).toBeUndefined();
      expect(getBatteryLevel(fake())).toBeUndefined();
    });

    test('looks into child endpoints', () => {
      const child = fake({ servers: [id], attributes: { [id]: { featureMap: { battery: true }, batPercentRemaining: 100 } } });
      expect(getBatteryLevel(fake({ children: [child] }))).toBe(50);
      expect(getBatteryLevel(fake({ children: [fake()] }))).toBeUndefined();
    });
  });

  describe('getClusterTextFromDevice', () => {
    test('returns empty string when endpoint not ready/active', () => {
      expect(getClusterTextFromDevice(fake({ ready: false, list: [at(OnOff, 'onOff', true)] }))).toBe('');
      expect(getClusterTextFromDevice(fake({ active: false, list: [at(OnOff, 'onOff', true)] }))).toBe('');
    });

    test('ignores undefined values and attributes not handled', () => {
      expect(text(at(OnOff, 'onOff', undefined), at(OnOff, 'startUpOnOff', 1), at(LevelControl, 'minLevel', 1))).toBe('');
    });

    test('light: onOff, levelControl and colorControl', () => {
      colorAttributes.colorMode = ColorControl.ColorMode.CurrentHueAndCurrentSaturation;
      expect(
        text(
          at(OnOff, 'onOff', true),
          at(LevelControl, 'currentLevel', 128),
          at(ColorControl, 'colorMode', 0),
          at(ColorControl, 'currentHue', 120.4),
          at(ColorControl, 'currentSaturation', 50.6),
          at(ColorControl, 'currentX', 1),
          at(ColorControl, 'colorTemperatureMireds', 250),
        ),
      ).toBe('OnOff: true Level: 128 Mode: HS Hue: 120 Saturation: 51');
      colorAttributes.colorMode = ColorControl.ColorMode.CurrentXAndCurrentY;
      expect(text(at(ColorControl, 'colorMode', 1), at(ColorControl, 'currentX', 32768), at(ColorControl, 'currentY', 16384), at(ColorControl, 'currentHue', 1))).toBe(
        'Mode: XY X: 0.5 Y: 0.25',
      );
      colorAttributes.colorMode = ColorControl.ColorMode.ColorTemperatureMireds;
      expect(text(at(ColorControl, 'colorMode', 2), at(ColorControl, 'colorTemperatureMireds', 250.4), at(ColorControl, 'currentHue', 1))).toBe('Mode: CT ColorTemp: 250');
      colorAttributes.colorMode = 0;
    });

    test('switch, cover and lock', () => {
      expect(text(at(Switch, 'currentPosition', 1))).toBe('Position: 1');
      expect(text(at(WindowCovering, 'currentPositionLiftPercent100ths', 5000))).toBe('Cover position: 50%');
      expect(text(at(WindowCovering, 'currentPositionLiftPercent100ths', 10001))).toBe('');
      expect(text(at(DoorLock, 'lockState', DoorLock.LockState.Locked))).toBe('State: Locked');
      expect(text(at(DoorLock, 'lockState', DoorLock.LockState.Unlocked))).toBe('State: Not locked');
    });

    test('closureControl', () => {
      expect(text(at(ClosureControl, 'overallCurrentState', null))).toBe('Position: unknown Latch: unknown Speed: unknown SecureState: unknown');
      expect(text(at(ClosureControl, 'overallCurrentState', { position: 0, latch: true, speed: 1, secureState: false }))).toMatch(
        /^Position: .+ Latch: true Speed: .+ SecureState: false$/,
      );
      expect(text(at(ClosureControl, 'overallCurrentState', { position: 0 }))).toMatch(/^Position: .+ SecureState: unknown$/);
    });

    test('thermostat', () => {
      expect(
        text(
          at(Thermostat, 'localTemperature', 2150),
          at(Thermostat, 'occupiedHeatingSetpoint', 2000),
          at(Thermostat, 'occupiedCoolingSetpoint', 2500),
          at(Thermostat, 'systemMode', 1),
        ),
      ).toBe('Temperature: 21.5°C Heat to: 20°C Cool to: 25°C');
      expect(text(at(Thermostat, 'localTemperature', null))).toBe('');
    });

    test.each([ModeSelect, RvcRunMode, RvcCleanMode, LaundryWasherMode, OvenMode, MicrowaveOvenMode, DeviceEnergyManagementMode])('mode cluster %#', (cluster) => {
      const clusterName = at(cluster, 'currentMode', 1)[0];
      supportedModes.set(clusterName, [{ label: 'Eco', mode: 1 }]);
      expect(text(at(cluster, 'supportedModes', [{ label: 'Eco', mode: 1 }]), at(cluster, 'currentMode', 1))).toBe('Mode: Eco');
      expect(text(at(cluster, 'supportedModes', [{ label: 'Eco', mode: 1 }]), at(cluster, 'currentMode', 2))).toBe('');
      supportedModes.delete(clusterName);
      expect(text(at(cluster, 'currentMode', 1))).toBe('');
    });

    test('mode clusters use their own supportedModes regardless of the attribute order', () => {
      supportedModes.set('rvcRunMode', [{ label: 'Idle', mode: 1 }]);
      supportedModes.set('rvcCleanMode', [{ label: 'Vacuum', mode: 1 }]);
      expect(
        text(
          at(RvcRunMode, 'supportedModes', [{ label: 'Idle', mode: 1 }]),
          at(RvcRunMode, 'currentMode', 1),
          at(RvcCleanMode, 'currentMode', 1),
          at(RvcCleanMode, 'supportedModes', [{ label: 'Vacuum', mode: 1 }]),
        ),
      ).toBe('Mode: Idle Mode: Vacuum');
      supportedModes.clear();
    });

    test('robot vacuum and appliances operational states', () => {
      expect(text(at(OperationalState, 'operationalState', OperationalState.OperationalStateEnum.Running))).toBe('OpState: Running');
      expect(text(at(RvcOperationalState, 'operationalState', RvcOperationalState.OperationalState.Docked))).toBe('OpState: Docked');
      expect(text(at(PumpConfigurationAndControl, 'operationMode', 0))).toBe('Mode: 0');
      expect(text(at(ValveConfigurationAndControl, 'currentState', ValveConfigurationAndControl.ValveState.Open))).toBe('State: Open');
      expect(text(at(ValveConfigurationAndControl, 'currentState', null))).toBe('State: unknown');
    });

    test('descriptor and binding', () => {
      expect(text(at(Descriptor, 'clientList', [OnOff.id]))).toBe('Client cluster(s): [OnOff]');
      expect(text(at(Descriptor, 'clientList', []))).toBe('');
      expect(text(at(Binding, 'binding', []))).toBe('Bound cluster(s): none');
      expect(text(at(Binding, 'binding', [{ node: 1, group: 2, endpoint: 3, cluster: OnOff.id, fabricIndex: 1 }]))).toBe(
        'Bound cluster(s): [node: 1, group: 2, endpoint: 3, cluster: OnOff, fabricIndex: 1]',
      );
      expect(text(at(Binding, 'binding', [{ endpoint: 3 }]))).toBe('Bound cluster(s): [endpoint: 3]');
      expect(text(at(Binding, 'binding', [{ node: 1 }]))).toBe('Bound cluster(s): [node: 1]');
    });

    test('fan, application and fixed/user labels', () => {
      expect(
        text(at(FanControl, 'fanMode', FanControl.FanMode.High), at(FanControl, 'percentCurrent', 50), at(FanControl, 'speedCurrent', 3), at(FanControl, 'airflowDirection', 0)),
      ).toBe('Mode: High Percent: 50% Speed: 3 Direction: Forward');
      expect(text(at(FanControl, 'rockSetting', { rockLeftRight: true }), at(FanControl, 'windSetting', { sleepWind: true }))).toMatch(/^Rock: .+ Wind: .+/);
      expect(text(at(ApplicationBasic, 'applicationName', 'App1'))).toBe('App: App1');
      labels[FixedLabel.id] = [{ label: 'composed', value: 'Fixed' }];
      labels[UserLabel.id] = [{ label: 'other', value: 'x' }];
      expect(text(at(FixedLabel, 'labelList', []), at(UserLabel, 'labelList', []))).toBe('Composed: Fixed');
      labels[FixedLabel.id] = [{ label: 'other', value: 'x' }];
      labels[UserLabel.id] = undefined;
      expect(text(at(FixedLabel, 'labelList', []), at(UserLabel, 'labelList', []))).toBe('');
      labels[FixedLabel.id] = undefined;
      labels[UserLabel.id] = [{ label: 'composed', value: 'User' }];
      expect(text(at(FixedLabel, 'labelList', []), at(UserLabel, 'labelList', []))).toBe('Composed: User');
    });

    test('contact, smoke, air quality, alarms, filters, occupancy and energy management', () => {
      expect(text(at(BooleanState, 'stateValue', true))).toBe('Contact: true');
      expect(text(at(BooleanStateConfiguration, 'alarmsActive', { visual: true }))).toMatch(/^Active alarms: /);
      expect(text(at(SmokeCoAlarm, 'smokeState', SmokeCoAlarm.AlarmState.Normal), at(SmokeCoAlarm, 'coState', SmokeCoAlarm.AlarmState.Critical))).toBe(
        'Smoke: Normal Co: Critical',
      );
      expect(text(at(AirQuality, 'airQuality', AirQuality.AirQualityEnum.Good))).toBe('Air quality: Good');
      expect(text(at(HepaFilterMonitoring, 'condition', 90), at(ActivatedCarbonFilterMonitoring, 'condition', 80), at(WaterTankLevelMonitoring, 'condition', 70))).toBe(
        'Hepa filter: 90% Carbon filter: 80% Water tank: 70%',
      );
      expect(text(at(TemperatureAlarm, 'state', { highTemperature: true }))).toMatch(/^Temp alarm: /);
      expect(text(at(OccupancySensing, 'occupancy', { occupied: true }))).toBe('Occupancy: true');
      expect(text(at(DeviceEnergyManagement, 'esaCanGenerate', true), at(DeviceEnergyManagement, 'esaState', DeviceEnergyManagement.EsaState.Online))).toBe(
        'ESA can generate: true ESA state: Online',
      );
    });

    test('environmental sensor measurements', () => {
      expect(
        text(
          at(TemperatureMeasurement, 'measuredValue', 2150),
          at(RelativeHumidityMeasurement, 'measuredValue', 5050),
          at(PressureMeasurement, 'measuredValue', 1013),
          at(FlowMeasurement, 'measuredValue', 25),
        ),
      ).toBe('Temperature: 21.5 °C Humidity: 50.5% Pressure: 1013 hPa Flow: 2.5 m³/h');
      expect(text(at(IlluminanceMeasurement, 'measuredValue', null))).toBe('Illuminance: unknown');
      expect(text(at(IlluminanceMeasurement, 'measuredValue', 'x'))).toBe('');
      expect(text(at(IlluminanceMeasurement, 'measuredValue', 40000))).toBe('Illuminance: 10000 lx');
      expect(text(at(IlluminanceMeasurement, 'measuredValue', 40000), at(TemperatureMeasurement, 'measuredValue', 2150))).toBe('Illuminance: 10000 lx Temperature: 21.5 °C');
      expect(text(at(SoilMeasurement, 'soilMoistureMeasuredValue', 30))).toBe('Soil moisture: 30%');
      expect(text(at(TemperatureMeasurement, 'measuredValue', null), at(PressureMeasurement, 'measuredValue', 'x'))).toBe('Temperature: unknown');
      expect(text(at(PressureMeasurement, 'measuredValue', 10n))).toBe('Pressure: 10 hPa');
    });

    test('air quality concentration measurements', () => {
      expect(
        text(
          at(TotalVolatileOrganicCompoundsConcentrationMeasurement, 'measuredValue', 5),
          at(Pm1ConcentrationMeasurement, 'measuredValue', 1),
          at(Pm25ConcentrationMeasurement, 'measuredValue', 2),
          at(Pm10ConcentrationMeasurement, 'measuredValue', 3),
          at(FormaldehydeConcentrationMeasurement, 'measuredValue', 4),
        ),
      ).toBe('Voc: 5 Pm1: 1 Pm2.5: 2 Pm10: 3 CH₂O: 4');
    });

    test('electrical measurements', () => {
      expect(
        text(
          at(ElectricalPowerMeasurement, 'voltage', 230000),
          at(ElectricalPowerMeasurement, 'activeCurrent', 1500),
          at(ElectricalPowerMeasurement, 'activePower', 345000000),
          at(ElectricalPowerMeasurement, 'frequency', 50000),
          at(ElectricalEnergyMeasurement, 'cumulativeEnergyImported', { energy: 2_000_000 }),
          at(ElectricalEnergyMeasurement, 'cumulativeEnergyExported', { energy: 3_000_000n }),
        ),
      ).toBe('Voltage: 230V Current: 1.5A Power: 345kW Frequency: 50Hz Imported: 2kWh Exported: 3kWh');
      expect(text(at(ElectricalEnergyMeasurement, 'cumulativeEnergyImported', null), at(ElectricalEnergyMeasurement, 'cumulativeEnergyExported', { energy: 'x' }))).toBe(
        'Imported: unknown',
      );
    });
  });
  describe('getVendorIdName', () => {
    test.each([
      [4937, '(AppleHome)'],
      [4996, '(AppleKeyChain)'],
      [4362, '(SmartThings)'],
      [4939, '(HomeAssistant)'],
      [24582, '(GoogleHome)'],
      [4631, '(Alexa)'],
      [4701, '(Tuya)'],
      [4718, '(Xiaomi)'],
      [4742, '(eWeLink)'],
      [5264, '(Shelly)'],
      [5010, '(Tapo)'],
      [0x1488, '(ShortcutLabsFlic)'],
      [0xfff1, '(MatterTest)'],
      [1, '(Unknown vendorId)'],
    ])('vendor id %i', (vendorId, name) => {
      expect(getVendorIdName(vendorId)).toBe(name);
    });

    test('returns empty string for undefined or 0', () => {
      expect(getVendorIdName(undefined)).toBe('');
      expect(getVendorIdName(0)).toBe('');
    });
  });

  describe('truncateUtf8', () => {
    test('keeps the strings that fit and cuts the others at the last whole character', () => {
      expect(truncateUtf8('Matterbridge', 32)).toBe('Matterbridge');
      expect(truncateUtf8('Matterbridge example dynamic plugin', 32)).toBe('Matterbridge example dynamic plu');
      expect(truncateUtf8('', 32)).toBe('');
      expect(truncateUtf8('Caffè', 5)).toBe('Caff'); // è is 2 bytes
      expect(truncateUtf8('Caffè', 6)).toBe('Caffè');
      expect(truncateUtf8('ab😀', 5)).toBe('ab'); // 😀 is 4 bytes and one character
      expect(truncateUtf8('ab😀', 6)).toBe('ab😀');
    });
  });

  describe('root camera Root Node', () => {
    test('adds the Time Synchronization server, client and initial state', () => {
      const endpoint = rootCameraEndpoint();
      expect((endpoint.behaviors as Record<string, unknown>)['timeSynchronization']).toBe(MatterbridgeTimeSynchronizationServer);
      expect((endpoint.clientClusters as Record<string, unknown>)['timeSynchronization']).toBe(TimeSynchronizationClient);
      expect(rootCameraOptions().timeSynchronization.timeZone).toHaveLength(1);
    });
  });

  describe('sanitizeFabricInformations', () => {
    const fabric = { fabricIndex: 1, fabricId: 123n, nodeId: 456n, rootNodeId: 789n, rootVendorId: 4939, label: 'Home', extra: 'ignored' } as unknown as ExposedFabricInformation;

    test('converts bigint to string and adds the vendor name', () => {
      const result = sanitizeFabricInformations([fabric, { ...fabric, fabricIndex: 2, rootVendorId: 1, label: '' } as unknown as ExposedFabricInformation]);
      expect(result).toEqual([
        { fabricIndex: 1, fabricId: '123', nodeId: '456', rootNodeId: '789', rootVendorId: 4939, rootVendorName: '(HomeAssistant)', label: 'Home' },
        { fabricIndex: 2, fabricId: '123', nodeId: '456', rootNodeId: '789', rootVendorId: 1, rootVendorName: '(Unknown vendorId)', label: '' },
      ]);
      expect(() => JSON.stringify(result)).not.toThrow();
    });

    test('empty list', () => {
      expect(sanitizeFabricInformations([])).toEqual([]);
    });
  });

  describe('sanitizeSessionInformation', () => {
    const session = {
      name: 'secure/udp',
      nodeId: 1n,
      peerNodeId: 2n,
      fabric: { fabricIndex: 1, fabricId: 3n, nodeId: 4n, rootNodeId: 5n, rootVendorId: 4996, label: 'Apple' },
      isPeerActive: true,
      lastInteractionTimestamp: 1720035723121,
      lastActiveTimestamp: 1720035761223,
      numberOfActiveSubscriptions: 2,
    } as unknown as SessionsBehavior.Session;

    test('converts bigint to string and timestamps to ISO', () => {
      const result = sanitizeSessionInformation([session]);
      expect(result).toEqual([
        {
          name: 'secure/udp',
          nodeId: '1',
          peerNodeId: '2',
          fabric: { fabricIndex: 1, fabricId: '3', nodeId: '4', rootNodeId: '5', rootVendorId: 4996, rootVendorName: '(AppleKeyChain)', label: 'Apple' },
          isPeerActive: true,
          lastInteractionTimestamp: '2024-07-03T19:42:03.121Z',
          lastActiveTimestamp: '2024-07-03T19:42:41.223Z',
          numberOfActiveSubscriptions: 2,
        },
      ]);
      expect(() => JSON.stringify(result)).not.toThrow();
    });

    test('filters out sessions with an inactive peer', () => {
      expect(sanitizeSessionInformation([{ ...session, isPeerActive: false }])).toEqual([]);
      expect(sanitizeSessionInformation([])).toEqual([]);
    });

    test('session without fabric', () => {
      expect(sanitizeSessionInformation([{ ...session, fabric: undefined }])[0].fabric).toBeUndefined();
    });

    test('invalid timestamps become an empty string', () => {
      const [undefinedTimestamps] = sanitizeSessionInformation([{ ...session, lastInteractionTimestamp: undefined, lastActiveTimestamp: undefined }]);
      expect(undefinedTimestamps.lastInteractionTimestamp).toBe('');
      expect(undefinedTimestamps.lastActiveTimestamp).toBe('');
      const [neverActive] = sanitizeSessionInformation([{ ...session, lastActiveTimestamp: 0 }]);
      expect(neverActive.lastActiveTimestamp).toBe('');
      const [outOfRange] = sanitizeSessionInformation([{ ...session, lastInteractionTimestamp: 8.64e15 + 1 }]);
      expect(outOfRange.lastInteractionTimestamp).toBe('');
    });
  });

  describe('getServerNodeData', () => {
    const serverNode = {
      id: 'node-store',
      lifecycle: { isOnline: true },
      state: {
        commissioning: {
          commissioned: true,
          pairingCodes: { qrPairingCode: 'MT:QR', manualPairingCode: '1234-567-8901' },
          fabrics: { 1: { fabricIndex: 1, fabricId: 3n, nodeId: 4n, rootNodeId: 5n, rootVendorId: 4939, label: 'HA' } },
        },
        administratorCommissioning: { windowStatus: 0 },
        sessions: {
          sessions: {
            1: { name: 's', nodeId: 1n, peerNodeId: 2n, isPeerActive: true, lastInteractionTimestamp: 1720035723121, lastActiveTimestamp: 0, numberOfActiveSubscriptions: 0 },
          },
        },
        basicInformation: { serialNumber: 'SN123' },
      },
    } as unknown as ServerNode;

    afterEach(() => {
      clearAdvertisingNodes();
    });

    test('returns the sanitized server node data when not advertising', () => {
      const data = getServerNodeData(serverNode);
      expect(data).toEqual({
        id: 'node-store',
        online: true,
        commissioned: true,
        advertising: false,
        advertiseTime: 0,
        windowStatus: 0,
        qrPairingCode: 'MT:QR',
        manualPairingCode: '1234-567-8901',
        fabricInformations: [{ fabricIndex: 1, fabricId: '3', nodeId: '4', rootNodeId: '5', rootVendorId: 4939, rootVendorName: '(HomeAssistant)', label: 'HA' }],
        sessionInformations: [
          {
            name: 's',
            nodeId: '1',
            peerNodeId: '2',
            fabric: undefined,
            isPeerActive: true,
            lastInteractionTimestamp: '2024-07-03T19:42:03.121Z',
            lastActiveTimestamp: '',
            numberOfActiveSubscriptions: 0,
          },
        ],
        serialNumber: 'SN123',
      });
      expect(() => JSON.stringify(data)).not.toThrow();
      const device = Object.assign(fake({ mode: 'server' }), {
        plugin: 'plugin',
        deviceType: 0x0100,
        name: 'OnOffLight',
        deviceName: 'Light',
        serialNumber: 'SN123',
        uniqueId: 'unique',
        serverNode,
      });
      expect(toApiDevice(device)?.matter).toBeUndefined();
      const apiDevice = toApiDevice(device, true);
      expect(apiDevice?.matter).toEqual(data);
      expect(() => JSON.stringify(apiDevice)).not.toThrow();
    });

    test('reports advertising when the node is in the advertising map', () => {
      setAdvertisingNode('node-store', 1720035723121);
      expect(getServerNodeData(serverNode)).toMatchObject({ advertising: true, advertiseTime: 1720035723121 });
      setAdvertisingNode('node-store', 0);
      expect(getServerNodeData(serverNode)).toMatchObject({ advertising: false, advertiseTime: 0 });
    });

    test('setAdvertisingNode and deleteAdvertisingNode', () => {
      setAdvertisingNode('node-store', 1234);
      expect(getServerNodeData(serverNode)).toMatchObject({ advertising: true, advertiseTime: 1234 });
      setAdvertisingNode('node-store', 5678);
      expect(getServerNodeData(serverNode)).toMatchObject({ advertising: true, advertiseTime: 5678 });
      deleteAdvertisingNode('node-store');
      expect(getServerNodeData(serverNode)).toMatchObject({ advertising: false, advertiseTime: 0 });
      deleteAdvertisingNode('node-store'); // no-op when missing
      expect(getServerNodeData(serverNode)).toMatchObject({ advertising: false, advertiseTime: 0 });
    });

    test('clearAdvertisingNodes', () => {
      const otherServerNode = Object.create(serverNode, { id: { value: 'other-store' } }) as ServerNode;
      setAdvertisingNode('node-store', 1234);
      setAdvertisingNode('other-store', 5678);
      expect(getServerNodeData(serverNode)).toMatchObject({ advertising: true, advertiseTime: 1234 });
      expect(getServerNodeData(otherServerNode)).toMatchObject({ advertising: true, advertiseTime: 5678 });
      clearAdvertisingNodes();
      expect(getServerNodeData(serverNode)).toMatchObject({ advertising: false, advertiseTime: 0 });
      expect(getServerNodeData(otherServerNode)).toMatchObject({ advertising: false, advertiseTime: 0 });
      clearAdvertisingNodes(); // no-op when empty
      expect(getServerNodeData(serverNode)).toMatchObject({ advertising: false, advertiseTime: 0 });
    });

    test('should track the node as advertising until the window closes when allowBasicCommissioning opens it', async () => {
      let windowOptions: { onClose?: () => unknown } | undefined;
      const allow = vi.fn(async (options: { onClose?: () => unknown }) => {
        windowOptions = options;
      });
      const commissioningNode = Object.create(serverNode, { env: { value: { get: () => ({ allowBasicCommissioning: allow }) } } }) as ServerNode;
      const onClosed = vi.fn();
      await allowBasicCommissioning(commissioningNode, onClosed);
      expect(allow).toHaveBeenCalledTimes(1);
      expect(getServerNodeData(serverNode)).toMatchObject({ advertising: true });
      expect(onClosed).not.toHaveBeenCalled();
      // matter.js invokes onClose whatever closes the window: timeout, commissioning, failed attempts or endCommissioning
      windowOptions?.onClose?.();
      expect(getServerNodeData(serverNode)).toMatchObject({ advertising: false, advertiseTime: 0 });
      expect(onClosed).toHaveBeenCalledTimes(1);
    });

    test('should not track the node as advertising when allowBasicCommissioning cannot open the window', async () => {
      const commissioningNode = Object.create(serverNode, {
        env: {
          value: {
            get: () => ({
              allowBasicCommissioning: async (): Promise<never> => {
                throw new Error('Busy');
              },
            }),
          },
        },
      }) as ServerNode;
      await expect(allowBasicCommissioning(commissioningNode, vi.fn())).rejects.toThrow('Busy');
      expect(getServerNodeData(serverNode)).toMatchObject({ advertising: false, advertiseTime: 0 });
    });
  });

  test('toDevice converts the deviceTypes map to the device type codes', () => {
    const endpoint = {
      uniqueId: 'DeviceUniqueIdTypes',
      deviceTypes: new Map([
        [0x0100, {}],
        [0x0013, {}],
      ]),
    } as unknown as MatterbridgeEndpoint;
    expect(toDevice(endpoint).deviceTypes).toEqual([0x0100, 0x0013]);
    const baseDevice = { uniqueId: 'DeviceUniqueIdTypes', deviceTypes: [0x0100, 0x0013] } as unknown as Device;
    expect(toDevice(baseDevice).deviceTypes).toEqual([0x0100, 0x0013]);
    expect(toDevice({ uniqueId: 'DeviceUniqueIdTypes' } as unknown as Device).deviceTypes).toBeUndefined();
  });
});
