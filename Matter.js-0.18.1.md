# Matter.js 0.18.1

This file tracks the matter.js 0.18.1 changes compared with 0.18.0 that matter for Matterbridge.

Audited on November 26, 2026, against the published `@matter/*` 0.18.1 packages that Matterbridge now depends on.

## Thermostat behavior changes

| Area                       | Change from 0.18.0                                                                                                                                                                                                                                                                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Schedules                  | Native persisted schedules, atomic writes, generated handles and SetActiveScheduleRequest handling. Validation covers total/per-mode capacities, transition counts, day masks, overlapping same-time transitions, preset references, supported names/modes, setpoint bounds and deadband. Built-in and active schedules are protected against removal. |
| Schedule execution         | Activation only records the schedule handle. The application still supplies time synchronization, evaluates transitions against local time/day/DST, applies each transition's preset, system mode or setpoints, and reports schedule-originated setpoint changes.                                                                                      |
| Suggestions                | Native add/remove commands, automatic expiration and current-suggestion selection/application. Timers and state reactions re-evaluate suggestions at activation/expiration, startup, node online, time synchronization changes and relevant attribute changes.                                                                                         |
| Time synchronization       | Adding a suggestion rejects with INVALID_IN_STATE when time is unsynchronized. The default checks TimeSynchronization UTCTime when that cluster exists; otherwise it trusts the host clock once it reads 2025 or later.                                                                                                                                |
| Holds and manual overrides | Manual preset/setpoint changes can override the current suggestion. Hold handling determines when following resumes, and the override persists across restart while its suggestion remains current.                                                                                                                                                    |
| Presets                    | Activation retains the handle and clamps the preset's setpoints to limits. Direct writes to current-occupancy setpoints can clear the active handle; preset-activation transactions and internal reconciliation preserve it. Handle validation precedes capacity checks.                                                                               |
| Events                     | Generates thermostat events after committed changes. Events require the separate `thermostat-events` forward feature and enabled event elements. LocalTemperatureChange uses a configurable threshold and a minimum 60-second interval.                                                                                                                |
| Control sequence           | Shared rules enforce allowed heating/cooling modes. CoolingWithReheat is treated as a sequence without heating.                                                                                                                                                                                                                                        |
| Initialization             | Clears active handles that reference no stored entry, validates configured schedules and raises certain capacity limits to cover already-stored entries. Legacy MinSetpointDeadBand values above 127 are reset to 20.                                                                                                                                  |
| Atomic-write errors        | A competing peer receives BUSY specifically for Presets; other affected attributes use INVALID_IN_STATE.                                                                                                                                                                                                                                               |

MatterScheduleConfiguration is no longer gated: the `thermostat-msch` forward feature of the dev source was removed before the release, so schedule endpoints initialize normally.

Relevant upstream changes: [matter-js/matter.js#4467](https://github.com/matter-js/matter.js/pull/4467) (schedules), [matter-js/matter.js#4993](https://github.com/matter-js/matter.js/pull/4993) (suggestions), [matter-js/matter.js#4990](https://github.com/matter-js/matter.js/pull/4990) (events), [matter-js/matter.js#4979](https://github.com/matter-js/matter.js/pull/4979) (preset validation), and [matter-js/matter.js#5000](https://github.com/matter-js/matter.js/pull/5000) (CoolingWithReheat).

## Matterbridge integration

`MatterbridgeThermostatServer` now delegates schedules, presets and suggestions to matter.js. Each command override logs, forwards the request to the plugin command handler, calls the matching `super` method with the request unchanged, then emits the command observable. Matterbridge no longer keeps its own suggestion list, expiration, re-evaluation or Presets-removal cascade.

| Command                    | Delegated validation and state (Matter 1.6.1)                                                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SetActivePresetRequest     | INVALID_COMMAND for an unknown handle (§ 4.3.12.3.2); sets ActivePresetHandle and moves the setpoints to the preset.                                              |
| SetActiveScheduleRequest   | INVALID_COMMAND for an unknown handle (§ 4.3.12.2.2); stores ActiveScheduleHandle only.                                                                           |
| AddThermostatSuggestion    | INVALID_IN_STATE, NOT_FOUND, RESOURCE_EXHAUSTED and INVALID_COMMAND in the order of § 4.3.12.4.4; appends the entry and re-evaluates CurrentThermostatSuggestion. |
| RemoveThermostatSuggestion | NOT_FOUND for an unknown UniqueID (§ 4.3.12.6.2); removes the entry and re-evaluates CurrentThermostatSuggestion.                                                 |

What this means for plugins:

- The plugin command handler runs before validation, so it is a notification: it also runs for requests that matter.js then rejects.
- Following a suggestion activates its preset through `handleSetActivePresetRequest()`, not `setActivePresetRequest()`, so the plugin `Thermostat.setActivePresetRequest` handler is not called. This happens on add/remove, at each EffectiveTime and ExpirationTime, and at startup. Removing the current suggestion may activate the preset of another current suggestion; with none, ActivePresetHandle stays as it is.
- Plugins observe these changes by subscribing to `activePresetHandle`, `occupiedHeatingSetpoint` and `occupiedCoolingSetpoint`. `context.fabric === undefined` identifies a change matter.js made itself.
- Plugins that run schedules apply each transition themselves: its preset (ActivePresetHandle), system mode or setpoints.
- matter.js stores request byte arrays (handles) by reference, as it does internally. A caller that later mutates a request array it passed in also mutates the stored attribute.

## Verification

- Vitest `thermostatServer.test.ts` and `matterbridgeEndpoint-default.test.ts`: 109 tests pass. Bun: 107 tests pass.
- CHIP conformance, with the local build and matter.js 0.18.1 synced into the `chip-test` container: all 15 runnable thermostat tests pass on endpoints 901, 9011, 9012, 9013, 9014 and 9015 (`Test_TC_TSTAT_2_1`, `TC_TSTAT_2_2.py`, `TC_TSTAT_4_2.py` on 9013 and 9015, `TC_TSTAT_4_3.py` on 9015). The `TC_TSTAT_4_3.py` rejections now come from matter.js.
- Demo devices: no drift. matter.js logs no thermostat warnings at startup, and the suggestions demo device meets the new MaxThermostatSuggestions minimum of 5.

## Open issue: suggestion re-evaluation on every UTCTime change

matter.js re-evaluates the suggestions on every `utcTime$Changed` of a TimeSynchronization cluster on the node, synchronously, in the transaction that changed UTCTime. `MatterbridgeTimeSynchronizationServer.updateClock()` writes UTCTime every second, so every ThermostatSuggestions endpoint is re-evaluated every second. When a client command holds the thermostat lock at that moment, the reaction fails:

```text
Error in Matterbridge.timeSynchronization.events.utcTime$Changed observer … [synchronous-transaction-conflict]
reactor<ThermostatSuggestions.thermostat.#reevaluateSuggestions>: Cannot lock …thermostat.state synchronously
```

- Scope: only nodes with the TimeSynchronization cluster on the root (`--root-camera` or `MATTERBRIDGE_CHIP_TEST`) and a ThermostatSuggestions endpoint.
- Impact: an occasional logged error and a skipped clock tick; no CHIP test failed. The per-second re-evaluation is redundant, since matter.js already runs a timer for each EffectiveTime and ExpirationTime.
- Proposed upstream fix: re-evaluate only when UTCTime switches between null and non-null, or run the reaction in its own transaction (`offline: true`).

## Energy EVSE `SetTargets` conformance

Matter 1.6.1 Application Cluster § 9.3.9.5.2 requires `RESOURCE_EXHAUSTED` (`0x89`) when a `SetTargets` request exceeds the EVSE's charging-target capacity. Matter.js 0.18.1 rejects an 11-target daily list during TLV validation with `CONSTRAINT_ERROR` (`0x87`) before the server method runs, which fails CHIP `TC_EEVSE_2_3` step 19.

Matterbridge uses command-level `Supervision` to route `SetTargets` through model validation and lets the EVSE server enforce the nested 10-target limit. The hook also maps the model validator's missing-`TargetSoC` error to `INVALID_COMMAND` (`0x85`) when SoC reporting is enabled, as required by § 9.3.7.6. Duplicate days still return `CONSTRAINT_ERROR`.

CHIP `TC_EEVSE_2_3` passes on the base (1401) and complete (14011) EVSE endpoints with this workaround.

## Closure Dimension `SetTarget.Speed` conformance

[Matter.js #5012](https://github.com/matter-js/matter.js/pull/5012) rejects undefined command enum values before dispatch. Matter 1.6.1 Application Cluster § 5.5.8.1.3 requires Closure Dimension to ignore an invalid `SetTarget.Speed` value when the endpoint lacks the Speed feature. Without the override, CHIP `TC_CLDIM_3_3` step 10 receives `CONSTRAINT_ERROR` instead of `SUCCESS`.

`MatterbridgeClosureDimensionServer` uses field-level `Supervision` to defer `SetTarget.Speed` validation to its handler. The handler ignores the field when Speed is unsupported and rejects undefined values with `CONSTRAINT_ERROR` when Speed is supported.

## mDNS multi-ServerNode responder fix (Matterbridge childbridge mode and bridge mode with ServerNode devices)

0.18.1 fixes a long-standing bug: a record-identity collision that can suppress discovery responses for all but one ServerNode registered with a shared responder.

In 0.18.0, duplicate-response suppression identifies a record using its name, class, type and interface, but not its contents. Multiple service instances publish PTR records under the same service type, such as `_matter._tcp.local`, with different instance targets. After the first instance is answered, later instances can be mistaken for already-answered records.

The new `InterfaceResponder` identifies records by name, type, class **and record contents**, including the PTR target, and processes all registered services. `MdnsServerTest.ts` includes the regression test `answers a pointer query with the pointer of every service of the type`, which asserts both registered service targets are returned.

This implementation is present in [matter-js/matter.js#4842](https://github.com/matter-js/matter.js/pull/4842). The related [matter-js/matter.js#4844](https://github.com/matter-js/matter.js/pull/4844) prevents withdrawal of shared host-address records while another registered service still publishes them. Together these address query suppression and one service's shutdown invalidating another service's discovery records.

Verification here is source and regression-test inspection, not execution of the upstream mDNS tests or a live multi-ServerNode network test.

## Access Control `Removed` event leaks wrong fabric's ACL entry

In `@matter/node` 0.18.1 (`packages/node/src/behaviors/access-control/AccessControlServer.ts`, `#handleAccessControlListChange`), the removal loop iterates `j` over the writing fabric's filtered `oldFabricAcls` array, but emits `latestValue: oldValue[j]` from the unfiltered multi-fabric `oldValue` array.

- Scope: any node with more than one fabric whenever a fabric's ACL shrinks (including legacy list writes that clear to `[]` before appending).
- Impact: `AccessControlEntryChanged` (`ChangeType.Removed`) emits another fabric's `AccessControlEntryStruct` (typically Fabric 1's entry) inside a Fabric-Sensitive event stamped with the writing fabric's `fabricIndex`, violating Matter 1.6.1 Core Spec § 9.10.9.1 and leaking cross-fabric ACL data. This blocks CHIP `TC_ACL_2_6.py` (Run 2 legacy list encoding on multi-fabric setups) and `TC_ACL_2_8.py`.
- Upstream fix: fixed on `matter.js` `main` in [matter-js/matter.js#5113](https://github.com/matter-js/matter.js/pull/5113) (`oldValue[j]` → `oldFabricAcls[j]`), included in `0.18.2-alpha.0` and slated for `0.18.2`. Once Matterbridge updates to `0.18.2`, `TC_ACL_2_6.py` (with `resetBefore` + `unpairBefore` + `pairBefore`) and `TC_ACL_2_8.py` can be enabled in `chipTests.json`.

## OnOff conformance bugs

Audit of `@matter/node` and `@matter/model` 0.18.1 against the Matter 1.6.1 Application Cluster specification, covering production Matterbridge (`managedTransitionTimeHandling = false`) and `MATTERBRIDGE_CHIP_TEST` (managed transitions enabled).

1. **`OnOffServer.onWithRecallGlobalScene()` unconditionally calls `this.on()`** (`OnOffServer.ts` L171–L191)
   - **Spec (Matter 1.6.1 Application Cluster § 1.5.7.5.1)**: `OnOff` should come from the recalled global scene, not an unconditional `On` (missing-scene fallback is unspecified).
   - **`matter.js`**: Always calls `await this.on()` after `recallGlobalScene()`, forcing `OnOff = true` even if the stored scene had `OnOff = false` (or no scene existed), and emitting `on`/`off` from the scene, then `on`, then `onWithRecallGlobalScene`.
   - **Impact**: `OnOff` is always committed as `true` for `onWithRecallGlobalScene` even when the stored scene had `OnOff = false`, and plugins observing `onWithRecallGlobalScene` or `on` see an unconditional turn-on.

## LevelControl conformance bugs

1. **`Step` / `StepWithOnOff` with `stepSize === 0` is not rejected** (`LevelControlServer.ts` L414–L479)
   - **Spec (Matter 1.6.1 Application Cluster § 1.6.7.3.4 and § 1.6.7.6)**: `StepSize == 0` SHALL have no effect and return `INVALID_COMMAND` before Options processing.
   - **`matter.js`**: `@matter/model` has no `min: 1` constraint on `StepSize`, and `step()` / `stepWithOnOff()` / `stepLogic()` never check `stepSize === 0` (unlike `move()` / `moveWithOnOff()`, which reject `rate === 0` with `Status.InvalidCommand`).
   - **Impact**: On a dimmable light (`OnOff = false`, `CurrentLevel = 127`), `stepWithOnOff(Up, stepSize = 0)` succeeds, sets `OnOff = true`, emits `stepWithOnOff`, and triggers plugin command handlers. `MatterbridgeLevelControlServer` JSDoc lists `stepSize === 0` as a skip case, but does not guard it before `super`.

2. **`*WithOnOff` commands do not update `GlobalSceneControl`, `OnTime`, or `OffWaitTime`** (`LevelControlServer.ts` L597–L633)
   - **Spec (Matter 1.6.1 Application Cluster § 1.6.4.1.4, § 1.5.6.3 and § 1.5.8 Figure 2)**: Any `*WithOnOff` command that sets `OnOff = TRUE` SHALL set `GlobalSceneControl = TRUE` and clear `OffWaitTime = 0` (when `OnTime == 0`); setting `OnOff = FALSE` SHALL clear `OnTime = 0` and enter Delayed Off if `OffWaitTime > 0` (whereas turning off from ordinary On goes directly to Off).
   - **`matter.js`**: `#turnOnForLevel()` writes `onOff.state.onOff = true` and `#coupleOnCommit()` writes `onOff.state.onOff = false` directly, bypassing `OnOffServer.on()` / `off()`.
   - **Impact**: Matter-side scene and timer attributes go stale (e.g., `GlobalSceneControl` can stay `false` after a `*WithOnOff` turn-on, causing a later `onWithRecallGlobalScene` to execute instead of being discarded).

3. **`#turnOnForLevel()` applies `OnLevel` on LevelControl `*WithOnOff` commands** (`LevelControlServer.ts` L597–L618)
   - **Spec (Matter 1.6.1 Application Cluster § 1.6.6.11)**: `OnLevel` applies only when `OnOff` becomes `TRUE` _"as a result of processing an On/Off cluster command"_.
   - **`matter.js`**: Calls `handleOnOffChange(true)` when `onLevel !== null`, transiently setting `currentLevel = onLevel` before `Transitions.start()` overwrites it with `targetLevel`.
   - **Impact**: Internal discrepancy with no observable effect when `managedTransitionTimeHandling = false` (immediate transition overwrites it in the same transaction) or when `OnLevel` is `null`.

4. **`#optionsAllowExecution()` checks `this.features.onOff`** (`LevelControlServer.ts` L729–L736)
   - **Spec (Matter 1.6.1 Application Cluster § 1.6.4.1.3 and § 1.6.6.9)**: `ExecuteIfOff = 0` must still block non-WithOnOff commands when `OnOff` is on the same endpoint and `FALSE`, even when `OO` is not set.
   - **Impact**: Upstream defect affecting endpoints that have an `OnOff` cluster alongside `LevelControl` without the `OO` feature (`MatterbridgeLevelControlServer.#executesIfOff()` mirrors this check).

5. **`moveToLevel` / `moveToLevelWithOnOff` with `currentLevel === null` and non-zero `transitionTime`** (`LevelControlServer.ts` L326–L342, L529–L550)
   - **Spec (Matter 1.6.1 Application Cluster § 1.6.4.2 and § 1.6.7.1.1)**: `CurrentLevel` may be `null`, and `MoveToLevel` defines no rejection for that state.
   - **`matter.js`**: Even with `managedTransitionTimeHandling = false`, `transition()` evaluates the `effectiveRate` closure using the numeric `this.currentLevel` getter before `Transitions.start()` checks `manageTransitions`, throwing `Status.Failure` if `currentLevel === null`.
   - **Impact**: `moveToLevelWithOnOff(100, transitionTime = 10)` throws `Failure` and emits nothing, whereas `transitionTime = 0` succeeds (`CurrentLevel = 100`, `OnOff = true`).

## ColorControl conformance bugs

### Color Temperature (CT)

1. **`moveColorTemperature` with `MoveMode.Stop` calls `stopHueAndSaturationMovement()` instead of stopping `colorTemperatureMireds`** (`ColorControlServer.ts` L1273–L1276, L501–L505)
   - **Spec (Matter 1.6.1 Application Cluster § 3.2.8.21.6 and § 3.2.7.4)**: `MoveMode == Stop` SHALL stop an ongoing color temperature move and clear `RemainingTime`, or have no effect if not moving.
   - **`matter.js`**: Calls `this.stopHueAndSaturationMovement()`, which only stops `currentHue`, `enhancedCurrentHue`, and `currentSaturation` — never `colorTemperatureMireds` — and never calls `#endTransitions()` to reset `RemainingTime` to `0` (`stopMoveStep()` handles this properly).
   - **Impact**: Masked in production (`managedTransitionTimeHandling = false`), but breaks `MoveColorTemperature(Stop)` when managed transitions are enabled (e.g., `MATTERBRIDGE_CHIP_TEST`).

2. **`moveColorTemperature` with `MoveMode.Stop` unconditionally switches `ColorMode` / `EnhancedColorMode` to `ColorTemperatureMireds`** (`ColorControlServer.ts` L1273–L1276)
   - **Spec (Matter 1.6.1 Application Cluster § 3.2.8.21.6)**: Setting `ColorMode` and `EnhancedColorMode` to `ColorTemperatureMireds` applies only when `MoveMode` is `Up` (1) or `Down` (3) with `Rate != 0`; `MoveMode == Stop` (0) when idle SHALL have no effect.
   - **`matter.js`**: Calls `this.setColorMode(ColorControl.ColorMode.ColorTemperatureMireds)` before checking `moveMode === ColorControl.MoveMode.Stop`.
   - **Impact**: Affects extended color lights in production: `moveColorTemperature(Stop)` from `HS` or `XY` mode switches both modes to CT, converts the current color, and can cause a plugin's `moveColorTemperature` listener to send an unintended color-temperature or white update to the device. Best fixed in `MatterbridgeColorControlServer.moveColorTemperature()` by handling `Stop` before `super` without the mode switch.

3. **`moveColorTemperature` and `stepColorTemperature` can move in the opposite direction when `ColorTemperatureMireds` is already outside the command's min/max bounds** (`ColorControlServer.ts` L1308–L1325, L1382–L1404)
   - **Spec (Matter 1.6.1 Application Cluster § 3.2.8.21.3, § 3.2.8.21.4, § 3.2.8.21.6, § 3.2.8.22.4, § 3.2.8.22.5 and § 3.2.8.22.7)**: `Up` increases mireds up to the upper bound and stops; `Down` decreases mireds down to the lower bound and stops. However, § 3.2.8.21.3, § 3.2.8.21.4, § 3.2.8.22.4 and § 3.2.8.22.5 also state the invariant `ColorTemperatureMireds <= ColorTemperatureMaximumMireds` and require clipping to satisfy it, leaving a spec ambiguity with no defined error status.
   - **`matter.js`**: `moveColorTemperatureLogic()` unconditionally sets `targetValue` to `colorTemperatureMaximumMireds` (`Up`) or `colorTemperatureMinimumMireds` (`Down`), and `stepColorTemperatureLogic()` clamps `current + stepSize * direction` to `[min, max]` before starting the transition.
   - **Impact**: From `400` mireds with `Up` and `colorTemperatureMaximumMireds = 300`, both `managedTransitionTimeHandling = false` and `managedTransitionTimeHandling = true` clamp backward to the explicit target `300` (rather than overshooting to `ColorTempPhysicalMaxMireds`).

4. **`moveToColorTemperatureLogic()` computes transition rate from uncropped `targetMireds`** (`ColorControlServer.ts` L974–L981)
   - **Spec (Matter 1.6.1 Application Cluster § 3.2.8.14.2)**: Out-of-range targets SHALL be clipped to `[ColorTempPhysicalMinMireds, ColorTempPhysicalMaxMireds]` as the final target and reached over `TransitionTime`.
   - **`matter.js`**: Computes `changePerS = (targetMireds - current) / transitionTime * 10` before clamping. (`StepColorTemperature` also computes its rate from the full `StepSize` after clipping the target, though § 3.2.8.22.3 makes the early-finish requirement arguable there.)
   - **Impact**: No effect when `managedTransitionTimeHandling = false` (`Transitions.start()` clamps `targetValue` on the immediate path), but when managed transitions are enabled, out-of-range targets finish early.

5. **`initializeColorTemperature()` skips bridged endpoints and guards `ColorMode` updates on value change** (`ColorControlServer.ts` L376–L393)
   - **Spec (Matter 1.6.1 Application Cluster § 3.2.7.23)**: `StartUpColorTemperatureMireds` applies on non-OTA restarts (including bridged devices) and SHALL unconditionally set `ColorMode` and `EnhancedColorMode` to `ColorTemperatureMireds` when non-null.
   - **`matter.js`**: Skips endpoints owned by `AggregatorEndpoint` and skips writing `colorMode` / `enhancedColorMode` if `targetMiredsValue === currentMiredsValue`.
   - **Impact**: Already worked around in `MatterbridgeColorControlServer.initialize()`.

6. **`MIN_TEMPERATURE_VALUE` is `0` instead of `1`** (`ColorControlServer.ts` L54, L239–L243, L1691–L1694)
   - **Spec (Matter 1.6.1 Application Cluster § 3.2.7.9 and § 3.2.7.20)**: `ColorTempPhysicalMinMireds` and `ColorTemperatureMireds` have minimum `1` (mired `0` is undefined / division by zero in `1,000,000 / mireds`).
   - **`matter.js`**: Uses `MIN_TEMPERATURE_VALUE = 0` when `colorTempPhysicalMinMireds === 0`, even though `@matter/model` constrains `ColorTempPhysicalMinMireds` to `1..65279`.
   - **Impact**: Fallback inconsistency only, unreachable when `colorTempPhysicalMinMireds` is set to a valid `>= 1` value.

### Hue / Saturation and XY (HS + XY)

1. **`switchColorMode()` from `XY` to `HS` calls `hsvToXy(this.x, this.y)` instead of `xyToHsv(this.x, this.y)`** (`ColorControlServer.ts` L1491–L1496)
   - **Spec (Matter 1.6.1 Application Cluster § 3.2.8.2)**: When changing from `CurrentXAndCurrentY` to `CurrentHueAndCurrentSaturation`, the starting color is formed by calculating `CurrentHue` and `CurrentSaturation` from `CurrentX` and `CurrentY`.
   - **`matter.js`**: `xyToHsv` is exported by `ColorConversionUtils.ts` (L30–L34), but `ColorControlServer.ts` does not import it and instead calls `hsvToXy(this.x, this.y)`. Passing `x, y ∈ [0, 1]` as `(hue, saturation)` treats `x` as a `0..1°` red hue, so every color becomes `currentHue = 0` and `currentSaturation ≈ 80` (pale red):

     | xy                  | Bug (hue / saturation) | `xyToHsv` (hue / saturation) |
     | ------------------- | ---------------------- | ---------------------------- |
     | green 0.17, 0.7     | 0 / 78                 | 96 / 254                     |
     | blue 0.153, 0.048   | 0 / 83                 | 180 / 251                    |
     | red 0.7006, 0.2993  | 0 / 82                 | 254 / 254                    |
     | white 0.3127, 0.329 | 0 / 81                 | 130 / 10                     |

   - **Impact**: Hits production on any extended color light in `XY` mode when an HS command that preserves one component arrives (`moveToHue`, `moveToSaturation`, `stepHue`, `stepSaturation`, `moveSaturation`, or `moveHue(Stop)`), producing a corrupted red-tinted or desaturated color. Best fixed in `MatterbridgeColorControlServer.switchColorMode()` until fixed upstream.

2. **`moveHue(Stop)` and `moveSaturation(Stop)` unconditionally switch `ColorMode` / `EnhancedColorMode` to `CurrentHueAndCurrentSaturation` and do not clear `RemainingTime`** (`ColorControlServer.ts` L464–L467, L635–L638, L501–L505; `Transitions.ts` L263–L284)
   - **Spec (Matter 1.6.1 Application Cluster § 3.2.8.5.4, § 3.2.8.8.4 and § 3.2.7.4)**: Setting `ColorMode` to `CurrentHueAndCurrentSaturation` applies only when `MoveMode` is `Up` (1) or `Down` (3) with `Rate != 0`; `MoveMode == Stop` (0) while idle SHALL have no effect, and while moving SHALL stop hue/saturation transitions and report `RemainingTime = 0` when no other transition remains.
   - **`matter.js`**: Both methods call `this.setColorMode(ColorControl.ColorMode.CurrentHueAndCurrentSaturation)` before checking `moveMode === ColorControl.MoveMode.Stop`, and then call `stopHueAndSaturationMovement()`, which calls `transitions.stop(...)` rather than `cancel(...)` / `#endTransitions()`.
   - **Impact**:
     - **Production**: `moveSaturation(Stop)` or `moveHue(Stop)` from `CT` or `XY` mode switches both modes to `HS`, converts the color (hitting bug 1 from `XY`), corrupts Matter attributes (`colorMode`, `currentHue`, `currentSaturation`), and can cause plugin listeners to forward an unintended color update to the device. Best fixed in `MatterbridgeColorControlServer.moveHue()` and `moveSaturation()` by handling `Stop` before `super` without the mode switch.
     - **Managed transitions (`MATTERBRIDGE_CHIP_TEST`)**: Stopping an active hue/saturation transition does not emit `RemainingTime = 0` (though a direct read returns `0`).

3. **`#getHueDistanceByDirection()` miscomputes distance for `CurrentHue` / `EnhancedCurrentHue` wrap-around and midpoint ties** (`ColorControlServer.ts` L1612–L1635)
   - **Spec (Matter 1.6.1 Application Cluster § 3.2.8.4.5 and § 3.2.7.2)**: `MoveToHue` moves along `Shortest`, `Longest`, `Up`, or `Down`; when both distances are equal, `Up` SHALL be taken. Under § 3.2.7.2, `CurrentHue` `0` and `254` represent the same angle (a 254-position ring), while `EnhancedCurrentHue` has a 65536-position ring.
   - **`matter.js`**:
     - L1613 computes `(targetHue > currentHue ? targetHue : max + targetHue + 1) - currentHue`. For `targetHue === currentHue`, `distance` is `max + 1`, making `if (distance === 0) return 0` unreachable (though `Transitions.start()` returns early before using the rate when `currentValue === targetValue`).
     - On `CurrentHue` (254-position ring), the `Up` wrap `max + targetHue + 1` is off by 1 (e.g., `250 → 10 Up` gives `15` instead of `14`), and `Longest` picks `Down` on an exact `0 → 127` tie (`127 > 127` is false).
     - On `EnhancedCurrentHue` (65536-position ring), `Down` / `Shortest` / `Longest` are off by 1 (`-(max - distance)` instead of `-(max + 1 - distance)`), and `Shortest` picks `Down` on an exact `0 → 32768` tie (`32768 > 32767.5`).
   - **Impact**: Masked in production (`managedTransitionTimeHandling = false`, `Transitions.start()` jumps directly to `targetValue`); affects `MATTERBRIDGE_CHIP_TEST` and other managed-transition environments.

4. **`moveHueLogic()`, `moveSaturationLogic()`, and `moveColorLogic()` are no-ops when `managedTransitionTimeHandling === false`** (`ColorControlServer.ts` L485–L493, L653–L659, L859–L880; `Transitions.ts` L133–L136)
   - **`matter.js`**: All three start transitions without a `targetValue`, and `Transitions.start()` returns immediately when `!manageTransitions && targetValue === undefined`.
   - **Impact**: Already worked around in `MatterbridgeColorControlServer` for `moveSaturationLogic()` (`254` / `0`) and `moveColorLogic()` (`65279` / `0` per nonzero-rate axis); `moveHue` wraps continuously with no endpoint.

5. **`stepSaturationLogic()` and `stepColorLogic()` compute transition rate from unclamped step deltas** (`ColorControlServer.ts` L696–L711, L918–L941)
   - **Spec (Matter 1.6.1 Application Cluster § 3.2.8.9.3 and § 3.2.8.13.2)**: Clipped steps reach the range boundary. With `managedTransitionTimeHandling = false`, `Transitions.start()` clamps `targetValue` immediately (no production impact). With managed transitions enabled, a clipped step finishes early (clearer for `StepColor` per § 3.2.8.13.2; open to interpretation for `StepSaturation` per § 3.2.8.9.3).

6. **`#applySceneValues()` gates `values.enhancedColorMode` on `this.features.enhancedHue` and passes milliseconds unchanged to non-HS branches** (`ColorControlServer.ts` L1854–L1904)
   - **Spec (Matter 1.6.1 Application Cluster § 3.2.7.1 and § 1.4.7.5.4)**: `EnhancedColorMode` is a scene field with no feature condition (`CurrentHue` has no Scene quality; only `EnhancedCurrentHue` does). Scene `TransitionTime` is in milliseconds, whereas `*Logic()` methods expect tenths of a second (`changePerS = Δ / transitionTime * 10`).
   - **`matter.js`**: Endpoints without `EHUE` ignore `values.enhancedColorMode` and always recall as `HS`, and the ordinary recall branches never set `colorMode` / `enhancedColorMode`. Meanwhile, `transitionTime / 100` in the `HS` branch (L1883) is the correct ms-to-tenths conversion, whereas the `XY`, `CT`, and enhanced `HS` branches (L1888, L1893, L1898–L1902) pass milliseconds unchanged (100× too slow with managed transitions).
   - **Impact**: Production applies the target at once, and scene recall changes state through `*Logic()` without emitting commands to `subscribeCommand()` listeners.

7. **`moveColor(0, 0)` and `moveHue(Stop)` / `moveSaturation(Stop)` stop an active color loop** (`ColorControlServer.ts` L501–L505, L828–L830, L843–L848)
   - **Spec (Matter 1.6.1 Application Cluster § 3.2.8.1)**: An active color loop SHALL only be stopped by `ColorLoopSet(Deactivate)`.
   - **`matter.js`**: `stopHueAndSaturationMovement()` unconditionally stops `enhancedCurrentHue` (unlike `stopMoveStepLogic()`, which checks `colorLoopActive !== Active`).
   - **Impact**: Affects endpoints with `CL` and `EHUE` enabled when a color loop is active.

8. **Minor: `#invalidateScenes()` is omitted in commands modifying Scene-quality attributes** (`ColorControlServer.ts` L597, L732, L779, L1079, L1145)
   - **Spec (Matter 1.6.1 Application Cluster § 1.4.7.2.4)**: `SceneValid = false` is required whenever an attribute with the Scene quality changes (`ScenesManagementServer` declares `endpointSceneAttributeObservers` but never populates it).
   - **`matter.js`**: Only `moveToSaturation`, `moveToHueAndSaturation`, `moveToColor`, `enhancedMoveToHueAndSaturation`, and `colorLoopSet` call `#invalidateScenes()`. `CurrentHue` has no Scene quality, so `moveToHue` / `moveHue` / `stepHue` without `EHUE` comply in `HS` mode, but commands that change `CurrentSaturation`, `CurrentX` / `CurrentY`, `ColorTemperatureMireds`, `EnhancedCurrentHue`, or `EnhancedColorMode` (including hue commands switching from `XY` or `CT` to `HS`, and plugin `setAttribute()` writes from device state updates) leave `SceneValid` stale.
