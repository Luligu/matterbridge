/**
 * @file packages/core/src/devices/electricalUtilityMeter.ts
 * @description This file contains the ElectricalUtilityMeter class.
 * @author Luca Liguori
 * @created 2026-08-15
 * @version 1.0.2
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

// @matter
import { CommodityTariffChronologyTag, CommodityTariffCommodityTag, CommodityTariffFlowTag, ElectricalMeasurementTag, PowerSourceTag } from '@matter/node';
import { CommodityMeteringServer } from '@matter/node/behaviors/commodity-metering';
import { CommodityPriceServer } from '@matter/node/behaviors/commodity-price';
import { CommodityTariffServer } from '@matter/node/behaviors/commodity-tariff';
import { ElectricalGridConditionsServer } from '@matter/node/behaviors/electrical-grid-conditions';
import { MeterIdentificationServer } from '@matter/node/behaviors/meter-identification';
import type { CommodityMetering } from '@matter/types/clusters/commodity-metering';
import { CommodityPrice } from '@matter/types/clusters/commodity-price';
import { CommodityTariff } from '@matter/types/clusters/commodity-tariff';
import type { ElectricalGridConditions } from '@matter/types/clusters/electrical-grid-conditions';
import type { MeterIdentification } from '@matter/types/clusters/meter-identification';
import { StatusResponse } from '@matter/types/common';
import type { EndpointNumber } from '@matter/types/datatype';
import { type Currency, type Semtag, TariffUnit } from '@matter/types/globals';
// @matterbridge
import { fireAndForget } from '@matterbridge/utils/wait';

// Matterbridge
import { MatterbridgeServer } from '../behaviors/matterbridgeServer.js';
import { electricalEnergyTariff, electricalMeter, electricalSensor, electricalUtilityMeter, meterReferencePoint, powerSource } from '../matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import type { ClusterAttributeValues } from '../matterbridgeEndpointCommandHandler.js';
import { getSemtag } from '../matterbridgeEndpointHelpers.js';

/**
 * CommodityPrice server (Matter 1.6.1 Application Cluster § 9.9) that implements the mandatory `GetDetailedPrice`
 * command (Matter 1.6.1 Application Cluster § 9.9.7.1) by returning the endpoint's own already-published `currentPrice` attribute (§ 9.9.6.3) as-is.
 *
 * matter.js does not yet provide a default implementation of this command (it throws "unimplemented" by default).
 *
 * `PriceChange` (Matter 1.6.1 Application Cluster § 9.9.8.1) is optional conformance with no feature gate, so matter.js excludes it from the
 * cluster's runtime schema unless explicitly enabled via `.enable({ events: { priceChange: true } })` — without
 * this, a `PriceChange` subscription request (chip `TC_SEPR_2_2`) fails with `INVALID_ACTION` even though the
 * event is otherwise spec-conformant to emit.
 */
export class MatterbridgeCommodityPriceServer extends CommodityPriceServer.enable({ events: { priceChange: true } }) {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;

  /**
   * Returns the endpoint's own already-published `currentPrice` attribute as the detailed price.
   *
   * Matter 1.6.1 Application Cluster § 9.9.7.1 (GetDetailedPrice).
   *
   * @param {CommodityPrice.GetDetailedPriceRequest} request - Get-detailed-price request payload.
   * @returns {Promise<CommodityPrice.GetDetailedPriceResponse>} The current price, unchanged.
   */
  override async getDetailedPriceRequest(request: CommodityPrice.GetDetailedPriceRequest): Promise<CommodityPrice.GetDetailedPriceResponse> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeCommodityPriceServer: getDetailedPrice (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('CommodityPrice.getDetailedPriceRequest', {
      command: 'getDetailedPriceRequest',
      request,
      cluster: CommodityPriceServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof CommodityPrice)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    // Matter 1.6.1 Application Cluster § 9.9.7.2.1: Return the current price, or null when it is unknown.
    const response = { currentPrice: this.state.currentPrice };
    this.endpoint.emitCommand(CommodityPrice, 'getDetailedPriceRequest', request, this.context);
    return response;
  }
}

/**
 * CommodityTariff server (Matter 1.6.1 Application Cluster § 9.12) with the `Pricing` feature (required for the
 * `TariffInfo.Currency` (Matter 1.6.1 Application Cluster § 9.12.6.1) and `TariffComponent.Price` fields) that implements the mandatory
 * `GetTariffComponent` (Matter 1.6.1 Application Cluster § 9.12.7.1) and `GetDayEntry` (§ 9.12.7.3) commands as plain lookups against the endpoint's
 * own already-published `tariffComponents`/`tariffPeriods`/`dayEntries` attributes.
 *
 * matter.js does not yet provide a default implementation of these commands (they throw "unimplemented" by default).
 */
export class MatterbridgeCommodityTariffServer extends CommodityTariffServer.with(CommodityTariff.Feature.Pricing) {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;

  /**
   * Looks up the requested tariff component (and the label/day entries of the tariff period that references it)
   * among the values already published on `tariffComponents`/`tariffPeriods`.
   *
   * Matter 1.6.1 Application Cluster § 9.12.7.1 (GetTariffComponent).
   *
   * @param {CommodityTariff.GetTariffComponentRequest} request - Get-tariff-component request payload.
   * @returns {Promise<CommodityTariff.GetTariffComponentResponse>} The matching tariff component, with the label and day entry ids of the period it belongs to, if any.
   */
  override async getTariffComponent(request: CommodityTariff.GetTariffComponentRequest): Promise<CommodityTariff.GetTariffComponentResponse> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeCommodityTariffServer: getTariffComponent ${request.tariffComponentId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('CommodityTariff.getTariffComponent', {
      command: 'getTariffComponent',
      request,
      cluster: CommodityTariffServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof CommodityTariff)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    const tariffComponent = (this.state.tariffComponents ?? []).find((component) => component.tariffComponentId === request.tariffComponentId);
    // Matter 1.6.1 Application Cluster § 9.12.7.1.2: Reject GetTariffComponent with NOT_FOUND if the requested TariffComponentID is unavailable.
    if (!tariffComponent) {
      throw new StatusResponse.NotFoundError(
        `MatterbridgeCommodityTariffServer: no TariffComponent with id ${request.tariffComponentId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
    }
    const period = (this.state.tariffPeriods ?? []).find((p) => p.tariffComponentIds.includes(request.tariffComponentId));
    // Matter 1.6.1 Application Cluster § 9.12.7.1.2: Return information about the available requested tariff component.
    const response = { label: period?.label ?? null, dayEntryIds: period?.dayEntryIds ?? [], tariffComponent };
    this.endpoint.emitCommand(CommodityTariff, 'getTariffComponent', request, this.context);
    return response;
  }

  /**
   * Looks up the requested day entry among the values already published on `dayEntries`.
   *
   * Matter 1.6.1 Application Cluster § 9.12.7.3 (GetDayEntry).
   *
   * @param {CommodityTariff.GetDayEntryRequest} request - Get-day-entry request payload.
   * @returns {Promise<CommodityTariff.GetDayEntryResponse>} The matching day entry.
   */
  override async getDayEntry(request: CommodityTariff.GetDayEntryRequest): Promise<CommodityTariff.GetDayEntryResponse> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeCommodityTariffServer: getDayEntry ${request.dayEntryId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('CommodityTariff.getDayEntry', {
      command: 'getDayEntry',
      request,
      cluster: CommodityTariffServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof CommodityTariff)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    const dayEntry = (this.state.dayEntries ?? []).find((entry) => entry.dayEntryId === request.dayEntryId);
    // Matter 1.6.1 Application Cluster § 9.12.7.3.2: Reject GetDayEntry with NOT_FOUND if the requested DayEntryID is unavailable.
    if (!dayEntry) {
      throw new StatusResponse.NotFoundError(
        `MatterbridgeCommodityTariffServer: no DayEntry with id ${request.dayEntryId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
    }
    // Matter 1.6.1 Application Cluster § 9.12.7.3.2: Return the available requested day entry.
    const response = { dayEntry };
    this.endpoint.emitCommand(CommodityTariff, 'getDayEntry', request, this.context);
    return response;
  }
}

/**
 * CommodityMetering server (Matter 1.6.1 Application Cluster § 9.11). The cluster defines no commands and no
 * events, so there is no default behavior to override — this class exists to keep every cluster on this endpoint
 * behind its own Matterbridge-prefixed server, matching the other Commodity* servers above.
 */
export class MatterbridgeCommodityMeteringServer extends CommodityMeteringServer {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;
}

/**
 * Options for {@link ElectricalUtilityMeter}. See Matter 1.6.1 Application Cluster § 9.10 (Meter Identification).
 */
export interface ElectricalUtilityMeterOptions {
  /** Endpoint operating mode. */
  mode?: 'server' | 'matter';
  /** Stable storage key for the endpoint. Defaults to `${name}-${serial}` with spaces removed. */
  id?: string;
  /** Explicit endpoint number. */
  number?: EndpointNumber;
  /** The meter type, decided by the manufacturer. Defaults to `null` (not available). Matter 1.6.1 Application Cluster § 9.10.6.1. */
  meterType?: MeterIdentification.MeterType | null;
  /** The unique identification of the connection point for the premises. Defaults to `null` (not available). Matter 1.6.1 Application Cluster § 9.10.6.2. */
  pointOfDelivery?: string | null;
  /** The serial number of the meter. Defaults to `null` (not available). Matter 1.6.1 Application Cluster § 9.10.6.3. */
  meterSerialNumber?: string | null;
  /** The underlying protocol version to express local market features. Defaults to `null` (not available). Matter 1.6.1 Application Cluster § 9.10.6.4. */
  protocolVersion?: string | null;
  /** Semantic tags for endpoint disambiguation. Defaults to the Grid power source tag. */
  tagList?: Semtag[];
}

/**
 * Options for {@link ElectricalUtilityMeter.addElectricalMeter}. See Matter 1.6.1 Application Cluster § 9.11
 * (Commodity Metering).
 */
export interface ElectricalMeterOptions {
  /** Stable storage key for the endpoint. Defaults to `name`. */
  id?: string;
  /** Explicit endpoint number. */
  number?: EndpointNumber;
  /** Voltage value in millivolts. Defaults to `null` (not available). */
  voltage?: number | bigint | null;
  /** Current value in milliamperes. Defaults to `null` (not available). */
  current?: number | bigint | null;
  /** Active power value in milliwatts. Defaults to `null` (not available). */
  power?: number | bigint | null;
  /** Cumulative energy imported, in mWh. Defaults to `null` (not available). */
  energyImported?: number | bigint | null;
  /** Cumulative energy exported, in mWh. Defaults to `null` (not available). */
  energyExported?: number | bigint | null;
  /** The most recent summed value(s) of a commodity delivered to and consumed in the premises. Defaults to `null` (not available). Matter 1.6.1 Application Cluster § 9.11.5.1. */
  meteredQuantity?: CommodityMetering.MeteredQuantity[] | null;
  /** The UTC timestamp (epoch-s) for when `meteredQuantity` was last updated. Defaults to `null` (not available). Matter 1.6.1 Application Cluster § 9.11.5.2. */
  meteredQuantityTimestamp?: number | null;
  /** The unit for the Quantity field on all entries in `meteredQuantity`. Defaults to `null` (not available). Matter 1.6.1 Application Cluster § 9.11.5.3. */
  tariffUnit?: TariffUnit | null;
  /** The maximum number of entries in `meteredQuantity`. Defaults to `null` (not available). Matter 1.6.1 Application Cluster § 9.11.5.4. */
  maximumMeteredQuantities?: number | null;
  /** Optional tariff cluster options. When present, the endpoint also exposes the Electrical Energy Tariff device type. */
  energyTariff?: ElectricalEnergyTariffOptions;
  /** Semantic tags for endpoint disambiguation, e.g. to disambiguate multiple electrical meters. Defaults to AC/Grid/Import/Current. */
  tagList?: Semtag[];
}

/**
 * Options for {@link ElectricalUtilityMeter.addElectricalEnergyTariff}. See Matter 1.6.1 Application Cluster § 9.9
 * (Commodity Price), Matter 1.6.1 Application Cluster § 9.12 (Commodity Tariff), and § 9.13 (Electrical Grid Conditions).
 */
export interface ElectricalEnergyTariffOptions {
  /** Stable storage key for the endpoint. Defaults to `name`. */
  id?: string;
  /** Explicit endpoint number. */
  number?: EndpointNumber;
  /**
   * The tariff label, e.g. "Standard". Defaults to `null` (not available). Ignored (`tariffInfo` stays `null`) if
   * neither this, providerName, nor currency are provided. Matter 1.6.1 Application Cluster § 9.12.6.1 (TariffInfo).
   */
  tariffLabel?: string | null;
  /** The tariff provider's name. Defaults to `null` (not available). Matter 1.6.1 Application Cluster § 9.12.6.1 (TariffInfo). */
  providerName?: string | null;
  /**
   * The unit of measure for all pricing data reported by this endpoint's CommodityPrice cluster. Defaults to
   * `TariffUnit.KWh`. Matter 1.6.1 Application Cluster § 9.9.6.1. Also used for the CommodityTariff cluster's `tariffUnit` (§ 9.12.6.2), which per
   * spec is only published when `tariffInfo` is not `null` — otherwise it is forced to `null` too.
   */
  tariffUnit?: TariffUnit;
  /** The currency for all tariff and pricing data reported by this endpoint. Defaults to `null` (unknown). Matter 1.6.1 Application Cluster § 9.9.6.2, § 9.12.6.1. */
  currency?: Currency | null;
  /** The current price. Defaults to `null` (unknown). Matter 1.6.1 Application Cluster § 9.9.6.3. */
  currentPrice?: CommodityPrice.CommodityPriceStruct | null;
  /** Whether there is known to be local generation (e.g. Solar PV or Battery Storage) at the premises. Defaults to `null` (unknown). Matter 1.6.1 Application Cluster § 9.13.6.1. */
  localGenerationAvailable?: boolean | null;
  /** The current electricity supply conditions. Defaults to `null` (unknown). Matter 1.6.1 Application Cluster § 9.13.6.2. */
  currentConditions?: ElectricalGridConditions.ElectricalGridConditionsStruct | null;
  /**
   * The UTC timestamp at which the published calendar becomes active. Defaults to `null` (not available). Forced to
   * `null` regardless of the given value when `tariffInfo` is `null` (i.e. none of `tariffLabel`, `providerName`,
   * `currency` are given), per Matter 1.6.1 Application Cluster § 9.12.6.3.
   */
  startDate?: number | null;
  /**
   * The list of day entries included in this calendar. Defaults to `null` (not available). Forced to `null`
   * regardless of the given value when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.4.
   */
  dayEntries?: CommodityTariff.DayEntry[] | null;
  /**
   * The list of day patterns used in `calendarPeriods`. Defaults to `null` (not available). Forced to `null`
   * regardless of the given value when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.5.
   */
  dayPatterns?: CommodityTariff.DayPattern[] | null;
  /**
   * The list of calendar periods comprising this calendar. Defaults to `null` (not available). Forced to `null`
   * regardless of the given value when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.6.
   */
  calendarPeriods?: CommodityTariff.CalendarPeriod[] | null;
  /**
   * The list of days to overlay on this calendar. Defaults to `null` (not available). Forced to `null` regardless of
   * the given value when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.7.
   */
  individualDays?: CommodityTariff.Day[] | null;
  /**
   * The current day's day entries. Defaults to `null` (not available). Forced to `null` regardless of the given
   * value when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.8.
   */
  currentDay?: CommodityTariff.Day | null;
  /**
   * The next day's day entries. Defaults to `null` (not available). Forced to `null` regardless of the given value
   * when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.9.
   */
  nextDay?: CommodityTariff.Day | null;
  /**
   * The currently active day entry. Defaults to `null` (not available). Forced to `null` regardless of the given
   * value when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.10.
   */
  currentDayEntry?: CommodityTariff.DayEntry | null;
  /**
   * The UTC date when `currentDay`/`currentDayEntry`/`currentTariffComponents` were last updated. Defaults to `null`
   * (not available). Forced to `null` regardless of the given value when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.11.
   */
  currentDayEntryDate?: number | null;
  /**
   * The predicted next active day entry. Defaults to `null` (not available). Forced to `null` regardless of the
   * given value when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.12.
   */
  nextDayEntry?: CommodityTariff.DayEntry | null;
  /**
   * The predicted UTC date when `currentDay`/`currentDayEntry`/`currentTariffComponents` will update to
   * `nextDay`/`nextDayEntry`/`nextTariffComponents`. Defaults to `null` (not available). Forced to `null` regardless
   * of the given value when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.13.
   */
  nextDayEntryDate?: number | null;
  /**
   * The list of tariff components for the tariff. Defaults to `null` (not available). Forced to `null` regardless of
   * the given value when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.14.
   */
  tariffComponents?: CommodityTariff.TariffComponent[] | null;
  /**
   * The list of tariff periods for the tariff. Defaults to `null` (not available). Forced to `null` regardless of
   * the given value when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.15.
   */
  tariffPeriods?: CommodityTariff.TariffPeriod[] | null;
  /**
   * The currently active tariff components. Defaults to `null` (not available). Forced to `null` regardless of the
   * given value when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.16.
   */
  currentTariffComponents?: CommodityTariff.TariffComponent[] | null;
  /**
   * The predicted next active tariff components. Defaults to `null` (not available). Forced to `null` regardless of
   * the given value when `tariffInfo` is `null`, per Matter 1.6.1 Application Cluster § 9.12.6.17.
   */
  nextTariffComponents?: CommodityTariff.TariffComponent[] | null;
  /**
   * Semantic tags for endpoint disambiguation. Defaults to the CurrentActiveTariff chronology tag and the
   * ElectricalEnergy commodity tag.
   */
  tagList?: Semtag[];
}

/**
 * Matterbridge endpoint representing an electrical utility meter device.
 *
 * Matter 1.6.1 Device Library § 14.9 (Electrical Utility Meter Device Type, superset of Meter Reference Point
 * Matter 1.6.1 Device Library § 14.6), § 14.9.5 (Cluster Requirements: MeterIdentification), § 14.9.6 (Electrical Utility Meter Topology —
 * Basic Utility Meter example: EP1 Electrical Utility Meter + Meter Reference Point / EP2 Electrical Meter +
 * Electrical Energy Tariff + Electrical Sensor / EP3 Electrical Energy Tariff).
 *
 * @remarks
 * Matter 1.6.1 Device Library § 14.6.6, inherited from Meter Reference Point via the superset relationship, requires this device to be composed
 * of at least one child endpoint with the Electrical Meter device type and at least one with Electrical Energy
 * Tariff. This is left to the caller, not enforced here (matching how `Oven`/`Refrigerator`/`Cooktop` leave their own
 * "min 1" composition rules to `addCabinet`/`addSurface`) — use `addElectricalMeter` to add at least one electrical
 * meter endpoint and `addElectricalEnergyTariff` to add at least one tariff endpoint for a spec-conformant device.
 *
 * Matter 1.6.1 Device Library § 14.9.4 also marks the `TimeSynchronization` cluster as mandatory on the node's Root Node endpoint (not this
 * endpoint) whenever an Electrical Utility Meter device type is present. This is intentionally not implemented here:
 * it is out of reach of a device endpoint (it belongs on the Matterbridge server node's own root endpoint), the chip
 * `TC_MTRID`/`TC_COMMTR`/`TC_SETRF`/`TC_EGC`/`TC_EPM`/`TC_EEM` certification tests do not exercise it, and even
 * chip's own `examples/energy-gateway-app` reference app does not wire it up.
 */
export class ElectricalUtilityMeter extends MatterbridgeEndpoint {
  /**
   * Creates an ElectricalUtilityMeter endpoint and configures the MeterIdentification cluster.
   *
   * @param {string} name - Human-readable device name.
   * @param {string} serial - Device serial number.
   * @param {ElectricalUtilityMeterOptions} [options] - Optional initial cluster attribute values.
   */
  constructor(name: string, serial: string, options: ElectricalUtilityMeterOptions = {}) {
    const { meterType = null, pointOfDelivery = null, meterSerialNumber = null, protocolVersion = null, tagList = [getSemtag(PowerSourceTag.Grid)] } = options;
    super([electricalUtilityMeter, meterReferencePoint, powerSource], {
      id: options.id ?? `${name.replaceAll(' ', '')}-${serial.replaceAll(' ', '')}`,
      number: options.number,
      tagList,
      mode: options.mode,
    });

    this.createDefaultIdentifyClusterServer();
    this.createDefaultBasicInformationClusterServer(name, serial, 0xfff1, 'Matterbridge', 0x8000, 'Matterbridge Electrical Utility Meter');
    this.createDefaultPowerSourceWiredClusterServer();
    this.createDefaultMeterIdentificationClusterServer(meterType, pointOfDelivery, meterSerialNumber, protocolVersion);
    this.addRequiredClusterServers();
    fireAndForget(this.addFixedLabel('composed', 'UtilityMeter'), this.log, 'Error adding composed label to UtilityMeter');
  }

  /**
   * Creates a default Meter Identification Cluster Server.
   *
   * Matter 1.6.1 Application Cluster § 9.10 (Meter Identification), required by the Electrical Utility Meter
   * device type (Matter 1.6.1 Device Library § 14.9.5).
   *
   * @param {MeterIdentification.MeterType | null} [meterType] - The meter type, decided by the manufacturer. Defaults to `null` (not available). Matter 1.6.1 Application Cluster § 9.10.6.1.
   * @param {string | null} [pointOfDelivery] - The unique identification of the connection point for the premises. Defaults to `null` (not available). Matter 1.6.1 Application Cluster § 9.10.6.2.
   * @param {string | null} [meterSerialNumber] - The serial number of the meter. Defaults to `null` (not available). Matter 1.6.1 Application Cluster § 9.10.6.3.
   * @param {string | null} [protocolVersion] - The underlying protocol version to express local market features. Defaults to `null` (not available). Matter 1.6.1 Application Cluster § 9.10.6.4.
   * @returns {this} The current ElectricalUtilityMeter instance for chaining.
   */
  createDefaultMeterIdentificationClusterServer(
    meterType: MeterIdentification.MeterType | null = null,
    pointOfDelivery: string | null = null,
    meterSerialNumber: string | null = null,
    protocolVersion: string | null = null,
  ): this {
    this.behaviors.require(MeterIdentificationServer, { meterType, pointOfDelivery, meterSerialNumber, protocolVersion });
    return this;
  }

  /**
   * Adds an Electrical Meter child endpoint (combined with the Electrical Sensor device type, as required by the
   * Electrical Meter device type composition rules) and configures the ElectricalPowerMeasurement,
   * ElectricalEnergyMeasurement and CommodityMetering clusters.
   *
   * Matter 1.6.1 Device Library § 14.8 (Electrical Meter Device Type), § 14.8.4 (Cluster Requirements:
   * ElectricalPowerMeasurement, ElectricalEnergyMeasurement mandatory, CommodityMetering optional/provisional) and
   * Matter 1.6.1 Device Library § 2.6 (Electrical Sensor Device Type). CommodityMetering itself is Matter 1.6.1 Application Cluster § 9.11 —
   * see chip `TC_COMMTR_2_1`/`TC_COMMTR_3_1` for the certification checks this default satisfies (all attributes
   * nullable, `tariffUnit` in range 0-1, `meteredQuantity` length bounded by `maximumMeteredQuantities`).
   *
   * @param {string} name - Human-readable name of the electrical meter endpoint.
   * @param {ElectricalMeterOptions} [options] - Optional initial cluster attribute values.
   * @returns {MatterbridgeEndpoint} The created electrical meter endpoint.
   */
  addElectricalMeter(name: string, options: ElectricalMeterOptions = {}): MatterbridgeEndpoint {
    const {
      voltage = null,
      current = null,
      power = null,
      energyImported = null,
      energyExported = null,
      meteredQuantity = null,
      meteredQuantityTimestamp = null,
      tariffUnit = null,
      maximumMeteredQuantities = null,
      energyTariff,
      id,
      number,
      tagList = [getSemtag(ElectricalMeasurementTag.Ac), getSemtag(PowerSourceTag.Grid), getSemtag(CommodityTariffFlowTag.Import), getSemtag(CommodityTariffChronologyTag.Current)],
    } = options;
    const meter = this.addChildDeviceType(id ?? name, energyTariff ? [electricalMeter, electricalEnergyTariff, electricalSensor] : [electricalMeter, electricalSensor], {
      number,
      tagList,
    })
      .createDefaultPowerTopologyClusterServer()
      .createDefaultElectricalPowerMeasurementClusterServer(voltage, current, power)
      .createDefaultElectricalEnergyMeasurementClusterServer(energyImported, energyExported);
    meter.behaviors.require(MatterbridgeCommodityMeteringServer, { meteredQuantity, meteredQuantityTimestamp, tariffUnit, maximumMeteredQuantities });
    if (energyTariff) this.configureElectricalEnergyTariffClusters(meter, energyTariff);
    meter.addRequiredClusterServers();
    return meter;
  }

  /**
   * Adds an Electrical Energy Tariff child endpoint and configures the CommodityPrice, CommodityTariff and
   * ElectricalGridConditions clusters.
   *
   * Matter 1.6.1 Device Library § 14.7 (Electrical Energy Tariff Device Type), § 14.7.4 (Cluster Requirements:
   * CommodityPrice, ElectricalGridConditions and CommodityTariff, all optional) and its Semantic Tag Requirements
   * (Commodity Tariff Chronology `Current` and Commodity Tariff Commodity `ElectricalEnergy`, both applied via the
   * default `tagList`).
   *
   * Per Matter 1.6.1 Application Cluster § 9.12.6.1, § 9.12.6.2, chip's `TC_SETRF_TestBase` asserts that every
   * CommodityTariff attribute — including `tariffUnit` — must read back `null` while `tariffInfo` is `null`; this is
   * enforced below regardless of the `tariffUnit` option (which otherwise only feeds the CommodityPrice cluster,
   * Matter 1.6.1 Application Cluster § 9.9.6.1, where `tariffUnit` is non-nullable).
   *
   * @param {string} name - Human-readable name of the electrical energy tariff endpoint.
   * @param {ElectricalEnergyTariffOptions} [options] - Optional initial cluster attribute values.
   * @returns {MatterbridgeEndpoint} The created electrical energy tariff endpoint.
   */
  addElectricalEnergyTariff(name: string, options: ElectricalEnergyTariffOptions = {}): MatterbridgeEndpoint {
    const { id, number, tagList = [getSemtag(CommodityTariffChronologyTag.Current), getSemtag(CommodityTariffCommodityTag.ElectricalEnergy)] } = options;
    const tariff = this.addChildDeviceType(id ?? name, electricalEnergyTariff, { number, tagList });

    this.configureElectricalEnergyTariffClusters(tariff, options);
    tariff.addRequiredClusterServers();
    return tariff;
  }

  private configureElectricalEnergyTariffClusters(endpoint: MatterbridgeEndpoint, options: ElectricalEnergyTariffOptions): void {
    const {
      tariffLabel = null,
      providerName = null,
      tariffUnit = TariffUnit.KWh,
      currency = null,
      currentPrice = null,
      localGenerationAvailable = null,
      currentConditions = null,
      startDate = null,
      dayEntries = null,
      dayPatterns = null,
      calendarPeriods = null,
      individualDays = null,
      currentDay = null,
      nextDay = null,
      currentDayEntry = null,
      currentDayEntryDate = null,
      nextDayEntry = null,
      nextDayEntryDate = null,
      tariffComponents = null,
      tariffPeriods = null,
      currentTariffComponents = null,
      nextTariffComponents = null,
    } = options;

    // Matter 1.6.1 Application Cluster § 9.9.6.3: the Description and Components fields shall be omitted from
    // CurrentPrice's value. matter.js's CommodityPriceStruct model declares a `default: []` for Components
    // (ClassForValueModel.initialize() applies model defaults before overlaying caller-provided keys), so an
    // omitted `components` key on a supplied currentPrice leaves that `[]` default in place rather than
    // clearing it — explicitly overlaying `undefined` here clears it regardless of what the caller passed.
    endpoint.behaviors.require(MatterbridgeCommodityPriceServer, {
      tariffUnit,
      currency,
      currentPrice:
        currentPrice === null
          ? null
          : {
              periodStart: currentPrice.periodStart,
              periodEnd: currentPrice.periodEnd,
              price: currentPrice.price,
              priceLevel: currentPrice.priceLevel,
              description: undefined,
              components: undefined,
            },
    });
    // Matter 1.6.1 Application Cluster § 9.12.6.1: TariffInfo is null unless a label, provider name, or currency is given.
    const tariffInfo =
      tariffLabel !== null || providerName !== null || currency !== null ? { tariffLabel, providerName, currency, blockMode: CommodityTariff.BlockMode.NoBlock } : null;
    // Matter 1.6.1 Application Cluster § 9.12.6.3 to § 9.12.6.17: each schedule attribute "If the tariff is unavailable, this attribute SHALL be null.", same as TariffUnit below.
    endpoint.behaviors.require(MatterbridgeCommodityTariffServer, {
      tariffInfo,
      // Matter 1.6.1 Application Cluster § 9.12.6.2: TariffUnit "If the tariff is unavailable, this attribute SHALL be null." (chip TC_SETRF_TestBase.check_tariff_unit_attribute).
      tariffUnit: tariffInfo === null ? null : tariffUnit,
      startDate: tariffInfo === null ? null : startDate,
      dayEntries: tariffInfo === null ? null : dayEntries,
      dayPatterns: tariffInfo === null ? null : dayPatterns,
      calendarPeriods: tariffInfo === null ? null : calendarPeriods,
      individualDays: tariffInfo === null ? null : individualDays,
      tariffComponents: tariffInfo === null ? null : tariffComponents,
      tariffPeriods: tariffInfo === null ? null : tariffPeriods,
      currentDay: tariffInfo === null ? null : currentDay,
      nextDay: tariffInfo === null ? null : nextDay,
      currentDayEntry: tariffInfo === null ? null : currentDayEntry,
      currentDayEntryDate: tariffInfo === null ? null : currentDayEntryDate,
      nextDayEntry: tariffInfo === null ? null : nextDayEntry,
      nextDayEntryDate: tariffInfo === null ? null : nextDayEntryDate,
      currentTariffComponents: tariffInfo === null ? null : currentTariffComponents,
      nextTariffComponents: tariffInfo === null ? null : nextTariffComponents,
    });
    endpoint.behaviors.require(ElectricalGridConditionsServer, { localGenerationAvailable, currentConditions });
  }
}
