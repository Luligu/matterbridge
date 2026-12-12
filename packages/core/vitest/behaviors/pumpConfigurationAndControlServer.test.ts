/**
 * @file packages/core/vitest/behaviors/pumpConfigurationAndControlServer.test.ts
 * @description This file contains the tests for pumpConfigurationAndControlServer.
 * @author Luca Liguori
 */

const NAME = 'PumpConfigurationAndControlServer';
const MATTER_PORT = 12400;
const MATTER_CREATE_ONLY = true;

import { LevelControl } from '@matter/types/clusters/level-control';
import { OnOff } from '@matter/types/clusters/on-off';
import { PumpConfigurationAndControl } from '@matter/types/clusters/pump-configuration-and-control';
import { Status } from '@matter/types/globals';
import { flushAsync } from '@matterbridge/test-utils';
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
import { LogLevel } from 'node-ansi-logger';

import { MatterbridgeLevelControlServer } from '../../src/behaviors/levelControlServer.js';
import { MatterbridgePumpConfigurationAndControlServer } from '../../src/behaviors/pumpConfigurationAndControlServer.js';
import { bridgedNode, pump } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';

// Setup the test environment
await setupTest(NAME, false);

describe('Server clusters and behaviors', () => {
  beforeAll(async () => {
    // Set log level to debug for better visibility during tests
    MatterbridgeEndpoint.logLevel = LogLevel.DEBUG;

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

  test('should apply medium capacity pump defaults when the caller leaves the physical limits null', async () => {
    const noDefaultsPump = new MatterbridgeEndpoint(pump, { id: 'noDefaultsPump' });
    noDefaultsPump.createDefaultIdentifyClusterServer();
    noDefaultsPump.createOnOffClusterServer();
    noDefaultsPump.createDefaultPumpConfigurationAndControlClusterServer();
    noDefaultsPump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, noDefaultsPump)).toBeTruthy();

    expect(noDefaultsPump.getAttribute(PumpConfigurationAndControl.id, 'minConstSpeed')).toBe(600);
    expect(noDefaultsPump.getAttribute(PumpConfigurationAndControl.id, 'maxConstSpeed')).toBe(3000);
    expect(noDefaultsPump.getAttribute(PumpConfigurationAndControl.id, 'maxPressure')).toBe(6000);
    expect(noDefaultsPump.getAttribute(PumpConfigurationAndControl.id, 'maxSpeed')).toBe(3000);
    expect(noDefaultsPump.getAttribute(PumpConfigurationAndControl.id, 'maxFlow')).toBe(100);
  });

  test('should not override explicit physical limits with the medium capacity pump defaults', async () => {
    const explicitPump = new MatterbridgeEndpoint(pump, { id: 'explicitPump' });
    explicitPump.createDefaultIdentifyClusterServer();
    explicitPump.createOnOffClusterServer();
    explicitPump.createDefaultPumpConfigurationAndControlClusterServer(PumpConfigurationAndControl.OperationMode.Normal, 8000, 4000, 200, 1000, 4000);
    explicitPump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, explicitPump)).toBeTruthy();

    expect(explicitPump.getAttribute(PumpConfigurationAndControl.id, 'minConstSpeed')).toBe(1000);
    expect(explicitPump.getAttribute(PumpConfigurationAndControl.id, 'maxConstSpeed')).toBe(4000);
    expect(explicitPump.getAttribute(PumpConfigurationAndControl.id, 'maxPressure')).toBe(8000);
    expect(explicitPump.getAttribute(PumpConfigurationAndControl.id, 'maxSpeed')).toBe(4000);
    expect(explicitPump.getAttribute(PumpConfigurationAndControl.id, 'maxFlow')).toBe(200);
  });

  test('should map LevelControl CurrentLevel to the Pump Speed and Capacity setpoints using the Level/2 percent rule', async () => {
    // Pump clarifications (Matter 1.6.1 Device Library § 5.5.6.2): Level 1-200 is a setpoint of Level/2 percent, applied to
    // maxConstSpeed for Speed (Matter 1.6.1 Application Cluster § 4.2.7.3) and to the Capacity attribute (§ 4.2.7.17, 0.005% granularity: percent x 200).
    // With maxConstSpeed=3000: level 120 -> 60.0% -> speed 1800, capacity 12000; level 200 -> 100.0% -> speed 3000,
    // capacity 20000.
    const levelPump = new MatterbridgeEndpoint(pump, { id: 'levelPump' });
    levelPump.createDefaultIdentifyClusterServer();
    levelPump.createOnOffClusterServer(true);
    levelPump.behaviors.require(MatterbridgeLevelControlServer.with(), {
      currentLevel: 0,
      minLevel: 0,
      maxLevel: 254,
      onLevel: null,
      options: { executeIfOff: false },
    });
    levelPump.createDefaultPumpConfigurationAndControlClusterServer(PumpConfigurationAndControl.OperationMode.Normal, null, 3000, null, 1000, 3000);
    levelPump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, levelPump)).toBeTruthy();

    await levelPump.setAttribute(LevelControl.id, 'currentLevel', 120);
    await flushAsync(undefined, undefined, 0);
    expect(levelPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(1800);
    expect(levelPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(12000);
    expect(levelPump.getAttribute(PumpConfigurationAndControl.id, 'pumpStatus').running).toBe(true);

    await levelPump.setAttribute(LevelControl.id, 'currentLevel', 200);
    await flushAsync(undefined, undefined, 0);
    expect(levelPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(3000);
    expect(levelPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(20000);

    // Level 201-255 clamps to a 100.0% setpoint.
    await levelPump.setAttribute(LevelControl.id, 'currentLevel', 254);
    await flushAsync(undefined, undefined, 0);
    expect(levelPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(3000);
    expect(levelPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(20000);

    // Level 0 stops the pump.
    await levelPump.setAttribute(LevelControl.id, 'currentLevel', 0);
    await flushAsync(undefined, undefined, 0);
    expect(levelPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(0);
    expect(levelPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(0);
    expect(levelPump.getAttribute(PumpConfigurationAndControl.id, 'pumpStatus').running).toBe(false);
  });

  test('should set speed to 0 on OnOff Off, and to the current level setpoint on OnOff On', async () => {
    const onOffPump = new MatterbridgeEndpoint(pump, { id: 'onOffPump' });
    onOffPump.createDefaultIdentifyClusterServer();
    onOffPump.createOnOffClusterServer(false);
    onOffPump.behaviors.require(MatterbridgeLevelControlServer.with(), {
      currentLevel: 120,
      minLevel: 0,
      maxLevel: 254,
      onLevel: null,
      options: { executeIfOff: false },
    });
    onOffPump.createDefaultPumpConfigurationAndControlClusterServer(PumpConfigurationAndControl.OperationMode.Normal, null, 3000, null, 1000, 3000);
    onOffPump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, onOffPump)).toBeTruthy();

    await onOffPump.setAttribute(OnOff.id, 'onOff', true);
    await flushAsync(undefined, undefined, 0);
    expect(onOffPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(1800);
    expect(onOffPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(12000);
    expect(onOffPump.getAttribute(PumpConfigurationAndControl.id, 'pumpStatus').running).toBe(true);

    await onOffPump.setAttribute(OnOff.id, 'onOff', false);
    await flushAsync(undefined, undefined, 0);
    expect(onOffPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(0);
    expect(onOffPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(0);
    expect(onOffPump.getAttribute(PumpConfigurationAndControl.id, 'pumpStatus').running).toBe(false);
  });

  test('should power on to MaxLevel (100%) when LevelControl has no CurrentLevel to restore', async () => {
    const noLevelPump = new MatterbridgeEndpoint(pump, { id: 'noLevelPump' });
    noLevelPump.createDefaultIdentifyClusterServer();
    noLevelPump.createOnOffClusterServer(false);
    // No LevelControl cluster on this endpoint: LevelControl is optional for the Pump device type.
    noLevelPump.createDefaultPumpConfigurationAndControlClusterServer(PumpConfigurationAndControl.OperationMode.Normal, null, 3000, null, 1000, 3000);
    noLevelPump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, noLevelPump)).toBeTruthy();
    expect(noLevelPump.hasAttributeServer(LevelControl.id, 'currentLevel')).toBe(false);

    await noLevelPump.setAttribute(OnOff.id, 'onOff', true);
    await flushAsync(undefined, undefined, 0);
    expect(noLevelPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(3000);
    expect(noLevelPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(20000);
    expect(noLevelPump.getAttribute(PumpConfigurationAndControl.id, 'pumpStatus').running).toBe(true);
  });

  test('should start at MaxLevel (100%) when the Pump is created already on without LevelControl', async () => {
    const onNoLevelPump = new MatterbridgeEndpoint(pump, { id: 'onNoLevelPump' });
    onNoLevelPump.createDefaultIdentifyClusterServer();
    onNoLevelPump.createOnOffClusterServer(true);
    // No LevelControl cluster on this endpoint: initialize() has no stored level and falls back to MaxLevel/254.
    onNoLevelPump.createDefaultPumpConfigurationAndControlClusterServer(PumpConfigurationAndControl.OperationMode.Normal, null, 3000, null, 1000, 3000);
    onNoLevelPump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, onNoLevelPump)).toBeTruthy();
    expect(onNoLevelPump.hasAttributeServer(LevelControl.id, 'currentLevel')).toBe(false);

    expect(onNoLevelPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(3000);
    expect(onNoLevelPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(20000);
    expect(onNoLevelPump.getAttribute(PumpConfigurationAndControl.id, 'pumpStatus').running).toBe(true);
  });

  test('should keep the PumpStatus Running bit in sync with OnOff while preserving the other PumpStatus bits', async () => {
    const statusPump = new MatterbridgeEndpoint(pump, { id: 'statusPump' });
    statusPump.createDefaultIdentifyClusterServer();
    statusPump.createOnOffClusterServer(false);
    statusPump.createDefaultPumpConfigurationAndControlClusterServer();
    statusPump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, statusPump)).toBeTruthy();
    expect(statusPump.getAttribute(PumpConfigurationAndControl.id, 'pumpStatus').running).toBe(false);

    await statusPump.setAttribute(PumpConfigurationAndControl.id, 'pumpStatus', { running: false, deviceFault: true });
    await statusPump.setAttribute(OnOff.id, 'onOff', true);
    await flushAsync(undefined, undefined, 0);
    expect(statusPump.getAttribute(PumpConfigurationAndControl.id, 'pumpStatus')).toEqual(expect.objectContaining({ running: true, deviceFault: true }));

    await statusPump.setAttribute(OnOff.id, 'onOff', false);
    await flushAsync(undefined, undefined, 0);
    expect(statusPump.getAttribute(PumpConfigurationAndControl.id, 'pumpStatus')).toEqual(expect.objectContaining({ running: false, deviceFault: true }));
  });

  test('should leave PumpStatus alone when the attribute is not implemented', async () => {
    const noStatusPump = new MatterbridgeEndpoint(pump, { id: 'noStatusPump' });
    noStatusPump.createDefaultIdentifyClusterServer();
    noStatusPump.createOnOffClusterServer(false);
    // PumpStatus is optional (Matter 1.6.1 Application Cluster § 4.2.7.14): require the server without it.
    noStatusPump.behaviors.require(MatterbridgePumpConfigurationAndControlServer, {
      maxPressure: null,
      maxSpeed: null,
      maxFlow: null,
      minConstSpeed: null,
      maxConstSpeed: null,
      effectiveOperationMode: PumpConfigurationAndControl.OperationMode.Normal,
      effectiveControlMode: PumpConfigurationAndControl.ControlMode.ConstantSpeed,
      capacity: null,
      operationMode: PumpConfigurationAndControl.OperationMode.Normal,
    });
    noStatusPump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, noStatusPump)).toBeTruthy();
    expect(noStatusPump.hasAttributeServer(PumpConfigurationAndControl.id, 'pumpStatus')).toBe(false);

    await noStatusPump.setAttribute(OnOff.id, 'onOff', true);
    await flushAsync(undefined, undefined, 0);
    expect(noStatusPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(3000);
    expect(noStatusPump.hasAttributeServer(PumpConfigurationAndControl.id, 'pumpStatus')).toBe(false);
  });

  test('should not react to OnOff when the Pump has no OnOff cluster', async () => {
    const noOnOffPump = new MatterbridgeEndpoint(bridgedNode, { id: 'noOnOffPump' });
    noOnOffPump.createDefaultIdentifyClusterServer();
    // No OnOff cluster on this endpoint, so initialize() must skip registering the OnOff reactor entirely.
    noOnOffPump.createDefaultPumpConfigurationAndControlClusterServer(PumpConfigurationAndControl.OperationMode.Normal, null, 3000, null, 1000, 3000);
    expect(await addBridgedDevice(aggregator, noOnOffPump)).toBeTruthy();
    expect(noOnOffPump.hasAttributeServer(OnOff.id, 'onOff')).toBe(false);
    expect(noOnOffPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBeNull();
    expect(noOnOffPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBeNull();

    // Without OnOff the pump counts as on, so an OperationMode change applies the setpoint right away.
    await noOnOffPump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Maximum);
    expect(noOnOffPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(3000);
    expect(noOnOffPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(20000);
  });

  test('should fall back to MaxLevel and treat a null CurrentLevel as stopped', async () => {
    const nullLevelPump = new MatterbridgeEndpoint(pump, { id: 'nullLevelPump' });
    nullLevelPump.createDefaultIdentifyClusterServer();
    nullLevelPump.createOnOffClusterServer(false);
    // CurrentLevel starts null (a legal, nullable LevelControl value): initialize() falls back to MaxLevel.
    nullLevelPump.behaviors.require(MatterbridgeLevelControlServer.with(), {
      currentLevel: null,
      minLevel: 0,
      maxLevel: 200,
      onLevel: null,
      options: { executeIfOff: false },
    });
    nullLevelPump.createDefaultPumpConfigurationAndControlClusterServer(PumpConfigurationAndControl.OperationMode.Normal, null, 3000, null, 1000, 3000);
    nullLevelPump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, nullLevelPump)).toBeTruthy();

    await nullLevelPump.setAttribute(OnOff.id, 'onOff', true);
    await flushAsync(undefined, undefined, 0);
    expect(nullLevelPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(3000);
    expect(nullLevelPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(20000);

    // A CurrentLevel change back to null stops the pump but keeps the last known level for a later OnOff.on.
    await nullLevelPump.setAttribute(LevelControl.id, 'currentLevel', 120);
    await flushAsync(undefined, undefined, 0);
    expect(nullLevelPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(1800);
    expect(nullLevelPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(12000);

    await nullLevelPump.setAttribute(LevelControl.id, 'currentLevel', null);
    await flushAsync(undefined, undefined, 0);
    expect(nullLevelPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(0);
    expect(nullLevelPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(0);

    await nullLevelPump.setAttribute(OnOff.id, 'onOff', false);
    await nullLevelPump.setAttribute(OnOff.id, 'onOff', true);
    await flushAsync(undefined, undefined, 0);
    expect(nullLevelPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(1800);
    expect(nullLevelPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(12000);
  });

  test('should fall back to MaxSpeed, then 0, when MaxConstSpeed is unset', async () => {
    const noConstSpeedPump = new MatterbridgeEndpoint(pump, { id: 'noConstSpeedPump' });
    noConstSpeedPump.createDefaultIdentifyClusterServer();
    noConstSpeedPump.createOnOffClusterServer(true);
    noConstSpeedPump.behaviors.require(MatterbridgeLevelControlServer.with(), {
      currentLevel: 200,
      minLevel: 0,
      maxLevel: 254,
      onLevel: null,
      options: { executeIfOff: false },
    });
    noConstSpeedPump.createDefaultPumpConfigurationAndControlClusterServer(PumpConfigurationAndControl.OperationMode.Normal, null, 3000, null, 1000, 3000);
    noConstSpeedPump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, noConstSpeedPump)).toBeTruthy();

    // MaxConstSpeed unset (null): falls back to MaxSpeed for the 100% setpoint. Capacity is unaffected, since
    // it is derived purely from the setpoint percentage, not from MaxConstSpeed/MaxSpeed.
    await noConstSpeedPump.setAttribute(PumpConfigurationAndControl.id, 'maxConstSpeed', null);
    await noConstSpeedPump.setAttribute(LevelControl.id, 'currentLevel', 254);
    await flushAsync(undefined, undefined, 0);
    expect(noConstSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(3000);
    expect(noConstSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(20000);

    // Both MaxConstSpeed and MaxSpeed unset: falls back to 0.
    await noConstSpeedPump.setAttribute(PumpConfigurationAndControl.id, 'maxSpeed', null);
    await noConstSpeedPump.setAttribute(LevelControl.id, 'currentLevel', 200);
    await flushAsync(undefined, undefined, 0);
    expect(noConstSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(0);
    expect(noConstSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(20000);
  });

  test('should mirror OperationMode writes onto EffectiveOperationMode', async () => {
    // Matter 1.6.1 Application Cluster § 4.2.7.15: "The value of the EffectiveOperationMode attribute is
    // the same as the OperationMode attribute" (outside of LocalOverride, covered separately below).
    const opModePump = new MatterbridgeEndpoint(pump, { id: 'opModePump' });
    opModePump.createDefaultIdentifyClusterServer();
    opModePump.createOnOffClusterServer();
    opModePump.createDefaultPumpConfigurationAndControlClusterServer();
    opModePump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, opModePump)).toBeTruthy();
    expect(opModePump.getAttribute(PumpConfigurationAndControl.id, 'effectiveOperationMode')).toBe(PumpConfigurationAndControl.OperationMode.Normal);

    await opModePump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Minimum);
    expect(opModePump.getAttribute(PumpConfigurationAndControl.id, 'effectiveOperationMode')).toBe(PumpConfigurationAndControl.OperationMode.Minimum);

    await opModePump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Maximum);
    expect(opModePump.getAttribute(PumpConfigurationAndControl.id, 'effectiveOperationMode')).toBe(PumpConfigurationAndControl.OperationMode.Maximum);

    await opModePump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Normal);
    expect(opModePump.getAttribute(PumpConfigurationAndControl.id, 'effectiveOperationMode')).toBe(PumpConfigurationAndControl.OperationMode.Normal);
  });

  test('should reject OperationMode writes while PumpStatus.LocalOverride is set', async () => {
    // Matter 1.6.1 Application Cluster § 4.2.6.1.3 LocalOverride Bit: "Any request changing OperationMode SHALL generate a FAILURE error
    // status until LocalOverride is cleared on the physical device." This Pump only enables the
    // ConstantSpeed feature, so LocalOverride never legitimately gets set by this class itself (the Local
    // OperationMode value requires the LocalOperation feature) — this test sets it directly to exercise the
    // rejection rule on its own.
    const localOverridePump = new MatterbridgeEndpoint(pump, { id: 'localOverridePump' });
    localOverridePump.createDefaultIdentifyClusterServer();
    localOverridePump.createOnOffClusterServer();
    localOverridePump.createDefaultPumpConfigurationAndControlClusterServer();
    localOverridePump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, localOverridePump)).toBeTruthy();

    await localOverridePump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Minimum);
    expect(localOverridePump.getAttribute(PumpConfigurationAndControl.id, 'effectiveOperationMode')).toBe(PumpConfigurationAndControl.OperationMode.Minimum);

    await localOverridePump.setAttribute(PumpConfigurationAndControl.id, 'pumpStatus', { running: false, localOverride: true });

    await expect(localOverridePump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Maximum)).rejects.toMatchObject({
      code: Status.Failure,
    });
    expect(localOverridePump.getAttribute(PumpConfigurationAndControl.id, 'operationMode')).toBe(PumpConfigurationAndControl.OperationMode.Minimum);
    expect(localOverridePump.getAttribute(PumpConfigurationAndControl.id, 'effectiveOperationMode')).toBe(PumpConfigurationAndControl.OperationMode.Minimum);

    // Once LocalOverride clears, OperationMode writes are accepted again.
    await localOverridePump.setAttribute(PumpConfigurationAndControl.id, 'pumpStatus', { running: false, localOverride: false });
    await localOverridePump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Maximum);
    expect(localOverridePump.getAttribute(PumpConfigurationAndControl.id, 'effectiveOperationMode')).toBe(PumpConfigurationAndControl.OperationMode.Maximum);
  });

  test('should force Speed/Capacity to MinConstSpeed/MaxConstSpeed for Minimum/Maximum OperationMode, independent of LevelControl', async () => {
    // Matter 1.6.1 Application Cluster § 4.2.6.2 Minimum/Maximum Values: "run at the minimum/maximum possible speed", independent of the
    // LevelControl-driven setpoint that only applies in Normal mode (Matter 1.6.1 Application Cluster § 4.2.6.2.1). With minConstSpeed=1000,
    // maxConstSpeed=3000: Minimum -> speed 1000, capacity round(1000/3000*100*200)=6667; Maximum -> speed
    // 3000 (100%), capacity 20000.
    const opSpeedPump = new MatterbridgeEndpoint(pump, { id: 'opSpeedPump' });
    opSpeedPump.createDefaultIdentifyClusterServer();
    opSpeedPump.createOnOffClusterServer(true);
    opSpeedPump.behaviors.require(MatterbridgeLevelControlServer.with(), {
      currentLevel: 0,
      minLevel: 0,
      maxLevel: 254,
      onLevel: null,
      options: { executeIfOff: false },
    });
    opSpeedPump.createDefaultPumpConfigurationAndControlClusterServer(PumpConfigurationAndControl.OperationMode.Normal, null, 3000, null, 1000, 3000);
    opSpeedPump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, opSpeedPump)).toBeTruthy();

    await opSpeedPump.setAttribute(LevelControl.id, 'currentLevel', 120);
    await flushAsync(undefined, undefined, 0);
    expect(opSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(1800);
    expect(opSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(12000);

    await opSpeedPump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Minimum);
    expect(opSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(1000);
    expect(opSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(6667);

    await opSpeedPump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Maximum);
    expect(opSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(3000);
    expect(opSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(20000);

    // A LevelControl change while Maximum has no effect on Speed/Capacity (level 42 -> 21% would otherwise
    // give speed 630, capacity 4200 — clearly distinct from both Maximum's and Minimum's values above).
    await opSpeedPump.setAttribute(LevelControl.id, 'currentLevel', 42);
    await flushAsync(undefined, undefined, 0);
    expect(opSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(3000);
    expect(opSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(20000);

    // Back to Normal: restores the LevelControl-derived setpoint for the CurrentLevel set while Maximum.
    await opSpeedPump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Normal);
    expect(opSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(630);
    expect(opSpeedPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(4200);
  });

  test('should report 0% Capacity for Minimum OperationMode when MaxConstSpeed/MaxSpeed are both unset', async () => {
    // Minimum's Speed still reports MinConstSpeed even with no MaxConstSpeed/MaxSpeed to express it as a
    // percentage of — Capacity falls back to 0% rather than dividing by zero.
    const minNoMaxPump = new MatterbridgeEndpoint(pump, { id: 'minNoMaxPump' });
    minNoMaxPump.createDefaultIdentifyClusterServer();
    minNoMaxPump.createOnOffClusterServer(true);
    minNoMaxPump.createDefaultPumpConfigurationAndControlClusterServer(PumpConfigurationAndControl.OperationMode.Normal, null, 3000, null, 1000, 3000);
    minNoMaxPump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, minNoMaxPump)).toBeTruthy();

    await minNoMaxPump.setAttribute(PumpConfigurationAndControl.id, 'maxConstSpeed', null);
    await minNoMaxPump.setAttribute(PumpConfigurationAndControl.id, 'maxSpeed', null);
    await minNoMaxPump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Minimum);
    expect(minNoMaxPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(1000);
    expect(minNoMaxPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(0);

    // MinConstSpeed unset too: Speed falls back to 0.
    await minNoMaxPump.setAttribute(PumpConfigurationAndControl.id, 'minConstSpeed', null);
    await minNoMaxPump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Normal);
    await minNoMaxPump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Minimum);
    expect(minNoMaxPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(0);
    expect(minNoMaxPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(0);
  });

  test('should keep the pump stopped on OperationMode and CurrentLevel changes while Off, and apply them on the next On', async () => {
    // Pump clarifications (Matter 1.6.1 Device Library § 5.5.6.1): only the On command powers the pump on. While Off, an
    // OperationMode or CurrentLevel change only updates EffectiveOperationMode and the stored level.
    const offPump = new MatterbridgeEndpoint(pump, { id: 'offPump' });
    offPump.createDefaultIdentifyClusterServer();
    offPump.createOnOffClusterServer(false);
    offPump.behaviors.require(MatterbridgeLevelControlServer.with(), {
      currentLevel: 120,
      minLevel: 0,
      maxLevel: 254,
      onLevel: null,
      options: { executeIfOff: false },
    });
    offPump.createDefaultPumpConfigurationAndControlClusterServer(PumpConfigurationAndControl.OperationMode.Normal, null, 3000, null, 1000, 3000);
    offPump.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, offPump)).toBeTruthy();
    // Created Off: initialize() leaves Speed and Capacity unreported (null).
    await offPump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Maximum);
    expect(offPump.getAttribute(PumpConfigurationAndControl.id, 'effectiveOperationMode')).toBe(PumpConfigurationAndControl.OperationMode.Maximum);
    expect(offPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBeNull();
    expect(offPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBeNull();
    expect(offPump.getAttribute(PumpConfigurationAndControl.id, 'pumpStatus').running).toBe(false);

    await offPump.setAttribute(PumpConfigurationAndControl.id, 'operationMode', PumpConfigurationAndControl.OperationMode.Normal);
    await offPump.setAttribute(LevelControl.id, 'currentLevel', 42);
    await flushAsync(undefined, undefined, 0);
    expect(offPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBeNull();
    expect(offPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBeNull();
    expect(offPump.getAttribute(PumpConfigurationAndControl.id, 'pumpStatus').running).toBe(false);

    // On applies the level stored while Off: 42 -> 21% -> speed 630, capacity 4200.
    await offPump.setAttribute(OnOff.id, 'onOff', true);
    await flushAsync(undefined, undefined, 0);
    expect(offPump.getAttribute(PumpConfigurationAndControl.id, 'speed')).toBe(630);
    expect(offPump.getAttribute(PumpConfigurationAndControl.id, 'capacity')).toBe(4200);
    expect(offPump.getAttribute(PumpConfigurationAndControl.id, 'pumpStatus').running).toBe(true);
  });
});
