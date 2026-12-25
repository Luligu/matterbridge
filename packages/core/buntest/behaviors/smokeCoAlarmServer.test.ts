/**
 * @file packages/core/buntest/behaviors/smokeCoAlarmServer.test.ts
 * @description This file contains the bun tests for smokeCoAlarmServer.
 * @author Luca Liguori
 */

const NAME = 'SmokeCoAlarmServer';
const MATTER_PORT = 13500;

import { describe, expect, test } from 'bun:test';

import { SmokeCoAlarm } from '@matter/types/clusters/smoke-co-alarm';
import { Status } from '@matter/types/globals';
import { addBridgedDevice, aggregator } from '@matterbridge/test-utils/buntest/matter';
import { setupTest } from '@matterbridge/test-utils/buntest/setup';

import { MatterbridgeSmokeCoAlarmServer } from '../../src/behaviors/smokeCoAlarmServer.js';
import { powerSource, smokeCoAlarm } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';
import { recordCommand, useServerNode, waitFor } from '../bunUtils.js';

await setupTest(NAME, false);

describe('MatterbridgeSmokeCoAlarmServer', () => {
  useServerNode(MATTER_PORT);

  test('selfTestRequest is forwarded first, rejected with BUSY while a test runs, otherwise completes', async () => {
    const smoke = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'smokeSensor' });
    smoke.createDefaultSmokeCOAlarmClusterServer();
    smoke.createDefaultPowerSourceReplaceableBatteryClusterServer();
    smoke.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, smoke, 0, 0, 0, 0)).toBeTruthy();

    const emitted: unknown[] = [];
    smoke.subscribeCommand(SmokeCoAlarm, 'selfTestRequest', (data) => emitted.push(data.request));
    const calls = recordCommand(smoke, 'selfTestRequest');

    // Matter 1.6.1 Application Cluster § 2.11.7.1: rejected with BUSY while a self-test is in progress, yet the plugin still saw it first.
    await smoke.setAttribute(SmokeCoAlarm.id, 'testInProgress', true);
    await expect(smoke.invokeBehaviorCommand(SmokeCoAlarm, 'selfTestRequest')).rejects.toMatchObject({ code: Status.Busy });
    expect(calls).toEqual([{ cluster: 'smokeCoAlarm', endpoint: smoke, request: {} }]);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Testing);
    expect(emitted).toEqual([]);

    // An accepted self-test with a 0 s duration completes right away and is announced.
    await smoke.setAttribute(SmokeCoAlarm.id, 'testInProgress', false);
    const originalDuration = MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds;
    MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds = 0;
    try {
      await smoke.invokeBehaviorCommand(SmokeCoAlarm, 'selfTestRequest');
      expect(calls).toHaveLength(2);
      await waitFor(() => smoke.getAttribute(SmokeCoAlarm.id, 'testInProgress') === false);
    } finally {
      MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds = originalDuration;
    }
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'smokeState')).toBe(SmokeCoAlarm.AlarmState.Normal);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'coState')).toBe(SmokeCoAlarm.AlarmState.Normal);
    expect(emitted).toEqual([{}]);
  });

  test('derives expressedState and emits all events on attribute changes', async () => {
    const smoke = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'smokeEventsSensor' });
    smoke.behaviors.require(
      MatterbridgeSmokeCoAlarmServer.with(SmokeCoAlarm.Feature.SmokeAlarm, SmokeCoAlarm.Feature.CoAlarm).enable({
        events: {
          smokeAlarm: true,
          coAlarm: true,
          lowBattery: true,
          hardwareFault: true,
          endOfService: true,
          selfTestComplete: true,
          alarmMuted: true,
          muteEnded: true,
          interconnectSmokeAlarm: true,
          interconnectCoAlarm: true,
          allClear: true,
        },
      }),
      {
        smokeState: SmokeCoAlarm.AlarmState.Normal,
        coState: SmokeCoAlarm.AlarmState.Normal,
        interconnectSmokeAlarm: SmokeCoAlarm.AlarmState.Normal,
        interconnectCoAlarm: SmokeCoAlarm.AlarmState.Normal,
        expressedState: SmokeCoAlarm.ExpressedState.Normal,
        batteryAlert: SmokeCoAlarm.AlarmState.Normal,
        deviceMuted: SmokeCoAlarm.MuteState.NotMuted,
        testInProgress: false,
        hardwareFaultAlert: false,
        endOfServiceAlert: SmokeCoAlarm.EndOfService.Normal,
      },
    );
    smoke.createDefaultPowerSourceReplaceableBatteryClusterServer();
    smoke.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, smoke, 0, 0, 0, 0)).toBeTruthy();

    const events: Array<{ event: string; payload: unknown }> = [];
    const smokeEvents = smoke.eventsOf(MatterbridgeSmokeCoAlarmServer);
    smokeEvents.smokeAlarm.on((data) => {
      events.push({ event: 'smokeAlarm', payload: data });
    });
    smokeEvents.coAlarm.on((data) => {
      events.push({ event: 'coAlarm', payload: data });
    });
    smokeEvents.lowBattery.on((data) => {
      events.push({ event: 'lowBattery', payload: data });
    });
    smokeEvents.hardwareFault.on((data) => {
      events.push({ event: 'hardwareFault', payload: data });
    });
    smokeEvents.endOfService.on((data) => {
      events.push({ event: 'endOfService', payload: data });
    });
    smokeEvents.selfTestComplete.on((data) => {
      events.push({ event: 'selfTestComplete', payload: data });
    });
    smokeEvents.alarmMuted?.on((data) => {
      events.push({ event: 'alarmMuted', payload: data });
    });
    smokeEvents.muteEnded?.on((data) => {
      events.push({ event: 'muteEnded', payload: data });
    });
    smokeEvents.interconnectSmokeAlarm?.on((data) => {
      events.push({ event: 'interconnectSmokeAlarm', payload: data });
    });
    smokeEvents.interconnectCoAlarm?.on((data) => {
      events.push({ event: 'interconnectCoAlarm', payload: data });
    });
    smokeEvents.allClear.on((data) => {
      events.push({ event: 'allClear', payload: data });
    });

    await smoke.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Warning);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.SmokeAlarm);
    await smoke.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Normal);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    await smoke.setAttribute(SmokeCoAlarm.id, 'coState', SmokeCoAlarm.AlarmState.Critical);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.CoAlarm);
    await smoke.setAttribute(SmokeCoAlarm.id, 'coState', SmokeCoAlarm.AlarmState.Normal);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    await smoke.setAttribute(SmokeCoAlarm.id, 'interconnectSmokeAlarm', SmokeCoAlarm.AlarmState.Warning);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.InterconnectSmoke);
    await smoke.setAttribute(SmokeCoAlarm.id, 'interconnectSmokeAlarm', SmokeCoAlarm.AlarmState.Normal);

    await smoke.setAttribute(SmokeCoAlarm.id, 'interconnectCoAlarm', SmokeCoAlarm.AlarmState.Critical);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.InterconnectCo);
    await smoke.setAttribute(SmokeCoAlarm.id, 'interconnectCoAlarm', SmokeCoAlarm.AlarmState.Normal);

    await smoke.setAttribute(SmokeCoAlarm.id, 'batteryAlert', SmokeCoAlarm.AlarmState.Warning);
    await smoke.setAttribute(SmokeCoAlarm.id, 'batteryAlert', SmokeCoAlarm.AlarmState.Normal);
    await smoke.setAttribute(SmokeCoAlarm.id, 'hardwareFaultAlert', true);
    await smoke.setAttribute(SmokeCoAlarm.id, 'hardwareFaultAlert', false);
    await smoke.setAttribute(SmokeCoAlarm.id, 'endOfServiceAlert', SmokeCoAlarm.EndOfService.Expired);
    await smoke.setAttribute(SmokeCoAlarm.id, 'endOfServiceAlert', SmokeCoAlarm.EndOfService.Normal);
    await smoke.setAttribute(SmokeCoAlarm.id, 'deviceMuted', SmokeCoAlarm.MuteState.Muted);
    await smoke.setAttribute(SmokeCoAlarm.id, 'deviceMuted', SmokeCoAlarm.MuteState.NotMuted);

    expect(events).toEqual([
      { event: 'smokeAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Warning } },
      { event: 'allClear', payload: undefined },
      { event: 'coAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Critical } },
      { event: 'allClear', payload: undefined },
      { event: 'interconnectSmokeAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Warning } },
      { event: 'allClear', payload: undefined },
      { event: 'interconnectCoAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Critical } },
      { event: 'allClear', payload: undefined },
      { event: 'lowBattery', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Warning } },
      { event: 'allClear', payload: undefined },
      { event: 'hardwareFault', payload: undefined },
      { event: 'allClear', payload: undefined },
      { event: 'endOfService', payload: undefined },
      { event: 'allClear', payload: undefined },
      { event: 'alarmMuted', payload: undefined },
      { event: 'muteEnded', payload: undefined },
    ]);
  });

  test('smoke-only and co-only variants initialize expressedState without startup events', async () => {
    const smokeOnly = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'smokeOnlySensor' });
    smokeOnly.createSmokeOnlySmokeCOAlarmClusterServer(SmokeCoAlarm.AlarmState.Critical);
    smokeOnly.createDefaultPowerSourceReplaceableBatteryClusterServer();
    smokeOnly.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, smokeOnly, 0, 0, 0, 0)).toBeTruthy();
    expect(smokeOnly.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.SmokeAlarm);

    const coOnly = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'coOnlySensor' });
    coOnly.createCoOnlySmokeCOAlarmClusterServer(SmokeCoAlarm.AlarmState.Critical);
    coOnly.createDefaultPowerSourceReplaceableBatteryClusterServer();
    coOnly.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, coOnly, 0, 0, 0, 0)).toBeTruthy();
    expect(coOnly.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.CoAlarm);
  });

  test('selfTestRequest allowed during BatteryAlert, BUSY during SmokeAlarm, and Inoperative/unmounted support', async () => {
    const device = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'inoperativeSmokeSensor' });
    device.behaviors.require(
      MatterbridgeSmokeCoAlarmServer.with(SmokeCoAlarm.Feature.SmokeAlarm).enable({
        events: {
          smokeAlarm: true,
          lowBattery: true,
          hardwareFault: true,
          endOfService: true,
          selfTestComplete: true,
          allClear: true,
        },
      }),
      {
        smokeState: SmokeCoAlarm.AlarmState.Normal,
        expressedState: SmokeCoAlarm.ExpressedState.Inoperative,
        batteryAlert: SmokeCoAlarm.AlarmState.Normal,
        deviceMuted: SmokeCoAlarm.MuteState.NotMuted,
        testInProgress: false,
        hardwareFaultAlert: true,
        endOfServiceAlert: SmokeCoAlarm.EndOfService.Normal,
        unmounted: false,
      },
    );
    device.createDefaultPowerSourceReplaceableBatteryClusterServer();
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();

    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Inoperative);
    await device.setAttribute(SmokeCoAlarm.id, 'hardwareFaultAlert', false);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    await device.setAttribute(SmokeCoAlarm.id, 'unmounted', true);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Inoperative);
    await device.setAttribute(SmokeCoAlarm.id, 'unmounted', false);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    await device.setAttribute(SmokeCoAlarm.id, 'batteryAlert', SmokeCoAlarm.AlarmState.Warning);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.BatteryAlert);
    const originalDuration = MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds;
    MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds = 0;
    try {
      await device.invokeBehaviorCommand(SmokeCoAlarm, 'selfTestRequest');
      await waitFor(() => device.getAttribute(SmokeCoAlarm.id, 'testInProgress') === false);
      expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.BatteryAlert);
    } finally {
      MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds = originalDuration;
    }

    await device.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Critical);
    await expect(device.invokeBehaviorCommand(SmokeCoAlarm, 'selfTestRequest')).rejects.toMatchObject({ code: Status.Busy });
  });

  /**
   * Creates a smoke sensor with the Unmounted attribute and the given alert attributes.
   *
   * @param {string} id - The endpoint id.
   * @param {object} alerts - The initial alert attributes.
   * @param {SmokeCoAlarm.ExpressedState} alerts.expressedState - The initial ExpressedState attribute value.
   * @param {boolean} alerts.hardwareFaultAlert - The initial HardwareFaultAlert attribute value.
   * @param {SmokeCoAlarm.AlarmState} alerts.batteryAlert - The initial BatteryAlert attribute value.
   * @returns {Promise<MatterbridgeEndpoint>} The endpoint added to the aggregator.
   */
  async function addSmokeSensor(
    id: string,
    alerts: { expressedState: SmokeCoAlarm.ExpressedState; hardwareFaultAlert: boolean; batteryAlert: SmokeCoAlarm.AlarmState },
  ): Promise<MatterbridgeEndpoint> {
    const device = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id });
    device.behaviors.require(MatterbridgeSmokeCoAlarmServer.with(SmokeCoAlarm.Feature.SmokeAlarm), {
      smokeState: SmokeCoAlarm.AlarmState.Normal,
      interconnectSmokeAlarm: SmokeCoAlarm.AlarmState.Normal,
      deviceMuted: SmokeCoAlarm.MuteState.NotMuted,
      testInProgress: false,
      endOfServiceAlert: SmokeCoAlarm.EndOfService.Normal,
      unmounted: false,
      ...alerts,
    });
    device.createDefaultPowerSourceReplaceableBatteryClusterServer();
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    return device;
  }

  test.each([
    { name: 'initial state with a hardware fault', id: 'latchInitialFault', explicit: false, hardwareFaultAlert: true, batteryAlert: SmokeCoAlarm.AlarmState.Normal },
    { name: 'initial state with a critical battery', id: 'latchInitialBattery', explicit: false, hardwareFaultAlert: false, batteryAlert: SmokeCoAlarm.AlarmState.Critical },
    { name: 'external write with a hardware fault', id: 'latchExternalFault', explicit: true, hardwareFaultAlert: true, batteryAlert: SmokeCoAlarm.AlarmState.Normal },
  ])('should return to Inoperative after a self-test and an alarm when set by $name', async ({ id, explicit, hardwareFaultAlert, batteryAlert }) => {
    const { Inoperative, HardwareFault, SmokeAlarm, InterconnectSmoke, Normal } = SmokeCoAlarm.ExpressedState;
    const device = await addSmokeSensor(id, { expressedState: explicit ? HardwareFault : Inoperative, hardwareFaultAlert, batteryAlert });
    if (explicit) await device.setAttribute(SmokeCoAlarm.id, 'expressedState', Inoperative);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(Inoperative);

    // Self-test cycle: the first change after an external write.
    let completed = 0;
    device.eventsOf(MatterbridgeSmokeCoAlarmServer.with(SmokeCoAlarm.Feature.SmokeAlarm)).selfTestComplete.on(() => {
      completed++;
    });
    const originalDuration = MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds;
    MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds = 0;
    try {
      await device.invokeBehaviorCommand(SmokeCoAlarm, 'selfTestRequest');
      await waitFor(() => completed === 1);
    } finally {
      MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds = originalDuration;
    }
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(Inoperative);

    // Alarm cycles
    await device.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Critical);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeAlarm);
    await device.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Normal);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(Inoperative);
    await device.setAttribute(SmokeCoAlarm.id, 'interconnectSmokeAlarm', SmokeCoAlarm.AlarmState.Warning);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(InterconnectSmoke);
    await device.setAttribute(SmokeCoAlarm.id, 'interconnectSmokeAlarm', SmokeCoAlarm.AlarmState.Normal);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(Inoperative);

    // Unmounting and mounting again keeps the latched state.
    await device.setAttribute(SmokeCoAlarm.id, 'unmounted', true);
    await device.setAttribute(SmokeCoAlarm.id, 'unmounted', false);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(Inoperative);

    // Clearing the alerts releases the latch: a new fault is a plain HardwareFault.
    await device.setAttribute(SmokeCoAlarm.id, 'hardwareFaultAlert', false);
    await device.setAttribute(SmokeCoAlarm.id, 'batteryAlert', SmokeCoAlarm.AlarmState.Normal);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(Normal);
    await device.setAttribute(SmokeCoAlarm.id, 'hardwareFaultAlert', true);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(HardwareFault);
  });

  test('should return to HardwareFault when mounted again and Inoperative was only derived from Unmounted', async () => {
    const { Inoperative, HardwareFault, SmokeAlarm } = SmokeCoAlarm.ExpressedState;
    const device = await addSmokeSensor('unmountedFault', { expressedState: HardwareFault, hardwareFaultAlert: true, batteryAlert: SmokeCoAlarm.AlarmState.Normal });
    await device.setAttribute(SmokeCoAlarm.id, 'unmounted', true);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(Inoperative);
    // An alarm while unmounted does not latch Inoperative.
    await device.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Critical);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeAlarm);
    await device.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Normal);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(Inoperative);
    await device.setAttribute(SmokeCoAlarm.id, 'unmounted', false);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(HardwareFault);
  });

  test('should expose Unmounted only when it is passed to createDefaultSmokeCOAlarmClusterServer', async () => {
    const mounted = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'withoutUnmounted' });
    mounted.createDefaultSmokeCOAlarmClusterServer();
    expect(mounted.hasAttributeServer(SmokeCoAlarm, 'unmounted')).toBe(false);

    const device = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'unmountedDefault' });
    device.createDefaultSmokeCOAlarmClusterServer(undefined, undefined, true);
    device.createDefaultPowerSourceReplaceableBatteryClusterServer();
    device.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    expect(device.hasAttributeServer(SmokeCoAlarm, 'unmounted')).toBe(true);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Inoperative);
    await device.setAttribute(SmokeCoAlarm.id, 'unmounted', false);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);
  });
});
