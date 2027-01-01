/**
 * @file packages/core/src/behaviors/smokeCoAlarmServer.ts
 * @description This file contains the MatterbridgeSmokeCoAlarmServer class of Matterbridge.
 * @author Luca Liguori
 * @created 2026-03-28
 * @version 1.0.0
 * @license Apache-2.0
 *
 * Copyright 2026, 2027, 2028 Luca Liguori.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/* oxlint-disable typescript/no-namespace */
/* oxlint-disable typescript/no-unsafe-type-assertion */

import { type MaybePromise, type Observable, Seconds, Time, type Timer } from '@matter/general';
import { SmokeCoAlarmServer } from '@matter/node/behaviors/smoke-co-alarm';
import { SmokeCoAlarm } from '@matter/types/clusters/smoke-co-alarm';
import { StatusResponseError } from '@matter/types/common';
import { Status } from '@matter/types/globals';

import type { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import type { ClusterAttributeValues } from '../matterbridgeEndpointCommandHandler.js';
import { MatterbridgeServer } from './matterbridgeServer.js';

/**
 * Smoke/CO Alarm server that forwards self-test commands to the Matterbridge command handler.
 */
export class MatterbridgeSmokeCoAlarmServer extends SmokeCoAlarmServer.with(SmokeCoAlarm.Feature.SmokeAlarm, SmokeCoAlarm.Feature.CoAlarm) {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;

  declare protected internal: MatterbridgeSmokeCoAlarmServer.Internal;

  /**
   * Duration in seconds before a locally accepted self-test completes.
   */
  static selfTestDurationSeconds = 5;

  /**
   * Computes the highest-priority ExpressedState from the active SmokeCOAlarm condition attributes (Matter 1.6.1 Application Cluster § 2.11.6.1).
   *
   * @param {object} state - The current or pending SmokeCOAlarm attribute values.
   * @param {SmokeCoAlarm.AlarmState} [state.smokeState] - The SmokeState attribute value.
   * @param {SmokeCoAlarm.AlarmState} [state.coState] - The COState attribute value.
   * @param {SmokeCoAlarm.AlarmState} [state.interconnectSmokeAlarm] - The InterconnectSmokeAlarm attribute value.
   * @param {SmokeCoAlarm.AlarmState} [state.interconnectCoAlarm] - The InterconnectCOAlarm attribute value.
   * @param {boolean} [state.testInProgress] - The TestInProgress attribute value.
   * @param {boolean} [state.unmounted] - The Unmounted attribute value.
   * @param {boolean} [state.hardwareFaultAlert] - The HardwareFaultAlert attribute value.
   * @param {SmokeCoAlarm.EndOfService} [state.endOfServiceAlert] - The EndOfServiceAlert attribute value.
   * @param {SmokeCoAlarm.AlarmState} [state.batteryAlert] - The BatteryAlert attribute value.
   * @param {boolean} [state.inoperative] - Whether the sensor cannot operate because of a hardware fault or a critical battery.
   * @returns {SmokeCoAlarm.ExpressedState} The highest-priority ExpressedState.
   */
  static getExpressedState(state: {
    smokeState?: SmokeCoAlarm.AlarmState;
    coState?: SmokeCoAlarm.AlarmState;
    interconnectSmokeAlarm?: SmokeCoAlarm.AlarmState;
    interconnectCoAlarm?: SmokeCoAlarm.AlarmState;
    testInProgress?: boolean;
    unmounted?: boolean;
    hardwareFaultAlert?: boolean;
    endOfServiceAlert?: SmokeCoAlarm.EndOfService;
    batteryAlert?: SmokeCoAlarm.AlarmState;
    inoperative?: boolean;
  }): SmokeCoAlarm.ExpressedState {
    if (state.smokeState !== undefined && state.smokeState !== SmokeCoAlarm.AlarmState.Normal) return SmokeCoAlarm.ExpressedState.SmokeAlarm;
    if (state.coState !== undefined && state.coState !== SmokeCoAlarm.AlarmState.Normal) return SmokeCoAlarm.ExpressedState.CoAlarm;
    if (state.interconnectSmokeAlarm !== undefined && state.interconnectSmokeAlarm !== SmokeCoAlarm.AlarmState.Normal) {
      return SmokeCoAlarm.ExpressedState.InterconnectSmoke;
    }
    if (state.interconnectCoAlarm !== undefined && state.interconnectCoAlarm !== SmokeCoAlarm.AlarmState.Normal) {
      return SmokeCoAlarm.ExpressedState.InterconnectCo;
    }
    if (state.testInProgress === true) return SmokeCoAlarm.ExpressedState.Testing;
    if (state.unmounted === true || state.inoperative === true) return SmokeCoAlarm.ExpressedState.Inoperative;
    if (state.hardwareFaultAlert === true) return SmokeCoAlarm.ExpressedState.HardwareFault;
    if (state.endOfServiceAlert === SmokeCoAlarm.EndOfService.Expired) return SmokeCoAlarm.ExpressedState.EndOfService;
    if (state.batteryAlert !== undefined && state.batteryAlert !== SmokeCoAlarm.AlarmState.Normal) return SmokeCoAlarm.ExpressedState.BatteryAlert;
    return SmokeCoAlarm.ExpressedState.Normal;
  }

  /**
   * Synchronizes ExpressedState from the initial state and registers reactors to maintain ExpressedState and emit SmokeCOAlarm events.
   *
   * @returns {MaybePromise} The result of the base class initialization.
   */
  override initialize(): MaybePromise {
    const result = super.initialize();
    this.#syncExpressedState();

    const events = this.events as unknown as {
      smokeState$Changing?: Observable<[SmokeCoAlarm.AlarmState, SmokeCoAlarm.AlarmState]>;
      coState$Changing?: Observable<[SmokeCoAlarm.AlarmState, SmokeCoAlarm.AlarmState]>;
      interconnectSmokeAlarm$Changing?: Observable<[SmokeCoAlarm.AlarmState, SmokeCoAlarm.AlarmState]>;
      interconnectCoAlarm$Changing?: Observable<[SmokeCoAlarm.AlarmState, SmokeCoAlarm.AlarmState]>;
      unmounted$Changing?: Observable<[boolean, boolean]>;
      smokeState$Changed?: Observable<[SmokeCoAlarm.AlarmState, SmokeCoAlarm.AlarmState]>;
      coState$Changed?: Observable<[SmokeCoAlarm.AlarmState, SmokeCoAlarm.AlarmState]>;
      deviceMuted$Changed?: Observable<[SmokeCoAlarm.MuteState, SmokeCoAlarm.MuteState]>;
      interconnectSmokeAlarm$Changed?: Observable<[SmokeCoAlarm.AlarmState, SmokeCoAlarm.AlarmState]>;
      interconnectCoAlarm$Changed?: Observable<[SmokeCoAlarm.AlarmState, SmokeCoAlarm.AlarmState]>;
      smokeAlarm?: { emit: (payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState }, context: unknown) => void };
      coAlarm?: { emit: (payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState }, context: unknown) => void };
      alarmMuted?: { emit: (payload: undefined, context: unknown) => void };
      muteEnded?: { emit: (payload: undefined, context: unknown) => void };
      interconnectSmokeAlarm?: { emit: (payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState }, context: unknown) => void };
      interconnectCoAlarm?: { emit: (payload: { alarmSeverityLevel: SmokeCoAlarm.AlarmState }, context: unknown) => void };
    };

    // Keep ExpressedState in sync inside the same transaction whenever any condition attribute changes.
    this.maybeReactTo(events.smokeState$Changing, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      this.#syncExpressedState({ smokeState: value });
    });
    this.maybeReactTo(events.coState$Changing, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      this.#syncExpressedState({ coState: value });
    });
    this.maybeReactTo(events.interconnectSmokeAlarm$Changing, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      this.#syncExpressedState({ interconnectSmokeAlarm: value });
    });
    this.maybeReactTo(events.interconnectCoAlarm$Changing, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      this.#syncExpressedState({ interconnectCoAlarm: value });
    });
    this.reactTo(this.events.testInProgress$Changing, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      this.#syncExpressedState({ testInProgress: value });
    });
    this.maybeReactTo(events.unmounted$Changing, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      this.#syncExpressedState({ unmounted: value });
    });
    this.reactTo(this.events.hardwareFaultAlert$Changing, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      this.#syncExpressedState({ hardwareFaultAlert: value });
    });
    this.reactTo(this.events.endOfServiceAlert$Changing, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      this.#syncExpressedState({ endOfServiceAlert: value });
    });
    this.reactTo(this.events.batteryAlert$Changing, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      this.#syncExpressedState({ batteryAlert: value });
    });

    // Emit SmokeCOAlarm events post-commit when attributes change (Matter 1.6.1 Application Cluster § 2.11.8).
    this.maybeReactTo(events.smokeState$Changed, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      if (value === SmokeCoAlarm.AlarmState.Warning || value === SmokeCoAlarm.AlarmState.Critical) {
        (this.events as unknown as typeof events).smokeAlarm?.emit({ alarmSeverityLevel: value }, this.context);
      }
    });
    this.maybeReactTo(events.coState$Changed, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      if (value === SmokeCoAlarm.AlarmState.Warning || value === SmokeCoAlarm.AlarmState.Critical) {
        (this.events as unknown as typeof events).coAlarm?.emit({ alarmSeverityLevel: value }, this.context);
      }
    });
    this.reactTo(this.events.batteryAlert$Changed, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      if (value === SmokeCoAlarm.AlarmState.Warning || value === SmokeCoAlarm.AlarmState.Critical) {
        this.events.lowBattery.emit({ alarmSeverityLevel: value }, this.context);
      }
    });
    this.reactTo(this.events.hardwareFaultAlert$Changed, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      if (value) {
        this.events.hardwareFault.emit(undefined, this.context);
      }
    });
    this.reactTo(this.events.endOfServiceAlert$Changed, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      if (value === SmokeCoAlarm.EndOfService.Expired) {
        this.events.endOfService.emit(undefined, this.context);
      }
    });
    this.reactTo(this.events.testInProgress$Changed, function (this: MatterbridgeSmokeCoAlarmServer, value, oldValue) {
      if (oldValue && !value) {
        this.events.selfTestComplete.emit(undefined, this.context);
      }
    });
    this.maybeReactTo(events.deviceMuted$Changed, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      if (value === SmokeCoAlarm.MuteState.Muted) {
        (this.events as unknown as typeof events).alarmMuted?.emit(undefined, this.context);
      } else {
        (this.events as unknown as typeof events).muteEnded?.emit(undefined, this.context);
      }
    });
    this.maybeReactTo(events.interconnectSmokeAlarm$Changed, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      if (value === SmokeCoAlarm.AlarmState.Warning || value === SmokeCoAlarm.AlarmState.Critical) {
        (this.events as unknown as typeof events).interconnectSmokeAlarm?.emit({ alarmSeverityLevel: value }, this.context);
      }
    });
    this.maybeReactTo(events.interconnectCoAlarm$Changed, function (this: MatterbridgeSmokeCoAlarmServer, value) {
      if (value === SmokeCoAlarm.AlarmState.Warning || value === SmokeCoAlarm.AlarmState.Critical) {
        (this.events as unknown as typeof events).interconnectCoAlarm?.emit({ alarmSeverityLevel: value }, this.context);
      }
    });
    this.reactTo(this.events.expressedState$Changed, function (this: MatterbridgeSmokeCoAlarmServer, value, oldValue) {
      if (oldValue !== SmokeCoAlarm.ExpressedState.Normal && value === SmokeCoAlarm.ExpressedState.Normal) {
        this.events.allClear.emit(undefined, this.context);
      }
    });

    return result;
  }

  /**
   * Recomputes and updates ExpressedState from the current state plus any pending attribute override.
   * An Inoperative state not written by this method is latched, so it is restored after a self-test or an alarm, until the hardware fault and the critical battery clear.
   *
   * @param {object} [override] - Pending attribute value(s) from a $Changing handler.
   */
  #syncExpressedState(
    override: {
      smokeState?: SmokeCoAlarm.AlarmState;
      coState?: SmokeCoAlarm.AlarmState;
      interconnectSmokeAlarm?: SmokeCoAlarm.AlarmState;
      interconnectCoAlarm?: SmokeCoAlarm.AlarmState;
      testInProgress?: boolean;
      unmounted?: boolean;
      hardwareFaultAlert?: boolean;
      endOfServiceAlert?: SmokeCoAlarm.EndOfService;
      batteryAlert?: SmokeCoAlarm.AlarmState;
    } = {},
  ): void {
    const state = this.state as Partial<{
      smokeState: SmokeCoAlarm.AlarmState;
      coState: SmokeCoAlarm.AlarmState;
      interconnectSmokeAlarm: SmokeCoAlarm.AlarmState;
      interconnectCoAlarm: SmokeCoAlarm.AlarmState;
      testInProgress: boolean;
      unmounted: boolean;
      hardwareFaultAlert: boolean;
      endOfServiceAlert: SmokeCoAlarm.EndOfService;
      batteryAlert: SmokeCoAlarm.AlarmState;
    }>;
    const hardwareFaultAlert = override.hardwareFaultAlert ?? this.state.hardwareFaultAlert;
    const batteryAlert = override.batteryAlert ?? this.state.batteryAlert;
    // Matter 1.6.1 Application Cluster § 2.11.6.4 (and similarly § 2.11.6.7): "If the sensor cannot operate in the set state, the ExpressedState attribute SHALL be set to Inoperative."
    // An Inoperative value that differs from the last synchronized one is explicit (initial state or external write) and not derived from Unmounted.
    if (this.state.expressedState === SmokeCoAlarm.ExpressedState.Inoperative && this.internal.syncedExpressedState !== SmokeCoAlarm.ExpressedState.Inoperative) {
      this.internal.inoperative = true;
    }
    if (!hardwareFaultAlert && batteryAlert !== SmokeCoAlarm.AlarmState.Critical) this.internal.inoperative = false;
    const nextExpressedState = MatterbridgeSmokeCoAlarmServer.getExpressedState({
      smokeState: override.smokeState ?? state.smokeState,
      coState: override.coState ?? state.coState,
      interconnectSmokeAlarm: override.interconnectSmokeAlarm ?? state.interconnectSmokeAlarm,
      interconnectCoAlarm: override.interconnectCoAlarm ?? state.interconnectCoAlarm,
      testInProgress: override.testInProgress ?? this.state.testInProgress,
      unmounted: override.unmounted ?? state.unmounted,
      hardwareFaultAlert,
      endOfServiceAlert: override.endOfServiceAlert ?? this.state.endOfServiceAlert,
      batteryAlert,
      inoperative: this.internal.inoperative,
    });
    this.internal.syncedExpressedState = nextExpressedState;
    if (this.state.expressedState !== nextExpressedState) {
      // Matter 1.6.1 Application Cluster § 2.11.6.1: ExpressedState "When multiple alarm conditions are being reflected in the server, this attribute SHALL indicate the condition with the highest priority."
      this.state.expressedState = nextExpressedState;
    }
  }

  /**
   * Handles the SelfTestRequest command.
   */
  override async selfTestRequest(): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeSmokeCoAlarmServer: testing SmokeCOAlarm (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('SmokeCoAlarm.selfTestRequest', {
      command: 'selfTestRequest',
      request: {},
      cluster: SmokeCoAlarmServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof SmokeCoAlarm)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    // Matter 1.6.1 Application Cluster § 2.11.7.1: "When the value of the ExpressedState attribute is any of SmokeAlarm, COAlarm, Testing, InterconnectSmoke, InterconnectCO, the device SHALL NOT execute the self-test, and SHALL return status code BUSY."
    const busyStates = [
      SmokeCoAlarm.ExpressedState.SmokeAlarm,
      SmokeCoAlarm.ExpressedState.CoAlarm,
      SmokeCoAlarm.ExpressedState.Testing,
      SmokeCoAlarm.ExpressedState.InterconnectSmoke,
      SmokeCoAlarm.ExpressedState.InterconnectCo,
    ];
    // Matter 1.6.1 Application Cluster § 2.11.7.1: "Only one SelfTestRequest may be processed at a time. When the value of the ExpressedState attribute is any of SmokeAlarm, COAlarm, Testing, InterconnectSmoke, InterconnectCO, the device SHALL NOT execute the self-test, and SHALL return status code BUSY."
    if (this.state.testInProgress || busyStates.includes(this.state.expressedState)) {
      throw new StatusResponseError(`MatterbridgeSmokeCoAlarmServer: self-test is busy (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`, Status.Busy);
    }
    // Matter 1.6.1 Application Cluster § 2.11.7.1: Set TestInProgress to true and ExpressedState to Testing on successful acceptance.
    this.state.testInProgress = true;
    // Synchronizing, instead of writing Testing, latches an explicit Inoperative state before it is replaced.
    this.#syncExpressedState();
    // Matter 1.6.1 Application Cluster § 2.11.7.1: Upon completion of the self-test procedure the server updates TestInProgress and ExpressedState and generates SelfTestComplete.
    this.#scheduleSelfTestComplete();
    device.log.debug(`MatterbridgeSmokeCoAlarmServer: selfTestRequest called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    this.endpoint.emitCommand(SmokeCoAlarm, 'selfTestRequest', {}, this.context);
  }

  /**
   * Stops the self-test completion timer.
   */
  #stopSelfTestTimer(): void {
    this.internal.selfTestTimer?.stop();
    this.internal.selfTestTimer = undefined;
  }

  /**
   * Schedules the self-test completion using the Matter timer abstraction.
   */
  #scheduleSelfTestComplete(): void {
    this.#stopSelfTestTimer();
    this.internal.selfTestTimer = Time.getTimer(
      'SmokeCOAlarm self-test complete',
      Seconds(MatterbridgeSmokeCoAlarmServer.selfTestDurationSeconds),
      // oxlint-disable-next-line typescript/unbound-method
      this.callback(this.#completeSelfTest, { lock: true }),
    ).start();
  }

  /**
   * Completes a locally accepted self-test. ExpressedState and the SelfTestComplete/AllClear events are updated by the attribute reactors.
   */
  #completeSelfTest(): void {
    this.internal.selfTestTimer = undefined;
    // The TestInProgress reactors generate SelfTestComplete and update ExpressedState.
    // Matter 1.6.1 Application Cluster § 2.11.7.1: "Upon completion of the self test procedure, the SelfTestComplete event SHALL be generated, the TestInProgress attribute SHALL be set to False and ExpressedState attribute SHALL be updated to reflect the current state of the server."
    this.state.testInProgress = false;
  }

  /**
   * Stops timers when the server is disposed.
   */
  override async [Symbol.asyncDispose](): Promise<void> {
    this.#stopSelfTestTimer();
    await super[Symbol.asyncDispose]?.();
  }
}

export namespace MatterbridgeSmokeCoAlarmServer {
  /**
   * Internal state for MatterbridgeSmokeCoAlarmServer.
   */
  export class Internal {
    /**
     * Timer used to complete a locally accepted self-test.
     */
    selfTestTimer?: Timer;

    /**
     * Whether an explicit Inoperative state is latched, until the hardware fault and the critical battery clear.
     */
    inoperative = false;

    /**
     * Last ExpressedState computed by the server, used to tell an explicit Inoperative state from one derived from Unmounted.
     */
    syncedExpressedState?: SmokeCoAlarm.ExpressedState;
  }
  // The class is already defined, so the compiler-generated namespace fallback (`Foo || (Foo = {})`) is unreachable.
  /* v8 ignore next 1 */
}
