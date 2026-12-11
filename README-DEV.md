# <img src="https://matterbridge.io/assets/matterbridge.svg" alt="Matterbridge Logo" width="64px" height="64px">&nbsp;&nbsp;&nbsp;Matterbridge development

[![npm version](https://img.shields.io/npm/v/matterbridge.svg)](https://www.npmjs.com/package/matterbridge)
[![npm downloads](https://img.shields.io/endpoint?url=https://gist.githubusercontent.com/Luligu/b21088ab9c9f2b119b42c33f0fef218d/raw/npm.json)](https://www.npmjs.com/package/matterbridge)
[![Docker Version](https://img.shields.io/docker/v/luligu/matterbridge/latest?label=docker%20version)](https://hub.docker.com/r/luligu/matterbridge)
[![Docker Pulls](https://img.shields.io/endpoint?url=https://gist.githubusercontent.com/Luligu/b21088ab9c9f2b119b42c33f0fef218d/raw/docker.json)](https://hub.docker.com/r/luligu/matterbridge)
![Node.js CI](https://github.com/Luligu/matterbridge/actions/workflows/build.yml/badge.svg)
![CodeQL](https://github.com/Luligu/matterbridge/actions/workflows/codeql.yml/badge.svg)
[![Codecov](https://codecov.io/gh/Luligu/matterbridge/branch/main/graph/badge.svg)](https://codecov.io/gh/Luligu/matterbridge)
[![tested with Vitest](https://img.shields.io/badge/tested_with-Vitest-6E9F18.svg?logo=vitest&logoColor=white)](https://vitest.dev)
[![styled with Oxc](https://img.shields.io/badge/styled_with-Oxc-9BE4E0.svg?logo=oxc&logoColor=white)](https://oxc.rs/docs/guide/usage/formatter.html)
[![linted with Oxc](https://img.shields.io/badge/linted_with-Oxc-9BE4E0.svg?logo=oxc&logoColor=white)](https://oxc.rs/docs/guide/usage/linter.html)
[![TypeScript Native](https://img.shields.io/badge/TypeScript_Native-3178C6?logo=typescript&logoColor=white)](https://github.com/microsoft/typescript-go)
[![ESM](https://img.shields.io/badge/ESM-Node.js-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![ESM](https://img.shields.io/badge/ESM-Bun-000000?logo=bun&logoColor=white)](https://bun.com)
[![matterbridge.io](https://img.shields.io/badge/matterbridge.io-online-brightgreen)](https://matterbridge.io)

[![powered by](https://img.shields.io/badge/powered%20by-matter--history-blue)](https://www.npmjs.com/package/matter-history)
[![powered by](https://img.shields.io/badge/powered%20by-node--ansi--logger-blue)](https://www.npmjs.com/package/node-ansi-logger)
[![powered by](https://img.shields.io/badge/powered%20by-node--persist--manager-blue)](https://www.npmjs.com/package/node-persist-manager)

---

# Development

## How to create your plugin

The easiest way is to clone the [Matterbridge Plugin Template](https://github.com/Luligu/matterbridge-plugin-template) that has **Dev Container support for instant development environment** and all tools and extensions (like Node.js, npm, TypeScript Native, Vitest, and the shared Matterbridge Oxc/oxlint/oxfmt configs) already loaded and configured.

After you clone it locally, change the name (keep always matterbridge- at the beginning of the name), version, description, author, homepage, repository, bugs and funding in the package.json.

It is also possible to add two custom properties to the package.json: **help** and **changelog** with a url that will be used in the frontend instead of the default (/blob/main/README and /blob/main/CHANGELOG).

Add your plugin logic in module.ts.

The Matterbridge Plugin Template has already configured Vitest test suites (with 100% coverage) that you can expand while you add your own plugin logic.

It also has a workflow configured to run on push and pull request that builds, lints and tests the plugin on Node.js 22, 24 and 26 with Ubuntu, macOS and Windows.

## Matterbridge Dev Container

Using a Dev Container provides a fully isolated, reproducible, and pre-configured development environment. This ensures that all contributors have the same tools, extensions, and dependencies, eliminating "works on my machine" issues. It also makes onboarding new developers fast and hassle-free, as everything needed is set up automatically.

For improved efficiency, the setup uses named Docker volumes for `.cache` and `node_modules`. This means dependencies are installed only once and persist across container rebuilds, making installs and rebuilds much faster than with bind mounts or ephemeral volumes.

To start the Dev Container, simply open the project folder in [Visual Studio Code](https://code.visualstudio.com/) and, if prompted, click "Reopen in Container". Alternatively, use the Command Palette (`Ctrl+Shift+P` or `Cmd+Shift+P`), search for "Dev Containers: Reopen in Container", and select it. VS Code will automatically build and start the containerized environment for you.

> **Note:** The first time you use the Dev Container, it may take a while to download all the required Docker images and set up the environment. Subsequent starts will be as fast as opening the local folder.

## Matterbridge Plugin Dev Container

Using a Dev Container provides a fully isolated, reproducible, and pre-configured development environment. This ensures that all contributors have the same tools, extensions, and dependencies, eliminating "works on my machine" issues. It also makes onboarding new developers fast and hassle-free, as everything needed is set up automatically.

For improved efficiency, the setup uses named Docker volumes for `matterbridge`, `.cache` and `node_modules`. This means that the dev of matterbridge and the plugin dependencies are installed only once and persist across container rebuilds, making installs and rebuilds much faster than with bind mounts or ephemeral volumes. The plugin is automatically added to Matterbridge instance installed inside the dev container.

To start the Dev Container, simply open the project folder in [Visual Studio Code](https://code.visualstudio.com/) and, if prompted, click "Reopen in Container". Alternatively, use the Command Palette (`Ctrl+Shift+P` or `Cmd+Shift+P`), search for "Dev Containers: Reopen in Container", and select it. VS Code will automatically build and start the containerized environment for you.

> **Note:** The first time you use the Dev Container, it may take a while to download all the required Docker images and set up the environment. Subsequent starts will be as fast as opening the local folder.

## How to pair matterbridge in Dev Containers

Dev containers have networking limitations depending on the host OS and Docker setup.

### • Docker Desktop on Windows or macOS:

- Runs inside a VM
- Host networking mode is NOT available
- Use the **Matterbridge Plugin Dev Container** system (https://matterbridge.io/reflector/MatterbridgeDevContainer.html) for development and testing. It provides an environment similar to the native Linux setup with the following features:

  ✅ You can use your desktop or laptop for development running on your favorite OS

  ✅ There is no need to SSH to other hosts

  ✅ You can pair with the Home Assistant instance running via Docker Compose on the same host

  ✅ mDNS works normally inside the containers

  ✅ Remote and local network access (cloud services, internet APIs) work normally

  ✅ Matterbridge and plugins work normally

  ✅ Matterbridge frontend works normally

- Use the **Matterbridge mDNS Reflector** with the **Matterbridge Plugin Dev Container** system (https://matterbridge.io/reflector/Reflector.html) if you want to pair with a controller on the local network with the following features:

  ✅ You can use your desktop or laptop for development running on your favorite OS

  ✅ There is no need to SSH to other hosts

  ✅ You can pair with the Home Assistant instance running via Docker Compose on the same host (in this system you will also see all the devices on your lan)

  ✅ You can pair with a controller running on the local network using the mDNS reflector

  ✅ mDNS, remote and local network access (cloud services, internet APIs) work normally

  ✅ Matterbridge and plugins work normally

  ✅ Matterbridge frontend works normally

### • Native Linux or WSL 2 with Docker Engine CLI integration:

- ✅ Host networking IS available (with --network=host)

- ✅ Full local network access is supported

- ✅ Matterbridge and plugins work correctly, including pairing

- ✅ Matterbridge frontend works normally

## CHIP conformance tests

Matterbridge is validated against the Matter CHIP certification test suite (both the Python test scripts and
the YAML certification tests used by the CSA's own CI), running weekly and on demand via
[`chip-tests.yml`](.github/workflows/chip-tests.yml) — see the badge at the top of the [README](README.md).
The full harness is composed of 368 tests and the latest run's
pass/fail summary is available here [`chipTestsSummary.log`](latestChipTestsSummary.log).

## Copilot instructions

| File                                                                      | Notes                                                                                                |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `.github/copilot-instructions.md`                                         | Main project instructions — always loaded                                                            |
| `.github/instructions/chip-tests/matterbridge-chip-tests.instructions.md` | CHIP conformance test harness — scoped to CHIP test files                                            |
| `.github/instructions/matterbridge/matterbridge.instructions.md`          | Matterbridge endpoint guide — dedicated Copilot instruction file                                     |
| `.github/instructions/plugin-frontend/plugin-frontend.instructions.md`    | Plugin frontend SPA and custom REST API guide — scoped to frontend and plugin code                   |
| `.github/instructions/testing/testing.instructions.md`                    | Testing standards — scoped to `**/*.test.ts`                                                         |
| `.github/skills/chip-tool/SKILL.md`                                       | Pair Matterbridge and run commands with CHIP Tool — agent skill, `/chip-tool`                        |
| `.github/skills/verify-agent-context/SKILL.md`                            | Verify the agent instructions, rules and skills are loaded — agent skill, `/verify-agent-context`    |
| `.github/skills/matterjs-pr-workflow/SKILL.md`                            | Open a PR against matter.js from the local fork — agent skill, `/matterjs-pr-workflow`               |
| `.github/skills/post-publish-check/SKILL.md`                              | Check the published Docker images after a release — agent skill, `/post-publish-check`               |
| `.github/skills/verify-npm-alignment/SKILL.md`                            | Verify the npm `latest` and `dev` tag alignment — agent skill, `/verify-npm-alignment`               |
| `.github/skills/verify-server-endpoint-context/SKILL.md`                  | Verify server endpoint context and forwarding order — agent skill, `/verify-server-endpoint-context` |
| `.github/skills/verify-version-alignment/SKILL.md`                        | Verify the version alignment across the repo — agent skill, `/verify-version-alignment`              |

## Claude instructions

| File                                                               | Notes                                                                                                |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `CLAUDE.md`                                                        | Main project instructions — always loaded                                                            |
| `.claude/rules/chip-tests/matterbridge-chip-tests.instructions.md` | CHIP conformance test harness — scoped to CHIP test files                                            |
| `.claude/rules/matterbridge/matterbridge.instructions.md`          | Matterbridge endpoint guide — loaded for all contexts                                                |
| `.claude/rules/plugin-frontend/plugin-frontend.instructions.md`    | Plugin frontend SPA and custom REST API guide — scoped to frontend and plugin code                   |
| `.claude/rules/testing/testing.instructions.md`                    | Testing standards — scoped to `**/*.test.ts`                                                         |
| `.claude/skills/chip-tool/SKILL.md`                                | Pair Matterbridge and run commands with CHIP Tool — agent skill, `/chip-tool`                        |
| `.claude/skills/verify-agent-context/SKILL.md`                     | Verify the agent instructions, rules and skills are loaded — agent skill, `/verify-agent-context`    |
| `.claude/skills/matterjs-pr-workflow/SKILL.md`                     | Open a PR against matter.js from the local fork — agent skill, `/matterjs-pr-workflow`               |
| `.claude/skills/post-publish-check/SKILL.md`                       | Check the published Docker images after a release — agent skill, `/post-publish-check`               |
| `.claude/skills/verify-npm-alignment/SKILL.md`                     | Verify the npm `latest` and `dev` tag alignment — agent skill, `/verify-npm-alignment`               |
| `.claude/skills/verify-server-endpoint-context/SKILL.md`           | Verify server endpoint context and forwarding order — agent skill, `/verify-server-endpoint-context` |
| `.claude/skills/verify-version-alignment/SKILL.md`                 | Verify the version alignment across the repo — agent skill, `/verify-version-alignment`              |

## Codex/Agents instructions

| File                                                     | Notes                                                      |
| -------------------------------------------------------- | ---------------------------------------------------------- |
| `AGENTS.md`                                              | Main project instructions                                  |
| `.agents/rules/matterbridge-chip-tests.instructions.md`  | CHIP conformance test harness                              |
| `.agents/rules/matterbridge.instructions.md`             | Matterbridge endpoint guide                                |
| `.agents/rules/plugin-frontend.instructions.md`          | Plugin frontend SPA and custom REST API guide              |
| `.agents/rules/testing.instructions.md`                  | Testing and validation expectations                        |
| `.agents/skills/chip-tool/SKILL.md`                      | Pair Matterbridge and run commands with CHIP Tool          |
| `.agents/skills/verify-agent-context/SKILL.md`           | Verify the agent instructions, rules and skills are loaded |
| `.agents/skills/matterjs-pr-workflow/SKILL.md`           | Open a PR against matter.js from the local fork            |
| `.agents/skills/post-publish-check/SKILL.md`             | Check the published Docker images after a release          |
| `.agents/skills/verify-npm-alignment/SKILL.md`           | Verify the npm `latest` and `dev` tag alignment            |
| `.agents/skills/verify-server-endpoint-context/SKILL.md` | Verify server endpoint context and forwarding order        |
| `.agents/skills/verify-version-alignment/SKILL.md`       | Verify the version alignment across the repo               |
| `.codex/config.toml`                                     | Codex project permissions, approvals, and profile          |
| `.codex/rules/default.rules`                             | Codex command allow, prompt, and deny rules                |

## Gemini instructions

| File                                                     | Notes                                                                                                |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `GEMINI.md`                                              | Main project instructions — always loaded                                                            |
| `.antigravity/settings.json`                             | Antigravity permissions and settings                                                                 |
| `.agents/rules/matterbridge-chip-tests.instructions.md`  | CHIP conformance test harness — read on demand                                                       |
| `.agents/rules/matterbridge.instructions.md`             | Matterbridge endpoint guide — read on demand                                                         |
| `.agents/rules/plugin-frontend.instructions.md`          | Plugin frontend SPA and custom REST API guide — read on demand                                       |
| `.agents/rules/testing.instructions.md`                  | Testing standards — read on demand                                                                   |
| `.agents/skills/chip-tool/SKILL.md`                      | Pair Matterbridge and run commands with CHIP Tool — agent skill, `/chip-tool`                        |
| `.agents/skills/verify-agent-context/SKILL.md`           | Verify the agent instructions, rules and skills are loaded — agent skill, `/verify-agent-context`    |
| `.agents/skills/matterjs-pr-workflow/SKILL.md`           | Open a PR against matter.js from the local fork — agent skill, `/matterjs-pr-workflow`               |
| `.agents/skills/post-publish-check/SKILL.md`             | Check the published Docker images after a release — agent skill, `/post-publish-check`               |
| `.agents/skills/verify-npm-alignment/SKILL.md`           | Verify the npm `latest` and `dev` tag alignment — agent skill, `/verify-npm-alignment`               |
| `.agents/skills/verify-server-endpoint-context/SKILL.md` | Verify server endpoint context and forwarding order — agent skill, `/verify-server-endpoint-context` |
| `.agents/skills/verify-version-alignment/SKILL.md`       | Verify the version alignment across the repo — agent skill, `/verify-version-alignment`              |

## Guidelines on imports/exports

Matterbridge exports from:

**"matterbridge"**

- Matterbridge related classes needed in a plugin.

**"matterbridge/devices"**

- All single device classes like the Rvc, LaundryWasher, etc...

**"matterbridge/devices/camera"**

- All the Chapter 16 Camera device classes like the Camera, VideoDoorbell, etc... They are exported from a separate
  path to keep the WebRTC stack (werift) off the import path of "matterbridge/devices".

**"matterbridge/clusters"**

- All clusters not present in matter.js or modified. It can be empty.

**"matterbridge/behaviors"**

- All matterbridge behaviors.

**"matterbridge/utils"**

- All general utils and colorUtils functions.

**"matterbridge/logger"**

- AnsiLogger class.

**"matterbridge/storage"**

- NodeStorageManager and NodeStorage classes.

**"matterbridge/dgram"**

- UDP/datagram helpers exported by Matterbridge.

**"matterbridge/test-utils"**

- Common test utilities shared by all test runners.

**"matterbridge/test-utils/matter"**

- Common Matter test helpers shared by all test runners.

**"matterbridge/test-utils/jest"**

- Jest-specific test utilities and Matter test helpers.

**"matterbridge/test-utils/jest/setup"**

- Jest setup helpers and spies only, without matter.js.

**"matterbridge/test-utils/jest/matter"**

- Jest Matter test environment helpers.

**"matterbridge/test-utils/vitest"**

- Vitest-specific test utilities and Matter test helpers.

**"matterbridge/test-utils/vitest/setup"**

- Vitest setup helpers and spies only, without matter.js.

**"matterbridge/test-utils/vitest/matter"**

- Vitest Matter test environment helpers.

**"matterbridge/test-utils/buntest"**

- Bun test-specific utilities and Matter test helpers.

**"matterbridge/test-utils/buntest/setup"**

- Bun test setup helpers and spies only, without matter.js.

**"matterbridge/test-utils/buntest/matter"**

- Bun test Matter test environment helpers.

**"matterbridge/matter"**

- All relevant matter.js exports.

**"matterbridge/matter/behaviors"**

- All matter.js behaviors.

**"matterbridge/matter/clusters"**

- All matter.js clusters.

**"matterbridge/matter/devices"**

- All matter.js devices.

**"matterbridge/matter/endpoints"**

- All matter.js endpoints.

**"matterbridge/matter/model"**

- All matter.js model package.

**"matterbridge/matter/types"**

- All matter.js cluster types.

### \***\*\*\*\*\*** WARNING \***\*\*\*\*\***

A plugin must never install or import from `@matter` or `@project-chip` directly (neither as a dependency, devDependency, nor peerDependency), as this leads to a second instance of `matter.js`, causing instability and unpredictable errors such as "The only instance is Endpoint".

Additionally, when Matterbridge updates the `matter.js` version, it should be consistent across all plugins.

### \***\*\*\*\*\*** WARNING \***\*\*\*\*\***

A plugin must never declare Matterbridge as a dependency, devDependency, or peerDependency.

For local development only, Matterbridge may be linked to the plugin with `npm link matterbridge`. At runtime the plugin is loaded directly from the running Matterbridge instance.

```json
{
  "scripts": {
    "dev:link": "npm link matterbridge"
  }
}
```

If you don't use Dev Container from the Matterbridge Plugin Template, on the host you use for the development of your plugin, you need to clone matterbridge, build it locally and link it globally (npm link from the matterbridge package root).

```bash
git clone --depth 1 --single-branch --no-tags https://github.com/Luligu/matterbridge.git
cd matterbridge
npm install --no-fund --no-audit
npm run build
npm run buildFrontend
npm link --no-fund --no-audit
```

If you want to develop a plugin using the dev branch of matterbridge (I suggest you do it).

```bash
git clone --depth 1 --single-branch --no-tags -b dev https://github.com/Luligu/matterbridge.git
cd matterbridge
npm install --no-fund --no-audit
npm run build
npm run buildFrontend
npm link --no-fund --no-audit
```

Always keep your local instance of matterbridge up to date.

### \***\*\*\*\*\*** WARNING \***\*\*\*\*\***

Some error messages are logged on start when a plugin has invalid imports or configuration and the plugin will be disabled to prevent instability and crashes.

## How to install and register a plugin for development (from github)

To install i.e. https://github.com/Luligu/matterbridge-example-accessory-platform

On windows:

```powershell
cd $HOME\Matterbridge
```

On linux or macOS:

```bash
cd ~/Matterbridge
```

then clone the plugin

```bash
git clone --depth 1 --single-branch --no-tags https://github.com/Luligu/matterbridge-example-accessory-platform
cd matterbridge-example-accessory-platform
npm install --no-fund --no-audit
npm link matterbridge
npm run build
```

then add the plugin to Matterbridge

```bash
matterbridge -add .
```

## MatterbridgeDynamicPlatform and MatterbridgeAccessoryPlatform api

**public name: string**

The plugin name.

**public type: string**

The plugin platform type.

**public config: object**

The plugin config (loaded before the platform constructor is called and saved after onShutdown() is called).
Here you can store your plugin configuration (see matterbridge-zigbee2mqtt for example)

**constructor(matterbridge: PlatformMatterbridge, log: AnsiLogger, config: PlatformConfig)**

The contructor is called when is plugin is loaded.

**async onStart(reason?: string)**

The method onStart() is where you have to create your MatterbridgeEndpoint and add all needed clusters.

After add the command handlers and subscribe to the attributes when needed.

The MatterbridgeEndpoint class has the create cluster methods already done and all command handlers needed (see plugin examples).

The method is called when Matterbridge load the plugin.

**async onConfigure()**

The method onConfigure() is where you can configure your matter device.

The method is called when the server node the platform belongs to is online.

Since the persistent attributes are loaded from the storage when the server node goes online, you may need to set them in onConfigure().

**async onShutdown(reason?: string)**

The method onShutdown() is where you have to stop your platform and cleanup all the used resources.

The method is called when Matterbridge is shutting down or when the plugin is disabled.

Since the frontend can enable and disable the plugin many times, you need to clean all resources (i.e. handlers, intervals, timers...) here.

**async onChangeLoggerLevel(logLevel: LogLevel)**

It is called when the user changes the logger level in the frontend.

**async onAction(action: string, value?: string, id?: string, formData?: PlatformConfig)**

It is called when a plugin config includes an action button or an action button with text field.

**async onConfigChanged(config: PlatformConfig)**

It is called when the plugin config has been updated.

**getDevices(): MatterbridgeEndpoint[]**

Retrieves the devices registered with the platform.

**getDeviceByName(deviceName: string): MatterbridgeEndpoint | undefined**

**getDeviceByUniqueId(uniqueId: string): MatterbridgeEndpoint | undefined**

**getDeviceBySerialNumber(serialNumber: string): MatterbridgeEndpoint | undefined**

**getDeviceById(id: string): MatterbridgeEndpoint | undefined**

**getDeviceByOriginalId(originalId: string): MatterbridgeEndpoint | undefined**

**getDeviceByNumber(number: EndpointNumber | number): MatterbridgeEndpoint | undefined**

They all return MatterbridgeEndpoint or undefined if not found.

**hasDeviceName(deviceName: string): boolean**

**hasDeviceUniqueId(deviceUniqueId: string): boolean**

Checks if a device with this name or uniqueId is already registered in the platform.

**async registerDevice(device: MatterbridgeEndpoint)**

After you have created your device, add it to the platform.

**async unregisterDevice(device: MatterbridgeEndpoint)**

You can unregister a device.

**async unregisterAllDevices()**

You can unregister all the devices you added.

It can be useful to call this method from onShutdown() if you don't want to keep all the devices during development.

## MatterbridgeEndpoint api

You create a Matter device with a new instance of MatterbridgeEndpoint(definition: DeviceTypeDefinition | AtLeastOne<DeviceTypeDefinition>, options: MatterbridgeEndpointOptions = {}, debug: boolean = false).

- @param {DeviceTypeDefinition | AtLeastOne<DeviceTypeDefinition>} definition - The DeviceTypeDefinition(s) of the endpoint.
- @param {MatterbridgeEndpointOptions} [options] - The options for the device.
- @param {boolean} [debug] - Debug flag.

```typescript
const device = new MatterbridgeEndpoint([contactSensor, powerSource], { id: 'EntryDoor' })
  .createDefaultIdentifyClusterServer()
  .createDefaultBasicInformationClusterServer('My entry door', '0123456789')
  .createDefaultBooleanStateClusterServer(true)
  .createDefaultPowerSourceReplaceableBatteryClusterServer(75)
  .addRequiredClusters(); // Always better to call it at the end of the chain to add all the not already created but required clusters (server and client).
```

In the above example we create a contact sensor device type with also a power source device type feature replaceble battery.

All device types are defined in src\matterbridgeDeviceTypes.ts and taken from the 'Matter-1.4.2-Device-Library-Specification.pdf'.

All default cluster helpers are available as methods of MatterbridgeEndpoint.

## MatterbridgeEndpointOptions

- @param {Semtag[]} [tagList] - The tagList of the endpoint.
- @param {'server' | 'matter'} [mode] - The mode for the endpoint.
- @param {string} [id] - The unique storage key for the endpoint. If not provided, a default key will be used.
- @param {EndpointNumber} [number] - The endpoint number for the endpoint. If not provided, the endpoint will be created with the next available endpoint number.

The mode=`server` property of MatterbridgeEndpointOptions, allows to create an independent (not bridged) Matter device with its server node. In this case the bridge mode is not relevant.

The mode=`matter` property of MatterbridgeEndpointOptions, allows to create a (not bridged) Matter device that is added to the Matterbridge server node alongside the aggregator.

## How to use cluster clients

Some Matter device types act as **controllers** rather than servers. They consume clusters that are implemented on remote endpoints (e.g. a Closure Controller that drives a Closure device). These are called **client clusters**.

Other devices like OnOffLight have an **optional cluster client** OccupancySensor that, when bound to another endpoint (local or remote), allows to turn the light on and off following the OccupancySensor status.

Matterbridge exposes client cluster support through `MatterbridgeBindingServer`. When required on an endpoint it:

1. Registers the given cluster IDs in the Binding cluster's `clientList` state.
2. Syncs those IDs into the Descriptor cluster's `clientList` attribute so the fabric sees them.
3. Reacts to established bindings and — for client-kind bindings — enables auto-subscription on the remote node.

### Adding client clusters explicitly

Use `createDefaultBindingClusterServer(clientList)` when you know exactly which cluster IDs to advertise:

```typescript
import { ClosureControl } from '@matter/types/clusters/closure-control';
import { closureController } from 'matterbridge';

const device = new MatterbridgeEndpoint(closureController, { id: 'MyClosureController' })
  .createDefaultBindingClusterServer([ClosureControl.id]) // advertises ClosureControl as a client cluster
  .addRequiredClusters();

await this.registerDevice(device);
```

`createDefaultBindingClusterServer` delegates to `addClusterClients` and is safe to call multiple times — each call merges the new IDs into the existing list without duplicates. Use `addClusterClients(clientList)` directly when you need to add client clusters after the initial chain.

### Adding client clusters from the device type definition

Each `DeviceTypeDefinition` carries `requiredClientClusters` and `optionalClientClusters` lists, taken directly from the Matter specification. Use these helpers to populate the binding automatically from the device type:

```typescript
import { closureController } from 'matterbridge';

const device = new MatterbridgeEndpoint(closureController, { id: 'MyClosureController' })
  .addRequiredClusterServers()
  .addRequiredClusterClients() // adds ClosureControl.id (required by closureController)
  .addOptionalClusterClients(); // adds Identify, Groups, ClosureDimension (optional)

await this.registerDevice(device);
```

## MatterbridgeEndpoint single class devices

For the device types listed below there are single class provided to createa a fully functional device.

For a working example refer to the 'matterbridge-example-dynamic-platform'.

### Chapter 12. Robotic Device Types - Single class device types

```typescript
const robot = new RoboticVacuumCleaner('Robot Vacuum', 'RVC1238777820', 'server');
```

### Chapter 13. Appliances Device Types - Single class device types

```typescript
const laundryWasher = new LaundryWasher('Laundry Washer', 'LW1234567890');
```

```typescript
const laundryDryer = new LaundryDryer('Laundry Dryer', 'LDW1235227890');
```

```typescript
const dishwasher = new Dishwasher('Dishwasher', 'DW1234567890');
```

```typescript
const extractorHood = new ExtractorHood('Extractor Hood', 'EH1234567893');
```

```typescript
const microwaveOven = new MicrowaveOven('Microwave Oven', 'MO1234567893');
```

The Oven is always a composed device. You create the Oven and add one or more cabinet.

```typescript
const oven = new Oven('Oven', 'OV1234567890');
oven.addCabinet('Upper Cabinet', [{ mfgCode: null, namespaceId: PositionTag.Top.namespaceId, tag: PositionTag.Top.tag, label: PositionTag.Top.label }]);
```

The Cooktop is always a composed device. You create the Cooktop and add one or more surface.

```typescript
const cooktop = new Cooktop('Cooktop', 'CT1234567890');
cooktop.addSurface('Surface Top Left', [
  { mfgCode: null, namespaceId: PositionTag.Top.namespaceId, tag: PositionTag.Top.tag, label: PositionTag.Top.label },
  { mfgCode: null, namespaceId: PositionTag.Left.namespaceId, tag: PositionTag.Left.tag, label: PositionTag.Left.label },
]);
```

The Refrigerator is always a composed device. You create the Refrigerator and add one or more cabinet.

```typescript
const refrigerator = new Refrigerator('Refrigerator', 'RE1234567890');
refrigerator.addCabinet('Refrigerator Top', [
  { mfgCode: null, namespaceId: PositionTag.Top.namespaceId, tag: PositionTag.Top.tag, label: 'Refrigerator Top' },
  { mfgCode: null, namespaceId: RefrigeratorTag.Refrigerator.namespaceId, tag: RefrigeratorTag.Refrigerator.tag, label: RefrigeratorTag.Refrigerator.label },
]);
```

### Chapter 14. Energy Device Types - Single class device types

```typescript
const waterHeater = new WaterHeater('Water Heater', 'WH3456177820');
```

```typescript
const evse = new Evse('Evse', 'EV3456127820');
```

```typescript
const solarPower = new SolarPower('Solar Power', 'SP3456127821');
```

```typescript
const batteryStorage = new BatteryStorage('Battery Storage', 'BS3456127822');
```

```typescript
const heatPump = new HeatPump('Heat Pump', 'HP1234567890');
```

## Plugin config file

Each plugin has a minimal default config file injected by Matterbridge when it is loaded and the plugin doesn't have its own default one:

```typescript
{
  name: plugin.name, // i.e. matterbridge-test
  type: plugin.type, // i.e. AccessoryPlatform or DynamicPlatform (on the first run is AnyPlatform cause it is still unknown)
  version: plugin.version,
  debug: false,
  unregisterOnShutdown: false
}
```

It is possible to add a different default config file to be loaded the first time the user installs the plugin.

Matterbridge (only on the first load of the plugin and if a config file is not already present in the .matterbridge directory) looks for the default config file in the root of the plugin package. The file must be named '[PLUGIN-NAME].config.json' (i.e. 'matterbridge-test.config.json').

In all subsequent loads the config file is loaded from the '.matterbridge' directory.

## Plugin schema file

Each plugin has a minimal default schema file injected by Matterbridge when it is loaded and the plugin doesn't have its own default one:

```typescript
{
  title: plugin.description,
  description: plugin.name + ' v. ' + plugin.version + ' by ' + plugin.author,
  type: 'object',
  properties: {
    name: {
      'title': 'Plugin Name',
      'description': 'Plugin name',
      'type': 'string',
      'readOnly': true,
      'ui:widget': 'hidden',
    },
    type: {
      'title': 'Plugin Type',
      'description': 'Plugin type',
      'type': 'string',
      'readOnly': true,
      'ui:widget': 'hidden',
    },
    version: {
      'title': 'Plugin Version',
      'description': 'Plugin version',
      'type': 'string',
      'readOnly': true,
      'ui:widget': 'hidden',
    },
    debug: {
      title: 'Enable Debug',
      description: 'Enable the debug for the plugin (development only)',
      type: 'boolean',
      default: false,
    },
    unregisterOnShutdown: {
      title: 'Unregister On Shutdown',
      description: 'Unregister all devices on shutdown (development only)',
      type: 'boolean',
      default: false,
    },
  },
}
```

It is possible to add a different default schema file.

The schema file is loaded from the root of the plugin package. The file must be named '[PLUGIN-NAME].schema.json' (i.e. 'matterbridge-test.schema.json').

The properties of the schema file shall correspond to the properties of the config file.

## Deprecation list

The following legacy positional configuration signatures are deprecated. Pass an options object instead. Existing defaults and two-argument `name, serial` construction remain supported.

### Robotic vacuum cleaner

- `new RoboticVacuumCleaner(name, serial, mode, ...)`; use `new RoboticVacuumCleaner(name, serial, { ...options })`.

### Chapter 13 appliance devices

- `new LaundryWasher(name, serial, currentMode, ...)`; use `new LaundryWasher(name, serial, { ...options })`.
- `new Refrigerator(name, serial, currentMode, ...)`; use `new Refrigerator(name, serial, { ...options })`.
- `new Dishwasher(name, serial, currentMode, ...)`; use `new Dishwasher(name, serial, { ...options })`.
- `new LaundryDryer(name, serial, currentMode, ...)`; use `new LaundryDryer(name, serial, { ...options })`.
- `new ExtractorHood(name, serial, hepaCondition, ...)`; use `new ExtractorHood(name, serial, { ...options })`.
- `new MicrowaveOven(name, serial, currentMode, ...)`; use `new MicrowaveOven(name, serial, { ...options })`.
- `Refrigerator.addCabinet(name, tagList, ...)`; use `Refrigerator.addCabinet(name, { ...options })`.
- `Oven.addCabinet(name, tagList, ...)`; use `Oven.addCabinet(name, { ...options })`.
- `Cooktop.addSurface(name, tagList, ...)`; use `Cooktop.addSurface(name, { ...options })`.

### Chapter 14 energy devices

- `new Evse(name, serial, currentMode, ...)`; use `new Evse(name, serial, { ...options })`.
- `new WaterHeater(name, serial, waterTemperature, ...)`; use `new WaterHeater(name, serial, { ...options })`.
- `new SolarPower(name, serial, voltage, ...)`; use `new SolarPower(name, serial, { ...options })`.
- `new BatteryStorage(name, serial, batPercentRemaining, ...)`; use `new BatteryStorage(name, serial, { ...options })`.
- `new HeatPump(name, serial, voltage, ...)`; use `new HeatPump(name, serial, { ...options })`.

# Frequently asked questions

## Why plugins cannot install matterbridge as a dependency, devDependency or peerDependency

There must be one and only one instance of Matterbridge and matter.js in the node_modules directory.

### What happens when matterbridge or matter.js are present like a devDependencies

The plugins can be globally installed in different ways:

- from npm (all devDependencies are installed in node_modules if the plugin is not correctly published)
- from a tarball (all devDependencies are installed in node_modules if the tarball is not correctly built)
- from a local path (devDependencies are always installed in node_modules!)

In all these cases the devDependencies are always installed by npm and show up in the plugins `node_modules`:

- npm install -g ./yourplugin
- npm install -g git+https://github.com/you/yourplugin.git
- npm install -g yourplugin

In the first 2 cases the devDependeincies are always installed in node_modules!

In the last (most dangerous case) they are installed when the user forgets to add --omit=dev or doesn't have NODE_ENV=production.

This is also the reason why to be safe 100% all official plugins are published for production removing also devDependencies from package.json.

I also lock the direct dependencies with npm shrinkwrap cause npm installs always the latest versions that mach your range in package.json but sometimes this just breaks the plugin. This permits to be sure that the user host machine has exactly the same direct dependencies you coded your plugin with.

### The technical reason we cannot have matterbridge or @matter in the plugin node_modules.

Module Resolution in Matterbridge Plugin System.

When Matterbridge loads plugins on demand as ESM modules, the module resolution follows Node.js's standard module resolution algorithm. Here's how it works:

**1. Plugin Loading Process**
From the code in pluginManager.ts (lines 628-632), Matterbridge:

- Resolves the plugin's main entry point from its package.json
- Converts the file path to a URL using pathToFileURL()
- Uses dynamic import: await import(pluginUrl.href)

**2. Module Resolution Priority**
When the plugin code runs import statements, Node.js follows this resolution order:

- Plugin's local node_modules - Checked first
- Parent directories - Walks up the directory tree looking for node_modules
- Matterbridge's node_modules - Only reached if not found in plugin's dependencies

**3. Key Behavior**
Plugin's node_modules takes precedence. If a package exists in the plugin's own node_modules, that version will be used.
Matterbridge's node_modules is used as fallback.

# Code Style Guidelines and Copilot hints

Read the [guideline](STYLEGUIDE.md)

# Contribution Guidelines

Read the [guideline](CONTRIBUTING.md)
