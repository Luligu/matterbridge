/**
 * @file packages/core/buntest/devices/airConditioner.test.ts
 * @description This file contains the tests for the AirConditioner device.
 * @author Luca Liguori
 */

const NAME = 'AirConditioner';
const MATTER_PORT = 8001; // Unique test port (ensure no collision with other device tests)
const MATTER_CREATE_ONLY = true;

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'bun:test';

import { FanControl } from '@matter/types/clusters/fan-control';
import { Identify } from '@matter/types/clusters/identify';
import { OnOff } from '@matter/types/clusters/on-off';
import { PowerSource } from '@matter/types/clusters/power-source';
import { Thermostat } from '@matter/types/clusters/thermostat';
import { ThermostatUserInterfaceConfiguration } from '@matter/types/clusters/thermostat-user-interface-configuration';
import {
  addBridgedDevice,
  aggregator,
  createServerNode,
  createTestEnvironment,
  deleteDevice,
  destroyTestEnvironment,
  flushServerNode,
  server,
  startServerNode,
  stopServerNode,
} from '@matterbridge/test-utils/buntest/matter';
import { loggerErrorSpy, loggerFatalSpy, loggerWarnSpy, setupTest } from '@matterbridge/test-utils/buntest/setup';
import { stringify } from 'node-ansi-logger';

import { AirConditioner } from '../../src/devices/airConditioner.js';
import { roomAirConditioner } from '../../src/matterbridgeDeviceTypes.js';
import { featuresFor } from '../../src/matterbridgeEndpointHelpers.js';

// Setup the test environment
await setupTest(NAME, false);

describe('Matterbridge ' + NAME, () => {
  let device: AirConditioner;

  beforeAll(async () => {
    // Create the Matter test environment
    await createTestEnvironment();
  });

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
    // Destroy the Matter test environment
    await destroyTestEnvironment();
    // Restore all mocks
    vi.restoreAllMocks();
  });

  test('create the server node', async () => {
    await createServerNode(MATTER_PORT, roomAirConditioner.code, 0, 0, 0);
    expect(server).toBeDefined();
    expect(aggregator).toBeDefined();
  });

  test('create an air conditioner device (defaults)', () => {
    device = new AirConditioner('Air Conditioner Test Device', 'AC123456');
    expect(device).toBeDefined();
    expect(device.id).toBe('AirConditionerTestDevice-AC123456');

    // Cluster servers existence
    expect(device.hasClusterServer(Identify.id)).toBeTruthy();
    expect(featuresFor(device, 'Identify')).toEqual({});
    expect(device.hasClusterServer(PowerSource.id)).toBeTruthy();
    expect(featuresFor(device, 'PowerSource')).toEqual({ battery: false, rechargeable: false, replaceable: false, wired: true });
    expect(device.hasClusterServer(OnOff.id)).toBeTruthy(); // Dead Front On/Off cluster
    expect(featuresFor(device, 'OnOff')).toEqual({ deadFrontBehavior: true, lighting: false, offOnly: false }); // Dead Front On/Off cluster
    expect(device.hasClusterServer(Thermostat.id)).toBeTruthy();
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
    expect(device.hasClusterServer(ThermostatUserInterfaceConfiguration.id)).toBeTruthy();
    expect(featuresFor(device, 'ThermostatUserInterfaceConfiguration')).toEqual({});
    expect(device.hasClusterServer(FanControl.id)).toBeTruthy();
    expect(featuresFor(device, 'FanControl')).toEqual({ airflowDirection: false, auto: true, multiSpeed: false, rocking: false, step: true, wind: false });
    expect(device.getAllClusterServerNames()).toEqual([
      'descriptor',
      'matterbridge',
      'identify',
      'powerSource',
      'onOff',
      'thermostat',
      'thermostatUserInterfaceConfiguration',
      'fanControl',
    ]);
  });

  test('create an air conditioner device (custom options)', async () => {
    const custom = new AirConditioner('Bedroom AC', 'AC654321', { localTemperature: 30, percentSetting: 40 });
    expect(custom).toBeDefined();
    expect(custom.id).toBe('BedroomAC-AC654321');
    expect(custom.getClusterServerOptions(Thermostat.id)).toEqual({
      absMaxCoolSetpointLimit: 5000,
      absMaxHeatSetpointLimit: 4900,
      absMinCoolSetpointLimit: 100,
      absMinHeatSetpointLimit: 0,
      controlSequenceOfOperation: Thermostat.ControlSequenceOfOperation.CoolingAndHeating,
      externalMeasuredIndoorTemperature: 3000,
      localTemperature: 3000,
      maxCoolSetpointLimit: 5000,
      maxHeatSetpointLimit: 4900,
      minCoolSetpointLimit: 100,
      minHeatSetpointLimit: 0,
      minSetpointDeadBand: 10,
      occupiedCoolingSetpoint: 2500,
      occupiedHeatingSetpoint: 2100,
      systemMode: Thermostat.SystemMode.Auto,
      thermostatRunningMode: Thermostat.ThermostatRunningMode.Off,
      thermostatRunningState: {
        cool: false,
        coolStage2: false,
        fan: false,
        fanStage2: false,
        fanStage3: false,
        heat: false,
        heatStage2: false,
      },
    });
    expect(custom.getClusterServerOptions(ThermostatUserInterfaceConfiguration.id)).toEqual({
      keypadLockout: 0,
      scheduleProgrammingVisibility: 0,
      temperatureDisplayMode: 0,
    });
    expect(custom.getClusterServerOptions(FanControl.id)).toEqual({ fanMode: 0, fanModeSequence: 2, percentSetting: 40, percentCurrent: 0 });
    expect(await addBridgedDevice(aggregator, custom, 0, 0, 0, 0)).toBeTruthy();
    expect(custom.getAllClusterServerNames()).toEqual([
      'descriptor',
      'matterbridge',
      'identify',
      'powerSource',
      'onOff',
      'thermostat',
      'thermostatUserInterfaceConfiguration',
      'fanControl',
      'index',
      'bridgedDeviceBasicInformation',
    ]);
    expect(await deleteDevice(aggregator, custom, 0, 0, 0, 0)).toBeTruthy();
  });

  test('add air conditioner to server', async () => {
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    expect(device.getAllClusterServerNames()).toEqual([
      'descriptor',
      'matterbridge',
      'identify',
      'powerSource',
      'onOff',
      'thermostat',
      'thermostatUserInterfaceConfiguration',
      'fanControl',
      'index',
      'bridgedDeviceBasicInformation',
    ]);
  });

  test('fan control attributes check', () => {
    // Presence
    expect(device.hasAttributeServer(FanControl, 'percentSetting')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'percentCurrent')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'fanMode')).toBe(true);
    expect(device.hasAttributeServer(FanControl, 'fanModeSequence')).toBe(true);
    // Default values from constructor (0,0)
    expect(device.getAttribute(FanControl.id, 'percentSetting')).toBe(0);
    expect(device.getAttribute(FanControl.id, 'percentCurrent')).toBe(0);
    expect(device.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Off);
    expect(device.getAttribute(FanControl.id, 'fanModeSequence')).toBe(FanControl.FanModeSequence.OffLowMedHighAuto);
  });

  test('thermostat attributes check', () => {
    // Presence
    expect(device.hasClusterServer(Thermostat.id)).toBe(true);
    expect(device.hasClusterServer(Thermostat)).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'localTemperature')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'minSetpointDeadBand')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'minHeatSetpointLimit')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'maxHeatSetpointLimit')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'minCoolSetpointLimit')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'maxCoolSetpointLimit')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'systemMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'thermostatRunningMode')).toBe(true);
    expect(device.hasAttributeServer(Thermostat.id, 'thermostatRunningState')).toBe(true);
    // Default values (scaled by 100 for temperatures and 10 for minSetpointDeadBand)
    expect(device.getAttribute(Thermostat.id, 'localTemperature')).toBe(2300);
    expect(device.getAttribute(Thermostat.id, 'occupiedHeatingSetpoint')).toBe(2100);
    expect(device.getAttribute(Thermostat.id, 'occupiedCoolingSetpoint')).toBe(2500);
    expect(device.getAttribute(Thermostat.id, 'minSetpointDeadBand')).toBe(10);
    expect(device.getAttribute(Thermostat.id, 'minHeatSetpointLimit')).toBe(0);
    expect(device.getAttribute(Thermostat.id, 'maxHeatSetpointLimit')).toBe(4900);
    expect(device.getAttribute(Thermostat.id, 'minCoolSetpointLimit')).toBe(100);
    expect(device.getAttribute(Thermostat.id, 'maxCoolSetpointLimit')).toBe(5000);
    expect(device.getAttribute(Thermostat.id, 'systemMode')).toBe(1);
    expect(device.getAttribute(Thermostat.id, 'thermostatRunningMode')).toBe(0);
    expect(device.getAttribute(Thermostat.id, 'thermostatRunningState')).toEqual({
      cool: false,
      coolStage2: false,
      fan: false,
      fanStage2: false,
      fanStage3: false,
      heat: false,
      heatStage2: false,
    });
  });

  test('thermostat UI configuration attributes check', () => {
    // Presence
    expect(device.hasClusterServer(ThermostatUserInterfaceConfiguration.id)).toBe(true);
    expect(device.hasAttributeServer(ThermostatUserInterfaceConfiguration.id, 'temperatureDisplayMode')).toBe(true);
    expect(device.hasAttributeServer(ThermostatUserInterfaceConfiguration.id, 'keypadLockout')).toBe(true);
    expect(device.hasAttributeServer(ThermostatUserInterfaceConfiguration.id, 'scheduleProgrammingVisibility')).toBe(true);
    // Default values
    expect(device.getAttribute(ThermostatUserInterfaceConfiguration.id, 'temperatureDisplayMode')).toBe(0);
    expect(device.getAttribute(ThermostatUserInterfaceConfiguration.id, 'keypadLockout')).toBe(0);
    expect(device.getAttribute(ThermostatUserInterfaceConfiguration.id, 'scheduleProgrammingVisibility')).toBe(0);
  });

  test('device forEachAttribute', () => {
    const attributes: {
      clusterName: string;
      clusterId: number;
      attributeName: string;
      attributeId: number;
      attributeValue: string | number | bigint | boolean | object | null | undefined;
    }[] = [];
    device.forEachAttribute((clusterName, clusterId, attributeName, attributeId, attributeValue) => {
      if (attributeValue === undefined) return;
      if (['serverList', 'clientList', 'partsList', 'attributeList', 'acceptedCommandList', 'generatedCommandList'].includes(attributeName)) {
        const sortedAttributeValue = (attributeValue as number[]).toSorted((a, b) => a - b);
        attributes.push({ clusterName, clusterId, attributeName, attributeId, attributeValue: sortedAttributeValue });
      } else {
        attributes.push({ clusterName, clusterId, attributeName, attributeId, attributeValue });
      }
    });
    expect(
      attributes
        .map(
          ({ clusterName, clusterId, attributeName, attributeId, attributeValue }) =>
            `${clusterName}(0x${clusterId.toString(16)}).${attributeName}(0x${attributeId.toString(16)})=${stringify(attributeValue, false)}`,
        )
        .toSorted(),
    ).toEqual(
      [
        'bridgedDeviceBasicInformation(0x39).acceptedCommandList(0xfff9)=[  ]',
        'bridgedDeviceBasicInformation(0x39).attributeList(0xfffb)=[ 1, 2, 3, 4, 5, 7, 8, 9, 10, 13, 14, 15, 17, 18, 24, 65528, 65529, 65531, 65532, 65533 ]',
        'bridgedDeviceBasicInformation(0x39).clusterRevision(0xfffd)=6',
        'bridgedDeviceBasicInformation(0x39).configurationVersion(0x18)=1',
        'bridgedDeviceBasicInformation(0x39).featureMap(0xfffc)={ bridgedIcdSupport: false }',
        'bridgedDeviceBasicInformation(0x39).generatedCommandList(0xfff8)=[  ]',
        'bridgedDeviceBasicInformation(0x39).hardwareVersion(0x7)=1',
        "bridgedDeviceBasicInformation(0x39).hardwareVersionString(0x8)='1.0.0'",
        "bridgedDeviceBasicInformation(0x39).nodeLabel(0x5)='Air Conditioner Test Device'",
        'bridgedDeviceBasicInformation(0x39).productId(0x4)=32768',
        "bridgedDeviceBasicInformation(0x39).productLabel(0xe)='Matter Endpoint'",
        "bridgedDeviceBasicInformation(0x39).productName(0x3)='Matterbridge Air Conditioner'",
        "bridgedDeviceBasicInformation(0x39).productUrl(0xd)='https://matterbridge.io'",
        'bridgedDeviceBasicInformation(0x39).reachable(0x11)=true',
        "bridgedDeviceBasicInformation(0x39).serialNumber(0xf)='AC123456'",
        'bridgedDeviceBasicInformation(0x39).softwareVersion(0x9)=1',
        "bridgedDeviceBasicInformation(0x39).softwareVersionString(0xa)='1.0.0'",
        "bridgedDeviceBasicInformation(0x39).uniqueId(0x12)='1b456dbb5e49481e63bd0bd64d0ec352'",
        'bridgedDeviceBasicInformation(0x39).vendorId(0x2)=65521',
        "bridgedDeviceBasicInformation(0x39).vendorName(0x1)='Matterbridge'",
        'descriptor(0x1d).acceptedCommandList(0xfff9)=[  ]',
        'descriptor(0x1d).attributeList(0xfffb)=[ 0, 1, 2, 3, 65528, 65529, 65531, 65532, 65533 ]',
        'descriptor(0x1d).clientList(0x2)=[  ]',
        'descriptor(0x1d).clusterRevision(0xfffd)=3',
        'descriptor(0x1d).deviceTypeList(0x0)=[ { deviceType: 114, revision: 4 }, { deviceType: 17, revision: 1 }, { deviceType: 19, revision: 3 } ]',
        'descriptor(0x1d).featureMap(0xfffc)={ tagList: false }',
        'descriptor(0x1d).generatedCommandList(0xfff8)=[  ]',
        'descriptor(0x1d).partsList(0x3)=[  ]',
        'descriptor(0x1d).serverList(0x1)=[ 3, 6, 29, 47, 57, 513, 514, 516 ]',
        'fanControl(0x202).acceptedCommandList(0xfff9)=[ 0 ]',
        'fanControl(0x202).attributeList(0xfffb)=[ 0, 1, 2, 3, 65528, 65529, 65531, 65532, 65533 ]',
        'fanControl(0x202).clusterRevision(0xfffd)=6',
        'fanControl(0x202).fanMode(0x0)=0',
        'fanControl(0x202).fanModeSequence(0x1)=2',
        'fanControl(0x202).featureMap(0xfffc)={ multiSpeed: false, auto: true, rocking: false, wind: false, step: true, airflowDirection: false }',
        'fanControl(0x202).generatedCommandList(0xfff8)=[  ]',
        'fanControl(0x202).percentCurrent(0x3)=0',
        'fanControl(0x202).percentSetting(0x2)=0',
        'identify(0x3).acceptedCommandList(0xfff9)=[ 0, 64 ]',
        'identify(0x3).attributeList(0xfffb)=[ 0, 1, 65528, 65529, 65531, 65532, 65533 ]',
        'identify(0x3).clusterRevision(0xfffd)=6',
        'identify(0x3).featureMap(0xfffc)={  }',
        'identify(0x3).generatedCommandList(0xfff8)=[  ]',
        'identify(0x3).identifyTime(0x0)=0',
        'identify(0x3).identifyType(0x1)=0',
        'onOff(0x6).acceptedCommandList(0xfff9)=[ 0, 1, 2 ]',
        'onOff(0x6).attributeList(0xfffb)=[ 0, 65528, 65529, 65531, 65532, 65533 ]',
        'onOff(0x6).clusterRevision(0xfffd)=6',
        'onOff(0x6).featureMap(0xfffc)={ lighting: false, deadFrontBehavior: true, offOnly: false }',
        'onOff(0x6).generatedCommandList(0xfff8)=[  ]',
        'onOff(0x6).onOff(0x0)=true',
        'powerSource(0x2f).acceptedCommandList(0xfff9)=[  ]',
        'powerSource(0x2f).attributeList(0xfffb)=[ 0, 1, 2, 5, 31, 65528, 65529, 65531, 65532, 65533 ]',
        'powerSource(0x2f).clusterRevision(0xfffd)=3',
        "powerSource(0x2f).description(0x2)='AC Power'",
        'powerSource(0x2f).endpointList(0x1f)=[ 3 ]',
        'powerSource(0x2f).featureMap(0xfffc)={ wired: true, battery: false, rechargeable: false, replaceable: false }',
        'powerSource(0x2f).generatedCommandList(0xfff8)=[  ]',
        'powerSource(0x2f).order(0x1)=0',
        'powerSource(0x2f).status(0x0)=1',
        'powerSource(0x2f).wiredCurrentType(0x5)=0',
        'thermostat(0x201).absMaxCoolSetpointLimit(0x6)=5000',
        'thermostat(0x201).absMaxHeatSetpointLimit(0x4)=4900',
        'thermostat(0x201).absMinCoolSetpointLimit(0x5)=100',
        'thermostat(0x201).absMinHeatSetpointLimit(0x3)=0',
        'thermostat(0x201).acceptedCommandList(0xfff9)=[ 0 ]',
        'thermostat(0x201).attributeList(0xfffb)=[ 0, 3, 4, 5, 6, 17, 18, 21, 22, 23, 24, 25, 27, 28, 30, 41, 65528, 65529, 65531, 65532, 65533 ]',
        'thermostat(0x201).clusterRevision(0xfffd)=11',
        'thermostat(0x201).controlSequenceOfOperation(0x1b)=4',
        'thermostat(0x201).featureMap(0xfffc)={ heating: true, cooling: true, occupancy: false, setback: false, autoMode: true, localTemperatureNotExposed: false, matterScheduleConfiguration: false, presets: false, events: false, thermostatSuggestions: false }',
        'thermostat(0x201).generatedCommandList(0xfff8)=[  ]',
        'thermostat(0x201).localTemperature(0x0)=2300',
        'thermostat(0x201).maxCoolSetpointLimit(0x18)=5000',
        'thermostat(0x201).maxHeatSetpointLimit(0x16)=4900',
        'thermostat(0x201).minCoolSetpointLimit(0x17)=100',
        'thermostat(0x201).minHeatSetpointLimit(0x15)=0',
        'thermostat(0x201).minSetpointDeadBand(0x19)=10',
        'thermostat(0x201).occupiedCoolingSetpoint(0x11)=2500',
        'thermostat(0x201).occupiedHeatingSetpoint(0x12)=2100',
        'thermostat(0x201).systemMode(0x1c)=1',
        'thermostat(0x201).thermostatRunningMode(0x1e)=0',
        'thermostat(0x201).thermostatRunningState(0x29)={ heat: false, cool: false, fan: false, heatStage2: false, coolStage2: false, fanStage2: false, fanStage3: false }',
        'thermostatUserInterfaceConfiguration(0x204).acceptedCommandList(0xfff9)=[  ]',
        'thermostatUserInterfaceConfiguration(0x204).attributeList(0xfffb)=[ 0, 1, 2, 65528, 65529, 65531, 65532, 65533 ]',
        'thermostatUserInterfaceConfiguration(0x204).clusterRevision(0xfffd)=2',
        'thermostatUserInterfaceConfiguration(0x204).featureMap(0xfffc)={  }',
        'thermostatUserInterfaceConfiguration(0x204).generatedCommandList(0xfff8)=[  ]',
        'thermostatUserInterfaceConfiguration(0x204).keypadLockout(0x1)=0',
        'thermostatUserInterfaceConfiguration(0x204).scheduleProgrammingVisibility(0x2)=0',
        'thermostatUserInterfaceConfiguration(0x204).temperatureDisplayMode(0x0)=0',
      ].toSorted(),
    );
  });

  test('start the server node', async () => {
    if (!MATTER_CREATE_ONLY) await startServerNode();
    expect(server).toBeDefined();
    expect(aggregator).toBeDefined();
  });

  test('stop the server node', async () => {
    expect(server).toBeDefined();
    expect(aggregator).toBeDefined();
    if (MATTER_CREATE_ONLY) await flushServerNode(0, 0, 0, 0);
    else await stopServerNode();
  });
});
