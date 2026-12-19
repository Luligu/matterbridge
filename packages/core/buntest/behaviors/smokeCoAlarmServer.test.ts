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
});
