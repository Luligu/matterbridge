/**
 * @file packages/core/vitest/behaviors/smokeCoAlarmServer.test.ts
 * @description This file contains the tests for smokeCoAlarmServer.
 * @author Luca Liguori
 */

const NAME = 'SmokeCoAlarmServer';
const MATTER_PORT = 13500;
const MATTER_CREATE_ONLY = true;

import { SmokeCoAlarm } from '@matter/types/clusters/smoke-co-alarm';
import { Status } from '@matter/types/globals';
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

import { MatterbridgeSmokeCoAlarmServer } from '../../src/behaviors/smokeCoAlarmServer.js';
import { powerSource, smokeCoAlarm } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';

// Setup the test environment
await setupTest(NAME, false);

describe('MatterbridgeSmokeCoAlarmServer', () => {
  let smoke: MatterbridgeEndpoint;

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

  test('Device type: smokeSensor', async () => {
    smoke = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'smokeSensor' });
    smoke.createDefaultSmokeCOAlarmClusterServer();
    smoke.createDefaultPowerSourceReplaceableBatteryClusterServer();
    smoke.addRequiredClusterServers();
    expect(smoke).toBeDefined();
    expect(await addBridgedDevice(aggregator, smoke)).toBeTruthy();
  });

  test('SmokeCoAlarm server', async () => {
    // Collect the commands announced to subscribeCommand() listeners
    const emitted: unknown[] = [];
    smoke.subscribeCommand(SmokeCoAlarm, 'selfTestRequest', (data) => emitted.push({ command: data.command, request: data.request }));
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'smokeState')).toBe(SmokeCoAlarm.AlarmState.Normal);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'coState')).toBe(SmokeCoAlarm.AlarmState.Normal);

    // A single recording handler is registered for both invocations below, because only the first handler
    // registered for a command name is ever executed.
    const selfTestCalls: Array<{ cluster: string; endpoint: MatterbridgeEndpoint; request: object }> = [];
    smoke.addCommandHandler('selfTestRequest', (data) => {
      selfTestCalls.push({ cluster: data.cluster, endpoint: data.endpoint, request: data.request });
    });

    // Matter 1.6.1 Application Cluster Specification, 2.11.7.1 SelfTestRequest: a request is rejected with BUSY
    // when ExpressedState is not Normal (here forced via testInProgress).
    //
    // This also pins down the forwarding contract shared by every Matterbridge cluster server: the plugin command
    // handler is invoked before any validation, so a plugin sees the command even when the server then rejects it.
    await smoke.setAttribute(SmokeCoAlarm.id, 'testInProgress', true);
    await expect(smoke.invokeBehaviorCommand(SmokeCoAlarm, 'selfTestRequest')).rejects.toMatchObject({ code: Status.Busy });
    expect(selfTestCalls).toEqual([{ cluster: 'smokeCoAlarm', endpoint: smoke, request: {} }]);
    // Setting testInProgress=true also updates expressedState to Testing.
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Testing);
    await smoke.setAttribute(SmokeCoAlarm.id, 'testInProgress', false);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    // Reduce the self-test duration so the timer-driven completion (#completeSelfTest) fires promptly and does not
    // leak a pending timer into later tests.
    const originalSelfTestDurationSeconds = MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds;
    MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds = 0;
    // The timer-driven completion emits selfTestComplete and allClear after testInProgress is already false: wait for
    // them here so they cannot leak into the event assertions of the next test.
    const completionEvents: string[] = [];
    const smokeEvents = smoke.eventsOf(MatterbridgeSmokeCoAlarmServer);
    smokeEvents.selfTestComplete.on(() => {
      completionEvents.push('selfTestComplete');
    });
    smokeEvents.allClear.on(() => {
      completionEvents.push('allClear');
    });
    try {
      await smoke.invokeBehaviorCommand(SmokeCoAlarm, 'selfTestRequest');
      expect(selfTestCalls).toHaveLength(2);
      expect(selfTestCalls[1]).toEqual({ cluster: 'smokeCoAlarm', endpoint: smoke, request: {} });
      // With selfTestDurationSeconds reduced to 0, the completion timer may already have fired by the time control
      // returns here, so only the post-completion state (not the transient Testing state) is asserted deterministically.
      await vi.waitFor(() => {
        expect(smoke.getAttribute(SmokeCoAlarm.id, 'testInProgress')).toBe(false);
        expect(completionEvents).toEqual(expect.arrayContaining(['selfTestComplete', 'allClear']));
      });
      expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);
    } finally {
      MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds = originalSelfTestDurationSeconds;
    }

    expect(smoke.getAttribute(SmokeCoAlarm.id, 'smokeState')).toBe(SmokeCoAlarm.AlarmState.Normal);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'coState')).toBe(SmokeCoAlarm.AlarmState.Normal);
    // The self-test rejected with BUSY is not announced, the accepted ones are
    expect(emitted.length).toBeGreaterThan(0);
  });

  test('SmokeCoAlarm server derives expressedState and emits all events on attribute changes', async () => {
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
    smokeEvents.allClear.on((data) => {
      events.push({ event: 'allClear', payload: data });
    });
    // SmokeAlarm Warning -> Critical -> Normal, plus no-op write
    await smoke.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Warning);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.SmokeAlarm);
    await smoke.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Critical);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.SmokeAlarm);
    await smoke.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Critical);
    await smoke.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Normal);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    expect(events).toEqual([
      { event: 'smokeAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Warning } },
      { event: 'smokeAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Critical } },
      { event: 'allClear', payload: undefined },
    ]);

    // Priority order: SmokeAlarm > CoAlarm > BatteryAlert, and AllClear only when last condition clears
    events.length = 0;
    await smoke.setAttribute(SmokeCoAlarm.id, 'batteryAlert', SmokeCoAlarm.AlarmState.Warning);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.BatteryAlert);
    await smoke.setAttribute(SmokeCoAlarm.id, 'coState', SmokeCoAlarm.AlarmState.Critical);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.CoAlarm);
    await smoke.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Critical);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.SmokeAlarm);
    await smoke.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Normal);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.CoAlarm);
    await smoke.setAttribute(SmokeCoAlarm.id, 'coState', SmokeCoAlarm.AlarmState.Normal);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.BatteryAlert);
    await smoke.setAttribute(SmokeCoAlarm.id, 'batteryAlert', SmokeCoAlarm.AlarmState.Normal);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    expect(events).toEqual([
      { event: 'lowBattery', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Warning } },
      { event: 'coAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Critical } },
      { event: 'smokeAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Critical } },
      { event: 'allClear', payload: undefined },
    ]);

    // HardwareFault, EndOfService, DeviceMuted / MuteEnded
    events.length = 0;
    await smoke.setAttribute(SmokeCoAlarm.id, 'hardwareFaultAlert', true);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.HardwareFault);
    await smoke.setAttribute(SmokeCoAlarm.id, 'hardwareFaultAlert', false);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    await smoke.setAttribute(SmokeCoAlarm.id, 'endOfServiceAlert', SmokeCoAlarm.EndOfService.Expired);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.EndOfService);
    await smoke.setAttribute(SmokeCoAlarm.id, 'endOfServiceAlert', SmokeCoAlarm.EndOfService.Normal);
    expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    await smoke.setAttribute(SmokeCoAlarm.id, 'deviceMuted', SmokeCoAlarm.MuteState.Muted);
    await smoke.setAttribute(SmokeCoAlarm.id, 'deviceMuted', SmokeCoAlarm.MuteState.NotMuted);

    expect(events).toEqual([
      { event: 'hardwareFault', payload: undefined },
      { event: 'allClear', payload: undefined },
      { event: 'endOfService', payload: undefined },
      { event: 'allClear', payload: undefined },
      { event: 'alarmMuted', payload: undefined },
      { event: 'muteEnded', payload: undefined },
    ]);

    // Self-test overridden by an active alarm: completion emits selfTestComplete, keeps SmokeAlarm, and does NOT emit allClear
    events.length = 0;
    // The self-test completes on a matter.js timer backed by setTimeout: fake it so the completion cannot fire before
    // the alarm is raised, however slow the machine is, then advance the clock past the self-test duration.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await smoke.invokeBehaviorCommand(SmokeCoAlarm, 'selfTestRequest');
      expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Testing);
      await smoke.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Critical);
      expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.SmokeAlarm);
      await vi.advanceTimersByTimeAsync(MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds * 1000);
      vi.useRealTimers();
      await vi.waitFor(() => {
        expect(smoke.getAttribute(SmokeCoAlarm.id, 'testInProgress')).toBe(false);
      });
      expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.SmokeAlarm);
      // selfTestComplete is emitted by the post-commit reactor of the timer-driven completion: wait for it.
      await vi.waitFor(() => {
        expect(events).toEqual([
          { event: 'smokeAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Critical } },
          { event: 'selfTestComplete', payload: undefined },
        ]);
      });
      await smoke.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Normal);
      expect(smoke.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);
      expect(events[events.length - 1]).toEqual({ event: 'allClear', payload: undefined });
    } finally {
      vi.useRealTimers();
    }
  });

  test('Smoke-only and CO-only variants initialize expressedState without startup events', async () => {
    const smokeOnly = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'smokeOnlySensor' });
    smokeOnly.createSmokeOnlySmokeCOAlarmClusterServer(SmokeCoAlarm.AlarmState.Critical);
    smokeOnly.createDefaultPowerSourceReplaceableBatteryClusterServer();
    smokeOnly.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, smokeOnly)).toBeTruthy();
    expect(smokeOnly.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.SmokeAlarm);

    const coOnly = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'coOnlySensor' });
    coOnly.createCoOnlySmokeCOAlarmClusterServer(SmokeCoAlarm.AlarmState.Critical);
    coOnly.createDefaultPowerSourceReplaceableBatteryClusterServer();
    coOnly.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, coOnly)).toBeTruthy();
    expect(coOnly.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.CoAlarm);
  });

  test('Interconnect alarms, coState Warning, and batteryAlert Critical update expressedState and emit events', async () => {
    const interconnect = new MatterbridgeEndpoint([smokeCoAlarm, powerSource], { id: 'interconnectSmokeCoSensor' });
    interconnect.behaviors.require(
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
    interconnect.createDefaultPowerSourceReplaceableBatteryClusterServer();
    interconnect.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, interconnect)).toBeTruthy();

    const events: Array<{ event: string; payload: unknown }> = [];
    const icEvents = interconnect.eventsOf(MatterbridgeSmokeCoAlarmServer);
    icEvents.coAlarm.on((data) => {
      events.push({ event: 'coAlarm', payload: data });
    });
    icEvents.lowBattery.on((data) => {
      events.push({ event: 'lowBattery', payload: data });
    });
    icEvents.interconnectSmokeAlarm?.on((data) => {
      events.push({ event: 'interconnectSmokeAlarm', payload: data });
    });
    icEvents.interconnectCoAlarm?.on((data) => {
      events.push({ event: 'interconnectCoAlarm', payload: data });
    });
    icEvents.allClear.on((data) => {
      events.push({ event: 'allClear', payload: data });
    });

    await interconnect.setAttribute(SmokeCoAlarm.id, 'interconnectSmokeAlarm', SmokeCoAlarm.AlarmState.Warning);
    expect(interconnect.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.InterconnectSmoke);
    await interconnect.setAttribute(SmokeCoAlarm.id, 'interconnectSmokeAlarm', SmokeCoAlarm.AlarmState.Critical);
    expect(interconnect.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.InterconnectSmoke);
    await interconnect.setAttribute(SmokeCoAlarm.id, 'interconnectSmokeAlarm', SmokeCoAlarm.AlarmState.Normal);
    expect(interconnect.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    await interconnect.setAttribute(SmokeCoAlarm.id, 'interconnectCoAlarm', SmokeCoAlarm.AlarmState.Warning);
    expect(interconnect.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.InterconnectCo);
    await interconnect.setAttribute(SmokeCoAlarm.id, 'interconnectCoAlarm', SmokeCoAlarm.AlarmState.Critical);
    expect(interconnect.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.InterconnectCo);
    await interconnect.setAttribute(SmokeCoAlarm.id, 'interconnectCoAlarm', SmokeCoAlarm.AlarmState.Normal);
    expect(interconnect.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    await interconnect.setAttribute(SmokeCoAlarm.id, 'coState', SmokeCoAlarm.AlarmState.Warning);
    expect(interconnect.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.CoAlarm);
    await interconnect.setAttribute(SmokeCoAlarm.id, 'coState', SmokeCoAlarm.AlarmState.Normal);
    expect(interconnect.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    await interconnect.setAttribute(SmokeCoAlarm.id, 'batteryAlert', SmokeCoAlarm.AlarmState.Critical);
    expect(interconnect.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.BatteryAlert);
    await interconnect.setAttribute(SmokeCoAlarm.id, 'batteryAlert', SmokeCoAlarm.AlarmState.Normal);
    expect(interconnect.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    expect(events).toEqual([
      { event: 'interconnectSmokeAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Warning } },
      { event: 'interconnectSmokeAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Critical } },
      { event: 'allClear', payload: undefined },
      { event: 'interconnectCoAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Warning } },
      { event: 'interconnectCoAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Critical } },
      { event: 'allClear', payload: undefined },
      { event: 'coAlarm', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Warning } },
      { event: 'allClear', payload: undefined },
      { event: 'lowBattery', payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState.Critical } },
      { event: 'allClear', payload: undefined },
    ]);
  });

  test('SelfTestRequest allowed during BatteryAlert, BUSY during SmokeAlarm, and Inoperative/unmounted support', async () => {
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
    expect(await addBridgedDevice(aggregator, device)).toBeTruthy();

    // Explicit Inoperative is preserved at startup when hardwareFaultAlert is true, and cleared when fault clears.
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Inoperative);
    await device.setAttribute(SmokeCoAlarm.id, 'hardwareFaultAlert', false);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);

    // unmounted: true -> false sets Inoperative then Normal with allClear.
    const events: Array<{ event: string; payload: unknown }> = [];
    const devEvents = device.eventsOf(MatterbridgeSmokeCoAlarmServer.with(SmokeCoAlarm.Feature.SmokeAlarm));
    devEvents.selfTestComplete.on((data) => {
      events.push({ event: 'selfTestComplete', payload: data });
    });
    devEvents.allClear.on((data) => {
      events.push({ event: 'allClear', payload: data });
    });

    await device.setAttribute(SmokeCoAlarm.id, 'unmounted', true);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Inoperative);
    await device.setAttribute(SmokeCoAlarm.id, 'unmounted', false);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Normal);
    expect(events).toEqual([{ event: 'allClear', payload: undefined }]);

    // SelfTestRequest is allowed during BatteryAlert and restores BatteryAlert on completion without allClear.
    events.length = 0;
    await device.setAttribute(SmokeCoAlarm.id, 'batteryAlert', SmokeCoAlarm.AlarmState.Warning);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.BatteryAlert);
    // Fake the setTimeout-backed self-test timer so the transient Testing state can be asserted on a slow machine too.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await device.invokeBehaviorCommand(SmokeCoAlarm, 'selfTestRequest');
      expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.Testing);
      await vi.advanceTimersByTimeAsync(MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds * 1000);
      vi.useRealTimers();
      await vi.waitFor(() => {
        expect(device.getAttribute(SmokeCoAlarm.id, 'testInProgress')).toBe(false);
      });
      expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.BatteryAlert);
      await vi.waitFor(() => {
        expect(events).toEqual([{ event: 'selfTestComplete', payload: undefined }]);
      });
    } finally {
      vi.useRealTimers();
    }

    // SelfTestRequest is rejected with BUSY when smokeState is Critical (expressedState === SmokeAlarm).
    await device.setAttribute(SmokeCoAlarm.id, 'smokeState', SmokeCoAlarm.AlarmState.Critical);
    expect(device.getAttribute(SmokeCoAlarm.id, 'expressedState')).toBe(SmokeCoAlarm.ExpressedState.SmokeAlarm);
    await expect(device.invokeBehaviorCommand(SmokeCoAlarm, 'selfTestRequest')).rejects.toMatchObject({ code: Status.Busy });
  });
});
