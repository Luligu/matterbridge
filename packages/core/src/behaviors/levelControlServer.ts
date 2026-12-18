/**
 * @file packages/core/src/behaviors/levelControlServer.ts
 * @description This file contains the MatterbridgeLevelControlServer class of Matterbridge.
 * @author Luca Liguori
 * @created 2026-03-28
 * @version 1.1.1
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

import type { MaybePromise } from '@matter/general';
import { LevelControlServer } from '@matter/node/behaviors/level-control';
import { OnOffServer } from '@matter/node/behaviors/on-off';
import { LevelControl } from '@matter/types/clusters/level-control';

import type { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import type { ClusterAttributeValues } from '../matterbridgeEndpointCommandHandler.js';
import { isSoftwareUpdateBoot, MatterbridgeServer } from './matterbridgeServer.js';

/**
 * LevelControl server that forwards level commands to the Matterbridge command handler.
 *
 * Level Control Cluster (0x0008) commands (Matter 1.6.1):
 * (effectiveExecuteIfOff = request.optionsMask.executeIfOff ? request.optionsOverride.executeIfOff : state.options.executeIfOff)
 *
 * By default, managedTransitionTimeHandling is false and matter.js applies the target immediately.
 * - MoveToLevel and Step (and their WithOnOff variants): currentLevel is set to the final target (clipped to MinLevel..MaxLevel).
 * - Move Up/Down (and MoveWithOnOff): the target is ±Infinity, so currentLevel jumps to MaxLevel/MinLevel at once.
 * - Stop and StopWithOnOff leave CurrentLevel unchanged but can invalidate scenes.
 *
 * In production, use subscribeCommand to forward Move/Stop after validation. Attribute changes alone cannot
 * distinguish these requests. An addCommandHandler callback runs before matter.js checks the request, even
 * when it later rejects the command or skips it because of ExecuteIfOff. Neither case emits the observable.
 * MATTERBRIDGE_CHIP_TEST enables managed transitions and bypasses both plugin callbacks.
 *
 * Null CurrentLevel (matter.js 0.18.2 and later; the spec defines no behavior for it):
 * - Move, Step and their WithOnOff variants are rejected with FAILURE before Options processing: there is no level to move from.
 * - MoveToLevel and MoveToLevelWithOnOff set the target level at once and ignore the transition time.
 *
 * At startup, matter.js 0.18.2 clamps non-null CurrentLevel to MinLevel..MaxLevel even after OTA
 * (Matter 1.6.1 Application Cluster § 1.6.6). On non-OTA starts with Lighting, Matterbridge applies
 * StartUpCurrentLevel within the same limits.
 *
 * MoveToLevelWithOnOff, MoveWithOnOff and StepWithOnOff couple the level to OnOff when that cluster is
 * present (Matter 1.6.1 Application Cluster § 1.6.4.1.2, § 1.6.4.1.4, § 1.6.7.6). For a target above MinLevel,
 * matter.js 0.18.2 turns an off device on before changing the level. At MinLevel it turns an on device off
 * at commit. MatterbridgeOnOffServer retains the base scene and timer effects and suppresses the nested
 * OnOff plugin handlers and observables using the transaction marker onOffChangesOfLevelCommands.
 *
 * Forward both level and power from the WithOnOff command. In normal unmanaged operation:
 * - The handler sees the request and the previous level and power state.
 * - The observable sees the updated level. At MinLevel, OnOff still holds its previous value until commit,
 *   so derive the intended power state from the level (MinLevel means off).
 * StopWithOnOff only stops movement.
 *
 * - MoveToLevel (0x00) [M]:
 *     request: LevelControl.MoveToLevelRequest {
 *       level: number (uint8, 0..254),
 *       transitionTime: number | null (uint16, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *       optionsOverride: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *     }
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *     currentLevel null: the level is set at once, the transition time is ignored.
 *
 * - Move (0x01) [M]:
 *     request: LevelControl.MoveRequest {
 *       moveMode: LevelControl.MoveMode (0 = Up, 1 = Down),
 *       rate: number | null (uint8, units/s),
 *       optionsMask: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *       optionsOverride: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *     }
 *     rejected if:
 *       - request.rate === 0 (INVALID_COMMAND, Matter 1.6.1 Application Cluster § 1.6.7.2.3)
 *       - currentLevel is null (FAILURE)
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - Step (0x02) [M]:
 *     request: LevelControl.StepRequest {
 *       stepMode: LevelControl.StepMode (0 = Up, 1 = Down),
 *       stepSize: number (uint8),
 *       transitionTime: number | null (uint16, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *       optionsOverride: { executeIfOff?: boolean, coupleColorTempToLevel?: boolean },
 *     }
 *     rejected if:
 *       - request.stepSize === 0 (INVALID_COMMAND, Matter 1.6.1 Application Cluster § 1.6.7.3.4; enforced by matter.js 0.18.2 and later)
 *       - currentLevel is null (FAILURE)
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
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
 *     currentLevel null: the level is set at once, the transition time is ignored.
 *     result (when the OnOff cluster is present): reaching MinLevel turns the device off.
 *       A target above MinLevel turns the device on if it was off.
 *
 * - MoveWithOnOff (0x05) [M]:
 *     request: LevelControl.MoveRequest (same fields as Move; also updates OnOff)
 *     rejected if: request.rate === 0 (INVALID_COMMAND) or currentLevel is null (FAILURE)
 *     skipped if: never (ExecuteIfOff does not apply)
 *     result (when the OnOff cluster is present): Down jumps to MinLevel and turns the device off.
 *       Up turns the device on if it was off.
 *
 * - StepWithOnOff (0x06) [M]:
 *     request: LevelControl.StepRequest (same fields as Step; also updates OnOff)
 *     rejected if: request.stepSize === 0 (INVALID_COMMAND) or currentLevel is null (FAILURE)
 *     skipped if: never (ExecuteIfOff does not apply)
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
 *     not implemented: neither matter.js nor MatterbridgeLevelControlServer implements it (the spec answers CONSTRAINT_ERROR when
 *       the frequency cannot be approximated, Matter 1.6.1 Application Cluster § 1.6.7.5.1).
 */
export class MatterbridgeLevelControlServer extends LevelControlServer {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;

  /**
   * Checks whether ExecuteIfOff allows a command without On/Off.
   *
   * matter.js 0.18.2 returns silently on a skip. Evaluate the same gate immediately before super so the
   * observable can distinguish a skip from success. The gate applies whenever On/Off is present, even
   * without the OO feature (Matter 1.6.1 Application Cluster § 1.6.4.1.3, § 1.6.6.9).
   *
   * @param {Pick<LevelControl.StopRequest, 'optionsMask' | 'optionsOverride'>} request - The request with the OptionsMask and OptionsOverride fields.
   * @returns {boolean} True if the command passes the ExecuteIfOff check.
   */
  #executesIfOff(request: Pick<LevelControl.StopRequest, 'optionsMask' | 'optionsOverride'>): boolean {
    const executeIfOff = request.optionsMask.executeIfOff ? request.optionsOverride.executeIfOff : this.state.options?.executeIfOff;
    return !!executeIfOff || !this.agent.has(OnOffServer) || this.agent.get(OnOffServer).state.onOff;
  }

  /**
   * Enables managed transition-time handling under MATTERBRIDGE_CHIP_TEST only, so Move/MoveTo/Step
   * transitions actually animate CurrentLevel/RemainingTime over TransitionTime/Rate during CHIP
   * certification testing instead of jumping straight to the target value (see chipTests.md Known Issues).
   * Production behavior (matter.js's own default: immediate jump, no simulated transition) is unchanged.
   *
   * matter.js 0.18.2 leaves startup settings to aggregator-owned devices. Matterbridge applies
   * StartUpCurrentLevel (LVL.S.A4000) on Lighting endpoints, including those under an aggregator.
   * The factory defaults to null (previous level). A plugin or controller can supply a different value.
   * Matterbridge applies the power-up setting on program restarts and preserves the previous level on OTA
   * reboots (Matter 1.6.1 Application Cluster § 1.6.6.15, Matter 1.6.1 Core § 7.12.1).
   *
   * This override runs after super.initialize() clamps CurrentLevel. If the configured range has narrowed,
   * clamp the startup target to the new limits while preserving the stored StartUpCurrentLevel setting.
   *
   * @returns {MaybePromise} The result of the base class initialization.
   */
  override initialize(): MaybePromise {
    // v8 ignore next - only enabled under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) this.state.managedTransitionTimeHandling = true;
    const result = super.initialize();
    // Matter 1.6.1 Application Cluster § 1.6.6.15: Preserve the previous level on OTA reboots.
    if (this.features.lighting && !isSoftwareUpdateBoot(this.env)) {
      // StartUpCurrentLevel only exists with the Lighting feature, which this class does not select at the
      // type level (createDefaultLevelControlClusterServer() enables it at runtime), hence the assertion.
      const state = this.state as unknown as { startUpCurrentLevel: number | null; currentLevel: number | null };
      const startUpCurrentLevel = state.startUpCurrentLevel ?? null;
      // Matter 1.6.1 Application Cluster § 1.6.6.15: Null keeps the previous level.
      if (startUpCurrentLevel !== null) {
        // Matter 1.6.1 Application Cluster § 1.6.6, § 1.6.6.15: Zero selects MinLevel. Keep CurrentLevel within MinLevel..MaxLevel.
        const targetLevel = Math.min(this.maxLevel, Math.max(this.minLevel, startUpCurrentLevel));
        if (targetLevel !== state.currentLevel) state.currentLevel = targetLevel;
      }
    }
    return result;
  }

  /**
   * Forwards MoveToLevel requests to the Matterbridge command handler.
   *
   * The moveToLevel observable fires after successful processing unless ExecuteIfOff skips the command.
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
    // Matter 1.6.1 Application Cluster § 1.6.6.9: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 1.6.7.1.1: Process the temporary Options bitmap, then move CurrentLevel to the Level field over TransitionTime, updating RemainingTime while the transition is in progress.
    await super.moveToLevel(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(LevelControl, 'moveToLevel', request, this.context);
  }

  /**
   * Forwards MoveToLevelWithOnOff requests to the Matterbridge command handler.
   *
   * The moveToLevelWithOnOff command observable added by `subscribeCommand()` is emitted after the command handler and the level update.
   * When the command turns the device on or off, the OnOff.on / OnOff.off handlers and the on / off observables do not run: this
   * handler and this observable are the only ones (see the class documentation).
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
   * The move observable fires after successful processing unless ExecuteIfOff skips the command.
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
    // Matter 1.6.1 Application Cluster § 1.6.6.9: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 1.6.7.2.3: Reject a Rate of zero with INVALID_COMMAND, then move CurrentLevel continuously up or down at the given rate until the allowed maximum or minimum is reached.
    await super.move(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(LevelControl, 'move', request, this.context);
  }

  /**
   * Forwards MoveWithOnOff requests to the Matterbridge command handler.
   *
   * The moveWithOnOff command observable added by `subscribeCommand()` is emitted after the command handler and the level update.
   * When the command turns the device on or off, the OnOff.on / OnOff.off handlers and the on / off observables do not run: this
   * handler and this observable are the only ones (see the class documentation).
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
   * The step observable fires after successful processing unless ExecuteIfOff skips the command.
   *
   * @param {LevelControl.StepRequest} request - Step request payload.
   */
  override async step(request: LevelControl.StepRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.6.7.3.4: Reject zero StepSize with INVALID_COMMAND. Step in the requested direction and shorten the transition proportionally if clipped at a limit.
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
    // Matter 1.6.1 Application Cluster § 1.6.6.9: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 1.6.7.3.4: Reject zero StepSize with INVALID_COMMAND. Step in the requested direction and shorten the transition proportionally if clipped at a limit.
    await super.step(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(LevelControl, 'step', request, this.context);
  }

  /**
   * Forwards StepWithOnOff requests to the Matterbridge command handler.
   *
   * The stepWithOnOff command observable added by `subscribeCommand()` is emitted after the command handler and the level update.
   * When the command turns the device on or off, the OnOff.on / OnOff.off handlers and the on / off observables do not run: this
   * handler and this observable are the only ones (see the class documentation).
   *
   * @param {LevelControl.StepRequest} request - Step request payload.
   */
  override async stepWithOnOff(request: LevelControl.StepRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 1.6.7.3.4, § 1.6.7.6: Reject zero StepSize with INVALID_COMMAND. Step in the requested direction and shorten the transition proportionally if clipped at a limit. Couple OnOff to the target level.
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
    // Matter 1.6.1 Application Cluster § 1.6.7.3.4, § 1.6.7.6: Reject zero StepSize with INVALID_COMMAND. Step in the requested direction and shorten the transition proportionally if clipped at a limit. Couple OnOff to the target level.
    await super.stepWithOnOff(request);
    this.endpoint.emitCommand(LevelControl, 'stepWithOnOff', request, this.context);
  }

  /**
   * Forwards Stop requests to the Matterbridge command handler.
   *
   * The stop observable fires after successful processing unless ExecuteIfOff skips the command.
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
    // Matter 1.6.1 Application Cluster § 1.6.6.9: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 1.6.7.4.1: Terminate any MoveToLevel, Move or Step in progress, leaving CurrentLevel at its value on receipt and setting RemainingTime to 0.
    await super.stop(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(LevelControl, 'stop', request, this.context);
  }

  /**
   * Forwards StopWithOnOff requests to the Matterbridge command handler.
   *
   * The stopWithOnOff observable fires after successful processing.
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
