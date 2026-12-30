/**
 * @file packages/core/buntest/matterbrdgeEndpoint-composition.test.ts
 * @description Audit Descriptor.PartsList and PowerSource.EndpointList for bridged devices.
 * @author Luca Liguori
 */

const NAME = 'EndpointComposition';
const MATTER_PORT = 11500;
const MATTER_CREATE_ONLY = true;

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'bun:test';

import { DescriptorServer } from '@matter/node/behaviors/descriptor';
import { PowerSourceServer } from '@matter/node/behaviors/power-source';
import { Descriptor, ElectricalEnergyMeasurement, ElectricalPowerMeasurement, TemperatureMeasurement } from '@matter/types/clusters';
import { Namespace } from '@matter/types/globals';
import {
  addBridgedDevice,
  aggregator,
  createServerNode,
  createTestEnvironment,
  destroyTestEnvironment,
  flushServerNode,
  server,
  startServerNode,
  stopServerNode,
} from '@matterbridge/test-utils/buntest/matter';
import { setupTest } from '@matterbridge/test-utils/buntest/setup';

import { bridgedNode, electricalSensor, humiditySensor, powerSource, temperatureSensor } from '../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../src/matterbridgeEndpoint.js';

// Setup the test environment
await setupTest(NAME, false);

describe('Matterbridge ' + NAME, () => {
  beforeAll(async () => {
    // Setup the Matter test environment
    await createTestEnvironment();

    // Create the server node and aggregator
    await createServerNode(MATTER_PORT, undefined, 0, 0, 0);

    // Start the server node if not in create-only mode
    if (!MATTER_CREATE_ONLY) await startServerNode();
  });

  beforeEach(() => {
    // Clear all mocks
    vi.clearAllMocks();
  });

  afterEach(async () => {
    for (const device of aggregator.parts) await device.delete();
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

  test('should list all descendants on a bridged meter when phases are nested', async () => {
    const tagList = [{ mfgCode: null, namespaceId: Namespace.CommonNumber, tag: 1, label: 'Meter' }];
    const meter = new MatterbridgeEndpoint([bridgedNode, powerSource], { id: 'meter', tagList });
    meter.createDefaultPowerSourceWiredClusterServer();
    meter.createDefaultBridgedDeviceBasicInformationClusterServer('Meter', 'meter-1');
    const clusters = [ElectricalPowerMeasurement.id, ElectricalEnergyMeasurement.id];
    const total = meter.addChildDeviceTypeWithClusterServer('em:0', electricalSensor, clusters);
    const phases = ['em:1', 'em:2', 'em:3'].map((id) => total.addChildDeviceTypeWithClusterServer(id, electricalSensor, clusters));
    const temperature = meter.addChildDeviceTypeWithClusterServer('temperature:0', temperatureSensor, [TemperatureMeasurement.id]);
    meter.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, meter)).toBe(true);

    const phaseNumbers = phases.map((phase) => phase.number);
    const family = [total.number, ...phaseNumbers, temperature.number].toSorted((a, b) => a - b);
    const aggregated = [meter.number, ...family].toSorted((a, b) => a - b);
    expect(server.stateOf(DescriptorServer).partsList).toEqual([aggregator.number, ...aggregated].toSorted((a, b) => a - b));
    expect(aggregator.stateOf(DescriptorServer).partsList).toEqual(aggregated);
    expect(total.stateOf(DescriptorServer).partsList).toEqual(phaseNumbers.toSorted((a, b) => a - b));
    for (const leaf of [...phases, temperature]) expect(leaf.stateOf(DescriptorServer).partsList).toEqual([]);
    expect(meter.stateOf(DescriptorServer).deviceTypeList.map((entry) => entry.deviceType)).toEqual([bridgedNode.code, powerSource.code]);
    const descriptor = meter.stateOf(DescriptorServer.with(Descriptor.Feature.TagList));
    expect(descriptor.tagList.map((tag) => ({ ...tag }))).toEqual(tagList);
    expect(meter.behaviors.supported).toHaveProperty('index');
    expect(meter.stateOf(DescriptorServer).partsList).toEqual(family);
    // Matter 1.6.1 Core §§ 9.12.2.3 and 11.7.7.32: a single source powering the entire meter includes the meter and all its descendants.
    expect(meter.stateOf(PowerSourceServer).endpointList).toEqual([meter.number, total.number, ...phaseNumbers, temperature.number]);
  });

  test('should keep separate families when two bridged devices share an aggregator', async () => {
    const sensor = new MatterbridgeEndpoint([temperatureSensor, bridgedNode, powerSource], { id: 'sensor' });
    sensor.createDefaultPowerSourceWiredClusterServer();
    sensor.createDefaultBridgedDeviceBasicInformationClusterServer('Sensor', 'sensor-1');
    sensor.addRequiredClusterServers();
    // The Bridged Node type can appear after an application type.
    expect(sensor.behaviors.supported).toHaveProperty('index');
    expect(await addBridgedDevice(aggregator, sensor)).toBe(true);

    const device = new MatterbridgeEndpoint([bridgedNode, powerSource], { id: 'device' });
    device.createDefaultPowerSourceWiredClusterServer();
    device.createDefaultBridgedDeviceBasicInformationClusterServer('Device', 'device-1');
    const child = device.addChildDeviceTypeWithClusterServer('temperature', temperatureSensor);
    expect(await addBridgedDevice(aggregator, device)).toBe(true);
    expect(sensor.stateOf(DescriptorServer).partsList).toEqual([]);
    expect(device.stateOf(DescriptorServer).partsList).toEqual([child.number]);
    expect(child.stateOf(DescriptorServer).partsList).toEqual([]);
    expect(sensor.stateOf(PowerSourceServer).endpointList).toEqual([sensor.number]);
    expect(device.stateOf(PowerSourceServer).endpointList).toEqual([device.number, child.number]);
    expect(aggregator.stateOf(DescriptorServer).partsList).toEqual([sensor.number, device.number, child.number].toSorted((a, b) => a - b));
  });

  test('should update the full family when descendants change after automatic bridging', async () => {
    const device = new MatterbridgeEndpoint(powerSource, { id: 'automatic' });
    device.createDefaultPowerSourceWiredClusterServer();
    const parent = device.addChildDeviceTypeWithClusterServer('parent', temperatureSensor);
    const child = parent.addChildDeviceTypeWithClusterServer('child', temperatureSensor);
    expect(device.behaviors.supported).not.toHaveProperty('index');
    expect(await addBridgedDevice(aggregator, device)).toBe(true);
    expect(device.stateOf(DescriptorServer).deviceTypeList.map((entry) => entry.deviceType)).toEqual([powerSource.code, bridgedNode.code]);
    expect(device.stateOf(DescriptorServer).partsList).toEqual([parent.number, child.number]);
    // PowerSource captures the complete subtree at startup. Only Descriptor tracks later changes.
    const initialPowerList = [device.number, parent.number, child.number];
    expect(device.stateOf(PowerSourceServer).endpointList).toEqual(initialPowerList);

    const leaf = new MatterbridgeEndpoint(temperatureSensor, { id: 'leaf' });
    leaf.addRequiredClusterServers();
    await child.add(leaf);
    expect(device.stateOf(DescriptorServer).partsList).toEqual([parent.number, child.number, leaf.number]);
    expect(parent.stateOf(DescriptorServer).partsList).toEqual([child.number]);
    expect(child.stateOf(DescriptorServer).partsList).toEqual([leaf.number]);
    expect(leaf.stateOf(DescriptorServer).partsList).toEqual([]);
    expect(device.stateOf(PowerSourceServer).endpointList).toEqual(initialPowerList);
    await leaf.delete();
    expect(device.stateOf(DescriptorServer).partsList).toEqual([parent.number, child.number]);
    expect(device.stateOf(PowerSourceServer).endpointList).toEqual(initialPowerList);
    expect(child.stateOf(DescriptorServer).partsList).toEqual([]);

    const sibling = new MatterbridgeEndpoint(humiditySensor, { id: 'sibling' });
    sibling.addRequiredClusterServers();
    await device.add(sibling);
    expect(device.stateOf(DescriptorServer).partsList).toEqual([parent.number, child.number, sibling.number]);
    expect(device.stateOf(PowerSourceServer).endpointList).toEqual(initialPowerList);

    await parent.delete();
    expect(device.stateOf(DescriptorServer).partsList).toEqual([sibling.number]);
    expect(device.stateOf(PowerSourceServer).endpointList).toEqual(initialPowerList);
  });
});
