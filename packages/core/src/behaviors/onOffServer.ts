/**
 * @file packages/core/src/behaviors/onOffServer.ts
 * @description This file contains the MatterbridgeOnOffServer class of Matterbridge.
 * @author Luca Liguori
 * @created 2026-03-28
 * @version 1.2.0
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
import { OnOffServer } from '@matter/node/behaviors/on-off';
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
 * Timers: there are no transitions (no managedTransitionTimeHandling), but with the LT feature matter.js always runs a 100 ms
 * periodic timer for the onTime countdown (OnWithTimedOff) and one for the offWaitTime countdown, plus a one-shot timer for a
 * scene recall with a transition time. Every Toggle and LT path ends in this.on()/this.off(), and so does a LevelControl WithOnOff
 * command that changes OnOff (matter.js 0.18.2 and later), so the overridden on()/off() below run: the OnOff.on / OnOff.off handler
 * and the on / off command observable fire every time. The handlers run outer command first, the observables inner command first:
 * - Toggle: handlers 'toggle', then 'on' or 'off'; observables 'on' or 'off', then 'toggle'.
 * - OnWithTimedOff: handlers 'onWithTimedOff', then 'on'; observables 'on', then 'onWithTimedOff'. When discarded or when it only
 *   lowers offWaitTime (see below), only the 'onWithTimedOff' handler runs.
 * - onTime countdown expiry: 'off', with a local context (context.fabric === undefined).
 * - OffWithEffect: handlers 'offWithEffect', then 'off'; observables 'off', then 'offWithEffect'.
 * - OnWithRecallGlobalScene: handlers 'onWithRecallGlobalScene', then 'on'; observables 'on', then 'onWithRecallGlobalScene'. When
 *   discarded because globalSceneControl is true, only the 'onWithRecallGlobalScene' handler runs.
 * - Scene recall: 'on' or 'off' (delayed by the scene transition time).
 * - LevelControl MoveToLevelWithOnOff, MoveWithOnOff and StepWithOnOff: 'on' when the device is off and the target is above MinLevel,
 *   'off' when the level reaches MinLevel (see MatterbridgeLevelControlServer for the order of the handlers and observables).
 * A plugin that forwards On/Off to a device should subscribeCommand only 'on' and 'off': this covers Toggle, every LT path and the
 * LevelControl WithOnOff commands without double events, and it must not drop the local-context 'off' of the timer expiry. Do not
 * subscribeAttribute onTime/offWaitTime: they change every 100 ms while a countdown is running.
 * The plugin handler of a command runs before matter.js processes it, so it also runs for the discarded and partially applied
 * cases below; the command observables are emitted only for executed commands.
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
   * Re-applies StartUpOnOff on restart.
   *
   * matter.js guards its own StartUpOnOff startup logic with `!this.endpoint.ownerOfType(AggregatorEndpoint)`
   * (matter.js PR #3048), so it never runs for a bridged endpoint — and every Matterbridge device sits under
   * the aggregator. That guard has no basis in the specification: Matter 1.6.1 Application Cluster § 1.5.6.6 excludes only OTA
   * reboots, and Matter 1.6.1 Core § 7.12.1 counts "a program restart" as a restart. The attribute is still advertised as
   * supported (OO.S.A4003), so without this override a controller can write it, read it back, and never see
   * it take effect — which also fails Test_TC_OO_2_4.
   *
   * StartUpOnOff defaults to null in createDefaultOnOffClusterServer(), and null means "keep the previous
   * value", so this is a no-op unless a controller has explicitly written a non-null value — which is exactly
   * the request the attribute exists to express. matter.js 0.18.2 documents
   * the guard as intended (a bridged device applies its own startup state), so this override is permanent: in Matterbridge
   * the bridge is that device.
   *
   * @returns {MaybePromise} The result of the base class initialization.
   */
  override initialize(): MaybePromise {
    const result = super.initialize();
    if (this.features.lighting && !isSoftwareUpdateBoot(this.env)) {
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
   * Since matter.js 0.18.2 this also runs when a LevelControl WithOnOff command turns the device on (Matter 1.6.1 Application
   * Cluster § 1.6.4.1.2 and § 1.6.4.1.4): after the LevelControl handler and before the new level is applied, so CurrentLevel
   * still holds the old level (`attributes` is the On/Off cluster state and has no level). The context is the LevelControl command's own: the same transaction, and the fabric and subject of
   * the controller that sent it. See the MatterbridgeLevelControlServer class documentation.
   */
  override async on(): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.5.7.2.1: "on receipt of the On command, a server SHALL set the OnOff attribute to TRUE." "Additionally, when the OnTime and OffWaitTime attributes are both supported, if the value of the OnTime attribute is equal to 0, the server SHALL set the OffWaitTime attribute to 0."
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
   * Since matter.js 0.18.2 this also runs when a LevelControl WithOnOff command takes the level to MinLevel (Matter 1.6.1
   * Application Cluster § 1.6.4.1.2 and § 1.6.4.1.4): when the command's transaction commits, after the LevelControl handler and its command
   * observable. The context is the LevelControl command's own: the same transaction, and the fabric and subject of the controller
   * that sent it. The pending CurrentLevel is already MinLevel, while `endpoint.getAttribute()` still reads the old committed level. See the MatterbridgeLevelControlServer class documentation.
   */
  override async off(): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.5.7.1.1: "On receipt of the Off command, a server SHALL set the OnOff attribute to FALSE." "Additionally, when the OnTime attribute is supported, the server SHALL set the OnTime attribute to 0."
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
   * The OffWithEffect command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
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
   * The OnWithRecallGlobalScene command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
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
   * The OnWithTimedOff command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {OnOff.OnWithTimedOffRequest} request - On-with-timed-off request payload.
   */
  override async onWithTimedOff(request: OnOff.OnWithTimedOffRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.5.7.6.4: "if the AcceptOnlyWhenOn sub-field of the OnOffControl field is set to 1, and the value of the OnOff attribute is equal to FALSE, the command SHALL be discarded." Otherwise OnTime and OffWaitTime are adjusted as specified and OnOff is set to TRUE.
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
    // Matter 1.6.1 Application Cluster § 1.5.7.6.4: "if the AcceptOnlyWhenOn sub-field of the OnOffControl field is set to 1, and the value of the OnOff attribute is equal to FALSE, the command SHALL be discarded." Otherwise OnTime and OffWaitTime are adjusted as specified and OnOff is set to TRUE.
    await super.onWithTimedOff(request);
    // Emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(OnOff, 'onWithTimedOff', request, this.context);
  }
}
