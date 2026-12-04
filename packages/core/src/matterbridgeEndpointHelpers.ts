/**
 * @file packages/core/src/matterbridgeEndpointHelpers.ts
 * @description This file contains the helpers for the class MatterbridgeEndpoint.
 * @author Luca Liguori
 * @created 2024-10-01
 * @version 2.2.0
 * @license Apache-2.0
 *
 * Copyright 2024, 2025, 2026 Luca Liguori.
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

/* oxlint-disable max-lines */
/* oxlint-disable typescript/no-unsafe-type-assertion */
/* oxlint-disable typescript/prefer-nullish-coalescing */
/* oxlint-disable unicorn/no-negated-condition */
/* oxlint-disable no-param-reassign */
/* oxlint-disable typescript/explicit-function-return-type */
/* oxlint-disable typescript/explicit-module-boundary-types */

// TODO: analyze each rule

// Other modules
import { createHash } from 'node:crypto';

// @matter
import { Lifecycle, Observable } from '@matter/general';
import { type ActionContext, type Behavior, ClusterBehavior, type Endpoint, RemoteActorContext, ServerNode } from '@matter/node';
// @matter behaviors
import { ActivatedCarbonFilterMonitoringServer } from '@matter/node/behaviors/activated-carbon-filter-monitoring';
import { AirQualityServer } from '@matter/node/behaviors/air-quality';
import { AmbientContextSensingClient } from '@matter/node/behaviors/ambient-context-sensing';
import { BasicInformationServer } from '@matter/node/behaviors/basic-information';
import { BooleanStateServer } from '@matter/node/behaviors/boolean-state';
import { BridgedDeviceBasicInformationServer } from '@matter/node/behaviors/bridged-device-basic-information';
import { CarbonDioxideConcentrationMeasurementServer } from '@matter/node/behaviors/carbon-dioxide-concentration-measurement';
import { CarbonMonoxideConcentrationMeasurementServer } from '@matter/node/behaviors/carbon-monoxide-concentration-measurement';
import { ClosureControlClient } from '@matter/node/behaviors/closure-control';
import { ClosureDimensionClient } from '@matter/node/behaviors/closure-dimension';
import { ColorControlClient } from '@matter/node/behaviors/color-control';
import { DoorLockClient } from '@matter/node/behaviors/door-lock';
import { ElectricalEnergyMeasurementServer } from '@matter/node/behaviors/electrical-energy-measurement';
import { ElectricalGridConditionsClient } from '@matter/node/behaviors/electrical-grid-conditions';
import { ElectricalPowerMeasurementServer } from '@matter/node/behaviors/electrical-power-measurement';
import { FanControlClient } from '@matter/node/behaviors/fan-control';
import { FixedLabelServer } from '@matter/node/behaviors/fixed-label';
import { FlowMeasurementClient, FlowMeasurementServer } from '@matter/node/behaviors/flow-measurement';
import { FormaldehydeConcentrationMeasurementServer } from '@matter/node/behaviors/formaldehyde-concentration-measurement';
import { GroupsClient, GroupsServer } from '@matter/node/behaviors/groups';
import { HepaFilterMonitoringServer } from '@matter/node/behaviors/hepa-filter-monitoring';
import { IdentifyClient } from '@matter/node/behaviors/identify';
import { IlluminanceMeasurementClient, IlluminanceMeasurementServer } from '@matter/node/behaviors/illuminance-measurement';
import { LevelControlClient } from '@matter/node/behaviors/level-control';
import { NitrogenDioxideConcentrationMeasurementServer } from '@matter/node/behaviors/nitrogen-dioxide-concentration-measurement';
import { OccupancySensingClient } from '@matter/node/behaviors/occupancy-sensing';
import { OnOffClient } from '@matter/node/behaviors/on-off';
import { OtaSoftwareUpdateProviderClient } from '@matter/node/behaviors/ota-software-update-provider';
import { OtaSoftwareUpdateRequestorClient } from '@matter/node/behaviors/ota-software-update-requestor';
import { OzoneConcentrationMeasurementServer } from '@matter/node/behaviors/ozone-concentration-measurement';
import { Pm1ConcentrationMeasurementServer } from '@matter/node/behaviors/pm1-concentration-measurement';
import { Pm10ConcentrationMeasurementServer } from '@matter/node/behaviors/pm10-concentration-measurement';
import { Pm25ConcentrationMeasurementServer } from '@matter/node/behaviors/pm25-concentration-measurement';
import { PowerSourceServer } from '@matter/node/behaviors/power-source';
import { PowerTopologyServer } from '@matter/node/behaviors/power-topology';
import { PressureMeasurementClient, PressureMeasurementServer } from '@matter/node/behaviors/pressure-measurement';
import { PumpConfigurationAndControlClient } from '@matter/node/behaviors/pump-configuration-and-control';
import { RadonConcentrationMeasurementServer } from '@matter/node/behaviors/radon-concentration-measurement';
import { RelativeHumidityMeasurementClient, RelativeHumidityMeasurementServer } from '@matter/node/behaviors/relative-humidity-measurement';
import { ScenesManagementClient, ScenesManagementServer } from '@matter/node/behaviors/scenes-management';
import { SoilMeasurementServer } from '@matter/node/behaviors/soil-measurement';
import { SwitchServer } from '@matter/node/behaviors/switch';
import { TemperatureMeasurementClient, TemperatureMeasurementServer } from '@matter/node/behaviors/temperature-measurement';
import { ThermostatClient } from '@matter/node/behaviors/thermostat';
import { ThermostatUserInterfaceConfigurationServer } from '@matter/node/behaviors/thermostat-user-interface-configuration';
import { TotalVolatileOrganicCompoundsConcentrationMeasurementServer } from '@matter/node/behaviors/total-volatile-organic-compounds-concentration-measurement';
import { UserLabelServer } from '@matter/node/behaviors/user-label';
import { WaterTankLevelMonitoringServer } from '@matter/node/behaviors/water-tank-level-monitoring';
import { WindowCoveringClient } from '@matter/node/behaviors/window-covering';
import { ProtocolMocks } from '@matter/protocol';
// @matter types
import { type ClusterType, getClusterNameById } from '@matter/types/cluster';
import { ActivatedCarbonFilterMonitoring } from '@matter/types/clusters/activated-carbon-filter-monitoring';
import { AirQuality } from '@matter/types/clusters/air-quality';
import { AmbientContextSensing } from '@matter/types/clusters/ambient-context-sensing';
import { BasicInformation } from '@matter/types/clusters/basic-information';
import { Binding } from '@matter/types/clusters/binding';
import { BooleanState } from '@matter/types/clusters/boolean-state';
import { BooleanStateConfiguration } from '@matter/types/clusters/boolean-state-configuration';
import { BridgedDeviceBasicInformation } from '@matter/types/clusters/bridged-device-basic-information';
import { CarbonDioxideConcentrationMeasurement } from '@matter/types/clusters/carbon-dioxide-concentration-measurement';
import { CarbonMonoxideConcentrationMeasurement } from '@matter/types/clusters/carbon-monoxide-concentration-measurement';
import { ClosureControl } from '@matter/types/clusters/closure-control';
import { ClosureDimension } from '@matter/types/clusters/closure-dimension';
import { ColorControl } from '@matter/types/clusters/color-control';
import { DeviceEnergyManagement } from '@matter/types/clusters/device-energy-management';
import { DeviceEnergyManagementMode } from '@matter/types/clusters/device-energy-management-mode';
import { DoorLock } from '@matter/types/clusters/door-lock';
import { ElectricalEnergyMeasurement } from '@matter/types/clusters/electrical-energy-measurement';
import { ElectricalGridConditions } from '@matter/types/clusters/electrical-grid-conditions';
import { ElectricalPowerMeasurement } from '@matter/types/clusters/electrical-power-measurement';
import { FanControl } from '@matter/types/clusters/fan-control';
import { FixedLabel } from '@matter/types/clusters/fixed-label';
import { FlowMeasurement } from '@matter/types/clusters/flow-measurement';
import { FormaldehydeConcentrationMeasurement } from '@matter/types/clusters/formaldehyde-concentration-measurement';
import { Groups } from '@matter/types/clusters/groups';
import { HepaFilterMonitoring } from '@matter/types/clusters/hepa-filter-monitoring';
import { Identify } from '@matter/types/clusters/identify';
import { IlluminanceMeasurement } from '@matter/types/clusters/illuminance-measurement';
import { LevelControl } from '@matter/types/clusters/level-control';
import { ModeSelect } from '@matter/types/clusters/mode-select';
import { NitrogenDioxideConcentrationMeasurement } from '@matter/types/clusters/nitrogen-dioxide-concentration-measurement';
import { OccupancySensing } from '@matter/types/clusters/occupancy-sensing';
import { OnOff } from '@matter/types/clusters/on-off';
import { OperationalState } from '@matter/types/clusters/operational-state';
import { OtaSoftwareUpdateProvider } from '@matter/types/clusters/ota-software-update-provider';
import { OtaSoftwareUpdateRequestor } from '@matter/types/clusters/ota-software-update-requestor';
import { OzoneConcentrationMeasurement } from '@matter/types/clusters/ozone-concentration-measurement';
import { Pm1ConcentrationMeasurement } from '@matter/types/clusters/pm1-concentration-measurement';
import { Pm10ConcentrationMeasurement } from '@matter/types/clusters/pm10-concentration-measurement';
import { Pm25ConcentrationMeasurement } from '@matter/types/clusters/pm25-concentration-measurement';
import { PowerSource } from '@matter/types/clusters/power-source';
import { PowerTopology } from '@matter/types/clusters/power-topology';
import { PressureMeasurement } from '@matter/types/clusters/pressure-measurement';
import { PumpConfigurationAndControl } from '@matter/types/clusters/pump-configuration-and-control';
import { RadonConcentrationMeasurement } from '@matter/types/clusters/radon-concentration-measurement';
import { RelativeHumidityMeasurement } from '@matter/types/clusters/relative-humidity-measurement';
import { ScenesManagement } from '@matter/types/clusters/scenes-management';
import { SmokeCoAlarm } from '@matter/types/clusters/smoke-co-alarm';
import { SoilMeasurement } from '@matter/types/clusters/soil-measurement';
import { Switch } from '@matter/types/clusters/switch';
import { TemperatureAlarm } from '@matter/types/clusters/temperature-alarm';
import { TemperatureMeasurement } from '@matter/types/clusters/temperature-measurement';
import { Thermostat } from '@matter/types/clusters/thermostat';
import { ThermostatUserInterfaceConfiguration } from '@matter/types/clusters/thermostat-user-interface-configuration';
import { TotalVolatileOrganicCompoundsConcentrationMeasurement } from '@matter/types/clusters/total-volatile-organic-compounds-concentration-measurement';
import { UserLabel } from '@matter/types/clusters/user-label';
import { ValveConfigurationAndControl } from '@matter/types/clusters/valve-configuration-and-control';
import { WaterTankLevelMonitoring } from '@matter/types/clusters/water-tank-level-monitoring';
import { WindowCovering } from '@matter/types/clusters/window-covering';
import { type ClusterId, FabricIndex, NodeId, type VendorId } from '@matter/types/datatype';
import { type MeasurementAccuracy, MeasurementType, type Semtag } from '@matter/types/globals';
// @matterbridge
import { deepEqual } from '@matterbridge/utils/deep-equal';
import { logModuleLoaded } from '@matterbridge/utils/loader';
import { isValidArray, isValidNumber } from '@matterbridge/utils/validate';
import { waiter } from '@matterbridge/utils/wait';
// AnsiLogger module
import { type AnsiLogger, BLUE, CYAN, db, debugStringify, er, hk, nf, or, wr, YELLOW, zb } from 'node-ansi-logger';

// matterbridge
import { MatterbridgeBindingServer } from './behaviors/bindingServer.js';
import { MatterbridgeBooleanStateConfigurationServer } from './behaviors/booleanStateConfigurationServer.js';
import { MatterbridgeColorControlServer } from './behaviors/colorControlServer.js';
import { MatterbridgeDeviceEnergyManagementModeServer } from './behaviors/deviceEnergyManagementModeServer.js';
import { MatterbridgeDeviceEnergyManagementServer } from './behaviors/deviceEnergyManagementServer.js';
import { MatterbridgeDoorLockServer } from './behaviors/doorLockServer.js';
import { MatterbridgeFanControlServer } from './behaviors/fanControlServer.js';
import { MatterbridgeIdentifyServer } from './behaviors/identifyServer.js';
import { MatterbridgeLevelControlServer } from './behaviors/levelControlServer.js';
import { MatterbridgeModeSelectServer } from './behaviors/modeSelectServer.js';
import { MatterbridgeOccupancySensingServer } from './behaviors/occupancySensingServer.js';
import { MatterbridgeOnOffServer } from './behaviors/onOffServer.js';
import { MatterbridgeOperationalStateServer } from './behaviors/operationalStateServer.js';
import { MatterbridgePowerSourceServer } from './behaviors/powerSourceServer.js';
import { MatterbridgePumpConfigurationAndControlServer } from './behaviors/pumpConfigurationAndControlServer.js';
import { MatterbridgeSmokeCoAlarmServer } from './behaviors/smokeCoAlarmServer.js';
import { MatterbridgeTemperatureAlarmServer } from './behaviors/temperatureAlarmServer.js';
import { MatterbridgeThermostatServer } from './behaviors/thermostatServer.js';
import { MatterbridgeValveConfigurationAndControlServer } from './behaviors/valveConfigurationAndControlServer.js';
import { MatterbridgeLiftTiltWindowCoveringServer, MatterbridgeLiftWindowCoveringServer, MatterbridgeTiltWindowCoveringServer } from './behaviors/windowCoveringServer.js';
import type { MatterbridgeEndpoint } from './matterbridgeEndpoint.js';
import type { CommandHandlers } from './matterbridgeEndpointCommandHandler.js';
import type { SubscribeCommandEvents, SubscribeCommandListener, SubscribeCommandObservable } from './matterbridgeEndpointTypes.js';

logModuleLoaded('MatterbridgeEndpointHelpers');

/**
 *  Capitalizes the first letter of a string.
 *
 * @param {string} name - The string to capitalize.
 * @returns {string} The string with the first letter capitalized.
 */
export function capitalizeFirstLetter(name: string): string {
  if (!name) return name;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Lowercases the first letter of a string.
 *
 * @param {string} name - The string to lowercase the first letter of.
 * @returns {string} The string with the first letter lowercased.
 */
export function lowercaseFirstLetter(name: string): string {
  if (!name) return name;
  return name.charAt(0).toLowerCase() + name.slice(1);
}

/**
 * Converts a managed Matter cluster value into a plain detached snapshot.
 *
 * @template T
 * @param {T} value - The value to snapshot.
 * @returns {T} A plain recursively copied value without managed Matter prototypes.
 */
export function getSnapshot<T>(value: T): T {
  if (typeof value !== 'object' || value === null) return value;

  // Preserve binary payloads as detached copies so handles remain comparable in tests.
  if (Buffer.isBuffer(value)) return Buffer.from(value) as T;
  if (value instanceof Uint8Array) return Uint8Array.from(value) as T;

  if (Array.isArray(value)) {
    return value.map((entry) => getSnapshot(entry)) as T;
  }

  // Keep built-in container/value types intact while recursively detaching their contents.
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (value instanceof RegExp) return new RegExp(value.source, value.flags) as T;
  if (value instanceof Map) {
    const mapCopy = new Map();
    for (const [key, entry] of value.entries()) {
      mapCopy.set(getSnapshot(key), getSnapshot(entry));
    }
    return mapCopy as T;
  }
  if (value instanceof Set) {
    return new Set(Array.from(value, (entry) => getSnapshot(entry))) as T;
  }

  // Plain objects intentionally drop managed Matter prototypes and hidden accessors.
  const plainObject: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    plainObject[key] = getSnapshot(entry);
  }
  return plainObject as T;
}

/**
 * Checks if the device name contains non-Latin characters.
 *
 * @param {string} deviceName - The name of the device to check.
 * @returns {boolean} Returns true if the device name contains non-Latin characters, false otherwise.
 */
export function checkNotLatinCharacters(deviceName: string): boolean {
  const nonLatinRegexList = [
    /[\u0400-\u04FF\u0500-\u052F]/, // Cyrillic
    /[\u2E80-\u9FFF]/, // CJK (Chinese, Japanese, Korean)
    /[\uAC00-\uD7AF]/, // Korean Hangul
    /[\u0600-\u06FF\u0750-\u077F]/, // Arabic, Persian
    /[\u0590-\u05FF]/, // Hebrew
    /[\u0900-\u097F]/, // Devanagari (Hindi, Sanskrit)
    /[\u0E00-\u0E7F]/, // Thai
    /[\u1200-\u137F]/, // Ethiopic (Amharic, Tigrinya)
  ];
  return nonLatinRegexList.some((regex) => regex.test(deviceName));
}

/**
 * Generates a unique ID based on the device name.
 *
 * @param {string} deviceName - The name of the device to generate a unique ID for.
 * @returns {string} A unique ID generated from the device name using MD5 hashing.
 */
export function generateUniqueId(deviceName: string): string {
  return createHash('md5').update(deviceName).digest('hex'); // MD5 hash of the device name
}

/**
 * Generates a unique ID based on four parameters.
 *
 * @param {string} param1 - The first parameter.
 * @param {string} param2 - The second parameter.
 * @param {string} param3 - The third parameter.
 * @param {string} param4 - The fourth parameter.
 * @returns {string} A unique ID generated from the concatenation of the parameters using MD5 hashing.
 */
export function createUniqueId(param1: string, param2: string, param3: string, param4: string): string {
  const hash = createHash('md5');
  hash.update(param1 + param2 + param3 + param4);
  return hash.digest('hex');
}

/**
 * Creates a Semtag object usable in the Descriptor.cluster tagList.
 *
 * @param {Semtag} semtag - The semantic tag object (e.g. PowerSourceTag.Solar, NumberTag.One).
 * @param {string | null | undefined} [label] - Optional label (trimmed, max 64 characters). If undefined, the returned object omits the label field.
 * @param {VendorId | null} mfgCode - Manufacturer code (VendorId) for a manufacturer-specific namespace, defaults to null. Manufacturer-specific tags requires the label.
 * @returns {Semtag} The Semtag object.
 *
 * @remarks Requires matterbridge version 3.6.0 or higher.
 *
 * @remarks
 * The label field SHOULD NOT be used if the Tag is from a standard namespace, unless the Tag requires further qualification.
 * Example: Switches.Custom requires a label to disambiguate the different custom switches, while PowerSource.Solar does not require a label as it is already specific.
 *
 * The mfgCode field shall be used only if the Semtag is from a manufacturer-specific namespace, and shall be set to the manufacturer code of the device.
 * Don't set the mfgCode field for standard namespaces: the global namespaceId already provides uniqueness.
 */
export function getSemtag(semtag: Semtag, label?: string | null, mfgCode: VendorId | null = null): Semtag {
  // oxlint-disable-next-line no-param-reassign
  if (label !== undefined && label !== null && typeof label === 'string') label = label.trim().slice(0, 64); // Trim and limit label to 64 characters

  if (label === undefined) return { mfgCode, namespaceId: semtag.namespaceId, tag: semtag.tag };
  return { mfgCode, namespaceId: semtag.namespaceId, tag: semtag.tag, label };
}

/**
 * Retrieves the features for a specific behavior.
 *
 * @param {Endpoint} endpoint - The endpoint to retrieve the features from.
 * @param {Behavior.Type | ClusterType | ClusterId | string} cluster - The cluster to retrieve the features for.
 *
 * @returns {Partial<Record<string, boolean>>} The features for the specified behavior.
 *
 * @remarks Use with:
 * ```typescript
 *     expect(featuresFor(device, 'powerSource').wired).toBe(true);
 * ```
 */
export function featuresFor(endpoint: MatterbridgeEndpoint, cluster: Behavior.Type | ClusterType | ClusterId | string): Partial<Record<string, boolean>> {
  const behaviorId = getBehavior(endpoint, cluster)?.id;
  if (!behaviorId) {
    endpoint.log?.error(`featuresFor error: cluster not found on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`);
    return {};
  }
  const supportedBehavior = endpoint.behaviors.supported[lowercaseFirstLetter(behaviorId)];
  /* v8 ignore next -- This should never happen as the supported behavior is checked in getBehavior. */
  if (!supportedBehavior || !ClusterBehavior.isType(supportedBehavior)) return {};
  return supportedBehavior.features;
}

/**
 * Retrieves the internal state object for a specific behavior.
 *
 * @template T
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to retrieve the internal state from.
 * @param {Behavior.Type | ClusterType | ClusterId | string} cluster - The cluster to retrieve the internal state for.
 * @returns {Promise<T | undefined>} The live internal state object for the specified behavior, or undefined if the cluster is not found.
 *
 * @remarks Use with:
 * ```typescript
 *     const internal = await internalFor<MatterbridgeDoorLockServer.Internal>(device, 'doorLock');
 *     internal?.enableTimeout = true;
 * ```
 */
export async function internalFor<T extends Behavior.Type>(endpoint: MatterbridgeEndpoint, cluster: T): Promise<InstanceType<T['Internal']> | undefined>;
export async function internalFor<T extends object = Record<string, unknown>>(endpoint: MatterbridgeEndpoint, cluster: ClusterType | ClusterId | string): Promise<T | undefined>;
export async function internalFor<T extends object = Record<string, unknown>>(
  endpoint: MatterbridgeEndpoint,
  cluster: Behavior.Type | ClusterType | ClusterId | string,
): Promise<T | undefined> {
  const behaviorId = getBehavior(endpoint, cluster)?.id;
  if (!behaviorId) {
    endpoint.log?.error(`internalFor error: cluster not found on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`);
    return undefined;
  }
  const supportedBehavior = endpoint.behaviors.supported[lowercaseFirstLetter(behaviorId)];
  /* v8 ignore next -- This should never happen as the supported behavior is checked in getBehavior. */
  if (!supportedBehavior) return undefined;

  return endpoint.act(() => endpoint.behaviors.internalsOf(supportedBehavior)) as Promise<T | undefined>;
}

/**
 * Returns the options for a given behavior type.
 *
 * @param {T} type - The behavior type.
 * @param {Behavior.Options<T>} options - The options for the behavior type.
 * @returns {Behavior.Options<T>} The options for the behavior type.
 */
export function optionsFor<T extends Behavior.Type>(type: T, options: Behavior.Options<T>): Behavior.Options<T> {
  return options;
}

/**
 * Returns the configured defaults for a given behavior type without accessing endpoint initialization state.
 *
 * @param {T} type - The behavior type.
 * @param {Behavior.Options<T> | undefined} options - The configured options for the behavior type.
 * @returns {Partial<Behavior.Options<T>> | undefined} The subset of configured options that are declared as behavior defaults.
 */
export function defaultFor<T extends Behavior.Type>(type: T, options?: Behavior.Options<T>): Partial<Behavior.Options<T>> | undefined {
  let defaults: Record<string, unknown> | undefined;

  /* v8 ignore next */
  if (options) {
    for (const key in type.defaults) {
      if (key in options) {
        if (!defaults) {
          defaults = {};
        }
        defaults[key] = (options as Record<string, unknown>)[key];
      }
    }
  }

  return defaults as Partial<Behavior.Options<T>> | undefined;
}

/**
 * Maps a list of ClusterId to Behavior.Type for server clusters.
 *
 * @param {ClusterId[]} clusterServerList - The list of ClusterId to map.
 * @returns {Behavior.Type[]} An array of Behavior.Type corresponding to the ClusterId in the server list.
 */
export function getBehaviourTypesFromClusterServerIds(clusterServerList: ClusterId[]): Behavior.Type[] {
  // Map Server ClusterId to Behavior.Type
  const behaviorTypes: Behavior.Type[] = [];
  clusterServerList.forEach((clusterId) => {
    const behaviorType = getBehaviourTypeFromClusterServerId(clusterId);
    if (behaviorType) behaviorTypes.push(behaviorType);
  });
  return behaviorTypes;
}

/**
 * Maps a list of ClusterId to Behavior.Type for client clusters.
 *
 * @param {ClusterId[]} clusterClientList - The list of ClusterId to map.
 * @returns {Behavior.Type[]} An array of Behavior.Type corresponding to the ClusterId in the client list.
 */
export function getBehaviourTypesFromClusterClientIds(clusterClientList: ClusterId[]): Behavior.Type[] {
  // Map Client ClusterId to Behavior.Type
  const behaviorTypes: Behavior.Type[] = [];
  clusterClientList.forEach((clusterId) => {
    const behaviorType = getBehaviourTypeFromClusterClientId(clusterId);
    if (behaviorType) behaviorTypes.push(behaviorType);
  });
  return behaviorTypes;
}

/**
 * Maps a ClusterId to a Behavior.Type for server clusters.
 *
 * @param {ClusterId} clusterId - The ClusterId to map.
 * @returns {Behavior.Type | undefined} The corresponding Behavior.Type, or undefined if not found.
 *
 * @remarks
 * This helper only maps the subset of server clusters that currently have explicit local behavior
 * bindings in MatterbridgeEndpoint helpers. It is not a complete mapping of all clusters used by
 * all supported device types.
 *
 * Coverage notes:
 * - Device-type chapters 4-9 are the primary scope covered by these helper mappings
 * - Device-type chapters 10-16 are primarily covered through single-class device implementations
 *   (`matterbridge/devices`).
 */
export function getBehaviourTypeFromClusterServerId(clusterId: ClusterId): Behavior.Type | undefined {
  // Map ClusterId to Server Behavior.Type
  if (clusterId === PowerSource.id) return PowerSourceServer.with(PowerSource.Feature.Wired);
  if (clusterId === UserLabel.id) return UserLabelServer;
  if (clusterId === FixedLabel.id) return FixedLabelServer;
  if (clusterId === BasicInformation.id) return BasicInformationServer;
  if (clusterId === BridgedDeviceBasicInformation.id) return BridgedDeviceBasicInformationServer;
  if (clusterId === Binding.id) return MatterbridgeBindingServer;
  if (clusterId === Identify.id) return MatterbridgeIdentifyServer;
  if (clusterId === Groups.id) return GroupsServer;
  if (clusterId === ScenesManagement.id) return ScenesManagementServer;
  if (clusterId === OnOff.id) return MatterbridgeOnOffServer.with('Lighting');
  if (clusterId === LevelControl.id) return MatterbridgeLevelControlServer.with('OnOff', 'Lighting');
  if (clusterId === ColorControl.id) return MatterbridgeColorControlServer;
  if (clusterId === WindowCovering.id) return MatterbridgeLiftWindowCoveringServer;
  if (clusterId === Thermostat.id) return MatterbridgeThermostatServer.with('AutoMode', 'Heating', 'Cooling');
  if (clusterId === ThermostatUserInterfaceConfiguration.id) return ThermostatUserInterfaceConfigurationServer;
  if (clusterId === FanControl.id) return MatterbridgeFanControlServer;
  if (clusterId === DoorLock.id) return MatterbridgeDoorLockServer;
  if (clusterId === ModeSelect.id) return MatterbridgeModeSelectServer;
  if (clusterId === ValveConfigurationAndControl.id) return MatterbridgeValveConfigurationAndControlServer.with('Level');
  if (clusterId === PumpConfigurationAndControl.id) return MatterbridgePumpConfigurationAndControlServer.with('ConstantSpeed');
  if (clusterId === SmokeCoAlarm.id) return MatterbridgeSmokeCoAlarmServer.with('SmokeAlarm', 'CoAlarm');
  if (clusterId === Switch.id) return SwitchServer.with('MomentarySwitch', 'MomentarySwitchRelease', 'MomentarySwitchLongPress', 'MomentarySwitchMultiPress');
  if (clusterId === OperationalState.id) return MatterbridgeOperationalStateServer;
  if (clusterId === BooleanState.id) return BooleanStateServer.enable({ events: { stateChange: true } });
  if (clusterId === BooleanStateConfiguration.id) return MatterbridgeBooleanStateConfigurationServer;
  if (clusterId === TemperatureAlarm.id) return MatterbridgeTemperatureAlarmServer;
  if (clusterId === PowerTopology.id) return PowerTopologyServer.with('TreeTopology');
  if (clusterId === ElectricalPowerMeasurement.id) return ElectricalPowerMeasurementServer.with('AlternatingCurrent');
  if (clusterId === ElectricalEnergyMeasurement.id) return ElectricalEnergyMeasurementServer.with('ImportedEnergy', 'ExportedEnergy', 'CumulativeEnergy');
  if (clusterId === TemperatureMeasurement.id) return TemperatureMeasurementServer;
  if (clusterId === RelativeHumidityMeasurement.id) return RelativeHumidityMeasurementServer;
  if (clusterId === PressureMeasurement.id) return PressureMeasurementServer;
  if (clusterId === FlowMeasurement.id) return FlowMeasurementServer;
  if (clusterId === IlluminanceMeasurement.id) return IlluminanceMeasurementServer;
  if (clusterId === OccupancySensing.id) return MatterbridgeOccupancySensingServer;
  if (clusterId === SoilMeasurement.id) return SoilMeasurementServer;
  if (clusterId === AirQuality.id) return AirQualityServer.with('Fair', 'Moderate', 'VeryPoor', 'ExtremelyPoor');
  if (clusterId === HepaFilterMonitoring.id) return HepaFilterMonitoringServer.with('Condition', 'Warning', 'ReplacementProductList');
  if (clusterId === ActivatedCarbonFilterMonitoring.id) return ActivatedCarbonFilterMonitoringServer.with('Condition', 'Warning', 'ReplacementProductList');
  if (clusterId === WaterTankLevelMonitoring.id) return WaterTankLevelMonitoringServer.with('Condition', 'Warning', 'ReplacementProductList');
  if (clusterId === CarbonMonoxideConcentrationMeasurement.id) return CarbonMonoxideConcentrationMeasurementServer.with('NumericMeasurement');
  if (clusterId === CarbonDioxideConcentrationMeasurement.id) return CarbonDioxideConcentrationMeasurementServer.with('NumericMeasurement');
  if (clusterId === NitrogenDioxideConcentrationMeasurement.id) return NitrogenDioxideConcentrationMeasurementServer.with('NumericMeasurement');
  if (clusterId === OzoneConcentrationMeasurement.id) return OzoneConcentrationMeasurementServer.with('NumericMeasurement');
  if (clusterId === FormaldehydeConcentrationMeasurement.id) return FormaldehydeConcentrationMeasurementServer.with('NumericMeasurement');
  if (clusterId === Pm1ConcentrationMeasurement.id) return Pm1ConcentrationMeasurementServer.with('NumericMeasurement');
  if (clusterId === Pm25ConcentrationMeasurement.id) return Pm25ConcentrationMeasurementServer.with('NumericMeasurement');
  if (clusterId === Pm10ConcentrationMeasurement.id) return Pm10ConcentrationMeasurementServer.with('NumericMeasurement');
  if (clusterId === RadonConcentrationMeasurement.id) return RadonConcentrationMeasurementServer.with('NumericMeasurement');
  if (clusterId === TotalVolatileOrganicCompoundsConcentrationMeasurement.id) return TotalVolatileOrganicCompoundsConcentrationMeasurementServer.with('NumericMeasurement');
  if (clusterId === DeviceEnergyManagement.id) return MatterbridgeDeviceEnergyManagementServer.with('PowerForecastReporting');
  if (clusterId === DeviceEnergyManagementMode.id) return MatterbridgeDeviceEnergyManagementModeServer;
  // TODO: Add server mappings for ClosureControl, ClosureDimension, and EnergyPreference.
  return undefined;
}

/**
 * Maps a ClusterId to a ClusterBehavior.Type for client clusters.
 *
 * @param {ClusterId} clusterId - The ClusterId to map.
 * @returns {ClusterBehavior.Type | undefined} The corresponding ClusterBehavior.Type, or undefined if not found.
 *
 * @remarks
 * This helper only maps the subset of client clusters that currently have explicit local behavior
 * bindings in MatterbridgeEndpoint helpers. It is not a complete mapping of all clusters used by
 * all supported device types.
 *
 * Coverage notes:
 * - Device-type chapters 4-9 are the primary scope covered by these helper mappings
 * - Device-type chapters 10-16 are primarily covered through single-class device implementations
 *   (`matterbridge/devices`).
 */
export function getBehaviourTypeFromClusterClientId(clusterId: ClusterId): ClusterBehavior.Type | undefined {
  if (clusterId === Identify.id) return IdentifyClient;
  if (clusterId === Groups.id) return GroupsClient;
  if (clusterId === OnOff.id) return OnOffClient;
  if (clusterId === LevelControl.id) return LevelControlClient;
  if (clusterId === ColorControl.id) return ColorControlClient;
  if (clusterId === ClosureControl.id) return ClosureControlClient;
  if (clusterId === ClosureDimension.id) return ClosureDimensionClient;
  if (clusterId === OccupancySensing.id) return OccupancySensingClient;
  if (clusterId === AmbientContextSensing.id) return AmbientContextSensingClient;
  if (clusterId === ScenesManagement.id) return ScenesManagementClient;
  if (clusterId === DoorLock.id) return DoorLockClient;
  if (clusterId === ElectricalGridConditions.id) return ElectricalGridConditionsClient;
  if (clusterId === FanControl.id) return FanControlClient;
  if (clusterId === FlowMeasurement.id) return FlowMeasurementClient;
  if (clusterId === IlluminanceMeasurement.id) return IlluminanceMeasurementClient;
  if (clusterId === OtaSoftwareUpdateProvider.id) return OtaSoftwareUpdateProviderClient;
  if (clusterId === OtaSoftwareUpdateRequestor.id) return OtaSoftwareUpdateRequestorClient;
  if (clusterId === PressureMeasurement.id) return PressureMeasurementClient;
  if (clusterId === PumpConfigurationAndControl.id) return PumpConfigurationAndControlClient;
  if (clusterId === RelativeHumidityMeasurement.id) return RelativeHumidityMeasurementClient;
  if (clusterId === TemperatureMeasurement.id) return TemperatureMeasurementClient;
  if (clusterId === Thermostat.id) return ThermostatClient;
  if (clusterId === WindowCovering.id) return WindowCoveringClient;
  return undefined;
}

/**
 *  Retrieves the Behavior.Type for a given cluster from the endpoint's supported behaviors.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to retrieve the behavior from.
 * @param {Behavior.Type | ClusterType | ClusterId | string} cluster - The cluster to retrieve the behavior for.
 * @returns {Behavior.Type | undefined} The Behavior.Type for the given cluster, or undefined if not found.
 */
export function getBehavior(endpoint: MatterbridgeEndpoint, cluster: Behavior.Type | ClusterType | ClusterId | string): Behavior.Type | undefined {
  let behavior: Behavior.Type | undefined;
  /* v8 ignore next -- The cluster parameter is expected to be one of the specified types, so we can ignore the case where it is not. */
  if (typeof cluster === 'string') {
    behavior = endpoint.behaviors.supported[lowercaseFirstLetter(cluster)];
  } else if (typeof cluster === 'number') {
    behavior = endpoint.behaviors.supported[lowercaseFirstLetter(getClusterNameById(cluster))];
  } else if (typeof cluster === 'object') {
    behavior = endpoint.behaviors.supported[lowercaseFirstLetter(cluster.name)];
  } else if (typeof cluster === 'function') {
    behavior = cluster;
  }
  return behavior;
}

/**
 * Invokes a behavior command directly in a mock Matter command context.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to invoke the command on.
 * @param {Behavior.Type | ClusterType | ClusterId | string} cluster - The cluster to invoke the command on.
 * @param {CommandHandlers} command - The command to invoke.
 * @param {Record<string, boolean | number | bigint | string | object | null>} [params] - The parameters to pass to the command.
 * @param {() => boolean} [waiterCondition] - The condition to wait for after invoking the command.
 *
 * @returns {Promise<boolean>} A promise that resolves to true if the command was invoked successfully, false otherwise.
 *
 * @deprecated For tests only.
 */
export async function invokeBehaviorCommand(
  endpoint: MatterbridgeEndpoint,
  cluster: Behavior.Type | ClusterType | ClusterId | string,
  command: CommandHandlers,
  params?: Record<string, boolean | number | bigint | string | object | null>,
  waiterCondition?: () => boolean,
): Promise<boolean> {
  const behaviorId = getBehavior(endpoint, cluster)?.id;
  if (!behaviorId) {
    endpoint.log?.error(`invokeBehaviorCommand error: command ${hk}${command}${er} not found on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`);
    return false;
  }

  // oxlint-disable-next-line no-param-reassign
  command = command.includes('.') ? (command.split('.')[1] as CommandHandlers) : command;
  endpoint.construction.assert(endpoint.toString());
  // Resolve the node that owns the endpoint: the shared environment holds only the last ServerNode created.
  let owner: Endpoint | undefined = endpoint.owner;
  while (owner !== undefined && !(owner instanceof ServerNode)) owner = owner.owner;
  /* v8 ignore next -- A constructed endpoint is always installed in a server node. */
  if (owner === undefined) throw new Error(`invokeBehaviorCommand: endpoint ${endpoint.maybeId}:${endpoint.maybeNumber} is not installed in a server node`);
  const node = owner as ServerNode;
  const session = new ProtocolMocks.NodeSession({ fabricIndex: FabricIndex(1), peerNodeId: NodeId(100) });
  const exchange = new ProtocolMocks.Exchange({ context: { session } });
  let invoked: boolean;
  try {
    invoked = await RemoteActorContext({ node, exchange, command: true }).act(async (context) => {
      // The command and its listeners resolve their agents using the same context and see the same pending state.
      const agent = endpoint.agentFor(context);
      const behavior = (agent as unknown as Record<string, Record<string, Function> | undefined>)[behaviorId];
      const handler = behavior?.[command];
      if (typeof handler !== 'function') {
        endpoint.log?.error(
          `invokeBehaviorCommand error: command ${hk}${command}${er} not found on agent for endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`,
        );
        return false;
      }

      // Mirror matter.js's invoke path by waiting for the behavior lock before calling the command.
      if ((endpoint.behaviors.supported[behaviorId] as ClusterBehavior.Type | undefined)?.lockOnInvoke) {
        await context.transaction.addResources(behavior as unknown as Parameters<typeof context.transaction.addResources>[0]);
        await context.transaction.begin();
      }

      // Preserve `this` binding for behavior command handlers.
      const result = params === undefined ? handler.call(behavior) : handler.call(behavior, params);
      await Promise.resolve(result);
      return true;
    });
  } finally {
    try {
      // A mock exchange that sent no messages skips the closing event used by matter.js to finish the interaction.
      await exchange.closing.emit(true);
    } finally {
      await exchange.close();
    }
  }
  if (invoked && waiterCondition) return await waiter(`invokeBehaviorCommand ${command}`, waiterCondition, false, 1000, 50);
  return invoked;
}

/**
 * Invokes the subscription handler on the specified cluster and attribute of the endpoint. Used ONLY in Jest tests.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to invoke the subscription handler on.
 * @param {Behavior.Type | ClusterType | ClusterId | string} cluster - The cluster to invoke the subscription handler on.
 * @param {string} attribute - The attribute to invoke the subscription handler on.
 * @param {unknown} newValue - The new value of the attribute.
 * @param {unknown} oldValue - The old value of the attribute.
 *
 * @returns {Promise<boolean>} A promise that resolves to true if the subscription handler was invoked successfully, false otherwise.
 *
 * @deprecated Used ONLY in Jest tests.
 */
export async function invokeSubscribeHandler(
  endpoint: MatterbridgeEndpoint,
  cluster: Behavior.Type | ClusterType | ClusterId | string,
  attribute: string,
  newValue: unknown,
  oldValue: unknown,
): Promise<boolean> {
  const event = attribute + '$Changed';
  const behaviorId = getBehavior(endpoint, cluster)?.id;
  if (!behaviorId) {
    endpoint.log.error(`invokeSubscribeHandler ${hk}${event}${er} error: cluster not found on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`);
    return false;
  }

  if (endpoint.construction.status !== Lifecycle.Status.Active) {
    endpoint.log.error(
      `invokeSubscribeHandler ${hk}${behaviorId}.${event}${er} error: Endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er} is in the ${BLUE}${endpoint.construction.status}${er} state`,
    );
    return false;
  }

  const events = endpoint.events as Record<string, Record<string, unknown>>;
  if (!(behaviorId in events) || !(event in events[behaviorId])) {
    endpoint.log.error(`invokeSubscribeHandler ${hk}${event}${er} error: cluster ${behaviorId} not found on endpoint ${or}${endpoint.id}${er}:${or}${endpoint.number}${er}`);
    return false;
  }

  // @ts-expect-error - The events object is dynamically typed and may not have the expected structure, but we want to allow this for testing purposes.
  await endpoint.act((agent) => agent[behaviorId].events[event].emit(newValue, oldValue, { ...agent.context, offline: false, fabric: 1 }));
  return true;
}

/**
 * Adds required cluster servers to the specified endpoint based on the device types.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to add the required cluster servers to.
 * @returns {void}
 */
export function addRequiredClusterServers(endpoint: MatterbridgeEndpoint): void {
  const requiredServerList: ClusterId[] = [];
  endpoint.log.debug(`addRequiredClusterServers for ${CYAN}${endpoint.maybeId}${db}`);
  Array.from(endpoint.deviceTypes.values()).forEach((deviceType) => {
    endpoint.log.debug(`- for deviceType: ${zb}${'0x' + deviceType.code.toString(16).padStart(4, '0')}${db}-${zb}${deviceType.name}${db}`);
    deviceType.requiredServerClusters.forEach((clusterId) => {
      if (!requiredServerList.includes(clusterId) && !endpoint.hasClusterServer(clusterId)) {
        requiredServerList.push(clusterId);
        endpoint.log.debug(`- cluster: ${hk}${'0x' + clusterId.toString(16).padStart(4, '0')}${db}-${hk}${getClusterNameById(clusterId)}${db}`);
      }
    });
  });
  addClusterServers(endpoint, requiredServerList);
}

/**
 * Adds optional cluster servers to the specified endpoint based on the device types.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to add the optional cluster servers to.
 * @returns {void}
 */
export function addOptionalClusterServers(endpoint: MatterbridgeEndpoint): void {
  const optionalServerList: ClusterId[] = [];
  endpoint.log.debug(`addOptionalClusterServers for ${CYAN}${endpoint.maybeId}${db}`);
  Array.from(endpoint.deviceTypes.values()).forEach((deviceType) => {
    endpoint.log.debug(`- for deviceType: ${zb}${'0x' + deviceType.code.toString(16).padStart(4, '0')}${db}-${zb}${deviceType.name}${db}`);
    deviceType.optionalServerClusters.forEach((clusterId) => {
      /* v8 ignore next */
      if (!optionalServerList.includes(clusterId) && !endpoint.hasClusterServer(clusterId)) {
        optionalServerList.push(clusterId);
        endpoint.log.debug(`- cluster: ${hk}${'0x' + clusterId.toString(16).padStart(4, '0')}${db}-${hk}${getClusterNameById(clusterId)}${db}`);
      }
    });
  });
  addClusterServers(endpoint, optionalServerList);
}

/**
 * Adds cluster servers to the specified endpoint based on the provided server list.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to add the cluster servers to.
 * @param {ClusterId[]} serverList - The list of cluster IDs to add.
 */
export function addClusterServers(endpoint: MatterbridgeEndpoint, serverList: ClusterId[]): void {
  if (serverList.includes(PowerSource.id)) endpoint.createDefaultPowerSourceWiredClusterServer();
  if (serverList.includes(Identify.id)) endpoint.createDefaultIdentifyClusterServer();
  if (serverList.includes(Groups.id)) endpoint.createDefaultGroupsClusterServer();
  if (serverList.includes(ScenesManagement.id)) endpoint.createDefaultScenesManagementClusterServer();
  if (serverList.includes(OnOff.id)) endpoint.createDefaultOnOffClusterServer();
  if (serverList.includes(LevelControl.id)) endpoint.createDefaultLevelControlClusterServer();
  if (serverList.includes(ColorControl.id)) endpoint.createDefaultColorControlClusterServer();
  if (serverList.includes(WindowCovering.id)) endpoint.createDefaultWindowCoveringClusterServer();
  if (serverList.includes(Thermostat.id)) endpoint.createDefaultThermostatClusterServer();
  if (serverList.includes(ThermostatUserInterfaceConfiguration.id)) endpoint.createDefaultThermostatUserInterfaceConfigurationClusterServer();
  if (serverList.includes(FanControl.id)) endpoint.createDefaultFanControlClusterServer();
  if (serverList.includes(DoorLock.id)) endpoint.createDefaultDoorLockClusterServer();
  if (serverList.includes(ValveConfigurationAndControl.id)) endpoint.createDefaultValveConfigurationAndControlClusterServer();
  if (serverList.includes(PumpConfigurationAndControl.id)) endpoint.createDefaultPumpConfigurationAndControlClusterServer();
  if (serverList.includes(SmokeCoAlarm.id)) endpoint.createDefaultSmokeCOAlarmClusterServer();
  if (serverList.includes(Switch.id)) endpoint.createDefaultSwitchClusterServer();
  if (serverList.includes(OperationalState.id)) endpoint.createDefaultOperationalStateClusterServer();
  if (serverList.includes(BooleanState.id)) endpoint.createDefaultBooleanStateClusterServer();
  if (serverList.includes(BooleanStateConfiguration.id)) endpoint.createDefaultBooleanStateConfigurationClusterServer();
  if (serverList.includes(TemperatureAlarm.id)) endpoint.createDefaultTemperatureAlarmClusterServer();
  if (serverList.includes(PowerTopology.id)) endpoint.createDefaultPowerTopologyClusterServer();
  if (serverList.includes(ElectricalPowerMeasurement.id)) endpoint.createDefaultElectricalPowerMeasurementClusterServer();
  if (serverList.includes(ElectricalEnergyMeasurement.id)) endpoint.createDefaultElectricalEnergyMeasurementClusterServer();
  if (serverList.includes(TemperatureMeasurement.id)) endpoint.createDefaultTemperatureMeasurementClusterServer();
  if (serverList.includes(RelativeHumidityMeasurement.id)) endpoint.createDefaultRelativeHumidityMeasurementClusterServer();
  if (serverList.includes(PressureMeasurement.id)) endpoint.createDefaultPressureMeasurementClusterServer();
  if (serverList.includes(FlowMeasurement.id)) endpoint.createDefaultFlowMeasurementClusterServer();
  if (serverList.includes(IlluminanceMeasurement.id)) endpoint.createDefaultIlluminanceMeasurementClusterServer();
  if (serverList.includes(OccupancySensing.id)) endpoint.createDefaultOccupancySensingClusterServer();
  if (serverList.includes(SoilMeasurement.id)) endpoint.createDefaultSoilMeasurementClusterServer();
  if (serverList.includes(AirQuality.id)) endpoint.createDefaultAirQualityClusterServer();
  if (serverList.includes(HepaFilterMonitoring.id)) endpoint.createDefaultHepaFilterMonitoringClusterServer();
  if (serverList.includes(ActivatedCarbonFilterMonitoring.id)) endpoint.createDefaultActivatedCarbonFilterMonitoringClusterServer();
  if (serverList.includes(WaterTankLevelMonitoring.id)) endpoint.createDefaultWaterTankLevelMonitoringClusterServer();
  if (serverList.includes(CarbonMonoxideConcentrationMeasurement.id)) endpoint.createDefaultCarbonMonoxideConcentrationMeasurementClusterServer();
  if (serverList.includes(CarbonDioxideConcentrationMeasurement.id)) endpoint.createDefaultCarbonDioxideConcentrationMeasurementClusterServer();
  if (serverList.includes(NitrogenDioxideConcentrationMeasurement.id)) endpoint.createDefaultNitrogenDioxideConcentrationMeasurementClusterServer();
  if (serverList.includes(OzoneConcentrationMeasurement.id)) endpoint.createDefaultOzoneConcentrationMeasurementClusterServer();
  if (serverList.includes(FormaldehydeConcentrationMeasurement.id)) endpoint.createDefaultFormaldehydeConcentrationMeasurementClusterServer();
  if (serverList.includes(Pm1ConcentrationMeasurement.id)) endpoint.createDefaultPm1ConcentrationMeasurementClusterServer();
  if (serverList.includes(Pm25ConcentrationMeasurement.id)) endpoint.createDefaultPm25ConcentrationMeasurementClusterServer();
  if (serverList.includes(Pm10ConcentrationMeasurement.id)) endpoint.createDefaultPm10ConcentrationMeasurementClusterServer();
  if (serverList.includes(RadonConcentrationMeasurement.id)) endpoint.createDefaultRadonConcentrationMeasurementClusterServer();
  if (serverList.includes(TotalVolatileOrganicCompoundsConcentrationMeasurement.id)) endpoint.createDefaultTvocMeasurementClusterServer();
  if (serverList.includes(DeviceEnergyManagement.id)) endpoint.createDefaultDeviceEnergyManagementClusterServer();
  if (serverList.includes(DeviceEnergyManagementMode.id)) endpoint.createDefaultDeviceEnergyManagementModeClusterServer();
}

/**
 * Adds cluster clients to the specified endpoint by requiring MatterbridgeBindingServer with the given client list.
 * Safe to call multiple times: if MatterbridgeBindingServer has already been required, the new cluster IDs are
 * merged into the existing clientList (duplicates are removed) via a direct options update using inject.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to add the cluster clients to.
 * @param {ClusterId[]} clientList - The list of cluster IDs to add as clients.
 */
export function addClusterClients(endpoint: MatterbridgeEndpoint, clientList: ClusterId[]): void {
  if (clientList.length === 0) return;
  if (!endpoint.behaviors.has(MatterbridgeBindingServer)) {
    endpoint.behaviors.require(MatterbridgeBindingServer, { clientList });
  } else {
    // oxlint-disable-next-line typescript/no-unnecessary-type-assertion
    const existing = (endpoint.behaviors.optionsFor(MatterbridgeBindingServer) as { clientList?: ClusterId[] } | undefined)?.clientList ?? [];
    endpoint.behaviors.inject(MatterbridgeBindingServer, { clientList: [...new Set([...existing, ...clientList])] });
  }
  // Populate endpoint.type.clientClusters so BindingManager.#selectClientClusters() can validate
  // this endpoint pre-construction. clientClusters is a plain writable {} on MutableEndpoint.
  const clientClusters = endpoint.type.clientClusters;
  for (const clusterId of clientList) {
    const key = lowercaseFirstLetter(getClusterNameById(clusterId));
    const value = getBehaviourTypeFromClusterClientId(clusterId);
    if (!clientClusters[key]) {
      if (value) {
        clientClusters[key] = value;
        endpoint.log.info(`addClusterClients: added client behavior for clusterId ${hk}0x${clusterId.toString(16).padStart(4, '0')}${nf}`);
      } else {
        endpoint.log.warn(`addClusterClients: no client behavior found for clusterId ${hk}0x${clusterId.toString(16).padStart(4, '0')}${wr}`);
      }
    }
  }
}

/**
 * Adds required cluster clients to the specified endpoint based on the device types.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to add the required cluster clients to.
 * @returns {void}
 */
export function addRequiredClusterClients(endpoint: MatterbridgeEndpoint): void {
  const requiredClientList: ClusterId[] = [];
  endpoint.log.debug(`addRequiredClusterClients for ${CYAN}${endpoint.maybeId}${db}`);
  Array.from(endpoint.deviceTypes.values()).forEach((deviceType) => {
    endpoint.log.debug(`- for deviceType: ${zb}${'0x' + deviceType.code.toString(16).padStart(4, '0')}${db}-${zb}${deviceType.name}${db}`);
    deviceType.requiredClientClusters.forEach((clusterId) => {
      /* v8 ignore next */
      if (!requiredClientList.includes(clusterId)) {
        requiredClientList.push(clusterId);
        endpoint.log.debug(`- cluster: ${hk}${'0x' + clusterId.toString(16).padStart(4, '0')}${db}-${hk}${getClusterNameById(clusterId)}${db}`);
      }
    });
  });
  addClusterClients(endpoint, requiredClientList);
}

/**
 * Adds optional cluster clients to the specified endpoint based on the device types.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to add the optional cluster clients to.
 * @returns {void}
 */
export function addOptionalClusterClients(endpoint: MatterbridgeEndpoint): void {
  const optionalClientList: ClusterId[] = [];
  endpoint.log.debug(`addOptionalClusterClients for ${CYAN}${endpoint.maybeId}${db}`);
  Array.from(endpoint.deviceTypes.values()).forEach((deviceType) => {
    endpoint.log.debug(`- for deviceType: ${zb}${'0x' + deviceType.code.toString(16).padStart(4, '0')}${db}-${zb}${deviceType.name}${db}`);
    deviceType.optionalClientClusters.forEach((clusterId) => {
      /* v8 ignore next */
      if (!optionalClientList.includes(clusterId)) {
        optionalClientList.push(clusterId);
        endpoint.log.debug(`- cluster: ${hk}${'0x' + clusterId.toString(16).padStart(4, '0')}${db}-${hk}${getClusterNameById(clusterId)}${db}`);
      }
    });
  });
  addClusterClients(endpoint, optionalClientList);
}

/**
 * Adds a fixed label to the FixedLabel cluster. The FixedLabel cluster is created if it does not exist.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to add the cluster servers to.
 * @param {string} label - The label to add. Max 16 characters.
 * @param {string} value - The value of the label. Max 16 characters.
 */
export async function addFixedLabel(endpoint: MatterbridgeEndpoint, label: string, value: string): Promise<void> {
  if (!endpoint.hasClusterServer(FixedLabel.id)) {
    endpoint.log.debug(`addFixedLabel: add cluster ${hk}FixedLabel${db}:${hk}fixedLabel${db} with label ${CYAN}${label}${db} value ${CYAN}${value}${db}`);
    endpoint.behaviors.require(FixedLabelServer, {
      labelList: [{ label: label.substring(0, 16), value: value.substring(0, 16) }],
    });
    return;
  }
  endpoint.log.debug(`addFixedLabel: add label ${CYAN}${label}${db} value ${CYAN}${value}${db}`);
  let labelList = endpoint.getAttribute(FixedLabel.id, 'labelList', endpoint.log) as { label: string; value: string }[];
  /* v8 ignore next */
  if (isValidArray(labelList)) {
    labelList = labelList.filter((entry) => entry.label !== label.substring(0, 16));
    labelList.push({ label: label.substring(0, 16), value: value.substring(0, 16) });
    await endpoint.setAttribute(FixedLabel.id, 'labelList', labelList, endpoint.log);
  }
}

/**
 * Adds a user label to the UserLabel cluster. The UserLabel cluster is created if it does not exist.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to add the cluster servers to.
 * @param {string} label - The label to add. Max 16 characters.
 * @param {string} value - The value of the label. Max 16 characters.
 */
export async function addUserLabel(endpoint: MatterbridgeEndpoint, label: string, value: string): Promise<void> {
  if (!endpoint.hasClusterServer(UserLabel.id)) {
    endpoint.log.debug(`addUserLabel: add cluster ${hk}UserLabel${db}:${hk}userLabel${db} with label ${CYAN}${label}${db} value ${CYAN}${value}${db}`);
    endpoint.behaviors.require(UserLabelServer, {
      labelList: [{ label: label.substring(0, 16), value: value.substring(0, 16) }],
    });
    return;
  }
  endpoint.log.debug(`addUserLabel: add label ${CYAN}${label}${db} value ${CYAN}${value}${db}`);
  let labelList = endpoint.getAttribute(UserLabel.id, 'labelList', endpoint.log) as { label: string; value: string }[];
  /* v8 ignore next */
  if (isValidArray(labelList)) {
    labelList = labelList.filter((entry) => entry.label !== label.substring(0, 16));
    labelList.push({ label: label.substring(0, 16), value: value.substring(0, 16) });
    await endpoint.setAttribute(UserLabel.id, 'labelList', labelList, endpoint.log);
  }
}

/**
 * Retrieves the cluster ID.
 *
 * @param {Endpoint} endpoint - The endpoint to retrieve the cluster ID from.
 * @param {ClusterId} cluster - The ID of the cluster.
 * @returns {number | undefined} The ID of the cluster.
 */
export function getClusterId(endpoint: Endpoint, cluster: string): number | undefined {
  return endpoint.behaviors.supported[lowercaseFirstLetter(cluster)]?.schema?.id;
}

/**
 * Retrieves the ID of an attribute from a cluster behavior.
 *
 * @param {Endpoint} endpoint - The endpoint to retrieve the attribute ID from.
 * @param {string} cluster - The name of the cluster.
 * @param {string} attribute - The name of the attribute.
 * @returns {number | undefined} The ID of the attribute, or undefined if not found.
 */
export function getAttributeId(endpoint: Endpoint, cluster: string, attribute: string): number | undefined {
  const supportedBehavior = endpoint.behaviors.supported[lowercaseFirstLetter(cluster)];
  if (!supportedBehavior || !ClusterBehavior.isType(supportedBehavior)) return undefined;
  return supportedBehavior.schema.attributes(lowercaseFirstLetter(attribute))?.id;
}

/**
 * Retrieves the value of the provided attribute from the given cluster.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to retrieve the attribute from.
 * @param {Behavior.Type | ClusterType | ClusterId | string} cluster - The cluster to retrieve the attribute from.
 * @param {string} attribute - The name of the attribute to retrieve.
 * @param {AnsiLogger} [log] - (Optional) The logger to use for logging the retrieve. Errors are logged to the endpoint logger.
 * @returns {any} The value of the attribute, or undefined if the attribute is not found.
 */
// oxlint-disable-next-line typescript/no-explicit-any
export function getAttribute(endpoint: MatterbridgeEndpoint, cluster: Behavior.Type | ClusterType | ClusterId | string, attribute: string, log?: AnsiLogger): any {
  const clusterName = getBehavior(endpoint, cluster)?.id;
  if (!clusterName) {
    endpoint.log.error(`getAttribute ${hk}${attribute}${er} error: cluster not found on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`);
    return undefined;
  }

  if (endpoint.construction.status !== Lifecycle.Status.Active) {
    endpoint.log.error(
      `getAttribute ${hk}${clusterName}.${attribute}${er} error: Endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er} is in the ${BLUE}${endpoint.construction.status}${er} state`,
    );
    return undefined;
  }

  const state = endpoint.state as Record<string, Record<string, boolean | number | bigint | string | object | null>>;
  attribute = lowercaseFirstLetter(attribute);
  if (!(attribute in state[clusterName])) {
    endpoint.log.error(
      `getAttribute error: Attribute ${hk}${attribute}${er} not found on Cluster ${'0x' + getClusterId(endpoint, clusterName)?.toString(16).padStart(4, '0')}:${clusterName} on endpoint ${or}${endpoint.id}${er}:${or}${endpoint.number}${er}`,
    );
    return undefined;
  }

  let value = state[clusterName][attribute];
  if (typeof value === 'object') value = getSnapshot(value);
  log?.info(
    `${db}Get endpoint ${or}${endpoint.id}${db}:${or}${endpoint.number}${db} attribute ${hk}${capitalizeFirstLetter(clusterName)}${db}.${hk}${attribute}${db} value ${YELLOW}${value !== null && typeof value === 'object' ? debugStringify(value) : value}${db}`,
  );
  return value;
}

/**
 * Sets the value of an attribute on a cluster server.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to set the attribute on.
 * @param {Behavior.Type | ClusterType | ClusterId | string} cluster - The cluster to set the attribute on.
 * @param {string} attribute - The name of the attribute.
 * @param {boolean | number | bigint | string | object | null} value - The value to set for the attribute.
 * @param {AnsiLogger} [log] - (Optional) The logger to use for logging the set. Errors are logged to the endpoint logger.
 * @returns {Promise<boolean>} - A promise that resolves to a boolean indicating whether the attribute was successfully set.
 */
export async function setAttribute(
  endpoint: MatterbridgeEndpoint,
  cluster: Behavior.Type | ClusterType | ClusterId | string,
  attribute: string,
  value: boolean | number | bigint | string | object | null,
  log?: AnsiLogger,
): Promise<boolean> {
  const clusterName = getBehavior(endpoint, cluster)?.id;
  if (!clusterName) {
    endpoint.log.error(`setAttribute ${hk}${attribute}${er} error: cluster not found on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`);
    return false;
  }

  if (endpoint.construction.status !== Lifecycle.Status.Active) {
    endpoint.log.error(
      `setAttribute ${hk}${clusterName}.${attribute}${er} error: Endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er} is in the ${BLUE}${endpoint.construction.status}${er} state`,
    );
    return false;
  }

  const state = endpoint.state as Record<string, Record<string, boolean | number | bigint | string | object | null>>;
  attribute = lowercaseFirstLetter(attribute);
  if (!(attribute in state[clusterName])) {
    endpoint.log.error(
      `setAttribute error: Attribute ${hk}${attribute}${er} not found on cluster ${'0x' + getClusterId(endpoint, clusterName)?.toString(16).padStart(4, '0')}:${clusterName} on endpoint ${or}${endpoint.id}${er}:${or}${endpoint.number}${er}`,
    );
    return false;
  }
  let oldValue = state[clusterName][attribute];
  if (typeof oldValue === 'object') oldValue = getSnapshot(oldValue);
  await endpoint.setStateOf(endpoint.behaviors.supported[clusterName], { [attribute]: value });
  log?.info(
    `${db}Set endpoint ${or}${endpoint.id}${db}:${or}${endpoint.number}${db} attribute ${hk}${capitalizeFirstLetter(clusterName)}${db}.${hk}${attribute}${db} ` +
      `from ${YELLOW}${oldValue !== null && typeof oldValue === 'object' ? debugStringify(oldValue) : oldValue}${db} ` +
      `to ${YELLOW}${value !== null && typeof value === 'object' ? debugStringify(value) : value}${db}`,
  );
  return true;
}

/**
 * Sets the value of an attribute on a cluster server.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to update the attribute on.
 * @param {Behavior.Type | ClusterType | ClusterId | string} cluster - The cluster to update the attribute on.
 * @param {string} attribute - The name of the attribute.
 * @param {boolean | number | bigint | string | object | null} value - The value to set for the attribute.
 * @param {AnsiLogger} [log] - (Optional) The logger to use for logging the update. Errors are logged to the endpoint logger.
 * @returns {Promise<boolean>} - A promise that resolves to a boolean indicating whether the attribute was successfully set.
 */
export async function updateAttribute(
  endpoint: MatterbridgeEndpoint,
  cluster: Behavior.Type | ClusterType | ClusterId | string,
  attribute: string,
  value: boolean | number | bigint | string | object | null,
  log?: AnsiLogger,
): Promise<boolean> {
  const clusterName = getBehavior(endpoint, cluster)?.id;
  if (!clusterName) {
    endpoint.log.error(`updateAttribute ${hk}${attribute}${er} error: cluster not found on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`);
    return false;
  }

  if (endpoint.construction.status !== Lifecycle.Status.Active) {
    endpoint.log.error(
      `updateAttribute ${hk}${clusterName}.${attribute}${er} error: Endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er} is in the ${BLUE}${endpoint.construction.status}${er} state`,
    );
    return false;
  }

  const state = endpoint.state as Record<string, Record<string, boolean | number | bigint | string | object | null>>;
  attribute = lowercaseFirstLetter(attribute);
  if (!(attribute in state[clusterName])) {
    endpoint.log.error(
      `updateAttribute error: Attribute ${hk}${attribute}${er} not found on cluster ${'0x' + getClusterId(endpoint, clusterName)?.toString(16).padStart(4, '0')}:${clusterName} on endpoint ${or}${endpoint.id}${er}:${or}${endpoint.number}${er}`,
    );
    return false;
  }
  let oldValue = state[clusterName][attribute];
  if (typeof oldValue === 'object') {
    if (deepEqual(oldValue, value)) return false;
    oldValue = getSnapshot(oldValue);
  } else if (oldValue === value) return false;
  await endpoint.setStateOf(endpoint.behaviors.supported[clusterName], { [attribute]: value });
  log?.info(
    `${db}Update endpoint ${or}${endpoint.id}${db}:${or}${endpoint.number}${db} attribute ${hk}${capitalizeFirstLetter(clusterName)}${db}.${hk}${attribute}${db} ` +
      `from ${YELLOW}${oldValue !== null && typeof oldValue === 'object' ? debugStringify(oldValue) : oldValue}${db} ` +
      `to ${YELLOW}${value !== null && typeof value === 'object' ? debugStringify(value) : value}${db}`,
  );
  return true;
}

/**
 * Subscribes to the provided attribute on a cluster.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to subscribe the attribute to.
 * @param {Behavior.Type | ClusterType | ClusterId | string} cluster - The cluster to subscribe the attribute to.
 * @param {string} attribute - The name of the attribute to subscribe to.
 * @param {(newValue: any, oldValue: any, context: ActionContext) => void} listener - A callback function that will be called when the attribute value changes. For locally generated changes, Matter.js provides a local actor context where `context.fabric === undefined`; `context.offline === true` is still available but deprecated upstream.
 * @param {AnsiLogger} [log] - Optional logger for logging errors and information.
 * @returns {MatterbridgeEndpoint} - The endpoint, for chaining.
 *
 * @remarks The listener function (cannot be async) will receive three parameters:
 * - `newValue`: The new value of the attribute.
 * - `oldValue`: The old value of the attribute.
 * - `context`: The action context, which includes information about the action that triggered the change. For locally generated changes, Matter.js provides a local actor context where `context.fabric === undefined`; `context.offline === true` is still available but deprecated upstream.
 */
export function subscribeAttribute(
  endpoint: MatterbridgeEndpoint,
  cluster: Behavior.Type | ClusterType | ClusterId | string,
  attribute: string,
  // oxlint-disable-next-line typescript/no-explicit-any
  listener: (newValue: any, oldValue: any, context: ActionContext) => void,
  log?: AnsiLogger,
): MatterbridgeEndpoint {
  const clusterName = getBehavior(endpoint, cluster)?.id;
  if (!clusterName) {
    endpoint.log.error(`subscribeAttribute ${hk}${attribute}${er} error: cluster not found on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`);
    return endpoint;
  }

  // oxlint-disable-next-line typescript/no-explicit-any
  const events = endpoint.events as Record<string, Record<string, any>>;
  attribute = lowercaseFirstLetter(attribute) + '$Changed';
  if (!(clusterName in events) || !(attribute in events[clusterName])) {
    endpoint.log.error(
      `subscribeAttribute error: Attribute ${hk}${attribute.replace('$Changed', '')}${er} not found on Cluster ${'0x' + getClusterId(endpoint, clusterName)?.toString(16).padStart(4, '0')}:${clusterName} on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`,
    );
    return endpoint;
  }
  // Discard callback return values so they cannot stop notification of subsequent subscribers.
  events[clusterName][attribute].on((newValue: unknown, oldValue: unknown, context: ActionContext) => {
    listener(newValue, oldValue, context);
  });
  log?.info(
    `${db}Subscribed endpoint ${or}${endpoint.maybeId}${db}:${or}${endpoint.maybeNumber}${db} attribute ${hk}${capitalizeFirstLetter(clusterName)}${db}.${hk}${attribute}${db}`,
  );
  return endpoint;
}

/**
 * Retrieves (and lazily creates) the command observable of the given command on the events object of the given cluster.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint owning the cluster.
 * @param {string} clusterName - The behavior id of the cluster (i.e. 'chime').
 * @param {string} commandName - The camelCase name of the command (i.e. 'playChimeSound').
 * @param {boolean} create - When true the observable is created if not already present.
 * @returns {SubscribeCommandObservable | undefined} The command observable, or undefined if the endpoint or cluster has no events object, or the observable does not exist.
 *
 * @remarks
 * The observable is registered with the `$executed` suffix (i.e. 'playChimeSound$executed') to keep the command observables in their own
 * namespace on the events object. Matter.js registers the cluster events under their bare camelCase name, and a cluster can define a command
 * and an event with the same name (i.e. Groupcast defines both the GroupcastTesting command and the GroupcastTesting event), so without the
 * suffix the command observable would collide with the native event observable. The suffix mirrors the `$Changing`/`$Changed` suffixes that
 * matter.js uses for the attribute observables and is internal: the callers always pass the plain command name.
 */
function getCommandObservable(endpoint: MatterbridgeEndpoint, clusterName: string, commandName: string, create: boolean): SubscribeCommandObservable | undefined {
  const events = endpoint.events as unknown as Record<string, SubscribeCommandEvents | undefined> | undefined;
  const clusterEvents = events?.[clusterName];
  if (!clusterEvents) return undefined;
  const eventName = commandName + '$executed';
  let observable = clusterEvents[eventName];
  if (!observable && create) {
    observable = Observable();
    // Registers the observable with the matter.js EventEmitter so it is disposed together with the endpoint...
    clusterEvents.addEvent(eventName, observable);
    // ...and exposes it as a property so it can be reached as `this.events.playChimeSound$executed` like the native cluster events.
    Object.defineProperty(clusterEvents, eventName, { value: observable, enumerable: true, configurable: true });
  }
  return observable;
}

/**
 * Subscribes to the provided command on a cluster.
 *
 * The command observable is added on demand to the events object of the cluster, so it is reachable as `endpoint.events.<cluster>.<command>$executed`
 * and, from inside a cluster server behavior, as `this.events.<command>$executed`. The `$executed` suffix keeps the command observables separate
 * from the native cluster event observables, which matter.js registers under their bare name.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to subscribe the command on.
 * @param {Behavior.Type | ClusterType | ClusterId | string} cluster - The cluster to subscribe the command on.
 * @param {string} command - The name of the command to subscribe to.
 * @param {SubscribeCommandListener} listener - A synchronous callback that receives {@link SubscribeCommandData} before the invoke commits.
 * @param {AnsiLogger} [log] - Optional logger for logging errors and information.
 * @returns {MatterbridgeEndpoint} - The endpoint, for chaining.
 *
 * @remarks
 * The synchronous listener receives a single {@link SubscribeCommandData} payload with the following properties:
 * - `command`: The camelCase name of the command that was executed (i.e. 'playChimeSound').
 * - `cluster`: The behavior id of the cluster that executed the command (i.e. 'chime').
 * - `request`: The request payload of the command. It is an empty object for commands without payload.
 * - `attributes`: The live pending state of the cluster behavior that executed the command. Feature-dependent and optional attributes may be absent.
 * - `endpoint`: The endpoint that executed the command.
 * - `context`: The action context of the invoke.
 *
 * @remarks
 * The emitter calls listeners only when the cluster behavior is available.
 * The command observable is emitted synchronously, before the command implementation returns and the invoke transaction commits.
 * Use `attributes` to read pending values. `endpoint.getAttribute()` reads committed state.
 * Use `attributes` and `context` within the synchronous listener and copy any values needed for deferred work.
 */
export function subscribeCommand(
  endpoint: MatterbridgeEndpoint,
  cluster: Behavior.Type | ClusterType | ClusterId | string,
  command: string,
  listener: SubscribeCommandListener,
  log?: AnsiLogger,
): MatterbridgeEndpoint {
  const behavior = getBehavior(endpoint, cluster);
  const clusterName = behavior?.id;
  if (!behavior || !clusterName) {
    endpoint.log.error(`subscribeCommand ${hk}${command}${er} error: cluster not found on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`);
    return endpoint;
  }

  command = lowercaseFirstLetter(command);
  if (!ClusterBehavior.isType(behavior) || !behavior.schema.commands(command)) {
    endpoint.log.error(
      `subscribeCommand error: Command ${hk}${command}${er} not found on Cluster ${'0x' + getClusterId(endpoint, clusterName)?.toString(16).padStart(4, '0')}:${clusterName} on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`,
    );
    return endpoint;
  }

  const observable = getCommandObservable(endpoint, clusterName, command, true);
  if (!observable) {
    endpoint.log.error(
      `subscribeCommand error: Cluster ${'0x' + getClusterId(endpoint, clusterName)?.toString(16).padStart(4, '0')}:${clusterName} has no events on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`,
    );
    return endpoint;
  }
  // Discard callback return values so they cannot stop notification of subsequent subscribers.
  observable.on((data) => {
    listener(data);
  });
  log?.info(
    `${db}Subscribed endpoint ${or}${endpoint.maybeId}${db}:${or}${endpoint.maybeNumber}${db} command ${hk}${capitalizeFirstLetter(clusterName)}${db}.${hk}${command}${db}`,
  );
  return endpoint;
}

/**
 * Emits the command observable of the provided command on a cluster, if any listener subscribed to it with `subscribeCommand()`.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint that received the command.
 * @param {string} cluster - The behavior id of the cluster that received the command (i.e. 'chime').
 * @param {string} command - The camelCase name of the command that was received (i.e. 'playChimeSound').
 * @param {unknown} request - The request payload of the command.
 * @param {ActionContext} context - The action context of the invoke.
 *
 * @remarks
 * The observable exists only when `subscribeCommand()` has been called for the command, so this is a no-op for unsubscribed commands.
 * It is called by the cluster servers as the last action of a command implementation, after validation and any transactional state updates.
 * Listeners receive the `cluster` and `command` names in camelCase along with the request, pending attributes, endpoint and action context.
 *
 * @remarks
 * The emission is synchronous, so the subscribed listeners run before the command implementation returns and the invoke transaction commits.
 * The pending attributes and action context are valid during the synchronous listener.
 */
export function emitCommand(endpoint: MatterbridgeEndpoint, cluster: string, command: string, request: unknown, context: ActionContext): void {
  const clusterName = lowercaseFirstLetter(cluster);
  const commandName = lowercaseFirstLetter(command);
  const observable = getCommandObservable(endpoint, clusterName, commandName, false);
  if (!observable) return;
  const behavior = getBehavior(endpoint, clusterName);
  /* v8 ignore next -- The observable exists only after subscribeCommand() has resolved the behavior. */
  if (!behavior) return;
  // Pending state of the behavior inside the invoke transaction: the listener sees the writes already made by the command implementation.
  // The cast is the boundary between the untyped helper and the typed overloads of subscribeCommand(), which declare the attributes per cluster.
  const attributes = endpoint.agentFor(context).get(behavior).state as Record<string, unknown>;
  observable.emit({ command: commandName, cluster: clusterName, request, attributes, endpoint, context });
}

/**
 * Sets the state of the provided cluster on a given endpoint.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to set the cluster on.
 * @param {Behavior.Type | ClusterType | ClusterId | string} cluster - The cluster to set.
 * @param {Record<string, boolean | number | bigint | string | object | undefined | null>} value - The state to set for the cluster.
 * @param {AnsiLogger} [log] - (Optional) The logger to use for logging the set. Errors are logged to the endpoint logger.
 * @returns {Promise<boolean>} - A promise that resolves to a boolean indicating whether the cluster was successfully set.
 *
 * @remarks Requires matterbridge version 3.6.0 or higher.
 */
export async function setCluster(
  endpoint: MatterbridgeEndpoint,
  cluster: Behavior.Type | ClusterType | ClusterId | string,
  value: Record<string, boolean | number | bigint | string | object | undefined | null>,
  log?: AnsiLogger,
): Promise<boolean> {
  const clusterName = getBehavior(endpoint, cluster)?.id;
  if (!clusterName) {
    endpoint.log.error(`setCluster error: cluster not found on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`);
    return false;
  }

  if (endpoint.construction.status !== Lifecycle.Status.Active) {
    endpoint.log.error(
      `setCluster ${hk}${capitalizeFirstLetter(clusterName)}${er} error: Endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er} is in the ${BLUE}${endpoint.construction.status}${er} state`,
    );
    return false;
  }

  await endpoint.setStateOf(endpoint.behaviors.supported[clusterName], value);
  log?.info(`${db}Set endpoint ${or}${endpoint.id}${db}:${or}${endpoint.number}${db} cluster ${hk}${capitalizeFirstLetter(clusterName)}${db} to ${debugStringify(value)}`);
  return true;
}

/**
 * Retrieves the state of the provided cluster from the given endpoint.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to retrieve the cluster from.
 * @param {Behavior.Type | ClusterType | ClusterId | string} cluster - The cluster to retrieve the state from.
 * @param {AnsiLogger} [log] - (Optional) The logger to use for logging the retrieve. Errors are logged to the endpoint logger.
 * @returns {Record<string, boolean | number | bigint | string | object | undefined | null> | undefined} The state of the cluster, or undefined if the cluster is not found.
 *
 * @remarks Requires matterbridge version 3.6.0 or higher.
 */
export function getCluster(
  endpoint: MatterbridgeEndpoint,
  cluster: Behavior.Type | ClusterType | ClusterId | string,
  log?: AnsiLogger,
): Record<string, boolean | number | bigint | string | object | undefined | null> | undefined {
  const clusterName = getBehavior(endpoint, cluster)?.id;
  if (!clusterName) {
    endpoint.log.error(`getCluster error: cluster not found on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`);
    return undefined;
  }

  if (endpoint.construction.status !== Lifecycle.Status.Active) {
    endpoint.log.error(
      `getCluster ${hk}${capitalizeFirstLetter(clusterName)}${er} error: Endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er} is in the ${BLUE}${endpoint.construction.status}${er} state`,
    );
    return undefined;
  }

  const state = endpoint.state as Record<string, Record<string, boolean | number | bigint | string | object | undefined | null>>;
  const value = getSnapshot(state[clusterName]);
  log?.info(`${db}Get endpoint ${or}${endpoint.id}${db}:${or}${endpoint.number}${db} cluster ${hk}${capitalizeFirstLetter(clusterName)}${db} state ${debugStringify(value)}}`);
  return value;
}

/**
 * Triggers an event on the specified cluster.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to trigger the event on.
 * @param {Behavior.Type | ClusterType | ClusterId | string} cluster - The ID of the cluster.
 * @param {string} event - The name of the event to trigger.
 * @param {Record<string, boolean | number | bigint | string | object | undefined | null>} payload - The payload to pass to the event.
 * @param {AnsiLogger} [log] - Optional logger for logging information.
 *
 * @returns {Promise<boolean>} - A promise that resolves to a boolean indicating whether the event was successfully triggered.
 */
export async function triggerEvent(
  endpoint: MatterbridgeEndpoint,
  cluster: Behavior.Type | ClusterType | ClusterId | string,
  event: string,
  payload: Record<string, boolean | number | bigint | string | object | undefined | null>,
  log?: AnsiLogger,
): Promise<boolean> {
  const clusterName = getBehavior(endpoint, cluster)?.id;
  if (!clusterName) {
    endpoint.log.error(`triggerEvent ${hk}${event}${er} error: cluster not found on endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er}`);
    return false;
  }

  if (endpoint.construction.status !== Lifecycle.Status.Active) {
    endpoint.log.error(
      `triggerEvent ${hk}${clusterName}.${event}${er} error: Endpoint ${or}${endpoint.maybeId}${er}:${or}${endpoint.maybeNumber}${er} is in the ${BLUE}${endpoint.construction.status}${er} state`,
    );
    return false;
  }

  // oxlint-disable-next-line typescript/no-explicit-any
  const events = endpoint.events as Record<string, Record<string, any>>;
  if (!(clusterName in events) || !(event in events[clusterName])) {
    endpoint.log.error(`triggerEvent ${hk}${event}${er} error: cluster ${clusterName} not found on endpoint ${or}${endpoint.id}${er}:${or}${endpoint.number}${er}`);
    return false;
  }

  // oxlint-disable-next-line typescript/ban-ts-comment
  // @ts-ignore
  await endpoint.act((agent) => agent[clusterName].events[event].emit(payload, agent.context));
  log?.info(
    `${db}Trigger event ${hk}${capitalizeFirstLetter(clusterName)}${db}.${hk}${event}${db} with ${debugStringify(payload)}${db} on endpoint ${or}${endpoint.id}${db}:${or}${endpoint.number}${db} `,
  );
  return true;
}

/** Utility Cluster Helpers */

/**
 * Get the default power source wired cluster server options.
 *
 * @param {PowerSource.WiredCurrentType} wiredCurrentType - The type of wired current (default: PowerSource.WiredCurrentType.Ac)
 * @returns {Behavior.Options<PowerSourceClusterServer>} The options for the power source wired cluster server.
 *
 * @remarks
 * - order: The order of the power source is a persisted attribute that indicates the order in which the power sources are used.
 * - description: The description of the power source is a fixed attribute that describes the power source type.
 * - wiredCurrentType: The type of wired current is a fixed attribute that indicates the type of wired current used by the power source (AC or DC).
 */
export function getDefaultPowerSourceWiredClusterServer(wiredCurrentType: PowerSource.WiredCurrentType = PowerSource.WiredCurrentType.Ac) {
  return optionsFor(MatterbridgePowerSourceServer.with(PowerSource.Feature.Wired), {
    // Base attributes
    status: PowerSource.PowerSourceStatus.Active,
    order: 0,
    description: wiredCurrentType === PowerSource.WiredCurrentType.Ac ? 'AC Power' : 'DC Power',
    endpointList: [], // Will be filled by the MatterbridgePowerSourceServer
    // Wired feature attributes
    wiredCurrentType,
  });
}

/**
 * Get the default power source battery cluster server options.
 *
 * @param {null | number} batPercentRemaining - The remaining battery percentage (default: 100). The attribute is in the range 0-200.
 * @param {PowerSource.BatChargeLevel} batChargeLevel - The battery charge level (default: PowerSource.BatChargeLevel.Ok).
 * @param {null | number} batVoltage - The battery voltage (default: 1500).
 * @param {PowerSource.BatReplaceability} batReplaceability - The replaceability of the battery (default: PowerSource.BatReplaceability.Unspecified).
 * @returns {Behavior.Options<PowerSourceClusterServer>} The options for the power source replaceable battery cluster server.
 *
 * @remarks
 * - order: The order of the power source is a persisted attribute that indicates the order in which the power sources are used.
 * - description: The description of the power source is a fixed attribute that describes the power source type.
 * - batReplaceability: The replaceability of the battery is a fixed attribute that indicates whether the battery is user-replaceable or not.
 */
export function getDefaultPowerSourceBatteryClusterServer(
  batPercentRemaining: null | number = 100,
  batChargeLevel: PowerSource.BatChargeLevel = PowerSource.BatChargeLevel.Ok,
  batVoltage: null | number = 1500,
  batReplaceability: PowerSource.BatReplaceability = PowerSource.BatReplaceability.Unspecified,
) {
  return optionsFor(MatterbridgePowerSourceServer.with(PowerSource.Feature.Battery), {
    // Base attributes
    status: PowerSource.PowerSourceStatus.Active,
    order: 0,
    description: 'Primary battery',
    endpointList: [], // Will be filled by the MatterbridgePowerSourceServer
    // Battery feature attributes
    batVoltage,
    batPercentRemaining: batPercentRemaining !== null ? Math.min(Math.max(batPercentRemaining * 2, 0), 200) : null,
    batChargeLevel,
    batReplacementNeeded: false,
    batReplaceability,
    activeBatFaults: [],
  });
}

/**
 * Get the default power source replaceable battery cluster server options.
 *
 * @param {number | null} batPercentRemaining - The remaining battery percentage (default: 100). The attribute is in the range 0-200.
 * @param {PowerSource.BatChargeLevel} batChargeLevel - The battery charge level (default: PowerSource.BatChargeLevel.Ok).
 * @param {number | null} batVoltage - The battery voltage (default: 1500).
 * @param {string} batReplacementDescription - The description of the battery replacement (default: 'Battery type').
 * @param {number} batQuantity - The quantity of the battery (default: 1).
 * @param {PowerSource.BatReplaceability} batReplaceability - The replaceability of the battery (default: PowerSource.BatReplaceability.UserReplaceable).
 * @returns {Behavior.Options<PowerSourceClusterServer>} The options for the power source replaceable battery cluster server.
 *
 * @remarks
 * - order: The order of the power source is a persisted attribute that indicates the order in which the power sources are used.
 * - description: The description of the power source is a fixed attribute that describes the power source type.
 * - batReplaceability: The replaceability of the battery is a fixed attribute that indicates whether the battery is user-replaceable or not.
 * - batReplacementDescription: The description of the battery replacement is a fixed attribute that describes the battery type.
 * - batQuantity: The quantity of the battery is a fixed attribute that indicates how many batteries are present in the device.
 */
export function getDefaultPowerSourceReplaceableBatteryClusterServer(
  batPercentRemaining: number | null = 100,
  batChargeLevel: PowerSource.BatChargeLevel = PowerSource.BatChargeLevel.Ok,
  batVoltage: number | null = 1500,
  batReplacementDescription: string = 'Battery type',
  batQuantity: number = 1,
  batReplaceability: PowerSource.BatReplaceability = PowerSource.BatReplaceability.UserReplaceable,
) {
  return optionsFor(MatterbridgePowerSourceServer.with(PowerSource.Feature.Battery, PowerSource.Feature.Replaceable), {
    // Base attributes
    status: PowerSource.PowerSourceStatus.Active,
    order: 0,
    description: 'Primary battery',
    endpointList: [], // Will be filled by the MatterbridgePowerSourceServer
    // Battery feature attributes
    batVoltage,
    batPercentRemaining: batPercentRemaining !== null ? Math.min(Math.max(batPercentRemaining * 2, 0), 200) : null,
    batChargeLevel,
    batReplacementNeeded: false,
    batReplaceability,
    activeBatFaults: [],
    // Replaceable feature attributes
    batReplacementDescription,
    batQuantity,
  });
}

/**
 * Creates a default power source rechargeable battery cluster server.
 *
 * @param {number | null} [batPercentRemaining] - The remaining battery percentage (default: 100). The attribute is in the range 0-200.
 * @param {PowerSource.BatChargeLevel} [batChargeLevel] - The battery charge level (default: PowerSource.BatChargeLevel.Ok).
 * @param {number | null} [batVoltage] - The battery voltage in mV (default: 1500).
 * @param {PowerSource.BatReplaceability} [batReplaceability] - The replaceability of the battery (default: PowerSource.BatReplaceability.Unspecified).
 * @param {number} [batCapacity] - The battery capacity in mAh. Omitted when not provided.
 * @param {number | null} [batTimeToFullCharge] - The estimated time in seconds to fully charge the battery. Omitted when not provided.
 * @param {number | null} [batChargingCurrent] - The battery charging current in mA. Omitted when not provided.
 * @param {PowerSource.BatChargeFault[]} [activeBatChargeFaults] - The active battery charge faults. Omitted when not provided.
 * @returns {Behavior.Options<PowerSourceClusterServer>} The options for the power source rechargeable battery cluster server.
 *
 * @remarks
 * - order: The order of the power source is a persisted attribute that indicates the order in which the power sources are used.
 * - description: The description of the power source is a fixed attribute that describes the power source type.
 * - batReplaceability: The replaceability of the battery is a fixed attribute that indicates whether the battery is user-replaceable or not.
 * - batCapacity, batTimeToFullCharge, batChargingCurrent and activeBatChargeFaults are optional in the Power Source cluster, but some device types
 *   make them mandatory (e.g. the 2nd Power Source of a Battery Storage, Matter 1.6.1 Device Library § 14.4.6.2).
 */
export function getDefaultPowerSourceRechargeableBatteryClusterServer(
  batPercentRemaining: number | null = 100,
  batChargeLevel: PowerSource.BatChargeLevel = PowerSource.BatChargeLevel.Ok,
  batVoltage: number | null = 1500,
  batReplaceability: PowerSource.BatReplaceability = PowerSource.BatReplaceability.Unspecified,
  batCapacity?: number,
  batTimeToFullCharge?: number | null,
  batChargingCurrent?: number | null,
  activeBatChargeFaults?: PowerSource.BatChargeFault[],
) {
  return optionsFor(MatterbridgePowerSourceServer.with(PowerSource.Feature.Battery, PowerSource.Feature.Rechargeable), {
    // Base attributes
    status: PowerSource.PowerSourceStatus.Active,
    order: 0,
    description: 'Primary battery',
    endpointList: [], // Will be filled by the MatterbridgePowerSourceServer
    // Battery feature attributes
    batVoltage,
    batPercentRemaining: batPercentRemaining !== null ? Math.min(Math.max(batPercentRemaining * 2, 0), 200) : null,
    batTimeRemaining: null, // Indicates the estimated time in seconds before the battery will no longer be able to provide power to the Node
    batChargeLevel,
    batReplacementNeeded: false,
    batReplaceability,
    batPresent: true,
    activeBatFaults: [],
    // Rechargeable feature attributes
    batChargeState: PowerSource.BatChargeState.IsNotCharging,
    batFunctionalWhileCharging: true,
    // Optional attributes, set only when provided
    ...(batCapacity !== undefined ? { batCapacity } : {}),
    ...(batTimeToFullCharge !== undefined ? { batTimeToFullCharge } : {}),
    ...(batChargingCurrent !== undefined ? { batChargingCurrent } : {}),
    ...(activeBatChargeFaults !== undefined ? { activeBatChargeFaults } : {}),
  });
}

/**
 * Get the default Electrical Energy Measurement Cluster Server options with features ImportedEnergy, ExportedEnergy, and CumulativeEnergy.
 * The PeriodicEnergy feature is added when periodicEnergyImported or periodicEnergyExported is not undefined.
 *
 * @param {number} energyImported - The total consumption value in mW/h.
 * @param {number} energyExported - The total production value in mW/h.
 * @param {ElectricalEnergyMeasurement.EnergyMeasurement | null | undefined} periodicEnergyImported - The energy imported during the last measurement period, with its start and end timestamps (or systimes). Defaults to undefined (no PeriodicEnergy feature).
 * @param {ElectricalEnergyMeasurement.EnergyMeasurement | null | undefined} periodicEnergyExported - The energy exported during the last measurement period, with its start and end timestamps (or systimes). Defaults to undefined (no PeriodicEnergy feature).
 * @returns {Behavior.Options<ElectricalEnergyMeasurementServer>} - The default options for the Electrical Energy Measurement Cluster Server.
 *
 * @remarks
 * The Matter specification requires an event each time the energy values change, so fire it after setting the attribute:
 * - CumulativeEnergyMeasured: each time the cumulative energy is updated (at most once per second, at least every 60 seconds while changing).
 * - PeriodicEnergyMeasured: at the end of each measurement period (only with the PeriodicEnergy feature).
 *
 * Energy is in mWh and timestamps are UTC in seconds. It is also possible to use the systimes in ms since boot (startSystime and endSystime). The event fields must match the attribute values.
 * ```typescript
 *     const endTimestamp = Math.floor(Date.now() / 1000);
 *     const startTimestamp = endTimestamp - 15 * 60; // e.g. a 15 minutes period ending now (endTimestamp must be at least startTimestamp + 1)
 *     // Cumulative energy
 *     const cumulativeImported = { energy: 1000000, endTimestamp };
 *     await device.setAttribute(ElectricalEnergyMeasurement, 'cumulativeEnergyImported', cumulativeImported, device.log);
 *     const cumulativeExported = { energy: 1000000, endTimestamp };
 *     await device.setAttribute(ElectricalEnergyMeasurement, 'cumulativeEnergyExported', cumulativeExported, device.log);
 *     await device.triggerEvent(ElectricalEnergyMeasurement, 'cumulativeEnergyMeasured', { energyImported: cumulativeImported, energyExported: cumulativeExported }, device.log);
 *     // Periodic energy
 *     const periodicImported = { energy: 1500, startTimestamp, endTimestamp };
 *     await device.setAttribute(ElectricalEnergyMeasurement, 'periodicEnergyImported', periodicImported, device.log);
 *     const periodicExported = { energy: 1500, startTimestamp, endTimestamp };
 *     await device.setAttribute(ElectricalEnergyMeasurement, 'periodicEnergyExported', periodicExported, device.log);
 *     await device.triggerEvent(ElectricalEnergyMeasurement, 'periodicEnergyMeasured', { energyImported: periodicImported, energyExported: periodicExported }, device.log);
 * ```
 */
export function getDefaultElectricalEnergyMeasurementClusterServer(
  energyImported: number | bigint | null = null,
  energyExported: number | bigint | null = null,
  periodicEnergyImported?: ElectricalEnergyMeasurement.EnergyMeasurement | null,
  periodicEnergyExported?: ElectricalEnergyMeasurement.EnergyMeasurement | null,
) {
  return optionsFor(
    ElectricalEnergyMeasurementServer.with(
      ElectricalEnergyMeasurement.Feature.ImportedEnergy,
      ElectricalEnergyMeasurement.Feature.ExportedEnergy,
      ElectricalEnergyMeasurement.Feature.CumulativeEnergy,
      ...(periodicEnergyImported === undefined && periodicEnergyExported === undefined ? [] : [ElectricalEnergyMeasurement.Feature.PeriodicEnergy]),
    ),
    {
      accuracy: {
        measurementType: MeasurementType.ElectricalEnergy,
        measured: true,
        minMeasuredValue: Number.MIN_SAFE_INTEGER,
        maxMeasuredValue: Number.MAX_SAFE_INTEGER,
        accuracyRanges: [{ rangeMin: Number.MIN_SAFE_INTEGER, rangeMax: Number.MAX_SAFE_INTEGER, fixedMax: 1 }],
      },
      cumulativeEnergyReset: null,
      cumulativeEnergyImported: energyImported !== null && energyImported >= 0 ? { energy: energyImported } : null,
      cumulativeEnergyExported: energyExported !== null && energyExported >= 0 ? { energy: energyExported } : null,
      ...(periodicEnergyImported === undefined ? {} : { periodicEnergyImported }),
      ...(periodicEnergyExported === undefined ? {} : { periodicEnergyExported }),
    },
  );
}

/**
 * Get the Electrical Energy Measurement Cluster Server options with features ImportedEnergy and CumulativeEnergy.
 * The PeriodicEnergy feature is added when periodicEnergyImported is not undefined.
 *
 * @param {number} energyImported - The total consumption value in mW/h.
 * @param {ElectricalEnergyMeasurement.EnergyMeasurement | null | undefined} periodicEnergyImported - The energy imported during the last measurement period, with its start and end timestamps (or systimes). Defaults to undefined (no PeriodicEnergy feature).
 * @returns {Behavior.Options<ElectricalEnergyMeasurementServer>} - The default options for the Electrical Energy Measurement Cluster Server.
 *
 * @remarks
 * The Matter specification requires an event each time the energy values change, so fire it after setting the attribute:
 * - CumulativeEnergyMeasured: each time the cumulative energy is updated (at most once per second, at least every 60 seconds while changing).
 * - PeriodicEnergyMeasured: at the end of each measurement period (only with the PeriodicEnergy feature).
 *
 * Energy is in mWh and timestamps are UTC in seconds. It is also possible to use the systimes in ms since boot (startSystime and endSystime). The event fields must match the attribute values.
 * ```typescript
 *     const endTimestamp = Math.floor(Date.now() / 1000);
 *     const startTimestamp = endTimestamp - 15 * 60; // e.g. a 15 minutes period ending now (endTimestamp must be at least startTimestamp + 1)
 *     // Cumulative energy
 *     const cumulativeImported = { energy: 1000000, endTimestamp };
 *     await device.setAttribute(ElectricalEnergyMeasurement, 'cumulativeEnergyImported', cumulativeImported, device.log);
 *     await device.triggerEvent(ElectricalEnergyMeasurement, 'cumulativeEnergyMeasured', { energyImported: cumulativeImported }, device.log);
 *     // Periodic energy
 *     const periodicImported = { energy: 1500, startTimestamp, endTimestamp };
 *     await device.setAttribute(ElectricalEnergyMeasurement, 'periodicEnergyImported', periodicImported, device.log);
 *     await device.triggerEvent(ElectricalEnergyMeasurement, 'periodicEnergyMeasured', { energyImported: periodicImported }, device.log);
 * ```
 */
export function getImportedElectricalEnergyMeasurementClusterServer(
  energyImported: number | bigint | null = null,
  periodicEnergyImported?: ElectricalEnergyMeasurement.EnergyMeasurement | null,
) {
  return optionsFor(
    ElectricalEnergyMeasurementServer.with(
      ElectricalEnergyMeasurement.Feature.ImportedEnergy,
      ElectricalEnergyMeasurement.Feature.CumulativeEnergy,
      ...(periodicEnergyImported === undefined ? [] : [ElectricalEnergyMeasurement.Feature.PeriodicEnergy]),
    ),
    {
      accuracy: {
        measurementType: MeasurementType.ElectricalEnergy,
        measured: true,
        minMeasuredValue: Number.MIN_SAFE_INTEGER,
        maxMeasuredValue: Number.MAX_SAFE_INTEGER,
        accuracyRanges: [{ rangeMin: Number.MIN_SAFE_INTEGER, rangeMax: Number.MAX_SAFE_INTEGER, fixedMax: 1 }],
      },
      cumulativeEnergyReset: null,
      cumulativeEnergyImported: energyImported !== null && energyImported >= 0 ? { energy: energyImported } : null,
      ...(periodicEnergyImported === undefined ? {} : { periodicEnergyImported }),
    },
  );
}

/**
 * Get the Electrical Energy Measurement Cluster Server options with features ExportedEnergy and CumulativeEnergy.
 * The PeriodicEnergy feature is added when periodicEnergyExported is not undefined.
 *
 * @param {number} energyExported - The total production value in mW/h.
 * @param {ElectricalEnergyMeasurement.EnergyMeasurement | null | undefined} periodicEnergyExported - The energy exported during the last measurement period, with its start and end timestamps (or systimes). Defaults to undefined (no PeriodicEnergy feature).
 * @returns {Behavior.Options<ElectricalEnergyMeasurementServer>} - The default options for the Electrical Energy Measurement Cluster Server.
 *
 * @remarks
 * The Matter specification requires an event each time the energy values change, so fire it after setting the attribute:
 * - CumulativeEnergyMeasured: each time the cumulative energy is updated (at most once per second, at least every 60 seconds while changing).
 * - PeriodicEnergyMeasured: at the end of each measurement period (only with the PeriodicEnergy feature).
 *
 * Energy is in mWh and timestamps are UTC in seconds. It is also possible to use the systimes in ms since boot (startSystime and endSystime). The event fields must match the attribute values.
 * ```typescript
 *     const endTimestamp = Math.floor(Date.now() / 1000);
 *     const startTimestamp = endTimestamp - 15 * 60; // e.g. a 15 minutes period ending now (endTimestamp must be at least startTimestamp + 1)
 *     // Cumulative energy
 *     const cumulativeExported = { energy: 1000000, endTimestamp };
 *     await device.setAttribute(ElectricalEnergyMeasurement, 'cumulativeEnergyExported', cumulativeExported, device.log);
 *     await device.triggerEvent(ElectricalEnergyMeasurement, 'cumulativeEnergyMeasured', { energyExported: cumulativeExported }, device.log);
 *     // Periodic energy
 *     const periodicExported = { energy: 1500, startTimestamp, endTimestamp };
 *     await device.setAttribute(ElectricalEnergyMeasurement, 'periodicEnergyExported', periodicExported, device.log);
 *     await device.triggerEvent(ElectricalEnergyMeasurement, 'periodicEnergyMeasured', { energyExported: periodicExported }, device.log);
 * ```
 */
export function getExportedElectricalEnergyMeasurementClusterServer(
  energyExported: number | bigint | null = null,
  periodicEnergyExported?: ElectricalEnergyMeasurement.EnergyMeasurement | null,
) {
  return optionsFor(
    ElectricalEnergyMeasurementServer.with(
      ElectricalEnergyMeasurement.Feature.ExportedEnergy,
      ElectricalEnergyMeasurement.Feature.CumulativeEnergy,
      ...(periodicEnergyExported === undefined ? [] : [ElectricalEnergyMeasurement.Feature.PeriodicEnergy]),
    ),
    {
      accuracy: {
        measurementType: MeasurementType.ElectricalEnergy,
        measured: true,
        minMeasuredValue: Number.MIN_SAFE_INTEGER,
        maxMeasuredValue: Number.MAX_SAFE_INTEGER,
        accuracyRanges: [{ rangeMin: Number.MIN_SAFE_INTEGER, rangeMax: Number.MAX_SAFE_INTEGER, fixedMax: 1 }],
      },
      cumulativeEnergyReset: null,
      cumulativeEnergyExported: energyExported !== null && energyExported >= 0 ? { energy: energyExported } : null,
      ...(periodicEnergyExported === undefined ? {} : { periodicEnergyExported }),
    },
  );
}

/**
 * Get the default Electrical Power Measurement Cluster Server options with features AlternatingCurrent.
 *
 * @param {number} voltage - The voltage value in millivolts.
 * @param {number} current - The current value in milliamperes.
 * @param {number} power - The power value in milliwatts.
 * @param {number} frequency - The frequency value in millihertz.
 * @returns {Behavior.Options<ElectricalPowerMeasurementServer>} - The default options for the Electrical Power Measurement Cluster Server.
 */
export function getDefaultElectricalPowerMeasurementClusterServer(
  voltage: number | bigint | null = null,
  current: number | bigint | null = null,
  power: number | bigint | null = null,
  frequency: number | bigint | null = null,
) {
  return optionsFor(ElectricalPowerMeasurementServer.with(ElectricalPowerMeasurement.Feature.AlternatingCurrent), {
    powerMode: ElectricalPowerMeasurement.PowerMode.Ac,
    numberOfMeasurementTypes: 4,
    accuracy: [
      {
        measurementType: MeasurementType.Voltage,
        measured: true,
        minMeasuredValue: Number.MIN_SAFE_INTEGER,
        maxMeasuredValue: Number.MAX_SAFE_INTEGER,
        accuracyRanges: [{ rangeMin: Number.MIN_SAFE_INTEGER, rangeMax: Number.MAX_SAFE_INTEGER, fixedMax: 1 }],
      },
      {
        measurementType: MeasurementType.ActiveCurrent,
        measured: true,
        minMeasuredValue: Number.MIN_SAFE_INTEGER,
        maxMeasuredValue: Number.MAX_SAFE_INTEGER,
        accuracyRanges: [{ rangeMin: Number.MIN_SAFE_INTEGER, rangeMax: Number.MAX_SAFE_INTEGER, fixedMax: 1 }],
      },
      {
        measurementType: MeasurementType.ActivePower,
        measured: true,
        minMeasuredValue: Number.MIN_SAFE_INTEGER,
        maxMeasuredValue: Number.MAX_SAFE_INTEGER,
        accuracyRanges: [{ rangeMin: Number.MIN_SAFE_INTEGER, rangeMax: Number.MAX_SAFE_INTEGER, fixedMax: 1 }],
      },
      {
        measurementType: MeasurementType.Frequency,
        measured: true,
        minMeasuredValue: Number.MIN_SAFE_INTEGER,
        maxMeasuredValue: Number.MAX_SAFE_INTEGER,
        accuracyRanges: [{ rangeMin: Number.MIN_SAFE_INTEGER, rangeMax: Number.MAX_SAFE_INTEGER, fixedMax: 1 }],
      },
    ],
    voltage: voltage,
    activeCurrent: current,
    activePower: power,
    frequency: frequency,
  });
}

/**
 * Get the default Electrical Apparent Power Measurement Cluster Server with features AlternatingCurrent.
 *
 * @param {number} voltage - The voltage value in millivolts.
 * @param {number} apparentCurrent - The current value in milliamperes.
 * @param {number} apparentPower - The apparent power value in millivoltamperes.
 * @param {number} frequency - The frequency value in millihertz.
 * @returns {Behavior.Options<ElectricalPowerMeasurementServer>} - The default options for the Electrical Apparent Power Measurement Cluster Server.
 */
export function getApparentElectricalPowerMeasurementClusterServer(
  voltage: number | bigint | null = null,
  apparentCurrent: number | bigint | null = null,
  apparentPower: number | bigint | null = null,
  frequency: number | bigint | null = null,
) {
  return optionsFor(ElectricalPowerMeasurementServer.with(ElectricalPowerMeasurement.Feature.AlternatingCurrent), {
    powerMode: ElectricalPowerMeasurement.PowerMode.Ac,
    numberOfMeasurementTypes: 4,
    accuracy: [
      {
        measurementType: MeasurementType.Voltage,
        measured: true,
        minMeasuredValue: Number.MIN_SAFE_INTEGER,
        maxMeasuredValue: Number.MAX_SAFE_INTEGER,
        accuracyRanges: [{ rangeMin: Number.MIN_SAFE_INTEGER, rangeMax: Number.MAX_SAFE_INTEGER, fixedMax: 1 }],
      },
      {
        measurementType: MeasurementType.ApparentCurrent,
        measured: true,
        minMeasuredValue: Number.MIN_SAFE_INTEGER,
        maxMeasuredValue: Number.MAX_SAFE_INTEGER,
        accuracyRanges: [{ rangeMin: Number.MIN_SAFE_INTEGER, rangeMax: Number.MAX_SAFE_INTEGER, fixedMax: 1 }],
      },
      {
        measurementType: MeasurementType.ApparentPower,
        measured: true,
        minMeasuredValue: Number.MIN_SAFE_INTEGER,
        maxMeasuredValue: Number.MAX_SAFE_INTEGER,
        accuracyRanges: [{ rangeMin: Number.MIN_SAFE_INTEGER, rangeMax: Number.MAX_SAFE_INTEGER, fixedMax: 1 }],
      },
      {
        measurementType: MeasurementType.Frequency,
        measured: true,
        minMeasuredValue: Number.MIN_SAFE_INTEGER,
        maxMeasuredValue: Number.MAX_SAFE_INTEGER,
        accuracyRanges: [{ rangeMin: Number.MIN_SAFE_INTEGER, rangeMax: Number.MAX_SAFE_INTEGER, fixedMax: 1 }],
      },
    ],
    voltage: voltage,
    apparentCurrent: apparentCurrent,
    apparentPower: apparentPower,
    frequency: frequency,
  });
}

/**
 * Get the default Device Energy Management Cluster Server with feature PowerForecastReporting and with the specified ESA type, ESA canGenerate, ESA state, and power limits.
 *
 * @param {DeviceEnergyManagement.EsaType} [esaType] - The ESA type. Defaults to `DeviceEnergyManagement.EsaType.Other`.
 * @param {boolean} [esaCanGenerate] - Indicates if the ESA can generate energy. Defaults to `false`.
 * @param {DeviceEnergyManagement.EsaState} [esaState] - The ESA state. Defaults to `DeviceEnergyManagement.EsaState.Online`.
 * @param {number} [absMinPower] - Indicate the minimum electrical power in mw that the ESA can consume when switched on. Defaults to `0` if not provided.
 * @param {number} [absMaxPower] - Indicate the maximum electrical power in mw that the ESA can consume when switched on. Defaults to `0` if not provided.
 * @returns {Behavior.Options<DeviceEnergyManagementClusterServer>} - The default options for the Device Energy Management Cluster Server.
 *
 * @remarks
 * - The forecast attribute is set to null, indicating that there is no forecast currently available.
 * - The ESA type and canGenerate attributes are fixed and cannot be changed after creation.
 * - The ESA state is set to Online by default.
 * - The absolute minimum and maximum power attributes are set to 0 by default.
 * - For example, a battery storage inverter that can charge its battery at a maximum power of 2000W and can
 * discharge the battery at a maximum power of 3000W, would have a absMinPower: -3000W, absMaxPower: 2000W.
 */
export function getDefaultDeviceEnergyManagementClusterServer(
  esaType: DeviceEnergyManagement.EsaType = DeviceEnergyManagement.EsaType.Other,
  esaCanGenerate: boolean = false,
  esaState: DeviceEnergyManagement.EsaState = DeviceEnergyManagement.EsaState.Online,
  absMinPower: number = 0,
  absMaxPower: number = 0,
) {
  return optionsFor(MatterbridgeDeviceEnergyManagementServer.with(DeviceEnergyManagement.Feature.PowerForecastReporting, DeviceEnergyManagement.Feature.PowerAdjustment), {
    esaType, // Fixed attribute
    esaCanGenerate, // Fixed attribute
    esaState,
    absMinPower,
    absMaxPower,
    // PowerAdjustment feature (commands: powerAdjustRequest and cancelPowerAdjustRequest events: powerAdjustStart and powerAdjustEnd)
    powerAdjustmentCapability: null, // A null value indicates that no power adjustment is currently possible, and nor is any adjustment currently active
    optOutState: DeviceEnergyManagement.OptOutState.NoOptOut,
    // PowerForecastReporting
    forecast: null, // A null value indicates that there is no forecast currently available
  });
}

/**
 * Get the default EnergyManagementMode Cluster Server.
 *
 * @param {number} [currentMode] - The current mode of the EnergyManagementMode cluster. Defaults to mode 1 (DeviceEnergyManagementMode.ModeTag.NoOptimization).
 * @param {EnergyManagementMode.ModeOption[]} [supportedModes] - The supported modes for the DeviceEnergyManagementMode cluster. The attribute is fixed and defaults to a predefined set of cluster modes.
 * @returns {Behavior.Options<DeviceEnergyManagementModeClusterServer>} - The default options for the Device Energy Management Mode cluster server.
 *
 * @remarks
 * A few examples of Device Energy Management modes and their mode tags are provided below.
 *  - For the "No Energy Management (Forecast reporting only)" mode, tags: 0x4000 (NoOptimization).
 *  - For the "Device Energy Management" mode, tags: 0x4001 (DeviceOptimization).
 *  - For the "Home Energy Management" mode, tags: 0x4001 (DeviceOptimization), 0x4002 (LocalOptimization).
 *  - For the "Grid Energy Management" mode, tags: 0x4003 (GridOptimization).
 *  - For the "Full Energy Management" mode, tags: 0x4001 (DeviceOptimization), 0x4002 (LocalOptimization), 0x4003 (GridOptimization).
 */
export function getDefaultDeviceEnergyManagementModeClusterServer(currentMode?: number, supportedModes?: DeviceEnergyManagementMode.ModeOption[]) {
  // TODO: matter.js 0.16.0 needs a with() method
  return optionsFor(MatterbridgeDeviceEnergyManagementModeServer.with(), {
    supportedModes: supportedModes ?? [
      { label: 'No Energy Management (Forecast reporting only)', mode: 1, modeTags: [{ value: DeviceEnergyManagementMode.ModeTag.NoOptimization }] },
      {
        label: 'Device Energy Management',
        mode: 2,
        modeTags: [{ value: DeviceEnergyManagementMode.ModeTag.DeviceOptimization }, { value: DeviceEnergyManagementMode.ModeTag.LocalOptimization }],
      },
      {
        label: 'Home Energy Management',
        mode: 3,
        modeTags: [{ value: DeviceEnergyManagementMode.ModeTag.GridOptimization }, { value: DeviceEnergyManagementMode.ModeTag.LocalOptimization }],
      },
      { label: 'Grid Energy Management', mode: 4, modeTags: [{ value: DeviceEnergyManagementMode.ModeTag.GridOptimization }] },
      {
        label: 'Full Energy Management',
        mode: 5,
        modeTags: [
          { value: DeviceEnergyManagementMode.ModeTag.DeviceOptimization },
          { value: DeviceEnergyManagementMode.ModeTag.LocalOptimization },
          { value: DeviceEnergyManagementMode.ModeTag.GridOptimization },
        ],
      },
    ], // Fixed attribute
    currentMode: currentMode ?? 1,
  });
}

/** Application Cluster Helpers */

/**
 * Validate a WindowCovering position in 100ths and return its Percentage mirror.
 *
 * @param {number | null} positionPercent100ths - Position in 100ths (0 = open, 10000 = closed), or null when unknown.
 * @param {string} name - Parameter name used in the error message.
 * @returns {number | null} The position as a Percentage (0-100), or null when unknown.
 * @throws {Error} If the position is not null and not an integer from 0 to 10000.
 */
function windowCoveringPercentage(positionPercent100ths: number | null, name: string): number | null {
  if (positionPercent100ths === null) return null;
  if (!isValidNumber(positionPercent100ths, 0, 10000) || !Number.isInteger(positionPercent100ths)) {
    throw new Error(`Invalid WindowCovering ${name} ${positionPercent100ths}: expected an integer from 0 to 10000 or null`);
  }
  return Math.floor(positionPercent100ths / 100);
}

/**
 * Get the default lift and position-aware lift WindowCovering cluster server options.
 *
 * @param {number | null} positionPercent100ths - Initial position (0 = open, 10000 = closed), or null when unknown.
 * @param {WindowCovering.WindowCoveringType} type - Window covering type supporting lift.
 * @param {WindowCovering.EndProductType} endProductType - End product type supporting lift.
 * @param {number} movementDuration - Simulated movement duration in milliseconds; 0 disables simulation.
 * @returns {Behavior.Options<typeof MatterbridgeLiftWindowCoveringServer>} Default options for `MatterbridgeLiftWindowCoveringServer`.
 * @throws {Error} If positionPercent100ths is not null and not an integer from 0 to 10000.
 */
export function getDefaultWindowCoveringClusterServer(
  positionPercent100ths: number | null = 0,
  type: WindowCovering.WindowCoveringType = WindowCovering.WindowCoveringType.Rollershade,
  endProductType: WindowCovering.EndProductType = WindowCovering.EndProductType.RollerShade,
  movementDuration: number = 0,
): Behavior.Options<typeof MatterbridgeLiftWindowCoveringServer> {
  const currentPositionLiftPercentage = windowCoveringPercentage(positionPercent100ths, 'positionPercent100ths');
  return optionsFor(MatterbridgeLiftWindowCoveringServer, {
    type, // Must support feature Lift
    numberOfActuationsLift: 0, // persisted
    configStatus: {
      // persisted
      operational: true,
      // onlineReserved: false, // Deprecated: Matter 1.6.1 Application Cluster Spec §5.3.5.1 marks ConfigStatusBitmap bit 1 (OnlineReserved) conformance "D" (Deprecated).
      liftMovementReversed: false,
      liftPositionAware: true,
      tiltPositionAware: false,
      liftEncoderControlled: false, // 0 = Timer Controlled 1 = Encoder Controlled
      tiltEncoderControlled: false, // 0 = Timer Controlled 1 = Encoder Controlled
    },
    // No tilt field: Matter 1.6.1 Application Cluster Spec §5.3.5.3.3 conditions the tilt bits on the TL (Tilt) feature, which this Lift-only server does not support.
    operationalStatus: { global: WindowCovering.MovementStatus.Stopped, lift: WindowCovering.MovementStatus.Stopped },
    endProductType, // Must support feature Lift
    mode: { motorDirectionReversed: false, calibrationMode: false, maintenanceMode: false, ledFeedback: false }, // persisted
    targetPositionLiftPercent100ths: positionPercent100ths, // 0 Fully open 10000 fully closed
    currentPositionLiftPercent100ths: positionPercent100ths, // 0 Fully open 10000 fully closed, persisted
    currentPositionLiftPercentage, // Mirror of currentPositionLiftPercent100ths, persisted
    movementDuration,
  });
}

/**
 * Get the default position-aware lift and tilt WindowCovering cluster server options.
 *
 * @param {number | null} positionLiftPercent100ths - Initial lift position (0 = open, 10000 = closed), or null when unknown.
 * @param {number | null} positionTiltPercent100ths - Initial tilt position (0 = open, 10000 = closed), or null when unknown.
 * @param {WindowCovering.WindowCoveringType} type - Window covering type supporting lift and tilt.
 * @param {WindowCovering.EndProductType} endProductType - End product type supporting lift and tilt.
 * @param {number} movementDuration - Simulated movement duration in milliseconds; 0 disables simulation.
 * @returns {Behavior.Options<typeof MatterbridgeLiftTiltWindowCoveringServer>} Default options for `MatterbridgeLiftTiltWindowCoveringServer`.
 * @throws {Error} If a position is not null and not an integer from 0 to 10000.
 */
export function getDefaultLiftTiltWindowCoveringClusterServer(
  positionLiftPercent100ths: number | null = 0,
  positionTiltPercent100ths: number | null = 0,
  type: WindowCovering.WindowCoveringType = WindowCovering.WindowCoveringType.TiltBlindLift,
  endProductType: WindowCovering.EndProductType = WindowCovering.EndProductType.InteriorBlind,
  movementDuration: number = 0,
): Behavior.Options<typeof MatterbridgeLiftTiltWindowCoveringServer> {
  const currentPositionLiftPercentage = windowCoveringPercentage(positionLiftPercent100ths, 'positionLiftPercent100ths');
  const currentPositionTiltPercentage = windowCoveringPercentage(positionTiltPercent100ths, 'positionTiltPercent100ths');
  return optionsFor(MatterbridgeLiftTiltWindowCoveringServer, {
    type, // Must support features Lift and Tilt
    numberOfActuationsLift: 0, // persisted
    numberOfActuationsTilt: 0, // persisted
    configStatus: {
      // persisted
      operational: true,
      // onlineReserved: false, // Deprecated: Matter 1.6.1 Application Cluster Spec §5.3.5.1 marks ConfigStatusBitmap bit 1 (OnlineReserved) conformance "D" (Deprecated).
      liftMovementReversed: false,
      liftPositionAware: true,
      tiltPositionAware: true,
      liftEncoderControlled: false, // 0 = Timer Controlled 1 = Encoder Controlled
      tiltEncoderControlled: false, // 0 = Timer Controlled 1 = Encoder Controlled
    },
    operationalStatus: { global: WindowCovering.MovementStatus.Stopped, lift: WindowCovering.MovementStatus.Stopped, tilt: WindowCovering.MovementStatus.Stopped },
    endProductType, // Must support features Lift and Tilt
    mode: { motorDirectionReversed: false, calibrationMode: false, maintenanceMode: false, ledFeedback: false }, // persisted
    targetPositionLiftPercent100ths: positionLiftPercent100ths, // 0 Fully open 10000 fully closed
    currentPositionLiftPercent100ths: positionLiftPercent100ths, // 0 Fully open 10000 fully closed, persisted
    currentPositionLiftPercentage, // Mirror of currentPositionLiftPercent100ths, persisted
    targetPositionTiltPercent100ths: positionTiltPercent100ths, // 0 Fully open 10000 fully closed
    currentPositionTiltPercent100ths: positionTiltPercent100ths, // 0 Fully open 10000 fully closed, persisted
    currentPositionTiltPercentage, // Mirror of currentPositionTiltPercent100ths, persisted
    movementDuration,
  });
}

/**
 * Get the default tilt and position-aware tilt WindowCovering cluster server options.
 *
 * @param {number | null} positionTiltPercent100ths - Initial tilt position (0 = open, 10000 = closed), or null when unknown.
 * @param {WindowCovering.WindowCoveringType} type - Window covering type supporting tilt.
 * @param {WindowCovering.EndProductType} endProductType - End product type supporting tilt.
 * @param {number} movementDuration - Simulated movement duration in milliseconds; 0 disables simulation.
 * @returns {Behavior.Options<typeof MatterbridgeTiltWindowCoveringServer>} Default options for `MatterbridgeTiltWindowCoveringServer`.
 * @throws {Error} If positionTiltPercent100ths is not null and not an integer from 0 to 10000.
 */
export function getDefaultTiltWindowCoveringClusterServer(
  positionTiltPercent100ths: number | null = 0,
  type: WindowCovering.WindowCoveringType = WindowCovering.WindowCoveringType.TiltBlindTiltOnly,
  endProductType: WindowCovering.EndProductType = WindowCovering.EndProductType.TiltOnlyInteriorBlind,
  movementDuration: number = 0,
): Behavior.Options<typeof MatterbridgeTiltWindowCoveringServer> {
  const currentPositionTiltPercentage = windowCoveringPercentage(positionTiltPercent100ths, 'positionTiltPercent100ths');
  return optionsFor(MatterbridgeTiltWindowCoveringServer, {
    type, // Must support feature Tilt
    numberOfActuationsTilt: 0, // persisted
    configStatus: {
      // persisted
      operational: true,
      // onlineReserved: false, // Deprecated: Matter 1.6.1 Application Cluster Spec §5.3.5.1 marks ConfigStatusBitmap bit 1 (OnlineReserved) conformance "D" (Deprecated).
      liftMovementReversed: false,
      liftPositionAware: false,
      tiltPositionAware: true,
      liftEncoderControlled: false, // 0 = Timer Controlled 1 = Encoder Controlled
      tiltEncoderControlled: false, // 0 = Timer Controlled 1 = Encoder Controlled
    },
    // No lift field: Matter 1.6.1 Application Cluster Spec §5.3.5.3.2 conditions the lift bits on the LF (Lift) feature, which this Tilt-only server does not support.
    operationalStatus: { global: WindowCovering.MovementStatus.Stopped, tilt: WindowCovering.MovementStatus.Stopped },
    endProductType, // Must support feature Tilt
    mode: { motorDirectionReversed: false, calibrationMode: false, maintenanceMode: false, ledFeedback: false }, // persisted
    targetPositionTiltPercent100ths: positionTiltPercent100ths, // 0 Fully open 10000 fully closed
    currentPositionTiltPercent100ths: positionTiltPercent100ths, // 0 Fully open 10000 fully closed, persisted
    currentPositionTiltPercentage, // Mirror of currentPositionTiltPercent100ths, persisted
    movementDuration,
  });
}

/**
 * Get the default OperationalState Cluster Server.
 *
 * @param {OperationalState.OperationalStateEnum} operationalState - The initial operational state id.
 * @param {OperationalState.OperationalStateStruct[]} operationalStateList - The list of operational states supported by the device.
 * @param {OperationalState.ErrorStateStruct} operationalError - The initial operational error state.
 * @param {string[] | null} phaseList - The list of phase names supported by the device, or null if not supported.
 * @param {number | null} currentPhase - The index of the current phase in phaseList, or null if phaseList is empty/null.
 * @returns {Behavior.Options<MatterbridgeOperationalStateServer>} - The default options for the OperationalState cluster server.
 *
 * @remarks
 * This method adds a cluster server with a default operational state configuration:
 * - { operationalStateId: OperationalState.OperationalStateEnum.Stopped, operationalStateLabel: 'Stopped' },
 * - { operationalStateId: OperationalState.OperationalStateEnum.Running, operationalStateLabel: 'Running' },
 * - { operationalStateId: OperationalState.OperationalStateEnum.Paused, operationalStateLabel: 'Paused' },
 * - { operationalStateId: OperationalState.OperationalStateEnum.Error, operationalStateLabel: 'Error' },
 */
export function getDefaultOperationalStateClusterServer(
  operationalState: OperationalState.OperationalStateEnum = OperationalState.OperationalStateEnum.Stopped,
  operationalStateList: OperationalState.OperationalStateStruct[] = [
    { operationalStateId: OperationalState.OperationalStateEnum.Stopped },
    { operationalStateId: OperationalState.OperationalStateEnum.Running },
    { operationalStateId: OperationalState.OperationalStateEnum.Paused },
    { operationalStateId: OperationalState.OperationalStateEnum.Error },
  ],
  operationalError: OperationalState.ErrorStateStruct = { errorStateId: OperationalState.ErrorState.NoError, errorStateDetails: 'Fully operational' },
  phaseList: string[] | null = [],
  currentPhase: number | null = null,
) {
  return optionsFor(MatterbridgeOperationalStateServer.with(), {
    phaseList,
    currentPhase,
    countdownTime: null, // optional
    operationalStateList,
    operationalState,
    operationalError,
  });
}

/**
 * Get the default TemperatureMeasurement cluster server options.
 *
 * @param {number | null} measuredValue - The measured value of the temperature x 100.
 * @param {number | null} minMeasuredValue - The minimum measured value of the temperature x 100.
 * @param {number | null} maxMeasuredValue - The maximum measured value of the temperature x 100.
 * @param {number} tolerance - The tolerance of the temperature measurement.
 * @returns {Behavior.Options<MatterbridgeTemperatureMeasurementServer>} - The default options for the TemperatureMeasurement cluster server.
 */
export function getDefaultTemperatureMeasurementClusterServer(
  measuredValue: number | null = null,
  minMeasuredValue: number | null = null,
  maxMeasuredValue: number | null = null,
  tolerance: number = 0,
) {
  return optionsFor(TemperatureMeasurementServer, {
    measuredValue,
    minMeasuredValue,
    maxMeasuredValue,
    tolerance,
  });
}

/**
 * Get the default RelativeHumidityMeasurement cluster server options.
 *
 * @param {number | null} measuredValue - The measured value of the relative humidity x 100.
 * @param {number | null} minMeasuredValue - The minimum measured value of the relative humidity x 100.
 * @param {number | null} maxMeasuredValue - The maximum measured value of the relative humidity x 100.
 * @param {number} tolerance - The tolerance of the relative humidity measurement.
 * @returns {Behavior.Options<MatterbridgeRelativeHumidityMeasurementServer>} - The default options for the RelativeHumidityMeasurement cluster server.
 */
export function getDefaultRelativeHumidityMeasurementClusterServer(
  measuredValue: number | null = null,
  minMeasuredValue: number | null = null,
  maxMeasuredValue: number | null = null,
  tolerance: number = 0,
) {
  return optionsFor(RelativeHumidityMeasurementServer, {
    measuredValue,
    minMeasuredValue,
    maxMeasuredValue,
    tolerance,
  });
}

/**
 * Get the default PressureMeasurement cluster server options.
 *
 * @param {number | null} measuredValue - The measured value for the pressure in kPa x 10.
 * @param {number | null} minMeasuredValue - The minimum measured value for the pressure in kPa x 10.
 * @param {number | null} maxMeasuredValue - The maximum measured value for the pressure in kPa x 10.
 * @param {number} tolerance - The tolerance of the pressure measurement.
 * @returns {Behavior.Options<MatterbridgePressureMeasurementServer>} - The default options for the PressureMeasurement cluster server.
 */
export function getDefaultPressureMeasurementClusterServer(
  measuredValue: number | null = null,
  minMeasuredValue: number | null = null,
  maxMeasuredValue: number | null = null,
  tolerance: number = 0,
) {
  return optionsFor(PressureMeasurementServer, {
    measuredValue,
    minMeasuredValue,
    maxMeasuredValue,
    tolerance,
  });
}

/**
 * Get the default IlluminanceMeasurement cluster server options.
 *
 * @param {number | null} measuredValue - The measured value of illuminance.
 * @param {number | null} minMeasuredValue - The minimum measured value of illuminance.
 * @param {number | null} maxMeasuredValue - The maximum measured value of illuminance.
 * @param {number | null} tolerance - The tolerance value for the illuminance measurement.
 * @param {IlluminanceMeasurement.LightSensorType | null} lightSensorType - The type of light sensor used for the measurement.
 * @returns {Behavior.Options<MatterbridgeIlluminanceMeasurementServer>} - The default options for the IlluminanceMeasurement cluster server.
 *
 * @remarks The default value for the illuminance measurement is null.
 * This attribute SHALL indicate the illuminance in Lux (symbol lx) as follows:
 * •  MeasuredValue = 10,000 x log10(illuminance) + 1,
 *    where 1 lx <= illuminance <= 3.576 Mlx, corresponding to a MeasuredValue in the range 1 to 0xFFFE.
 * • 0 indicates a value of illuminance that is too low to be measured
 * • null indicates that the illuminance measurement is invalid.
 */
export function getDefaultIlluminanceMeasurementClusterServer(
  measuredValue: number | null = null,
  minMeasuredValue: number | null = null,
  maxMeasuredValue: number | null = null,
  tolerance: number = 0,
  lightSensorType: IlluminanceMeasurement.LightSensorType | null = null,
) {
  return optionsFor(IlluminanceMeasurementServer, {
    measuredValue,
    minMeasuredValue,
    maxMeasuredValue,
    tolerance,
    lightSensorType,
  });
}

/**
 * Get the default FlowMeasurement cluster server options.
 *
 * @param {number | null} measuredValue - The measured value of the flow in 10 x m3/h.
 * @param {number | null} minMeasuredValue - The minimum measured value of the flow in 10 x m3/h.
 * @param {number | null} maxMeasuredValue - The maximum measured value of the flow in 10 x m3/h.
 * @param {number} tolerance - The tolerance of the flow measurement.
 * @returns {Behavior.Options<MatterbridgeFlowMeasurementServer>} - The default options for the FlowMeasurement cluster server.
 */
export function getDefaultFlowMeasurementClusterServer(
  measuredValue: number | null = null,
  minMeasuredValue: number | null = null,
  maxMeasuredValue: number | null = null,
  tolerance: number = 0,
) {
  return optionsFor(FlowMeasurementServer, {
    measuredValue,
    minMeasuredValue,
    maxMeasuredValue,
    tolerance,
  });
}

/**
 * Get the default OccupancySensing cluster server options.
 *
 * @param {boolean} occupied - A boolean indicating whether the occupancy is occupied or not. Default is false.
 * @param {number} holdTime - The hold time in seconds. Default is 30.
 * @param {number} holdTimeMin - The minimum hold time in seconds. Default is 1.
 * @param {number} holdTimeMax - The maximum hold time in seconds. Default is 300.
 * @returns {Behavior.Options<MatterbridgeOccupancySensingServer>} - The default options for the OccupancySensing cluster server.
 *
 * @remarks The default value for the occupancy sensor type is PIR.
 * Servers SHALL set these attributes for backward compatibility with clients implementing a cluster revision <= 4 as
 * described in OccupancySensorType and OccupancySensorTypeBitmap Attributes.
 * This replaces the 9 legacy attributes PIROccupiedToUnoccupiedDelay through PhysicalContactUnoccupiedToOccupiedThreshold.
 */
export function getDefaultOccupancySensingClusterServer(occupied = false, holdTime = 30, holdTimeMin = 1, holdTimeMax = 300) {
  return optionsFor(MatterbridgeOccupancySensingServer, {
    occupancy: { occupied },
    occupancySensorType: OccupancySensing.OccupancySensorType.Pir,
    occupancySensorTypeBitmap: { pir: true, ultrasonic: false, physicalContact: false },
    pirOccupiedToUnoccupiedDelay: holdTime,
    pirUnoccupiedToOccupiedDelay: holdTime,
    pirUnoccupiedToOccupiedThreshold: 1,
    holdTime,
    holdTimeLimits: { holdTimeMin, holdTimeMax, holdTimeDefault: holdTime },
  });
}

/**
 * Get the default SoilMeasurement cluster server options.
 *
 * @param {number | null} soilMoistureMeasuredValue - The measured value of the soil moisture in percent. Default is null.
 * @param {MeasurementAccuracy} soilMoistureMeasurementLimits - The measurement limits for the soil moisture measurement. Default is a range of 0% to 100% with an accuracy of 1%.
 * @returns {Behavior.Options<MatterbridgeSoilMeasurementServer>} - The default options for the SoilMeasurement cluster server.
 *
 * @remarks The default value for the soil moisture measurement is null, indicating that the measurement is invalid.
 * The soil moisture measurement limits are set to a range of 0% to 100% with an accuracy of 1%, which is a common configuration for soil moisture sensors.
 */
export function getDefaultSoilMeasurementClusterServer(soilMoistureMeasuredValue: number | null = null, soilMoistureMeasurementLimits?: MeasurementAccuracy) {
  return optionsFor(SoilMeasurementServer, {
    soilMoistureMeasuredValue,
    soilMoistureMeasurementLimits: soilMoistureMeasurementLimits ?? {
      measurementType: MeasurementType.SoilMoisture,
      measured: true,
      minMeasuredValue: 0,
      maxMeasuredValue: 100,
      accuracyRanges: [{ rangeMin: 0, rangeMax: 100, percentMax: 1 }], // Default accuracy range of 1%
    },
  });
}
