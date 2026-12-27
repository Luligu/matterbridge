/**
 * @file packages/core/src/matterNodeHelpers.ts
 * @description This file contains the helper functions of the Matter nodes.
 * @author Luca Liguori
 * @created 2026-10-05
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

/* oxlint-disable complexity */
/* oxlint-disable typescript/restrict-template-expressions */
/* oxlint-disable typescript/no-base-to-string */
/* oxlint-disable typescript/no-unsafe-type-assertion */
/* oxlint-disable typescript/non-nullable-type-assertion-style */

// @matter
import { Lifecycle } from '@matter/general';
import { ServerNode, type SessionsBehavior } from '@matter/node';
import { PowerSourceServer } from '@matter/node/behaviors/power-source';
import { TimeSynchronizationClient } from '@matter/node/behaviors/time-synchronization';
import { DeviceCommissioner, type ExposedFabricInformation } from '@matter/protocol';
import { getClusterNameById } from '@matter/types/cluster';
import { AirQuality } from '@matter/types/clusters/air-quality';
import type { Binding } from '@matter/types/clusters/binding';
import { BridgedDeviceBasicInformation } from '@matter/types/clusters/bridged-device-basic-information';
import { ClosureControl } from '@matter/types/clusters/closure-control';
import { DeviceEnergyManagement } from '@matter/types/clusters/device-energy-management';
import { FanControl } from '@matter/types/clusters/fan-control';
import { FixedLabel } from '@matter/types/clusters/fixed-label';
import { OperationalState } from '@matter/types/clusters/operational-state';
import { PowerSource } from '@matter/types/clusters/power-source';
import { RvcOperationalState } from '@matter/types/clusters/rvc-operational-state';
import { SmokeCoAlarm } from '@matter/types/clusters/smoke-co-alarm';
import { TimeSynchronization } from '@matter/types/clusters/time-synchronization';
import { UserLabel } from '@matter/types/clusters/user-label';
import { ValveConfigurationAndControl } from '@matter/types/clusters/valve-configuration-and-control';
import { type ClusterId, EndpointNumber } from '@matter/types/datatype';
import { ThreeLevelAuto } from '@matter/types/globals';
// @matterbridge
import type { ApiClusters, ApiDevice, ApiMatter, Device, Cluster, SanitizedExposedFabricInformation, SanitizedSession } from '@matterbridge/types';
import { getEnumDescription } from '@matterbridge/utils/enum';
import { isValidArray, isValidNumber, isValidObject } from '@matterbridge/utils/validate';
// Third-party modules
import { type AnsiLogger, stringify } from 'node-ansi-logger';

// matterbridge
import { MATTER_EPOCH_US, MatterbridgeTimeSynchronizationServer } from './behaviors/timeSynchronizationServer.js';
import { MatterbridgeTlsCertificateManagementServer } from './behaviors/tlsCertificateManagementServer.js';
import { MatterbridgeTlsClientManagementServer } from './behaviors/tlsClientManagementServer.js';
import type { MatterbridgeEndpoint } from './matterbridgeEndpoint.js';
import { capitalizeFirstLetter, featuresFor, getAttribute, getSnapshot } from './matterbridgeEndpointHelpers.js';

/** Advertising nodes map: time advertising started keyed by storeId */
const advertisingNodes = new Map<string, number>();

/**
 * Converts an endpoint and its child attributes to the frontend API clusters format.
 *
 * @param {MatterbridgeEndpoint} endpoint The endpoint to convert.
 * @param {AnsiLogger} log The logger for invalid child endpoints.
 * @returns {ApiClusters | undefined} The API clusters, or undefined when required endpoint metadata is missing.
 */
export function toApiClusters(endpoint: MatterbridgeEndpoint, log: AnsiLogger): ApiClusters | undefined {
  if (!endpoint.plugin || !endpoint.maybeNumber || !endpoint.maybeId || !endpoint.deviceName || !endpoint.serialNumber || !endpoint.uniqueId) return undefined;

  const deviceTypes = getSnapshot(endpoint.state.descriptor.deviceTypeList).map((deviceType) => deviceType.deviceType);
  const clusters: Cluster[] = [];
  for (const current of [endpoint, ...endpoint.getChildEndpoints()]) {
    if (!current.maybeId || !current.maybeNumber) {
      log.error(`getApiCluster: no child endpoint found for plugin ${endpoint.plugin} and endpoint number ${endpoint.number}`);
      continue;
    }
    const currentDeviceTypes = current === endpoint ? deviceTypes : getSnapshot(current.state.descriptor.deviceTypeList).map((deviceType) => deviceType.deviceType);
    current.forEachAttribute((clusterName, clusterId, attributeName, attributeId, attributeValue) => {
      if (attributeValue === undefined) return;
      // oxfmt-ignore
      if (clusterName === 'EveHistory' && ['configDataGet', 'configDataSet', 'historyStatus', 'historyEntries', 'historyRequest', 'historySetTime', 'rLoc'].includes(attributeName)) return;
      clusters.push({
        endpoint: current.number.toString(),
        number: current.number,
        id: current === endpoint ? 'main' : current.id,
        deviceTypes: currentDeviceTypes,
        clusterName: capitalizeFirstLetter(clusterName),
        clusterId: '0x' + clusterId.toString(16).padStart(2, '0'),
        attributeName,
        attributeId: '0x' + attributeId.toString(16).padStart(2, '0'),
        attributeValue: typeof attributeValue === 'object' ? stringify(attributeValue) : attributeValue.toString(),
        attributeLocalValue: getSnapshot(attributeValue),
      });
    });
  }
  return {
    plugin: endpoint.plugin,
    deviceName: endpoint.deviceName,
    serialNumber: endpoint.serialNumber,
    uniqueId: endpoint.uniqueId,
    number: endpoint.number,
    id: endpoint.id,
    deviceTypes,
    clusters,
  };
}

/**
 * Converts a MatterbridgeEndpoint to a Device.
 *
 * @param {MatterbridgeEndpoint} device The MatterbridgeEndpoint to convert.
 * @returns {Device} The converted Device.
 */
export function toDevice(device: MatterbridgeEndpoint | Device): Device {
  return {
    // MatterbridgeEndpoint properties
    mode: device.mode,
    plugin: device.plugin,
    configUrl: device.configUrl,
    deviceName: device.deviceName,
    serialNumber: device.serialNumber,
    uniqueId: device.uniqueId,
    vendorId: device.vendorId,
    vendorName: device.vendorName,
    productId: device.productId,
    productName: device.productName,
    productLabel: device.productLabel,
    productUrl: device.productUrl,
    configurationVersion: device.configurationVersion,
    softwareVersion: device.softwareVersion,
    softwareVersionString: device.softwareVersionString,
    hardwareVersion: device.hardwareVersion,
    hardwareVersionString: device.hardwareVersionString,
    tagList: device.tagList,
    originalId: device.originalId,
    name: device.name,
    deviceType: device.deviceType,
    deviceTypes: device.deviceTypes instanceof Map ? Array.from(device.deviceTypes.keys()) : device.deviceTypes,
    // Endpoint properties
    number: device.number,
    id: device.id,
  };
}

/**
 * Converts a ready endpoint with the required metadata to the frontend API device format.
 *
 * @param {MatterbridgeEndpoint} device The endpoint to convert.
 * @param {boolean} [extended] Whether to include extended information.
 * @returns {ApiDevice | undefined} The API device, or undefined when the endpoint is not ready or lacks required metadata.
 */
export function toApiDevice(device: MatterbridgeEndpoint, extended: boolean = false): ApiDevice | undefined {
  if (!device.plugin || !device.deviceType || !device.name || !device.deviceName || !device.serialNumber || !device.uniqueId || !device.lifecycle.isReady) return undefined;
  return {
    plugin: device.plugin,
    type: device.name + ' (0x' + device.deviceType.toString(16).padStart(4, '0') + ')',
    number: device.number,
    id: device.id,
    deviceName: device.deviceName,
    serialNumber: device.serialNumber,
    productUrl: device.productUrl,
    configUrl: device.configUrl,
    uniqueId: device.uniqueId,
    reachable: extended ? getReachability(device) : true,
    powerSource: extended ? getPowerSource(device) : undefined,
    batteryLevel: extended ? getBatteryLevel(device) : undefined,
    matter: extended && device.mode === 'server' && device.serverNode ? getServerNodeData(device.serverNode) : undefined,
    cluster: extended ? getClusterTextFromDevice(device) : '',
  };
}

/**
 * Retrieves the reachable attribute.
 *
 * @param {MatterbridgeEndpoint} device - The MatterbridgeEndpoint object.
 * @returns {boolean} The reachable attribute.
 */
export function getReachability(device: MatterbridgeEndpoint): boolean {
  if (!device.lifecycle.isReady || device.construction.status !== Lifecycle.Status.Active) return false;

  // Normal case of bridged endpoints
  if (device.hasClusterServer(BridgedDeviceBasicInformation.id)) return device.getAttribute(BridgedDeviceBasicInformation, 'reachable') as boolean;
  // Device with server mode
  if (device.mode === 'server' && device.serverNode?.state.basicInformation.reachable !== undefined) return device.serverNode.state.basicInformation.reachable;
  // Device with matter mode, added directly to a server node or accessory plugin in childbridge mode
  const owner = device.ownerOfType(ServerNode.RootEndpoint);
  if (owner?.state.basicInformation.reachable !== undefined) return owner.state.basicInformation.reachable;
  return false;
}

/**
 * Retrieves the power source attribute.
 *
 * @param {MatterbridgeEndpoint} endpoint - The MatterbridgeDevice to retrieve the power source from.
 * @returns {'ac' | 'dc' | 'ok' | 'warning' | 'critical' | undefined} The power source attribute.
 */
export function getPowerSource(endpoint: MatterbridgeEndpoint): 'ac' | 'dc' | 'ok' | 'warning' | 'critical' | undefined {
  if (!endpoint.lifecycle.isReady || endpoint.construction.status !== Lifecycle.Status.Active) return undefined;

  const powerSource = (device: MatterbridgeEndpoint): 'ac' | 'dc' | 'ok' | 'warning' | 'critical' | undefined => {
    const featureMap = featuresFor(device, PowerSource);
    if (featureMap.wired) {
      const wiredCurrentType = device.getAttribute(PowerSource.id, 'wiredCurrentType') as PowerSource.WiredCurrentType;
      return ['ac', 'dc'][wiredCurrentType] as 'ac' | 'dc' | undefined;
    }
    if (featureMap.battery) {
      const batChargeLevel = device.getAttribute(PowerSource.id, 'batChargeLevel') as PowerSource.BatChargeLevel;
      return ['ok', 'warning', 'critical'][batChargeLevel] as 'ok' | 'warning' | 'critical' | undefined;
    }
    return undefined;
  };

  // Root endpoint
  if (endpoint.hasClusterServer(PowerSource.id)) return powerSource(endpoint);
  // Child endpoints
  for (const child of endpoint.getChildEndpoints()) {
    if (child.hasClusterServer(PowerSource.id)) return powerSource(child);
  }
  return undefined;
}

/**
 * Retrieves the battery level attribute.
 *
 * @param {MatterbridgeEndpoint} endpoint - The MatterbridgeDevice to retrieve the battery level from.
 * @returns {number | undefined} The battery level attribute.
 */
export function getBatteryLevel(endpoint: MatterbridgeEndpoint): number | undefined {
  if (!endpoint.lifecycle.isReady || endpoint.construction.status !== Lifecycle.Status.Active) return undefined;

  const batteryLevel = (device: MatterbridgeEndpoint): number | undefined => {
    const featureMap = featuresFor(device, PowerSource);
    if (featureMap.battery) {
      const batChargeLevel = device.getAttribute(PowerSource, 'batPercentRemaining');
      return isValidNumber(batChargeLevel, 0, 200) ? batChargeLevel / 2 : undefined;
    }
    return undefined;
  };

  // Root endpoint
  if (endpoint.hasClusterServer(PowerSource.id)) return batteryLevel(endpoint);
  // Child endpoints
  for (const child of endpoint.getChildEndpoints()) {
    if (child.hasClusterServer(PowerSource.id)) return batteryLevel(child);
  }
  return undefined;
}

/**
 * Retrieves the cluster text description from a given device.
 * The output is a string with the attributes description of the cluster servers in the device to show in the frontend.
 *
 * @param {MatterbridgeEndpoint} device - The MatterbridgeEndpoint to retrieve the cluster text from.
 * @returns {string} The attributes description of the cluster servers in the device.
 */
export function getClusterTextFromDevice(device: MatterbridgeEndpoint): string {
  if (!device.lifecycle.isReady || device.construction.status !== Lifecycle.Status.Active) return '';

  let attributes = '';

  const getUserLabel = (device: MatterbridgeEndpoint): string => {
    const labelList = getAttribute(device, UserLabel, 'labelList') as { label: string; value: string }[];
    if (labelList) {
      const composed = labelList.find((entry) => entry.label === 'composed');
      if (composed) return 'Composed: ' + composed.value;
    }
    return '';
  };

  const getFixedLabel = (device: MatterbridgeEndpoint): string => {
    const labelList = getAttribute(device, FixedLabel, 'labelList') as { label: string; value: string }[];
    if (labelList) {
      const composed = labelList.find((entry) => entry.label === 'composed');
      if (composed) return 'Composed: ' + composed.value;
    }
    return '';
  };

  const getMeasurementText = (value: unknown, scale: number, unit: string): string => {
    if (value === null) return 'unknown';
    if (isValidNumber(value) || typeof value === 'bigint') return `${Number(value) / scale}${unit}`;
    return '';
  };

  const getEnergyText = (value: unknown): string => {
    if (value === null) return 'unknown';
    if (isValidObject(value) && 'energy' in value && (isValidNumber(value.energy) || typeof value.energy === 'bigint')) return `${Number(value.energy) / 1_000_000}kWh`;
    return '';
  };

  const appendMeasurement = (label: string, value: string): void => {
    if (value) attributes += `${label}: ${value} `;
  };

  device.forEachAttribute((clusterName, clusterId, attributeName, attributeId, attributeValue) => {
    // console.log(`${device.deviceName} => Cluster: ${clusterName}-${clusterId} Attribute: ${attributeName}-${attributeId} Value(${typeof attributeValue}): ${attributeValue}`);
    if (typeof attributeValue === 'undefined' || attributeValue === undefined) return;
    const enumValue = typeof attributeValue === 'number' ? attributeValue : undefined;
    if (clusterName === 'descriptor' && attributeName === 'clientList' && isValidArray(attributeValue, 1))
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      attributes += `Client cluster(s): [${(attributeValue as ClusterId[]).map((id) => getClusterNameById(id)).join(', ')}] `;
    if (clusterName === 'binding' && attributeName === 'binding' && isValidArray(attributeValue)) {
      if (attributeValue.length === 0) attributes += `Bound cluster(s): none `;
      else {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        const targets = attributeValue as Binding.Target[];
        const formatted = targets.map((target) => {
          const parts: string[] = [];
          if (target.node !== undefined) parts.push(`node: ${target.node}`);
          if (target.group !== undefined) parts.push(`group: ${target.group}`);
          if (target.endpoint !== undefined) parts.push(`endpoint: ${target.endpoint}`);
          if (target.cluster !== undefined) parts.push(`cluster: ${getClusterNameById(target.cluster)}`);
          if (target.fabricIndex !== undefined) parts.push(`fabricIndex: ${target.fabricIndex}`);
          return `[${parts.join(', ')}]`;
        });
        attributes += `Bound cluster(s): ${formatted.join(' ')} `;
      }
    }
    if (clusterName === 'onOff' && attributeName === 'onOff') attributes += `OnOff: ${attributeValue} `;
    if (clusterName === 'switch' && attributeName === 'currentPosition') attributes += `Position: ${attributeValue} `;
    if (clusterName === 'windowCovering' && attributeName === 'currentPositionLiftPercent100ths' && isValidNumber(attributeValue, 0, 10000))
      attributes += `Cover position: ${attributeValue / 100}% `;
    if (clusterName === 'doorLock' && attributeName === 'lockState') attributes += `State: ${attributeValue === 1 ? 'Locked' : 'Not locked'} `;
    if (clusterName === 'closureControl' && attributeName === 'overallCurrentState' && attributeValue === null)
      attributes += `Position: unknown Latch: unknown Speed: unknown SecureState: unknown `;
    if (clusterName === 'closureControl' && attributeName === 'overallCurrentState' && isValidObject(attributeValue)) {
      const overallCurrentState = attributeValue as ClosureControl.OverallCurrentState;
      attributes += `Position: ${getEnumDescription(ClosureControl.CurrentPosition, overallCurrentState.position, { fallback: 'unknown' })} `;
      if (overallCurrentState.latch !== undefined) attributes += `Latch: ${overallCurrentState.latch} `;
      if (overallCurrentState.speed !== undefined) attributes += `Speed: ${getEnumDescription(ThreeLevelAuto, overallCurrentState.speed)} `;
      attributes += `SecureState: ${overallCurrentState.secureState ?? 'unknown'} `;
    }
    if (clusterName === 'thermostat' && attributeName === 'localTemperature' && isValidNumber(attributeValue)) attributes += `Temperature: ${attributeValue / 100}°C `;
    if (clusterName === 'thermostat' && attributeName === 'occupiedHeatingSetpoint' && isValidNumber(attributeValue)) attributes += `Heat to: ${attributeValue / 100}°C `;
    if (clusterName === 'thermostat' && attributeName === 'occupiedCoolingSetpoint' && isValidNumber(attributeValue)) attributes += `Cool to: ${attributeValue / 100}°C `;

    const modeClusters = new Set(['modeSelect', 'rvcRunMode', 'rvcCleanMode', 'laundryWasherMode', 'ovenMode', 'microwaveOvenMode', 'deviceEnergyManagementMode']);
    if (modeClusters.has(clusterName) && attributeName === 'currentMode') {
      // Read the supportedModes of the same cluster: the attribute iteration order is not guaranteed
      const supportedModes = getAttribute(device, clusterName, 'supportedModes') as { label: string; mode: number }[] | undefined;
      const supportedMode = supportedModes?.find((mode) => mode.mode === attributeValue);
      if (supportedMode) attributes += `Mode: ${supportedMode.label} `;
    }
    if (clusterName === 'operationalState' && attributeName === 'operationalState')
      attributes += `OpState: ${getEnumDescription(OperationalState.OperationalStateEnum, enumValue)} `;
    if (clusterName === 'rvcOperationalState' && attributeName === 'operationalState')
      attributes += `OpState: ${getEnumDescription(RvcOperationalState.OperationalState, enumValue)} `;

    if (clusterName === 'pumpConfigurationAndControl' && attributeName === 'operationMode') attributes += `Mode: ${attributeValue} `;

    if (clusterName === 'valveConfigurationAndControl' && attributeName === 'currentState')
      attributes += `State: ${getEnumDescription(ValveConfigurationAndControl.ValveState, enumValue, { fallback: 'unknown' })} `;

    if (clusterName === 'levelControl' && attributeName === 'currentLevel') attributes += `Level: ${attributeValue} `;

    if (clusterName === 'applicationBasic' && attributeName === 'applicationName') attributes += `App: ${attributeValue} `;

    if (clusterName === 'colorControl' && attributeName === 'colorMode' && isValidNumber(attributeValue, 0, 2)) attributes += `Mode: ${['HS', 'XY', 'CT'][attributeValue]} `;
    if (clusterName === 'colorControl' && getAttribute(device, 'colorControl', 'colorMode') === 0 && attributeName === 'currentHue' && isValidNumber(attributeValue))
      attributes += `Hue: ${Math.round(attributeValue)} `;
    if (clusterName === 'colorControl' && getAttribute(device, 'colorControl', 'colorMode') === 0 && attributeName === 'currentSaturation' && isValidNumber(attributeValue))
      attributes += `Saturation: ${Math.round(attributeValue)} `;
    if (clusterName === 'colorControl' && getAttribute(device, 'colorControl', 'colorMode') === 1 && attributeName === 'currentX' && isValidNumber(attributeValue))
      attributes += `X: ${Math.round(attributeValue / 655.36) / 100} `;
    if (clusterName === 'colorControl' && getAttribute(device, 'colorControl', 'colorMode') === 1 && attributeName === 'currentY' && isValidNumber(attributeValue))
      attributes += `Y: ${Math.round(attributeValue / 655.36) / 100} `;
    if (clusterName === 'colorControl' && getAttribute(device, 'colorControl', 'colorMode') === 2 && attributeName === 'colorTemperatureMireds' && isValidNumber(attributeValue))
      attributes += `ColorTemp: ${Math.round(attributeValue)} `;

    if (clusterName === 'booleanState' && attributeName === 'stateValue') attributes += `Contact: ${attributeValue} `;
    if (clusterName === 'booleanStateConfiguration' && attributeName === 'alarmsActive' && isValidObject(attributeValue))
      attributes += `Active alarms: ${stringify(attributeValue)} `;

    if (clusterName === 'smokeCoAlarm' && attributeName === 'smokeState') attributes += `Smoke: ${getEnumDescription(SmokeCoAlarm.AlarmState, enumValue)} `;
    if (clusterName === 'smokeCoAlarm' && attributeName === 'coState') attributes += `Co: ${getEnumDescription(SmokeCoAlarm.AlarmState, enumValue)} `;

    if (clusterName === 'fanControl' && attributeName === 'fanMode') attributes += `Mode: ${getEnumDescription(FanControl.FanMode, enumValue)} `;
    if (clusterName === 'fanControl' && attributeName === 'percentCurrent') attributes += `Percent: ${attributeValue}% `;
    if (clusterName === 'fanControl' && attributeName === 'speedCurrent') attributes += `Speed: ${attributeValue} `;
    if (clusterName === 'fanControl' && attributeName === 'rockSetting' && isValidObject(attributeValue)) attributes += `Rock: ${stringify(attributeValue)} `;
    if (clusterName === 'fanControl' && attributeName === 'windSetting' && isValidObject(attributeValue)) attributes += `Wind: ${stringify(attributeValue)} `;
    if (clusterName === 'fanControl' && attributeName === 'airflowDirection') attributes += `Direction: ${getEnumDescription(FanControl.AirflowDirection, enumValue)} `;

    if (clusterName === 'hepaFilterMonitoring' && attributeName === 'condition') attributes += `Hepa filter: ${attributeValue}% `;
    if (clusterName === 'activatedCarbonFilterMonitoring' && attributeName === 'condition') attributes += `Carbon filter: ${attributeValue}% `;
    if (clusterName === 'waterTankLevelMonitoring' && attributeName === 'condition') attributes += `Water tank: ${attributeValue}% `;

    if (clusterName === 'temperatureAlarm' && attributeName === 'state' && isValidObject(attributeValue)) attributes += `Temp alarm: ${stringify(attributeValue)} `;

    if (clusterName === 'occupancySensing' && attributeName === 'occupancy' && isValidObject(attributeValue, 1))
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      attributes += `Occupancy: ${(attributeValue as { occupied: boolean }).occupied} `;
    if (clusterName === 'illuminanceMeasurement' && attributeName === 'measuredValue') {
      if (attributeValue === null) attributes += `Illuminance: unknown `;
      else if (isValidNumber(attributeValue)) attributes += `Illuminance: ${Math.round(Math.max(Math.pow(10, attributeValue / 10000), 0))} lx `;
    }
    if (clusterName === 'airQuality' && attributeName === 'airQuality') attributes += `Air quality: ${getEnumDescription(AirQuality.AirQualityEnum, enumValue)} `;
    if (clusterName === 'totalVolatileOrganicCompoundsConcentrationMeasurement' && attributeName === 'measuredValue')
      appendMeasurement('Voc', getMeasurementText(attributeValue, 1, ''));
    if (clusterName === 'pm1ConcentrationMeasurement' && attributeName === 'measuredValue') appendMeasurement('Pm1', getMeasurementText(attributeValue, 1, ''));
    if (clusterName === 'pm25ConcentrationMeasurement' && attributeName === 'measuredValue') appendMeasurement('Pm2.5', getMeasurementText(attributeValue, 1, ''));
    if (clusterName === 'pm10ConcentrationMeasurement' && attributeName === 'measuredValue') appendMeasurement('Pm10', getMeasurementText(attributeValue, 1, ''));
    if (clusterName === 'formaldehydeConcentrationMeasurement' && attributeName === 'measuredValue') appendMeasurement('CH₂O', getMeasurementText(attributeValue, 1, ''));
    if (clusterName === 'temperatureMeasurement' && attributeName === 'measuredValue') appendMeasurement('Temperature', getMeasurementText(attributeValue, 100, ' °C'));
    if (clusterName === 'relativeHumidityMeasurement' && attributeName === 'measuredValue') appendMeasurement('Humidity', getMeasurementText(attributeValue, 100, '%'));
    if (clusterName === 'pressureMeasurement' && attributeName === 'measuredValue') appendMeasurement('Pressure', getMeasurementText(attributeValue, 1, ' hPa'));
    if (clusterName === 'flowMeasurement' && attributeName === 'measuredValue') appendMeasurement('Flow', getMeasurementText(attributeValue, 10, ' m³/h'));
    if (clusterName === 'soilMeasurement' && attributeName === 'soilMoistureMeasuredValue') appendMeasurement('Soil moisture', getMeasurementText(attributeValue, 1, '%'));
    if (clusterName === 'electricalPowerMeasurement' && attributeName === 'voltage') appendMeasurement('Voltage', getMeasurementText(attributeValue, 1_000, 'V'));
    if (clusterName === 'electricalPowerMeasurement' && attributeName === 'activeCurrent') appendMeasurement('Current', getMeasurementText(attributeValue, 1_000, 'A'));
    if (clusterName === 'electricalPowerMeasurement' && attributeName === 'activePower') appendMeasurement('Power', getMeasurementText(attributeValue, 1_000_000, 'kW'));
    if (clusterName === 'electricalPowerMeasurement' && attributeName === 'frequency') appendMeasurement('Frequency', getMeasurementText(attributeValue, 1_000, 'Hz'));
    if (clusterName === 'electricalEnergyMeasurement' && attributeName === 'cumulativeEnergyImported') appendMeasurement('Imported', getEnergyText(attributeValue));
    if (clusterName === 'electricalEnergyMeasurement' && attributeName === 'cumulativeEnergyExported') appendMeasurement('Exported', getEnergyText(attributeValue));
    if (clusterName === 'deviceEnergyManagement' && attributeName === 'esaCanGenerate') attributes += `ESA can generate: ${attributeValue} `;
    if (clusterName === 'deviceEnergyManagement' && attributeName === 'esaState') attributes += `ESA state: ${getEnumDescription(DeviceEnergyManagement.EsaState, enumValue)} `;
    if (clusterName === 'fixedLabel' && attributeName === 'labelList') attributes += `${getFixedLabel(device)} `;
    if (clusterName === 'userLabel' && attributeName === 'labelList') attributes += `${getUserLabel(device)} `;
  });
  // console.log(`${device.deviceName}.forEachAttribute: ${attributes}`);
  return attributes.trimStart().trimEnd();
}

/**
 * Sets the advertising node with the specified store ID and advertise time.
 *
 * @param {string} storeId - The store ID of the advertising node.
 * @param {number} advertiseTime - The advertise time of the node.
 */
export function setAdvertisingNode(storeId: string, advertiseTime: number): void {
  advertisingNodes.set(storeId, advertiseTime);
}

/**
 * Deletes the advertising node with the specified store ID.
 *
 * @param {string} storeId - The store ID of the advertising node to delete.
 */
export function deleteAdvertisingNode(storeId: string): void {
  advertisingNodes.delete(storeId);
}

/**
 * Clears all the advertising nodes.
 */
export function clearAdvertisingNodes(): void {
  advertisingNodes.clear();
}

/**
 * Opens, or restarts, the basic commissioning window of the server node and tracks the node as advertising until the window closes.
 *
 * matter.js closes a window the node opened itself after 48 hours on an uncommissioned node and after 15 minutes on a
 * commissioned node (Matter 1.6.1 Core § 5.4.2.3), and also when the node is commissioned, after 20 failed commissioning
 * attempts, or when an Administrator replaces it. Whatever closes it, the node is no longer tracked as advertising and
 * {@link onClosed} is invoked.
 *
 * @param {ServerNode} serverNode - The server node whose commissioning window to open.
 * @param {() => void} onClosed - Invoked once the window closes, after the node is no longer tracked as advertising.
 * @returns {Promise<void>} A promise that resolves once the window is open.
 */
export async function allowBasicCommissioning(serverNode: ServerNode, onClosed: () => void): Promise<void> {
  await serverNode.env.get(DeviceCommissioner).allowBasicCommissioning({
    onClose: () => {
      deleteAdvertisingNode(serverNode.id);
      onClosed();
    },
  });
  setAdvertisingNode(serverNode.id, Date.now());
}

/**
 * Gets the matter sanitized data of the specified server node.
 *
 * @param {ServerNode} serverNode - The server node to get the data from.
 * @returns {ApiMatter} The sanitized data of the server node.
 */
export function getServerNodeData(serverNode: ServerNode): ApiMatter {
  const advertiseTime = advertisingNodes.get(serverNode.id) ?? 0;
  return {
    id: serverNode.id,
    online: serverNode.lifecycle.isOnline,
    commissioned: serverNode.state.commissioning.commissioned,
    advertising: advertiseTime > 0, // Date.now() - 15 * 60 * 1000,
    advertiseTime,
    windowStatus: serverNode.state.administratorCommissioning.windowStatus,
    qrPairingCode: serverNode.state.commissioning.pairingCodes.qrPairingCode,
    manualPairingCode: serverNode.state.commissioning.pairingCodes.manualPairingCode,
    fabricInformations: sanitizeFabricInformations(Object.values(serverNode.state.commissioning.fabrics)),
    sessionInformations: sanitizeSessionInformation(Object.values(serverNode.state.sessions.sessions)),
    serialNumber: serverNode.state.basicInformation.serialNumber,
  };
}

/**
 * Sanitizes the fabric information by converting bigint properties to strings because `res.json` doesn't support bigint.
 *
 * @param {ExposedFabricInformation[]} fabricInfo - The array of exposed fabric information objects.
 * @returns {SanitizedExposedFabricInformation[]} An array of sanitized exposed fabric information objects.
 */
export function sanitizeFabricInformations(fabricInfo: ExposedFabricInformation[]): SanitizedExposedFabricInformation[] {
  return fabricInfo.map((info): SanitizedExposedFabricInformation => {
    return {
      fabricIndex: info.fabricIndex,
      fabricId: info.fabricId.toString(),
      nodeId: info.nodeId.toString(),
      rootNodeId: info.rootNodeId.toString(),
      rootVendorId: info.rootVendorId,
      rootVendorName: getVendorIdName(info.rootVendorId),
      label: info.label,
    };
  });
}

/**
 * Converts a matter.js session timestamp (milliseconds since the epoch) to an ISO 8601 string.
 *
 * @param {number | undefined} timestamp - The timestamp in milliseconds. Undefined, 0 (session never active) or invalid values are not valid timestamps.
 * @returns {string} The ISO 8601 timestamp, or an empty string if the timestamp is not valid.
 */
function toIsoTimestamp(timestamp: number | undefined): string {
  if (!isValidNumber(timestamp, 1) || Number.isNaN(new Date(timestamp).getTime())) return '';
  return new Date(timestamp).toISOString();
}

/**
 * Sanitizes the session information by converting bigint properties to strings because `res.json` doesn't support bigint.
 *
 * @param {SessionsBehavior.Session[]} sessions - The array of session information objects.
 * @returns {SanitizedSession[]} An array of sanitized session information objects.
 */
export function sanitizeSessionInformation(sessions: SessionsBehavior.Session[]): SanitizedSession[] {
  return sessions
    .filter((session) => session.isPeerActive)
    .map((session): SanitizedSession => {
      return {
        name: session.name,
        nodeId: session.nodeId.toString(),
        peerNodeId: session.peerNodeId.toString(),
        fabric: session.fabric
          ? {
              fabricIndex: session.fabric.fabricIndex,
              fabricId: session.fabric.fabricId.toString(),
              nodeId: session.fabric.nodeId.toString(),
              rootNodeId: session.fabric.rootNodeId.toString(),
              rootVendorId: session.fabric.rootVendorId,
              rootVendorName: getVendorIdName(session.fabric.rootVendorId),
              label: session.fabric.label,
            }
          : undefined,
        isPeerActive: session.isPeerActive,
        lastInteractionTimestamp: toIsoTimestamp(session.lastInteractionTimestamp),
        lastActiveTimestamp: toIsoTimestamp(session.lastActiveTimestamp),
        numberOfActiveSubscriptions: session.numberOfActiveSubscriptions,
      };
    });
}

/**
 * Gets the name of a known vendor id.
 *
 * @param {number | undefined} vendorId - The vendor id.
 * @returns {string} The vendor name in parentheses, '(Unknown vendorId)' if the vendor id is not known, or an empty string if the vendor id is undefined or 0.
 */
export function getVendorIdName(vendorId: number | undefined): string {
  if (!vendorId) return '';
  let vendorName = '(Unknown vendorId)';
  switch (vendorId) {
    case 4937:
      vendorName = '(AppleHome)';
      break;
    case 4996:
      vendorName = '(AppleKeyChain)';
      break;
    case 4362:
      vendorName = '(SmartThings)';
      break;
    case 4939:
      vendorName = '(HomeAssistant)';
      break;
    case 24582:
      vendorName = '(GoogleHome)';
      break;
    case 4631:
      vendorName = '(Alexa)';
      break;
    case 4701:
      vendorName = '(Tuya)';
      break;
    case 4718:
      vendorName = '(Xiaomi)';
      break;
    case 4742:
      vendorName = '(eWeLink)';
      break;
    case 5264:
      vendorName = '(Shelly)';
      break;
    case 5010:
      vendorName = '(Tapo)';
      break;
    case 0x1488:
      vendorName = '(ShortcutLabsFlic)';
      break;
    case 65521: // 0xFFF1
      vendorName = '(MatterTest)';
      break;
    // no default
  }
  return vendorName;
}

/**
 * Truncates a string to a maximum number of UTF-8 bytes without splitting a character.
 * It is used for the device name of the commissionable advertisement: Matter 1.6.1 Core § 4.3.1.9 limits the DN TXT key to 32 bytes,
 * and for the Basic Information strings, whose maximum lengths are in bytes too.
 *
 * @param {string} value - The string to truncate.
 * @param {number} maxBytes - The maximum length in UTF-8 bytes.
 * @returns {string} The string, cut at the last character that fits in maxBytes.
 */
export function truncateUtf8(value: string, maxBytes: number): string {
  let bytes = 0;
  let result = '';
  for (const character of value) {
    bytes += Buffer.byteLength(character);
    if (bytes > maxBytes) break;
    result += character;
  }
  return result;
}

/**
 * Returns the Root Node endpoint type of a server node that hosts camera device types (`--root-camera` or
 * `MATTERBRIDGE_CHIP_TEST`): the Root Node with the Power Source, Time Synchronization client and server, TLS
 * Certificate Management and TLS Client Management clusters.
 *
 * Matter 1.6.1 Device Library § 2.1: Camera, Floodlight Camera and Video Doorbell (through their Camera), Intercom, Audio Doorbell and
 * Snapshot Camera assert PowerSourceCond, TimeSync*Cond, TLSCertificatesCond and TLSClientCond on the Root Node. These
 * clusters have Node scope: each "SHALL NOT be present on any other Endpoint of any Node" than the root node endpoint
 * (Matter 1.6.1 Core § 11.17, § 14.4, § 14.5), so a bridge exposing any of these device types needs them on its own Root Node.
 *
 * @returns {ServerNode.RootEndpoint} The Root Node endpoint type with the camera-required clusters.
 */
export function rootCameraEndpoint(): ServerNode.RootEndpoint {
  return ServerNode.RootEndpoint.with(
    PowerSourceServer.with(PowerSource.Feature.Wired),
    MatterbridgeTimeSynchronizationServer,
    MatterbridgeTlsCertificateManagementServer,
    MatterbridgeTlsClientManagementServer,
  ).withClientClusters(TimeSynchronizationClient);
}

/**
 * Returns the initial state of the four cluster servers added by {@link rootCameraEndpoint}, to spread into the
 * `ServerNode.create()` options.
 *
 * @returns {ReturnType<typeof rootCameraOptions>} The initial state of the Power Source, Time Synchronization, TLS Certificate Management and TLS Client Management cluster servers.
 */
// oxlint-disable-next-line typescript/explicit-module-boundary-types, typescript/explicit-function-return-type -- the options are inferred and checked by ServerNode.create()
export function rootCameraOptions() {
  return {
    powerSource: {
      status: PowerSource.PowerSourceStatus.Active,
      order: 0,
      description: 'AC Power',
      // Matter 1.6.1 Core § 11.7.7.32: an empty EndpointList means the source powers the entire node. On a bridge the root power
      // source only powers the root endpoint: the bridged endpoints have their own (or an unknown) power source.
      endpointList: [EndpointNumber(0)],
      wiredCurrentType: PowerSource.WiredCurrentType.Ac,
    },
    // Matter 1.6.1 Core § 11.17: the TimeSyncClient, NTPClient and TimeZone features are required by a Camera; the clock is the host clock.
    timeSynchronization: {
      utcTime: null,
      granularity: TimeSynchronization.Granularity.NoTimeGranularity,
      timeSource: TimeSynchronization.TimeSource.None,
      trustedTimeSource: null,
      defaultNtp: null,
      supportsDnsResolve: false,
      // Matter 1.6.1 Core § 11.17.8.6: TimeZone "SHALL have at least one entry.", UTC by default. The epoch-us ValidAt 0 is the
      // Matter epoch, kept by matter.js as Unix microseconds.
      timeZone: [{ offset: 0, validAt: MATTER_EPOCH_US }],
      dstOffset: [],
      localTime: null,
      timeZoneDatabase: TimeSynchronization.TimeZoneDatabase.None,
      // Matter 1.6.1 Core § 11.17.8.11: TimeZoneListMaxSize is 1 or 2, the second entry handling a scheduled time zone change.
      timeZoneListMaxSize: 2,
      dstOffsetListMaxSize: 2,
    },
    // Matter 1.6.1 Core § 14.4.5: MaxRootCertificates is 5 to 254 and MaxClientCertificates is 2 to 254, per fabric.
    tlsCertificateManagement: {
      maxRootCertificates: 5,
      provisionedRootCertificates: [],
      maxClientCertificates: 5,
      provisionedClientCertificates: [],
    },
    // Matter 1.6.1 Core § 14.5.6.1: MaxProvisioned is 5 to 254, per fabric.
    tlsClientManagement: {
      maxProvisioned: 5,
      provisionedEndpoints: [],
    },
  };
}
