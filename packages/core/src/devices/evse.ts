/**
 * @file packages/core/src/devices/evse.ts
 * @description This file contains the Evse class.
 * @author Luca Liguori
 * @contributor Ludovic BOUÉ
 * @created 2025-05-27
 * @version 1.3.2
 * @license Apache-2.0
 *
 * Copyright 2025, 2026, 2027 Luca Liguori.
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

/* oxlint-disable unicorn/no-negated-condition */
/* oxlint-disable typescript/prefer-nullish-coalescing */
/* oxlint-disable typescript/no-namespace */
/* oxlint-disable no-bitwise */

// @matter
import { Seconds, Time, type Timer } from '@matter/general';
import { Supervision } from '@matter/node';
import { EnergyEvseServer } from '@matter/node/behaviors/energy-evse';
import { EnergyEvseModeServer } from '@matter/node/behaviors/energy-evse-mode';
import { ConformanceError } from '@matter/protocol';
import { DeviceEnergyManagement } from '@matter/types/clusters/device-energy-management';
import { EnergyEvse } from '@matter/types/clusters/energy-evse';
import { EnergyEvseMode } from '@matter/types/clusters/energy-evse-mode';
import { ModeBase } from '@matter/types/clusters/mode-base';
import { StatusResponse } from '@matter/types/common';
import type { EndpointNumber } from '@matter/types/datatype';
import type { Semtag } from '@matter/types/globals';
import { MATTER_EPOCH_OFFSET_S } from '@matter/types/tlv';
// @matterbridge
import { fireAndForget } from '@matterbridge/utils/wait';
import { debugStringify, type AnsiLogger } from 'node-ansi-logger';

// Matterbridge
import { MatterbridgeServer } from '../behaviors/matterbridgeServer.js';
import { deviceEnergyManagement, electricalSensor, evse, powerSource } from '../matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import type { ClusterAttributeValues } from '../matterbridgeEndpointCommandHandler.js';

/** Options for configuring an {@link Evse} endpoint. */
export interface EvseOptions {
  /** Endpoint operating mode. */
  mode?: 'server' | 'matter';
  /** Stable storage key for the endpoint. Defaults to `${name}-${serial}` with spaces removed. */
  id?: string;
  /** Explicit endpoint number. */
  number?: EndpointNumber;
  /** Semantic tags for endpoint disambiguation. */
  tagList?: Semtag[];
  currentMode?: number;
  supportedModes?: EnergyEvseMode.ModeOption[];
  state?: EnergyEvse.State;
  supplyState?: EnergyEvse.SupplyState;
  faultState?: EnergyEvse.FaultState;
  voltage?: number | bigint | null;
  current?: number | bigint | null;
  power?: number | bigint | null;
  energy?: number | bigint | null;
  absMinPower?: number;
  absMaxPower?: number;
  /**
   * Enables the DeviceEnergyManagement `EsaCanGenerate` flag. Set `true` together with a negative {@link absMinPower}
   * for a V2X-capable (export-capable) EVSE. Independent of {@link v2x}: this constructor does not set one from the
   * other, so a bidirectional EVSE should normally enable both. Defaults to `false`.
   */
  esaCanGenerate?: boolean;
  /** Enables the EnergyEvse `SoCReporting` (SOC) feature and sets the initial `StateOfCharge` (0-100%). A `null` value means the feature is supported but no vehicle is currently reporting its state of charge. Omit to leave the feature disabled. */
  stateOfCharge?: number | null;
  /** Initial `BatteryCapacity` in mWh, only meaningful when {@link stateOfCharge} is also provided. Defaults to `null`. */
  batteryCapacity?: number | bigint | null;
  /** Enables the EnergyEvse `PlugAndCharge` (PNC) feature and sets the initial `VehicleID`. A `null` value means the feature is supported but no vehicle is currently identified. Omit to leave the feature disabled. */
  vehicleId?: string | null;
  /** Enables the EnergyEvse `Rfid` (RFID) feature, which adds the `Rfid` event. Defaults to `false`. */
  rfid?: boolean;
  /**
   * Enables the EnergyEvse `V2X` feature (bidirectional charging), which adds the `EnableDischarging` command.
   * Independent of {@link esaCanGenerate}: enable that flag too for a real bidirectional (export-capable) EVSE.
   * Defaults to `false`.
   */
  v2x?: boolean;
}

/**
 * Matterbridge endpoint representing an EVSE (electric vehicle supply equipment).
 */
export class Evse extends MatterbridgeEndpoint {
  /**
   * Creates an instance of the EVSE class.
   *
   * @param {string} name - The name of the EVSE.
   * @param {string} serial - The serial number of the EVSE.
   * @param {number} [currentMode] - The current mode of the EnergyEvseMode cluster. Defaults to mode 1 (EnergyEvseMode.ModeTag.Manual).
   * @param {EnergyEvseMode.ModeOption[]} [supportedModes] - The supported modes for the EnergyEvseMode cluster. This is a fixed attribute that defaults to a predefined set of EnergyEvseMode cluster modes.
   * @param {EnergyEvse.State} [state] - The current state of the EVSE. Defaults to NotPluggedIn.
   * @param {EnergyEvse.SupplyState} [supplyState] - The supply state of the EVSE. Defaults to Disabled.
   * @param {EnergyEvse.FaultState} [faultState] - The fault state of the EVSE. Defaults to NoError.
   * @param {number} [voltage] - The voltage value in millivolts. Defaults to null if not provided.
   * @param {number} [current] - The current value in milliamperes. Defaults to null if not provided.
   * @param {number} [power] - The power value in milliwatts. Defaults to null if not provided.
   * @param {number} [energy] - The total consumption value in mW/h. Defaults to null if not provided.
   * @param {number} [absMinPower] - Indicate the minimum electrical power in mw that the ESA can consume when switched on. Defaults to `0` if not provided.
   * @param {number} [absMaxPower] - Indicate the maximum electrical power in mw that the ESA can consume when switched on. Defaults to `0` if not provided.
   * @param {boolean} [esaCanGenerate] - Indicate whether the ESA can also generate/export power. Defaults to `false`.
   * @param {number | null} [stateOfCharge] - Enables the `SoCReporting` (SOC) feature and sets the initial `StateOfCharge` (0-100%). A `null` value means the feature is supported but no vehicle is currently reporting its state of charge. Omit to leave the feature disabled.
   * @param {number | bigint | null} [batteryCapacity] - Initial `BatteryCapacity` in mWh, only meaningful when `stateOfCharge` is also provided. Defaults to `null`.
   * @param {string | null} [vehicleId] - Enables the `PlugAndCharge` (PNC) feature and sets the initial `VehicleID`. A `null` value means the feature is supported but no vehicle is currently identified. Omit to leave the feature disabled.
   * @param {boolean} [rfid] - Enables the `Rfid` (RFID) feature. Defaults to `false`.
   * @param {boolean} [v2x] - Enables the `V2X` feature (bidirectional charging). Defaults to `false`.
   */
  constructor(name: string, serial: string, options?: EvseOptions);

  /** @deprecated Pass an {@link EvseOptions} object as the third argument instead. */
  constructor(
    name: string,
    serial: string,
    currentMode?: number,
    supportedModes?: EnergyEvseMode.ModeOption[],
    state?: EnergyEvse.State,
    supplyState?: EnergyEvse.SupplyState,
    faultState?: EnergyEvse.FaultState,
    voltage?: number | bigint | null,
    current?: number | bigint | null,
    power?: number | bigint | null,
    energy?: number | bigint | null,
    absMinPower?: number,
    absMaxPower?: number,
  );

  constructor(
    name: string,
    serial: string,
    optionsOrCurrentMode?: EvseOptions | number,
    supportedModes?: EnergyEvseMode.ModeOption[],
    state?: EnergyEvse.State,
    supplyState?: EnergyEvse.SupplyState,
    faultState?: EnergyEvse.FaultState,
    voltage: number | bigint | null = null,
    current: number | bigint | null = null,
    power: number | bigint | null = null,
    energy: number | bigint | null = null,
    absMinPower?: number,
    absMaxPower?: number,
  ) {
    const options: EvseOptions =
      typeof optionsOrCurrentMode === 'object'
        ? optionsOrCurrentMode
        : { currentMode: optionsOrCurrentMode, supportedModes, state, supplyState, faultState, voltage, current, power, energy, absMinPower, absMaxPower };
    super([evse], { id: options.id ?? `${name.replaceAll(' ', '')}-${serial.replaceAll(' ', '')}`, number: options.number, tagList: options.tagList, mode: options.mode });
    this.createDefaultIdentifyClusterServer()
      .createDefaultBasicInformationClusterServer(name, serial, 0xfff1, 'Matterbridge', 0x8000, 'Matterbridge Evse')
      .createDefaultEnergyEvseClusterServer(
        options.state,
        options.supplyState,
        options.faultState,
        options.stateOfCharge,
        options.batteryCapacity,
        options.vehicleId,
        options.rfid,
        options.v2x,
      )
      .createDefaultEnergyEvseModeClusterServer(options.currentMode, options.supportedModes, options.v2x)
      .createDefaultTemperatureMeasurementClusterServer(24_00) // Internal temperature 24°C in centi-degrees
      .addRequiredClusterServers();
    fireAndForget(this.addFixedLabel('composed', 'EVSE'), this.log, 'Error adding composed label to EVSE');
    this.addChildDeviceType('PowerSource', powerSource).createDefaultPowerSourceWiredClusterServer().addRequiredClusterServers();
    this.addChildDeviceType('ElectricalSensor', electricalSensor)
      .createDefaultPowerTopologyClusterServer()
      .createDefaultElectricalPowerMeasurementClusterServer(options.voltage ?? null, options.current ?? null, options.power ?? null)
      .createDefaultElectricalEnergyMeasurementClusterServer(options.energy ?? null, 0)
      .addRequiredClusterServers();
    this.addChildDeviceType('DeviceEnergyManagement', deviceEnergyManagement)
      .createDefaultDeviceEnergyManagementClusterServer(
        DeviceEnergyManagement.EsaType.Evse,
        options.esaCanGenerate ?? false,
        DeviceEnergyManagement.EsaState.Online,
        options.absMinPower,
        options.absMaxPower,
      )
      .createDefaultDeviceEnergyManagementModeClusterServer()
      .addRequiredClusterServers();
  }

  /**
   * Creates a default EnergyEvseServer Cluster Server.
   *
   * @param {EnergyEvse.State} [state] - The initial state of the EnergyEvse cluster. Defaults to EnergyEvse.State.NotPluggedIn.
   * @param {EnergyEvse.SupplyState} [supplyState] - The initial supply state of the EnergyEvse cluster. Defaults to EnergyEvse.SupplyState.ChargingEnabled.
   * @param {EnergyEvse.FaultState} [faultState] - The initial fault state of the EnergyEvse cluster. Defaults to EnergyEvse.FaultState.NoError.
   * @param {number | null} [stateOfCharge] - Enables the `SoCReporting` (SOC) feature and sets the initial `StateOfCharge` (0-100%). A `null` value means the feature is supported but no vehicle is currently reporting its state of charge. Omit to leave the feature disabled.
   * @param {number | bigint | null} [batteryCapacity] - Initial `BatteryCapacity` in mWh, only meaningful when `stateOfCharge` is also provided. Defaults to `null`.
   * @param {string | null} [vehicleId] - Enables the `PlugAndCharge` (PNC) feature and sets the initial `VehicleID`. A `null` value means the feature is supported but no vehicle is currently identified. Omit to leave the feature disabled.
   * @param {boolean} [rfid] - Enables the `Rfid` (RFID) feature, which adds the `Rfid` event. Defaults to `false`.
   * @param {boolean} [v2x] - Enables the `V2X` feature (bidirectional charging), which adds the `EnableDischarging` command. Defaults to `false`.
   * @returns {this} The current MatterbridgeEndpoint instance for chaining.
   */
  createDefaultEnergyEvseClusterServer(
    state?: EnergyEvse.State,
    supplyState?: EnergyEvse.SupplyState,
    faultState?: EnergyEvse.FaultState,
    stateOfCharge?: number | null,
    batteryCapacity?: number | bigint | null,
    vehicleId?: string | null,
    rfid?: boolean,
    v2x?: boolean,
  ): this {
    const evseServer = MatterbridgeEnergyEvseServer.with(
      EnergyEvse.Feature.ChargingPreferences,
      ...(stateOfCharge !== undefined ? [EnergyEvse.Feature.SoCReporting] : []),
      ...(vehicleId !== undefined ? [EnergyEvse.Feature.PlugAndCharge] : []),
      ...(rfid ? [EnergyEvse.Feature.Rfid] : []),
      ...(v2x ? [EnergyEvse.Feature.V2X] : []),
    );
    this.behaviors.require(
      // The `rfid` event only exists on the cluster schema when the Rfid feature is part of the selected set.
      rfid ? evseServer.enable({ events: { rfid: true } }) : evseServer,
      {
        state: state !== undefined ? state : EnergyEvse.State.NotPluggedIn,
        supplyState: supplyState !== undefined ? supplyState : EnergyEvse.SupplyState.ChargingEnabled,
        faultState: faultState !== undefined ? faultState : EnergyEvse.FaultState.NoError,
        chargingEnabledUntil: null, // Persistent attribute. A null value indicates the EVSE is always enabled for charging.
        circuitCapacity: 32_000, // Persistent attribute in mA. 32A in mA.
        minimumChargeCurrent: 6_000, // Persistent attribute in mA. 6A in mA.
        maximumChargeCurrent: 32_000, // Persistent attribute in mA. 32A in mA.
        userMaximumChargeCurrent: 32_000, // Persistent attribute in mA. 32A in mA.
        sessionId: null, // Persistent attribute
        sessionDuration: null, // Persistent attribute
        sessionEnergyCharged: null, // Persistent attribute
        // SoCReporting feature attributes
        ...(stateOfCharge !== undefined ? { stateOfCharge, batteryCapacity: batteryCapacity ?? null } : {}),
        // PlugAndCharge feature attribute
        ...(vehicleId !== undefined ? { vehicleId } : {}),
        // V2X feature attributes
        ...(v2x ? { dischargingEnabledUntil: null, maximumDischargeCurrent: 0, sessionEnergyDischarged: null } : {}),
      },
    );
    return this;
  }

  /**
   * Creates a default EnergyEvseMode Cluster Server.
   *
   * @param {number} [currentMode] - The current mode of the EnergyEvseMode cluster. Defaults to mode 1 (EnergyEvseMode.ModeTag.Manual).
   * @param {EnergyEvseMode.ModeOption[]} [supportedModes] - The supported modes for the EnergyEvseMode cluster. Defaults all EnergyEvseMode cluster modes.
   * @param {boolean} [v2x] - When `supportedModes` is not provided, includes the V2X mode (mode 4) in the default modes. Ignored when `supportedModes` is provided. Defaults to `false`.
   *
   * @returns {this} The current MatterbridgeEndpoint instance for chaining.
   */
  createDefaultEnergyEvseModeClusterServer(currentMode?: number, supportedModes?: EnergyEvseMode.ModeOption[], v2x?: boolean): this {
    this.behaviors.require(MatterbridgeEnergyEvseModeServer, {
      supportedModes: supportedModes ?? [
        { label: 'On demand', mode: 1, modeTags: [{ value: EnergyEvseMode.ModeTag.Manual }] },
        { label: 'Scheduled', mode: 2, modeTags: [{ value: EnergyEvseMode.ModeTag.TimeOfUse }] },
        { label: 'Solar charging', mode: 3, modeTags: [{ value: EnergyEvseMode.ModeTag.SolarCharging }] },
        // This mode is not valid in charging only EVSEs, so it's only included when the V2X feature is enabled.
        ...(v2x ? [{ label: 'Home to vehicle and Vehicle to home', mode: 4, modeTags: [{ value: EnergyEvseMode.ModeTag.V2X }] }] : []),
      ], // FixedAttribute
      currentMode: currentMode ?? 1, // Persistent attribute
    });
    return this;
  }

  /**
   * Triggers the EnergyEvse `Rfid` event (Matter 1.6.1 Application Cluster § 9.3.10.6) for a badge scan detected by the physical RFID
   * reader, e.g. from a plugin driving real hardware. Requires the `Rfid` feature to have been enabled via the
   * `rfid` option of the constructor or {@link createDefaultEnergyEvseClusterServer}.
   *
   * @param {Uint8Array} uid - The ISO/IEC 14443A UID read from the RFID card. Must be 4, 7, or 10 bytes long.
   * @param {AnsiLogger} [log] - Optional logger for logging information.
   * @returns {Promise<boolean>} Resolves to `true` if the event was triggered, `false` if the UID length is invalid.
   */
  async triggerRfidEvent(uid: Uint8Array, log?: AnsiLogger): Promise<boolean> {
    if (![4, 7, 10].includes(uid.length)) {
      (log ?? this.log).warn(`triggerRfidEvent: invalid RFID uid length ${uid.length} (expected 4, 7 or 10 bytes)`);
      return false;
    }
    return this.triggerEvent(EnergyEvseServer.with(EnergyEvse.Feature.Rfid), 'rfid', { uid }, log);
  }
}

/** V2X event of the Energy EVSE server: the class only declares the `ChargingPreferences` feature. */
type V2xEvents = { sessionEnergyDischarged$Changed: EnergyEvseServer['events']['sessionEnergyCharged$Changed'] };

/**
 * Energy EVSE server that forwards charging commands and applies the validation and state-update mandates from
 * Matter 1.6.1 Application Cluster § 9.3.8, § 9.3.9.
 *
 * Only `ChargingPreferences` is declared here, matching the default {@link Evse} instance, so
 * `behaviors.has(MatterbridgeEnergyEvseServer)` keeps matching every instance regardless of which additional
 * optional features (SoCReporting/PlugAndCharge/Rfid/V2X) a given call site narrows in via `.with(...)`; see
 * {@link Evse.createDefaultEnergyEvseClusterServer}. `state` is declared with the full attribute set below purely
 * for compile-time convenience in the feature-conditional code paths (`enableDischarging`, `disable`, etc.); the
 * attributes are only actually present on an instance when its selected features include them.
 */
export class MatterbridgeEnergyEvseServer extends EnergyEvseServer.with(EnergyEvse.Feature.ChargingPreferences) {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;

  declare protected internal: MatterbridgeEnergyEvseServer.Internal;
  declare state: ClusterAttributeValues<(typeof EnergyEvse)['attributes']> & MatterbridgeEnergyEvseServer.State;

  override async initialize(): Promise<void> {
    await super.initialize();
    this.state.requestedMaximumChargeCurrent ??= Number(this.state.maximumChargeCurrent);
    this.state.requestedMaximumDischargeCurrent ??= this.features.v2X ? Number(this.state.maximumDischargeCurrent) : 0;
    this.state.chargingTargetSchedules ??= [];
    // Matter 1.6.1 Application Cluster § 9.3.8.4: A null ChargingEnabledUntil permits charging indefinitely; otherwise restore its expiry.
    if (this.state.chargingEnabledUntil !== null) {
      // Matter 1.6.1 Application Cluster § 9.3.8.4: Restore automatic charging disablement from the persisted ChargingEnabledUntil timestamp.
      this.#scheduleChargingExpiry(this.state.chargingEnabledUntil);
    }
    // Matter 1.6.1 Application Cluster § 9.3.8.5: A null DischargingEnabledUntil permits discharging indefinitely; otherwise restore its expiry.
    if (this.features.v2X && this.state.dischargingEnabledUntil !== null) {
      // Matter 1.6.1 Application Cluster § 9.3.8.5: Restore automatic discharging disablement from the persisted DischargingEnabledUntil timestamp.
      this.#scheduleDischargingExpiry(this.state.dischargingEnabledUntil);
    }
    // Matter 1.6.1 Application Cluster § 9.3.8.8: Recompute the offered maximum current when the consumer charging limit changes.
    const userMaximumChargeCurrentChanged = this.events.userMaximumChargeCurrent$Changed;
    /* v8 ignore else -- userMaximumChargeCurrent$Changed exists because this server enables ChargingPreferences. */
    if (userMaximumChargeCurrentChanged) {
      // oxlint-disable-next-line typescript/unbound-method
      this.reactTo(userMaximumChargeCurrentChanged, this.#handleUserMaximumChargeCurrentChanged);
    }
    // Matter 1.6.1 Application Cluster § 9.3.10.4.4, § 9.3.10.4.5: Measure the energy of each transfer from the session energy reported by the device.
    // oxlint-disable-next-line typescript/unbound-method
    this.reactTo(this.events.energyTransferStarted, this.#resetTransferEnergy);
    // oxlint-disable-next-line typescript/unbound-method
    this.reactTo(this.events.energyTransferStopped, this.#resetTransferEnergy);
    // oxlint-disable-next-line typescript/unbound-method
    this.reactTo(this.events.sessionEnergyCharged$Changed, this.#handleSessionEnergyChargedChanged);
    if (this.features.v2X) {
      // oxlint-disable-next-line typescript/unbound-method, typescript/no-unsafe-type-assertion
      this.reactTo((this.events as unknown as V2xEvents).sessionEnergyDischarged$Changed, this.#handleSessionEnergyDischargedChanged);
    }
  }

  /**
   * Disables charging and updates EVSE state.
   */
  override async disable(): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeEnergyEvseServer: disable charging (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('EnergyEvse.disable', {
      command: 'disable',
      request: {},
      cluster: EnergyEvseServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
    });
    device.log.debug(`MatterbridgeEnergyEvseServer: disable called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // Matter 1.6.1 Application Cluster § 9.3.9.1.1: Set ChargingEnabledUntil to a past timestamp when disabling the EVSE.
    this.state.chargingEnabledUntil = MATTER_EPOCH_OFFSET_S;
    // Matter 1.6.1 Application Cluster § 9.3.9.1.1: Stop any active charging when disabling the EVSE.
    this.#stopCharging(EnergyEvse.EnergyTransferStoppedReason.EvseStopped);
    // Matter 1.6.1 Application Cluster § 9.3.9.1.1: Disable discharging permission as well when the EVSE supports V2X.
    if (this.features.v2X) {
      // Matter 1.6.1 Application Cluster § 9.3.9.1.1: Set DischargingEnabledUntil to a past timestamp when disabling a V2X EVSE.
      this.state.dischargingEnabledUntil = MATTER_EPOCH_OFFSET_S;
      // Matter 1.6.1 Application Cluster § 9.3.9.1.1: Stop any active discharging when disabling a V2X EVSE.
      this.#stopDischarging(EnergyEvse.EnergyTransferStoppedReason.EvseStopped);
    }
    this.endpoint.emitCommand(EnergyEvse, 'disable', {}, this.context);
  }
  /**
   * Forwards an EnergyEvse `EnableCharging` request and updates the effective charging limits.
   *
   * Matter 1.6.1 Application Cluster § 9.3.8.8 requires `MaximumChargeCurrent` to represent the
   * actual offered maximum and to be the minimum of the circuit/installation limit, cable limit, command field,
   * and `UserMaximumChargeCurrent`. This implementation has no separate cable or installer limit, so it applies
   * the minimum of `CircuitCapacity`, the request, and `UserMaximumChargeCurrent`.
   *
   * @param {EnergyEvse.EnableChargingRequest} request - Charging enable request payload.
   * @returns {Promise<void>} Resolves after forwarding the command and applying the required state updates.
   */
  override async enableCharging(request: EnergyEvse.EnableChargingRequest): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeEnergyEvseServer: enableCharging (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('EnergyEvse.enableCharging', {
      command: 'enableCharging',
      request,
      cluster: EnergyEvseServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
    });
    device.log.debug(`MatterbridgeEnergyEvseServer: enableCharging called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // Matter 1.6.1 Application Cluster § 9.3.9.2.4: Ignore EnableCharging and return FAILURE while an EVSE error or diagnostics are active.
    if (
      this.state.supplyState === EnergyEvse.SupplyState.DisabledError ||
      this.state.supplyState === EnergyEvse.SupplyState.DisabledDiagnostics ||
      this.state.faultState !== EnergyEvse.FaultState.NoError
    ) {
      throw new StatusResponse.FailureError(
        `MatterbridgeEnergyEvseServer: cannot enable charging while an error or diagnostics are active (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
    }
    this.internal.chargingExpiryTimer?.stop();
    this.internal.chargingExpiryTimer = undefined;
    // Matter 1.6.1 Application Cluster § 9.3.9.2.4: Set SupplyState to ChargingEnabled, or Enabled when discharging is already enabled.
    this.state.supplyState = this.#isDischargingActive() ? EnergyEvse.SupplyState.Enabled : EnergyEvse.SupplyState.ChargingEnabled;
    // Matter 1.6.1 Application Cluster § 9.3.9.2.4: Update ChargingEnabledUntil to the timestamp of the ChargingEnabledUntil field.
    this.state.chargingEnabledUntil = request.chargingEnabledUntil;
    // Matter 1.6.1 Application Cluster § 9.3.9.2.2: Set MinimumChargeCurrent to the command field value.
    this.state.minimumChargeCurrent = request.minimumChargeCurrent;
    // Matter 1.6.1 Application Cluster § 9.3.9.2.3: Store the requested MaximumChargeCurrent for subsequent effective-limit updates.
    this.state.requestedMaximumChargeCurrent = Number(request.maximumChargeCurrent);
    // Matter 1.6.1 Application Cluster § 9.3.9.2.3: Apply the requested maximum as a limit on the actual offered charging current.
    this.#updateMaximumChargeCurrent();
    // Matter 1.6.1 Application Cluster § 9.3.8.1: Begin supplying current when the connected EV demands charging.
    if (this.state.state === EnergyEvse.State.PluggedInDemand) {
      // Matter 1.6.1 Application Cluster § 9.3.8.1: Set State to PluggedInCharging when an enabled EVSE supplies a connected EV that demands current.
      this.state.state = EnergyEvse.State.PluggedInCharging;
      // Matter 1.6.1 Application Cluster § 9.3.10.3: Generate EnergyTransferStarted whenever the EV starts charging.
      this.events.energyTransferStarted.emit(
        {
          sessionId: this.state.sessionId ?? 0,
          state: this.state.state,
          maximumCurrent: this.state.maximumChargeCurrent,
          ...(this.features.v2X ? { maximumDischargeCurrent: this.state.maximumDischargeCurrent } : {}),
        },
        this.context,
      );
    }
    // Matter 1.6.1 Application Cluster § 9.3.9.2.4: Reflect the enabled charging permission in the next scheduled charge.
    this.#updateNextChargeTarget();
    // Matter 1.6.1 Application Cluster § 9.3.9.2.4: Schedule automatic charging disablement only when an expiry is specified.
    if (request.chargingEnabledUntil !== null) {
      // Matter 1.6.1 Application Cluster § 9.3.9.2.4: Automatically stop charging when ChargingEnabledUntil expires.
      this.#scheduleChargingExpiry(request.chargingEnabledUntil);
    }
    this.endpoint.emitCommand(EnergyEvse, 'enableCharging', request, this.context);
  }

  /**
   * Forwards an EnergyEvse `EnableDischarging` request and updates the effective discharging limits.
   *
   * Matter 1.6.1 Application Cluster § 9.3.9.3 mirrors § 9.3.8.8's `EnableCharging` behavior for the
   * discharge direction: `MaximumDischargeCurrent` represents the actual offered maximum and this implementation
   * derives it as the minimum of `CircuitCapacity` and the request.
   *
   * @param {EnergyEvse.EnableDischargingRequest} request - Discharging enable request payload.
   * @returns {Promise<void>} Resolves after forwarding the command and applying the required state updates.
   */
  // Not `override`: the class only declares `ChargingPreferences` (see the class JSDoc above), so `enableDischarging`
  // isn't part of its statically-known base interface even though it's only ever dispatched on V2X-enabled instances.
  async enableDischarging(request: EnergyEvse.EnableDischargingRequest): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeEnergyEvseServer: enableDischarging (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('EnergyEvse.enableDischarging', {
      command: 'enableDischarging',
      request,
      cluster: EnergyEvseServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
    });
    device.log.debug(`MatterbridgeEnergyEvseServer: enableDischarging called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // Matter 1.6.1 Application Cluster § 9.3.9.3.3: Ignore EnableDischarging and return FAILURE while an EVSE error or diagnostics are active.
    if (
      this.state.supplyState === EnergyEvse.SupplyState.DisabledError ||
      this.state.supplyState === EnergyEvse.SupplyState.DisabledDiagnostics ||
      this.state.faultState !== EnergyEvse.FaultState.NoError
    ) {
      throw new StatusResponse.FailureError(
        `MatterbridgeEnergyEvseServer: cannot enable discharging while an error or diagnostics are active (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
    }
    this.internal.dischargingExpiryTimer?.stop();
    this.internal.dischargingExpiryTimer = undefined;
    // Matter 1.6.1 Application Cluster § 9.3.9.3.3: Set SupplyState to DischargingEnabled, or Enabled when charging is already enabled.
    this.state.supplyState = this.#isChargingActive() ? EnergyEvse.SupplyState.Enabled : EnergyEvse.SupplyState.DischargingEnabled;
    // Matter 1.6.1 Application Cluster § 9.3.9.3.1: Update DischargingEnabledUntil to the timestamp of the DischargingEnabledUntil field.
    this.state.dischargingEnabledUntil = request.dischargingEnabledUntil;
    // Matter 1.6.1 Application Cluster § 9.3.9.3.2: Store the requested MaximumDischargeCurrent for the effective-limit update.
    this.state.requestedMaximumDischargeCurrent = Number(request.maximumDischargeCurrent);
    // Matter 1.6.1 Application Cluster § 9.3.8.9: MaximumDischargeCurrent "SHALL be the minimum of" CircuitCapacity, CableAssemblyCurrentLimit and the MaximumDischargeCurrent field of EnableDischarging.
    this.#updateMaximumDischargeCurrent();
    // Matter 1.6.1 Application Cluster § 9.3.9.3.3: Schedule automatic discharging disablement only when an expiry is specified.
    if (request.dischargingEnabledUntil !== null) {
      // Matter 1.6.1 Application Cluster § 9.3.9.3.3: Automatically stop discharging when DischargingEnabledUntil expires.
      this.#scheduleDischargingExpiry(request.dischargingEnabledUntil);
    }
    this.endpoint.emitCommand(EnergyEvse, 'enableDischarging', request, this.context);
  }

  /**
   * Starts EVSE self-diagnostics when charging is disabled.
   *
   * @returns {Promise<void>} Resolves after entering diagnostics mode.
   */
  override async startDiagnostics(): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeEnergyEvseServer: startDiagnostics (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('EnergyEvse.startDiagnostics', {
      command: 'startDiagnostics',
      request: {},
      cluster: EnergyEvseServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
    });
    device.log.debug(`MatterbridgeEnergyEvseServer: startDiagnostics called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // Matter 1.6.1 Application Cluster § 9.3.9.4.1: Reject StartDiagnostics with FAILURE unless SupplyState is Disabled.
    if (this.state.supplyState !== EnergyEvse.SupplyState.Disabled) {
      throw new StatusResponse.FailureError(
        `MatterbridgeEnergyEvseServer: diagnostics can only start while charging is disabled (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
    }
    // Matter 1.6.1 Application Cluster § 9.3.9.4.1: Set SupplyState to DisabledDiagnostics on success.
    this.state.supplyState = EnergyEvse.SupplyState.DisabledDiagnostics;
    // Matter 1.6.1 Application Cluster § 9.3.9.4.1: Reflect DisabledDiagnostics by clearing the next scheduled charge.
    this.#clearNextChargeTarget();
    this.endpoint.emitCommand(EnergyEvse, 'startDiagnostics', {}, this.context);
  }

  #expireCharging(): void {
    this.internal.chargingExpiryTimer = undefined;
    // Matter 1.6.1 Application Cluster § 9.3.8.4: Set ChargingEnabledUntil to zero when the charging permission expires.
    this.state.chargingEnabledUntil = MATTER_EPOCH_OFFSET_S;
    // Matter 1.6.1 Application Cluster § 9.3.9.2.4: Stop charging when ChargingEnabledUntil expires.
    this.#stopCharging(EnergyEvse.EnergyTransferStoppedReason.EvseStopped);
  }

  #expireDischarging(): void {
    this.internal.dischargingExpiryTimer = undefined;
    // Matter 1.6.1 Application Cluster § 9.3.8.5: Set DischargingEnabledUntil to zero when the discharging permission expires.
    this.state.dischargingEnabledUntil = MATTER_EPOCH_OFFSET_S;
    // Matter 1.6.1 Application Cluster § 9.3.9.3.3: Stop discharging when DischargingEnabledUntil expires.
    this.#stopDischarging(EnergyEvse.EnergyTransferStoppedReason.EvseStopped);
  }

  #scheduleChargingExpiry(chargingEnabledUntil: number): void {
    const remainingSeconds = Math.max(0, Math.ceil(chargingEnabledUntil - Time.nowMs / 1000));
    // Matter 1.6.1 Application Cluster § 9.3.9.2.4: Disable charging when the persisted charging expiry time is reached.
    this.internal.chargingExpiryTimer = Time.getTimer(
      'EnergyEvse charging expiry',
      Seconds(remainingSeconds),
      // oxlint-disable-next-line typescript/unbound-method
      this.callback(this.#expireCharging, { lock: true }),
    ).start();
  }

  #scheduleDischargingExpiry(dischargingEnabledUntil: number): void {
    const remainingSeconds = Math.max(0, Math.ceil(dischargingEnabledUntil - Time.nowMs / 1000));
    // Matter 1.6.1 Application Cluster § 9.3.9.3.3: Disable discharging when the persisted discharging expiry time is reached.
    this.internal.dischargingExpiryTimer = Time.getTimer(
      'EnergyEvse discharging expiry',
      Seconds(remainingSeconds),
      // oxlint-disable-next-line typescript/unbound-method
      this.callback(this.#expireDischarging, { lock: true }),
    ).start();
  }

  /**
   * Whether charging is currently enabled.
   *
   * @returns {boolean} `true` if `SupplyState` is `ChargingEnabled` or `Enabled`.
   */
  #isChargingActive(): boolean {
    return this.state.supplyState === EnergyEvse.SupplyState.ChargingEnabled || this.state.supplyState === EnergyEvse.SupplyState.Enabled;
  }

  /**
   * Whether discharging is currently enabled.
   *
   * @returns {boolean} `true` if `SupplyState` is `DischargingEnabled` or `Enabled`.
   */
  #isDischargingActive(): boolean {
    return this.state.supplyState === EnergyEvse.SupplyState.DischargingEnabled || this.state.supplyState === EnergyEvse.SupplyState.Enabled;
  }

  /**
   * Recomputes the actual offered current when the consumer changes `UserMaximumChargeCurrent`.
   *
   * Matter 1.6.1 Application Cluster § 9.3.8.10 defines this writable attribute as a consumer
   * preference that further reduces the charging rate. Matter 1.6.1 Application Cluster § 9.3.8.8 therefore requires the resulting
   * `MaximumChargeCurrent` state to remain the minimum of that preference and all other applicable limits.
   */
  #handleUserMaximumChargeCurrentChanged(): void {
    this.internal.maximumChargeCurrentUpdateTimer?.stop();
    // Defer the derived read-only attribute update until the remote write transaction has completed. The timer
    // callback runs as a local action, which is permitted to update MaximumChargeCurrent.
    this.internal.maximumChargeCurrentUpdateTimer = Time.getTimer(
      'EnergyEvse maximum charge current update',
      Seconds(0),
      // oxlint-disable-next-line typescript/unbound-method
      this.callback(this.#updateMaximumChargeCurrent, { lock: true }),
    ).start();
  }

  /** Applies the Matter 1.6.1 Application Cluster § 9.3.8.8 effective-current state-update mandate. */
  #updateMaximumChargeCurrent(): void {
    // Matter 1.6.1 Application Cluster § 9.3.8.8: Set MaximumChargeCurrent to the minimum of every applicable charging limit.
    this.state.maximumChargeCurrent = Math.min(Number(this.state.circuitCapacity), Number(this.state.requestedMaximumChargeCurrent), Number(this.state.userMaximumChargeCurrent));
  }

  /** Applies the Matter 1.6.1 Application Cluster § 9.3.9.3.2 effective-current state-update mandate for the discharge direction. */
  #updateMaximumDischargeCurrent(): void {
    // Matter 1.6.1 Application Cluster § 9.3.8.9: Set MaximumDischargeCurrent to the minimum of every applicable discharging limit.
    this.state.maximumDischargeCurrent = Math.min(Number(this.state.circuitCapacity), Number(this.state.requestedMaximumDischargeCurrent));
  }

  /** Restarts the energy measurement of the current transfer. */
  #resetTransferEnergy(): void {
    this.internal.energyTransferred = 0;
    this.internal.energyDischarged = 0;
  }

  /**
   * Adds the energy charged since the previous update to the current transfer. A decrease is the reset of a new session.
   *
   * @param {number | bigint | null} value - The new `SessionEnergyCharged` in mWh.
   * @param {number | bigint | null} oldValue - The previous `SessionEnergyCharged` in mWh.
   */
  #handleSessionEnergyChargedChanged(value: number | bigint | null, oldValue: number | bigint | null): void {
    this.internal.energyTransferred += Math.max(0, Number(value) - Number(oldValue));
  }

  /**
   * Adds the energy discharged since the previous update to the current transfer. A decrease is the reset of a new session.
   *
   * @param {number | bigint | null} value - The new `SessionEnergyDischarged` in mWh.
   * @param {number | bigint | null} oldValue - The previous `SessionEnergyDischarged` in mWh.
   */
  #handleSessionEnergyDischargedChanged(value: number | bigint | null, oldValue: number | bigint | null): void {
    this.internal.energyDischarged += Math.max(0, Number(value) - Number(oldValue));
  }

  #stopCharging(reason: EnergyEvse.EnergyTransferStoppedReason): void {
    this.internal.chargingExpiryTimer?.stop();
    this.internal.chargingExpiryTimer = undefined;
    // Matter 1.6.1 Application Cluster § 9.3.10.4: Generate EnergyTransferStopped only when charging energy transfer was active.
    if (this.state.state === EnergyEvse.State.PluggedInCharging) {
      // Matter 1.6.1 Application Cluster § 9.3.10.4: Include EnergyDischarged in EnergyTransferStopped when the V2X feature is supported.
      this.events.energyTransferStopped.emit(
        {
          sessionId: this.state.sessionId ?? 0,
          state: this.state.state,
          reason,
          energyTransferred: this.internal.energyTransferred,
          ...(this.features.v2X ? { energyDischarged: this.internal.energyDischarged } : {}),
        },
        this.context,
      );
      // Matter 1.6.1 Application Cluster § 9.3.9.1.1, § 9.3.9.2.4: Set State to PluggedInDemand after active charging stops.
      this.state.state = EnergyEvse.State.PluggedInDemand;
    }
    // Matter 1.6.1 Application Cluster § 9.3.9.1.1, § 9.3.9.2.4: Preserve discharging permission only while DischargingEnabledUntil is null or in the future.
    this.state.supplyState =
      this.features.v2X && this.#isPermissionActive(this.state.dischargingEnabledUntil) ? EnergyEvse.SupplyState.DischargingEnabled : EnergyEvse.SupplyState.Disabled;
    // Matter 1.6.1 Application Cluster § 9.3.8.7: Indicate that no minimum charging current can be delivered while charging is disabled.
    this.state.minimumChargeCurrent = 0;
    // Matter 1.6.1 Application Cluster § 9.3.8.8: Indicate that no maximum charging current is offered while charging is disabled.
    this.state.maximumChargeCurrent = 0;
    // Matter 1.6.1 Application Cluster § 9.3.8.12, § 9.3.8.13, § 9.3.8.14, § 9.3.8.15: Clear next charging target attributes after charging stops.
    this.#clearNextChargeTarget();
  }

  #stopDischarging(reason: EnergyEvse.EnergyTransferStoppedReason): void {
    this.internal.dischargingExpiryTimer?.stop();
    this.internal.dischargingExpiryTimer = undefined;
    // Matter 1.6.1 Application Cluster § 9.3.10.4: Generate EnergyTransferStopped only when discharging energy transfer was active.
    if (this.state.state === EnergyEvse.State.PluggedInDischarging) {
      // Matter 1.6.1 Application Cluster § 9.3.10.4: Emit EnergyTransferStopped whenever active discharging stops.
      this.events.energyTransferStopped.emit(
        {
          sessionId: this.state.sessionId ?? 0,
          state: this.state.state,
          reason,
          energyTransferred: this.internal.energyTransferred,
          energyDischarged: this.internal.energyDischarged,
        },
        this.context,
      );
      // Matter 1.6.1 Application Cluster § 9.3.9.1.1, § 9.3.9.3.3: Set State to PluggedInDemand after active discharging stops.
      this.state.state = EnergyEvse.State.PluggedInDemand;
    }
    // Matter 1.6.1 Application Cluster § 9.3.9.1.1, § 9.3.9.3.3: Preserve charging permission only while ChargingEnabledUntil is null or in the future.
    this.state.supplyState = this.#isPermissionActive(this.state.chargingEnabledUntil) ? EnergyEvse.SupplyState.ChargingEnabled : EnergyEvse.SupplyState.Disabled;
    // Matter 1.6.1 Application Cluster § 9.3.8.9: Set MaximumDischargeCurrent to zero when the EVSE is no longer offering discharge current.
    this.state.maximumDischargeCurrent = 0;
  }

  /**
   * Whether a charging or discharging permission has not expired.
   *
   * @param {number | null} enabledUntil - Matter epoch timestamp, or null for an unlimited permission.
   * @returns {boolean} True when the permission is unlimited or expires in the future.
   */
  #isPermissionActive(enabledUntil: number | null): boolean {
    return enabledUntil === null || enabledUntil > Time.nowMs / 1000;
  }

  /**
   * Stores the user-specified weekly charging targets.
   *
   * Matter 1.6.1 Application Cluster § 9.3.9.5.2 requires every day to occur in at most one
   * schedule and requires an update to replace only the days selected by its bitmap. An empty target list is
   * retained as an explicit cleared-day entry so `GetTargets` reports the resulting weekly schedule.
   *
   * @param {EnergyEvse.SetTargetsRequest} request - Charging target schedules request payload.
   * @returns {void} No return value.
   */
  override async setTargets(request: EnergyEvse.SetTargetsRequest): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeEnergyEvseServer: setTargets request ${debugStringify(request.chargingTargetSchedules)} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await device.commandHandler.executeHandler('EnergyEvse.setTargets', {
      command: 'setTargets',
      request,
      cluster: EnergyEvseServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
    });
    let updatedDays = 0;
    for (const schedule of request.chargingTargetSchedules) {
      // Matter 1.6.1 Application Cluster § 9.3.7.6: Reject a missing mandatory TargetSoC with INVALID_COMMAND when SoC reporting is supported.
      if (this.features.soCReporting && schedule.chargingTargets.some((target) => target.targetSoC === undefined || target.targetSoC === null)) {
        throw new StatusResponse.InvalidCommandError(
          `MatterbridgeEnergyEvseServer: targetSoC is required when SoC reporting is available (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        );
      }
      const scheduleDays = this.#encodeTargetDays(schedule.dayOfWeekForSequence);
      // Matter 1.6.1 Application Cluster § 9.3.9.5.2: Reject the command with CONSTRAINT_ERROR if a day is present in more than one ChargingTargetSchedule.
      if ((updatedDays & scheduleDays) !== 0) {
        throw new StatusResponse.ConstraintErrorError(
          `MatterbridgeEnergyEvseServer: each day may occur in only one ChargingTargetSchedule (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        );
      }
      // Matter 1.6.1 Application Cluster § 9.3.9.5.2: Reject the command with RESOURCE_EXHAUSTED if a schedule requires more charging targets than supported.
      if (schedule.chargingTargets.length > 10) {
        throw new StatusResponse.ResourceExhaustedError(
          `MatterbridgeEnergyEvseServer: a ChargingTargetSchedule supports at most 10 charging targets (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        );
      }
      updatedDays |= scheduleDays;
    }

    // Matter 1.6.1 Application Cluster § 9.3.9.5.2: replace the targets only for days present in this command and preserve all others.
    const unchangedSchedules = this.state.chargingTargetSchedules.flatMap((schedule) => {
      const remainingDays = this.#encodeTargetDays(schedule.dayOfWeekForSequence) & ~updatedDays;
      // oxlint-disable-next-line typescript/no-misused-spread
      return remainingDays === 0 ? [] : [{ ...schedule, dayOfWeekForSequence: new EnergyEvse.TargetDayOfWeek(remainingDays) }];
    });
    // Matter 1.6.1 Application Cluster § 9.3.9.5.2: Replace only schedules for days selected by the SetTargets command.
    this.state.chargingTargetSchedules = [...unchangedSchedules, ...structuredClone(request.chargingTargetSchedules)];
    // Matter 1.6.1 Application Cluster § 9.3.9.5.2: Recompute the next scheduled charge from the accepted charging targets.
    this.#updateNextChargeTarget();
    this.endpoint.emitCommand(EnergyEvse, 'setTargets', request, this.context);
  }

  /**
   * Returns the currently stored weekly charging targets.
   *
   * Matter 1.6.1 Application Cluster § 9.3.9.6.1, § 9.3.9.7 require `GetTargets` to return a
   * `GetTargetsResponse` containing the current schedule.
   *
   * @returns {EnergyEvse.GetTargetsResponse} Stored charging target schedules.
   */
  override async getTargets(): Promise<EnergyEvse.GetTargetsResponse> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeEnergyEvseServer: getTargets (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('EnergyEvse.getTargets', {
      command: 'getTargets',
      request: {},
      cluster: EnergyEvseServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
    });
    const response = { chargingTargetSchedules: structuredClone(this.state.chargingTargetSchedules) };
    this.endpoint.emitCommand(EnergyEvse, 'getTargets', {}, this.context);
    return response;
  }

  /**
   * Clears all stored weekly charging targets and their derived attributes.
   *
   * Matter 1.6.1 Application Cluster § 9.3.9.8.1 requires all targets to be cleared, the four
   * `NextCharge*` attributes to no longer describe a scheduled charge, and automatic charging to stop.
   *
   * @returns {void} No return value; this command always succeeds.
   */
  override async clearTargets(): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeEnergyEvseServer: clearTargets (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('EnergyEvse.clearTargets', {
      command: 'clearTargets',
      request: {},
      cluster: EnergyEvseServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
    });
    // Matter 1.6.1 Application Cluster § 9.3.9.8.1: Clear all stored charging targets.
    this.state.chargingTargetSchedules = [];
    const modeState = this.endpoint.stateOf(EnergyEvseModeServer);
    const isAutomaticMode = modeState.supportedModes.some(
      (mode) => mode.mode === modeState.currentMode && mode.modeTags.some((tag) => tag.value === (EnergyEvseMode.ModeTag.TimeOfUse as number)),
    );
    // Matter 1.6.1 Application Cluster § 9.3.9.8.1: Stop active charging when clearing the targets used by automatic mode.
    if (isAutomaticMode && this.state.state === EnergyEvse.State.PluggedInCharging) {
      // Matter 1.6.1 Application Cluster § 9.3.9.8.1: Stop charging when ClearTargets removes the schedule used by automatic mode.
      this.#stopCharging(EnergyEvse.EnergyTransferStoppedReason.EvseStopped);
    }
    // Matter 1.6.1 Application Cluster § 9.3.9.8.1: Clear the attributes derived from the stored charging targets.
    this.#clearNextChargeTarget();
    this.endpoint.emitCommand(EnergyEvse, 'clearTargets', {}, this.context);
  }

  /**
   * Converts a Matter target-day bitmap to its seven-bit numeric representation.
   *
   * @param {EnergyEvse.TargetDayOfWeek} days - Days selected by the charging-target schedule.
   * @returns {number} Numeric bitmap with Sunday at bit 0 and Saturday at bit 6.
   */
  #encodeTargetDays(days: EnergyEvse.TargetDayOfWeek): number {
    return (
      (days.sunday ? 0x01 : 0) |
      (days.monday ? 0x02 : 0) |
      (days.tuesday ? 0x04 : 0) |
      (days.wednesday ? 0x08 : 0) |
      (days.thursday ? 0x10 : 0) |
      (days.friday ? 0x20 : 0) |
      (days.saturday ? 0x40 : 0)
    );
  }

  /** Clears the schedule-derived attributes as required when no active scheduled charge exists. */
  #clearNextChargeTarget(): void {
    // Matter 1.6.1 Application Cluster § 9.3.8.12: Set NextChargeStartTime to null when no active scheduled charge exists.
    this.state.nextChargeStartTime = null;
    // Matter 1.6.1 Application Cluster § 9.3.8.13: Set NextChargeTargetTime to null when no active scheduled charge exists.
    this.state.nextChargeTargetTime = null;
    // Matter 1.6.1 Application Cluster § 9.3.8.14: Set NextChargeRequiredEnergy to null when no active scheduled charge exists.
    this.state.nextChargeRequiredEnergy = null;
    // Matter 1.6.1 Application Cluster § 9.3.8.15: Set NextChargeTargetSoC to null when no active scheduled charge exists.
    this.state.nextChargeTargetSoC = null;
  }

  /** Updates the next scheduled charge attributes from the stored weekly schedule. */
  #updateNextChargeTarget(): void {
    // Matter 1.6.1 Application Cluster § 9.3.8.12, § 9.3.8.13, § 9.3.8.14, § 9.3.8.15: Clear stale next charging target attributes before deriving new values.
    this.#clearNextChargeTarget();
    // Matter 1.6.1 Application Cluster § 9.3.8.12: Only expose next scheduled-charge attributes while charging is enabled and an EV is connected.
    if (!this.#isChargingActive() || this.state.state === EnergyEvse.State.NotPluggedIn) return;

    const now = new Date(Time.nowMs);
    for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
      const targetDate = new Date(now);
      targetDate.setDate(now.getDate() + dayOffset);
      const dayBit = 1 << targetDate.getDay();
      const schedule = this.state.chargingTargetSchedules.find((candidate) => (this.#encodeTargetDays(candidate.dayOfWeekForSequence) & dayBit) !== 0);
      // Matter 1.6.1 Application Cluster § 9.3.8.13: Select the next completion time only from days with a charging schedule.
      if (!schedule) continue;
      const targets = schedule.chargingTargets.toSorted((a, b) => a.targetTimeMinutesPastMidnight - b.targetTimeMinutesPastMidnight);
      for (const target of targets) {
        targetDate.setHours(0, target.targetTimeMinutesPastMidnight, 0, 0);
        // Matter 1.6.1 Application Cluster § 9.3.8.13: Select a future completion time for the next scheduled charge.
        if (targetDate.getTime() <= now.getTime()) continue;
        const targetTime = Math.floor(targetDate.getTime() / 1000);
        const useTargetSoC = target.targetSoC !== undefined && (target.addedEnergy === undefined || (this.features.soCReporting && this.state.stateOfCharge !== null));
        const requiredEnergy = useTargetSoC || target.addedEnergy === undefined ? null : target.addedEnergy;
        const targetSoCReached = useTargetSoC && this.state.stateOfCharge !== null && this.state.stateOfCharge >= Number(target.targetSoC);
        // Matter 1.6.1 Application Cluster § 9.3.8.13: Set NextChargeTargetTime to the next scheduled charging completion time.
        this.state.nextChargeTargetTime = targetTime;
        // Matter 1.6.1 Application Cluster § 9.3.8.14: Set NextChargeRequiredEnergy from the next target when AddedEnergy is present.
        this.state.nextChargeRequiredEnergy = requiredEnergy;
        // Matter 1.6.1 Application Cluster § 9.3.8.15: Report the next target SoC, or null when the target uses AddedEnergy.
        this.state.nextChargeTargetSoC = useTargetSoC ? Number(target.targetSoC) : null;
        // Matter 1.6.1 Application Cluster § 9.3.9.5.2: Estimate scheduled charging duration using the offered current and local voltage.
        // This default device assumes a nominal 230 V supply.
        const maximumPowerMw = (230_000 * Number(this.state.maximumChargeCurrent)) / 1_000;
        // A zero offered current cannot provide a finite duration; retain a valid time before the target until
        // charging is enabled with a usable current and this calculation runs again.
        const chargingSeconds = requiredEnergy === null || maximumPowerMw <= 0 ? 1 : Math.max(1, Math.ceil((Number(requiredEnergy) * 3_600) / maximumPowerMw));
        // Matter 1.6.1 Application Cluster § 9.3.8.12: Set NextChargeStartTime from the target time and estimated charging duration.
        this.state.nextChargeStartTime = targetSoCReached ? null : targetTime - chargingSeconds;
        return;
      }
    }
  }
}

// Matter 1.6.1 Application Cluster § 9.3.9.5.2 mandates RESOURCE_EXHAUSTED when a command contains more targets than the EVSE
// supports. Register an error handler so matter.js uses model validation for this command. Let setTargets enforce
// the nested list limit while the model validator continues to check the outer list and each target's fields.
Supervision(MatterbridgeEnergyEvseServer, 'setTargets').onValidationError = (error): never => {
  // Matter 1.6.1 Application Cluster § 9.3.7.6: A missing TargetSoC when SoC reporting is supported is an invalid command.
  // ConformanceError exposes the field path and violation detail only in its message.
  if (
    error instanceof ConformanceError &&
    /^Validating EnergyEvse\.setTargets\.chargingTargetSchedules\.\d+\.chargingTargets\.\d+\.targetSoC: .*Matter requires you to set this attribute/.test(error.message)
  ) {
    throw new StatusResponse.InvalidCommandError('MatterbridgeEnergyEvseServer: targetSoC is required when SoC reporting is available');
  }
  throw error;
};
Supervision(MatterbridgeEnergyEvseServer.prototype.constructor, 'setTargets', 'chargingTargetSchedules', 'entry', 'chargingTargets').constraint = false;

export namespace MatterbridgeEnergyEvseServer {
  /** Internal timer and energy transfer state for the Energy EVSE server. */
  export class Internal {
    chargingExpiryTimer: Timer | undefined;
    dischargingExpiryTimer: Timer | undefined;
    maximumChargeCurrentUpdateTimer: Timer | undefined;
    /** Energy charged since the last EnergyTransferStarted event, in mWh. */
    energyTransferred = 0;
    /** Energy discharged since the last EnergyTransferStarted event, in mWh. */
    energyDischarged = 0;
  }
  /** Persistent Energy EVSE command state not represented by cluster attributes. */
  export class State extends EnergyEvseServer.with(EnergyEvse.Feature.ChargingPreferences).State {
    chargingTargetSchedules: EnergyEvse.ChargingTargetSchedule[] = [];
    requestedMaximumChargeCurrent: number | undefined = undefined;
    requestedMaximumDischargeCurrent: number | undefined = undefined;
  }
  // The class is already defined, so the compiler-generated namespace fallback (`Foo || (Foo = {})`) is unreachable.
  /* v8 ignore next 1 */
}

/**
 * Energy EVSE mode server that validates and applies mode changes.
 */
export class MatterbridgeEnergyEvseModeServer extends EnergyEvseModeServer {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;

  /**
   * Handles the EnergyEvseMode `ChangeToMode` command.
   *
   * @param {ModeBase.ChangeToModeRequest} request - Mode change request payload.
   * @returns {ModeBase.ChangeToModeResponse} Command response with change status.
   */
  override async changeToMode(request: ModeBase.ChangeToModeRequest): Promise<ModeBase.ChangeToModeResponse> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeEnergyEvseModeServer: changing mode to ${request.newMode} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('EnergyEvseMode.changeToMode', {
      command: 'changeToMode',
      request,
      cluster: EnergyEvseModeServer.id,
      attributes: this.state,
      endpoint: this.endpoint,
    });
    const supported = this.state.supportedModes.find((mode) => mode.mode === request.newMode);
    // Matter 1.6.1 Application Cluster § 1.10.7.1.1: Reject ChangeToMode with UnsupportedMode if NewMode matches no SupportedModes entry.
    if (!supported) {
      device.log.error(
        `MatterbridgeEnergyEvseModeServer: changeToMode called with unsupported newMode: ${request.newMode} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
      // Matter 1.6.1 Application Cluster § 1.10.7.2.1.2: "If the Status field is set to UnsupportedMode, the StatusText field SHALL be an empty string."
      return { status: ModeBase.ModeChangeStatus.UnsupportedMode, statusText: '' };
    }
    // Matter 1.6.1 Application Cluster § 1.10.7.1.1: Set CurrentMode to NewMode when the transition succeeds.
    this.state.currentMode = request.newMode;
    device.log.debug(
      `MatterbridgeEnergyEvseModeServer: changeToMode called with newMode ${request.newMode} => ${supported.label} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    this.endpoint.emitCommand(EnergyEvseMode, 'changeToMode', request, this.context);
    return { status: ModeBase.ModeChangeStatus.Success, statusText: 'Success' };
  }
}
