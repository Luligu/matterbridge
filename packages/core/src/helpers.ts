/**
 * @file packages/core/src/helpers.ts
 * @description This file contains the helpers functions of Matterbridge.
 * @author Luca Liguori
 * @created 2025-05-12
 * @version 1.0.0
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

// Node.js modules
import fs from 'node:fs';
import path from 'node:path';

// @matter module
import { Endpoint } from '@matter/node';
import { BindingServer } from '@matter/node/behaviors/binding';
import { BridgedDeviceBasicInformationServer } from '@matter/node/behaviors/bridged-device-basic-information';
import { DescriptorServer } from '@matter/node/behaviors/descriptor';
import { OnOffBaseServer, OnOffServer } from '@matter/node/behaviors/on-off';
import { MountedOnOffControlDevice } from '@matter/node/devices/mounted-on-off-control';
import { OnOffLightDevice } from '@matter/node/devices/on-off-light';
import { OnOffLightSwitchDevice } from '@matter/node/devices/on-off-light-switch';
import { OnOffPlugInUnitDevice } from '@matter/node/devices/on-off-plug-in-unit';
import type { AggregatorEndpoint } from '@matter/node/endpoints/aggregator';
import { VendorId } from '@matter/types/datatype';
import { logModuleLoaded } from '@matterbridge/utils/loader';

// matterbridge
import type { Matterbridge } from './matterbridge.js';
import { truncateUtf8 } from './matterNodeHelpers.js';

logModuleLoaded('MatterbridgeHelpers');

/**
 * Adds a virtual device to the provided endpoint, sets up an event listener for device state changes,
 * and ensures the device is initialized in the off state.
 *
 * @param {Endpoint<AggregatorEndpoint>} aggregatorEndpoint - The aggragator endpoint to which the virtual device will be added.
 * @param {string} name - The name of the virtual device. Spaces in the name are removed to form the device ID.
 * @param {'light' | 'outlet' | 'switch' | 'mounted_switch'} type - The type of the virtual device. Can be 'light', 'outlet', 'switch', or 'mounted_switch'.
 * @param {() => Promise<void>} callback - A callback function that gets executed when the device's on/off state changes to true.
 * @returns {Promise<Endpoint>} A promise that resolves with the created virtual device.
 * @remarks The virtual device is created as an instance of `Endpoint` with the `OnOffPlugInUnitDevice` device type.
 * The onOff state always reverts to false when the device is turned on.
 */
export async function addVirtualDevice(
  aggregatorEndpoint: Endpoint<AggregatorEndpoint>,
  name: string,
  type: 'light' | 'outlet' | 'switch' | 'mounted_switch',
  callback: () => Promise<void>,
): Promise<Endpoint> {
  // Create a new virtual device by instantiating `Endpoint` with device information.
  // The device ID is created by replacing all spaces in the name with an empty string.
  // The node label of the bridged device basic information is set to the given name.
  let deviceType;
  // oxlint-disable-next-line default-case
  switch (type) {
    case 'light':
      deviceType = OnOffLightDevice.with(BridgedDeviceBasicInformationServer);
      break;
    case 'outlet':
      deviceType = OnOffPlugInUnitDevice.with(BridgedDeviceBasicInformationServer);
      break;
    case 'switch':
      // OnOff server cluster is extraneous for this device type but needed for Apple Home to show a switch.
      deviceType = OnOffLightSwitchDevice.with(BridgedDeviceBasicInformationServer, OnOffServer.with(), BindingServer);
      break;
    case 'mounted_switch':
      deviceType = MountedOnOffControlDevice.with(BridgedDeviceBasicInformationServer);
      break;
  }
  const device = new Endpoint(deviceType, {
    id: name.replaceAll(' ', '') + ':' + type,
    bridgedDeviceBasicInformation: {
      vendorId: VendorId(0xfff1),
      vendorName: 'Matterbridge',
      productName: 'Matterbridge Virtual Device',
      nodeLabel: truncateUtf8(name, 32),
      softwareVersion: 20000,
      softwareVersionString: '2.0.0',
    },
    onOff: { onOff: false },
  });

  // Set up an event listener for when the `onOff` state changes.
  device.events.onOff.onOff$Changed.on((value) => {
    // If the `onOff` state becomes true, turn off the virtual device and execute the callback.
    if (value) {
      void callback().catch(
        /* v8 ignore next */ () => {
          // Noop
        },
      );
      void device.setStateOf(OnOffServer, { onOff: false }).catch(
        /* v8 ignore next */ () => {
          // Noop
        },
      );
    }
  });

  // Add the created device to the given endpoint.
  await aggregatorEndpoint.add(device);
  await device.construction.ready;

  // Add the OnOffPlugInUnit to MountedOnOffControlDevice (Matter 1.4.2 specs added this (new case of superset) for legacy controllers to recognize the mounted switch).
  if (type === 'mounted_switch') {
    await device.act(async (agent) => {
      const descriptor = await agent.load(DescriptorServer);
      descriptor.addDeviceTypes('OnOffPlugInUnit');
    });
  }

  // Initially set the state of the virtual device's `OnOffBaseServer` to false (off).
  await device.setStateOf(OnOffBaseServer, { onOff: false });

  return device;
}

/**
 * Creates and add the virtual devices to the aggregator.
 *
 * @param {Matterbridge} matterbridge - The Matterbridge instance.
 * @param {Endpoint<AggregatorEndpoint>} aggregatorEndpoint - The aggregator node to add the virtual devices to.
 * @returns {Promise<void>} A promise that resolves when the virtual devices are added.
 */
export async function addVirtualDevices(matterbridge: Matterbridge, aggregatorEndpoint: Endpoint<AggregatorEndpoint>): Promise<void> {
  if (matterbridge.virtualMode !== 'disabled' && matterbridge.bridgeMode === 'bridge' && aggregatorEndpoint) {
    matterbridge.log.notice(`Creating virtual devices for Matterbridge server node...`);
    await addVirtualDevice(aggregatorEndpoint, 'Restart Matterbridge', matterbridge.virtualMode, async () => {
      if (matterbridge.restartMode === 'none') await matterbridge.restartProcess();
      else await matterbridge.shutdownProcess();
    });
    await addVirtualDevice(aggregatorEndpoint, 'Update Matterbridge', matterbridge.virtualMode, async () => {
      await matterbridge.updateProcess();
    });
  }
}

/**
 * Checks if the given directory is the matterbridge package root directory.
 *
 * @param {string} directory - The directory to check.
 * @returns {Promise<boolean>} True when the directory contains a package.json with the name `matterbridge`, false otherwise.
 */
async function isMatterbridgePackageDirectory(directory: string): Promise<boolean> {
  try {
    const packageJson = JSON.parse(await fs.promises.readFile(path.join(directory, 'package.json'), 'utf8'));
    return packageJson?.name === 'matterbridge';
  } catch {
    return false; // Not a directory, no package.json or invalid json.
  }
}

/**
 * Resolves the matterbridge root directory (the directory that contains the matterbridge package.json and the apps/frontend directory)
 * starting from the directory of the running @matterbridge/core module.
 *
 * The install layout is probed on the file system instead of being guessed from the runtime or from a fixed number of parent levels,
 * since the layout depends on the package manager and not on the runtime that starts the cli:
 *
 * - development and test: `<root>/packages/core/{src,dist}`;
 * - bundled core: `<root>/dist`;
 * - nested layout (npm global without hoisting): `<root>/node_modules/@matterbridge/core/dist`;
 * - flat layout (bun global, hoisted npm/bun local install): `<prefix>/node_modules/@matterbridge/core/dist` with the matterbridge package in `<prefix>/node_modules/matterbridge`.
 *
 * @param {string} currentFileDirectory - The directory of the running @matterbridge/core module.
 * @param {number} [maxLevels] - The maximum number of parent directories to probe. Defaults to 10.
 * @returns {Promise<string | undefined>} The matterbridge root directory, or undefined when it cannot be determined.
 */
export async function resolveRootDirectory(currentFileDirectory: string, maxLevels = 10): Promise<string | undefined> {
  let directory = currentFileDirectory;
  for (let level = 0; level < maxLevels; level++) {
    // The directory itself is the matterbridge package: development, test, bundled core and nested layout.
    if (await isMatterbridgePackageDirectory(directory)) return directory;
    // The directory contains the matterbridge package in its node_modules: flat layout.
    const nodeModulesDirectory = path.join(directory, 'node_modules', 'matterbridge');
    if (await isMatterbridgePackageDirectory(nodeModulesDirectory)) return nodeModulesDirectory;
    const parentDirectory = path.dirname(directory);
    if (parentDirectory === directory) break; // Reached the file system root.
    directory = parentDirectory;
  }
  return undefined;
}
