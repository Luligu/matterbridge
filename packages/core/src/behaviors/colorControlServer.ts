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

import type { MaybePromise } from '@matter/general';
import { ColorControlServer } from '@matter/node/behaviors/color-control';
import { OnOffServer } from '@matter/node/behaviors/on-off';
import { ColorControl } from '@matter/types/clusters/color-control';

import type { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import type { ClusterAttributeValues } from '../matterbridgeEndpointCommandHandler.js';
import { isSoftwareUpdateBoot, MatterbridgeServer } from './matterbridgeServer.js';

/**
 * ColorControl server (hue/saturation/xy/color temperature) forwarding commands to the Matterbridge command handler.
 *
 * Color Control Cluster (0x0300) commands (Matter 1.6.1):
 * (effectiveExecuteIfOff = request.optionsMask.executeIfOff ? request.optionsOverride.executeIfOff : state.options.executeIfOff)
 * (Color loop: MatterbridgeColorControlServer does not select the CL feature and the Matterbridge factories never enable it, so
 * ColorLoopSet is listed below for reference only.)
 *
 * By default, managedTransitionTimeHandling is false and matter.js applies finite targets immediately.
 * - MoveTo* and Step* commands: the attributes are set to the final target (clipped, step applied, color mode converted).
 * - MoveSaturation (Up/Down) and MoveColor: matter.js (0.18.2 and later) sets at once the end point the movement would reach:
 *   - MoveSaturation: CurrentSaturation goes to 254 (Up) or 0 (Down) (Matter 1.6.1 Application Cluster § 3.2.8.8.4: the move stops at the limit).
 *   - MoveColor: Matter requires movement until the next color cannot be implemented (Matter 1.6.1
 *     Application Cluster § 3.2.8.12.4). In unmanaged mode matter.js treats the axes independently.
 *     Each positive rate selects 65279, each negative rate selects 0 and a zero rate holds that coordinate.
 * - MoveHue and EnhancedMoveHue wrap continuously, so unmanaged mode has no final hue to apply
 *   (Matter 1.6.1 Application Cluster § 3.2.8.5.4, § 3.2.8.16.4). Switching modes can still convert the hue.
 * - MoveColorTemperature (Up/Down): colorTemperatureMireds jumps at once to request.colorTemperatureMaximumMireds/MinimumMireds
 *   (0 selects the physical limit; the result is clipped to the physical range).
 * - StopMoveStep and Move commands with Stop leave the color unchanged when no transition is running.
 *
 * In production, use subscribeCommand to forward Move/Stop after validation. Attribute changes alone cannot
 * distinguish these requests. An addCommandHandler callback runs before matter.js checks the request, even
 * when it later rejects the command or skips it because of ExecuteIfOff. Neither case emits the observable.
 * MATTERBRIDGE_CHIP_TEST enables managed transitions and bypasses both plugin callbacks.
 *
 * When ColorMode changes, its value must be copied to EnhancedColorMode (Matter 1.6.1 Application Cluster § 3.2.7.13).
 * matter.js 0.18.2 copies it for its own commands. This class repairs a stored mismatch at startup and copies it with a reaction for every
 * other change, except an EnhancedColorMode of 3 (EnhancedCurrentHueAndCurrentSaturation) that a ColorMode of 0 must not overwrite.
 * For commands that initiate movement, matter.js 0.18.2 handles the modes as follows:
 * - MoveToHue, MoveHue, StepHue and MoveToHueAndSaturation select 0 for both modes. Even when ColorMode
 *   stays at 0, matter.js switches EnhancedColorMode from 3 to 0 and derives CurrentHue from EnhancedCurrentHue
 *   before applying the request.
 *   A plugin should read CurrentHue when EnhancedColorMode is 0 and EnhancedCurrentHue when it is 3.
 * - EnhancedMoveToHue, EnhancedMoveHue, EnhancedStepHue, EnhancedMoveToHueAndSaturation and ColorLoopSet activating the loop set ColorMode
 *   to 0 and EnhancedColorMode to 3 (Matter 1.6.1 Application Cluster § 3.2.8.15.5, § 3.2.8.16.4, § 3.2.8.17.5, § 3.2.8.18.5, § 3.2.8.19.7).
 * - MoveToSaturation, MoveSaturation and StepSaturation set ColorMode to 0 and leave EnhancedColorMode at 3 when it already is 3,
 *   because ColorMode does not change.
 * - The XY commands set both to 1 (CurrentXAndCurrentY) and the color temperature commands set both to 2 (ColorTemperatureMireds).
 * - MoveHue, EnhancedMoveHue, MoveSaturation and MoveColorTemperature with MoveMode Stop, MoveColor with both rates 0 and StopMoveStep
 *   leave both unchanged (matter.js 0.18.2 and later): they only stop a movement.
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
 *     rejected if: (request.moveMode === Up || request.moveMode === Down) and request.rate === 0 (INVALID_COMMAND)
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - StepHue (0x02) [HS]:
 *     request: ColorControl.StepHueRequest {
 *       stepMode: ColorControl.StepMode (1 = Up, 3 = Down),
 *       stepSize: number (uint8),
 *       transitionTime: number (uint8, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     rejected if: request.stepSize === 0 (INVALID_COMMAND)
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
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
 *     rejected if: (request.moveMode === Up || request.moveMode === Down) and request.rate === 0 (INVALID_COMMAND)
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - StepSaturation (0x05) [HS]:
 *     request: ColorControl.StepSaturationRequest {
 *       stepMode: ColorControl.StepMode (1 = Up, 3 = Down),
 *       stepSize: number (uint8),
 *       transitionTime: number (uint8, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     rejected if: request.stepSize === 0 (INVALID_COMMAND)
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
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
 *     note: both rates 0 stop any movement of the cluster (hue, saturation, XY or color temperature), like StopMoveStep, without changing
 *       the color mode (Matter 1.6.1 Application Cluster § 3.2.8.12.4). The plugin receives moveColor, not stopMoveStep.
 *
 * - StepColor (0x09) [XY]:
 *     request: ColorControl.StepColorRequest {
 *       stepX: number (int16),
 *       stepY: number (int16),
 *       transitionTime: number (uint16, 0..65534, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     rejected if: request.stepX === 0 and request.stepY === 0 (INVALID_COMMAND)
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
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
 *     rejected if: (request.moveMode === Up || request.moveMode === Down) and request.rate === 0 (INVALID_COMMAND)
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
 *
 * - EnhancedStepHue (0x42) [EHUE]:
 *     request: ColorControl.EnhancedStepHueRequest {
 *       stepMode: ColorControl.StepMode (1 = Up, 3 = Down),
 *       stepSize: number (uint16),
 *       transitionTime: number (uint16, 0..65534, 1/10 s),
 *       optionsMask: { executeIfOff?: boolean },
 *       optionsOverride: { executeIfOff?: boolean },
 *     }
 *     rejected if: request.stepSize === 0 (INVALID_COMMAND)
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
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
 *     note: not forwarded (no override, CL feature never enabled). In matter.js 0.18.2 and later a hue command or a color mode
 *       switch also stops the loop movement, but leaves ColorLoopActive at Active.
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
 *     rejected if: (request.moveMode === Up || request.moveMode === Down) and request.rate === 0 (INVALID_COMMAND)
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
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
 *     rejected if: request.stepSize === 0 (INVALID_COMMAND)
 *     skipped if: onOff.state.onOff is false and effectiveExecuteIfOff is false (when OnOff cluster is present)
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
   * Checks whether ExecuteIfOff allows the command (Matter 1.6.1 Application Cluster § 3.2.7.11).
   *
   * matter.js 0.18.2 returns silently on a skip. Evaluate the same gate immediately before super so the
   * observable can distinguish a skip from success.
   *
   * @param {Pick<ColorControl.StopMoveStepRequest, 'optionsMask' | 'optionsOverride'>} request - The request with the OptionsMask and OptionsOverride fields.
   * @returns {boolean} True if the command passes the ExecuteIfOff check.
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
   * matter.js 0.18.2 expects aggregator-owned devices to apply their own startup state. Matterbridge
   * applies StartUpColorTemperatureMireds (CC.S.A4010, TC_CC_6_5) on endpoints with color temperature.
   * The factory default is null. A plugin or controller can supply a non-null value to select temperature
   * mode at startup, even when the restored temperature already matches.
   *
   * Matter defines the power-up behavior (Matter 1.6.1 Application Cluster § 3.2.7.23). Matterbridge also
   * applies it on program restarts (Matter 1.6.1 Core § 7.12.1) and follows matter.js in skipping it on
   * OTA reboots. The color temperature clause does not explicitly exclude OTA.
   *
   * Also clamps the restored ColorTemperatureMireds into the current physical range. ColorTemperatureMireds is
   * non-volatile while ColorTempPhysicalMinMireds/ColorTempPhysicalMaxMireds are not, so matter.js restores a value
   * stored under a previous, wider range (i.e. a plugin that now reports a narrower range) over the new defaults, and
   * the "colorTempPhysicalMinMireds to colorTempPhysicalMaxMireds" constraint, validated right after initialize(),
   * fails the whole endpoint (Luligu/matterbridge-hass#257).
   *
   * Also copies the restored ColorMode to EnhancedColorMode. Both are non-volatile, so a mismatch stored by a version
   * that did not copy it would otherwise last until the next ColorMode change.
   *
   * @returns {MaybePromise} The result of the base class initialization.
   */
  override initialize(): MaybePromise {
    // v8 ignore next - only enabled under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) this.state.managedTransitionTimeHandling = true;
    const result = super.initialize();
    const crop = (mireds: number): number => Math.min(Math.max(mireds, this.minimumColorTemperatureMireds), this.maximumColorTemperatureMireds);
    // Matter 1.6.1 Application Cluster § 3.2.7: Clamp the restored ColorTemperatureMireds to ColorTempPhysicalMinMireds..ColorTempPhysicalMaxMireds.
    if (this.features.colorTemperature) this.state.colorTemperatureMireds = crop(this.state.colorTemperatureMireds);
    if (this.features.colorTemperature && !isSoftwareUpdateBoot(this.env)) {
      const startUpMireds = this.state.startUpColorTemperatureMireds ?? null;
      if (startUpMireds !== null) {
        const targetMireds = crop(startUpMireds);
        // Matter 1.6.1 Application Cluster § 3.2.7.23: "In addition, the ColorMode and EnhancedColorMode attributes SHALL be set to 2 (ColorTemperatureMireds)." Apply both even when the temperature already matches.
        this.state.colorMode = ColorControl.ColorMode.ColorTemperatureMireds;
        this.state.enhancedColorMode = ColorControl.EnhancedColorMode.ColorTemperatureMireds;
        // Matter 1.6.1 Application Cluster § 3.2.7.23: Apply the startup temperature within the physical limits.
        this.state.colorTemperatureMireds = targetMireds;
      }
    }
    // Matter 1.6.1 Application Cluster § 3.2.7.13: Repair a restored EnhancedColorMode that does not match the restored ColorMode.
    this.#handleColorModeChanging(this.state.colorMode);
    // Matter 1.6.1 Application Cluster § 3.2.7.13: Copy ColorMode changes to EnhancedColorMode before commit so both attributes commit atomically.
    // oxlint-disable-next-line typescript/unbound-method
    this.reactTo(this.events.colorMode$Changing, this.#handleColorModeChanging);
    return result;
  }

  /**
   * Copies a ColorMode change to EnhancedColorMode, which Matter 1.6.1 Application Cluster § 3.2.7.13 requires to
   * follow it.
   *
   * matter.js 0.18.2 copies it only inside its own commands (#switchColorModeTo). This handler copies a color mode written
   * straight to the state — a plugin reporting its mode with setAttribute()/updateAttribute() — and initialize() calls it
   * once to repair the restored values. ColorMode is read-only to controllers (Matter 1.6.1 Application Cluster § 3.2.7.10).
   *
   * ColorMode 0 (CurrentHueAndCurrentSaturation) is shared by the two hue modes and an enhanced hue command selects
   * EnhancedColorMode 3 (EnhancedCurrentHueAndCurrentSaturation) with ColorMode 0, so a ColorMode of 0 leaves an
   * EnhancedColorMode of 3 untouched. The colorMode$Changing reactor runs during pre-commit (at the end of the
   * transaction), after an enhanced hue command has already settled EnhancedColorMode on 3, and updates
   * EnhancedColorMode in the same transaction so storage, subscriptions, and colorMode$Changed observers see both
   * attributes updated atomically.
   *
   * @param {ColorControl.ColorMode} colorMode - The new ColorMode value, or the restored one at startup.
   */
  #handleColorModeChanging(colorMode: ColorControl.ColorMode): void {
    const enhancedColorMode = colorMode as unknown as ColorControl.EnhancedColorMode;
    // Matter 1.6.1 Application Cluster § 3.2.7.13: ColorMode 0 (CurrentHueAndCurrentSaturation) is shared with EnhancedColorMode 3 (EnhancedCurrentHueAndCurrentSaturation), so keep 3 when it is already active.
    if (
      colorMode === ColorControl.ColorMode.CurrentHueAndCurrentSaturation &&
      this.state.enhancedColorMode === ColorControl.EnhancedColorMode.EnhancedCurrentHueAndCurrentSaturation
    )
      return;
    if (this.state.enhancedColorMode === enhancedColorMode) return;
    // Matter 1.6.1 Application Cluster § 3.2.7.13: "If the ColorMode attribute is changed, its new value SHALL be copied to the EnhancedColorMode attribute."
    this.state.enhancedColorMode = enhancedColorMode;
  }

  /**
   * Forwards MoveToHue requests to the Matterbridge command handler.
   *
   * The moveToHue observable fires after successful processing unless ExecuteIfOff skips the command.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.4.5: Set ColorMode to CurrentHueAndCurrentSaturation, then move CurrentHue continuously to the Hue field over TransitionTime.
    await super.moveToHue(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveToHue', request, this.context);
  }

  /**
   * Forwards MoveHue requests to the Matterbridge command handler.
   *
   * The moveHue observable fires after successful processing unless ExecuteIfOff skips the command.
   *
   * @param {ColorControl.MoveHueRequest} request - Move-hue request payload.
   */
  override async moveHue(request: ColorControl.MoveHueRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.5.4: Stop ignores Rate and stops hue and saturation without changing modes. Up/Down reject zero Rate with INVALID_COMMAND, otherwise select ColorMode 0 and move hue.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.5.4: Stop ignores Rate and stops hue and saturation without changing modes. Up/Down reject zero Rate with INVALID_COMMAND, otherwise select ColorMode 0 and move hue.
    await super.moveHue(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveHue', request, this.context);
  }

  /**
   * Forwards StepHue requests to the Matterbridge command handler.
   *
   * The stepHue observable fires after successful processing unless ExecuteIfOff skips the command.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.6.5: Reject a StepSize of zero with INVALID_COMMAND, otherwise set ColorMode to CurrentHueAndCurrentSaturation and move CurrentHue by StepSize over TransitionTime.
    await super.stepHue(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'stepHue', request, this.context);
  }

  /**
   * Forwards EnhancedMoveToHue requests to the Matterbridge command handler.
   *
   * The enhancedMoveToHue observable fires after successful processing unless ExecuteIfOff skips the command.
   *
   * @param {ColorControl.EnhancedMoveToHueRequest} request - Enhanced-move-to-hue request payload.
   */
  override async enhancedMoveToHue(request: ColorControl.EnhancedMoveToHueRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.15.5: Set ColorMode to 0 (CurrentHueAndCurrentSaturation) and EnhancedColorMode to 3 (EnhancedCurrentHueAndCurrentSaturation), then move EnhancedCurrentHue continuously to the EnhancedHue field over TransitionTime.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.15.5: Set ColorMode to 0 (CurrentHueAndCurrentSaturation) and EnhancedColorMode to 3 (EnhancedCurrentHueAndCurrentSaturation), then move EnhancedCurrentHue continuously to the EnhancedHue field over TransitionTime.
    await super.enhancedMoveToHue(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'enhancedMoveToHue', request, this.context);
  }

  /**
   * Forwards EnhancedMoveHue requests to the Matterbridge command handler.
   *
   * The enhancedMoveHue observable fires after successful processing unless ExecuteIfOff skips the command.
   *
   * @param {ColorControl.EnhancedMoveHueRequest} request - Enhanced-move-hue request payload.
   */
  override async enhancedMoveHue(request: ColorControl.EnhancedMoveHueRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.16.4: Stop ignores Rate and stops hue and saturation without changing modes. Up/Down reject zero Rate with INVALID_COMMAND, otherwise select ColorMode 0 and EnhancedColorMode 3 and move enhanced hue.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.16.4: Stop ignores Rate and stops hue and saturation without changing modes. Up/Down reject zero Rate with INVALID_COMMAND, otherwise select ColorMode 0 and EnhancedColorMode 3 and move enhanced hue.
    await super.enhancedMoveHue(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'enhancedMoveHue', request, this.context);
  }

  /**
   * Forwards EnhancedStepHue requests to the Matterbridge command handler.
   *
   * The enhancedStepHue observable fires after successful processing unless ExecuteIfOff skips the command.
   *
   * @param {ColorControl.EnhancedStepHueRequest} request - Enhanced-step-hue request payload.
   */
  override async enhancedStepHue(request: ColorControl.EnhancedStepHueRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.17.5: Reject zero StepSize with INVALID_COMMAND. Otherwise set ColorMode to 0 and EnhancedColorMode to 3 and step EnhancedCurrentHue over TransitionTime.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.17.5: Reject zero StepSize with INVALID_COMMAND. Otherwise set ColorMode to 0 and EnhancedColorMode to 3 and step EnhancedCurrentHue over TransitionTime.
    await super.enhancedStepHue(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'enhancedStepHue', request, this.context);
  }

  /**
   * Forwards MoveToSaturation requests to the Matterbridge command handler.
   *
   * The moveToSaturation observable fires after successful processing unless ExecuteIfOff skips the command.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.7.2: Set ColorMode to CurrentHueAndCurrentSaturation, then move CurrentSaturation continuously to the Saturation field over TransitionTime.
    await super.moveToSaturation(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveToSaturation', request, this.context);
  }

  /**
   * Forwards MoveSaturation requests to the Matterbridge command handler.
   *
   * The moveSaturation observable fires after successful processing unless ExecuteIfOff skips the command.
   *
   * @param {ColorControl.MoveSaturationRequest} request - Move-saturation request payload.
   */
  override async moveSaturation(request: ColorControl.MoveSaturationRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.8.4: Stop ignores Rate and stops hue and saturation without changing modes. Up/Down reject zero Rate with INVALID_COMMAND, otherwise select ColorMode 0 and move saturation.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.8.4: Stop ignores Rate and stops hue and saturation without changing modes. Up/Down reject zero Rate with INVALID_COMMAND, otherwise select ColorMode 0 and move saturation.
    await super.moveSaturation(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveSaturation', request, this.context);
  }

  /**
   * Forwards StepSaturation requests to the Matterbridge command handler.
   *
   * The stepSaturation observable fires after successful processing unless ExecuteIfOff skips the command.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.9.5: Reject a StepSize of zero with INVALID_COMMAND, otherwise set ColorMode to CurrentHueAndCurrentSaturation and move CurrentSaturation by StepSize over TransitionTime.
    await super.stepSaturation(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'stepSaturation', request, this.context);
  }

  /**
   * Forwards MoveToHueAndSaturation requests to the Matterbridge command handler.
   *
   * The moveToHueAndSaturation observable fires after successful processing unless ExecuteIfOff skips the command.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.10.2: Set ColorMode to CurrentHueAndCurrentSaturation, then move CurrentHue and CurrentSaturation continuously to the Hue and Saturation fields over TransitionTime.
    await super.moveToHueAndSaturation(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveToHueAndSaturation', request, this.context);
  }

  /**
   * Forwards EnhancedMoveToHueAndSaturation requests to the Matterbridge command handler.
   *
   * The enhancedMoveToHueAndSaturation observable fires after successful processing unless ExecuteIfOff skips the command.
   *
   * @param {ColorControl.EnhancedMoveToHueAndSaturationRequest} request - Enhanced-move-to-hue-and-saturation request payload.
   */
  override async enhancedMoveToHueAndSaturation(request: ColorControl.EnhancedMoveToHueAndSaturationRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.18.5: Set ColorMode to 0 (CurrentHueAndCurrentSaturation) and EnhancedColorMode to 3 (EnhancedCurrentHueAndCurrentSaturation), then move EnhancedCurrentHue and CurrentSaturation continuously to the EnhancedHue and Saturation fields over TransitionTime.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.18.5: Set ColorMode to 0 (CurrentHueAndCurrentSaturation) and EnhancedColorMode to 3 (EnhancedCurrentHueAndCurrentSaturation), then move EnhancedCurrentHue and CurrentSaturation continuously to the EnhancedHue and Saturation fields over TransitionTime.
    await super.enhancedMoveToHueAndSaturation(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'enhancedMoveToHueAndSaturation', request, this.context);
  }

  /**
   * Forwards MoveToColor requests to the Matterbridge command handler.
   *
   * The moveToColor observable fires after successful processing unless ExecuteIfOff skips the command.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.11.2: Set ColorMode to CurrentXAndCurrentY, then move CurrentX and CurrentY continuously to the ColorX and ColorY fields over TransitionTime.
    await super.moveToColor(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveToColor', request, this.context);
  }

  /**
   * Forwards MoveColor requests to the Matterbridge command handler.
   *
   * The moveColor observable fires after successful processing unless ExecuteIfOff skips the command.
   *
   * @param {ColorControl.MoveColorRequest} request - Move-color request payload.
   */
  override async moveColor(request: ColorControl.MoveColorRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.12.4: Two zero rates stop the previous operation without changing modes. Otherwise set ColorMode to 1 and move CurrentX and CurrentY at the requested rates.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.12.4: Two zero rates stop the previous operation without changing modes. Otherwise set ColorMode to 1 and move CurrentX and CurrentY at the requested rates.
    await super.moveColor(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveColor', request, this.context);
  }

  /**
   * Forwards StepColor requests to the Matterbridge command handler.
   *
   * The stepColor observable fires after successful processing unless ExecuteIfOff skips the command.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.13.4: Reject a StepX and StepY both of zero with INVALID_COMMAND, otherwise set ColorMode to CurrentXAndCurrentY and move CurrentX and CurrentY by the step over TransitionTime.
    await super.stepColor(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'stepColor', request, this.context);
  }

  /**
   * Forwards MoveToColorTemperature requests to the Matterbridge command handler.
   *
   * The moveToColorTemperature observable fires after successful processing unless ExecuteIfOff skips the command.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.14.2: Set ColorMode to ColorTemperatureMireds, then move ColorTemperatureMireds continuously to the requested value over TransitionTime.
    await super.moveToColorTemperature(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveToColorTemperature', request, this.context);
  }

  /**
   * Forwards MoveColorTemperature requests to the Matterbridge command handler.
   *
   * The moveColorTemperature observable fires after successful processing unless ExecuteIfOff skips the command.
   *
   * @param {ColorControl.MoveColorTemperatureRequest} request - Move-color-temperature request payload.
   */
  override async moveColorTemperature(request: ColorControl.MoveColorTemperatureRequest): Promise<void> {
    // v8 ignore next - forwarder gated off under MATTERBRIDGE_CHIP_TEST
    if (process.env.MATTERBRIDGE_CHIP_TEST) {
      // Matter 1.6.1 Application Cluster § 3.2.8.21.6: Stop ignores Rate and stops temperature movement without changing modes. Up/Down reject zero Rate with INVALID_COMMAND, otherwise set both modes to 2 and move within the requested mireds limits.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.21.6: Stop ignores Rate and stops temperature movement without changing modes. Up/Down reject zero Rate with INVALID_COMMAND, otherwise set both modes to 2 and move within the requested mireds limits.
    await super.moveColorTemperature(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'moveColorTemperature', request, this.context);
  }

  /**
   * Forwards StepColorTemperature requests to the Matterbridge command handler.
   *
   * The stepColorTemperature observable fires after successful processing unless ExecuteIfOff skips the command.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.22.7: Reject a StepSize of zero with INVALID_COMMAND, otherwise set ColorMode and EnhancedColorMode to ColorTemperatureMireds and move by StepSize over TransitionTime within the requested mireds limits.
    await super.stepColorTemperature(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'stepColorTemperature', request, this.context);
  }

  /**
   * Forwards StopMoveStep requests to the Matterbridge command handler.
   *
   * The stopMoveStep observable fires after successful processing unless ExecuteIfOff skips the command.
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
    // Matter 1.6.1 Application Cluster § 3.2.7.11: Check the effective ExecuteIfOff bit before processing a command while off.
    const executes = this.#executesIfOff(request);
    // Matter 1.6.1 Application Cluster § 3.2.8.20.2: Terminate any MoveTo, Move or Step in progress, leaving CurrentHue, EnhancedCurrentHue and CurrentSaturation at their present values and setting RemainingTime to 0.
    await super.stopMoveStep(request);
    // matter.js returns silently on the ExecuteIfOff skip: emit only when the command was executed.
    if (executes) this.endpoint.emitCommand(ColorControl, 'stopMoveStep', request, this.context);
  }
}
