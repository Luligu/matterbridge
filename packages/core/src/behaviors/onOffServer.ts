/**
 * @file packages/core/src/behaviors/onOffServer.ts
 * @description This file contains the MatterbridgeOnOffServer class of Matterbridge.
 * @author Luca Liguori
 * @created 2026-03-28
 * @version 1.2.1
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

import type { MaybePromise } from '@matter/general';
import { LevelControlServer } from '@matter/node/behaviors/level-control';
import { OnOffServer } from '@matter/node/behaviors/on-off';
import { AggregatorEndpoint } from '@matter/node/endpoints/aggregator';
import { OnOff } from '@matter/types/clusters/on-off';

import type { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import { isSoftwareUpdateBoot, MatterbridgeServer } from './matterbridgeServer.js';

/**
 * OnOff server that forwards On/Off commands to the Matterbridge command handler.
 *
 * Extends `OnOffServer.with(OnOff.Feature.Lighting)` so the Lighting-feature commands (offWithEffect,
 * onWithRecallGlobalScene, onWithTimedOff) are visible for overriding.
 *
 * On/Off Cluster (0x0006) commands (Matter 1.6.1):
 *
 * With Lighting, matter.js creates 100 ms timers on demand for OnTime and OffWaitTime. A one-shot timer
 * can delay a scene change. In production, handlers run before command processing and nested commands
 * emit their observables first. MATTERBRIDGE_CHIP_TEST bypasses plugin handlers and observables.
 * - Toggle: handlers 'toggle', then 'on' or 'off'; observables 'on' or 'off', then 'toggle'.
 * - OnWithTimedOff: handlers 'onWithTimedOff', then 'on'; observables 'on', then 'onWithTimedOff'. When discarded or when it only
 *   lowers offWaitTime (see below), only the 'onWithTimedOff' handler runs.
 * - onTime countdown expiry: 'off', with a local context (context.fabric === undefined).
 * - OffWithEffect: handlers 'offWithEffect', then 'off'; observables 'off', then 'offWithEffect'.
 * - OnWithRecallGlobalScene runs only its handler when GlobalSceneControl is true. Otherwise, applying the
 *   scene can call on() or off() if the stored state differs. matter.js 0.18.2 then always calls on() before
 *   emitting onWithRecallGlobalScene, even if the scene just turned the device off.
 * - Scene recall calls on() or off() only for a state change, after any scene transition delay.
 *
 * Plugins forwarding on/off changes can subscribe to 'on' and 'off'. Keep the local timer-expiry 'off'
 * and allow for repeated calls during global scene recall. OnTime and OffWaitTime can change every 100 ms.
 * For LevelControl WithOnOff changes, forward the level command itself. Matterbridge suppresses the nested
 * OnOff handlers and observables while retaining the base server's scene and timer behavior.
 *
 * - Off (0x00) [M]:
 *     request: {}
 *     skipped if: never
 *
 * - On (0x01) [!OFFONLY]:
 *     request: {}
 *     skipped if: never (UNSUPPORTED_COMMAND if OFFONLY feature is set)
 *
 * - Toggle (0x02) [!OFFONLY]:
 *     request: {}
 *     skipped if: never (UNSUPPORTED_COMMAND if OFFONLY feature is set)
 *
 * - OffWithEffect (0x40) [LT]:
 *     request: OnOff.OffWithEffectRequest {
 *       effectIdentifier: OnOff.EffectIdentifier (0 = DelayedAllOff, 1 = DyingLight),
 *       effectVariant: number (DelayedAllOff: 0 = DelayedOffFastFade, 1 = NoFade, 2 = DelayedOffSlowFade; DyingLight: 0 = DyingLightFadeOff),
 *     }
 *     skipped if: never (global scene store is skipped when state.globalSceneControl is false, but Off still runs)
 *
 * - OnWithRecallGlobalScene (0x41) [LT]:
 *     request: {}
 *     skipped if: state.globalSceneControl is true
 *
 * - OnWithTimedOff (0x42) [LT]:
 *     request: OnOff.OnWithTimedOffRequest {
 *       onOffControl: { acceptOnlyWhenOn?: boolean },
 *       onTime: number (uint16, 0..0xFFFE, 1/10 s),
 *       offWaitTime: number (uint16, 0..0xFFFE, 1/10 s),
 *     }
 *     skipped if: request.onOffControl.acceptOnlyWhenOn is true and state.onOff is false
 *     partially applied if: state.offWaitTime > 0 and state.onOff is false (does not turn On; only updates state.offWaitTime = min(state.offWaitTime, request.offWaitTime))
 */
export class MatterbridgeOnOffServer extends OnOffServer.with(OnOff.Feature.Lighting) {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;

  /**
   * Applies StartUpOnOff to bridged Lighting endpoints on restart.
   *
   * On power-up, StartUpOnOff selects Off, On, Toggle or the previous state (null). OTA reboots preserve the
   * previous state (Matter 1.6.1 Application Cluster § 1.5.6.6). Matterbridge also applies this setting on a
   * program restart, which counts as a restart for persistence (Matter 1.6.1 Core § 7.12.1).
   * The factory defaults to null. A plugin or controller can supply a different value.
   *
   * matter.js 0.18.2 applies StartUpOnOff outside aggregators. Matterbridge handles only endpoints under
   * an aggregator so Toggle runs exactly once in either topology (OO.S.A4003, Test_TC_OO_2_4).
   *
   * @returns {MaybePromise} The result of the base class initialization.
   */
  override initialize(): MaybePromise {
    const result = super.initialize();
    // Matter 1.6.1 Application Cluster § 1.5.6.6: Preserve OnOff after OTA. On other starts, handle only the endpoints skipped by matter.js.
    if (this.features.lighting && this.endpoint.ownerOfType(AggregatorEndpoint) && !isSoftwareUpdateBoot(this.env)) {
      const startUpOnOff = this.state.startUpOnOff ?? null;
      if (startUpOnOff !== null) {
        const currentOnOff = this.state.onOff;
        const targetOnOff = startUpOnOff === OnOff.StartUpOnOff.Toggle ? !currentOnOff : startUpOnOff === OnOff.StartUpOnOff.On;
        // Matter 1.6.1 Application Cluster § 1.5.6.6: On power-up, reflect the StartUpOnOff behavior in the OnOff attribute (Off, On, or Toggle of the previous value).
        if (targetOnOff !== currentOnOff) this.state.onOff = targetOnOff;
      }
    }
    return result;
  }

  /**
   * Forwards On requests to the Matterbridge command handler.
   *
   * The On command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @remarks
   * For a WithOnOff target above MinLevel, matter.js 0.18.2 turns an off device on before changing the level
   * (Matter 1.6.1 Application Cluster § 1.6.7.6, § 1.6.4.1.4). The base server sets GlobalSceneControl and
   * clears OffWaitTime when OnTime is zero. Matterbridge suppresses the nested OnOff.on handler and observable.
   */
  override async on(): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.5.7.2.1: "on receipt of the On command, a server SHALL set the OnOff attribute to TRUE." "Additionally, when the OnTime and OffWaitTime attributes are both supported, if the value of the OnTime attribute is equal to 0, the server SHALL set the OffWaitTime attribute to 0."
      await super.on();
      return;
    }
    if (this.#calledByLevelCommand()) {
      // Matter 1.6.1 Application Cluster § 1.5.7.2.1, § 1.5.6.3: Apply On and its timer and scene effects without forwarding a second plugin command.
      await super.on();
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeOnOffServer: switching device on (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('OnOff.on', {
      command: 'on',
      request: {},
      cluster: OnOffServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeOnOffServer: on called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // Matter 1.6.1 Application Cluster § 1.5.7.2.1: "on receipt of the On command, a server SHALL set the OnOff attribute to TRUE." "Additionally, when the OnTime and OffWaitTime attributes are both supported, if the value of the OnTime attribute is equal to 0, the server SHALL set the OffWaitTime attribute to 0."
    await super.on();
    this.endpoint.emitCommand(OnOff, 'on', {}, this.context);
  }

  /**
   * Forwards Off requests to the Matterbridge command handler.
   *
   * The Off command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @remarks
   * When a WithOnOff command reaches MinLevel, matter.js 0.18.2 turns an on device off at commit
   * (Matter 1.6.1 Application Cluster § 1.6.7.6). The base server clears OnTime and can start the OffWaitTime
   * countdown. Matterbridge suppresses the nested OnOff.off handler and observable.
   */
  override async off(): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.5.7.1.1: "On receipt of the Off command, a server SHALL set the OnOff attribute to FALSE." "Additionally, when the OnTime attribute is supported, the server SHALL set the OnTime attribute to 0."
      await super.off();
      return;
    }
    if (this.#calledByLevelCommand()) {
      // Matter 1.6.1 Application Cluster § 1.5.7.1.1: Apply Off and clear OnTime without forwarding a second plugin command.
      await super.off();
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeOnOffServer: switching device off (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('OnOff.off', {
      command: 'off',
      request: {},
      cluster: OnOffServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeOnOffServer: off called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // Matter 1.6.1 Application Cluster § 1.5.7.1.1: "On receipt of the Off command, a server SHALL set the OnOff attribute to FALSE." "Additionally, when the OnTime attribute is supported, the server SHALL set the OnTime attribute to 0."
    await super.off();
    this.endpoint.emitCommand(OnOff, 'off', {}, this.context);
  }

  /**
   * Forwards Toggle requests to the Matterbridge command handler.
   *
   * The Toggle command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   */
  override async toggle(): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.5.7.3.1: "on receipt of the Toggle command, if the value of the OnOff attribute is equal to FALSE, the server SHALL set the OnOff attribute to TRUE, otherwise, the server SHALL set the OnOff attribute to FALSE."
      await super.toggle();
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeOnOffServer: toggling device on/off (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('OnOff.toggle', {
      command: 'toggle',
      request: {},
      cluster: OnOffServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeOnOffServer: toggle called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // Matter 1.6.1 Application Cluster § 1.5.7.3.1: "on receipt of the Toggle command, if the value of the OnOff attribute is equal to FALSE, the server SHALL set the OnOff attribute to TRUE, otherwise, the server SHALL set the OnOff attribute to FALSE."
    await super.toggle();
    this.endpoint.emitCommand(OnOff, 'toggle', {}, this.context);
  }

  /**
   * Forwards OffWithEffect requests to the Matterbridge command handler.
   *
   * The offWithEffect observable follows the nested off observable. Even when GlobalSceneControl is false,
   * matter.js 0.18.2 calls off() and clears OnTime, although only OnOff should change in that case
   * (Matter 1.6.1 Application Cluster § 1.5.7.4.3).
   *
   * @param {OnOff.OffWithEffectRequest} request - Off-with-effect request payload.
   */
  override async offWithEffect(request: OnOff.OffWithEffectRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.5.7.4.3: "If the GlobalSceneControl attribute is equal to TRUE, the server SHALL store its settings in its global scene then set the GlobalSceneControl attribute to FALSE, then set the OnOff attribute to FALSE and if the OnTime attribute is supported set the OnTime attribute to 0." "If the GlobalSceneControl attribute is equal to FALSE, the server SHALL only set the OnOff attribute to FALSE."
      await super.offWithEffect(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeOnOffServer: switching device off with effect ${request.effectIdentifier} and variant ${request.effectVariant} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('OnOff.offWithEffect', {
      command: 'offWithEffect',
      request,
      cluster: OnOffServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeOnOffServer: offWithEffect called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // Matter 1.6.1 Application Cluster § 1.5.7.4.3: "If the GlobalSceneControl attribute is equal to TRUE, the server SHALL store its settings in its global scene then set the GlobalSceneControl attribute to FALSE, then set the OnOff attribute to FALSE and if the OnTime attribute is supported set the OnTime attribute to 0." "If the GlobalSceneControl attribute is equal to FALSE, the server SHALL only set the OnOff attribute to FALSE."
    await super.offWithEffect(request);
    this.endpoint.emitCommand(OnOff, 'offWithEffect', request, this.context);
  }

  /**
   * Forwards OnWithRecallGlobalScene requests to the Matterbridge command handler.
   *
   * The onWithRecallGlobalScene observable follows the nested commands and is omitted for a discarded request.
   */
  override async onWithRecallGlobalScene(): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.5.7.5.1: "if the GlobalSceneControl attribute is equal to TRUE, the server SHALL discard the command." Otherwise the global scene is recalled and "The OnOff server SHALL then set the GlobalSceneControl attribute to TRUE."
      await super.onWithRecallGlobalScene();
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeOnOffServer: switching device on with recall global scene (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('OnOff.onWithRecallGlobalScene', {
      command: 'onWithRecallGlobalScene',
      request: {},
      cluster: OnOffServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeOnOffServer: onWithRecallGlobalScene called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // matter.js returns silently when it discards the command, so read its condition right before super: GlobalSceneControl TRUE.
    const executes = !this.state.globalSceneControl;
    // Matter 1.6.1 Application Cluster § 1.5.7.5.1: "if the GlobalSceneControl attribute is equal to TRUE, the server SHALL discard the command." Otherwise the global scene is recalled and "The OnOff server SHALL then set the GlobalSceneControl attribute to TRUE."
    await super.onWithRecallGlobalScene();
    // Emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(OnOff, 'onWithRecallGlobalScene', {}, this.context);
  }

  /**
   * Forwards OnWithTimedOff requests to the Matterbridge command handler.
   *
   * The onWithTimedOff observable follows the nested on command. Discarded requests and requests that
   * only update OffWaitTime do not emit it.
   *
   * @param {OnOff.OnWithTimedOffRequest} request - On-with-timed-off request payload.
   */
  override async onWithTimedOff(request: OnOff.OnWithTimedOffRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.5.7.6.4: Discard AcceptOnlyWhenOn while off. If still eligible and off with positive OffWaitTime, take the smaller wait and stay off. Otherwise update both timers and turn on.
      await super.onWithTimedOff(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeOnOffServer: switching device on with timed off control ${JSON.stringify(request.onOffControl)}, offWaitTime ${request.offWaitTime} and onTime ${request.onTime} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('OnOff.onWithTimedOff', {
      command: 'onWithTimedOff',
      request,
      cluster: OnOffServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeOnOffServer: onWithTimedOff called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // matter.js returns silently, without turning the device on, in two cases, so read its conditions right before super:
    // - discarded: AcceptOnlyWhenOn is set and OnOff is FALSE;
    // - delayed off: OffWaitTime is greater than 0 and OnOff is FALSE (it only lowers OffWaitTime, the device stays off).
    const discarded = request.onOffControl.acceptOnlyWhenOn && !this.state.onOff;
    const delayedOff = this.state.offWaitTime > 0 && !this.state.onOff;
    const executes = !discarded && !delayedOff;
    // Matter 1.6.1 Application Cluster § 1.5.7.6.4: Discard AcceptOnlyWhenOn while off. If still eligible and off with positive OffWaitTime, take the smaller wait and stay off. Otherwise update both timers and turn on.
    await super.onWithTimedOff(request);
    // Emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(OnOff, 'onWithTimedOff', request, this.context);
  }

  /**
   * Checks for a LevelControl WithOnOff marker on this endpoint's current transaction.
   *
   * matter.js 0.18.2 adds the marker before calling on() or off(). It identifies the transaction, so a
   * separate OnOff call sharing the marker would also bypass plugin forwarding.
   *
   * @returns {boolean} True while LevelControl marks this transaction as changing OnOff.
   */
  #calledByLevelCommand(): boolean {
    if (!this.endpoint.behaviors.has(LevelControlServer)) return false;
    return this.endpoint.behaviors.internalsOf(LevelControlServer).onOffChangesOfLevelCommands.has(this.context.transaction);
  }
}
