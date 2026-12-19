/**
 * @file packages/core/buntest/devices/closurePanel.test.ts
 * @description This file contains the tests for the ClosurePanel device.
 * @author Luca Liguori
 */

const NAME = 'ClosurePanel';
const MATTER_PORT = 8023;
const MATTER_CREATE_ONLY = true;

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'bun:test';

import { ClosurePanelTag } from '@matter/node';
import { ClosureControl } from '@matter/types/clusters/closure-control';
import { ClosureDimension } from '@matter/types/clusters/closure-dimension';
import { Status, ThreeLevelAuto } from '@matter/types/globals';
import {
  addDevice,
  aggregator,
  createServerNode,
  createTestEnvironment,
  destroyTestEnvironment,
  flushServerNode,
  server,
  startServerNode,
  stopServerNode,
} from '@matterbridge/test-utils/buntest/matter';
import { loggerErrorSpy, loggerFatalSpy, loggerWarnSpy, setupTest } from '@matterbridge/test-utils/buntest/setup';
import { stringify } from 'node-ansi-logger';

import { Closure } from '../../src/devices/closure.js';
import { createClosureDimensionClusterServer, type ClosureDimensionType, type ClosurePanelOptions } from '../../src/devices/closurePanel.js';
import { closurePanel } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';
import { getSemtag } from '../../src/matterbridgeEndpointHelpers.js';

/**
 * Bun has no vi.advanceTimersByTimeAsync: advance the fake clock 1ms at a time and drain the microtasks
 * between steps, so promise chains started by a timer callback settle before the next timer fires.
 *
 * @param {number} ms The time in milliseconds to advance the fake clock.
 */
async function advanceTimersByTimeAsync(ms: number): Promise<void> {
  for (let elapsed = 0; elapsed <= ms; elapsed++) {
    vi.advanceTimersByTime(elapsed === 0 ? 0 : 1);
    for (let j = 0; j < 10; j++) await Promise.resolve();
  }
}

// Setup the test environment
await setupTest(NAME, false);

describe('Matterbridge ' + NAME, () => {
  let device: MatterbridgeEndpoint;
  let device2: MatterbridgeEndpoint;
  let device3: MatterbridgeEndpoint;
  let device4: MatterbridgeEndpoint;

  const createClosurePanelTestEndpoint = (name: string, serial: string, dimensionType: ClosureDimensionType, options: ClosurePanelOptions = {}): MatterbridgeEndpoint => {
    const endpoint = new MatterbridgeEndpoint([closurePanel], {
      id: `${name.replaceAll(' ', '')}-${serial.replaceAll(' ', '')}`,
      tagList: [getSemtag(dimensionType === 'tilt' ? ClosurePanelTag.Tilt : ClosurePanelTag.Lift)],
    });

    endpoint.createDefaultBasicInformationClusterServer(name, serial, 0xfff1, 'Matterbridge', 0x8000, 'Matterbridge Closure Panel');
    createClosureDimensionClusterServer(endpoint, dimensionType, options);

    return endpoint;
  };

  beforeAll(async () => {
    // Setup the Matter test environment
    await createTestEnvironment();
  });

  beforeEach(() => {
    // Clear all mocks before each test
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
    await createServerNode(MATTER_PORT, closurePanel.code, 0, 0, 0);
    expect(server).toBeDefined();
    expect(aggregator).toBeDefined();
  });

  test('create a closure panel device', () => {
    device = createClosurePanelTestEndpoint('Closure Panel Test Device', 'CP123456', 'lift', { motionLatching: true, speed: true });
    expect(device).toBeDefined();
    expect(device.id).toBe('ClosurePanelTestDevice-CP123456');

    expect(device.hasClusterServer(ClosureDimension.id)).toBeTruthy();
    expect(device.getClusterServerOptions(ClosureDimension.id)).toMatchObject({
      resolution: 100,
      stepValue: 100,
    });
  });

  test('create a closure panel device with default optional features disabled', async () => {
    const basicPanel = createClosurePanelTestEndpoint('Closure Panel Basic Test Device', 'CPBASIC', 'lift');
    expect(await addDevice(server, basicPanel, 0, 0, 0, 0)).toBeTruthy();

    expect(basicPanel.getAttribute(ClosureDimension.id, 'featureMap')).toMatchObject({
      positioning: true,
      motionLatching: false,
      speed: false,
      translation: true,
    });
    expect(basicPanel.getAttribute(ClosureDimension.id, 'currentState')).toEqual({ position: 0 });
    expect(basicPanel.getAttribute(ClosureDimension.id, 'targetState')).toEqual({ position: 0 });
    expect(basicPanel.getAttribute(ClosureDimension.id, 'latchControlModes')).toBeUndefined();

    await basicPanel.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { latch: true, speed: ThreeLevelAuto.High });
    expect(basicPanel.getAttribute(ClosureDimension.id, 'targetState')).toEqual({ position: 0 });

    // oxlint-disable-next-line typescript/no-unsafe-enum-assignment
    await basicPanel.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { speed: 4 as ThreeLevelAuto });
    expect(basicPanel.getAttribute(ClosureDimension.id, 'targetState')).toEqual({ position: 0 });

    await basicPanel.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { position: 5000 });
    expect(basicPanel.getAttribute(ClosureDimension.id, 'targetState')).toEqual({ position: 5000 });
  });

  test('add a closure panel device', async () => {
    expect(await addDevice(server, device, 0, 0, 0, 0)).toBeTruthy();
    expect(device.getAttribute(ClosureDimension.id, 'featureMap')).toMatchObject({
      positioning: true,
      motionLatching: true,
      speed: true,
      translation: true,
    });
  });

  test('invoke closure dimension commands', async () => {
    expect(device.getAttribute(ClosureDimension.id, 'targetState')).toMatchObject({ position: 0, latch: true, speed: ThreeLevelAuto.Auto });
    expect(device.getAttribute(ClosureDimension.id, 'currentState')).toMatchObject({ position: 0, latch: true, speed: ThreeLevelAuto.Auto });
    expect(device.getAttribute(ClosureDimension.id, 'latchControlModes')).toMatchObject({ remoteLatching: true, remoteUnlatching: true });

    await expect(
      // oxlint-disable-next-line typescript/no-unsafe-enum-assignment
      device.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { speed: 4 as ThreeLevelAuto }),
    ).rejects.toMatchObject({ code: Status.ConstraintError });

    // CurrentState.latch is true, so a position change must explicitly request latch: false (Matter 1.6.1 Application Cluster § 5.5.8.1.4).
    await device.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { position: 5000, latch: false });
    expect(device.getAttribute(ClosureDimension.id, 'targetState')).toMatchObject({ position: 5000 });

    // An omitted Latch field retains the previous target's latch value.
    await device.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { speed: ThreeLevelAuto.High });
    expect(device.getAttribute(ClosureDimension.id, 'targetState')).toEqual({ position: 5000, latch: false, speed: ThreeLevelAuto.High });

    await device.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { latch: true, speed: ThreeLevelAuto.Medium });
    expect(device.getAttribute(ClosureDimension.id, 'targetState')).toMatchObject({ speed: ThreeLevelAuto.Medium });

    // An omitted position retains its previous target, while an omitted speed falls back to Auto.
    await device.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { latch: true });
    expect(device.getAttribute(ClosureDimension.id, 'targetState')).toEqual({ position: 5000, latch: true, speed: ThreeLevelAuto.Auto });

    // Direction, NumberOfSteps and Speed are constrained fields (Matter 1.6.1 Application Cluster § 5.5.8.2.1, § 5.5.8.2.2, § 5.5.8.2.3): an out-of-range value
    // gets CONSTRAINT_ERROR (Matter 1.6.1 Core § 8.8.2.3), checked ahead of the latch/mainState InvalidInState checks below.
    await expect(
      device.invokeBehaviorCommand('closureDimension', 'ClosureDimension.step', {
        // oxlint-disable-next-line typescript/no-unsafe-enum-assignment
        direction: 2 as ClosureDimension.StepDirection,
        numberOfSteps: 1,
      }),
    ).rejects.toMatchObject({ code: Status.ConstraintError });

    await expect(
      device.invokeBehaviorCommand('closureDimension', 'ClosureDimension.step', {
        direction: ClosureDimension.StepDirection.Increase,
        numberOfSteps: 0,
      }),
    ).rejects.toMatchObject({ code: Status.ConstraintError });

    await expect(
      device.invokeBehaviorCommand('closureDimension', 'ClosureDimension.step', {
        direction: ClosureDimension.StepDirection.Increase,
        numberOfSteps: 1,
        // oxlint-disable-next-line typescript/no-unsafe-enum-assignment
        speed: 4 as ThreeLevelAuto,
      }),
    ).rejects.toMatchObject({ code: Status.ConstraintError });

    // Step is only allowed while CurrentState is unlatched (Matter 1.6.1 Application Cluster § 5.5.8.2.4) and only updates TargetState,
    // computed from CurrentState.Position (Matter 1.6.1 Application Cluster § 5.5.8.2.4).
    await expect(
      device.invokeBehaviorCommand('closureDimension', 'ClosureDimension.step', {
        direction: ClosureDimension.StepDirection.Increase,
        numberOfSteps: 1,
      }),
    ).rejects.toMatchObject({ code: Status.InvalidInState });

    await device.setAttribute(ClosureDimension.id, 'currentState', { position: 0, latch: false, speed: ThreeLevelAuto.Auto });
    await device.invokeBehaviorCommand('closureDimension', 'ClosureDimension.step', {
      direction: ClosureDimension.StepDirection.Increase,
      numberOfSteps: 2,
    });
    expect(device.getAttribute(ClosureDimension.id, 'targetState')).toEqual({ position: 200, latch: true, speed: ThreeLevelAuto.Auto });

    // Exercise the "decrease" branch + currentState.position path.
    await device.setAttribute(ClosureDimension.id, 'currentState', { position: 200, latch: false, speed: ThreeLevelAuto.Auto });
    await device.invokeBehaviorCommand('closureDimension', 'ClosureDimension.step', {
      direction: ClosureDimension.StepDirection.Decrease,
      numberOfSteps: 1,
    });
    expect(device.getAttribute(ClosureDimension.id, 'targetState')).toMatchObject({ position: 100 });
  });

  test('invoke step clamp branches', async () => {
    device2 = createClosurePanelTestEndpoint('Closure Panel Test Device 2', 'CP654321', 'lift', { resolution: 2, stepValue: 6000 });
    expect(await addDevice(server, device2, 0, 0, 0, 0)).toBeTruthy();

    await device2.setAttribute(ClosureDimension.id, 'currentState', { position: 0 });
    await device2.invokeBehaviorCommand('closureDimension', 'ClosureDimension.step', {
      direction: ClosureDimension.StepDirection.Increase,
      numberOfSteps: 2,
    });
    expect(device2.getAttribute(ClosureDimension.id, 'targetState')).toMatchObject({ position: 10000 });

    await device2.setAttribute(ClosureDimension.id, 'currentState', { position: 10000 });
    await device2.invokeBehaviorCommand('closureDimension', 'ClosureDimension.step', {
      direction: ClosureDimension.StepDirection.Decrease,
      numberOfSteps: 2,
    });
    expect(device2.getAttribute(ClosureDimension.id, 'targetState')).toMatchObject({ position: 0 });
  });

  test('invoke closure dimension fallback branches', async () => {
    device4 = createClosurePanelTestEndpoint('Closure Panel Test Device 4', 'CP456789', 'lift', {
      currentState: { position: null, latch: true, speed: ThreeLevelAuto.Auto },
      targetState: { position: 300, latch: true, speed: ThreeLevelAuto.Auto },
      stepValue: 10,
      motionLatching: true,
      speed: true,
      latchControlModes: { remoteLatching: false, remoteUnlatching: true },
    });
    expect(await addDevice(server, device4, 0, 0, 0, 0)).toBeTruthy();
    expect(device4.getAttribute(ClosureDimension.id, 'featureMap')).toMatchObject({
      positioning: true,
      motionLatching: true,
      speed: true,
      translation: true,
    });
    expect(device4.getAttribute(ClosureDimension.id, 'latchControlModes')).toMatchObject({ remoteLatching: false, remoteUnlatching: true });

    // A null CurrentState.Position is treated as 0 for the Step position calculation.
    await device4.setAttribute(ClosureDimension.id, 'currentState', { position: null, latch: false, speed: ThreeLevelAuto.Auto });
    await device4.invokeBehaviorCommand('closureDimension', 'ClosureDimension.step', {
      direction: ClosureDimension.StepDirection.Increase,
      numberOfSteps: 2,
    });
    // TargetState.Speed remains unchanged since the command's Speed field was omitted.
    expect(device4.getAttribute(ClosureDimension.id, 'targetState')).toMatchObject({ position: 20, speed: ThreeLevelAuto.Auto });

    await device4.setAttribute(ClosureDimension.id, 'currentState', { position: null, latch: true, speed: ThreeLevelAuto.Auto });
    await device4.setAttribute(ClosureDimension.id, 'targetState', null);
    await device4.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { latch: false });
    expect(device4.getAttribute(ClosureDimension.id, 'targetState')).toMatchObject({ latch: false, speed: ThreeLevelAuto.Auto });

    await device4.setAttribute(ClosureDimension.id, 'targetState', null);
    await expect(device4.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { latch: true })).rejects.toMatchObject({
      code: Status.InvalidInState,
    });

    // Exercise the Direction Decrease branch, clamped at 0, a null previous TargetState, and an explicit Speed field.
    await device4.setAttribute(ClosureDimension.id, 'currentState', { position: null, latch: false, speed: ThreeLevelAuto.Auto });
    await device4.setAttribute(ClosureDimension.id, 'targetState', null);
    await device4.invokeBehaviorCommand('closureDimension', 'ClosureDimension.step', {
      direction: ClosureDimension.StepDirection.Decrease,
      numberOfSteps: 1,
      speed: ThreeLevelAuto.Medium,
    });
    expect(device4.getAttribute(ClosureDimension.id, 'targetState')).toEqual({ position: 0, speed: ThreeLevelAuto.Medium });
  });

  test('simulate SetTarget/Step completion via movementDuration', async () => {
    const timedDevice = createClosurePanelTestEndpoint('Closure Panel Timed Test Device', 'CPTIMED', 'lift', { movementDuration: 1000, motionLatching: true, speed: true });
    expect(await addDevice(server, timedDevice, 0, 0, 0, 0)).toBeTruthy();
    await timedDevice.setAttribute(ClosureDimension.id, 'currentState', { position: 0, latch: false, speed: ThreeLevelAuto.Auto });

    // The completion timer is a plain setTimeout under the hood (see closurePanel.ts), so fake timers let this
    // fire deterministically without waiting out the real 1s duration.
    vi.useFakeTimers();
    try {
      await timedDevice.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { position: 5000, latch: false, speed: ThreeLevelAuto.High });
      expect(timedDevice.getAttribute(ClosureDimension.id, 'currentState')).toMatchObject({ position: 0 });

      // A second SetTarget before the first movement completes cancels the pending timer and reschedules.
      await timedDevice.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { position: 7000, latch: false, speed: ThreeLevelAuto.High });
      await advanceTimersByTimeAsync(1000);
      expect(timedDevice.getAttribute(ClosureDimension.id, 'currentState')).toEqual({ position: 7000, latch: false, speed: ThreeLevelAuto.High });

      // Step also schedules the same simulated convergence, driven off the just-converged CurrentState above;
      // an omitted Step Speed field retains the previous target's speed (unlike SetTarget's own default-to-Auto).
      await timedDevice.invokeBehaviorCommand('closureDimension', 'ClosureDimension.step', { direction: ClosureDimension.StepDirection.Increase, numberOfSteps: 1 });
      await advanceTimersByTimeAsync(1000);
      expect(timedDevice.getAttribute(ClosureDimension.id, 'currentState')).toEqual({ position: 7100, latch: false, speed: ThreeLevelAuto.High });
    } finally {
      vi.useRealTimers();
    }
  });

  test('simulate SetTarget completion via movementDuration with default optional features disabled', async () => {
    const timedBasicDevice = createClosurePanelTestEndpoint('Closure Panel Timed Basic Test Device', 'CPTIMEDBASIC', 'lift', { movementDuration: 1000 });
    expect(await addDevice(server, timedBasicDevice, 0, 0, 0, 0)).toBeTruthy();

    vi.useFakeTimers();
    try {
      await timedBasicDevice.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { position: 5000 });
      await advanceTimersByTimeAsync(1000);
      expect(timedBasicDevice.getAttribute(ClosureDimension.id, 'currentState')).toEqual({ position: 5000 });
    } finally {
      vi.useRealTimers();
    }
  });

  test('should enable the movement simulation when MATTERBRIDGE_CHIP_TEST is set', async () => {
    const chipTestDevice = createClosurePanelTestEndpoint('Closure Panel Chip Test Device', 'CPCHIPTEST', 'lift');
    process.env.MATTERBRIDGE_CHIP_TEST = 'true';
    try {
      expect(await addDevice(server, chipTestDevice, 0, 0, 0, 0)).toBeTruthy();
    } finally {
      delete process.env.MATTERBRIDGE_CHIP_TEST;
    }

    // movementDuration is 2000 ms under MATTERBRIDGE_CHIP_TEST (0, i.e. immediate, otherwise).
    vi.useFakeTimers();
    try {
      await chipTestDevice.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { position: 5000 });
      expect(chipTestDevice.getAttribute(ClosureDimension.id, 'currentState')).toEqual({ position: 0 });

      await advanceTimersByTimeAsync(2000);
      expect(chipTestDevice.getAttribute(ClosureDimension.id, 'currentState')).toEqual({ position: 5000 });
    } finally {
      vi.useRealTimers();
    }
  });

  test('reject closure dimension commands while associated closure control is in invalid state', async () => {
    const closure = new Closure('Closure Panel Parent Test Device', 'CPPARENT', { motionLatching: true, speed: true });
    const panel = closure.addPanel('Lift', [getSemtag(ClosurePanelTag.Lift)], 'lift', { motionLatching: true, speed: true });
    expect(await addDevice(server, closure, 0, 0, 0, 0)).toBeTruthy();

    await closure.setAttribute(ClosureControl.id, 'mainState', ClosureControl.MainState.Error);
    await expect(panel.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', { position: 5000, latch: false })).rejects.toMatchObject({
      code: Status.InvalidInState,
    });
    await expect(
      panel.invokeBehaviorCommand('closureDimension', 'ClosureDimension.step', {
        direction: ClosureDimension.StepDirection.Increase,
        numberOfSteps: 1,
      }),
    ).rejects.toMatchObject({ code: Status.InvalidInState });
  });

  test('cover constructor option defaults', async () => {
    device3 = createClosurePanelTestEndpoint('Closure Panel Test Device 3', 'CP345678', 'lift');
    expect(await addDevice(server, device3, 0, 0, 0, 0)).toBeTruthy();
  });

  test('create a tilt closure panel device with default optional features disabled', async () => {
    const tiltPanel = createClosurePanelTestEndpoint('Closure Panel Tilt Default Test Device', 'CPTILTDEFAULT', 'tilt');
    expect(await addDevice(server, tiltPanel, 0, 0, 0, 0)).toBeTruthy();

    expect(tiltPanel.getAttribute(ClosureDimension.id, 'featureMap')).toMatchObject({
      positioning: true,
      rotation: true,
      motionLatching: false,
      speed: false,
    });
  });

  test('create a closure panel device with modulation dimension type', async () => {
    const device5 = createClosurePanelTestEndpoint('Closure Panel Test Device 5', 'CP567890', 'modulation');
    expect(await addDevice(server, device5, 0, 0, 0, 0)).toBeTruthy();
    expect(device5.getAttribute(ClosureDimension.id, 'modulationType')).toBe(ClosureDimension.ModulationType.SlatsOrientation);
  });

  test('create closure panel devices with optional tilt and modulation features', async () => {
    const tiltPanel = createClosurePanelTestEndpoint('Closure Panel Tilt Feature Test Device', 'CPTILTFEATURES', 'tilt', { motionLatching: true, speed: true });
    const modulationPanel = createClosurePanelTestEndpoint('Closure Panel Modulation Feature Test Device', 'CPMODFEATURES', 'modulation', {
      motionLatching: true,
      speed: true,
    });
    expect(await addDevice(server, tiltPanel, 0, 0, 0, 0)).toBeTruthy();
    expect(await addDevice(server, modulationPanel, 0, 0, 0, 0)).toBeTruthy();

    expect(tiltPanel.getAttribute(ClosureDimension.id, 'featureMap')).toMatchObject({
      positioning: true,
      rotation: true,
      motionLatching: true,
      speed: true,
    });
    expect(modulationPanel.getAttribute(ClosureDimension.id, 'featureMap')).toMatchObject({
      positioning: true,
      modulation: true,
      motionLatching: true,
      speed: true,
    });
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
        'closureDimension(0x105).acceptedCommandList(0xfff9)=[ 0, 1 ]',
        'closureDimension(0x105).attributeList(0xfffb)=[ 0, 1, 2, 3, 7, 11, 65528, 65529, 65531, 65532, 65533 ]',
        'closureDimension(0x105).clusterRevision(0xfffd)=1',
        'closureDimension(0x105).currentState(0x0)={ position: 200, latch: false, speed: 0 }',
        'closureDimension(0x105).featureMap(0xfffc)={ positioning: true, motionLatching: true, unit: false, limitation: false, speed: true, translation: true, rotation: false, modulation: false }',
        'closureDimension(0x105).generatedCommandList(0xfff8)=[  ]',
        'closureDimension(0x105).latchControlModes(0xb)={ remoteLatching: true, remoteUnlatching: true }',
        'closureDimension(0x105).resolution(0x2)=100',
        'closureDimension(0x105).stepValue(0x3)=100',
        'closureDimension(0x105).targetState(0x1)={ position: 100, latch: true, speed: 0 }',
        'closureDimension(0x105).translationDirection(0x7)=0',
        'descriptor(0x1d).acceptedCommandList(0xfff9)=[  ]',
        'descriptor(0x1d).attributeList(0xfffb)=[ 0, 1, 2, 3, 4, 65528, 65529, 65531, 65532, 65533 ]',
        'descriptor(0x1d).clientList(0x2)=[  ]',
        'descriptor(0x1d).clusterRevision(0xfffd)=3',
        'descriptor(0x1d).deviceTypeList(0x0)=[ { deviceType: 561, revision: 1 } ]',
        'descriptor(0x1d).featureMap(0xfffc)={ tagList: true }',
        'descriptor(0x1d).generatedCommandList(0xfff8)=[  ]',
        'descriptor(0x1d).partsList(0x3)=[  ]',
        'descriptor(0x1d).serverList(0x1)=[ 29, 261 ]',
        'descriptor(0x1d).tagList(0x4)=[ { mfgCode: null, namespaceId: 69, tag: 0, label: undefined } ]',
      ].toSorted(),
    );
  });

  test('should emit completed ClosureDimension commands after awaited plugin forwarding', async () => {
    const observed = createClosurePanelTestEndpoint('Panel Observable', 'CP-OBS', 'lift');
    await addDevice(server, observed, 0, 0, 0, 0);
    const order: string[] = [];
    const requests: unknown[] = [];
    for (const command of ['setTarget', 'step'] as const) {
      observed.addCommandHandler(`ClosureDimension.${command}`, async (data) => {
        expect(data.endpoint).toBe(observed);
        expect(data.context).toBeDefined();
        await Promise.resolve();
        order.push(`forwarded:${command}`);
      });
      observed.subscribeCommand(ClosureDimension, command, (data) => {
        expect(data.context).toBeDefined();
        requests.push(data.request);
        order.push(`emitted:${command}`);
      });
    }
    const request = { position: 3000 };
    const step = { direction: ClosureDimension.StepDirection.Increase, numberOfSteps: 2 };
    await observed.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', request);
    expect(observed.getAttribute(ClosureDimension.id, 'targetState')).toEqual({ position: 3000 });
    await observed.invokeBehaviorCommand('closureDimension', 'ClosureDimension.step', step);
    expect(observed.getAttribute(ClosureDimension.id, 'targetState')).toEqual({ position: 200 });
    expect(requests).toEqual([request, step]);
    expect(order).toEqual(['forwarded:setTarget', 'emitted:setTarget', 'forwarded:step', 'emitted:step']);
    order.length = 0;
    await expect(observed.invokeBehaviorCommand('closureDimension', 'ClosureDimension.setTarget', {})).rejects.toMatchObject({
      code: Status.InvalidCommand,
      message: `MatterbridgeClosureDimensionServer.setTarget: requires at least one of position, latch, or speed to be present (endpoint ${observed.maybeId}.${observed.maybeNumber}) (code ${Status.InvalidCommand})`,
    });
    expect(order).toEqual(['forwarded:setTarget']);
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
