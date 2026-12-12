/**
 * @file packages/core/src/behaviors/colorControlServer.ts
 * @description This file contains the MatterbridgeColorControlServer and MatterbridgeEnhancedColorControlServer classes of Matterbridge.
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
 * Color Control Cluster (0x0300) commands (Matter 1.6.1):
 * (effectiveExecuteIfOff = request.optionsMask.executeIfOff ? request.optionsOverride.executeIfOff : state.options.executeIfOff)
 * (while a color loop is active, the device MAY ignore commands that change the hue; only ColorLoopSet with Deactivate stops the loop, Matter 1.6.1 Application Cluster § 3.2.8.1)
 *
 * Transitions: managedTransitionTimeHandling is false, so matter.js does not run
 * transitions and sets the end value at once:
 * - MoveTo* and Step* commands: the attributes are set to the final target (clipped, step applied, color mode converted).
 * - MoveHue, EnhancedMoveHue, MoveSaturation (Up/Down) and MoveColor: matter.js has no target, so it leaves the attributes unchanged.
 *   moveSaturationLogic() and moveColorLogic() are overridden to apply at once the end point its managed transitions would reach:
 *   - MoveSaturation: CurrentSaturation goes to 254 (Up) or 0 (Down) (Matter 1.6.1 Application Cluster § 3.2.8.8.4: the move stops at the limit).
 *   - MoveColor: each axis with a nonzero rate goes to its own limit, 65279 (positive) or 0 (negative) (Matter 1.6.1 Application Cluster § 3.2.8.12.4).
 *   - MoveHue and EnhancedMoveHue: the hue wraps around and goes on until stopped (Matter 1.6.1 Application Cluster § 3.2.8.5.4, § 3.2.8.16.4), so there is no end point
 *     and CurrentHue/EnhancedCurrentHue do not change.
 * - MoveColorTemperature (Up/Down): colorTemperatureMireds jumps at once to request.colorTemperatureMaximumMireds/MinimumMireds
 *   (0 selects the physical limit; the result is clipped to the physical range).
 * - StopMoveStep (and the Move* commands with Stop): no transition is running, so no attribute changes.
 * A plugin that forwards Move/Stop to a device must use subscribeCommand: the attributes show either no change or only the jump to the limit.
 * The command observables are emitted only for executed commands: never when skipped by ExecuteIfOff while off.
 *
 * - MoveToHue (0x00) [HS]:
 *     request: ColorControl.MoveToHueRequest {
 *       hue: number (uint8, 0..254),
 *       direction: ColorControl.Direction (0 = Shortest, 1 = Longest, 2 = Up, 3 = Down),
 *       transitionTime: number (uint16, 0..65534, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - MoveHue (0x01) [HS]:
 *     request: ColorControl.MoveHueRequest {
 *       moveMode: ColorControl.MoveMode (0 = Stop, 1 = Up, 3 = Down),
 *       rate: number (uint8, units/s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if:
 *       - (request.moveMode === Up || request.moveMode === Down) and request.rate === 0 (INVALID_COMMAND)
 *       - onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - StepHue (0x02) [HS]:
 *     request: ColorControl.StepHueRequest {
 *       stepMode: ColorControl.StepMode (1 = Up, 3 = Down),
 *       stepSize: number (uint8),
 *       transitionTime: number (uint8, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if:
 *       - request.stepSize === 0 (INVALID_COMMAND)
 *       - onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - MoveToSaturation (0x03) [HS]:
 *     request: ColorControl.MoveToSaturationRequest {
 *       saturation: number (uint8, 0..254),
 *       transitionTime: number (uint16, 0..65534, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - MoveSaturation (0x04) [HS]:
 *     request: ColorControl.MoveSaturationRequest {
 *       moveMode: ColorControl.MoveMode (0 = Stop, 1 = Up, 3 = Down),
 *       rate: number (uint8, units/s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if:
 *       - (request.moveMode === Up || request.moveMode === Down) and request.rate === 0 (INVALID_COMMAND)
 *       - onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - StepSaturation (0x05) [HS]:
 *     request: ColorControl.StepSaturationRequest {
 *       stepMode: ColorControl.StepMode (1 = Up, 3 = Down),
 *       stepSize: number (uint8),
 *       transitionTime: number (uint8, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if:
 *       - request.stepSize === 0 (INVALID_COMMAND)
 *       - onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - MoveToHueAndSaturation (0x06) [HS]:
 *     request: ColorControl.MoveToHueAndSaturationRequest {
 *       hue: number (uint8, 0..254),
 *       saturation: number (uint8, 0..254),
 *       transitionTime: number (uint16, 0..65534, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - MoveToColor (0x07) [XY]:
 *     request: ColorControl.MoveToColorRequest {
 *       colorX: number (uint16, 0..65279),
 *       colorY: number (uint16, 0..65279),
 *       transitionTime: number (uint16, 0..65534, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - MoveColor (0x08) [XY]:
 *     request: ColorControl.MoveColorRequest {
 *       rateX: number (int16, units/s),
 *       rateY: number (int16, units/s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - StepColor (0x09) [XY]:
 *     request: ColorControl.StepColorRequest {
 *       stepX: number (int16),
 *       stepY: number (int16),
 *       transitionTime: number (uint16, 0..65534, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if:
 *       - request.stepX === 0 and request.stepY === 0 (INVALID_COMMAND)
 *       - onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - MoveToColorTemperature (0x0A) [CT]:
 *     request: ColorControl.MoveToColorTemperatureRequest {
 *       colorTemperatureMireds: number (uint16, 0..65279),
 *       transitionTime: number (uint16, 0..65534, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - EnhancedMoveToHue (0x40) [EHUE]:
 *     request: ColorControl.EnhancedMoveToHueRequest {
 *       enhancedHue: number (uint16),
 *       direction: ColorControl.Direction (0 = Shortest, 1 = Longest, 2 = Up, 3 = Down),
 *       transitionTime: number (uint16, 0..65534, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - EnhancedMoveHue (0x41) [EHUE]:
 *     request: ColorControl.EnhancedMoveHueRequest {
 *       moveMode: ColorControl.MoveMode (0 = Stop, 1 = Up, 3 = Down),
 *       rate: number (uint16, units/s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if:
 *       - (request.moveMode === Up || request.moveMode === Down) and request.rate === 0 (INVALID_COMMAND)
 *       - onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - EnhancedStepHue (0x42) [EHUE]:
 *     request: ColorControl.EnhancedStepHueRequest {
 *       stepMode: ColorControl.StepMode (1 = Up, 3 = Down),
 *       stepSize: number (uint16),
 *       transitionTime: number (uint16, 0..65534, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if:
 *       - request.stepSize === 0 (INVALID_COMMAND)
 *       - onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - EnhancedMoveToHueAndSaturation (0x43) [EHUE]:
 *     request: ColorControl.EnhancedMoveToHueAndSaturationRequest {
 *       enhancedHue: number (uint16),
 *       saturation: number (uint8, 0..254),
 *       transitionTime: number (uint16, 0..65534, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - ColorLoopSet (0x44) [CL]:
 *     request: ColorControl.ColorLoopSetRequest {
 *       updateFlags: { updateAction?: boolean, updateDirection?: boolean, updateTime?: boolean, updateStartHue?: boolean },
 *       action: ColorControl.ColorLoopAction (0 = Deactivate, 1 = ActivateFromColorLoopStartEnhancedHue, 2 = ActivateFromEnhancedCurrentHue),
 *       direction: ColorControl.ColorLoopDirection (0 = Decrement, 1 = Increment),
 *       time: number (uint16, s),
 *       startHue: number (uint16),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - StopMoveStep (0x47) [HS | XY | CT]:
 *     request: ColorControl.StopMoveStepRequest {
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *     note: has no effect on an active color loop (Matter 1.6.1 Application Cluster § 3.2.8.20)
 *
 * - MoveColorTemperature (0x4B) [CT]:
 *     request: ColorControl.MoveColorTemperatureRequest {
 *       moveMode: ColorControl.MoveMode (0 = Stop, 1 = Up, 3 = Down),
 *       rate: number (uint16, mireds/s),
 *       colorTemperatureMinimumMireds: number (uint16, 0..65279),
 *       colorTemperatureMaximumMireds: number (uint16, 0..65279),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if:
 *       - (request.moveMode === Up || request.moveMode === Down) and request.rate === 0 (INVALID_COMMAND)
 *       - onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - StepColorTemperature (0x4C) [CT]:
 *     request: ColorControl.StepColorTemperatureRequest {
 *       stepMode: ColorControl.StepMode (1 = Up, 3 = Down),
 *       stepSize: number (uint16, mireds),
 *       transitionTime: number (uint16, 0..65534, 1/10 s),
 *       colorTemperatureMinimumMireds: number (uint16, 0..65279),
 *       colorTemperatureMaximumMireds: number (uint16, 0..65279),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     skipped if:
 *       - request.stepSize === 0 (INVALID_COMMAND)
 *       - onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 */

import type { MaybePromise } from '@matter/general';
import { ColorControlServer } from '@matter/node/behaviors/color-control';
import { OnOffServer } from '@matter/node/behaviors/on-off';
import { ColorControl } from '@matter/types/clusters/color-control';

import type { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import type { ClusterAttributeValues } from '../matterbridgeEndpointCommandHandler.js';
import { isSoftwareUpdateBoot, MatterbridgeServer } from './matterbridgeServer.js';

/**
 * ColorControl server (hue/saturation/xy/color temperature) forwarding commands to the Matterbridge command handler.
 */
export class MatterbridgeColorControlServer extends ColorControlServer.with(
  ColorControl.Feature.HueSaturation,
  ColorControl.Feature.Xy,
  ColorControl.Feature.ColorTemperature,
  ColorControl.Feature.EnhancedHue,
) {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;

  /**
   * Returns true when matter.js executes a command and false on the ExecuteIfOff skip.
   *
   * matter.js returns silently on the skip, so the override cannot tell it from a success: this mirrors line by line its private
   * #calculateEffectiveOptions() and #optionsAllowExecution() (matter.js 0.18), as in Matter 1.6.1 Application Cluster § 3.2.7.11.
   * Call it right before super, where matter.js runs the same check.
   * The tests pin this behavior, so a matter.js upgrade that changes it fails them.
   *
   * @param {Pick<ColorControl.StopMoveStepRequest, 'optionsMask' | 'optionsOverride'>} request - The request with the OptionsMask and OptionsOverride fields.
   * @returns {boolean} True if the command is executed, false if it is skipped because the device is off.
   */
  #executesIfOff(request: Pick<ColorControl.StopMoveStepRequest, 'optionsMask' | 'optionsOverride'>): boolean {
    const executeIfOff = request.optionsMask.executeIfOff ? request.optionsOverride.executeIfOff : this.state.options?.executeIfOff;
    return !!executeIfOff || !this.agent.has(OnOffServer) || this.agent.get(OnOffServer).state.onOff;
  }

  /**
   * Enables managed transition-time handling under MATTERBRIDGE_CHIP_TEST only, so Hue/Saturation/XY/
   * ColorTemperature MoveTo/Move/Step transitions actually animate over TransitionTime/Rate during CHIP
   * certification testing instead of jumping straight to the target value (see chipTests.md Known Issues).
   * Production behavior (matter.js's own default: immediate jump, no simulated transition) is unchanged.
   *
   * Also re-applies StartUpColorTemperatureMireds on restart. matter.js guards its own
   * `initializeColorTemperature()` with `!this.endpoint.ownerOfType(AggregatorEndpoint)` (matter.js PR #3048),
   * so it never runs for a bridged endpoint — and every Matterbridge device sits under the aggregator. The
   * guard sits inside that method, so it cannot be re-entered; the logic is mirrored here instead. It has no
   * basis in the specification: Matter 1.6.1 Application Cluster § 3.2.7.23 excludes only OTA reboots, and Matter 1.6.1 Core § 7.12.1 counts
   * "a program restart" as a restart. The attribute is still advertised as supported (CC.S.A4010), so without
   * this override a controller can write it, read it back, and never see it take effect — which also fails
   * TC_CC_6_5. StartUpColorTemperatureMireds defaults to null in every create*ColorControlClusterServer()
   * helper, and null means "keep the previous value", so this is a no-op unless a controller has explicitly
   * written a non-null value. Remove once matter.js applies StartUpColorTemperatureMireds on
   * aggregator-owned endpoints itself.
   *
   * Also clamps the restored ColorTemperatureMireds into the current physical range. ColorTemperatureMireds is
   * non-volatile while ColorTempPhysicalMinMireds/ColorTempPhysicalMaxMireds are not, so matter.js restores a value
   * stored under a previous, wider range (i.e. a plugin that now reports a narrower range) over the new defaults, and
   * the "colorTempPhysicalMinMireds to colorTempPhysicalMaxMireds" constraint, validated right after initialize(),
   * fails the whole endpoint (Luligu/matterbridge-hass#257).
   *
   * @returns {MaybePromise} The result of the base class initialization.
   */
  override initialize(): MaybePromise {
    // v8 ignore next - only enabled under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) this.state.managedTransitionTimeHandling = true;
    const result = super.initialize();
    const crop = (mireds: number): number => Math.min(Math.max(mireds, this.minimumColorTemperatureMireds), this.maximumColorTemperatureMireds);
    if (this.features.colorTemperature) this.state.colorTemperatureMireds = crop(this.state.colorTemperatureMireds);
    if (this.features.colorTemperature && !isSoftwareUpdateBoot(this.env)) {
      const startUpMireds = this.state.startUpColorTemperatureMireds ?? null;
      if (startUpMireds !== null) {
        const targetMireds = crop(startUpMireds);
        // Matter 1.6.1 Application Cluster § 3.2.7.23: "this value SHALL be reflected in the ColorTemperatureMireds attribute" and
        // "In addition, the ColorMode and EnhancedColorMode attributes SHALL be set to 2 (ColorTemperatureMireds)." The mode switch is unconditional:
        // it also applies when the startup value already equals the persisted ColorTemperatureMireds but the device
        // was last in hue/saturation or x/y mode. matter.js's own initializeColorTemperature() guards all three
        // writes with a target !== current check, so it leaves ColorMode stale in that case.
        this.state.colorMode = ColorControl.ColorMode.ColorTemperatureMireds;
        this.state.enhancedColorMode = ColorControl.EnhancedColorMode.ColorTemperatureMireds;
        this.state.colorTemperatureMireds = targetMireds;
      }
    }
    return result;
  }

  /**
   * Forwards MoveToHue requests to the Matterbridge command handler.
   *
   * The moveToHue command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.MoveToHueRequest} request - Move-to-hue request payload.
   */
  override async moveToHue(request: ColorControl.MoveToHueRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.4.5: Set ColorMode to CurrentHueAndCurrentSaturation, then move CurrentHue continuously to the Hue field over TransitionTime.
      await super.moveToHue(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: setting hue to ${request.hue} with transitionTime ${request.transitionTime} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.moveToHue', {
      command: 'moveToHue',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: moveToHue called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.4.5: Set ColorMode to CurrentHueAndCurrentSaturation, then move CurrentHue continuously to the Hue field over TransitionTime.
    await super.moveToHue(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveToHue', request, this.context);
  }

  /**
   * Forwards MoveHue requests to the Matterbridge command handler.
   *
   * The moveHue command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.MoveHueRequest} request - Move-hue request payload.
   */
  override async moveHue(request: ColorControl.MoveHueRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.5.4: Reject an Up or Down MoveMode with a Rate of zero with INVALID_COMMAND, otherwise set ColorMode to CurrentHueAndCurrentSaturation and move CurrentHue continuously at the given rate.
      await super.moveHue(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: moving hue with mode ${request.moveMode} and rate ${request.rate} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.moveHue', {
      command: 'moveHue',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: moveHue called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.5.4: Reject an Up or Down MoveMode with a Rate of zero with INVALID_COMMAND, otherwise set ColorMode to CurrentHueAndCurrentSaturation and move CurrentHue continuously at the given rate.
    await super.moveHue(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveHue', request, this.context);
  }

  /**
   * Forwards StepHue requests to the Matterbridge command handler.
   *
   * The stepHue command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.StepHueRequest} request - Step-hue request payload.
   */
  override async stepHue(request: ColorControl.StepHueRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.6.5: Reject a StepSize of zero with INVALID_COMMAND, otherwise set ColorMode to CurrentHueAndCurrentSaturation and move CurrentHue by StepSize over TransitionTime.
      await super.stepHue(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: stepping hue with mode ${request.stepMode} and size ${request.stepSize} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.stepHue', {
      command: 'stepHue',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: stepHue called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.6.5: Reject a StepSize of zero with INVALID_COMMAND, otherwise set ColorMode to CurrentHueAndCurrentSaturation and move CurrentHue by StepSize over TransitionTime.
    await super.stepHue(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'stepHue', request, this.context);
  }

  /**
   * Forwards EnhancedMoveToHue requests to the Matterbridge command handler.
   *
   * The enhancedMoveToHue command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.EnhancedMoveToHueRequest} request - Enhanced-move-to-hue request payload.
   */
  override async enhancedMoveToHue(request: ColorControl.EnhancedMoveToHueRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.15.5: Set EnhancedColorMode to CurrentHueAndCurrentSaturation, then move EnhancedCurrentHue continuously to the EnhancedHue field over TransitionTime.
      await super.enhancedMoveToHue(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: setting enhanced hue to ${request.enhancedHue} with transitionTime ${request.transitionTime} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.enhancedMoveToHue', {
      command: 'enhancedMoveToHue',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: enhancedMoveToHue called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.15.5: Set EnhancedColorMode to CurrentHueAndCurrentSaturation, then move EnhancedCurrentHue continuously to the EnhancedHue field over TransitionTime.
    await super.enhancedMoveToHue(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'enhancedMoveToHue', request, this.context);
  }

  /**
   * Forwards EnhancedMoveHue requests to the Matterbridge command handler.
   *
   * The enhancedMoveHue command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.EnhancedMoveHueRequest} request - Enhanced-move-hue request payload.
   */
  override async enhancedMoveHue(request: ColorControl.EnhancedMoveHueRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.16.4: Reject an Up or Down MoveMode with a Rate of zero with INVALID_COMMAND, otherwise move EnhancedCurrentHue continuously at the given rate.
      await super.enhancedMoveHue(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: moving enhanced hue with mode ${request.moveMode} and rate ${request.rate} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.enhancedMoveHue', {
      command: 'enhancedMoveHue',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: enhancedMoveHue called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.16.4: Reject an Up or Down MoveMode with a Rate of zero with INVALID_COMMAND, otherwise move EnhancedCurrentHue continuously at the given rate.
    await super.enhancedMoveHue(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'enhancedMoveHue', request, this.context);
  }

  /**
   * Forwards EnhancedStepHue requests to the Matterbridge command handler.
   *
   * The enhancedStepHue command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.EnhancedStepHueRequest} request - Enhanced-step-hue request payload.
   */
  override async enhancedStepHue(request: ColorControl.EnhancedStepHueRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.17.5: Reject a StepSize of zero with INVALID_COMMAND, otherwise move EnhancedCurrentHue by StepSize over TransitionTime.
      await super.enhancedStepHue(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: stepping enhanced hue with mode ${request.stepMode} and size ${request.stepSize} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.enhancedStepHue', {
      command: 'enhancedStepHue',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: enhancedStepHue called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.17.5: Reject a StepSize of zero with INVALID_COMMAND, otherwise move EnhancedCurrentHue by StepSize over TransitionTime.
    await super.enhancedStepHue(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'enhancedStepHue', request, this.context);
  }

  /**
   * Forwards MoveToSaturation requests to the Matterbridge command handler.
   *
   * The moveToSaturation command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.MoveToSaturationRequest} request - Move-to-saturation request payload.
   */
  override async moveToSaturation(request: ColorControl.MoveToSaturationRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.7.2: Set ColorMode to CurrentHueAndCurrentSaturation, then move CurrentSaturation continuously to the Saturation field over TransitionTime.
      await super.moveToSaturation(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: setting saturation to ${request.saturation} with transitionTime ${request.transitionTime} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.moveToSaturation', {
      command: 'moveToSaturation',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: moveToSaturation called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.7.2: Set ColorMode to CurrentHueAndCurrentSaturation, then move CurrentSaturation continuously to the Saturation field over TransitionTime.
    await super.moveToSaturation(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveToSaturation', request, this.context);
  }

  /**
   * Forwards MoveSaturation requests to the Matterbridge command handler.
   *
   * The moveSaturation command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.MoveSaturationRequest} request - Move-saturation request payload.
   */
  override async moveSaturation(request: ColorControl.MoveSaturationRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.8.4: Reject an Up or Down MoveMode with a Rate of zero with INVALID_COMMAND, otherwise set ColorMode to CurrentHueAndCurrentSaturation and move CurrentSaturation continuously at the given rate.
      await super.moveSaturation(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: moving saturation with mode ${request.moveMode} and rate ${request.rate} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.moveSaturation', {
      command: 'moveSaturation',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: moveSaturation called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.8.4: Reject an Up or Down MoveMode with a Rate of zero with INVALID_COMMAND, otherwise set ColorMode to CurrentHueAndCurrentSaturation and move CurrentSaturation continuously at the given rate.
    await super.moveSaturation(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveSaturation', request, this.context);
  }

  /**
   * Forwards StepSaturation requests to the Matterbridge command handler.
   *
   * The stepSaturation command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.StepSaturationRequest} request - Step-saturation request payload.
   */
  override async stepSaturation(request: ColorControl.StepSaturationRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.9.5: Reject a StepSize of zero with INVALID_COMMAND, otherwise set ColorMode to CurrentHueAndCurrentSaturation and move CurrentSaturation by StepSize over TransitionTime.
      await super.stepSaturation(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: stepping saturation with mode ${request.stepMode} and size ${request.stepSize} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.stepSaturation', {
      command: 'stepSaturation',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: stepSaturation called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.9.5: Reject a StepSize of zero with INVALID_COMMAND, otherwise set ColorMode to CurrentHueAndCurrentSaturation and move CurrentSaturation by StepSize over TransitionTime.
    await super.stepSaturation(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'stepSaturation', request, this.context);
  }

  /**
   * Forwards MoveToHueAndSaturation requests to the Matterbridge command handler.
   *
   * The moveToHueAndSaturation command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.MoveToHueAndSaturationRequest} request - Move-to-hue-and-saturation request payload.
   */
  override async moveToHueAndSaturation(request: ColorControl.MoveToHueAndSaturationRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.10.2: Set ColorMode to CurrentHueAndCurrentSaturation, then move CurrentHue and CurrentSaturation continuously to the Hue and Saturation fields over TransitionTime.
      await super.moveToHueAndSaturation(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: setting hue to ${request.hue} and saturation to ${request.saturation} with transitionTime ${request.transitionTime} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.moveToHueAndSaturation', {
      command: 'moveToHueAndSaturation',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: moveToHueAndSaturation called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.10.2: Set ColorMode to CurrentHueAndCurrentSaturation, then move CurrentHue and CurrentSaturation continuously to the Hue and Saturation fields over TransitionTime.
    await super.moveToHueAndSaturation(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveToHueAndSaturation', request, this.context);
  }

  /**
   * Forwards EnhancedMoveToHueAndSaturation requests to the Matterbridge command handler.
   *
   * The enhancedMoveToHueAndSaturation command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.EnhancedMoveToHueAndSaturationRequest} request - Enhanced-move-to-hue-and-saturation request payload.
   */
  override async enhancedMoveToHueAndSaturation(request: ColorControl.EnhancedMoveToHueAndSaturationRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.18.5: Set EnhancedColorMode to CurrentHueAndCurrentSaturation, then move EnhancedCurrentHue and CurrentSaturation continuously to the EnhancedHue and Saturation fields over TransitionTime.
      await super.enhancedMoveToHueAndSaturation(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: setting enhanced hue to ${request.enhancedHue} and saturation to ${request.saturation} with transitionTime ${request.transitionTime} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.enhancedMoveToHueAndSaturation', {
      command: 'enhancedMoveToHueAndSaturation',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: enhancedMoveToHueAndSaturation called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.18.5: Set EnhancedColorMode to CurrentHueAndCurrentSaturation, then move EnhancedCurrentHue and CurrentSaturation continuously to the EnhancedHue and Saturation fields over TransitionTime.
    await super.enhancedMoveToHueAndSaturation(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'enhancedMoveToHueAndSaturation', request, this.context);
  }

  /**
   * Forwards MoveToColor requests to the Matterbridge command handler.
   *
   * The moveToColor command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.MoveToColorRequest} request - Move-to-color request payload.
   */
  override async moveToColor(request: ColorControl.MoveToColorRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.11.2: Set ColorMode to CurrentXAndCurrentY, then move CurrentX and CurrentY continuously to the ColorX and ColorY fields over TransitionTime.
      await super.moveToColor(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: setting color to ${request.colorX}, ${request.colorY} with transitionTime ${request.transitionTime} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.moveToColor', {
      command: 'moveToColor',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: moveToColor called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.11.2: Set ColorMode to CurrentXAndCurrentY, then move CurrentX and CurrentY continuously to the ColorX and ColorY fields over TransitionTime.
    await super.moveToColor(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveToColor', request, this.context);
  }

  /**
   * Forwards MoveColor requests to the Matterbridge command handler.
   *
   * The moveColor command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.MoveColorRequest} request - Move-color request payload.
   */
  override async moveColor(request: ColorControl.MoveColorRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.12.4: A RateX and RateY of zero performs no movement and only stops any command in progress, otherwise move CurrentX and CurrentY continuously at the given rates.
      await super.moveColor(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: moving color with rateX ${request.rateX} and rateY ${request.rateY} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.moveColor', {
      command: 'moveColor',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: moveColor called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.12.4: A RateX and RateY of zero performs no movement and only stops any command in progress, otherwise move CurrentX and CurrentY continuously at the given rates.
    await super.moveColor(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveColor', request, this.context);
  }

  /**
   * Moves CurrentSaturation at once to its limit for MoveSaturation when matter.js does not manage the transitions.
   *
   * Matter 1.6.1 Application Cluster § 3.2.8.8.4: the saturation moves continuously at the given rate. With managed transitions matter.js runs
   * a transition without a target, which stops at the range limit: 254 (Up) or 0 (Down). Without them it leaves CurrentSaturation unchanged,
   * although its own JSDoc says it sets the new value directly: the same limit is set here instead.
   * matter.js calls this method only after the rate check, the ExecuteIfOff check, the switch of ColorMode and the MoveMode Stop handling.
   * Remove once matter.js sets the end value itself when managedTransitionTimeHandling is false.
   *
   * @param {ColorControl.MoveMode} moveMode - The MoveMode field: Up or Down (Stop is handled by matter.js).
   * @param {number} rate - The Rate field in saturation units per second.
   * @returns {MaybePromise} The result of the base class logic with managed transitions, otherwise nothing.
   */
  override moveSaturationLogic(moveMode: ColorControl.MoveMode, rate: number): MaybePromise {
    // v8 ignore next - managed transitions are enabled only under MATTERBRIDGE_CHIP_TEST
    if (this.state.managedTransitionTimeHandling) return super.moveSaturationLogic(moveMode, rate);
    // Matter 1.6.1 Application Cluster § 3.2.8.8.4: Up increases and Down decreases CurrentSaturation continuously, stopping at the maximum or minimum saturation.
    this.state.currentSaturation = moveMode === ColorControl.MoveMode.Up ? 254 : 0;
  }

  /**
   * Moves CurrentX and CurrentY at once to their limits for MoveColor when matter.js does not manage the transitions.
   *
   * Matter 1.6.1 Application Cluster § 3.2.8.12.4: the color moves continuously according to RateX and RateY. With managed transitions matter.js
   * runs one transition without a target for each axis with a nonzero rate, and each one stops at its own limit: 65279 (positive rate) or 0
   * (negative rate), while an axis with a zero rate does not change. Without them it leaves CurrentX and CurrentY unchanged: the same end point
   * is set here instead.
   * matter.js calls this method only after the ExecuteIfOff check, the zero-rates stop and the switch to ColorMode CurrentXAndCurrentY.
   * Remove once matter.js sets the end value itself when managedTransitionTimeHandling is false.
   *
   * @param {number} rateX - The RateX field in CurrentX units per second (positive up, negative down).
   * @param {number} rateY - The RateY field in CurrentY units per second (positive up, negative down).
   * @returns {MaybePromise} The result of the base class logic with managed transitions, otherwise nothing.
   */
  override moveColorLogic(rateX: number, rateY: number): MaybePromise {
    // v8 ignore next - managed transitions are enabled only under MATTERBRIDGE_CHIP_TEST
    if (this.state.managedTransitionTimeHandling) return super.moveColorLogic(rateX, rateY);
    const limit = (current: number, rate: number): number => (rate > 0 ? 65279 : rate < 0 ? 0 : current);
    // Matter 1.6.1 Application Cluster § 3.2.8.12.4: CurrentX moves continuously at RateX until the next step cannot be implemented, and does not change when RateX is zero.
    this.state.currentX = limit(this.state.currentX, rateX);
    // Matter 1.6.1 Application Cluster § 3.2.8.12.4: CurrentY moves continuously at RateY until the next step cannot be implemented, and does not change when RateY is zero.
    this.state.currentY = limit(this.state.currentY, rateY);
  }

  /**
   * Forwards StepColor requests to the Matterbridge command handler.
   *
   * The stepColor command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.StepColorRequest} request - Step-color request payload.
   */
  override async stepColor(request: ColorControl.StepColorRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.13.4: Reject a StepX and StepY both of zero with INVALID_COMMAND, otherwise set ColorMode to CurrentXAndCurrentY and move CurrentX and CurrentY by the step over TransitionTime.
      await super.stepColor(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: stepping color with stepX ${request.stepX} and stepY ${request.stepY} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.stepColor', {
      command: 'stepColor',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: stepColor called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.13.4: Reject a StepX and StepY both of zero with INVALID_COMMAND, otherwise set ColorMode to CurrentXAndCurrentY and move CurrentX and CurrentY by the step over TransitionTime.
    await super.stepColor(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'stepColor', request, this.context);
  }

  /**
   * Forwards MoveToColorTemperature requests to the Matterbridge command handler.
   *
   * The moveToColorTemperature command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.MoveToColorTemperatureRequest} request - Move-to-color-temperature request payload.
   */
  override async moveToColorTemperature(request: ColorControl.MoveToColorTemperatureRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.14.2: Set ColorMode to ColorTemperatureMireds, then move ColorTemperatureMireds continuously to the requested value over TransitionTime.
      await super.moveToColorTemperature(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: setting color temperature to ${request.colorTemperatureMireds} with transitionTime ${request.transitionTime} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.moveToColorTemperature', {
      command: 'moveToColorTemperature',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: moveToColorTemperature called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.14.2: Set ColorMode to ColorTemperatureMireds, then move ColorTemperatureMireds continuously to the requested value over TransitionTime.
    await super.moveToColorTemperature(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveToColorTemperature', request, this.context);
  }

  /**
   * Forwards MoveColorTemperature requests to the Matterbridge command handler.
   *
   * The moveColorTemperature command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.MoveColorTemperatureRequest} request - Move-color-temperature request payload.
   */
  override async moveColorTemperature(request: ColorControl.MoveColorTemperatureRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.21.6: Reject an Up or Down MoveMode with a Rate of zero with INVALID_COMMAND, otherwise set ColorMode and EnhancedColorMode to ColorTemperatureMireds and move continuously at the given rate within the requested mireds limits.
      await super.moveColorTemperature(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: moving color temperature with mode ${request.moveMode} and rate ${request.rate} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.moveColorTemperature', {
      command: 'moveColorTemperature',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: moveColorTemperature called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.21.6: Reject an Up or Down MoveMode with a Rate of zero with INVALID_COMMAND, otherwise set ColorMode and EnhancedColorMode to ColorTemperatureMireds and move continuously at the given rate within the requested mireds limits.
    await super.moveColorTemperature(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveColorTemperature', request, this.context);
  }

  /**
   * Forwards StepColorTemperature requests to the Matterbridge command handler.
   *
   * The stepColorTemperature command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.StepColorTemperatureRequest} request - Step-color-temperature request payload.
   */
  override async stepColorTemperature(request: ColorControl.StepColorTemperatureRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.22.7: Reject a StepSize of zero with INVALID_COMMAND, otherwise set ColorMode and EnhancedColorMode to ColorTemperatureMireds and move by StepSize over TransitionTime within the requested mireds limits.
      await super.stepColorTemperature(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeColorControlServer: stepping color temperature with mode ${request.stepMode} and size ${request.stepSize} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('ColorControl.stepColorTemperature', {
      command: 'stepColorTemperature',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: stepColorTemperature called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.22.7: Reject a StepSize of zero with INVALID_COMMAND, otherwise set ColorMode and EnhancedColorMode to ColorTemperatureMireds and move by StepSize over TransitionTime within the requested mireds limits.
    await super.stepColorTemperature(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'stepColorTemperature', request, this.context);
  }

  /**
   * Forwards StopMoveStep requests to the Matterbridge command handler.
   *
   * The stopMoveStep command observable added by `subscribeCommand()` is emitted last, after the command handler and the state update.
   *
   * @param {ColorControl.StopMoveStepRequest} request - Stop-move-step request payload.
   */
  override async stopMoveStep(request: ColorControl.StopMoveStepRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.20.2: Terminate any MoveTo, Move or Step in progress, leaving CurrentHue, EnhancedCurrentHue and CurrentSaturation at their present values and setting RemainingTime to 0.
      await super.stopMoveStep(request);
      return;
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeColorControlServer: stopping color move/step (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('ColorControl.stopMoveStep', {
      command: 'stopMoveStep',
      request,
      cluster: ColorControlServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ColorControl)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    device.log.debug(`MatterbridgeColorControlServer: stopMoveStep called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.20.2: Terminate any MoveTo, Move or Step in progress, leaving CurrentHue, EnhancedCurrentHue and CurrentSaturation at their present values and setting RemainingTime to 0.
    await super.stopMoveStep(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'stopMoveStep', request, this.context);
  }
}
