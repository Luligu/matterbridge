/**
 * @file packages/core/vitest/behaviors/fanControlServer.test.ts
 * @description This file contains the tests for fanControlServer.
 * @author Luca Liguori
 */

const NAME = 'FanControlServer';
const MATTER_PORT = 11900;
const MATTER_CREATE_ONLY = true;

import { FanControl } from '@matter/types/clusters/fan-control';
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

import { MatterbridgeFanControlServer } from '../../src/behaviors/fanControlServer.js';
import { fan } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';

// Setup the test environment
await setupTest(NAME, false);

describe('FanMode attribute rules (Matter 1.6.1 Application Cluster § 4.4.6.1)', () => {
  let device: MatterbridgeEndpoint;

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

  test('Create fan device with default OffLowMedHighAuto sequence', async () => {
    device = new MatterbridgeEndpoint(fan, { id: 'FanControlServerTest' });
    expect(device).toBeDefined();
    device.createDefaultFanControlClusterServer(FanControl.FanMode.Off, FanControl.FanModeSequence.OffLowMedHighAuto, 0, 0);
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device)).toBeDefined();
    expect(device.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Off);
    expect(device.getAttribute(FanControl, 'fanModeSequence')).toBe(FanControl.FanModeSequence.OffLowMedHighAuto);
  });

  test('Off Value (Matter 1.6.1 Application Cluster § 4.4.6.1.1) zeroes PercentSetting and PercentCurrent', async () => {
    // Move off Off first: writing the same value again would not trigger the FanMode change handler.
    await device.setAttribute(FanControl, 'fanMode', FanControl.FanMode.Medium);
    await device.setAttribute(FanControl, 'percentSetting', 60);
    await device.setAttribute(FanControl, 'percentCurrent', 60);

    await device.setAttribute(FanControl, 'fanMode', FanControl.FanMode.Off);

    expect(device.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Off);
    expect(device.getAttribute(FanControl, 'percentSetting')).toBe(0);
    expect(device.getAttribute(FanControl, 'percentCurrent')).toBe(0);
  });

  test('Auto Value (Matter 1.6.1 Application Cluster § 4.4.6.1.2) nulls PercentSetting and leaves PercentCurrent untouched', async () => {
    await device.setAttribute(FanControl, 'percentSetting', 60);
    await device.setAttribute(FanControl, 'percentCurrent', 60);

    await device.setAttribute(FanControl, 'fanMode', FanControl.FanMode.Auto);

    expect(device.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Auto);
    expect(device.getAttribute(FanControl, 'percentSetting')).toBeNull();
    expect(device.getAttribute(FanControl, 'percentCurrent')).toBe(60);
  });

  test('On Value (Matter 1.6.1 Application Cluster § 4.4.6.1.3) is remapped to High', async () => {
    // oxlint-disable-next-line typescript/no-deprecated
    await device.setAttribute(FanControl, 'fanMode', FanControl.FanMode.On);

    expect(device.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.High);
  });

  test('Smart Value (Matter 1.6.1 Application Cluster § 4.4.6.1.4) is remapped to Auto when the Auto feature is supported', async () => {
    // oxlint-disable-next-line typescript/no-deprecated
    await device.setAttribute(FanControl, 'fanMode', FanControl.FanMode.Smart);

    expect(device.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Auto);
  });

  test('Smart Value (Matter 1.6.1 Application Cluster § 4.4.6.1.4) is remapped to High when the Auto feature is not supported', async () => {
    // None of the createDefault*FanControlClusterServer() helpers build a MatterbridgeFanControlServer without
    // Auto, so require the Step-only variant directly to exercise this fallback.
    const noAuto = new MatterbridgeEndpoint(fan, { id: 'FanControlServerNoAutoTest' });
    noAuto.behaviors.require(MatterbridgeFanControlServer.with(FanControl.Feature.Step), {
      fanMode: FanControl.FanMode.Off,
      fanModeSequence: FanControl.FanModeSequence.OffLowMedHigh,
      percentSetting: 0,
      percentCurrent: 0,
    });
    noAuto.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, noAuto)).toBeDefined();

    // oxlint-disable-next-line typescript/no-deprecated
    await noAuto.setAttribute(FanControl, 'fanMode', FanControl.FanMode.Smart);

    expect(noAuto.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.High);
  });

  test('FanMode not supported by FanModeSequence is rejected with CONSTRAINT_ERROR', async () => {
    // Medium is only valid when FanModeSequence is OffLowMedHigh or OffLowMedHighAuto; OffLowHighAuto omits it.
    const other = new MatterbridgeEndpoint(fan, { id: 'FanControlServerConstraintTest' });
    other.createDefaultFanControlClusterServer(FanControl.FanMode.Off, FanControl.FanModeSequence.OffLowHighAuto, 0, 0);
    other.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, other)).toBeDefined();

    await expect(other.setAttribute(FanControl, 'fanMode', FanControl.FanMode.Medium)).rejects.toThrow();
    expect(other.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Off);
  });

  test('Off and Auto Values also zero/null SpeedSetting and SpeedCurrent when MultiSpeed is supported', async () => {
    const multiSpeed = new MatterbridgeEndpoint(fan, { id: 'FanControlServerMultiSpeedTest' });
    multiSpeed.createMultiSpeedFanControlClusterServer(FanControl.FanMode.Medium, FanControl.FanModeSequence.OffLowMedHighAuto, 60, 60, 10, 6, 6);
    multiSpeed.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, multiSpeed)).toBeDefined();
    expect(multiSpeed.getAttribute(FanControl, 'speedSetting')).toBe(6);
    expect(multiSpeed.getAttribute(FanControl, 'speedCurrent')).toBe(6);

    await multiSpeed.setAttribute(FanControl, 'fanMode', FanControl.FanMode.Off);
    expect(multiSpeed.getAttribute(FanControl, 'percentSetting')).toBe(0);
    expect(multiSpeed.getAttribute(FanControl, 'percentCurrent')).toBe(0);
    expect(multiSpeed.getAttribute(FanControl, 'speedSetting')).toBe(0);
    expect(multiSpeed.getAttribute(FanControl, 'speedCurrent')).toBe(0);

    await multiSpeed.setAttribute(FanControl, 'fanMode', FanControl.FanMode.Auto);
    expect(multiSpeed.getAttribute(FanControl, 'percentSetting')).toBeNull();
    expect(multiSpeed.getAttribute(FanControl, 'speedSetting')).toBeNull();
  });

  // Nested inside this describe's beforeAll/afterAll (server node lifecycle), not a sibling describe: a sibling
  // describe's tests would run after the afterAll above has already flushed/stopped the server node.
  describe('PercentSetting attribute rules (Matter 1.6.1 Application Cluster § 4.4.6.3)', () => {
    let percentDevice: MatterbridgeEndpoint;

    test('Create fan device with default OffLowMedHighAuto sequence', async () => {
      percentDevice = new MatterbridgeEndpoint(fan, { id: 'PercentSettingServerTest' });
      percentDevice.createDefaultFanControlClusterServer(FanControl.FanMode.Off, FanControl.FanModeSequence.OffLowMedHighAuto, 0, 0);
      percentDevice.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, percentDevice)).toBeDefined();
    });

    test('Writing PercentSetting to 0 sets FanMode to Off (Matter 1.6.1 Application Cluster § 4.4.6.3.1)', async () => {
      // Move off Off first: writing 0 again would not trigger the PercentSetting change handler.
      await percentDevice.setAttribute(FanControl, 'fanMode', FanControl.FanMode.High);

      await percentDevice.setAttribute(FanControl, 'percentSetting', 0);

      expect(percentDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Off);
      expect(percentDevice.getAttribute(FanControl, 'percentSetting')).toBe(0);
    });

    test('Writing PercentSetting within a range sets FanMode to that range and keeps the written value (Matter 1.6.1 Application Cluster § 4.4.6.3.1)', async () => {
      // With FanModeSequence OffLowMedHighAuto, the 1-100 domain splits into Low 1-33 / Medium 34-66 / High 67-100.
      await percentDevice.setAttribute(FanControl, 'percentSetting', 20);
      expect(percentDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Low);
      expect(percentDevice.getAttribute(FanControl, 'percentSetting')).toBe(20); // Not snapped to the range's midpoint.

      await percentDevice.setAttribute(FanControl, 'percentSetting', 50);
      expect(percentDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Medium);
      expect(percentDevice.getAttribute(FanControl, 'percentSetting')).toBe(50);

      await percentDevice.setAttribute(FanControl, 'percentSetting', 90);
      expect(percentDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.High);
      expect(percentDevice.getAttribute(FanControl, 'percentSetting')).toBe(90);
    });

    test('Writing FanMode to Low/Medium/High sets PercentSetting to a value within the mapped range (Matter 1.6.1 Application Cluster § 4.4.6.1, § 4.4.6.3.1)', async () => {
      // Currently High/90 (from the previous test) — going to Off first guarantees PercentSetting (0) starts out of range.
      await percentDevice.setAttribute(FanControl, 'fanMode', FanControl.FanMode.Off);

      await percentDevice.setAttribute(FanControl, 'fanMode', FanControl.FanMode.Medium);

      expect(percentDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Medium);
      const percentSetting = percentDevice.getAttribute(FanControl, 'percentSetting');
      expect(percentSetting).not.toBeNull();
      if (percentSetting === null) return; // Narrows the type below; the assertion above already failed the test if reached.
      expect(percentSetting).toBeGreaterThanOrEqual(34);
      expect(percentSetting).toBeLessThanOrEqual(66);
    });

    test('Writing FanMode to a value whose range already contains the current PercentSetting leaves it untouched (Matter 1.6.1 Application Cluster § 4.4.6.3.1)', async () => {
      // PercentSetting is currently within the Medium range (from the previous test); Medium -> Medium is a no-op,
      // so move to Low first, then set PercentSetting to a specific value inside Low's own range before returning to Low.
      await percentDevice.setAttribute(FanControl, 'fanMode', FanControl.FanMode.High);
      await percentDevice.setAttribute(FanControl, 'percentSetting', 10);

      await percentDevice.setAttribute(FanControl, 'fanMode', FanControl.FanMode.Low);

      expect(percentDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Low);
      expect(percentDevice.getAttribute(FanControl, 'percentSetting')).toBe(10); // Already in range 1-33: not re-snapped.
    });

    test('Writing null to PercentSetting leaves it unchanged (Matter 1.6.1 Application Cluster § 4.4.6.3 chapeau)', async () => {
      await percentDevice.setAttribute(FanControl, 'percentSetting', 10);

      await percentDevice.setAttribute(FanControl, 'percentSetting', null);

      expect(percentDevice.getAttribute(FanControl, 'percentSetting')).toBe(10);
      expect(percentDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Low);
    });

    test('Writing PercentSetting computes SpeedSetting via the SpeedMax formula when MultiSpeed is supported (Matter 1.6.1 Application Cluster § 4.4.6.3.1)', async () => {
      const multiSpeed = new MatterbridgeEndpoint(fan, { id: 'PercentSettingMultiSpeedTest' });
      // speed = ceil( SpeedMax * (percent * 0.01) ): with SpeedMax 42 and PercentSetting 25, speed = ceil(10.5) = 11.
      multiSpeed.createMultiSpeedFanControlClusterServer(FanControl.FanMode.Off, FanControl.FanModeSequence.OffLowMedHighAuto, 0, 0, 42, 0, 0);
      multiSpeed.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, multiSpeed)).toBeDefined();

      await multiSpeed.setAttribute(FanControl, 'percentSetting', 25);

      expect(multiSpeed.getAttribute(FanControl, 'speedSetting')).toBe(11);
    });

    test('Writing PercentSetting computes SpeedSetting without floating-point error (Matter 1.6.1 Application Cluster § 4.4.6.3.1)', async () => {
      // Regression case found while testing: 10 * (70 * 0.01) is 7.000000000000001 in IEEE 754 double precision
      // (0.01 has no exact binary representation), so Math.ceil() of the naive formula wrongly returns 8 instead
      // of 7 — speedSettingForPercent() avoids this by dividing by 100 after multiplying two integers instead.
      const multiSpeed = new MatterbridgeEndpoint(fan, { id: 'PercentSettingFloatingPointTest' });
      multiSpeed.createMultiSpeedFanControlClusterServer(FanControl.FanMode.Off, FanControl.FanModeSequence.OffLowMedHighAuto, 0, 0, 10, 0, 0);
      multiSpeed.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, multiSpeed)).toBeDefined();

      await multiSpeed.setAttribute(FanControl, 'percentSetting', 70);

      expect(multiSpeed.getAttribute(FanControl, 'speedSetting')).toBe(7);
    });

    test('Writing PercentSetting does not get overwritten by the reciprocal SpeedSetting mapping (idempotency check)', async () => {
      // Regression case found while testing: PercentSetting 1 forward-maps (via ceil) to SpeedSetting 1 with
      // SpeedMax 10, but SpeedSetting 1 alone reverse-maps to PercentSetting 10 — without
      // #handleSpeedSettingChanging's idempotency check (skipping when the current PercentSetting already
      // forward-maps to the incoming SpeedSetting value), the cascaded SpeedSetting assignment would silently
      // overwrite the PercentSetting value the client actually wrote.
      const multiSpeed = new MatterbridgeEndpoint(fan, { id: 'PercentSettingRoundTripTest' });
      multiSpeed.createMultiSpeedFanControlClusterServer(FanControl.FanMode.Off, FanControl.FanModeSequence.OffLowMedHighAuto, 0, 0, 10, 0, 0);
      multiSpeed.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, multiSpeed)).toBeDefined();

      await multiSpeed.setAttribute(FanControl, 'percentSetting', 1);

      expect(multiSpeed.getAttribute(FanControl, 'percentSetting')).toBe(1);
      expect(multiSpeed.getAttribute(FanControl, 'speedSetting')).toBe(1);
    });

    test('Writing SpeedSetting in ascending order round-trips back to the exact written value (Matter 1.6.1 Application Cluster § 4.4.6.6.1)', async () => {
      // Regression case matching TC_FAN_3_2.py's own scenario: iteratively writing SpeedSetting from 1 to
      // SpeedMax must read back exactly what was written, exercising both the floating-point fix and the
      // idempotency check together across every SpeedMax+1 value.
      const multiSpeed = new MatterbridgeEndpoint(fan, { id: 'SpeedSettingAscendingTest' });
      multiSpeed.createMultiSpeedFanControlClusterServer(FanControl.FanMode.Off, FanControl.FanModeSequence.OffLowMedHighAuto, 0, 0, 10, 0, 0);
      multiSpeed.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, multiSpeed)).toBeDefined();

      for (let speed = 1; speed <= 10; speed++) {
        await multiSpeed.setAttribute(FanControl, 'speedSetting', speed);
        expect(multiSpeed.getAttribute(FanControl, 'speedSetting')).toBe(speed);
      }
    });

    test('Writing SpeedSetting to 0 sets FanMode to Off and PercentSetting to 0 (Matter 1.6.1 Application Cluster § 4.4.6.6.1)', async () => {
      const multiSpeed = new MatterbridgeEndpoint(fan, { id: 'SpeedSettingZeroTest' });
      multiSpeed.createMultiSpeedFanControlClusterServer(FanControl.FanMode.High, FanControl.FanModeSequence.OffLowMedHighAuto, 90, 90, 10, 9, 9);
      multiSpeed.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, multiSpeed)).toBeDefined();

      await multiSpeed.setAttribute(FanControl, 'speedSetting', 0);

      expect(multiSpeed.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Off);
      expect(multiSpeed.getAttribute(FanControl, 'percentSetting')).toBe(0);
    });

    test('Writing SpeedSetting to SpeedMax sets FanMode to High and PercentSetting to 100 (Matter 1.6.1 Application Cluster § 4.4.6.6.1)', async () => {
      const multiSpeed = new MatterbridgeEndpoint(fan, { id: 'SpeedSettingMaxTest' });
      multiSpeed.createMultiSpeedFanControlClusterServer(FanControl.FanMode.Off, FanControl.FanModeSequence.OffLowMedHighAuto, 0, 0, 10, 0, 0);
      multiSpeed.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, multiSpeed)).toBeDefined();

      await multiSpeed.setAttribute(FanControl, 'speedSetting', 10);

      expect(multiSpeed.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.High);
      expect(multiSpeed.getAttribute(FanControl, 'percentSetting')).toBe(100);
    });

    test('Writing null to SpeedSetting leaves it unchanged when FanMode is not Auto (Matter 1.6.1 Application Cluster § 4.4.6.6 chapeau)', async () => {
      const multiSpeed = new MatterbridgeEndpoint(fan, { id: 'SpeedSettingNullTest' });
      multiSpeed.createMultiSpeedFanControlClusterServer(FanControl.FanMode.Low, FanControl.FanModeSequence.OffLowMedHighAuto, 20, 20, 10, 2, 2);
      multiSpeed.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, multiSpeed)).toBeDefined();

      await multiSpeed.setAttribute(FanControl, 'speedSetting', null);

      expect(multiSpeed.getAttribute(FanControl, 'speedSetting')).toBe(2);
      expect(multiSpeed.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Low);
    });

    test('Writing SpeedSetting to a non-forward-mapped value that still reverse-maps to the current PercentSetting leaves it untouched (idempotency check)', async () => {
      // Regression case found while testing: with SpeedMax 3, PercentSetting 67 forward-maps (ceil(3 * 0.67)) to
      // SpeedSetting 3, so writing SpeedSetting 2 does not hit the early-return idempotency check in
      // #handleSpeedSettingChanging (2 !== 3) — yet SpeedSetting 2 alone reverse-maps (round(2 / 3 * 100)) back to
      // PercentSetting 67, the same value already held, so the final "keep PercentSetting consistent" assignment
      // must be skipped rather than redundantly reassigning it to the value it already holds.
      const multiSpeed = new MatterbridgeEndpoint(fan, { id: 'SpeedSettingReverseMapIdempotencyTest' });
      multiSpeed.createMultiSpeedFanControlClusterServer(FanControl.FanMode.High, FanControl.FanModeSequence.OffLowMedHighAuto, 67, 67, 3, 3, 3);
      multiSpeed.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, multiSpeed)).toBeDefined();

      await multiSpeed.setAttribute(FanControl, 'speedSetting', 2);

      expect(multiSpeed.getAttribute(FanControl, 'speedSetting')).toBe(2);
      expect(multiSpeed.getAttribute(FanControl, 'percentSetting')).toBe(67);
      expect(multiSpeed.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.High);
    });
  });

  // Nested inside this describe's beforeAll/afterAll (server node lifecycle), not a sibling describe: a sibling
  // describe's tests would run after the afterAll above has already flushed/stopped the server node.
  describe('Step command (Matter 1.6.1 Application Cluster § 4.4.7.1)', () => {
    let stepDevice: MatterbridgeEndpoint;

    test('Create fan device with default OffLowMedHighAuto sequence', async () => {
      stepDevice = new MatterbridgeEndpoint(fan, { id: 'FanControlServerStepTest' });
      stepDevice.createDefaultFanControlClusterServer(FanControl.FanMode.Off, FanControl.FanModeSequence.OffLowMedHighAuto, 0, 0);
      stepDevice.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, stepDevice)).toBeDefined();
    });

    test('Increase from Off steps to Low and converges PercentCurrent (Matter 1.6.1 Application Cluster § 4.4.7.1.5)', async () => {
      await stepDevice.act(async (agent) => agent.get(MatterbridgeFanControlServer).step({ direction: FanControl.StepDirection.Increase, wrap: false, lowestOff: true }));

      expect(stepDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Low);
      const percentSetting = stepDevice.getAttribute(FanControl, 'percentSetting');
      expect(percentSetting).toBe(stepDevice.getAttribute(FanControl, 'percentCurrent'));
      expect(percentSetting).toBeGreaterThanOrEqual(1);
      expect(percentSetting).toBeLessThanOrEqual(33);
    });

    test('Repeated Increase without wrap walks Low -> Medium -> High then clamps at High (Matter 1.6.1 Application Cluster § 4.4.7.1.5)', async () => {
      await stepDevice.act(async (agent) => agent.get(MatterbridgeFanControlServer).step({ direction: FanControl.StepDirection.Increase, wrap: false, lowestOff: true }));
      expect(stepDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Medium);

      await stepDevice.act(async (agent) => agent.get(MatterbridgeFanControlServer).step({ direction: FanControl.StepDirection.Increase, wrap: false, lowestOff: true }));
      expect(stepDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.High);

      // Already at the highest step value; non-wrap Increase SHALL remain at it.
      await stepDevice.act(async (agent) => agent.get(MatterbridgeFanControlServer).step({ direction: FanControl.StepDirection.Increase, wrap: false, lowestOff: true }));
      expect(stepDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.High);
    });

    test('Increase with Wrap at the highest step value wraps to the lowest (Matter 1.6.1 Application Cluster § 4.4.7.1.5)', async () => {
      // Currently High (from the previous test).
      await stepDevice.act(async (agent) => agent.get(MatterbridgeFanControlServer).step({ direction: FanControl.StepDirection.Increase, wrap: true, lowestOff: true }));

      expect(stepDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Off);
      expect(stepDevice.getAttribute(FanControl, 'percentSetting')).toBe(0);
      expect(stepDevice.getAttribute(FanControl, 'percentCurrent')).toBe(0);
    });

    test('Decrease without wrap and LowestOff false clamps at Low instead of Off (Matter 1.6.1 Application Cluster § 4.4.7.1.3, § 4.4.7.1.5)', async () => {
      await stepDevice.setAttribute(FanControl, 'fanMode', FanControl.FanMode.Low);

      await stepDevice.act(async (agent) => agent.get(MatterbridgeFanControlServer).step({ direction: FanControl.StepDirection.Decrease, wrap: false, lowestOff: false }));

      // LowestOff false excludes Off from the step sequence, so Decrease at the bottom clamps back to Low.
      expect(stepDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Low);
    });

    test('Step on a MultiSpeed-enabled endpoint converges SpeedCurrent via the SpeedMax formula (Matter 1.6.1 Application Cluster § 4.4.6.6.1, § 4.4.7.1.5)', async () => {
      const multiSpeed = new MatterbridgeEndpoint(fan, { id: 'FanControlServerStepMultiSpeedTest' });
      multiSpeed.createMultiSpeedFanControlClusterServer(FanControl.FanMode.Off, FanControl.FanModeSequence.OffLowMedHighAuto, 0, 0, 10, 0, 0);
      multiSpeed.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, multiSpeed)).toBeDefined();

      await multiSpeed.act(async (agent) => agent.get(MatterbridgeFanControlServer).step({ direction: FanControl.StepDirection.Increase, wrap: false, lowestOff: true }));

      const percentSetting = multiSpeed.getAttribute(FanControl, 'percentSetting');
      expect(typeof percentSetting).toBe('number');
      if (typeof percentSetting !== 'number') return; // Narrows the type below; the assertion above already failed the test if reached.
      // speed = ceil( SpeedMax * (percent * 0.01) ), same formula #handlePercentSettingChanging applies.
      expect(multiSpeed.getAttribute(FanControl, 'speedCurrent')).toBe(Math.ceil(10 * (percentSetting * 0.01)));
      expect(multiSpeed.getAttribute(FanControl, 'speedCurrent')).toBe(multiSpeed.getAttribute(FanControl, 'speedSetting'));
    });

    test('Step omitting Wrap/LowestOff falls back to their spec defaults false/true (Matter 1.6.1 Application Cluster § 4.4.7.1)', async () => {
      const defaultsDevice = new MatterbridgeEndpoint(fan, { id: 'FanControlServerStepDefaultsTest' });
      defaultsDevice.createDefaultFanControlClusterServer(FanControl.FanMode.Off, FanControl.FanModeSequence.OffLowMedHighAuto, 0, 0);
      defaultsDevice.addRequiredClusterServers();
      expect(await addBridgedDevice(aggregator, defaultsDevice)).toBeDefined();

      // Same as an explicit { wrap: false, lowestOff: true } Increase from Off (Matter 1.6.1 Application Cluster § 4.4.7.1.5).
      await defaultsDevice.act(async (agent) => agent.get(MatterbridgeFanControlServer).step({ direction: FanControl.StepDirection.Increase }));

      expect(defaultsDevice.getAttribute(FanControl, 'fanMode')).toBe(FanControl.FanMode.Low);
    });
  });

  describe('Matterbridge command handler forwarding', () => {
    let vent: MatterbridgeEndpoint;

    test('Device type: fan', async () => {
      vent = new MatterbridgeEndpoint(fan, { id: 'fan' });
      vent.createDefaultActivatedCarbonFilterMonitoringClusterServer();
      vent.createDefaultHepaFilterMonitoringClusterServer();
      vent.addRequiredClusterServers();
      expect(vent).toBeDefined();
      expect(await addBridgedDevice(aggregator, vent)).toBeTruthy();
    });

    test('FanControl server', async () => {
      // Collect the requests announced to subscribeCommand() listeners
      const emitted: unknown[] = [];
      vent.subscribeCommand(FanControl, 'step', (data) => emitted.push(data.request));
      // vent uses createDefaultFanControlClusterServer() (Auto + Step, FanModeSequence OffLowMedHighAuto), whose
      // 1-100 PercentSetting domain splits into Low 1-33 / Medium 34-66 / High 67-100 (see fanControlServer.ts's
      // computePercentRanges()). Step (Matter 1.6.1 Application Cluster § 4.4.7.1.5) moves FanMode across that
      // step sequence and lands PercentSetting/PercentCurrent on the boundary of the newly-entered range, so
      // positioning between calls is done via FanMode (not PercentCurrent directly, which Step itself derives).
      const stepCalls: Array<{ cluster: string; endpoint: MatterbridgeEndpoint; request: object }> = [];
      vent.addCommandHandler('step', (data) => {
        stepCalls.push({ cluster: data.cluster, endpoint: data.endpoint, request: data.request });
      });

      expect(vent.getAttribute(FanControl.id, 'percentCurrent')).toBe(0);

      // Off -> Low (lowest step value above Off).
      await vent.invokeBehaviorCommand('fanControl', 'step', { direction: FanControl.StepDirection.Increase, wrap: false, lowestOff: false });
      expect(stepCalls[0]).toEqual({ cluster: 'fanControl', endpoint: vent, request: { direction: FanControl.StepDirection.Increase, wrap: false, lowestOff: false } });
      expect(vent.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Low);
      expect(vent.getAttribute(FanControl.id, 'percentCurrent')).toBe(1);

      // High, Increase without wrap: already at the highest step value, so it wraps only because Wrap is true here.
      await vent.setAttribute(FanControl.id, 'fanMode', FanControl.FanMode.High);
      await vent.invokeBehaviorCommand('fanControl', 'step', { direction: FanControl.StepDirection.Increase, wrap: true, lowestOff: false });
      expect(stepCalls[1]).toEqual({ cluster: 'fanControl', endpoint: vent, request: { direction: FanControl.StepDirection.Increase, wrap: true, lowestOff: false } });
      expect(vent.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Low);
      expect(vent.getAttribute(FanControl.id, 'percentCurrent')).toBe(1);

      // High, Increase with Wrap and LowestOff: wraps all the way to Off.
      await vent.setAttribute(FanControl.id, 'fanMode', FanControl.FanMode.High);
      await vent.invokeBehaviorCommand('fanControl', 'step', { direction: FanControl.StepDirection.Increase, wrap: true, lowestOff: true });
      expect(stepCalls[2]).toEqual({ cluster: 'fanControl', endpoint: vent, request: { direction: FanControl.StepDirection.Increase, wrap: true, lowestOff: true } });
      expect(vent.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Off);
      expect(vent.getAttribute(FanControl.id, 'percentCurrent')).toBe(0);

      // Medium -> Low (highest step value below Medium).
      await vent.setAttribute(FanControl.id, 'fanMode', FanControl.FanMode.Medium);
      await vent.invokeBehaviorCommand('fanControl', 'step', { direction: FanControl.StepDirection.Decrease, wrap: false, lowestOff: false });
      expect(stepCalls[3]).toEqual({ cluster: 'fanControl', endpoint: vent, request: { direction: FanControl.StepDirection.Decrease, wrap: false, lowestOff: false } });
      expect(vent.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Low);
      expect(vent.getAttribute(FanControl.id, 'percentCurrent')).toBe(33);

      // Low, Decrease with Wrap (no reposition — continues from the previous step's Low): wraps to High.
      await vent.invokeBehaviorCommand('fanControl', 'step', { direction: FanControl.StepDirection.Decrease, wrap: true, lowestOff: false });
      expect(stepCalls[4]).toEqual({ cluster: 'fanControl', endpoint: vent, request: { direction: FanControl.StepDirection.Decrease, wrap: true, lowestOff: false } });
      expect(vent.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.High);
      expect(vent.getAttribute(FanControl.id, 'percentCurrent')).toBe(100);

      // Off, Decrease with Wrap and LowestOff: wraps to High (Off is itself the bottom of the step sequence here).
      await vent.setAttribute(FanControl.id, 'fanMode', FanControl.FanMode.Off);
      await vent.invokeBehaviorCommand('fanControl', 'step', { direction: FanControl.StepDirection.Decrease, wrap: true, lowestOff: true });
      expect(stepCalls[5]).toEqual({ cluster: 'fanControl', endpoint: vent, request: { direction: FanControl.StepDirection.Decrease, wrap: true, lowestOff: true } });
      expect(vent.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.High);
      expect(vent.getAttribute(FanControl.id, 'percentCurrent')).toBe(100);

      // Low, Decrease without wrap, LowestOff true: steps down to Off.
      await vent.setAttribute(FanControl.id, 'fanMode', FanControl.FanMode.Low);
      await vent.invokeBehaviorCommand('fanControl', 'step', { direction: FanControl.StepDirection.Decrease, wrap: false, lowestOff: true });
      expect(stepCalls[6]).toEqual({ cluster: 'fanControl', endpoint: vent, request: { direction: FanControl.StepDirection.Decrease, wrap: false, lowestOff: true } });
      expect(vent.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Off);
      expect(vent.getAttribute(FanControl.id, 'percentCurrent')).toBe(0);

      // An invalid Direction value is malformed input, not a valid Decrease: a safe no-op, not a guess.
      await vent.setAttribute(FanControl.id, 'fanMode', FanControl.FanMode.Medium);
      await vent.setAttribute(FanControl.id, 'percentCurrent', 30);
      // oxlint-disable-next-line typescript/no-unsafe-enum-assignment
      await vent.invokeBehaviorCommand('fanControl', 'step', { direction: 99 as FanControl.StepDirection, wrap: false, lowestOff: false });
      expect(stepCalls[7]).toEqual({ cluster: 'fanControl', endpoint: vent, request: { direction: 99, wrap: false, lowestOff: false } });
      expect(vent.getAttribute(FanControl.id, 'fanMode')).toBe(FanControl.FanMode.Medium);
      expect(vent.getAttribute(FanControl.id, 'percentCurrent')).toBe(30);
      expect(emitted).toContainEqual({ direction: FanControl.StepDirection.Increase, wrap: false, lowestOff: false });
      expect(emitted.length).toBeGreaterThanOrEqual(3);
    });
  });
});
