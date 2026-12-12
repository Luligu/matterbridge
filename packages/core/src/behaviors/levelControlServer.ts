/**
 * @file packages/core/src/behaviors/levelControlServer.ts
 * @description This file contains the MatterbridgeLevelControlServer class of Matterbridge.
 * @author Luca Liguori
 * @created 2026-03-28
 * @version 1.1.0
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

/* oxlint-disable typescript/no-unsafe-type-assertion */

/*
 * Level Control Cluster (0x0008) commands (Matter 1.6.1):
 * (effectiveExecuteIfOff = request.optionsMask.executeIfOff ? request.optionsOverride.executeIfOff : state.options.executeIfOff)
 *
 * Transitions: managedTransitionTimeHandling is false, so matter.js does not run
 * transitions and sets the end value at once:
 * - MoveToLevel and Step (and their WithOnOff variants): currentLevel is set to the final target (clipped to MinLevel..MaxLevel).
 * - Move Up/Down (and MoveWithOnOff): the target is ±Infinity, so currentLevel jumps to MaxLevel/MinLevel at once.
 * - Stop (and StopWithOnOff): no transition is running, so no attribute changes.
 * A plugin that forwards Move/Stop to a device must use subscribeCommand: the attributes only show the jump to MaxLevel/MinLevel.
 * The command observables are emitted only for executed commands: never when skipped by ExecuteIfOff while off.
 *
 * - MoveToLevel (0x00) [M]:
 *     request: LevelControl.MoveToLevelRequest {
 *       level: number (uint8, 0..254),
 *       transitionTime: number | null (uint16, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *       optionsOverride: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *     }
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - Move (0x01) [M]:
 *     request: LevelControl.MoveRequest {
 *       moveMode: LevelControl.MoveMode (0 = Up, 1 = Down),
 *       rate: number | null (uint8, units/s),
 *       optionsMask: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *       optionsOverride: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *     }
 *     skipped if:
 *       - request.rate === 0 (INVALID_COMMAND)
 *       - onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - Step (0x02) [M]:
 *     request: LevelControl.StepRequest {
 *       stepMode: LevelControl.StepMode (0 = Up, 1 = Down),
 *       stepSize: number (uint8),
 *       transitionTime: number | null (uint16, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *       optionsOverride: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *     }
 *     skipped if:
 *       - request.stepSize === 0 (INVALID_COMMAND)
 *       - onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - Stop (0x03) [M]:
 *     request: LevelControl.StopRequest {
 *       optionsMask: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *       optionsOverride: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *     }
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - MoveToLevelWithOnOff (0x04) [M]:
 *     request: LevelControl.MoveToLevelRequest (same fields as MoveToLevel; also updates OnOff)
 *     skipped if: never (ExecuteIfOff does not apply)
 *     result (when the OnOff cluster is present): reaching MinLevel turns the device off.
 *       A target above MinLevel turns the device on if it was off.
 *
 * - MoveWithOnOff (0x05) [M]:
 *     request: LevelControl.MoveRequest (same fields as Move; also updates OnOff)
 *     skipped if: request.rate === 0 (INVALID_COMMAND; ExecuteIfOff does not apply)
 *
 * - StepWithOnOff (0x06) [M]:
 *     request: LevelControl.StepRequest (same fields as Step; also updates OnOff)
 *     skipped if: request.stepSize === 0 (INVALID_COMMAND; ExecuteIfOff does not apply)
 *     result (when the OnOff cluster is present): reaching MinLevel turns the device off.
 *       A target above MinLevel turns the device on if it was off.
 *
 * - StopWithOnOff (0x07) [M]:
 *     request: LevelControl.StopRequest (same fields as Stop)
 *     skipped if: never (ExecuteIfOff does not apply)
 *
 * - MoveToClosestFrequency (0x08) [FQ]:
 *     request: LevelControl.MoveToClosestFrequencyRequest {
 *       frequency: number (uint16, Hz),
 *     }
 *     skipped if: requested frequency cannot be approximated (CONSTRAINT_ERROR per spec Matter 1.6.1 Application Cluster § 1.6.7.5.1)
 */

import type { MaybePromise } from '@matter/general';
import { LevelControlServer } from '@matter/node/behaviors/level-control';
import { OnOffServer } from '@matter/node/behaviors/on-off';
import { LevelControl } from '@matter/types/clusters/level-control';

import type { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import type { ClusterAttributeValues } from '../matterbridgeEndpointCommandHandler.js';
import { isSoftwareUpdateBoot, MatterbridgeServer } from './matterbridgeServer.js';

/**
 * LevelControl server that forwards level commands to the Matterbridge command handler.
 */
export class MatterbridgeLevelControlServer extends LevelControlServer {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;

  /**
   * Returns true when matter.js executes a 'without On/Off' command (MoveToLevel, Move, Step, Stop) and false on the ExecuteIfOff skip.
   *
   * matter.js returns silently on the skip, so the override cannot tell it from a success: this mirrors line by line its private
   * #calculateEffectiveOptions() and #optionsAllowExecution() (matter.js 0.18), including the OO feature condition that the
   * spec does not have (Matter 1.6.1 Application Cluster § 1.6.6.9). Call it right before super, where matter.js runs the same check.
   * The tests pin this behavior, so a matter.js upgrade that changes it fails them.
   *
   * @param {Pick<LevelControl.StopRequest, 'optionsMask' | 'optionsOverride'>} request - The request with the OptionsMask and OptionsOverride fields.
   * @returns {boolean} True if the command is executed, false if it is skipped because the device is off.
   */
  #executesIfOff(request: Pick<LevelControl.StopRequest, 'optionsMask' | 'optionsOverride'>): boolean {
    const executeIfOff = request.optionsMask.executeIfOff ? request.optionsOverride.executeIfOff : this.state.options?.executeIfOff;
    return !!executeIfOff || !this.features.onOff || !this.agent.has(OnOffServer) || this.agent.get(OnOffServer).state.onOff;
  }

  /**
   * Enables managed transition-time handling under MATTERBRIDGE_CHIP_TEST only, so Move/MoveTo/Step
   * transitions actually animate CurrentLevel/RemainingTime over TransitionTime/Rate during CHIP
   * certification testing instead of jumping straight to the target value (see chipTests.md Known Issues).
   * Production behavior (matter.js's own default: immediate jump, no simulated transition) is unchanged.
   *
   * Also re-applies StartUpCurrentLevel on restart. matter.js guards its own startup
   * logic with `!this.endpoint.ownerOfType(AggregatorEndpoint)` (matter.js PR #3048), so it never runs for a
   * bridged endpoint — and every Matterbridge device sits under the aggregator. That guard has no basis in
   * the specification: Matter 1.6.1 Application Cluster § 1.6.6.15 excludes only OTA reboots, and Matter 1.6.1 Core § 7.12.1 counts "a program
   * restart" as a restart. The attribute is still advertised as supported (LVL.S.A4000), so without this
   * override a controller can write it, read it back, and never see it take effect. StartUpCurrentLevel
   * defaults to null in createDefaultLevelControlClusterServer(), and null means "keep the previous value",
   * so this is a no-op unless a controller has explicitly written a non-null value. Remove once matter.js
   * applies StartUpCurrentLevel on aggregator-owned endpoints itself.
   *
   * @returns {MaybePromise} The result of the base class initialization.
   */
  override initialize(): MaybePromise {
    // v8 ignore next - only enabled under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) this.state.managedTransitionTimeHandling = true;
    const result = super.initialize();
    if (this.features.lighting && !isSoftwareUpdateBoot(this.env)) {
      // StartUpCurrentLevel only exists with the Lighting feature, which this class does not select at the
      // type level (createDefaultLevelControlClusterServer() enables it at runtime), hence the assertion.
      const state = this.state as unknown as { startUpCurrentLevel: number | null; currentLevel: number | null };
      const startUpCurrentLevel = state.startUpCurrentLevel ?? null;
      const currentLevel = state.currentLevel;
      // Matter 1.6.1 Application Cluster § 1.6.6.15: 0 selects the minimum permitted level, null keeps the previous value, any
      // other value is used as-is.
      const targetLevel = startUpCurrentLevel === 0 ? this.minLevel : (startUpCurrentLevel ?? currentLevel);
      if (targetLevel !== currentLevel) state.currentLevel = targetLevel;
    }
    return result;
  }

  /**
   * Forwards MoveToLevel requests to the Matterbridge command handler.
   *
   * The moveToLevel command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {LevelControl.MoveToLevelRequest} request - Move-to-level request payload.
   */
  override async moveToLevel(request: LevelControl.MoveToLevelRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.6.7.1.1: Process the temporary Options bitmap, then move CurrentLevel to the Level field over TransitionTime, updating RemainingTime while the transition is in progress.
      await super.moveToLevel(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeLevelControlServer: setting level to ${request.level} with transitionTime ${request.transitionTime} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('LevelControl.moveToLevel', {
      command: 'moveToLevel',
      request,
      cluster: LevelControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof LevelControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeLevelControlServer: moveToLevel called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 1.6.7.1.1: Process the temporary Options bitmap, then move CurrentLevel to the Level field over TransitionTime, updating RemainingTime while the transition is in progress.
    await super.moveToLevel(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(LevelControl, 'moveToLevel', request, this.context);
  }

  /**
   * Forwards MoveToLevelWithOnOff requests to the Matterbridge command handler.
   *
   * The moveToLevelWithOnOff command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {LevelControl.MoveToLevelRequest} request - Move-to-level request payload.
   */
  override async moveToLevelWithOnOff(request: LevelControl.MoveToLevelRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.6.7.1.1: Process the temporary Options bitmap, then move CurrentLevel to the Level field over TransitionTime, updating RemainingTime while the transition is in progress. With the 'with On/Off' variant the OnOff attribute is also affected (Matter 1.6.1 Application Cluster § 1.6.4.1.2).
      await super.moveToLevelWithOnOff(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeLevelControlServer: setting level with on/off to ${request.level} with transitionTime ${request.transitionTime} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('LevelControl.moveToLevelWithOnOff', {
      command: 'moveToLevelWithOnOff',
      request,
      cluster: LevelControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof LevelControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeLevelControlServer: moveToLevelWithOnOff called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // Matter 1.6.1 Application Cluster § 1.6.7.1.1: Process the temporary Options bitmap, then move CurrentLevel to the Level field over TransitionTime, updating RemainingTime while the transition is in progress. With the 'with On/Off' variant the OnOff attribute is also affected (Matter 1.6.1 Application Cluster § 1.6.4.1.2).
    await super.moveToLevelWithOnOff(request);
    this.endpoint.emitCommand(LevelControl, 'moveToLevelWithOnOff', request, this.context);
  }

  /**
   * Forwards Move requests to the Matterbridge command handler.
   *
   * The move command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {LevelControl.MoveRequest} request - Move request payload.
   */
  override async move(request: LevelControl.MoveRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.6.7.2.3: Reject a Rate of zero with INVALID_COMMAND, then move CurrentLevel continuously up or down at the given rate until the allowed maximum or minimum is reached.
      await super.move(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeLevelControlServer: moving level with mode ${request.moveMode} and rate ${request.rate} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('LevelControl.move', {
      command: 'move',
      request,
      cluster: LevelControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof LevelControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeLevelControlServer: move called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 1.6.7.2.3: Reject a Rate of zero with INVALID_COMMAND, then move CurrentLevel continuously up or down at the given rate until the allowed maximum or minimum is reached.
    await super.move(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(LevelControl, 'move', request, this.context);
  }

  /**
   * Forwards MoveWithOnOff requests to the Matterbridge command handler.
   *
   * The moveWithOnOff command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {LevelControl.MoveRequest} request - Move request payload.
   */
  override async moveWithOnOff(request: LevelControl.MoveRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.6.7.2.3: Reject a Rate of zero with INVALID_COMMAND, then move CurrentLevel continuously up or down at the given rate until the allowed maximum or minimum is reached. With the 'with On/Off' variant the OnOff attribute is also affected (Matter 1.6.1 Application Cluster § 1.6.4.1.2).
      await super.moveWithOnOff(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeLevelControlServer: moving level with on/off with mode ${request.moveMode} and rate ${request.rate} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('LevelControl.moveWithOnOff', {
      command: 'moveWithOnOff',
      request,
      cluster: LevelControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof LevelControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeLevelControlServer: moveWithOnOff called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // Matter 1.6.1 Application Cluster § 1.6.7.2.3: Reject a Rate of zero with INVALID_COMMAND, then move CurrentLevel continuously up or down at the given rate until the allowed maximum or minimum is reached. With the 'with On/Off' variant the OnOff attribute is also affected (Matter 1.6.1 Application Cluster § 1.6.4.1.2).
    await super.moveWithOnOff(request);
    this.endpoint.emitCommand(LevelControl, 'moveWithOnOff', request, this.context);
  }

  /**
   * Forwards Step requests to the Matterbridge command handler.
   *
   * The step command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {LevelControl.StepRequest} request - Step request payload.
   */
  override async step(request: LevelControl.StepRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.6.7.3.4: Reject a StepSize of zero with INVALID_COMMAND, then change CurrentLevel by StepSize in the given direction, clamping at the maximum or minimum level allowed for the device.
      await super.step(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeLevelControlServer: stepping level with mode ${request.stepMode} and size ${request.stepSize} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('LevelControl.step', {
      command: 'step',
      request,
      cluster: LevelControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof LevelControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeLevelControlServer: step called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 1.6.7.3.4: Reject a StepSize of zero with INVALID_COMMAND, then change CurrentLevel by StepSize in the given direction, clamping at the maximum or minimum level allowed for the device.
    await super.step(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(LevelControl, 'step', request, this.context);
  }

  /**
   * Forwards StepWithOnOff requests to the Matterbridge command handler.
   *
   * The stepWithOnOff command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {LevelControl.StepRequest} request - Step request payload.
   */
  override async stepWithOnOff(request: LevelControl.StepRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.6.7.3.4: Reject a StepSize of zero with INVALID_COMMAND, then change CurrentLevel by StepSize in the given direction, clamping at the maximum or minimum level allowed for the device. With the 'with On/Off' variant the OnOff attribute is also affected (Matter 1.6.1 Application Cluster § 1.6.4.1.2).
      await super.stepWithOnOff(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeLevelControlServer: stepping level with on/off with mode ${request.stepMode} and size ${request.stepSize} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('LevelControl.stepWithOnOff', {
      command: 'stepWithOnOff',
      request,
      cluster: LevelControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof LevelControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeLevelControlServer: stepWithOnOff called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // Matter 1.6.1 Application Cluster § 1.6.7.3.4: Reject a StepSize of zero with INVALID_COMMAND, then change CurrentLevel by StepSize in the given direction, clamping at the maximum or minimum level allowed for the device. With the 'with On/Off' variant the OnOff attribute is also affected (Matter 1.6.1 Application Cluster § 1.6.4.1.2).
    await super.stepWithOnOff(request);
    this.endpoint.emitCommand(LevelControl, 'stepWithOnOff', request, this.context);
  }

  /**
   * Forwards Stop requests to the Matterbridge command handler.
   *
   * The stop command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {LevelControl.StopRequest} request - Stop request payload.
   */
  override async stop(request: LevelControl.StopRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.6.7.4.1: Terminate any MoveToLevel, Move or Step in progress, leaving CurrentLevel at its value on receipt and setting RemainingTime to 0.
      await super.stop(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeLevelControlServer: stopping level change (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('LevelControl.stop', {
      command: 'stop',
      request,
      cluster: LevelControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof LevelControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeLevelControlServer: stop called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 1.6.7.4.1: Terminate any MoveToLevel, Move or Step in progress, leaving CurrentLevel at its value on receipt and setting RemainingTime to 0.
    await super.stop(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(LevelControl, 'stop', request, this.context);
  }

  /**
   * Forwards StopWithOnOff requests to the Matterbridge command handler.
   *
   * The stopWithOnOff command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {LevelControl.StopRequest} request - Stop request payload.
   */
  override async stopWithOnOff(request: LevelControl.StopRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.6.7.4.1: Terminate any MoveToLevel, Move or Step in progress, leaving CurrentLevel at its value on receipt and setting RemainingTime to 0.
      await super.stopWithOnOff(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeLevelControlServer: stopping level change with on/off (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('LevelControl.stopWithOnOff', {
      command: 'stopWithOnOff',
      request,
      cluster: LevelControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof LevelControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeLevelControlServer: stopWithOnOff called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // Matter 1.6.1 Application Cluster § 1.6.7.4.1: Terminate any MoveToLevel, Move or Step in progress, leaving CurrentLevel at its value on receipt and setting RemainingTime to 0.
    await super.stopWithOnOff(request);
    this.endpoint.emitCommand(LevelControl, 'stopWithOnOff', request, this.context);
  }
}
