# <img src="https://matterbridge.io/assets/matterbridge.svg" alt="Matterbridge Logo" width="64px" height="64px">&nbsp;&nbsp;&nbsp;Matterbridge changelog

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
[![ESM](https://img.shields.io/badge/ESM-Node.js-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![ESM](https://img.shields.io/badge/ESM-Bun-000000?logo=bun&logoColor=white)](https://bun.com)
[![matterbridge.io](https://img.shields.io/badge/matterbridge.io-online-brightgreen)](https://matterbridge.io)

[![powered by](https://img.shields.io/badge/powered%20by-matter--history-blue)](https://www.npmjs.com/package/matter-history)
[![powered by](https://img.shields.io/badge/powered%20by-node--ansi--logger-blue)](https://www.npmjs.com/package/node-ansi-logger)
[![powered by](https://img.shields.io/badge/powered%20by-node--persist--manager-blue)](https://www.npmjs.com/package/node-persist-manager)

---

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

If you like this project and find it useful, please consider giving it a star on [GitHub](https://github.com/Luligu/matterbridge) and sponsoring it.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="120"></a>

---

## [3.11.11] - Dev branch

### Added

- [thermostat]: Update `SetpointHoldExpiryTimestamp`, when a plugin enables it, on every change of `TemperatureSetpointHold` or `TemperatureSetpointHoldDuration`.

### Changed

- [matterbridge]: Bump `marked` to v.18.4.5.
- [matterbridge]: Bump `oxlint` to v.1.100.0.
- [matterbridge]: Bump `oxfmt` to v.0.85.0.
- [thread]: Bump `@zip.js/zip.js` to v.2.33.0.
- [core]: Bump `werift` to v.0.29.5.

### Fixed

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.11.10] - 2027-01-01

### Added

- [utils]: Add `isValidStringUtf8()` to check string length in UTF-8 bytes.
- [chip-test]: Add AudioDoorbell PICS and tests for audio-only WebRTC, stream management and the momentary switch.
- [core]: Copy `ColorMode` to `EnhancedColorMode` on every `ColorMode` change, not only for the matter.js commands and at startup, keeping `EnhancedColorMode` 3 for the enhanced hue commands.
- [demoDevices]: Add a Camera for each fixed resolution: `640x360` on endpoint 16012, `320x240` on 16013, `640x480` on 16014, `1280x720` on 16015, `1280x960` on 16016 and `1920x1080` on 16017.
- [webrtc]: Use the client's `ICEServers` and `ICETransportPolicy` in `SolicitOffer` and `ProvideOffer`, waiting at most 3 seconds for the servers.
- [webrtc]: Include the `ICEServers` and `ICETransportPolicy` of `SolicitOffer` in the `Offer` command.

### Changed

- [camera]: Make rotation and flip controls opt-in with `imageControl` (default `false`) on Camera, VideoDoorbell and FloodlightCamera. Demo cameras 1601 and 16011 opt in.
- [camera]: Make `Watermark` and `OnScreenDisplay` opt-in with `watermark` and `osd` (default `false`) on Camera, VideoDoorbell and FloodlightCamera, since Matterbridge does not draw the overlays. Demo camera 1601 opts in.
- [camera]: Use a fixed `videoResolution` as the maximum on Camera, VideoDoorbell and FloodlightCamera: the camera advertises no larger size and follows a smaller allocated stream.
- [camera]: Stop allocating default streams at startup: the controller allocates them, as Matter requires. Streams already saved are kept.
- [webrtc]: Reject a `SolicitOffer` or `ProvideOffer` without stream fields or with streams that are not allocated, instead of selecting or allocating a stream.
- [camera]: Remove the `MATTERBRIDGE_SKIP_AUTO_ALLOCATE_CAMERA_AV_STREAM_MANAGEMENT` and `MATTERBRIDGE_STRICT_WEBRTCTRANSPORT` environment variables: their behavior is now the only one.
- [matterbridge]: Bump `marked` to v.18.4.4.
- [matterbridge]: Bump `oxlint` to v.1.99.0.
- [matterbridge]: Bump `oxfmt` to v.0.84.0.
- [frontend]: Bump `globals` to v.17.15.1.
- [frontend]: Bump `vite` to v.8.4.6.
- [frontend]: Bump `@vitejs/plugin-react` to v.6.4.0.
- [thread]: Bump `@zip.js/zip.js` to v.2.29.0.
- [agents]: Use `AGENTS.md` directly for Claude Code, Gemini and Copilot and remove their repository instruction pointers.
- [docs]: Link to generated HTML pages or GitHub source files and preserve filenames, code and external URLs.
- [docs]: Update the camera guide for the stream allocation of the OHF Matter Server 1.6.2 dashboard.
- [bun]: Enforce 100% line and function coverage in `bunfig.toml`.

### Fixed

- [core]: Fix WebRTC audio stream selection, privacy checks and reference counts for Intercom and AudioDoorbell.
- [core]: Keep unselected media inactive when answering WebRTC offers.
- [core]: Apply remote ICE candidates with null `SDPMid` and `SDPMLineIndex` instead of dropping them.
- [core]: Reject WebRTC commands for a session of another fabric or node with `NOT_FOUND`.
- [webrtc]: Limit the video RTP packets to 1200 bytes, to avoid fragmentation and packet loss on mobile networks and TURN relays.
- [core]: Truncate the Basic Information strings of bridged devices, virtual devices and server nodes to their UTF-8 byte length. Devices with a multibyte name (e.g. Korean) over 32 bytes were not added. Thanks dohun0310 (https://github.com/Luligu/matterbridge/pull/706).
- [frontend]: Check the 32-byte UTF-8 limit for controller names in the frontend and backend. Thanks dohun0310 (https://github.com/Luligu/matterbridge/pull/706).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.11.9] - 2026-12-25

### Added

- [camera]: Advertise `Privacy` by default (`privacy: true`); recording and livestream privacy both start off.
- [camera]: Advertise `Watermark` and `OnScreenDisplay` by default (`watermark: true`, `osd: true`); both stream settings start off and do not render overlays.
- [camera]: Support an independent physical privacy switch that pauses WebRTC media and blocks new sessions and snapshots.
- [chip-test]: Enable the four WebRTC privacy tests and simulate the physical switch with `SetHardPrivacyModeOn`.
- [webrtc]: Support six video resolutions: 1920x1080, 1280x720 and 640x360 (16:9), 1280x960, 640x480 and 320x240 (4:3).
- [camera]: Advertise all six H.264 resolutions in `RateDistortionTradeOffPoints`, largest first, on Camera, VideoDoorbell and FloodlightCamera.
- [snapshot]: Advertise all six JPEG resolutions in `SnapshotCapabilities` on Camera, VideoDoorbell, FloodlightCamera and SnapshotCamera.
- [webrtc]: Release streams and send `End` on DTLS failure, 5 seconds after DTLS closes without `EndSession`, or after 30 seconds without connecting.
- [webrtc]: Allow 5 seconds for an established ICE connection to recover from failure before ending the session with `MediaTimeout`.
- [camera]: Add `statusLightEnabled` (default `true`, was `false`) and `statusLightBrightness` (default `ThreeLevelAuto.Auto`) to `CameraOptions` and `CameraAvStreamManagementClusterOptions`.
- [camera]: Add optional `nightVision` option (default `false`) to `CameraOptions` and `CameraAvStreamManagementClusterOptions` (`NightVisionUsesInfrared: true`, `NightVision: Auto`, `NightVisionIllum: Auto`), enabled on demo endpoint 1601.
- [camera]: Add optional `storage` option (default `false`) to `CameraOptions` and `CameraAvStreamManagementClusterOptions` (`LocalStorage` / `STOR`, with `LocalVideoRecordingEnabled: true` and `LocalSnapshotRecordingEnabled: true`), enabled on demo endpoint 1601.
- [core]: Add the optional `unmounted` parameter to `createDefaultSmokeCOAlarmClusterServer()`, exposing the `Unmounted` attribute, enabled on demo endpoint 709.
- [chip-test]: Really unmount endpoint 709 in `TC_SMOKECO_2_7` through the `SetUnmounted` app-pipe command.

### Changed

- [webrtc]: The fallback video resolution is 640x360 (was 640x480).
- [webrtc]: In `auto` mode, select the largest advertised resolution matching the stream's codec, size and bitrate limits.
- [webrtc]: Keep the automatic encoder bitrate within the allocation and at or above the selected mode's minimum.
- [webrtc]: In `auto` mode, reject incompatible saved allocations with `DYNAMIC_CONSTRAINT_ERROR` before creating a session.
- [webrtc]: Letterbox an RTSP camera into the resolution, keeping its aspect ratio (was stretched).
- [snapshot]: Letterbox a snapshot into the requested resolution, keeping the source aspect ratio (was stretched).
- [snapshot]: Preserve odd JPEG dimensions and report the actual image size after proportional fallback scaling.
- [camera]: Calculate width and height bounds independently for the selected codec at startup and during WebRTC allocation.
- [camera]: Lower the default `MinViewportResolution` from 640x360 to 320x240 for Camera, FloodlightCamera and VideoDoorbell.
- [camera]: Use the fixed stream or source aspect ratio for digital PTZ, including when zooming out from the minimum viewport.
- [camera]: Camera and the camera children of VideoDoorbell and FloodlightCamera now omit `HardPrivacyModeOn` unless `hardPrivacyModeOn` is explicitly `false` or `true` (was always `false`).
- [demoDevices]: Camera endpoint 1601 exposes `HardPrivacyModeOn` in both demo and CHIP test runs, initially `false`.
- [tests]: Extend Vitest and Bun coverage for camera capabilities, WebRTC selection, snapshot scaling and digital PTZ.
- [chip-test]: Update the WebRTC SFrame and deferred offer skip comments and the SFrame PICS note for Matter 1.6.1.
- [chip-test]: Sync camera PICS files (AVSM, AVSUM, WEBRTCP and root-camera) with all features, attributes and commands exposed by the demo endpoints.
- [docs]: Document [camera feature defaults](https://matterbridge.io/Camera.html#camera-feature-defaults), resolution selection, persisted streams and dashboard behavior.
- [frontend]: Bump `@types/react` to v.19.3.4.
- [frontend]: Bump `react-router` to v.8.5.5.
- [frontend]: Bump `vite` to v.8.4.4.
- [frontend]: Migrate the deprecated rolldown `manualChunks` to `codeSplitting.groups`, producing the same vendor chunks.
- [matterbridge]: Bump `typescript` to v.7.1.2.
- [matterbridge]: Bump `oxlint` to v.1.98.0.
- [matterbridge]: Bump `oxlint-tsgolint` to v.7.1.2000.
- [matterbridge]: Bump `oxfmt` to v.0.83.0.
- [matterbridge]: Bump `marked` to v.18.4.2.
- [thread]: Bump `@zip.js/zip.js` to v.2.27.0.
- [core]: Bump `ws` to v.8.23.4.
- [matterbridge]: Disable the oxlint 1.98 `no-unused-private-class-members` rule on 11 private members it now reports.
- [matterbridge]: Bump `@types/bun` to v.1.5.0.
- [bun]: Await the 452 `expect(...).rejects` / `.resolves` assertions in the Bun tests: Bun 1.5.0 no longer settles them before the next line.
- [bun]: Add a "Changes in Bun 1.5.0" section to [README-BUN.md](./README-BUN.md): awaited `.rejects` / `.resolves`, the full `vi` API, the Node-like `ws` client and the coverage figures.
- [bun]: Add a "bun lint" section to [README-BUN.md](./README-BUN.md): why the Bun 1.5.0 built-in linter does not yet match oxlint with the same config, and how `bun fmt` and `bun check` compare with oxfmt and `tsc`.
- [agents]: Update the testing rule to v.1.0.9 (aligned with the mb-run template) with the Bun 1.5.0 differences from Vitest: `.rejects` / `.resolves` need `await`, `vi` now covers the Vitest API, `mock.module` also swaps the modules already imported, `mockReset` differs between `vi.fn` and `mock()`, coverage ignore comments do nothing, `vi.stubGlobal` cannot replace `Bun`, and `ws` behaves as in Node.
- [agents]: Allow the Docker Hub hosts (`hub.docker.com`, `auth.docker.io`, `registry-1.docker.io`, `production.cloudfront.docker.com`) in the Claude settings (v.1.0.13), the Codex config (v.1.0.10) and the VS Code chat URL auto-approve list.

### Fixed

- [dgram]: Rejoin additional multicast groups after network interface changes.
- [dgram]: Rejoin multicast groups and reselect the outgoing interface when an IPv4 address moves to another interface.
- [core]: Prevent duplicate `_matterc._udp` advertisements when an uncommissioned node starts.
- [camera]: Reset the `ReferenceCount` of the restored streams at startup, so a count saved while sessions were open no longer blocks deallocation.
- [camera]: Reject `SnapshotStreamModify` without overlay fields with `INVALID_COMMAND` before checking the encoder.
- [chip-test]: Patch `TC_AVSM_2_3` step 6 to require `DYNAMIC_CONSTRAINT_ERROR` for software snapshots per Matter 1.6.1.
- [webrtc]: Prevent stale sessions and stream references when cleanup overlaps another offer, hangup or plugin shutdown.
- [camera]: Wire `cameraOptions.ptz` and its PTZ options onto the Camera child endpoint of `FloodlightCamera` and `VideoDoorbell`.
- [camera]: Default missing axes in `mptzPosition` so cameras initialize with partial or empty PTZ positions.
- [core]: Keep an explicit SmokeCOAlarm `Inoperative` state across self-tests and alarms, and return to `HardwareFault` when a faulty sensor is mounted again.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.11.8] - 2026-12-18

### Development News

- [matter.js]: See [Matter.js 0.18.2](Matter.js-0.18.2.md) for the changes that affect Matterbridge and the status of the conformance issues opened in 0.18.1.

### Development Breaking changes

- [core]: `MoveToHue`, `MoveHue`, `StepHue` and `MoveToHueAndSaturation` set `EnhancedColorMode` to 0 (`CurrentHueAndCurrentSaturation`), so read `currentHue` when `enhancedColorMode` is 0 and `enhancedCurrentHue` when it is 3.
- [core]: `IdentifyTime` is reset to 0 at startup: the `identifyTime` argument of `createDefaultIdentifyClusterServer()` and the device `identifyTime` options no longer survive startup.

### Added

- [dgram]: Drop stale multicast memberships and join newly available interfaces every 30 seconds.
- [dgram]: Select a new outgoing multicast interface when the previous one disappears.
- [dgram]: Preserve multicast memberships and the outgoing interface when the OS interface lookup fails.

### Changed

- [matterbridge]: Bump `@matter/main` to v.0.18.2.
- [core]: Bump `werift` to v.0.29.4.
- [core]: Remove the `MatterbridgeColorControlServer` `moveSaturationLogic()` and `moveColorLogic()` overrides: matter.js 0.18.2 sets the `MoveSaturation` and `MoveColor` limits itself.
- [core]: Document the matter.js 0.18.2 `LevelControl` and `ColorControl` behavior in the `MatterbridgeLevelControlServer`, `MatterbridgeOnOffServer` and `MatterbridgeColorControlServer` JSDoc.
- [core]: Move the command reference of `MatterbridgeOnOffServer`, `MatterbridgeLevelControlServer` and `MatterbridgeColorControlServer` into their class JSDoc, so it ships in the `.d.ts` files for plugin developers.
- [chip]: Enable `TC_ACL_2_8.py`, now passing with matter.js 0.18.2; `TC_ACL_2_6.py` stays skipped for an extra Acl `Changed` event on legacy list writes.
- [core]: Log the startup time, run count and total runtime immediately after the `Matterbridge is starting...` message.
- [matterbridge]: Bump `@types/node` to v.26.6.12.
- [matterbridge]: Bump `marked` to v.18.4.1.
- [matterbridge]: Bump `jsdom` to v.31.3.0.
- [matterbridge]: Bump `oxlint` to v.1.97.0.
- [matterbridge]: Bump `oxfmt` to v.0.82.0.
- [core]: Bump `express-rate-limit` to v.8.7.6.
- [core]: Bump `ws` to v.8.23.2.
- [frontend]: Bump `react-router` to v.8.5.4.
- [frontend]: Bump `vite` to v.8.4.2.
- [chip]: Patch `TC_AVSM_StreamReuseRangeParams.py` to expect a reused snapshot stream to keep its range, as Matter 1.6.1 § 11.2.8.8.8 requires.
- [codex]: Update `.codex/config.toml` to v.1.0.9: default permissions `:workspace` and allow the Docker socket `/var/run/docker.sock` in both sandbox profiles.
- [frontend]: Remove the Desktop site and Mobile site menu items and use the viewport size for layout, including after upgrades.

### Fixed

- [core]: Clear per-peer matter.js resumption records and subscriptions with `--reset-sessions`.
- [demo]: Show all demo devices in the frontend whitelist and blacklist selectors, including filtered devices.
- [core]: Apply `StartUpOnOff.Toggle` exactly once on direct ServerNode endpoints.
- [core]: Clamp `StartUpCurrentLevel` to the configured level limits at startup to prevent endpoint initialization failures.
- [core]: A `LevelControl` `*WithOnOff` command that turns the device on or off reaches the plugin only as itself: the `OnOff.on` / `OnOff.off` handlers and observables no longer run for it (matter.js 0.18.2 calls `OnOffServer.on()` / `off()`).
- [core]: Include all ready descendants in `PowerSource.EndpointList` at startup.
- [core]: Include all descendant endpoints in the Bridged Node Descriptor `PartsList`.
- [core]: Stop showing a node as advertising once matter.js closes its commissioning window (48 hours uncommissioned, 15 minutes commissioned, since matter.js v.0.18.0).
- [dgram]: Guard `emit('error', ...)` calls in `Dgram` and `Mdns` with `listenerCount('error') > 0` and call the local error handler directly in `MdnsResolver` so unhandled errors do not throw without listeners.
- [thread]: Add the missing JSDoc `@param` tags for the `startup` and `shutdown` constructor parameters of `ThreadsWrapper`.
- [core]: `SnapshotStreamAllocate` reuses an existing snapshot stream only when the requested resolution range is contained in it, and leaves the stream unchanged (Matter 1.6.1 § 11.2.8.8.8).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.11.7] - 2026-12-11

### Added

- [agents]: Add the `chip-tool` skill v.1.0.0 (ported from template) with its `scripts/preflight.mjs` and the `.claude` and `.github` pointers; update `AGENTS.md` to v.1.0.13, `.agents/README.md` to v.1.0.7 and `SHARED-AGENTS.md`.
- [utils]: Add the `HSV` type and `hsvColorToRgbColor`, `rgbColorToHsvColor`, `xyToHsv` and `hsvToXy`: Matter recommends interpreting the ColorControl hue and saturation as HSV, not HSL (device specific RGB and white points are allowed).
- [matter.js]: Document `OnOff`, `LevelControl` and `ColorControl` conformance bugs in [Matter.js 0.18.1](Matter.js-0.18.1.md).
- [scripts]: Support `factoryResetBefore` in regular Matterbridge CHIP test containers by clearing device and controller storage before startup.

### Changed

- [agents]: Update `AGENTS.md` to v.1.0.15: align the Git hard rules with the template (history rewrites and branch or tag deletion need authorization) and require the `Co-Authored-By:` commit trailer.
- [matterbridge]: Bump `cross-spawn` to v.8.0.0.
- [matterbridge]: Bump `oxlint` to v.1.96.0.
- [matterbridge]: Bump `oxfmt` to v.0.81.0.
- [matterbridge]: Bump `marked` to v.18.4.0.
- [matterbridge]: Bump `node-ansi-logger` to v.3.3.3.
- [matterbridge]: Bump `node-persist-manager` to v.2.1.3.
- [core]: Bump `werift` to v.0.29.3.
- [core]: Bump `ws` to v.8.23.1.
- [thread]: Bump `@zip.js/zip.js` to v.2.25.1.
- [frontend]: Bump `vite` to v.8.4.1.
- [frontend]: Bump `@vitejs/plugin-react` to v.6.3.1.
- [frontend]: Bump `globals` to v.17.15.0.

### Fixed

- [scripts]: `run-chip-test.mjs --native` no longer copies the host node storage (`storage/`, root `matter-*.json`), so the container does not start with its fabrics, nor `.cache`, `.hutch`, `.cottontail-tmp`, `.DS_Store` and `apps/electrobun/artifacts`.
- [core]: `MatterbridgeColorControlServer` `moveColor` and `moveSaturation` set the limits matter.js managed transitions reach (it left them unchanged).
- [core]: `MatterbridgeSmokeCoAlarmServer` automatically derives `expressedState` and emits all `SmokeCoAlarm` events (`SmokeAlarm`, `COAlarm`, `LowBattery`, `HardwareFault`, `EndOfService`, `SelfTestComplete`, `AlarmMuted`, `MuteEnded`, `InterconnectSmokeAlarm`, `InterconnectCOAlarm`, `AllClear`) on attribute changes; `MatterbridgeEndpoint` SmokeCOAlarm helpers initialize `expressedState` from the initial alarm state. Thanks KysioD (https://github.com/Luligu/matterbridge-hass/pull/278).
- [utils]: `xyColorToRgbColor` clamps `y = 0` (a valid Matter CurrentY) to `1 / 65536` instead of returning `Infinity`.
- [utils]: `xyColorToRgbColor` rescales over-range channels on ties too and clamps every channel to a finite `0..255`.
- [utils]: `xyColorToRgbColor` returns black for a non-finite `x` or `y`.
- [utils]: `rgbColorToXYColor` returns the white of its matrix (`x 0.3227, y 0.329`) for black instead of `NaN`.
- [utils]: `getFreePort('udp')` and `getFreePort('tcp+udp')` draw random candidates in 49152-65535 after the first rejected one, instead of failing on Windows and macOS when the sequential OS picks fall in a block reserved or busy on the other transport.
- [scripts]: Update `scripts/npm-link.mjs` to use the named `spawnSync` export from `cross-spawn` 8.0.0.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.11.6] - 2026-12-04

### Development Breaking changes

- [test-utils]: Remove `getFreePort`: use `getFreePort` from `@matterbridge/utils/port`.
- [core]: `subscribeCommand` listeners no longer fire for the `LevelControl` and `ColorControl` commands that matter.js skips because the device is off and the effective `ExecuteIfOff` is 0. The 'with On/Off' commands and `addCommandHandler` handlers are unchanged.
- [core]: `subscribeCommand` listeners no longer fire for an `OnOff` `onWithRecallGlobalScene` discarded because `globalSceneControl` is true, or an `onWithTimedOff` discarded by `acceptOnlyWhenOn` or that only lowers `offWaitTime` while off. `addCommandHandler` handlers are unchanged.

### Added

- [dgram]: Add subpath exports for each module, in kebab-case as in `@matterbridge/utils` (e.g. `@matterbridge/dgram/mdns-scanner`).
- [dgram]: Add `Coap.request()`: a unicast or multicast CoAP request that returns a promise of the responses, with a timeout and an optional `AbortSignal`.
- [dgram]: Add `COAP_OPTION_URI_QUERY` and the `query` option of `Coap.request()`; `logCoapMessage` decodes the Uri-Query options.
- [dgram]: `Dgram.send()` accepts an optional callback with the send result; with a callback, a send error goes to the callback instead of the `'error'` event.
- [utils]: Add `isPortFree`, `getFreePort` and `getFreePortRange` (`@matterbridge/utils/port`) for `tcp`, `udp4`, `udp6`, `udp` (both families) and `tcp+udp` ports.
- [core]: `subscribeCommand()` listeners receive the executing cluster's typed pending state in `attributes`.

### Changed

- [core]: Add the Time Synchronization client to camera root nodes as required by `TimeSyncWithClientCond`.
- [dgram]: `isFirstOnPort` uses `isPortFree` from `@matterbridge/utils/port`.
- [core]: The WebRTC media track port and the werift range tests use `getFreePort` and `getFreePortRange` from `@matterbridge/utils/port`.
- [dgram]: The `MdnsScanner`, `MdnsMonitor`, `CoapMonitor` and `MatterbridgeAdvertise` tests get their ports from `getFreePort('udp')` instead of a random port.
- [dgram]: Add the `queryInstance` SRV/TXT query test to the `MdnsScanner` tests, synced from matterbridge-native.
- [utils]: Align the `measurementUtils` comments with the Matter 1.6.1 Application Cluster § 2.2.5.1 wording.
- [core]: Remove the meaningless `void` markers flagged by `oxlint-tsgolint` 7.0.2009 (`no-meaningless-void-operator`); the intentional getter reads are disabled locally.
- [core]: Bump `werift` to v.0.29.0.
- [frontend]: Bump `vite` to v.8.4.0.
- [matterbridge]: Bump `@types/node` to v.26.6.11.
- [matterbridge]: Bump `oxlint-tsgolint` to v.7.0.2009.

### Fixed

- [core]: Share one mock remote context in `invokeBehaviorCommand()` so command listeners see pending attribute updates.
- [core]: Stabilize the Extractor Hood filter tests by writing a different timestamp and checking local and remote notifications separately.
- [core]: Work around a matter.js 0.18.1 spec violation that returns `CONSTRAINT_ERROR` for an invalid Closure Dimension `SetTarget.Speed` value even when Matter requires the field to be ignored because Speed is unsupported. See [Matter.js 0.18.1](Matter.js-0.18.1.md#closure-dimension-settargetspeed-conformance).
- [core]: Work around a matter.js 0.18.1 spec violation that returns `CONSTRAINT_ERROR` when an EVSE `SetTargets` request exceeds charging-target capacity, where Matter requires `RESOURCE_EXHAUSTED`. See [Matter.js 0.18.1](Matter.js-0.18.1.md#energy-evse-settargets-conformance).
- [dgram]: Fix the flaky `MdnsResponder` probe test: the random 0-250 ms first probe delay is pinned to 125 ms in the tests.
- [dgram]: Await the socket close in the `MdnsMonitor` and `CoapMonitor` tests, so their `Socket closed` logs no longer leak after the test files.
- [core]: Probe the free UDP port of the injected WebRTC media tracks on `0.0.0.0`, the address werift binds it on, instead of `127.0.0.1`.
- [dgram]: `Multicast` without an interface name no longer joins its group on the excluded (VPN, virtual) interfaces.
- [dgram]: `Multicast` warns when it joins its group on no interface, listing the skipped excluded interfaces.
- [dgram]: Exclude the macOS `awdl`, `llw`, `anpi` and `bridge1xx` (Parallels, Internet Sharing) interfaces from the default interface selection.
- [dgram]: `Multicast` and `Unicast` no longer throw `ERR_SOCKET_DGRAM_NOT_RUNNING` when stopped from a `'ready'` listener.
- [dgram]: `logCoapMessage` decodes the Shelly Gen 1 `COIOT_OPTION_SERIAL` and `COIOT_OPTION_VALIDITY` options as little-endian, as the devices send them.
- [dgram]: `CoapMonitor` with `--request` sends the multicast requests to both `/cit/s` and `/cit/d`, with consecutive message IDs.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.11.5] - 2026-11-27

### Development News

- Add two GitHub Copilot agents, **Matterbridge No Delegate** and **Matterbridge Orchestrator**. The orchestrator runs three subagents per request and can consume tokens very quickly.
- [chip]: ThermostatAuto endpoint 901 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Thermostat` cluster with matter.js 0.18.1.
- [chip]: ThermostatHeating endpoint 9011 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Thermostat` cluster with matter.js 0.18.1.
- [chip]: ThermostatCooling endpoint 9012 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Thermostat` cluster with matter.js 0.18.1.
- [chip]: ThermostatPresets endpoint 9013 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Thermostat` cluster, including the `Presets` feature (`TC_TSTAT_4_2.py`), with matter.js 0.18.1.
- [chip]: ThermostatSchedules endpoint 9014 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Thermostat` cluster, including the `MatterScheduleConfiguration` feature, with matter.js 0.18.1.
- [chip]: ThermostatSuggestions endpoint 9015 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Thermostat` cluster, including the `ThermostatSuggestions` feature (`TC_TSTAT_4_3.py`) now handled by matter.js 0.18.1.
- [matter.js]: See [Matter.js 0.18.1](Matter.js-0.18.1.md) for the thermostat delegation, what it means for plugins and the open suggestion re-evaluation issue.

### Breaking changes

- [matterbridge]: `mb_mdns` and `mb_coap` run `MdnsMonitor` and `CoapMonitor` from `@matterbridge/dgram`: options are kebab-case (`--interface`, `--ipv4-address`, `--no-ipv4`, ...), intervals are in seconds and `mb_mdns --advertise` is replaced by `mb-mdns-advertise`.
- [core]: Remove the `./mb_mdns` and `./mb_coap` exports.

### Added

- [dgram]: Add `MdnsMonitor`, `CoapMonitor` and `MdnsResolver`.
- [dgram]: Add targeted mDNS discovery to `MdnsScanner` through `queryInstance`.
- [dgram]: Add the outgoing multicast interface to `Coap` and `--outgoing-ipv4-address` / `--outgoing-ipv6-address` to `CoapMonitor`.
- [chip]: The [3.11.4 CHIP test results](3.11.4%20chipTestsSummary.log) are available.

### Changed

- [matter]: Bump `matter.js` to v.0.18.1.
- [dgram]: Update mDNS record typing, packet validation, responder behavior and scanner resolution.
- [matterbridge]: Bump `@types/bun` to v.1.4.5.
- [matterbridge]: Bump `@types/node` to v.26.6.10.
- [matterbridge]: Bump `@vitest/coverage-v8` to v.5.1.2.
- [matterbridge]: Bump `marked` to v.18.3.0.
- [matterbridge]: Bump `oxfmt` to v.0.80.0.
- [matterbridge]: Bump `oxlint` to v.1.95.0.
- [matterbridge]: Bump `oxlint-tsgolint` to v.7.0.2008.
- [matterbridge]: Bump `vitest` to v.5.1.2.
- [matterbridge]: Disable the `typescript/no-unsafe-class-instance-assignment` lint rule: matter.js cluster structs are classes built from object literals.
- [frontend]: Bump `@mui/material` and `@mui/icons-material` to v.9.6.0.
- [frontend]: Fix the React Compiler lint errors in `WebSocketProvider` reported by oxlint 1.95.0.
- [frontend]: Bump `@testing-library/jest-dom` to v.8.0.0.
- [frontend]: Bump `@types/react` to v.19.3.3.
- [frontend]: Bump `react-router` to v.8.5.3.
- [core]: Bump `express-rate-limit` to v.8.7.5.
- [core]: Bump `werift` to v.0.28.0.
- [core]: Use matter.js 0.18.1 for thermostat schedule validation and automatic suggestion handling while preserving plugin command forwarding.
- [core]: Thermostat suggestions now change `activePresetHandle` and the setpoints without calling the `setActivePresetRequest` handler: plugins must subscribe to these attributes.
- [scripts]: Update `bun-bundle.mjs` to v.2.1.1: resolve the types of subpath pattern exports and normalize the Windows glob paths.
- [scripts]: Update `downloads.mjs` and `prepublish-clean.mjs` to v.2.2.1: fix the type-aware lint errors.
- [scripts]: Update `run-chip-test.mjs` to v.1.5.0: add `--native`, the `pairs` pairing codes, string codes for `pairBefore`/`pairAfter` and `resetControllerBefore`.
- [chip]: Remove `vitest/chipPlugin.test.ts`: `run-chip-test.mjs` is now an ES module tested in matterbridge-native.

### Fixed

- [dgram]: A multicast socket setup error, e.g. `setMulticastInterface()` rejecting the outgoing interface, is logged and emitted as `error` instead of being thrown as an uncaught exception.
- [chip]: Re-enable the Color Control `StopMoveStep` certification test (`Test_TC_CC_8_1`) with the fix in matter.js 0.18.0.
- [docker]: Build the plugin frontends (`apps/frontend`) in the `dev` and `bundev` images, restoring the plugin frontend button and the device pages.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.11.4] - 2026-11-20

### Development News

- [matter.js]: See the [0.18.1 dev audit](Matter.js-0.18.1.md) for thermostat changes, initialization failures and the multi-ServerNode mDNS responder fix.

### Added

- [chip-test]: Add latest Bun via the official installer alongside Ubuntu and Node.js.
- [docs]: Document Matter 1.6.1 provisional elements and the unresolved Ambient Context Sensor reference.
- [chip-test]: Add `--start --plugin` to copy and configure the plugin from the current repository inside the test container, excluding its local Matterbridge dependency. Available in all plugins.
- [core]: Add `AnsiLoggerCache` global logger cache (`--loggerCache`) and replay cached log entries to newly connected frontend WebSocket clients.
- [dgram]: Add `MdnsResponder`, `MdnsScanner`, `MatterAdvertise` and `MatterbridgeAdvertise` (ported from matterbridge-native).
- [mb-mdns-scan]: Add `mb-mdns-scan` bin that runs the `MdnsScanner` CLI.
- [mb-mdns-advertise]: Add `mb-mdns-advertise` bin that runs the `MatterbridgeAdvertise` CLI.
- [dgram]: Add the `announceCount` option (2 to 8, RFC 6762 §8.3) to `MdnsResponder` and `MatterAdvertise`.
- [dgram]: Add `Multicast.joinGroup()` and `Multicast.leaveGroup()` to join and leave additional multicast groups (ported from matterbridge-native).
- [demo]: Move the demo devices (`--demo-devices`) to the in-memory `matterbridge-demo-devices` plugin, which now acts like a normal plugin and is never saved to the plugin storage.

### Changed

- [docker]: Bump `s6-overlay` to v.3.2.3.2 in `Dockerfile.s6-rc` and `Dockerfile.s6-rc-legacy`, move `user` bundle to `user-bundles.d`, and add `docker/rootfs/README.md`.
- [matterbridge]: Bump `jsdom` to v.31.0.1.
- [matterbridge]: Bump `marked` to v.18.2.0.
- [matterbridge]: Bump `node-ansi-logger` to v.3.3.2.
- [matterbridge]: Bump `node-persist-manager` to v.2.1.2.
- [matterbridge]: Bump `oxfmt` to v.0.78.0.
- [matterbridge]: Bump `oxlint` to v.1.93.0.
- [matterbridge]: Bump `oxlint-tsgolint` to v.7.0.2007.
- [frontend]: Bump `@vitejs/plugin-react` to v.6.3.0.
- [frontend]: Bump `vite` to v.8.3.8.
- [thread]: Remove unused `@matter/main` dependency.
- [thread]: Bump `@zip.js/zip.js` to v.2.25.0.
- [core]: Bump `express-rate-limit` to v.8.7.4.
- [core]: Bump `werift` to v.0.27.0.
- [core]: Bump `ws` to v.8.23.0.
- [dgram]: Log per-packet traffic only in verbose mode, with the byte count.
- [dgram]: Send 8 mDNS announcements by default instead of 3, and log each one.

### Fixed

- [core]: Truncate the device name of the commissionable advertisement (DN TXT key) to 32 UTF-8 bytes (Matter 1.6.1 Core § 4.3.1.9).
- [dgram]: Escape dots and backslashes in DNS labels and enforce label/name length limits (RFC 6763 §4.3); allow uncompressed rdata for legacy SRV replies (RFC 6762 §18.14).
- [dgram]: Drop and log a unicast reply to an unreachable querier (EHOSTUNREACH) instead of failing the `MdnsResponder` socket (ported from matterbridge-native).
- [thread]: Track pending `BroadcastServer.fetch()` requests in a map instead of one listener per call, avoiding `MaxListenersExceededWarning` on >10 concurrent fetches and rejecting pending fetches on `close()` and duplicate request ids.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.11.3] - 2026-11-13

### Development News

- [chip]: RootNode endpoint 0 CHIP conformance is green ✅ for all automated harness tests covering the `TimeSynchronization` cluster (`TC_TIMESYNC_2_1.py` to `TC_TIMESYNC_3_1.py`, 14 tests), with its own `root-camera.pics`.
- [chip]: RootNode endpoint 0 CHIP conformance is green ✅ for all automated harness tests covering the `TlsCertificateManagement` cluster (`TC_TLSCERT_2_1.py` to `TC_TLSCERT_2_13.py`, 13 tests).
- [chip]: RootNode endpoint 0 CHIP conformance is green ✅ for all available automated harness tests covering the `TlsClientManagement` cluster (`TC_TLSCLIENT_2_1.py`, `3_1`, `3_2`, `3_3`, `3_10` and `3_20`, 6 tests).

### Breaking changes

- [core]: Replace `/api/command` with `/api/select` and `/api/unselect`, requiring `pluginName`, `serialNumber` and `deviceName` without a `command` parameter.
- [core]: `/api/devices` (WebSocket and HTTP) returns the stored `Device[]` instead of `ApiDevice[]`; the platform devices are served by `/api/platform-devices`.
- [core]: Rename `/api/select/devices` and `/api/select/entities` to `/api/select-devices` and `/api/select-entities`.
- [core]: Rename `/api/savepluginconfig` to `/api/save-plugin-config`.
- [core]: Rename `/api/viewhistory`, `/api/downloadhistory`, `/api/viewhistorypage` and `/api/downloadhistorypage` to `/api/view-history`, `/api/download-history`, `/api/view-historypage` and `/api/download-historypage`.
- [types]: Rename `BaseDevice` to `Device`.
- [core]: Remove the `setUtcTime`, `setTimeZone` and `setDstOffset` Time Synchronization entries from `CommandHandlers`: the cluster lives on the Root Node, which has no plugin command handler.
- [matterbridge]: Replace the `--root-power-source` param with `--root-camera`, which adds the Power Source, Time Synchronization, TLS Certificate Management and TLS Client Management clusters on the Root endpoint, as required by the camera device types; `MATTERBRIDGE_CHIP_TEST` enables it too.

### Added

- [core]: Add default Window Covering options helpers for lift, lift/tilt and tilt servers.
- [types]: Add `platform_select_device` and `platform_unselect_device` broadcast contracts matching the frontend selection parameters.
- [core]: Handle platform select/unselect broadcasts using schema selection mode, postfix stripping and white/black lists, with config saving and restart/refresh notifications.
- [types]: Add the `/api/platform-devices` request/response contracts; the response carries the requested `pluginName`.
- [core]: Handle `/api/platform-devices` in the frontend and backend WebSocket servers, returning the `ApiDevice[]` of one plugin platform.
- [core]: Add the `MatterbridgeTimeSynchronizationServer`, `MatterbridgeTlsCertificateManagementServer` and `MatterbridgeTlsClientManagementServer` Root Node behaviors from matterbridge-example-camera, with vitest and bun tests.
- [core]: `MatterbridgeTimeSynchronizationServer` repeats the `DSTTableEmpty` event at most once per hour while the `DSTOffset` list is empty (Matter 1.6.1 § 11.17.10.1).
- [core]: `MatterbridgeTlsCertificateManagementServer` rejects a `ClientCSR` key pair colliding with another TLS or operational key pair with `DYNAMIC_CONSTRAINT_ERROR` (Matter 1.6.1 § 14.4.6.8).
- [chip]: Add `root-camera.pics` and the 33 `TIMESYNC`, `TLSCERT` and `TLSCLIENT` conformance tests on the Root endpoint (`npm run chip:test:time-sync`, `chip:test:tls-cert` and `chip:test:tls-client`).

### Changed

- [core]: Rename `toBaseDevice()` to `toDevice()`, the `devices_basearray` broadcast to `devices_array` and `Backend.getApiDevices()` to `getDevices()`; remove `devices_apidevicearray` and `DeviceManager.apiDeviceArray()`.
- [types]: Move `ApiSettings`, `ApiSelectDevice`, `ApiSelectDeviceEntity`, `ApiSelectEntity` and `ApiSystemUpdate` from `frontendTypes` to `matterbridgeTypes`.
- [frontend]: Home, Devices table and Devices icons request `/api/platform-devices` for each started plugin and replace the rows of that plugin only; an empty reply removes them.
- [frontend]: Devices table and Devices icons refresh on `refresh_required` like the Home devices: on every change except `matter` and a locked `plugins` refresh.
- [core]: Document the `Plugin` interface fields.
- [agents]: Add Bionic / LM Studio to the shared agent stack: update `AGENTS.md` to v.1.0.12 (`@<name>` skill invocation, read the global `~/.agents/AGENTS.md` first), `.agents/README.md` to v.1.0.5, `STYLEGUIDE.md` to v.1.1.1 and `SHARED-AGENTS.md`.
- [agents]: Update the `verify-agent-context` skill to v.1.0.6: report the global instruction file, the global `~/.agents/AGENTS.md` master and global settings, and group skills by source.
- [matterbridge]: Bump `matterbridge` version to v.3.11.3.
- [matterbridge]: Bump `@vitest/coverage-v8` to v.5.1.0.
- [matterbridge]: Bump `jsdom` to v.31.0.0, replacing CSS parsing, selector matching and computed styles; frontend style assertions may receive different serialized values. See the [release notes](https://github.com/jsdom/jsdom/releases/tag/v31.0.0).
- [matterbridge]: Bump `marked` to v.18.1.3.
- [matterbridge]: Bump `oxfmt` to v.0.77.0, including the new HTML formatter introduced in v.0.76.0 and a fix preserving inline JSDoc tags. See the [v.0.76.0](https://github.com/oxc-project/oxc/releases/tag/oxfmt_v0.76.0) and [v.0.77.0](https://github.com/oxc-project/oxc/releases/tag/oxfmt_v0.77.0) release notes.
- [matterbridge]: Bump `oxlint` to v.1.92.0, fixing `jsdoc/require-param` handling of enclosing function JSDoc and improving lint performance. See the [release notes](https://github.com/oxc-project/oxc/releases/tag/oxlint_v1.92.0).
- [matterbridge]: Bump `oxlint-tsgolint` to v.7.0.2006.
- [matterbridge]: Bump `vitest` to v.5.1.0, adding `--last-failed` and `--since-last-run`, Node.js module fake-timer support, and fixes for concurrent mock imports and linked-package mocks. See the [release notes](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0).
- [frontend]: Bump `@rjsf/core` to v.6.11.1.
- [frontend]: Bump `@rjsf/utils` to v.6.11.1.
- [frontend]: Bump `@rjsf/validator-ajv8` to v.6.11.1.
- [frontend]: Bump `@vitejs/plugin-react` to v.6.2.1.
- [frontend]: Bump `vite` to v.8.3.6.
- [core]: Bump `express-rate-limit` to v.8.7.3.

### Fixed

- [core]: Forward childbridge status updates to experimental backend WebSocket clients.
- [frontend]: Devices table clears the selected device and its clusters on a full reload.
- [frontend]: Devices table reloads when the bridge starts, instead of staying empty until remounted.
- [core]: `/api/create-backup` works with `--profile`: the profile directories are stored flat as `.matterbridge`, `Matterbridge` and `.mattercert` instead of failing on duplicate entry names.
- [thread]: The archive worker logs an error and responds with `success: false` when the archive command throws.
- [core]: The `ClosureControl`, `ClosureDimension` and `SoilMeasurement` definitions register in `MatterDefinition` even when a device type has the same id (`DimmerSwitch` 0x0104, `ColorDimmerSwitch` 0x0105).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.11.2] - 2026-11-06

### Development News

- [chip]: ElectricalSensorPeriodic endpoint 2064 CHIP conformance is green ✅ for all automated harness tests covering the `ElectricalEnergyMeasurement` cluster, including the optional `PeriodicEnergy` feature (`TC_EEM_2_4.py` and `TC_EEM_2_5.py`), with its own `electrical-energy-measurement.periodic.pics`.
- [chip]: ElectricalSensorPeriodicImported endpoint 2065 CHIP conformance is green ✅ for all applicable automated harness tests covering the `ElectricalEnergyMeasurement` cluster `ImportedEnergy`, `CumulativeEnergy` and `PeriodicEnergy` features, with its own `electrical-energy-measurement.periodic-imported.pics`.
- [chip]: ElectricalSensorPeriodicExported endpoint 2066 CHIP conformance is green ✅ for all applicable automated harness tests covering the `ElectricalEnergyMeasurement` cluster `ExportedEnergy`, `CumulativeEnergy` and `PeriodicEnergy` features, with its own `electrical-energy-measurement.periodic-exported.pics`.

### Breaking changes

- [dgram]: Decoded mDNS questions and records keep only the `DnsClass` in `class` and expose the top bit as `unicastResponse` on questions and `cacheFlush` on records (RFC 6762 §5.4, §10.2).

### Added

- [types]: Add `/api/unregister-device` and `/api/rename-device` request/response contracts with device identifiers and a required rename `label`.
- [types]: Add the `PlatformSelectDevice`, `PlatformSelectEntity` and `PlatformNodeLabel` types, also re-exported by `MatterbridgePlatform`.
- [frontend]: Add a device actions menu on registered devices opening `Reset device` and `Change controller name`.
- [core]: Handle `/api/unregister-device` and `/api/rename-device` in the frontend and backend WebSocket servers, forwarding them to the plugin platform. The backend WebSocket server validates every parameter with `isValidString()`.
- [platform]: Reset (unregister) a device or set its controller name (`nodeLabel`) on request from the frontend; renaming back to the device name removes the custom label.
- [platform]: Persist the controller names in the new `nodeLabels` plugin storage and apply them in `registerDevice()`. Thanks to [@JoanYpersiel](https://github.com/JoanYpersiel) for [PR #669](https://github.com/Luligu/matterbridge/pull/669).
- [endpoint]: Add optional `periodicEnergyImported`/`periodicEnergyExported` parameters to `createDefaultElectricalEnergyMeasurementClusterServer()`, `createImportedElectricalEnergyMeasurementClusterServer()` and `createExportedElectricalEnergyMeasurementClusterServer()` that enable the `PeriodicEnergy` feature (Matter 1.6.1 § 2.12.4.4), and document firing the `CumulativeEnergyMeasured`/`PeriodicEnergyMeasured` events.
- [devices]: Add the `OnOffPlugInUnit`, `DimmablePlugInUnit`, `MountedOnOffControl` and `MountedDimmableLoadControl` single-class devices (Matter 1.6.1 § 5.1 - 5.4) with Identify, Groups, Scenes Management, OnOff (Lighting) and LevelControl (OnOff, Lighting, levels 1..254; optional through `levelControl` for the on/off device types) clusters, configured through an options object. The mounted device types also list their plug-in unit subset device type for older controllers (RECOMMENDED by the spec), unless `plugInUnitDeviceType` is `false`.
- [chip]: Create the OnOffPlugInUnit (501), DimmablePlugInUnit (502), MountedOnOffControl (503) and MountedDimmableLoadControl (504) demo devices with the new device classes.
- [devices]: Add the `Pump` single-class device (Matter 1.6.1 § 5.5) with OnOff, optional LevelControl, PumpConfigurationAndControl (ConstantSpeed) and optional Temperature/Pressure/Flow Measurement clusters, configured through a `PumpOptions` object.
- [devices]: Add the `WaterValve` single-class device (Matter 1.6.1 § 5.6) with ValveConfigurationAndControl (with or without the `Level` feature) and optional FlowMeasurement clusters, configured through a `WaterValveOptions` object, with `openValve()`/`closeValve()` helpers.
- [endpoint]: Add `createOnOffValveConfigurationAndControlClusterServer()` to create a `ValveConfigurationAndControl` cluster server without the `Level` feature, for binary (on/off) valves.
- [chip]: Add the ElectricalSensorPeriodic (2064), ElectricalSensorPeriodicImported (2065) and ElectricalSensorPeriodicExported (2066) demo devices, simulate the periodic energy in the fake load and fake generator test event triggers, and add the 11 `TC_EEM_2_1`–`2_5` conformance tests on them.

### Changed

- [utils]: `getEnumDescription()` accepts any number or string `value`; values outside the enum return the fallback.
- [behaviors]: The Pump Configuration and Control server keeps the `PumpStatus` `Running` bit in sync with the applied speed (OnOff, LevelControl and OperationMode changes, and at startup when the pump is already on).
- [dgram]: Add an optional `cacheFlush` / `unicastResponse` flag to `dnsResponseClassToString()` and `dnsQuestionClassToString()`.
- [platform]: `--debug-platform` and `--verbose-platform` also enable the platform debug and verbose logs.
- [platform]: `ready` also waits for the `nodeLabels` storage to load.
- [core]: Log unknown `EsaState` values as `Invalid` instead of `undefined`.
- [chip]: Validate the previous EnergyEvse `FaultState` in the fault test event triggers.
- [chip]: Create the Pump (505) and WaterValve (506) demo devices with the `Pump` and `WaterValve` device classes, so the demo pump starts at level 254 and runs on `On`, and enable `PumpStatus` and `Speed` in the pump PICS.
- [matterbridge]: Bump `matterbridge` version to v.3.11.2.
- [matterbridge]: Bump `@types/node` to v.26.6.6.
- [matterbridge]: Bump `marked` to v.18.1.2.
- [matterbridge]: Bump `oxfmt` to v.0.75.0.
- [matterbridge]: Bump `oxlint` to v.1.90.0.
- [frontend]: Bump `react-router` to v.8.5.1.
- [frontend]: Bump `globals` to v.17.14.0.
- [core]: Bump `express-rate-limit` to v.8.7.2.
- [core]: Bump `werift` to v.0.26.0.
- [core]: Bump `ws` to v.8.22.1.
- [core]: Remove the unused `@types/jest` dev dependency and the `jest` types from the core tsconfigs.
- [tests]: Refactor the tests for the `no-unsafe-enum-assignment` rule of oxlint v.1.90.0: use enum members instead of numeric literals and mark the deliberately invalid enum values.
- [core]: The `/api/plugins` endpoint now fetches the plugin list from the plugin manager through the server broadcast, with a 500 error response on failure.
- [core]: The plugin API representation includes `frontendPath` and derives `hasWhiteList` and `hasBlackList` from the plugin config.
- [docs]: Read the website's npm and Docker totals from the daily badge gist and animate stats after loading.
- [core]: Don't auto-close a WebRTC session when werift 0.26.0 replaces or retires a DTLS transport during SDP negotiation.
- [frontend]: Serve the WebSocket and HTTP `/api/settings` from Matterbridge through the `matterbridge_apisettings` broadcast request instead of building the settings locally.

### Fixed

- [devices]: Remove the unreachable `undefined` fallback of `WaterValve.getCurrentLevel()` with the `Level` feature, restoring the 100% branch coverage of `waterValve.ts`.
- [frontend]: Correct inverted WindowCovering Open/Closed labels and display ClosureDimension positions as percentages. Closes [#671](https://github.com/Luligu/matterbridge/issues/671). Thanks to [@peteroettl](https://github.com/peteroettl).
- [docs]: Bind the heading text renderer to the parser for marked 18.1.2.
- [core]: Map device classes explicitly to matter.js classifications, including App to Application.
- [core]: Keep manufacturer-specific operational states across Pause and Resume in `MatterbridgeOperationalStateServer` and `MatterbridgeRvcOperationalStateServer`.
- [frontend]: Require the frontend authentication on the plugin `/plugins/<name>/api/*` routes before dispatching to `onFetch`. Closes [#676](https://github.com/Luligu/matterbridge/issues/676). Thanks to [@macjl](https://github.com/macjl).
- [behaviors]: Keep the pump stopped when its `OperationMode` or LevelControl `CurrentLevel` changes while Off; the new setpoint applies on the next `On` (Matter 1.6.1 § 5.5.5.1).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.11.1] - 2026-10-30

### Breaking changes

- [frontend]: Rename all frontend local storage keys to use the `mbf-` prefix and lowercase, hyphen-separated names to avoid possible storage key conflicts when running inside Home Assistant Ingress. As a consequence, all frontend settings will reset to their default values after updating.

### Added

- [docker]: Include matterbridge-host-health from the dev branch in the dev and bundev images.
- [core]: Add the Tapo vendor id (5010) to `getVendorIdName`.
- [WaterHeater]: Enable the `EnergyManagement` feature alongside `TankPercent` on the `WaterHeaterManagement` cluster (Matter 1.6.1 Device Library § 14.2.6, Application Cluster § 9.5.7.3-4), and add optional `tankVolume` (default `100` L) and `estimatedHeatRequired` (default `0` mWh) parameters to `WaterHeaterOptions`, `WaterHeater`, and `createDefaultWaterHeaterManagementClusterServer()`. Thanks Ludovic BOUÉ.
- [WaterHeater]: Implement `BoostStarted`/`BoostEnded` events, boost duration timer, `oneShot`, `temporarySetpoint`, `targetPercentage`, `targetReheat`, and `HeatDemand` updates in `MatterbridgeWaterHeaterManagementServer` (Matter 1.6.1 § 9.5.8).
- [chip]: Add `water-heater.pics`, `WaterHeaterManagement` test event triggers, and the 5 `WaterHeater` conformance tests (`TC_EWATERHTR_2_1`–`2_3`, `TC_WHM_1_2`, `TC_WHM_2_1`) on endpoint `1402` (`npm run chip:test:water-heater`).
- [core]: Freeze the prototypes of the BroadcastServer, ThreadsManager, Matterbridge, platform, endpoint, command handler and MatterbridgeServer classes from the cli, and of the ThreadsWrapper, WebRTC session and transport classes when their module loads, so their methods cannot be patched.
- [docker]: Add instructions in README-DOCKER on how to change the health check port and protocol without disabling it.
- [frontend]: Double-click the plugin frontend button in the plugins and devices lists to open the plugin frontend in a new tab instead of the dialog.
- [frontend]: Show the web icon on the device config button when its `configUrl` points to the device's own plugin frontend.
- [workflows]: Add the daily `badges` workflow and `scripts/badges.mjs`, which publish the all-time npm downloads and Docker pulls with one decimal (e.g. 1.1M) as shields.io endpoint badges in a gist; the READMEs use them.

### Changed

- [core]: Skip frontend startup automatically in controller mode.
- [core]: Use an automatically assigned controller port unless `--port` is explicitly provided.
- [core]: Restore controller commands using the matter.js 0.18 controller API and separate MatterbridgeController storage.
- [vscode]: Enable Git sign-off and update commit message instructions to v.1.0.1 so Git adds the trailer at commit time.
- [core]: `Matterbridge.loadInstance()` now throws when an instance is already loaded and the singleton is a true private field.
- [scripts]: Sync deep-clean, git-sync-dev, and prepublish-clean with the mb-run templates.
- [frontend]: A device `configUrl` opens in the dialog only when it points to the device's own plugin frontend. A `configUrl` pointing to another plugin's frontend hides the config button.
- [agents]: Explain in the plugin-frontend rule (v.1.0.2) why the plugin frontend must be opened at its directory URL with a trailing slash.
- [codex]: Sync `.codex/config.toml` with the mb-run template (v.1.0.6).
- [matterbridge]: Bump `matterbridge` version to v.3.11.1.
- [matterbridge]: Bump `@types/bun` to v.1.4.4.
- [matterbridge]: Bump `oxfmt` to v.0.74.0.
- [matterbridge]: Bump `oxlint` to v.1.89.0.
- [matterbridge]: Bump `oxlint-tsgolint` to v.7.0.2005.
- [frontend]: Bump `react-router` to v.8.5.0.
- [frontend]: Bump `vite` to v.8.3.5.
- [core]: Bump `multer` to v.2.5.0.
- [core]: Bump `werift` to v.0.25.2.
- [tests]: Remove redundant WebSocket error event casts after updating the Bun types.
- [buntest]: Reach 100% function and line coverage with the line-precise Bun 1.4.4 coverage report (runtimeBun, tracker, mdns, matterbridgePlatform and matterNode), and make the tracker CPU load test deterministic.

### Fixed

- [WaterHeater]: Preserve legacy positional constructor arguments; configure tank volume and estimated heat required through `WaterHeaterOptions` only.
- [frontend]: Reset Search Plugins table sorting and column visibility with the other UI preferences.
- [core]: `MatterbridgeColorControlServer` clamps a restored `colorTemperatureMireds` into the current physical min/max range at initialization, so an endpoint whose range narrowed since the value was stored no longer fails to initialize. Refs [matterbridge-hass#257](https://github.com/Luligu/matterbridge-hass/issues/257).
- [frontend]: Normalize frontend storage keys to lowercase with hyphens and align table preferences with UI reset.
- [frontend]: The search plugins dialog shows the cached plugin list at once and keeps it, with the cached totals, links and versions, when npm requests fail, and backs off when npm blocks the downloads API (a 429 reported by the browser as a network error).
- [core]: Fall back to the uid when `os.userInfo()` throws, so Matterbridge starts when run as a uid without a passwd entry (i.e. `docker run --user`). Closes [#666](https://github.com/Luligu/matterbridge/issues/666).
- [core]: The matter storage backup no longer reports success when the copy fails, and is skipped when there is no matter storage.
- [devcontainer]: Fix the Bun dev container `npm` shim: drop the npm-only flags that `bun prune` and `bun link` reject since Bun 1.4.4.
- [buntest]: Move `wssTest.test.ts` to `packages/core/buntest`, so it resolves `ws` with the Bun isolated linker.
- [thread]: Spawn `npm --version` instead of `npm list` in the Bun spawn test, which fails on the Bun isolated linker layout.
- [scripts]: `downloads.mjs` (v.2.1.0) queries an explicit 30-day date range instead of the npm `last-month` period, which returns stale data.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.11.0] - 2026-10-23

### Breaking changes

- [matter]: Bump `matter.js` to v.0.18.0 and Matter to 1.6.1. See [Matter 1.6.1 changes from 1.6.0](Matter-1.6.1.md) and [Matter.js 0.18 changes from 0.17](Matter.js-0.18.md).
- [matter]: matter.js 0.18 validates every endpoint against its declared device types (Matter 1.6.1 Core § 9.2). Matterbridge uses the `warn` mode in production: a non-conformant plugin device is logged, not refused.
- [matter]: Update the device types to Matter 1.6.1: Simple device types with mandatory application clients (e.g. On/Off Light Switch) now require the Binding cluster server, mapped to `MatterbridgeBindingServer`.

### Development Breaking changes

- [matter.js]: The CommodityMetering and CommodityTariff fields use `Ids` instead of `IDs`: `dayEntryIds`, `dayPatternIds` and `tariffComponentIds`.
- [matter.js]: Open enums (OperationalState, RvcOperationalState, Mode Base `ModeTagStruct.value`, ...) are typed as `Enum | number`: comparisons with enum members are flagged by `typescript/no-unsafe-enum-comparison`; widen the member with `as number`.
- [matter.js]: A mandatory command implemented with `Behavior.unimplemented` fails the endpoint initialization in `strict` validation mode.
- [test-utils]: `createTestEnvironment()` (vitest, jest and bun) sets the endpoint validation to `'strict'` by default, so non-conformant test devices are refused; pass `'warn'` or `'off'` to relax it. Use `addBridgedDevice()` for test devices that would be bridged.
- [test-utils]: Remove the `@matterbridge/jest-utils` and `@matterbridge/vitest-utils` packages and the `matterbridge/jest-utils`, `matterbridge/jest-utils/matter`, `matterbridge/vitest-utils` and `matterbridge/vitest-utils/matter` exports. Use `@matterbridge/test-utils` (`matterbridge/test-utils/jest`, `matterbridge/test-utils/vitest` and their `/setup` and `/matter` subpaths) instead.

### Added

- [frontend]: Add an optional tree view for device clusters with a saved Grid/Tree preference and live attribute updates. Thanks to [@RinDevJunior](https://github.com/RinDevJunior) for [PR #660](https://github.com/Luligu/matterbridge/pull/660).
- [camera]: Add `closeWebRtcSessions(device)` to `matterbridge/devices/camera` so a plugin closes its own WebRTC sessions in `onShutdown`.
- [frontend]: Add the `Auto` frontend theme, which follows the OS or browser color scheme (dark or light). The default stays `Dark`.
- [test-utils]: Add `addBridgedDevice()` to the test-utils helpers: it adds the Bridged Node device type and, when missing, the `BridgedDeviceBasicInformationServer` to a test device, like `registerDevice()` does in bridge mode.
- [matter]: Set restart required, with a log and a snackbar message, when the last fabric is removed and the server node is reset to factory defaults, since the `subscribeAttribute` listeners are lost. Closes [#657](https://github.com/Luligu/matterbridge/issues/657). Thanks Calvin Che.
- [chip]: Add `--start --local` (`npm run chip:start:local`) to `run-chip-test.mjs` to run the locally built `matterbridge:chip-test` image without pulling.

### Changed

- [workflows]: Pin GitHub workflow dispatch requests to REST API version `2026-03-10` to avoid API retirement warnings.
- [utils/scripts]: Pin GitHub data-model and Bun release requests to REST API version `2026-03-10`.
- [matterbridge]: Bump `matterbridge` version to v.3.11.0.
- [matterbridge]: Bump `@types/bun` to v.1.4.3.
- [matterbridge]: Bump `@types/node` to v.26.6.5.
- [matterbridge]: Bump `@vitest/coverage-v8` to v.5.0.5.
- [matterbridge]: Bump `jsdom` to v.30.1.3.
- [matterbridge]: Bump `marked` to v.18.1.1.
- [matterbridge]: Bump `oxfmt` to v.0.73.0.
- [matterbridge]: Bump `oxlint` to v.1.88.0.
- [matterbridge]: Bump `oxlint-tsgolint` to v.7.0.2004.
- [matterbridge]: Bump `vitest` to v.5.0.5.
- [core]: Bump `express` to v.5.3.0.
- [thread]: Bump `@zip.js/zip.js` to v.2.24.0.
- [frontend]: Add `apps/frontend` to the npm workspaces: it is now versioned with matterbridge (v.3.11.0) and published by `publish-workspaces`.
- [frontend]: Move all dependencies to devDependencies, since they are bundled by vite into `build`.
- [scripts]: Fix `pack-workspaces --dry-run` creating a tarball instead of previewing its contents.
- [scripts]: Add `buildFrontend` and run it after the clean build in `publish-workspaces`, `pack-workspaces`, `pack-monorepo`, `runMeBeforePublish`, `prepublishOnly` and `softReset`; remove `reset:all`, `softReset:all`, `softReset:bun:all` and `runMeBeforePublish:all` (the frontend coverage now runs in `runMeBeforePublish`).
- [frontend]: Bump `react` to v.19.3.1.
- [frontend]: Bump `react-dom` to v.19.3.1.
- [frontend]: Remove duplicated devDependencies (`@types/node`, `@vitest/coverage-v8`, `vitest`, `typescript`, `oxfmt`, `oxlint` and `oxlint-tsgolint`) and use the root tooling; move `jsdom` to the root devDependencies with `vitest`.
- [docker]: Add the `matterbridge-camera` and `matterbridge-webcam` plugins (dev branch) to the `dev` and `bundev` images.
- [docs]: Show npm and Docker downloads with 1 decimal in index.html and update plugins downloads to 1.3M+.
- [chip]: Build the `chip-test` docker image on the CHIP `v1.6.1-branch` and rebase the `TC_DeviceBasicComposition.py` and `Test_TC_OO_2_2.yaml` patches on it.
- [chip]: Run the SmokeCOAlarm conformance tests with the `TC_SMOKECO_2_x.py` Python tests, since `v1.6.1-branch` removed the YAML ones, on all three SmokeCOAlarm endpoints (709, 7091 and 7092).
- [chip]: Show the endpoint and the test run duration in each result line of the CHIP test summary log.

### Fixed

- [test-utils]: Report strict endpoint registration violations, including nested causes, without serializing the Matter node graph in Vitest, Jest and Bun.
- [frontend]: Update restart and update-required flags through Matterbridge broadcast requests, including plugin restart and update notifications.
- [chip]: Map the SmokeCOAlarm critical battery, hardware fault and end of service test event triggers sent by the Python tests, and start the self-test from the app-pipe `LongPress` command.
- [chip]: Patch `TC_SMOKECO_2_1.py` and `TC_SMOKECO_2_5.py` to guard the optional `ContaminationState` and `SmokeSensitivityLevel` attributes and fix misplaced `skip_step` calls.
- [chip]: Patch `Test_TC_DRLK_2_1.yaml` to restore `OperatingMode` after Step 24c, so `NoRemoteLockUnlock` no longer fails the following DoorLock tests with matter.js 0.18.
- [chip]: Patch `TC_TSTAT_4_2.py` to give the presets added by Steps 13 and 18 a unique name, as Matter 1.6.1 § 4.3.10.23.3 requires.
- [chip]: Run `TC_FAN_3_1.py` with `--no-wildcard-subscription`, so the `v1.6.1-branch` subscription check no longer times it out.
- [chip]: Poll the CHIP test app pipe every 10 ms instead of 50 ms, so `TC_RVCOPSTATE_2_3.py` no longer reads the state before the `Reset` command is applied.
- [camera]: The PTZ move commands set `MovementState` to Moving, respond, and complete on a short timer (Idle and the new `MPTZPosition`); a move received while moving fails with BUSY (Matter 1.6.1 § 11.3.7.1.4).
- [camera]: Remove the duplicate BasicInformation setup in `Camera` that briefly named it `Matterbridge Chime`.
- [camera]: Fix stale JSDoc in `CameraOptions`, `Camera` and `SnapshotCamera` describing the implemented features.
- [camera]: Remove the unused static `WeriftWebRtcSession.closeAll()`, which would close the sessions of every plugin.
- [camera]: Unref the WebRTC session diagnostics timer, so it no longer keeps the process alive.
- [ffmpeg]: Log the exit of every ffmpeg process, and warn when a WebRTC track generator exits while its track is still attached.
- [scripts]: Fix the IPv4 and IPv6 lines of `info-debian.sh` and `info-alpine.sh` outside plain Docker bridges: read `src`/`dev` from `ip route get` by keyword (Docker Desktop host networking printed `IPv4: 2`), take IPv6 from the outgoing interface instead of `eth0`, and keep only the matching family in the `hostname` fallback.
- [thermostat]: Initialize the presets thermostat running state with all outputs off. Thanks Aayush Sharma.
- [frontend]: Await the diagnostic log writes instead of a fixed 500 ms wait in `generateDiagnostic()`, so view and download of the diagnostic are faster and never read a partial file.
- [bun]: Update `buntest/wssTest.test.ts` and `README-BUN.md` for Bun 1.4.4: the `ws` client now honors top-level TLS options and `bun test --coverage` counts implicit constructors.
- [bun]: Fix the `Dockerfile.bundev` build: `bun pm pkg` has no `--workspaces`/`--include-workspace-root` flags (Bun 1.4.3 and earlier silently ignored unknown flags, Bun 1.4.4 rejects them), so strip `devDependencies` and `scripts` in the root and in each workspace.
- [matterbridge]: Write the server node storage context values in `createServerNodeContext()` only when missing or changed (as in `MatterNode`), avoiding 17 disk writes per server node at every start.

  <a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.14] - 2026-10-16

### Breaking news

Two new production plugins bring Matter cameras to Matterbridge. Both require Matterbridge 3.10.14 or newer and ffmpeg. In Docker, ffmpeg is installed automatically at start if it is not found (`autoInstallFfmpeg`, enabled by default).

- [matterbridge-camera](https://github.com/Luligu/matterbridge-camera): for network cameras that provide an RTSP stream (IP cameras, NVRs, doorbells). Cameras are configured manually with a video URL, an optional audio URL, resolution and bitrate; no discovery is performed.

- [matterbridge-webcam](https://github.com/Luligu/matterbridge-webcam): for local cameras connected to the Matterbridge host (USB webcams, built-in laptop cameras). Webcams and microphones are discovered with a single button in the frontend on Linux (v4l2), macOS (avfoundation) and Windows (dshow).

### Breaking changes

- [matterbridge]: Require Node.js 22.13.0 or newer (supported majors: 22, 24 and 26); Node.js 20 is no longer supported.

### Development Breaking changes

- [types]: `/api/clusters` uses `pluginName` and `number`; both WebSocket and platform cluster requests require `serialNumber` and `uniqueId`.
- [test-utils]: `addDevice()` and `deleteDevice()` (vitest, jest and bun) take `ticks` and `microTurns` (default 1) after `rounds`, so `pause` moves from the 4th to the 6th parameter; `rounds` now defaults to 1 (was 3).
- [test-utils]: `flushServerNode()` (vitest, jest and bun) takes a first `rounds` parameter (default 3) and passes `rounds`, `ticks`, `microTurns` and `pause` to the endpoint number persistence flush, so it can run without timer pauses.

### Development news

- [errata]: Clarification of the v.3.10.12 RVC release note: `SkipArea` conformance `[CurrentArea | Progress]` makes the command optional when either attribute is implemented (Matter 1.6.1 Core § 7.3.4; Application Cluster § 1.17.7). Advertising `SkipArea` by default is a choice in Matterbridge’s `RoboticVacuumCleaner` implementation, not a specification requirement; `SkipAreaResponse` is required when `SkipArea` is implemented.

### Added

- [core]: Add `pluginName`-targeted `platform_get_apidevices`, `platform_get_apiselectdevices` and `platform_get_apiselectentities` broadcast requests.
- [core]: Add `platform_get_apiclusters` with `pluginName` and `number` parameters to retrieve a device's cluster attributes and child endpoints in the frontend API format.
- [backend]: Fetch `/api/clusters` data from the matching platform through `platform_get_apiclusters`.
- [utils]: Add `constrainedMemory()` to `@matterbridge/utils/bun`: the container (cgroup) memory limit, or the total memory when there is none, normalized across Node.js and Bun.
- [utils]: Add `constrainedMemory` and `peakConstrainedMemory` to the `Tracker` snapshot.
- [types]: Add `constrainedMemory` to `SystemInformation`, `PlatformMatterbridge` and `SharedMatterbridge`.
- [types]: Add the `ApiSystemUpdate` type and the `system_update` WebSocket message.
- [core]: The cli broadcasts a single `system_update` WebSocket message (uptime, memory, memory limit and cpu) on each tracker snapshot.
- [test-utils]: Add `getSharedMatterbridge()`, a mocked `SharedMatterbridge` for vitest, jest and bun.
- [test-utils]: Add the `validation` parameter (`'off'`, `'warn'` or `'strict'`, default `'strict'`) to `createTestEnvironment()` in the vitest, jest and bun helpers.
- [frontend]: Add the `Memory limit` (container or cgroup constrained memory) to the system info table; it is shown only when it differs from the total memory.
- [powerSource]: Add optional `batCapacity`, `batTimeToFullCharge`, `batChargingCurrent` and `activeBatChargeFaults` parameters to `createDefaultPowerSourceRechargeableBatteryClusterServer()`.
- [Intercom]: Add the `switchOptions` option and the `addSwitch()` method for the Generic Switch child endpoints.
- [docs]: Extend [Camera](https://matterbridge.io/Camera.html) with browser peers hiding their address behind mDNS `.local` candidates, Docker Desktop UDP networking, the dev container setup, the stream resolution and allocation, the test video source and all the camera and WebRTC environment variables.
- [utils]: Add `isDocker()` in `runtimeDocker.ts` to detect a Linux container (Docker, Podman, VS Code dev containers, Codespaces) without the `--docker` parameter.
- [utils]: Add `getDockerRuntimeInfo()` (container kind, `--docker`, official image build config, bridge network) and `isDockerBridgeNetwork()` in `runtimeDocker.ts`, and `isRoot()` and `hasPasswordlessSudo()` in `runtime.ts`.

### Changed

- [core]: Honor the `extended` flag in local frontend, backend and platform device API requests.
- [frontend]: Request extended device data in HomeDevices and DevicesTable.
- [test-utils]: Set strict endpoint validation in all Matter test environment helpers.
- [core]: Set warn endpoint validation in the Matterbridge and MatterNode environments.
- [core]: Fetch platform and shared Matterbridge data after MatterNode construction.
- [core]: Return the MatterNode shared Matterbridge instance to plugin platforms.
- [core]: Bind plugin endpoint callbacks to their MatterNode instance.
- [core]: Catch and log MatterNode broadcast message handler rejections with `fireAndForget`.
- [core]: Skip unchanged values when initializing MatterNode storage contexts.
- [webrtc]: The `test` video source follows `videoResolution` and `videoBitrate` like the `webcam` and `rtsp` sources (was fixed at 640x480 and 1000 kbps).
- [webrtc]: Add `MATTERBRIDGE_TEST_VIDEO_FPS` to set the `test` video source frame rate (default 30, was fixed at 10), with a keyframe every 2 seconds.
- [webrtc]: The `webcam` video source forces a constant 30 fps output (`-fps_mode cfr -r 30`), so the bitrate cap holds on macOS avfoundation (was about 7x the configured bitrate with a gray picture).
- [ffmpeg]: `installFfmpeg()` also works without root through passwordless sudo (`sudo -n`), as in a dev container.
- [ffmpeg]: Resolve the Homebrew ffmpeg on Apple Silicon (`/opt/homebrew/bin/ffmpeg`), which is not on the `PATH` of a launchd service.
- [matterbridge]: Bump `matterbridge` version to v.3.10.14.
- [matterbridge]: Bump `marked` to v.18.1.0.
- [matterbridge]: Bump `oxfmt` to v.0.72.0.
- [matterbridge]: Bump `oxlint` to v.1.87.0.
- [core]: Bump `express-rate-limit` to v.8.7.1.
- [core]: Bump `werift` to v.0.25.0.
- [thread]: Bump `@zip.js/zip.js` to v.2.23.0.
- [core]: Remove the legacy `cpu_update`, `memory_update` and `uptime_update` WebSocket messages, the `wssSend*Update` methods and the matching `cliEmitter` events (replaced by `system_update`).
- [types]: `SharedMatterbridge.systemInformation` is now a read-only `Pick` of `SystemInformation`.
- [utils]: `Tracker` reads its flags with the `hasParameter` helpers; the verbose start log groups the CPUs by model and also logs the memory limit and the uptimes.
- [frontend]: Rename system info labels to `Host memory`, `Process rss` and `Process heap`.
- [frontend]: Show the full (not compact) system info table on mobile.
- [frontend]: Remove `matterbridge-camera` and `matterbridge-webcam` from the plugin ignore list so they can be searched and installed.
- [frontend]: Bump `frontend` version to v.3.6.5.
- [frontend]: Bump `@mui/material` to v.9.5.0.
- [frontend]: Bump `@mui/icons-material` to v.9.5.0.
- [frontend]: Bump `@vitejs/plugin-react` to v.6.1.2.
- [frontend]: Bump `jsdom` to v.30.1.2.
- [frontend]: Bump `vite` to v.8.3.4.
- [frontend]: Bump `oxfmt` to v.0.72.0.
- [frontend]: Bump `oxlint` to v.1.87.0.
- [tests]: Use `getSharedMatterbridge()` in the matterNode tests, add the `cliHistory` bun test and include `cliHistory` in the bun coverage.
- [tests]: Consolidate CLI error tests and speed up the suite by mocking Matterbridge imports and replacing fixed delays.
- [tests]: Use fake timers in the windowCovering movement and doorLock relock tests, and drop the duplicated timed windowCovering tests from `matterbridgeEndpoint-matterjs`.
- [tests]: Add the bun tests of all the device classes (`packages/core/buntest/devices`), with zero-pause test helpers.
- [tests]: Add an exact `forEachAttribute` attribute snapshot to every device class test (device and child endpoints) to catch matter.js drifts, and drop the per-attribute type checks already covered by the snapshot.
- [tests]: Move the root `matterTest` bun test to port 15000 (was colliding with the intercom test).
- [vscode]: Add the `Buntest: <Area>` tasks and `Buntest: All`.
- [tests]: Drop the cluster behavior tests from `matterbridgeEndpoint-matterjs` (covered by the behaviors and devices suites) and cover the remaining `MatterbridgeEndpoint` branches.
- [bun]: Document in [README-BUN.md](./README-BUN.md) known issues that `bun test --coverage` never counts implicit class constructors as called (upstream [oven-sh/bun#42730](https://github.com/oven-sh/bun/issues/42730)).

### Fixed

- [core]: Use the compliant TiltOnlyInteriorBlind end product type for tilt-only window coverings.
- [tests]: Prevent test output leakage.
- [core]: Don't answer an aborted download with a 500: on Bun 1.4.3 it threw an uncaught `ERR_HTTP_HEADERS_SENT` (oven-sh/bun#44925).
- [test-utils]: `addDevice()` and `deleteDevice()` passed `pause` as the `ticks` argument of `flushAllEndpointNumberPersistence()`, adding ~60ms to every call.
- [core]: `setWindowCoveringCurrentTargetStatus()` threw a conformance error on a tilt only window covering: it now sets the tilt positions when the server has no Lift feature.
- [BatteryStorage]: Set the mandatory `BatCapacity`, `BatTimeToFullCharge`, `BatChargingCurrent` and `ActiveBatChargeFaults` on the battery Power Source (Matter 1.6.1 Device Library § 14.4.6.2), with the new `batCapacity` option.
- [Intercom]: Add the mandatory Generic Switch child endpoint with a momentary switch (Matter 1.5.1 Intercom revision 2, Device Library § 16.4.4 and § 16.4.8).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.13] - 2026-10-09

### Added

- [thread]: Add the Backend thread entry point.
- [test-utils]: Add `resetTest()` (vitest, jest and bun): it restores the spies, `process.argv` and `process.env`, and lets `setupTest()` run again for the same name.
- [test-utils]: Add `getFreePort()`: it returns a free TCP, UDP4 or UDP6 port from the OS.
- [test-utils]: Add the `/vitest/setup`, `/vitest/matter`, `/jest/setup`, `/jest/matter`, `/buntest/setup` and `/buntest/matter` subpaths: `setup` loads only the setup helpers and spies, without matter.js. The `/vitest`, `/jest` and `/buntest` subpaths still export both.
- [core]: Re-export the new `test-utils` subpaths as `matterbridge/test-utils/{vitest,jest,buntest}/{setup,matter}`.
- [core]: Export the ffmpeg helpers (`hasFfmpeg`, `runFfmpeg`, `redactSource`) from `matterbridge/behaviors`.
- [core]: Add `listWebcams()` to the ffmpeg helpers: it discovers the webcams with avfoundation (macOS), dshow (Windows) or v4l2 (Linux).
- [core]: Add `playWebcam()` and `getPlayWebcamArgs()` to the ffmpeg helpers: they play a webcam in an ffplay window with the input format of the current platform.
- [core]: Add `installFfmpeg()` to the ffmpeg helpers: on Linux with root privileges it installs the full ffmpeg package with `apk` or `apt-get` and resolves it again.

### Changed

- [thread]: Run zip.js without web workers, so the ArchiveCommand thread exits right away on Bun instead of 5 seconds later.
- [core]: Import the test helpers from the `test-utils` `/vitest/setup` and `/vitest/matter` subpaths instead of `/vitest`.
- [dgram]: Use `@matterbridge/test-utils` in the tests instead of the local `vitest/setupTest.ts` and `vitest/freePort.ts`, and add it to the devDependencies.
- [utils]: Use `@matterbridge/test-utils` in the tests instead of the local `vitest/setupTest.ts`, and add it to the devDependencies.
- [thread]: Use `@matterbridge/test-utils` in the tests instead of the local `vitest/setupTest.ts`, `vitest/freePort.ts` and `vitest/flushAsync.ts`, and add it to the devDependencies.
- [test-utils]: `setupTest()` (vitest, jest and bun) throws on names shorter than four characters or with characters other than letters, digits, `_` and `-`.
- [test-utils]: `setupTest()` and `setDebug()` (vitest, jest and bun) share one spy installer that restores every spy first, so `setupTest(name, true)` after a mocked setup no longer keeps the output silenced.
- [test-utils]: `setupTest()` (vitest, jest and bun) ignores a second call with the same suite name, and `setDebug()` ignores calls made before `setupTest()`; both write a warning to stderr.
- [utils]: Bump Tracker to 1.1.0.
- [utils]: Use Bun process memory footprint in tracker RSS readings when available, with a safe RSS fallback.
- [utils]: Add `memoryFootprint()` to runtimeBun (Bun memory footprint, falling back to `process.memoryUsage().rss`).
- [core]: Use `memoryFootprint()` for the system information RSS.
- [core]: Refresh the variable system information (memory, uptime) in `Matterbridge.getApiSettings()`.
- [frontend]: Enable https and wss with `--ssl`, `--tls` or `--mtls` (same as the backend); `--mtls` alone now also enables https and wss.
- [core]: Remove the unused `lastOsCpuUsage`, `lastProcessCpuUsage` and their setters from `cliEmitter`; `Frontend.getApiSettings()` reports 0 cpu usage like `Matterbridge.getApiSettings()`.
- [thread]: Include the worker thread ID in periodic status logs.
- [matterbridge]: Bump `matterbridge` version to v.3.10.13.
- [scripts]: Sync the generic scripts (`clean`, `deep-clean`, `prepublish-clean`, `create-release`, `downloads`, `git-status`, `git-sync-dev`, `prune-releases`, `prune-tags`, `remove-workflows`, `version`) to v.2.0.0 and add `bun-bundle` from matterbridge-native.
- [matterbridge]: Bump `@types/node` to v.26.6.4.
- [core]: Bump `@types/node` to v.26.6.4.
- [dgram]: Bump `@types/node` to v.26.6.4.
- [jest-utils]: Bump `@types/node` to v.26.6.4.
- [test-utils]: Bump `@types/node` to v.26.6.4.
- [thread]: Bump `@types/node` to v.26.6.4.
- [types]: Bump `@types/node` to v.26.6.4.
- [utils]: Bump `@types/node` to v.26.6.4.
- [vitest-utils]: Bump `@types/node` to v.26.6.4.
- [frontend]: Bump `frontend` version to v.3.6.4.
- [frontend]: Bump `@rjsf` to v.6.11.0.
- [frontend]: Bump `@types/node` to v.26.6.4.
- [frontend]: Bump `globals` to v.17.13.0.
- [frontend]: Bump `vite` to v.8.3.2.
- [core]: Reachability of devices without `BridgedDeviceBasicInformation` reads the owner server node `basicInformation.reachable` instead of returning true in childbridge mode.
- [core]: The session `lastInteractionTimestamp` and `lastActiveTimestamp` in the matter API data are now ISO 8601 strings (empty when not available).

### Fixed

- [core]: Fix the missing space after the illuminance value in the device cluster text.
- [core]: Fix the mode label in the device cluster text: read the `supportedModes` of the same mode cluster instead of relying on the attribute order.
- [devcontainer]: Fix `post-create.sh` creating `apps/frontend/node_modules` when it does not exist; only chown it if present.
- [core]: Fix `MatterNode.removeBridgedEndpoint()` for server mode endpoints: stop, destroy and remove the dependant MatterNode instead of deleting the endpoint.
- [core]: Fix the the global node_modules check when switching from bun to node.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.12] - 2026-10-02

### Breaking changes

- [rvc]: The ServiceArea cluster of every RoboticVacuumCleaner now always advertises the `SkipArea` command (and its `SkipAreaResponse`), even when the ProgressReporting feature is not enabled. Its conformance is `[CurrentArea | Progress]` (Matter 1.6.1 § 1.17.7) and the RVC always has `CurrentArea`. Plugins should register a `skipArea` command handler and stop operating in the skipped area: without it, the command only gets validated and answers Success while the device keeps operating there.

### Added

- [refrigerator]: Add the `RefrigeratorAndTemperatureControlledCabinetMode.changeToMode` command handler, so plugins now receive the Refrigerator mode changes.
- [oven]: Add the `OvenMode.changeToMode`, `OvenCavityOperationalState.start` and `OvenCavityOperationalState.stop` command handlers, so plugins now receive the Oven commands.
- [bun]: Bun support is now available for production use, either as a [standalone installation](README-BUN.md#run-matterbridge-with-bun) on a host with only Bun installed or through the [`bun`](./README-BUN.md#run-matterbridge-with-the-bun-docker-hub-image) and `bundev` Docker images. Three months of testing found no issues and showed substantial improvements in speed and efficiency. Next releases will switch the repository to use bun as package manager and to bundle, pack and publish.
- [dgram]: Add `isFirstOnPort()` to `mdns.ts` (v.1.1.1) to check that no other socket is bound to the mDNS port (RFC 6762 §15.1), with its `mdns.port.test.ts` test.
- [frontend]: Add and expand unit tests for `QRDiv` node switching, stale message handling, pairing commands, fabric removal, session counts, and clipboard fallbacks.
- [frontend]: Expand `SearchPluginsDialog` tests for selection and reset on reopen, npm cache validation, metadata and version loading, download retries, request cancellation, link validation, and mobile layout.
- [frontend]: Expand `ConfigPluginDialog` tests for form submission and cancellation, missing configuration, schema UI properties, custom RJSF templates and widgets, and WebSocket response filtering.
- [frontend]: Add and expand `Header`, `HomePlugins`, and `HomeLogs` tests for connection state, WebSocket listener lifecycle, controls and links, plugin metadata and frontends, and log preferences.
- [frontend]: Add `InstallProgressDialog` and `NetworkConfigDialog` tests for rendering, actions, close behavior, saved preferences, scrolling, and network configuration state.
- [frontend]: Add `MatterbridgeInfoTable` and `SystemInfoTable` tests for field formatting and filtering, compact layout, runtime information, updates, and close behavior.
- [frontend]: Add `WebSocketLogs` tests for badge colors and metadata, message updates, auto-scroll throttling, hover and touch behavior, and pending scrolls after unmount.
- [frontend]: Add `WebSocketProvider` tests for connection state, authentication, message validation and routing, listener lifecycle, log filtering and buffer limits, UI notifications, heartbeat timeouts, and reconnection retries.
- [agents]: Add [`commit message instructions`](.github/commit-message-instructions.md) v.1.0.0 for the VS Code Copilot "Generate Commit Message" button (Conventional Commits).

### Changed

- [vscode]: Update `.vscode/settings.json` to v.1.0.14: point the Copilot "Generate Commit Message" button to `.github/commit-message-instructions.md`, ask before running `mb-run` and before dependency installs and removals, and approve `find`, `bun test`, `npm run test:watch` and `npm run test:verbose`.
- [antigravity]: Update `.antigravity/settings.json` to v.1.0.5: ask before running `mb-run`, allow `find` and the read-only git commands, and remove the obsolete sandboxing comments.
- [scripts]: Update `scripts/clean.mjs` and `scripts/deep-clean.mjs` to v.1.3.0: add `--help` and `--version` and reject unknown arguments.
- [scripts]: Remove the obsolete `eslint-disable` comments from the vendored scripts, the workspace `downloads.mjs` scripts and the repository scripts.
- [data-model]: Emit `oxlint-disable typescript/no-empty-object-type` instead of the obsolete `eslint-disable` in the generated `matterClusterTypes.ts`.
- [styleguide]: Update [`STYLEGUIDE.md`](STYLEGUIDE.md) to v.1.1.0: align it with the lint and format config and add the Commit Messages and Changelog sections.
- [matterbridge]: Bump `matterbridge` version to v.3.10.12.
- [matterbridge]: Bump `@types/node` to v.26.6.3.
- [matterbridge]: Bump `vitest` to v.5.0.3.
- [matterbridge]: Bump `@vitest/coverage-v8` to v.5.0.3.
- [matterbridge]: Bump `marked` to v.18.0.14.
- [matterbridge]: Bump `oxfmt` to v.0.71.0.
- [matterbridge]: Bump `oxlint` to v.1.86.0.
- [matterbridge]: Bump `oxlint-tsgolint` to v.7.0.2003.
- [core]: Bump `ws` to v.8.22.0.
- [core]: Bump `@types/ws` to v.8.18.2.
- [core]: Bump `@types/multer` to v.2.3.0.
- [types]: Suppress the new oxlint `no-generated-empty-object-type` rule in `broadcastServerTypes.ts`.
- [dgram]: Update `mdns.ts` to v.1.1.0: `sendQuery` and `sendResponse` accept optional answers (known answers in queries), authorities and additionals, records accept an optional `flush` flag, and add the `DnsHeaderFlag` enum and the `MDNS_MAX_MESSAGE_LENGTH` and `MDNS_MAX_RESOURCE_RECORD_LENGTH` constants.
- [dgram]: `sendQuery` and `sendResponse` in `mdns.ts` compress DNS names (RFC 6762 §18.14), including the names in PTR and SRV rdata.
- [dgram]: Update `dgram.ts` to v.1.0.7: log socket lifecycle and traffic messages at debug level instead of info.
- [dgram]: Use the Node.js `SocketType` type in `dgram.ts`, `coap.ts`, `mdns.ts`, `multicast.ts` and `unicast.ts`.
- [scripts]: Update `clean.mjs` and `deep-clean.mjs` to v.1.2.0: log every removed path under its directory with a red dash (the emptied `.cache` and `node_modules` contents as a single entry with their count), print the script version and a final summary with the elapsed time, and honor `NO_COLOR` and redirected output.
- [thread]: Bump `@zip.js/zip.js` to v.2.22.0.
- [utils]: Update `runtimeBun.ts` to v.1.0.1: `sleep()` on Node now uses `setTimeout` from `node:timers/promises`.
- [frontend]: Bump `frontend` version to v.3.6.3.
- [frontend]: Require 100% line and function coverage in `test:coverage`.
- [devcontainer]: Update `post-create.sh` to v.2.3.0: add the workspace to the git `safe.directory` list to avoid the "detected dubious ownership" error on macOS bind mounts.
- [frontend]: Bump `@types/node` to v.26.6.3.
- [frontend]: Bump `jsdom` to v.30.1.1.
- [frontend]: Update the `MbfWindow` test expectations for jsdom's numeric computed `font-weight` values.
- [frontend]: Bump `vite` to v.8.3.1.
- [frontend]: Bump `vitest` to v.5.0.3.
- [frontend]: Add `@vitest/coverage-v8` v.5.0.3 to the devDependencies instead of resolving it from the root workspace.
- [frontend]: Bump `oxfmt` to v.0.71.0.
- [frontend]: Bump `oxlint` to v.1.86.0.
- [frontend]: Bump `oxlint-tsgolint` to v.7.0.2003.

### Fixed

- [waterHeater]: Narrow server endpoints and forward command context and completed command observables.
- [mediaHelpers]: Correct server log context and forward command context and completed command observables.
- [electricalUtilityMeter]: Narrow commodity server endpoints and forward command context and completed command observables.
- [closure]: Correct ClosureControl and ClosureDimension server endpoint context, command emissions and specification comments.
- [evse]: Emit completed EVSE commands to subscribers and return empty status text for unsupported modes.
- [matterbridge]: Raise the server node close timeout from 10 to 30 seconds, so a restart no longer starts the new server node while the old one still holds port 5540 (fixes `TC_AVSUM_2_9`).
- [behaviors]: Align the Camera AV Stream Management, Camera AV Settings User Level Management and WebRTC Transport Provider server messages and Matter 1.6.0 spec comments with the server endpoint context rules.
- [behaviors]: The Boolean State Configuration, Smoke CO Alarm, Mode Select, Device Energy Management, Device Energy Management Mode and Temperature Alarm servers narrow `endpoint` and emit the command observable for every completed command, and the Binding, Occupancy Sensing, Pump Configuration and Control and Switch servers narrow `endpoint`.
- [behaviors]: The Window Covering, Operational State and Valve Configuration and Control servers narrow `endpoint` and emit the command observable for every completed command.
- [doorLock]: `MatterbridgeDoorLockServer` narrows `endpoint` and emits the command observable for every completed command, including getter responses supplied by the plugin.
- [roboticVacuumCleaner]: Add the endpoint context to the RVC Run Mode, Clean Mode and Operational State server messages, forward their commands with the action context, narrow `endpoint`, emit the command observables and add Matter 1.6.0 spec comments.
- [serviceArea]: `MatterbridgeServiceAreaServer` narrows `endpoint` and emits the command observable for an accepted SelectAreas.
- [waterTankLevelMonitoring]: `ResetCondition` now resets Condition to 0 instead of 100 when DegradationDirection is Up (Matter 1.6.0 § 2.8.6.2), and the server narrows `endpoint` and emits the command observable.
- [fanControl]: `createBaseFanControlClusterServer()` and `createOnOffFanControlClusterServer()` now use a featureless `MatterbridgeFanControlServer` instead of the plain matter.js server, so the Fan Control attribute rules (Matter 1.6.0 § 4.4.6) also apply to the Extractor Hood and to base and On/Off fans.
- [filterMonitoring]: `ResetCondition` now resets Condition to 0 instead of 100 when DegradationDirection is Up (Matter 1.6.0 § 2.8.6.2), and the HEPA and Activated Carbon filter monitoring servers narrow `endpoint` and emit the command observable.
- [behaviors]: The Thermostat, Fan Control and Identify servers now emit their command observables to `subscribeCommand()` listeners, and the Thermostat, Fan Control, Identify and Power Source servers narrow `endpoint` instead of casting it.
- [temperatureControl]: `SetTemperature` now rejects an out-of-range TargetTemperatureLevel or TargetTemperature, and a TargetTemperature not aligned to Step, with CONSTRAINT_ERROR instead of accepting it, and a missing field with INVALID_COMMAND (Matter 1.6.0 § 8.2.6.1).
- [temperatureControl]: Add the endpoint context to the temperature control server messages, forward SetTemperature with the action context, narrow `endpoint`, emit the command observable and add Matter 1.6.0 spec comments.
- [refrigerator]: `ChangeToMode` with an unknown mode now responds `UnsupportedMode` instead of `InvalidInMode` (Matter 1.6.0 § 1.10.7.1.1).
- [refrigerator]: `MatterbridgeRefrigeratorAndTemperatureControlledCabinetModeServer` now runs the base initialization, which requires an Auto mode in SupportedModes (Matter 1.6.0 § 8.7.6.1).
- [refrigerator]: Add the endpoint context to the Refrigerator mode server messages, narrow `endpoint`, emit the command observable and add Matter 1.6.0 spec comments.
- [dishwasher]: `MatterbridgeDishwasherModeServer` keeps the configured CurrentMode at startup instead of forcing mode 2, and runs the DishwasherModeServer initialization, which requires a Normal mode (Matter 1.6.0 § 8.3.6.1).
- [dishwasher]: Dead front now sets CurrentMode to the Normal-tagged mode instead of the hard-coded mode 2.
- [dishwasher]: Add the endpoint context to the Dishwasher Mode server messages, forward ChangeToMode with the action context, narrow `endpoint`, emit the command observables and add Matter 1.6.0 spec comments.
- [oven]: `Stop` while Stopped and `Start` while Running now respond NoError and take no further action (Matter 1.6.0 § 1.14.6.2 and § 1.14.6.3).
- [oven]: `MatterbridgeOvenModeServer` now runs the OvenModeServer initialization, which requires a Bake mode in SupportedModes (Matter 1.6.0 § 8.11.6.1).
- [oven]: Add the endpoint context to all Oven server logs, narrow `endpoint`, emit the command observables and add Matter 1.6.0 spec comments.
- [laundry-washer]: Normalize server endpoint messages and emit successful mode changes after plugin forwarding and state updates.
- [laundry-washer]: `MatterbridgeLaundryWasherModeServer` now runs the LaundryWasherModeServer initialization, which requires a Normal mode in SupportedModes (Matter 1.6.0 § 8.5.6.1).
- [laundry-washer]: Dead front now sets CurrentMode to the Normal-tagged mode instead of the hard-coded mode 2.
- [laundry-dryer]: Add `MatterbridgeLaundryDryerControlsServer`, which rejects a SelectedDrynessLevel not in SupportedDrynessLevels with CONSTRAINT_ERROR (Matter 1.6.0 § 8.9.5.2).
- [dgram]: Fix `encodeDnsName` in `mdns.ts` writing the character count instead of the UTF-8 byte length of each label, which corrupted packets with non-ASCII names.
- [frontend]: Fix React Compiler `react/immutability` rule flags.
- [frontend]: Fix React Compiler `react/set-state-in-effect` rule flags.
- [frontend]: Fix React Compiler `react/hooks` rule flags.
- [frontend]: Fix React Compiler `react/refs` rule flags.
- [microwaveOven]: `AddMoreTime` now rejects an invalid TimeToAdd with CONSTRAINT_ERROR and adds TimeToAdd to the Operational State `CountdownTime` (Matter 1.6.0 § 8.13.6.3.2).
- [microwaveOven]: `SetCookingParameters` now rejects a CookMode not in SupportedModes with CONSTRAINT_ERROR and validates after forwarding to the plugin.
- [microwaveOven]: Add the endpoint context to all `MatterbridgeMicrowaveOvenControlServer` logs and errors, narrow `endpoint` and emit the command observable.
- [microwaveOven]: `AddMoreTime` now rejects the command with INVALID_IN_STATE while the Operational State is Error (Matter 1.6.0 § 8.13.6.3.2).
- [microwaveOven]: `SetCookingParameters` now rejects the command with INVALID_IN_STATE unless the Operational State is Stopped (Matter 1.6.0 § 8.13.6.2.6).
- [closure]: `MoveTo` completion now reports `SecureState` true only when the closure is both FullyClosed (Positioning) and latched (MotionLatching) (Matter 1.6.0 § 5.4.6.5.4).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.11] - 2026-09-25

### Development Breaking Changes

- [matter]: Generate the Matter 1.6.1 data model with the data model script. See [Matter 1.6.1 changes from 1.6.0](Matter-1.6.1.md) for delta from 1.6.0.

### Added

- [matter]: Add the [Matter 1.6.1 changes from 1.6.0](Matter-1.6.1.md) document.
- [frontend]: Add loading messages in HomeDevices.
- [devcontainer]: Add Dev Container 2.1.1.

### Changed

- [matterbridge]: Bump `matterbridge` version to v.3.10.11.
- [matterbridge]: Bump `@types/node` to v.26.6.1.
- [matterbridge]: Bump `vitest` to v.5.0.1.
- [matterbridge]: Bump `@vitest/coverage-v8` to v.5.0.1.
- [matterbridge]: Bump `oxlint-tsgolint` to v.7.0.2002.
- [matter]: Update the data model script to support Matter 1.6.1 generation (new `systime-ms` datatype mapped to `SystimeMs`).
- [frontend]: Bump `frontend` version to v.3.6.2.
- [frontend]: Bump `@rjsf` to v.6.10.1.
- [frontend]: Bump `react-router` to v.8.4.0.
- [frontend]: Bump `@types/node` to v.26.6.1.
- [frontend]: Bump `vitest` to v.5.0.1.
- [frontend]: Bump `oxlint-tsgolint` to v.7.0.2002.

### Fixed

- [test-utils]: Fix test-utils typecheck.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.10] - 2026-09-18

### Development News

- [chip]: Chime endpoint 1607 CHIP conformance is green ✅ for all automated harness tests covering the `Chime` cluster, including the optional `ChimeID` field of the `PlayChimeSound` command (`TC_CHIME_2_5.py`) and the `ChimeStartedPlaying` event (`TC_CHIME_2_6.py`).
- [chip]: Momentary Switch endpoint 606 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Switch` cluster, including the `MomentarySwitch`, `MomentarySwitchRelease`, `MomentarySwitchLongPress` and `MomentarySwitchMultiPress` features, with its own `generic-switch-momentary.pics`.
- [chip]: Latching Switch endpoint 6061 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Switch` cluster `LatchingSwitch` feature, with its own `generic-switch-latching.pics`.
- [chip]: Generic Switch Button1 endpoint 6063 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Switch` cluster on a single-press momentary switch, with its own `generic-switch-single.pics`.
- [chip]: Doorbell endpoint 1609 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Switch` cluster on the mandatory single-press momentary switch of the Doorbell device type.
- [chip]: Camera endpoint 1601 CHIP conformance is green ✅ for all applicable automated harness tests covering the `CameraAvStreamManagement` cluster, including the `Video`, `Audio` and `Snapshot` features and the allocated stream and stream usage priority persistence tests (`TC_AVSM_2_18.py` to `TC_AVSM_2_21.py`), which reboot the DUT mid-test through `createChipTestRestartFlag()`, with its own `camera-av-stream-management.pics`.
- [chip]: PTZ Camera endpoint 16011 CHIP conformance is green ✅ for all applicable automated harness tests covering the `CameraAvSettingsUserLevelManagement` cluster `MechanicalPan`, `MechanicalTilt`, `MechanicalZoom`, `MechanicalPresets` and `DigitalPTZ` features, including the `MPTZPosition`, `MPTZPresets` and `DPTZStreams` persistence test (`TC_AVSUM_2_9.py`), which reboots the DUT mid-test through `createChipTestRestartFlag()`.
- [chip]: Camera endpoint 1601 CHIP conformance is green ✅ for all applicable automated harness tests covering the `WebRtcTransportProvider` cluster, i.e. the full `SolicitOffer`, `ProvideOffer`, `ProvideAnswer`, `ProvideICECandidates` and `EndSession` command set and the `CurrentSessions` attribute (`TC_WEBRTCP_2_1.py` to `TC_WEBRTCP_2_32.py`).

### Added

- [demoDevices]: Add all the Chapter 16 Camera device types: Camera on endpoint 1601, a second PTZ Camera exposing the optional `CameraAvSettingsUserLevelManagement` cluster on endpoint 16011, the composed Floodlight Camera on endpoint 1602 (Camera 16021 and On/Off Light 16022), the composed Video Doorbell on endpoint 1603 (Camera 16031 and Doorbell 16032), Intercom on endpoint 1604, Audio Doorbell on endpoint 1605, Snapshot Camera on endpoint 1606, Chime on endpoint 1607, Camera Controller on endpoint 1608 and Doorbell on endpoint 1609. Endpoint 1601 keeps the plain defaults, while the other endpoints activate the two options adding an optional cluster: `ptz` (Camera AV Settings User Level Management on the Camera endpoints) and `identifyType` (Identify where it is optional, i.e. Camera, Intercom, Snapshot Camera and Chime).
- [CameraAvSettingsUserLevelManagement]: Add the `MechanicalPresets` feature to `MatterbridgeCameraAvSettingsUserLevelManagementServer`: the `MaxPresets` and `MPTZPresets` attributes and the `MPTZMoveToPreset`, `MPTZSavePreset` and `MPTZRemovePreset` commands, implemented per Matter 1.6.0 § 11.3.7.3, § 11.3.7.4 and § 11.3.7.5. The `Camera` device type takes a new `maxPresets` option (default 5).
- [CameraAvSettingsUserLevelManagement]: Add the `DigitalPTZ` feature to `MatterbridgeCameraAvSettingsUserLevelManagementServer`: the `DPTZStreams` attribute and the `DPTZSetViewport` and `DPTZRelativeMove` commands, implemented per Matter 1.6.0 § 11.3.7.6 and § 11.3.7.7.
- [ColorControl]: Add startUpColorTemperatureMireds to ColorControl cluster helpers.
- [matterbridge]: Add isSoftwareUpdateBoot and revert matter.js exclusion of startUpOnOff, startUpCurrentLevel and startUpColorTemperatureMireds in bridged devices.

### Changed

- [matterbridge]: Bump `matterbridge` version to v.3.10.10.
- [matterbridge]: Bump `@types/node` to v.26.5.1.
- [matterbridge]: Bump `@types/bun` to v.1.4.2.
- [matterbridge]: Bump `marked` to v.18.0.13.
- [matterbridge]: Bump `oxfmt` to v.0.68.0.
- [matterbridge]: Bump `oxlint` to v.1.83.0.
- [matterbridge]: Bump `multer` to v.2.4.0.
- [test-utils]: Bump `@types/bun` to v.1.4.2.
- [utils]: Bump `@types/bun` to v.1.4.2.
- [thread]: Bump `@zip.js/zip.js` to v.2.15.0.
- [frontend]: Bump `frontend` version to v.3.6.1.
- [frontend]: Bump `@rjsf/core` to v.6.10.0.
- [frontend]: Bump `@rjsf/utils` to v.6.10.0.
- [frontend]: Bump `@rjsf/validator-ajv8` to v.6.10.0.
- [frontend]: Bump `react` to v.19.3.0.
- [frontend]: Bump `react-dom` to v.19.3.0.
- [frontend]: Bump `@types/node` to v.26.5.1.
- [frontend]: Bump `@types/react` to v.19.3.0.
- [frontend]: Bump `@types/react-dom` to v.19.3.0.
- [frontend]: Bump `vite` to v.8.3.0.
- [frontend]: Bump `oxfmt` to v.0.68.0.
- [frontend]: Bump `oxlint` to v.1.83.0.
- [docker]: Change the base image of the **s6-rc-legacy** docker image from `node:22-bullseye-slim` to `node:22-bookworm-slim`. Debian 11 (bullseye) reached end of life on 2026-08-31 and its security `Release` file expired on 2026-09-07, breaking `apt-get update` during the build. Debian 12 (bookworm) still provides the `armhf` port and `node:22` still publishes `linux/arm/v7`, so `arm64`, `amd64` and `arm/v7` support is unchanged.
- [MatterbridgeEndpoint]: `createDefaultBridgedDeviceBasicInformationClusterServer()` takes a new optional trailing `productId` parameter and reports it on the `BridgedDeviceBasicInformation` cluster when it is a valid uint16. `ProductId` had `disallowConform` on this cluster up to Matter 1.3, but Matter 1.4 (cluster revision 4) changed it to `describedConform` (optional when bridging Matter devices), so it is now spec compliant to report it. The parameter is optional and appended at the end of the signature, so all the existing call sites are unaffected and the attribute stays absent unless a caller opts in. It is also passed through by `deserialize()` and by `MatterbridgePlatform`, so a stored device doesn't lose its `productId`. Thanks Ludovic BOUÉ.

### Fixed

- [WebRtcTransportProvider]: `MatterbridgeWebRtcTransportProviderServer` now invokes `ICECandidates` on the peer's `WebRtcTransportRequestor`, so the camera trickles its own ICE candidates as Matter 1.6.0 § 11.4.3.1 and § 11.4.3.2 expect. Only `Offer`, `Answer` and `End` were ever invoked before, so a controller that waits for the trickle command instead of reading the candidates out of the SDP never saw them. The candidates are sent in reply to the peer's own `ProvideICECandidates`, which is the signal that it has applied our SDP as its remote description: pushing them straight after the `Offer`/`Answer` reaches a peer mid-negotiation, and a libdatachannel based controller aborts on that. A peer that never trickles is unaffected, since the candidates are also embedded in the `Offer`/`Answer` SDP.
- [WebRtcTransportProvider]: `MatterbridgeWebRtcTransportProviderServer.provideOffer()` now responds with `RESOURCE_EXHAUSTED` and rolls back the new session when it would exceed the concurrent session capacity, per Matter 1.6.0 § 11.5.6.3. It previously shared `solicitOffer()`'s behavior of accepting the session and ending it afterwards with `OutOfResources`, which § 11.5.6.1 defines for `SolicitOffer` only. `solicitOffer()` is unchanged.
- [matterbridge]: The root directory is now resolved by probing the install layout on the file system instead of guessing it from the runtime and from a fixed number of parent directories.
- [matterbridge]: Fix `ENOENT ... /apps/frontend/package.json` when `matterbridge` is started on node from a bun global install, and the same wrong root directory on any hoisted (flat) install and on a repository directory not named `matterbridge`.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.9] - 2026-09-11

### Development News

- [chip]: EVSE Complete endpoint 14011 CHIP conformance is green ✅ for all automated harness tests covering the `EnergyEvse` and `EnergyEvseMode` clusters, including the optional `SoCReporting`, `PlugAndCharge`, `Rfid`, and `V2X` features.

### Added

- [MatterbridgeEndpoint]: Add `subscribeCommand(cluster, command, listener)`, the command counterpart of `subscribeAttribute()`. It takes the cluster in all the supported shapes (`Behavior.Type`, `ClusterType`, `ClusterId` or the cluster name string), is typed on the command name and on the request payload for the `Behavior.Type` and `ClusterType` overloads, and calls the listener with a single payload holding the `command`, the `cluster`, the `request`, the `endpoint` and the Matter action `context` of the invoke. It is the same payload of `addCommandHandler()` without `attributes`, since the listener is notified after the cluster state has already been updated. The command observable is added on demand to the events object of the cluster, so a subscribed command is also reachable as `endpoint.events.<cluster>.<command>$executed` and, from inside a cluster server behavior, as `this.events.<command>$executed`. Differently from `addCommandHandler()`, which is called first and always receives the raw incoming command, the subscribers are notified by the cluster server as the last action of the command implementation, after the command has been validated and the cluster state updated, so a rejected or discarded command does not notify them. Command notifications are supported by the Chime, Camera AV Stream Management, Camera AV Settings User Level Management, WebRTC Transport Provider and WebRTC Transport Requestor servers.
- [Evse]: `Evse`/`EvseOptions` accept new optional constructor options enabling the remaining `EnergyEvse` cluster features: `stateOfCharge`/`batteryCapacity` (SoCReporting), `vehicleId` (PlugAndCharge), `rfid` (Rfid, adds the `Rfid` event and the new `triggerRfidEvent()` helper), and `v2x` (V2X, adds the `EnableDischarging` command). `esaCanGenerate` is also now exposed to the child `DeviceEnergyManagement` endpoint for V2X-capable (export-capable) EVSEs. All features are opt-in and disabled by default, matching the existing `ChargingPreferences`-only behavior. Thanks Ludovic BOUÉ.
- [Evse]: `MatterbridgeEnergyEvseServer` now implements `enableDischarging()` (Matter 1.6.0 § 9.3.9.3), mirroring `enableCharging()`'s validation and state-update mandates for the discharge direction, and `enableCharging()`/`disable()` now correctly interoperate with a concurrently active discharge (`SupplyState.Enabled`) on V2X-capable instances. Thanks Ludovic BOUÉ.
- [thread]: Add Bun runtime detection to the system check, logging the Bun version and skipping Node.js version warnings when running on Bun.
- [thread]: Add a check for the latest stable Bun version during the system check, warning when the running version differs from the latest release.
- [utils]: Add `getBunLatestVersion()` to fetch the latest stable Bun version from GitHub, returning `undefined` if the request fails or the release tag is invalid.
- [frontend]: Add a full test suite for the `Logs` page covering the level and text filters, the auto scroll and log length controls, and the clear action.
- [frontend]: Extend the `Settings` tests to cover every control of both settings panels, the change password and network configuration dialogs, and the debounced Matter fields.
- [frontend]: Extend the `Home` tests to cover the refresh and update notifications, the changelog and browser refresh prompts, and the childbridge store selection.
- [frontend]: Extend the `Devices` tests to cover the restored filters and view mode, the locked refresh notification, and the reconnection reset.
- [frontend]: Extend the `App` tests to cover the automatic login when no password is required.
- [instructions]: Add the Google Gemini / Antigravity agent: `GEMINI.md` as the entry point importing the shared [AGENTS.md](./AGENTS.md) instructions, permissions and settings in `.antigravity/settings.json`, dev container support, and the updated [Development Guide](./README-DEV.md).

### Changed

- [matterbridge]: Bump `matterbridge` version to v.3.10.9.
- [workflows]: Upgrade `actions/checkout` and `actions/setup-node` from v6 to v7.
- [matterbridge]: Bump `@types/node` to v.26.4.1.
- [matterbridge]: Bump `@vitest/coverage-v8` to v.5.0.0.
- [matterbridge]: Bump `oxfmt` to v.0.66.0.
- [matterbridge]: Bump `oxlint` to v.1.81.0.
- [matterbridge]: Bump `vitest` to v.5.0.0.
- [thread]: Bump `@zip.js/zip.js` to v.2.10.0.
- [frontend]: Bump `frontend` version to v.3.6.0.
- [frontend]: Bump `react-router` to v.8.3.1.
- [frontend]: Bump `@types/node` to v.26.4.1.
- [frontend]: Bump `@types/react-dom` to v.19.2.7.
- [frontend]: Bump `globals` to v.17.12.0.
- [frontend]: Bump `vitest` to v.5.0.0.
- [frontend]: Bump `oxfmt` to v.0.66.0.
- [frontend]: Bump `oxlint` to v.1.81.0.
- [frontend]: Bump `@mui/material` to v.9.4.0.
- [frontend]: Bump `@mui/icons-material` to v.9.4.0.

### Fixed

- [MatterbridgeEndpoint]: Discard `subscribeAttribute()` listener return values so callbacks such as `value => values.push(value)` do not prevent subsequent subscribers from receiving attribute changes.
- [frontend]: Replace deprecated MUI props, the React form event type, and test-only document writing with their supported equivalents.
- [frontend]: Restore the theme color of the Select dropdown arrow.
- [frontend]: Settings: an update notification arriving in the background no longer discards the values you are editing.
- [frontend]: Devices: the saved view mode is applied on the first render, so the other view is no longer mounted and immediately discarded.
- [frontend]: Devices: the device filter no longer trails one keystroke behind what you type.
- [frontend]: Home: the QR code and the plugin and device panels show the selected store already on the first render.
- [frontend]: Logs: the log length and auto scroll controls now update the shared state through the WebSocket provider.
- [frontend]: Login: the automatic login request is aborted when the login form is closed.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.8] - 2026-09-04

### Development News

- [chip]: ThermostatAuto endpoint 901 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Thermostat` cluster.
- [chip]: ThermostatHeating endpoint 9011 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Thermostat` cluster.
- [chip]: ThermostatCooling endpoint 9012 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Thermostat` cluster.
- [chip]: ThermostatPresets endpoint 9013 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Thermostat` cluster, including the `Presets` feature (`TC_TSTAT_4_2.py`).
- [chip]: ThermostatSchedules endpoint 9014 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Thermostat` cluster, including the `MatterScheduleConfiguration` feature.
- [chip]: ThermostatSuggestions endpoint 9015 CHIP conformance is green ✅ for all applicable automated harness tests covering the `Thermostat` cluster, including the `ThermostatSuggestions` feature (`TC_TSTAT_4_3.py`).
- [chip]: DoorLock endpoint 801 CHIP conformance is green ✅ for all applicable automated harness tests covering the `DoorLock` cluster.
- [chip]: DoorLockUserPINSchedules endpoint 8012 CHIP conformance is green ✅ for all applicable automated harness tests covering the `DoorLock` cluster.
- [chip]: Closure endpoint 805 CHIP conformance is green ✅ for the automated harness tests covering the `ClosureControl` cluster.
- [chip]: ClosureComplete endpoint 8054 CHIP conformance is green ✅ for the automated harness tests covering the `ClosureControl` cluster.
- [chip]: ClosureDimension endpoint 8062 (Closure Panel Roller, Translation shape) CHIP conformance is green ✅ for the automated harness tests covering the `ClosureDimension` cluster.
- [chip]: ClusurePanelVenetian endpoint 8064 (Closure Panel Venetian, Rotation shape) CHIP conformance is green ✅ for the automated harness tests covering the `ClosureDimension` cluster.
- [chip]: ClosurePanelSmartGlass endpoint 8066 (Closure Panel Smart-Glass, Modulation shape) CHIP conformance is green ✅ for the automated harness tests covering the `ClosureDimension` cluster.
- [chip]: WindowCoveringLift endpoint 803 CHIP conformance is green ✅ for the automated harness tests covering the `WindowCovering` cluster.
- [chip]: WindowCoveringTilt endpoint 8031 CHIP conformance is green ✅ for the automated harness tests covering the `WindowCovering` cluster.
- [chip]: WindowCoveringLiftTilt endpoint 8032 CHIP conformance is green ✅ for the automated harness tests covering the `WindowCovering` cluster.

- [endpoint]: Clarify `addCommandHandler()` JSDoc after [#617](https://github.com/Luligu/matterbridge/issues/617): command handlers run before the Matterbridge behavior command implementation starts its cluster-specific validation and state checks, so handlers with real side effects must validate the relevant Matter preconditions and current cluster state before acting; use `subscribeAttribute()` when actions should run only after Matterbridge accepts a command and updates the corresponding attributes.

### Added

- [closureControl]: Add `motionLatching` and `speed` options to `ClosureOptions` to opt in to the optional MotionLatching and Speed features. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge/issues/622).
- [closureDimension]: Add `motionLatching` and `speed` options to `ClosurePanelOptions` to opt in to the optional MotionLatching and Speed features per panel. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge/issues/618).
- [closureControl]: `MatterbridgeClosureControlServer` can now simulate MoveTo/Calibrate completion, opt-in via the new `state.movementDuration`/`state.calibrationDuration` (both disabled by default; automatically enabled under `MATTERBRIDGE_CHIP_TEST`).
- [closureDimension]: Add the `movementDuration` option to `ClosurePanelOptions`; `MatterbridgeClosureDimensionServer` can now simulate SetTarget/Step completion (`CurrentState` converging to `TargetState`), opt-in via `state.movementDuration` (disabled by default; automatically enabled under `MATTERBRIDGE_CHIP_TEST`).
- [doorlock]: Add Week Day Access Schedules (WDSCH), Year Day Access Schedules (YDSCH), and Holiday Schedules (HDSCH) feature support. Thanks Ludovic BOUÉ.
- [ElectricalUtilityMeter]: Add the option to expose an Electrical Energy Tariff on the same meter endpoint. Thanks Ludovic BOUÉ.
- [ElectricalUtilityMeter]: Add the full `CommodityTariff` day/tariff schedule fields (`startDate`, `dayEntries`, `dayPatterns`, `calendarPeriods`, `individualDays`, `currentDay`, `nextDay`, `currentDayEntry`, `currentDayEntryDate`, `nextDayEntry`, `nextDayEntryDate`, `tariffComponents`, `tariffPeriods`, `currentTariffComponents`, `nextTariffComponents`) to `ElectricalEnergyTariffOptions`, so `addElectricalMeter()`/`addElectricalEnergyTariff()` can seed a real schedule at construction time instead of leaving it null. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge/issues/625).
- [matterbridge]: Add the `--root-power-source` param to opt in to a wired AC PowerSource cluster on the Root endpoint (disabled by default, since it was found to break ElectricalPowerMeasurement rendering in Apple Home).
- [endpoint]: Add typed overloads for the `getClusterServerOptions()` typed surface when called with `Behavior.Type` or `ClusterType`.
- [endpoint]: Add `createDefaultWaterTankLevelMonitoringClusterServer()` to `MatterbridgeEndpoint`, creating a default `WaterTankLevelMonitoring` cluster server (Condition, Warning, and ReplacementProductList features) with a `resetCondition` command handler, following the existing HepaFilterMonitoring/ActivatedCarbonFilterMonitoring pattern. The `MatterbridgeWaterTankLevelMonitoringServer` behavior is exported like the other two monitoring behaviors, and the frontend device tooltip now shows `Water tank: <condition>%`. No Matterbridge device type declares this cluster yet, as the only Matter device type that lists it (Humidifier/Dehumidifier) is planned for Matter 1.7. Thanks Ludovic BOUÉ.
- [temperatureAlarm]: Add `MatterbridgeTemperatureAlarmServer`, implementing the derived `TemperatureAlarm` cluster (Matter 1.6.0 § 2.17) with the Alarm Base `Reset` feature and the `OverTemperature`/`UnderTemperature` features, so the `CriticalOverTemperatureThreshold` and `CriticalUnderTemperatureThreshold` attributes, the base `Reset` and `ModifyEnabledAlarms` commands and the mandatory `Notify` event are all supported. matter.js has no Alarm Base implementation and only a bare `TemperatureAlarm` behavior, so the commands and the event are implemented here, and the cluster schema is extended to bind the inherited Alarm Base elements to the `TemperatureAlarm` `AlarmBitmap` (same fix already applied to `MatterbridgeRefrigeratorAlarmServer` and `MatterbridgeDishwasherAlarmServer`). `Notify` is emitted automatically whenever the `State` attribute changes. No Matterbridge device type declares this cluster yet.
- [temperatureAlarm]: Add `createDefaultTemperatureAlarmClusterServer()` to `MatterbridgeEndpoint`, creating a default `TemperatureAlarm` cluster server (Reset, OverTemperature and UnderTemperature features) with sensible critical thresholds, following the existing main-cluster pattern. `TemperatureAlarm` is registered in `supportedClusters`, in `getBehaviourTypeFromClusterServerId()` and in `addClusterServers()`, so `addRequiredClusterServers()`/`addOptionalClusterServers()` create it automatically, `MatterbridgeTemperatureAlarmServer` is exported like the other main-cluster behaviors, and the frontend device tooltip now shows `Temp alarm: <state>`. No Matterbridge device type declares this cluster yet, as it is provisional in Matter 1.6.0 (§ 2.17.3).
- [dishwasherAlarm]: `MatterbridgeDishwasherAlarmServer` now implements the Alarm Base `Reset` and `ModifyEnabledAlarms` commands and the mandatory `Notify` event, which matter.js does not provide (it ships no Alarm Base implementation and only a bare `DishwasherAlarm` behavior). The Alarm Base `RESET` feature is enabled, so the cluster now reports `FeatureMap={reset:true}`, adds the fixed `Latch` attribute and accepts commands `0x00`/`0x01`. The cluster schema is also extended to bind `Latch` and the `Reset`/`ModifyEnabledAlarms` command fields to the Dishwasher `AlarmBitmap`, alongside the attributes and the `Notify` event fixed previously. `Notify` is emitted automatically whenever `State` changes.
- [refrigeratorAlarm]: `MatterbridgeRefrigeratorAlarmServer` now implements the mandatory `Notify` event, emitted automatically whenever `State` changes, so `Refrigerator.setDoorOpenState()` alone raises and clears the alarm. No command is added: Matter 1.6.0 § 8.8.4 marks the Alarm Base `RESET` feature as disallowed (`X`), which also removes the `Reset` command and the `Latch` attribute, and § 8.8.7 marks `ModifyEnabledAlarms` as disallowed (`X`), so the cluster correctly accepts no commands at all. `Refrigerator.triggerDoorOpenState()` is deprecated in favour of `setDoorOpenState()`, since it only duplicates the event without updating `State`.
- [buntest]: Add `wssTest.test.ts`, auditing a `wss` (WebSocket over TLS) mTLS handshake under Bun with both the global `WebSocket` and the `ws` package client, documenting that the `ws` client silently ignores top-level TLS options under Bun and requires them nested under `tls` (see [README-BUN.md](./README-BUN.md) known issues, and upstream [oven-sh/bun#31396](https://github.com/oven-sh/bun/issues/31396)).
- [utils]: Add spec compliant `luxToMatter` and `matterToLux` utilities.
- [WindowCovering]: Add `createDefaultTiltWindowCoveringClusterServer()` to `MatterbridgeEndpoint`, creating a tilt-only WindowCovering cluster server (Tilt and PositionAwareTilt features), mirroring `createDefaultWindowCoveringClusterServer()`.
- [WindowCovering]: `MatterbridgeWindowCoveringServer` can now simulate lift/tilt movement completion, opt-in via the new `state.movementDuration` (disabled by default; automatically enabled under `MATTERBRIDGE_CHIP_TEST`).
- [doorlock]: `createUserPinDoorLockClusterServer()` accepts a new optional `expiringUserTimeout` parameter that creates the `ExpiringUserTimeout` attribute (Matter 1.6.0 § 5.2.9.36, constraint 1 to 2880 minutes), enabling support for `DoorLock.UserType.ExpiringUser` temporary PIN credentials. Thanks Ludovic BOUÉ.
- [chip]: Add the DoorLockUserPINExpiring demo device on endpoint 8013, a User/PIN door lock with `expiringUserTimeout` set, with its own `door-lock-user-pin-expiring.pics` and a TC_DRLK_2_1 run, so steps 34a-34c (read, write, read-back of `ExpiringUserTimeout`) are executed instead of skipped. Thanks Ludovic BOUÉ.
- [DoorLock]: `createUserPinDoorLockClusterServer()` accepts a new optional `numberOfRfidUsersSupported` parameter that enables the `RfidCredential` (RID) feature (Matter 1.6.0 § 5.2.4), creating the `NumberOfRFIDUsersSupported`, `MaxRFIDCodeLength`, and `MinRFIDCodeLength` attributes; the last two are also exposed as optional `minRfidCodeLength`/`maxRfidCodeLength` parameters (defaults 8/20 bytes, matching 4/10-byte ISO 14443A UIDs when represented as ASCII hex, per the spec recommendation). `SetCredential`/`GetCredentialStatus`/`ClearCredential` already handle `DoorLock.CredentialType.Rfid` generically in `MatterbridgeDoorLockServer`, so no command-handler changes were needed. Thanks Ludovic BOUÉ.

### Changed

- [matterbridge]: Bump `matterbridge` version to v.3.10.8.
- [matterbridge]: Bump `@types/node` to v.26.4.0.
- [matterbridge]: Bump `marked` to v.18.0.11.
- [matterbridge]: Bump `oxfmt` to v.0.65.0.
- [matterbridge]: Bump `oxlint` to v.1.80.0.
- [matterbridge]: Bump `node-ansi-logger` to v.3.3.1.
- [matterbridge]: Bump `node-persist-manager` to v.2.1.1.
- [matterbridge]: Bump `express-rate-limit` to v.8.7.0.
- [matterbridge]: Bump `multer` to v.2.3.0.
- [matterbridge]: Bump `@zip.js/zip.js` to v.2.8.61.
- [frontend]: Bump `frontend` version to v.3.5.10.
- [frontend]: Bump `@testing-library/react` to v.16.3.3.
- [frontend]: Bump `@types/node` to v.26.4.0.
- [frontend]: Bump `@types/react-dom` to v.19.2.5.
- [frontend]: Bump `@vitejs/plugin-react` to v.6.1.1.
- [frontend]: Bump `oxfmt` to v.0.65.0.
- [frontend]: Bump `oxlint` to v.1.80.0.
- [closureDimension]: Change `ClosurePanelOptions` defaults for `resolution` and `stepValue` to advertise whole-percent (1%) granularity by default instead of 0.01%, matching typical real closure APIs. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge/issues/620).

### Fixed

- [Closure]: Fix Calibration slipping into the default ClosureControl feature map and command list; the Calibration feature and Calibrate command are now advertised only when the `calibration` option is enabled. Thanks Ludovic BOUÉ.
- [Closure]: Fix `secureState` staying frozen at its initial value on `MoveTo` completion for a Closure without the MotionLatching feature; it now tracks `Position` (secure only when FullyClosed) as required by the Application Cluster Specification, and `SecureStateChanged` fires accordingly.
- [frontend]: Fix `HomeDevices` remixing the whole devices/selectDevices list (and rendering twice) on every single device reachability `state_update`; a reachable-only update now patches the affected row in `mixedDevices` directly instead of rebuilding the merged list.
- [frontend]: Fix `DevicesIcons` tearing down and re-registering its WebSocket listener on every single `state_update`; `stateUpdate` now reads the current `devices`/`clusters` state through refs instead of closing over them, keeping its identity stable so the listener effect no longer remounts on every message.
- [scripts]: Fix `update-matter.mjs loc` (`npm run updateMatter:loc`) only installing `../matter.js/packages/main` from the local matter.js checkout; `@matter/main`'s own `package.json` declares its split-package dependencies (`@matter/general`, `@matter/model`, `@matter/node`, `@matter/nodejs`, `@matter/protocol`, `@matter/types`) as `"*"`, which only resolves inside the matter.js monorepo workspace, so those packages were left unresolved and broke the `tsc` build. `loc` mode now also installs all six sibling packages from their local paths alongside `main`.
- [WindowCovering]: Fix `operationalStatus` always including the `lift`/`tilt` bits regardless of the endpoint's supported features; the Matter 1.6.0 Application Cluster Specification §5.3.5.3.2/§5.3.5.3.3 conditions those bits on the LF/TL features. `createDefaultWindowCoveringClusterServer()` (Lift-only) no longer sets `tilt`, `createDefaultTiltWindowCoveringClusterServer()` (Tilt-only) no longer sets `lift`, and `setWindowCoveringTargetAsCurrentAndStopped()`, `setWindowCoveringCurrentTargetStatus()`, `setWindowCoveringStatus()`, `setWindowCoveringTargetAndCurrentPosition()`, and `MatterbridgeWindowCoveringServer.stopMotion()` now include only the bit(s) the endpoint actually supports. Also fixes `setWindowCoveringTargetAsCurrentAndStopped()` silently doing nothing at all (no target sync, no `operationalStatus` update) when called on a Tilt-only server.
- [WindowCovering]: Fix `operationalStatus.global` staying Stopped while a Tilt-only covering was moving, failing `Test_TC_WNCV_3_1`/`Test_TC_WNCV_3_2` on a Tilt-only endpoint. `MatterbridgeWindowCoveringServer` derives `global` from the `lift`/`tilt` bits, but on a Tilt-only server `lift` is now absent, so the derivation assigned `global` an undefined value that encoded as Stopped. An absent axis is now read as Stopped and `global` follows the axis the server actually supports.
- [matterbridgeFactory]: Fix `createClusterServer()` throwing when `options.features` names a feature the target cluster doesn't have (e.g. an `OnOff`-only feature name passed for `BooleanState`); unknown feature names are now silently ignored instead of raising `ImplementationError`, matching the documented "ignore unsupported features" behavior.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.7] - 2026-08-28

### Development Breaking Changes

- [RoboticVacuumCleaner]: The constructor now accepts a `RoboticVacuumCleanerOptions` object as its third parameter, consolidating `mode`, RVC mode, operational-state, service-area, `id`, `number`, and `tagList` configuration. The legacy positional parameter shape remains supported but is deprecated; update calls to `new RoboticVacuumCleaner(name, serial, { ...options })`.
- [Appliances]: All Chapter 13 appliance constructors now accept an options object for endpoint and initial cluster configuration, including `mode`, `id`, `number`, and `tagList`. Existing defaults and two-argument `name, serial` construction are preserved. The following legacy positional configuration signatures remain supported but are deprecated:
  - `new LaundryWasher(name, serial, currentMode, ...)`; use `new LaundryWasher(name, serial, { ...options })`.
  - `new Refrigerator(name, serial, currentMode, ...)`; use `new Refrigerator(name, serial, { ...options })`.
  - `new Dishwasher(name, serial, currentMode, ...)`; use `new Dishwasher(name, serial, { ...options })`.
  - `new LaundryDryer(name, serial, currentMode, ...)`; use `new LaundryDryer(name, serial, { ...options })`.
  - `new ExtractorHood(name, serial, hepaCondition, ...)`; use `new ExtractorHood(name, serial, { ...options })`.
  - `new MicrowaveOven(name, serial, currentMode, ...)`; use `new MicrowaveOven(name, serial, { ...options })`.
  - `Refrigerator.addCabinet(name, tagList, ...)`; use `Refrigerator.addCabinet(name, { ...options })`.
  - `Oven.addCabinet(name, tagList, ...)`; use `Oven.addCabinet(name, { ...options })`.
  - `Cooktop.addSurface(name, tagList, ...)`; use `Cooktop.addSurface(name, { ...options })`.
- [Energy devices]: The Chapter 14 EVSE and energy-device constructors now accept an options object for endpoint and initial cluster configuration, including `mode`, `id`, `number`, and `tagList`. Existing defaults and two-argument `name, serial` construction are preserved. The following legacy positional configuration signatures remain supported but are deprecated:
  - `new Evse(name, serial, currentMode, ...)`; use `new Evse(name, serial, { ...options })`.
  - `new WaterHeater(name, serial, waterTemperature, ...)`; use `new WaterHeater(name, serial, { ...options })`.
  - `new SolarPower(name, serial, voltage, ...)`; use `new SolarPower(name, serial, { ...options })`.
  - `new BatteryStorage(name, serial, batPercentRemaining, ...)`; use `new BatteryStorage(name, serial, { ...options })`.
  - `new HeatPump(name, serial, voltage, ...)`; use `new HeatPump(name, serial, { ...options })`.

### Development News

- [chip]: EnergyEvse endpoint 1401 CHIP conformance is green ✅ for all applicable automated harness tests covering the `EnergyEvse` cluster.
- [chip]: EnergyEvseMode endpoint 1401 CHIP conformance is green ✅ for the automated harness tests covering the `EnergyEvseMode` cluster.
- [chip]: Electrical Utility Meter endpoint 1409 CHIP conformance is green ✅ for the automated harness tests covering the `MeterIdentification` cluster.
- [chip]: Electrical Meter endpoint 14091 CHIP conformance is green ✅ for the automated harness tests covering the `CommodityMetering` cluster.
- [chip]: Electrical Energy Tariff endpoint 14092 CHIP conformance is green ✅ for all applicable automated harness tests covering the `CommodityPrice` cluster.
- [chip]: Electrical Energy Tariff endpoint 14092 CHIP conformance is green ✅ for all automated harness tests covering the `CommodityTariff` cluster.
- [chip]: PowerTopology endpoints 206, 2061, 2062, and 2063 CHIP conformance is green ✅ for all automated harness tests covering the `PowerTopology` cluster.
- [chip]: MicrowaveOven endpoint 1311 CHIP conformance is green ✅ for all automated harness tests covering the `MicrowaveOvenMode` and `MicrowaveOvenControl` clusters.
- [chip]: ExtractorHood endpoint 1310 CHIP conformance is green ✅ for all automated harness tests covering the base `FanControl`, `HepaFilterMonitoring`, and `ActivatedCarbonFilterMonitoring` clusters.
- [chip]: Oven Cabinet endpoint 13091 CHIP conformance is green ✅ for all applicable automated harness tests covering the `OvenMode` and `OvenCavityOperationalState` clusters.
- [chip]: Cooktop endpoint 1308 CHIP conformance is green ✅ for all applicable automated harness tests covering the `OffOnlyOnOff` and `FixedLabel` clusters.
- [chip]: LaundryDryer endpoint 1306 CHIP conformance is green ✅ for all applicable automated harness tests covering the `LaundryDryerControls` cluster.
- [chip]: Dishwasher endpoint 1305 CHIP conformance is green ✅ for all applicable automated harness tests covering the `DishwasherMode` and `DishwasherAlarm` clusters.
- [chip]: Refrigerator endpoint 1302 CHIP conformance is green ✅ for all applicable automated harness tests covering the `RefrigeratorAndTemperatureControlledCabinetMode` and `RefrigeratorAlarm` clusters.
- [chip]: LaundryWasher endpoint 1301 CHIP conformance is green ✅ for the automated harness tests covering the `LaundryWasherMode` cluster.
- [chip]: RoboticVacuumCleaner endpoint 1201 CHIP conformance is green ✅ for the automated harness tests covering the `RvcRunMode` cluster.
- [chip]: RoboticVacuumCleaner endpoint 1201 CHIP conformance is green ✅ for the automated harness tests covering the `RvcCleanMode` cluster.
- [chip]: RoboticVacuumCleaner endpoint 1201 CHIP conformance is green ✅ for the automated harness tests covering the `RvcOperationalState` cluster.
- [chip]: RoboticVacuumCleaner endpoint 1201 CHIP conformance is green ✅ for the automated harness tests covering the `ServiceArea` cluster.
- [chip]: ClosureComplete endpoint 8054 CHIP conformance is green ✅ for the automated harness tests covering the `ClosureControl` cluster.
- [chip]: WaterValve endpoint 506 CHIP conformance is green ✅ for the automated harness tests covering the `ValveConfigurationAndControl` cluster.
- [chip]: IrrigationSystem endpoint 507 CHIP conformance is green ✅ for the automated harness tests covering the `OperationalState` cluster.
- [chip]: Pump endpoint 505 CHIP conformance is green ✅ for the automated harness tests covering the `PumpConfigurationAndControl` cluster.

### Added

- [chip]: Add all applicable Matter 1.6 EnergyEvse and EnergyEvseMode tests for endpoint 1401, with dedicated PICS; patch `TC_EEVSE_2_2` so its `UserMaximumChargeCurrent` write targets the configured EVSE endpoint instead of the upstream test's hardcoded endpoint 1.
- [chip]: Add all seven Matter 1.6 Oven Mode and Oven Cavity Operational State tests for Oven Cabinet endpoint 13091 with dedicated PICS and documented applicability and conformance findings.
- [chip]: Add all Matter 1.6 OnOff and Fixed Label tests for Cooktop endpoint 1308 with dedicated PICS; patch the generic OnOff primary and OffOnly tests so their command guards correctly exercise an OffOnly server.
- [chip]: Add the Matter 1.6 Laundry Dryer Controls server test for endpoint 1306 with dedicated PICS; patch its unencodable undefined-enum write while retaining attribute, supported-list, valid-write, readback, and applicable state coverage.
- [chip]: Add all nine Matter 1.6 Dishwasher Mode and Dishwasher Alarm server tests for endpoint 1305, with dedicated PICS and app-pipe mode-transition control.
- [chip]: Add all Refrigerator Mode and Refrigerator Alarm server tests for endpoint 1302, with dedicated PICS and automated door-state/Notify-event control for `TC_REFALM_2_2`.
- [LaundryWasher]: Add `MatterbridgeLaundryWasherControlsServer` with Matter 1.6-compliant `SpinSpeedCurrent` write validation for the Spin and Rinse feature combination.
- [demoDevices]: Add a second Laundry Washer device exposing `TemperatureControl` with the `TemperatureNumber` and `TemperatureStep` features, alongside the existing `TemperatureLevel` washer.
- [chip]: Add all applicable Laundry Washer server tests for DeadFrontOnOff, LaundryWasherMode, LaundryWasherControls, NumberTemperatureControl, and LevelTemperatureControl, with dedicated PICS files. Patch `TC_WASHERCTRL_2_2` to omit its unencodable undefined-enum write while retaining its attribute, supported-list, valid-write, and readback coverage.
- [demoDevices]: Add all Chapter 12 and Chapter 13 device types, including the Robotic Vacuum Cleaner, every appliance device, composed refrigerator/freezer cabinets, four Cook Surface endpoints, and double-oven cabinets.
- [Closure]: Add the optional `ventilation`, `pedestrian`, and `calibration` options to the `Closure` constructor. Each option defaults to `false` and enables the corresponding ClosureControl feature when set to `true`. The Calibration feature also adds the Calibrate command forwarder and conformant Calibrating state behavior.
- [WaterValve]: `MatterbridgeValveConfigurationAndControlServer` now implements the Matter 1.6 `ValveConfigurationAndControl` Open/Close state machine (TargetState/TargetLevel/RemainingDuration transitions, fault handling) and can simulate the Open/Close movement duration and RemainingDuration countdown/auto-close, opt-in via the new `state.movementDuration`/`state.autoClose` (both disabled by default; automatically enabled under `MATTERBRIDGE_CHIP_TEST`).
- [WaterValve]: Add the optional `movementDuration` and `autoClose` parameters to `createDefaultValveConfigurationAndControlClusterServer()`, to enable the built-in Open/Close movement and RemainingDuration auto-close simulation for endpoints with no real device implementation managing the valve.
- [IrrigationSystem]: Add the optional `movementDuration` and `autoClose` parameters to `IrrigationSystem.addZone()`, passed through to the zone's `ValveConfigurationAndControl` cluster server.
- [OperationalState]: `MatterbridgeOperationalStateServer` now implements the Matter 1.6 `OperationalState` cluster's Pause/Resume compatibility tables, rejects Start with `UnableToStartOrResume` from the Error state, and emits the `OperationalError`/`OperationCompletion` events (`OperationCompletion`'s `TotalOperationalTime`/`PausedTime` tracked across Start/Pause/Resume cycles).
- [OperationalState]: Add the optional `operationalStateList`, `operationalError`, `phaseList`, and `currentPhase` parameters to `createDefaultOperationalStateClusterServer()`.
- [Pump]: Add `MatterbridgePumpConfigurationAndControlServer`, synchronizing the `PumpConfigurationAndControl` cluster's `Speed` and `Capacity` attributes from the `OnOff`/`LevelControl` clusters per the Matter Device Library Pump device type clarifications (§5.5.5.1/§5.5.5.2): `CurrentLevel` maps to the setpoint percentage (Level 0 stops the pump, Level 1-200 is Level/2 percent, Level 201-255 is 100%), applied to `MaxConstSpeed` for `Speed` and expressed directly as `Capacity`; `OnOff.On` restores the last known `CurrentLevel`, falling back to `MaxLevel` if none is known yet. `createDefaultPumpConfigurationAndControlClusterServer()` also fills in reasonable medium-capacity-pump defaults (`MinConstSpeed`, `MaxConstSpeed`, `MaxPressure`, `MaxSpeed`, `MaxFlow`) for any physical limit left `null` by the caller.
- [Pump]: `MatterbridgePumpConfigurationAndControlServer` also mirrors `OperationMode` writes onto `EffectiveOperationMode` (§4.2.7.15), and rejects `OperationMode` writes with a `FAILURE` status while `PumpStatus.LocalOverride` is set (§4.2.6.1.3).
- [Pump]: `MatterbridgePumpConfigurationAndControlServer` forces `Speed`/`Capacity` to `MinConstSpeed`/`MaxConstSpeed` (§4.2.6.2) while `OperationMode` is Minimum/Maximum, independent of `LevelControl`; switching back to Normal restores the `LevelControl`-derived setpoint (§4.2.6.2.1).
- [endpoint]: Extend `createDefaultPowerTopologyClusterServer()` to configure NodeTopology, TreeTopology, SetTopology, and DynamicPowerFlow with available and active endpoint lists.

### Changed

- [docker]: Rename the **24-ubuntu-slim** base image and its Dockerfile, entrypoint, Docker ignore file, workflow, scripts, and documentation to **node-ubuntu-slim**.
- [matterbridge]: Bump `matterbridge` version to v.3.10.7.
- [matterbridge]: Bump `@types/bun` to v.1.4.0.
- [matterbridge]: Bump `@vitest/coverage-v8` to v.4.1.11.
- [matterbridge]: Bump `marked` to v.18.0.10.
- [matterbridge]: Bump `oxfmt` to v.0.64.0.
- [matterbridge]: Bump `oxlint` to v.1.79.0.
- [matterbridge]: Bump `vitest` to v.4.1.11.
- [thread]: Bump `@zip.js/zip.js` to v.2.8.54.
- [frontend]: Bump `frontend` version to v.3.5.9.
- [frontend]: Bump `@rjsf/core`, `@rjsf/utils` and `@rjsf/validator-ajv8` to v.6.8.0.
- [frontend]: Bump `@vitejs/plugin-react` to v.6.1.0.
- [frontend]: Bump `vite` to v.8.2.2.
- [frontend]: Bump `vitest` to v.4.1.11.
- [frontend]: Bump `oxfmt` to v.0.64.0.
- [frontend]: Bump `oxlint` to v.1.79.0.

### Fixed

- [Oven]: Expose and emit the mandatory Oven Cavity `OperationCompletion` event when an active oven operation is stopped, as required by Matter 1.6 Operational State §1.14.7.2 and Temperature Controlled Cabinet §13.4.5.
- [Oven]: Fully populate the Oven Cavity `OperationalStateList` with the mandatory `Paused` state, as required by Matter 1.6 Operational State §1.14.4.1 and Temperature Controlled Cabinet §13.4.5.
- [Oven]: Return `UnsupportedMode` with an empty status text when `OvenMode.ChangeToMode` requests a mode absent from `SupportedModes`, as required by Matter 1.6 Mode Base §1.10.7.1.1 and §1.10.7.2.
- [Dishwasher]: Make `DishwasherMode.ChangeToMode` return `UnsupportedMode` for an unsupported mode, bind inherited Dishwasher Alarm attributes and `Notify` fields to the Dishwasher-specific `AlarmBitmap`, and advertise only the non-provisional `DoorError` alarm by default, as required by Matter 1.6.
- [Refrigerator]: Add `MatterbridgeRefrigeratorAlarmServer`, binding the inherited `Mask`, `State`, and `Supported` attributes and `Notify` event fields to the Refrigerator-specific `AlarmBitmap` so the `DoorOpen` bit is encoded correctly over Matter, as required by Matter 1.6 Refrigerator Alarm §8.8.6.1 and Alarm Base §1.15.6.3, §1.15.6.4, and §1.15.8.1.
- [LaundryWasher]: Reject a `SpinSpeedCurrent` value that is not a valid `SpinSpeeds` index with `CONSTRAINT_ERROR`, as required by Matter 1.6 Laundry Washer Controls §8.6.6.2.
- [LaundryWasher]: Return `UnsupportedMode` with an empty status text when `ChangeToMode` requests a mode absent from `SupportedModes`, as required by Matter 1.6 Mode Base §1.10.7.1.1 and §1.10.7.2.
- [RoboticVacuumCleaner]: Refactor the RVC Run Mode, RVC Clean Mode, and RVC Operational State servers for Matter 1.6 conformance, including direct-mode-change restrictions, Pause/Resume compatibility, GoHome state handling, CountdownTime exposure, and the mandatory OperationCompletion event.
- [thread]: `checkUpdates` no longer checks the npm latest version for private plugins.
- [endpoint]: Fix `MatterbridgeCommodityPriceServer` to enable the optional `PriceChange` event (§ 9.9.8.1) so subscriptions to it succeed, and to omit the `Description`/`Components` fields from `CurrentPrice` (§ 9.9.6.3).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.6] - 2026-08-21

### Development Breaking Changes

- [devices]: The `Speaker` constructor now takes a `SpeakerOptions` object as its third parameter instead of separate `muted`/`volume` positional parameters. Update `new Speaker(name, serial, muted, volume)` calls to `new Speaker(name, serial, { muted, volume })`. The options object also adds `powerSourceType` (defaults to `'Wired'`, added a `PowerSource` cluster server that previous versions did not create; pass `'None'` to omit it), `id` and `number`.

### Development News

- [chip]: Root endpoint 0 CHIP conformance is green ✅ for the automated harness tests covering the `RootNode` device type and `BasicInformation`, `PowerSource`, `AccessControl`, `GeneralDiagnostics`, `GroupKeyManagement`, `OperationalCredentials` and `GeneralCommissioning` clusters.
- [chip]: Aggregator endpoint 1 CHIP conformance is green ✅ for the automated harness tests covering the `Aggregator` device type.
- [chip]: ElectricalSensor endpoint 206 CHIP conformance is green ✅ for the automated harness tests covering the `ElectricalSensor` device type and `ElectricalPowerMeasurement` `ElectricalEnergyMeasurement` clusters.
- [chip]: DeviceEnergyManagement endpoint 207 CHIP conformance is green ✅ for the automated harness tests covering the `DeviceEnergyManagement` device type and `DeviceEnergyManagement` `DeviceEnergyManagementMode` clusters.
- [chip]: OnOffLight endpoint 401 CHIP conformance is green ✅ for the automated harness tests covering the `OnOffLight` device type and the `OnOff` cluster.
- [chip]: DimmableLight endpoint 402 CHIP conformance is green ✅ for the automated harness tests covering the `DimmableLight` device type and the `LevelControl` cluster.
- [chip]: ContactSensor endpoint 701 CHIP conformance is green ✅ for the automated harness tests covering the `ContactSensor` device type and the `BooleanState`, `BooleanStateConfiguration`, `Identify`, `PowerSource` and `BridgedDeviceBasicInformation` clusters.
- [chip]: LightSensor endpoint 702 CHIP conformance is green ✅ for the automated harness tests covering the `LightSensor` device type and the `IlluminanceMeasurement` cluster.
- [chip]: OccupancySensor endpoint 703 CHIP conformance is green ✅ for the automated harness tests covering the `OccupancySensor` device type and the `OccupancySensing` cluster.
- [chip]: TemperatureSensor endpoint 704 CHIP conformance is green ✅ for the automated harness tests covering the `TemperatureSensor` device type and the `TemperatureMeasurement` cluster.
- [chip]: PressureSensor endpoint 705 CHIP conformance is green ✅ for the automated harness tests covering the `PressureSensor` device type and the `PressureMeasurement` cluster.
- [chip]: FlowSensor endpoint 706 CHIP conformance is green ✅ for the automated harness tests covering the `FlowSensor` device type and the `FlowMeasurement` cluster.
- [chip]: HumiditySensor endpoint 707 CHIP conformance is green ✅ for the automated harness tests covering the `HumiditySensor` device type and the `RelativeHumidityMeasurement` cluster.
- [chip]: OnOffSensor endpoint 708 CHIP conformance is green ✅ for the automated harness tests covering the `OnOffSensor` device type.
- [chip]: SmokeCOAlarm endpoints 709, 7091 and 7092 CHIP conformance is green ✅ for the automated harness tests covering the `SmokeCOAlarm` device type and the `SmokeCOAlarm` cluster with the complete, smoke-only and CO-only feature sets.
- [chip]: AirQualitySensor endpoint 710 CHIP conformance is green ✅ for the automated harness tests covering the `AirQualitySensor` device type and the `AirQuality`, `CarbonMonoxideConcentrationMeasurement`, `CarbonDioxideConcentrationMeasurement`, `NitrogenDioxideConcentrationMeasurement`, `OzoneConcentrationMeasurement`, `FormaldehydeConcentrationMeasurement`, `Pm1ConcentrationMeasurement`, `Pm25ConcentrationMeasurement`, `Pm10ConcentrationMeasurement`, `RadonConcentrationMeasurement` and `TotalVolatileOrganicCompoundsConcentrationMeasurement` clusters.
- [chip]: WaterFreezeDetector endpoint 711 CHIP conformance is green ✅ for the automated harness tests covering the `WaterFreezeDetector` device type and the `BooleanState` and `BooleanStateConfiguration` clusters.
- [chip]: WaterLeakDetector endpoint 712 CHIP conformance is green ✅ for the automated harness tests covering the `WaterLeakDetector` device type and the `BooleanState` and `BooleanStateConfiguration` clusters.
- [chip]: RainSensor endpoint 713 CHIP conformance is green ✅ for the automated harness tests covering the `RainSensor` device type and the `BooleanState` and `BooleanStateConfiguration` clusters.
- [chip]: SoilSensor endpoint 714 CHIP conformance is green ✅ for the automated harness tests covering the `SoilSensor` device type and the `SoilMeasurement` cluster.
- [chip]: FanComplete endpoint 9024 CHIP conformance is green ✅ for the automated harness tests covering the `Fan` device type and `FanControl` clusters.
- [chip]: AirPurifier endpoint 903 CHIP conformance is green ✅ for the automated harness tests covering the `AirPurifier` device type and the `HepaFilterMonitoring` and `ActivatedCarbonFilterMonitoring` clusters.
- [electricalSensor]: Add electrical measurement helpers: `createImportedElectricalEnergyMeasurementClusterServer()` and `createExportedElectricalEnergyMeasurementClusterServer()`. Used to create import (cunsume) only and export (produce) only electrical sensors.

### Added

- [electricalUtilityMeter]: Add `ElectricalUtilityMeter` device class (Electrical Utility Meter device type, superset of Meter Reference Point) with the `MeterIdentification` cluster.
- [electricalUtilityMeter]: Add `addElectricalMeter()` to add an Electrical Meter (+ Electrical Sensor) child endpoint with `ElectricalPowerMeasurement`, `ElectricalEnergyMeasurement` and `CommodityMetering`.
- [electricalUtilityMeter]: Add `addElectricalEnergyTariff()` to add an Electrical Energy Tariff child endpoint with `CommodityPrice`, `CommodityTariff` and `ElectricalGridConditions`.
- [electricalSensor]: Add electrical measurement helpers: `createImportedElectricalEnergyMeasurementClusterServer()` and `createExportedElectricalEnergyMeasurementClusterServer()`.
- [booleanStateConfiguration]: Add `SuppressAlarm` command forwarding. The BooleanStateConfiguration cluster is always optional so it needs to be add with createDefaultBooleanStateConfigurationClusterServer().
- [booleanStateConfiguration]: Add automatic `AlarmsStateChanged` and `SensorFault` event emission.
- [occupancySensing]: Add `MatterbridgeOccupancySensingServer` to mirror Matter 1.6 `HoldTime` with the legacy `PIROccupiedToUnoccupiedDelay` attribute when both are exposed for backward compatibility.
- [concentrationMeasurement]: Add optional `minMeasuredValue` and `maxMeasuredValue` parameters to `createDefaultTvocMeasurementClusterServer()`.
- [frontend]: Add Soil Sensor and On/Off Sensor device icons.
- [frontend]: Add AC/DC current tooltips and full/differentiated battery level bar icons to the Home Devices power column.
- [chip]: Add `Chip Test` stack.
- [chip]: Add `Chip Test` pipe.
- [chip]: Add `Chip Test` TestEventTrigger.

### Changed

- [matterbridge]: Bump `matterbridge` version to v.3.10.6.
- [matterbridge]: Bump `@types/node` to v.26.2.0.
- [matterbridge]: Bump `oxfmt` to v.0.63.0.
- [matterbridge]: Bump `oxlint` to v.1.78.0.
- [core]: Bump `ws` to v.8.21.3.
- [powerSource]: Change `createDefaultPowerSourceBatteryClusterServer()` defaults to `batPercentRemaining` 100 and `batVoltage` 1500.
- [measurement]: Add optional `tolerance` parameter to `createDefaultTemperatureMeasurementClusterServer()`, `createDefaultRelativeHumidityMeasurementClusterServer()`, `createDefaultPressureMeasurementClusterServer()`, `createDefaultIlluminanceMeasurementClusterServer()` and `createDefaultFlowMeasurementClusterServer()`, and add optional `lightSensorType` parameter to `createDefaultIlluminanceMeasurementClusterServer()`.
- [thread]: Bump `@zip.js/zip.js` to v.2.8.49.
- [frontend]: Bump `frontend` version to v.3.5.8.
- [frontend]: Refactor the `Devices Icons` and `Devices Table` views to render all device types consistently, including their clusters.
- [frontend]: Bump `@testing-library/jest-dom` to v.7.0.1.
- [frontend]: Bump `@types/node` to v.26.2.0.
- [frontend]: Bump `globals` to v.17.11.0.
- [frontend]: Bump `oxfmt` to v.0.63.0.
- [frontend]: Bump `oxlint` to v.1.78.0.
- [irrigationSystem]: Bump `IrrigationSystem` to v.1.1.0.
- [fanControl]: Bump `MatterbridgeFanControlServer` to v.2.0.0 (fully Matter 1.6.0 compliant).

### Fixed

- [frontend]: Fix `FlowMeasurement` unit in the Devices Icon and Table views: the raw `measuredValue` (`10 x m³/h`) was shown unconverted and labelled `l/h`; now divided by 10 and labelled `m³/h`.
- [frontend]: Apply the trailing-slash normalization of a device configUrl to the path only, so query strings are no longer corrupted (#579). Thanks Sebastian RAFF.
- [thermostat]: Apply thermostat suggestions: `AddThermostatSuggestion`/`RemoveThermostatSuggestion` now re-evaluate `CurrentThermostatSuggestion`, syncing `ActivePresetHandle` and clearing `ThermostatSuggestionNotFollowingReason`, and prune expired entries from `ThermostatSuggestions`. Thanks Ludovic BOUÉ.
- [thermostat]: Cascade Preset removal to ThermostatSuggestions. Thanks Ludovic BOUÉ.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.5] - 2026-08-14

### Development news

- [closure]: Closure device is released for production and fully Matter 1.6.0 compliant (all chip tests pass). So far fully supported by SmartThings and partially by Matter Server dashboard.

### Added

- [closureControl]: Refactor `MoveTo` target-state fallbacks and set the main state to `Stopped` when the closure is already at the requested target, or `Moving` otherwise.
- [closureControl]: Add the conformance to specs for `MoveTo`: reject the command with `INVALID_COMMAND` when none of `Position`, `Latch`, or `Speed` are present.
- [closureControl]: Add `Closure.setState()`, `Closure.setFullyClosed()`, `Closure.setFullOpened()` and `Closure.setPartiallyOpened()` helpers.
- [closureControl]: Add `Closure.triggerOperationalError()`, `Closure.triggerMovementCompleted()` and `Closure.triggerSecureStateChanged()` helpers to emit the `OperationalError`, `MovementCompleted` and `SecureStateChanged` ClosureControl events.
- [closureControl]: Add `identifyTime`, `identifyType`, and `powerSourceType` constructor options to `Closure`.
- [closureDimension]: Use the Matter `Auto` fallback when `SetTarget` omits speed.
- [closureDimension]: Add the conformance to specs for `Step`: reject the command with `CONSTRAINT_ERROR` when `Direction`, `NumberOfSteps`, or `Speed` are out of range.
- [thermostat]: Add `Thermostat.Feature.MatterScheduleConfiguration` support with schedule attributes and `SetActiveScheduleRequest` handling. Thanks Ludovic BOUÉ.
- [thermostat]: Add `Thermostat.Feature.ThermostatSuggestions` support with suggestion attributes and `AddThermostatSuggestion`/`RemoveThermostatSuggestion` handling. Thanks Ludovic BOUÉ.

### Changed

- [frontend]: Bump `frontend` version to v.3.5.7.
- [frontend]: Remove bun version from Header.
- [thermostat]: Align `numberOfPresets` with the configured preset capacity and the Matter specification minimum. Thanks Ludovic BOUÉ.

### Fixed

- [irrigationSystem]: Remove the non-functional `singleZone` option; single-zone systems must now use `addZone` like any other zone.
- [microwaveOven]: Use the `PowerAsNumber` and `PowerNumberLimits` features instead of `PowerInWatts` for the `MicrowaveOvenControl` cluster, and handle the `PowerSetting` field in `SetCookingParameters` accordingly.
- [closureDimension]: `ClosurePanel` and `Closure.addPanel()` now require a `dimensionType` (`'lift'`, `'tilt'` or `'modulation'`) and enable the matching Translation/Rotation/Modulation feature, as required by the `[PS].b` conformance rule when Positioning is supported.
- [thermostat]: Remove the workaround that stripped the `AtomicRequest`/`AtomicResponse` commands from `acceptedCommandList`/`generatedCommandList` on `MatterbridgeThermostatServer`; matter.js now handles the atomic-write commands correctly.
- [data-model]: Fix missed namspaces.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.4] - 2026-08-07

### Development changes

- [instructions]: Add CHIP test and plugin frontend agents (Copilot, Claude and Codex) instruction files and update [Development Guide](./README-DEV.md).

### Development breaking changes

- [onOff]: `MatterbridgeOnOffServer` now bakes in the Lighting feature, so always use `MatterbridgeOnOffServer.with()` instead of the bare class for endpoints created without the Lighting feature.

### Added

- [frontend]: Add icons for the chapter 16 Camera device types (Camera, FloodlightCamera, VideoDoorbell, Intercom, AudioDoorbell, SnapshotCamera, Chime, CameraController and Doorbell). See `matterbridge-example-camera` for a fully working and Matter compliant example of chapter 16 device types.
- [matterbridgeEndpoint]: Document AutoMode thermostat deadband limit requirements.
- [onOff]: Implement forward for offWithEffect, onWithRecallGlobalScene and onWithTimedOff commands.
- [levelControl]: Implement forward for move, moveWithOnOff, step, stepWithOnOff, stop and stopWithOnOff commands.
- [colorControl]: Implement forward for moveHue, stepHue, enhancedMoveHue, enhancedStepHue, moveSaturation, stepSaturation, moveColor, stepColor, moveColorTemperature and stepColorTemperature commands.

### Changed

- [matterbridge]: Bump `matterbridge` version to v.3.10.4.
- [matterbridge]: Bump `@matter/main` to v.0.17.8.
- [matterbridge]: Bump `@matter/main` to v.0.17.9.
- [matterbridge]: Bump `@types/node` to v.26.1.2.
- [matterbridge]: Bump `marked` to v.18.0.9.
- [matterbridge]: Bump `oxfmt` to v.0.62.0.
- [matterbridge]: Bump `oxlint` to v.1.77.0.
- [core]: Bump `express-rate-limit` to v.8.6.2.
- [core]: Bump `ws` to v.8.21.2.
- [thread]: Bump `@zip.js/zip.js` to v.2.8.34.
- [frontend]: Bump `frontend` version to v.3.5.6.
- [frontend]: Bump `@rjsf` packages to v.6.7.1.
- [frontend]: Bump `globals` to v.17.9.0.
- [frontend]: Bump `jsdom` to v.30.0.1.
- [frontend]: Bump `vite` to v.8.2.1.
- [frontend]: Bump `@vitejs/plugin-react` to v.6.0.5.
- [frontend]: Bump `oxfmt` to v.0.62.0.
- [frontend]: Bump `oxlint` to v.1.77.0.
- [frontend]: Remove from SystemInfoTable node version and show bun version when running with the bun runtime.
- [frontend]: Update MatterbridgeInfoTable and SystemInfoTable.
- [frontend]: Update Setting System info table to show bun version when running with the bun runtime.
- [docs]: Update statistics in index.html for community plugins and downloads.
- [docs]: Update Bun guide.

### Fixed

- [AirConditioner]: Use valid default AutoMode thermostat limits for the 1°C deadband.
- [publish]: Wait 1 minute for npm registry propagation before triggering Docker builds.
- [frontend]: Update MbfScreen desktop layout test for jsdom v.30.x computed style behavior.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.3] - 2026-07-31

### Added

- [publish]: Update publish script to allow a re-run.
- [matterbridge]: Add a wired AC PowerSource to server nodes.

### Changed

- [matterbridge]: Bump `matterbridge` version to v.3.10.3.
- [matterbridge]: Upgrade package.
- [matterbridge]: Bump `@matter/main` to v.0.17.7.
- [matterbridge]: Bump `oxfmt` to v.0.60.0.
- [matterbridge]: Bump `oxlint` to v.1.75.0.
- [matterbridge]: Bump `oxlint-tsgolint` to v.7.0.2001.
- [chip-test]: Switch Dockerfile from master to v1.6-branch.
- [frontend]: Bump `frontend` version to v.3.5.5.
- [frontend]: Update dependencies.
- [frontend]: Ignore for now plugins: `matterbridge-camera` and `matterbridge-webcam`.
- [frontend]: Bump `react` and `react-dom` to v.19.2.8.
- [frontend]: Bump `react-router` to v.8.3.0.
- [frontend]: Bump `@testing-library/jest-dom` to v.7.0.0.
- [frontend]: Bump `@vitejs/plugin-react` to v.6.0.4.
- [frontend]: Bump `oxfmt` to v.0.60.0.
- [frontend]: Bump `oxlint` to v.1.75.0.
- [frontend]: Bump `oxlint-tsgolint` to v.7.0.2001.
- [helpers]: Add ActiveBatFaults[] to PowerSource Battery helpers.

### Fixed

- [frontend]: The Devices page now reloads the contents at restart.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.2] - 2026-07-24

### Added

- [devcontainer]: Add a double Node/Bun Dev Container setup where VS Code lets you choose one profile or the other.
- [devcontainer]: The Bun Dev Container profile builds in a fraction of the time compared to the Node profile, confirming how impressive the Bun runtime is.
- [devcontainer]: Add dedicated `.devcontainer/node` and `.devcontainer/bun` profiles with their own Dockerfile, docker-compose, and create/start scripts.
- [devices]: Add `tagList` support to the `ClosureOptions` used by the `Closure` device constructor. Thanks Ludovic BOUÉ.
- [closure]: Add `countdownTime`, `mainState`, `currentErrorList`, `overallCurrentState`, `overallTargetState`, and `latchControlModes` support to the `ClosureOptions` used by the `Closure` device constructor.
- [devices]: Add `addPanel()` to the `Closure` device and `tagList` support to `ClosurePanelOptions` to compose closures with multiple closure panels (e.g. a venetian blind with `ClosurePanelTag.Lift` and `ClosurePanelTag.Tilt` panels). Thanks Ludovic BOUÉ.

### Changed

- [matterbridge]: Bump `matterbridge` version to v.3.10.2.
- [matterbridge]: Update dependencies.
- [matterbridge]: Bump `@matter/main` to v.0.17.6.
- [matterbridge]: Bump `oxlint-tsgolint` to v.0.25.0.
- [frontend]: Bump `frontend` version to v.3.5.4.
- [frontend]: Update dependencies.
- [frontend]: Bump `@rjsf` packages to v.6.7.0.
- [frontend]: Bump `vite` to v.8.1.5.
- [frontend]: Bump `oxlint-tsgolint` to v.0.25.0.
- [chip-test]: Update chip-test Dockerfile.

### Fixed

- [tags]: Fix `ClosureTag` export shadowing.
- [frontend]: Local plugins are detected, and both update actions and available-version checks are skipped.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.10.1] - 2026-07-24

This release failed to be published for a npm error. DO NOT USE IT.

## [3.10.0] - 2026-07-17

### Breaking changes

- [matter]: Bump `matter.js` to 0.17.5 and Matter to 1.6.0. See [Matter 1.6.0 changes from 1.5.1](Matter-1.6.0.md) for delta from 1.5.1.

### Development Breaking changes

- [endpoint]: Add `productLabel`, `productUrl` and `configurationVersion` parameters to the Basic Information creation methods. The default product labels are now `Matter Endpoint` and `Matter Bridged Endpoint`, and the default product URL is now `https://matterbridge.io`.
- [matter]: RainSensor, WaterFreezeDetector and WaterLeakDetector device types now require BooleanState ChangeEvent feature as mandatory.
- [export]: Removed the deprecated `matterbridge/jestutils` export. Use `@matterbridge/jest-utils`
  or `@matterbridge/vitest-utils` instead.
- [endpoint]: Remove the deprecated `getChildEndpointByName()` helper.
- [device types]: Remove the deprecated device types: `onOffOutlet`, `dimmableOutlet`, `onOffMountedSwitch`, `dimmableMountedSwitch`, `pumpDevice`, `onOffSwitch`, `dimmableSwitch`, `colorTemperatureSwitch`, `doorLockDevice`, `coverDevice`, `thermostatDevice`, `fanDevice`, `speakerDevice`, `airConditioner`.
- [tags]: Remove the deprecated `tag` aliases: `AreaNamespaceTag`, `ClosureTag`, `CompassDirectionTag`, `CompassLocationTag`, `DirectionTag`, `LandmarkNamespaceTag`, `LevelTag`, `LocationTag`, `NumberTag`, `PositionTag`, `RelativePositionTag`.
- [servers]: Remove deprecated behavior servers: `MatterbridgeEnhancedColorControlServer`, `MatterbridgePresetThermostatServer`, `MatterbridgeLiftWindowCoveringServer`, `MatterbridgeLiftTiltWindowCoveringServer`.
- [command handler]: Remove deprecated interface `MatterbridgeEndpointCommands`.

### Added

- [utils]: Add the `isValidInteger()` validation helper with optional inclusive range checks.
- [endpoint]: Add JSDoc remark refinements to MatterbridgeEndpoint helper methods for clarity.

### Changed

- [matterbridge]: Bump `matterbridge` version to v.3.10.0.
- [matterbridge]: Update dependencies.
- [matterbridge]: Bump `@types/node` to v.26.1.1.
- [matterbridge]: Bump `typescript` to v.7.0.2 and remove `@typescript/native-preview`. Refactor scripts to always use tsc instead of tsgo.
- [matterbridge]: Bump `oxfmt` to v.0.59.0.
- [matterbridge]: Bump `oxlint` to v.1.74.0.
- [matterbridge]: Bump `oxlint-tsgolint` to v.0.24.0.
- [matterbridge]: Bump `vitest` to v.4.1.10.
- [matterbridge]: Bump `marked` to v.18.0.6.
- [core]: Bump `ws` to v.8.21.1.
- [thread]: Bump `@zip.js/zip.js` to v.2.8.31.
- [typescript]: Update tsconfigs `typescript` to v.7.0.2.
- [bun]: Update `bunfig.toml` to install in isolated mode.
- [bun]: Update Dockerfile.bun to install the latest matterbridge version.
- [devcontainer]: Update `devcontainer.json` to use native toolchain.
- [frontend]: Bump `frontend` version to v.3.5.3.
- [frontend]: Update dependencies.
- [frontend]: Bump `oxfmt` to v.0.59.0.
- [frontend]: Bump `oxlint` to v.1.74.0.
- [behaviors]: Add '@matter/node' export.
- [package]: Replace prettier-ignore with oxfmt-ignore.

### Fixed

- [matter]: Use endpoint software and hardware version metadata for accessory and server device Basic Information.
- [endpoint]: Validate that Basic Information product URLs start with `https://` and contain at most 256 characters.
- [device manager]: Preserve `productLabel` and `configurationVersion` in `BaseDevice` projections and worker messages.
- [endpoint]: Validate software versions as Matter `uint32`, hardware versions as Matter `uint16`, and their version strings as non-empty strings of at most 64 characters.
- [client clusters]: Fix addRequiredClusters, addRequiredClusterClients to log warning only if the cluster client is not already present.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.9.4] - 2026-07-10

### Added

- [matterbridge]: Add running statistics and improper shutdown detection.
- [matter]: Add Matter 1.6.0 specs and the [Matter 1.6.0 changes from 1.5.1](Matter-1.6.0.md) document.
- [docker]: Add the `bun-ubuntu-slim` base image and build workflow.

### Changed

- [matterbridge]: Bump `matterbridge` version to v.3.9.4.
- [matterbridge]: Update dependencies.
- [matterbridge]: Bump `@types/node` to v.26.1.0.
- [matterbridge]: Bump `@typescript/native-preview` to v.7.0.0-dev.20260703.1.
- [matterbridge]: Bump `oxfmt` to v.0.57.0.
- [matterbridge]: Bump `oxlint` to v.1.72.0.
- [matterbridge]: Bump `oxlint-tsgolint` to v.0.24.0.
- [package]: Apply style to all files.
- [service]: Update service configuration example `systemd/matterbridge.service`.
- [service]: Update service configuration guides.
- [matterbridge]: Bump `@matter/main` to v.0.17.4.
- [matter]: Update the data model script to support Matter 1.6.0 generation.

- [frontend]: Bump `frontend` version to v.3.5.2.
- [frontend]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.9.3] - 2026-07-03

### Warning

The Docker run examples did not set a stop timeout. The new matter.js storage lock system needs Matterbridge to shut down cleanly, so without `--stop-timeout 60` Docker may kill the container before the lock is released. Docker Compose setups should use `stop_grace_period: 60s` for the same reason. The docker guide has been updated.

Please update your setup.

### Breaking changes

- [frontend]: Stop checking for updates automatically on connection. It is the wrong timing to check for updates when the bridge is restarting.

### Added

- [bun]: Add ban test runtime check.
- [bun]: Add ban test workflow.
- [bun]: The bun local docker image now runs from src files. No build is done.
- [utils]: Add writeDiagnostic() in utils package.
- [bun]: Add bunAvailable() in runtimeBun.ts.
- [s6-rc]: Add a timeout-kill of 55 secs to the s6-rc images (same reason as the `--stop-timeout 60` in Docker run and Docker compose).

### Changed

- [matterbridge]: Bump `matterbridge` version to v.3.9.3.
- [matterbridge]: Update dependencies.
- [matterbridge]: Bump `@matter/main` to v.0.17.4-alpha.0-20260627-deac80361. This brings a great memory optimization. Thanks @Apollon77.
- [matterbridge]: Bump `@matter/main` to v.0.17.4-alpha.0-20260628-67a669f75.
- [workflows]: Update all GitHub Actions to their latest major versions.
- [docker]: Add `matterbridge-mqtt` to the dev Docker image.
- [docker]: Add `--stop-timeout 60` to Docker Desktop examples so Matterbridge has enough time to shut down cleanly before Docker kills the container.
- [oxlint]: Update `Oxlint configuration` to v.1.0.16.
- [oxlint]: Update `Oxfmt configuration` to v.1.0.5.
- [readme]: Improve the journald configuration comments in `README-SERVICE.md`, `README-SERVICE-OPT.md` and `README-SERVICE-LOCAL.md`.
- [bun]: Change bun install param from --production to --omit=dev to avoid the frozen lock.
- [thread]: Refactor Docker, npm and GitHub version check timeout handling and warn when Docker Hub rate limits version lookups.
- [typecheck]: Refactor typecheck tsconfig.json.
- [service]: Update service configuration guides.

- [codex]: Update config to v.1.0.1.

- [frontend]: Bump `frontend` version to v.3.5.1.
- [frontend]: Update dependencies.

### Fixed

- [thread]: Add worker-local unhandled rejection and uncaught exception guards, and count failed worker exits as thread errors.
- [docs]: Fix wrong path for the frontend certificates: place certificates in the `.matterbridge/certs` directory.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.9.2] - 2026-06-26

This release adds support for [bun](https://bun.sh/). Support for bun is stil under [development](README-BUN.md) and is purely experimental.

### Added

- [frontend]: Add type aware linting with `oxlint` and format with `oxfmt`.
- [frontend]: Remove eslint prettier typescript packages. The total package count drops from ~430 to ~220. Oxlint, Oxfmt and Tsgo run in a fraction of second.
- [frontend]: Add wssSendPluginUpdateRequired(), wssSendPluginStatusUpdate() and wssSendMatterbridgeStatusUpdate() to allow updates without full refresh.
- [checkUpdates]: Improve workflow sending only the updated versions to the frontend.
- [checkUpdates]: Add new plugin version notification.
- [checkUpdates]: Add no updates found notification.
- [startup]: Improve workflow sending only the updated data to the frontend.
- [configure]: Improve workflow sending only the updated data to the frontend.
- [pack]: Add scripts\pack-monorepo.mjs to improve performance with monorepo pack.
- [thread]: Add check for thread path existence.
- [docker]: Refactor Dockerfiles for all images to improve speed.
- [bun]: Add isBun() and getGlobalBunModules().
- [bun]: Add the `luligu/matterbridge:bun` docker image.
- [bun]: Refactor thread manager lifecycle (init and exit) to work consistently with node and bun.

### Changed

- [matterbridge]: Bump `matterbridge` version to v.3.9.2.
- [matterbridge]: Update dependencies.
- [matterbridge]: Bump `Oxlint configuration` to v.1.0.12.
- [matterbridge]: Bump `@types/node` to v.26.0.1.
- [matterbridge]: Bump `@matter/main` to v.0.17.4-alpha.0-20260627-deac80361.
- [package]: Bump `node-ansi-logger` to v.3.3.0.
- [package]: Bump `node-persist-manager` to v.2.1.0.
- [frontend]: Bump `frontend` version to v.3.5.0.
- [frontend]: Update dependencies.
- [frontend]: Bump `Oxlint configuration` to v.1.0.3.
- [frontend]: Bump `@types/node` to v.26.0.1.

### Fixed

- [frontend]: Serve plugin frontend from `base/plugins/plugin/` for compatibility with Ingress.
- [matterstorage]: Close the matter storage as many times as opened. Thanks Apollon77 and Alexander Thoukydides (https://github.com/matter-js/matter.js/issues/3945).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.9.1] - 2026-06-19

### Development Changes

- [vitest]: Jest has been replaced by [Vitest](https://vitest.dev), which is much faster and natively supports ESM without extra configuration.
- [jest]: Remove Jest tests and Jest packages. Dev dependencies package count drops from ~660 to ~450. A clean install is much faster.
- [oxc]: ESLint and Prettier have been replaced by the [oxc](https://oxc.rs) stack: [oxlint](https://oxc.rs/docs/guide/usage/linter.html) for linting and [oxfmt](https://oxc.rs/docs/guide/usage/formatter.html) for formatting. Both lint and format the codebase in a fraction of the time the previous tools took.
- [oxc]: Remove ESLint and Prettier packages. Dev dependencies package count drops from ~450 to ~240. A clean install is much faster.
- [typescript]: Move the package to the TypeScript Native Preview (tsgo), which type-checks and builds in a fraction of the time of the classic compiler. The final build in the publish workflow is always done with TypeScript (tsc), since tsgo is still in preview.
- [endpoint]: `hasAttributeServer()` now also detects mandatory attributes supplied by Matter.js behavior defaults.

### Added

- [dependencies]: Add `scripts/scan-deps.mjs` to check that every `@matter/*` and `@matterbridge/*` import across the monorepo is declared in the package `dependencies`/`devDependencies` and, for workspace packages, referenced in the build tsconfig project references. The scanner understands the lockstep `@matter` monorepo, so a declared `@matter/main` satisfies its whole dependency closure (including the `@matter/nodejs` Node bootstrap).
- [codex]: Add Codex configuration in `.codex/config.toml` and rules in `.codex/default.rules`.
- [checkUpdates]: Improved workflow sending only once the refresh to the frontend.

### Changed

- [matterbridge]: Update dependencies.
- [matterbridge]: Bump `matter.js` to v.0.17.3.
- [matterbridge]: Bump `@typescript/native-preview` to v.7.0.0-dev.20260618.1.
- [matterbridge]: Bump `oxlint` to v.1.70.0.
- [matterbridge]: Bump `oxfmt` to v.0.55.0.
- [matterbridge]: Bump `vitest` to v.4.1.9.
- [matterbridge]: Bump `@vitest/coverage-v8` to v.4.1.9.
- [oxfmt]: Update `Oxfmt configuration` to v.1.0.3.
- [oxlint]: Update `Oxlint configuration` to v.1.0.10.
- [agents]: Update `docs` to reflect the new toolchain..

### Fixed

- [utils/zip]: Remove no more present zip export. Thanks Pugsin (https://github.com/Luligu/matterbridge/pull/568).
- [package]: Update legacy export. Thanks Pugsin (https://github.com/Luligu/matterbridge/pull/567).
- [publish]: Fix publish.yml not checking the previously published SHA.
- [publish]: Fix publish.yml publishing the frontend even when no changes were made.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.9.0] - 2026-06-12

### New plugin

- [plugins]: A new plugin is now available [matterbridge-mqtt](https://github.com/Luligu/matterbridge-mqtt).

### Development Breaking Changes

- [subscribeAttribute]: The `subscribeAttribute()` method is now synchronous and returns `MatterbridgeEndpoint` for chaining instead of `Promise<boolean>`.
- [conformance]: Remove from `onOffSwitch`, `dimmableSwitch` and `colorTemperatureSwitch` the extraneous cluster servers. The OnOff cluster server is still needed if you want Apple Home to show a switch and should be added manually with .createDefaultOnOffClusterServer().
- [deviceTypes]: All exported device type names follow the Matter canonical name. Old exported names are deprecated and resolve to the new names. The import name is camel case.
- [deviceTypes]: In all device type the property name changed to the canonical Matter name (e.g. MA-onOffLight => OnOffLight). The name property is Pascal case and follow the Matter canonical name (without "-" and "/").
- [deprecation]: Add the list of [deprecation notices](README-DEV.md#deprecation-list).
- [matter]: Update doc [Matter 1.5.1 changes from 1.4.2](Matter-1.5.1.md).
- [matter]: Update doc [Matter.js 0.17 changes from 0.16](Matter.js-0.17.md).

### Added

- [s6-rc]: Delete `matter.js storage locks` before starting the s6-rc and s6-rc-legacy docker images.
- [test-utils]: Add matter methods in `jest-utils` and `vites-utils` packages.
- [soilMeasurement]: Add `createDefaultSoilMeasurementClusterServer()` endpoint helper.
- [deviceTypes]: Add `controlBridge`, `pumpController`, `windowCoveringController`, `thermostatController`, `contentApp`, `castingVideoClient`, `videoRemoteControl` device types.
- [eslint]: Enforce `@typescript-eslint/no-deprecated` rule.
- [register]: Add `getSupportedDeviceType()` and `getSupportedCluster()` register helpers. See [matterbridge-mqtt](https://github.com/Luligu/matterbridge-mqtt) plugin for an example.
- [factory]: Add `createClusterServer()` and `getServerBehaviorFromClusterId()` generic factory helpers. See [matterbridge-mqtt](https://github.com/Luligu/matterbridge-mqtt) plugin for an example.
- [frontend]: Add plugin frontend button in the UI when a plugin has a frontend. Try [matterbridge-mqtt](https://github.com/Luligu/matterbridge-mqtt) for an example.

### Changed

- [matterbridge]: Update dependencies.
- [matterbridge]: Bump `matter.js` to v.0.17.2-alpha.0-20260606-610f30128.
- [matterbridge]: Bump `matter.js` to v.0.17.2-alpha.0-20260609-97109a2d3.
- [matterbridge]: Bump `matter.js` to v.0.17.2.
- [matterbridge]: Bump `marked` to v.18.0.5.
- [matterbridge]: Bump `npm-check-updates` to v.22.2.3.
- [matterbridge]: Bump `@types/node` to v.25.9.2.
- [matterbridge]: Bump `@vitest/eslint-plugin` to v.1.6.19.
- [matterbridge]: Bump `eslint-plugin-jsdoc` to v.63.0.2.
- [matterbridge]: Bump `eslint-plugin-n` to v.18.1.0.
- [matterbridge]: Bump `prettier` to v.3.8.4.
- [matterbridge]: Bump `typescript-eslint` to v.8.61.0.
- [matterbridge]: Remove npm-check-updates shx packages.

- [frontend]: Bump `frontend` version to v.3.4.17.
- [frontend]: Update dependencies.
- [frontend]: Bump `@rjsf` to v.6.6.1.
- [frontend]: Bump `react` to v.19.2.7.
- [frontend]: Bump `react-router` to v.7.17.0.
- [frontend]: Bump `vite` to v.8.0.16.
- [frontend]: Bump `vitest` to v.4.1.8.
- [frontend]: Remove cross-env npm-check-updates shx packages.
- [frontend]: Made dialogs full screen on mobile.

### Fixed

- [setCluster]: Allow partial in setCluster() ClusterType overload.
- [powerSource]: Fix type of batPercentRemaining and batVoltage attributes in PowerSource enpoint helpers.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.8.0] - 2026-06-05

### Breaking changes

- [matter]: Update to Matter 1.5.1. See [Matter 1.5.1 changes from 1.4.2](https://matterbridge.io/Matter-1.5.1.html).
- [matter]: Update to matter.js 0.17.1. See [Matter.js 0.17 changes from 0.16](https://matterbridge.io/Matter.js-0.17.html).
- [matter]: Enable `tcp` transport with `udp` preference. If you override the default Matter port 5540, consider eventual port number collision for both udp and tcp protocols.

### Development Breaking changes

- [matterbridge]: Since this release upgrades matter to 1.5.1, it would be better to require matterbridge 3.8.0 in all plugins next release cause some changes in the plugin code will not be backward compatible.
- [endpoint]: Since the cluster clients have been added to each device type, instead of `addRequiredClusterServers()` call `addRequiredClusters()` (3.8.0 only) to add both required server clusters and required client clusters.

### Development

- [logger]: The `node-ansi-logger` package integrates now a chainable ANSI tagged template styling API. See matterbridge-mqtt plugin for an example.

### Added

- [plugins]: The plugins can have their own frontend in /apps/frontend/build. It will be served by the Matterbridge express app under /plugins/plugin-name. (https://github.com/Luligu/matterbridge/issues/561).
- [plugins]: The plugin frontend can fetch from the platform with a full REST API: /plugins/plugin-name/api/:path. It will call platform.onFetch(method: string, path?: string, query?: Record<string, unknown>, body?: unknown) (for an example check matterbridge-test). (https://github.com/Luligu/matterbridge/issues/561).
- [bindingServer]: Add `getEndpoint(clusterId: ClusterId): Endpoint | undefined` to `MatterbridgeBindingServer` to look up the bound remote endpoint for a given client cluster ID.
- [endpoint]: Add `addClusterClients(clientList: ClusterId[])` helper and chainable `MatterbridgeEndpoint` method to require `MatterbridgeBindingServer` with the given client cluster list. Safe to call multiple times — subsequent calls merge the new IDs into the existing list without duplicates.
- [endpoint]: Add `addRequiredClusterClients()` helper and chainable `MatterbridgeEndpoint` method to collect and register all required client clusters declared by the endpoint's device types.
- [endpoint]: Add `addOptionalClusterClients()` helper and chainable `MatterbridgeEndpoint` method to collect and register all optional client clusters declared by the endpoint's device types.
- [endpoint]: Add `addRequiredClusters()` chainable `MatterbridgeEndpoint` method that calls both `addRequiredClusterServers()` and `addRequiredClusterClients()` in one step.
- [endpoint]: Add `createDefaultBindingClusterServer(clientList: ClusterId[])` chainable `MatterbridgeEndpoint` method as the standard `createDefault*` helper for the Binding cluster.
- [readme]: Add "How to use cluster clients" section to README-DEV.md with description and examples for `addClusterClients`, `addRequiredClusterClients`, `addOptionalClusterClients`, and `getEndpoint`.
- [deviceTypes]: Add `requiredClientClusters` and `optionalClientClusters` to the device type definitions for: `OTAProvider`, `deviceEnergyManagement`, `onOffLight`, `dimmableLight`, `colorTemperatureLight`, `extendedColorLight`, `onOffOutlet`, `dimmableOutlet`, `onOffMountedSwitch`, `dimmableMountedSwitch`, `pumpDevice`, `waterValve`, `onOffSwitch`, `dimmableSwitch`, `colorTemperatureSwitch`, `thermostatDevice`, `heatPump`, `cameraController`.
- [Codecov]: Add merge of Jest and Vitest coverage reports. This allows to run both Jest and Vitest tests in the same package and have a unified coverage report in Codecov.

### Changed

- [package]: Update dependencies.
- [package]: Bump `node-ansi-logger` to v.3.3.0-dev-20260524-cac9dd5.
- [package]: Bump `node-persist-manager` to v.2.1.0-dev-20260524-6a6019a.
- [package]: Refactor `jest-utils` and `vitest-utils` packages.
- [package]: Add exports for `jest-utils` and `vitest-utils` packages.
- [package]: Bump `@eslint/json` to v.2.0.0.
- [package]: Bump `@vitest/eslint-plugin` to v.1.6.19.
- [package]: Bump `eslint-plugin-prettier` to v.5.5.6.
- [package]: Bump `npm-check-updates` to v.22.2.1.
- [package]: Bump `typescript-eslint` to v.8.60.1.
- [oxlint]: Bump `oxlint` config to v.1.0.2.
- [oxfmt]: Bump `oxfmt` config to v.1.0.2.
- [jest]: Bump `jest` config to v.2.0.2.
- [vitest]: Bump `vitest` config to v.2.0.5.
- [eslint]: Bump `eslint` config to v.2.0.5.
- [eslint]: Bump `devcontainer` config to v.1.0.1.
- [claude]: Move CLAUDE.md in the repo root.
- [claude]: Add .claude/settings.json with permissions configuration.

### Fixed

- [frontend]: Fix value of port discriminator and passcode shown on Settings/Matter settings on the frontend.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.7.10] - 2026-05-22

### Development

- [matter]: Update [Matter 1.5.1 changes from 1.4.2](Matter-1.5.1.md).
- [matter]: Update [Matter.js 0.17 changes from 0.16](Matter.js-0.17.md).

### Added

- [development]: Local plugins (not installed but just added from a local path) are now supported also with Docker (use a path reachable from the container i.e. /root/Matterbridge/factory/pluginname). Matterbridge will be automatically linked to the package on restart.
- [development]: Uploaded plugins not published on npm are now supported also with Docker (use private=true in package.json). They will be reinstalled on Docker recreate from the last used tarball.

### Changed

- [package]: Update dependencies.
- [package]: Bump `eslint` to v.10.4.0.
- [package]: Bump `@types/node` to v.25.9.1.
- [package]: Bump `ts-jest` to v.29.4.11.
- [package]: Bump `typescript-eslint` to v.8.59.4.
- [package]: Bump `vitest` to v.4.1.7.
- [package]: Bump `@vitest/coverage-v8` to v.4.1.7.
- [package]: Bump `eslint-plugin-jsdoc` to v.63.0.0.
- [package]: Bump `@eslint/markdown` to v.8.0.2.
- [package]: Bump `marked` to v.18.0.4.
- [package]: Remove tsconfig.eslint.json and use tsconfig.json.
- [package]: Update `.devcontainer/devcontainer.json` for improved development experience with tsgo and oxc.
- [package]: Update `.vscode/settings.json` for improved development experience with tsgo and oxc.
- [package]: Add `.vscode/extensions.json` for improved development experience with tsgo and oxc.
- [frontend]: Bump `frontend` version to v.3.4.16.
- [frontend]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.7.9] - 2026-05-15

### Breaking Changes

- [docker]: The **latest** docker image now includes only Matterbridge, using the latest release published on npm. Official plugins are not included in the image: they will be reinstalled on first run.

### Development Changes

- [tsgo]: Add explicit TypeScript project `references` to all workspace `tsconfig.build.json` and `tsconfig.build.production.json` files, enabling correct parallel builds with `tsgo`. Clean build time drops from **~17s** (`tsc`) to **~3s** (`tsgo`) — a **5.7× speedup**.
- [localdev]: Add the ability to auto link matterbridge in the local plugins (not published on npm) when using docker (beta). Thanks [prohand](https://github.com/Luligu/matterbridge/issues/558).

### Added

- [node]: Add Node.js 26.x to the allowed versions in the package.json `engines` field.
- [workflows]: Add Node.js 26.x to the `build matrix` and remove Node.js 20.x. Node.js 20.x is still listed in the package.json engines field even if EOL.
- [frontend]: Add `version` in the tooltip of plugin upgrade. Thanks [Tamer Salah](https://github.com/tammeryousef1006).

### Changed

- [docker]: Update the **chip-test** Dockerfile to `ubuntu:24.04` because `ubuntu:latest` now resolves to Ubuntu 26.04 LTS (Resolute), which is not yet supported by connectedhomeip.
- [docker]: The **24-ubuntu-slim** and **ubuntu** Matterbridge Docker images now resolve to "Ubuntu 26.04 LTS (Resolute)".
- [frontend]: Bump `frontend` version to v.3.4.15.
- [package]: Update dependencies.
- [package]: Bump `jest` to v.30.4.2.
- [package]: Bump `vitest` to v.4.1.6.
- [package]: Bump `typescript-eslint` to v.8.59.3.
- [scripts]: Refactor `scripts`.
- [package]: Bump `eslint.config.js` v.2.0.3.
- [package]: Bump `vite.config.ts` v.2.0.3.

### Fixed

- [localdev]: Fix npm install for local plugins (not published on npm) when using docker. Thanks [prohand](https://github.com/Luligu/matterbridge/issues/558).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.7.8] - 2026-05-09

### Development Breaking Changes

- [bin]: Remove mb-run bin. It will be replaced by mb-run package.
- [matter]: Add the matter.js renamed Semantic Tag Namespaces in [Matter.js 0.17 changes from 0.16](Matter.js-0.17.md).

### Development changes

- [matter]: Add the new Matter 1.5.1 Semantic Tag Namespaces in [Matter 1.5.1 changes from 1.4.2](Matter-1.5.1.md).

### Added

- [storage]: Add the node storage health check.
- [eslint]: Enforce `eslint-plugin-n` rules.
- [frontend]: Add matterbridge version and frontend version in the after update panels.
- [frontend]: Parse docker info in Matterbridge info.

### Changed

- [package]: Update dependencies.
- [package]: Bump `node-ansi-logger` to v.3.2.2.
- [package]: Bump `node-persist-manager` to v.2.1.0.
- [package]: Bump `eslint` to v.10.3.0.
- [package]: Bump `marked` to v.18.0.3.
- [package]: Bump `typescript-eslint` to v.8.59.2.
- [package]: Bump `eslint-plugin-n` to v.18.0.1.
- [package]: Bump `jest.config.js` v.2.0.1.
- [package]: Bump `eslint.config.js` v.2.0.1.
- [package]: Bump `vite.config.ts` v.2.0.2.
- [frontend]: Bump `frontend` version to v.3.4.14.
- [frontend]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.7.7] - 2026-05-01

### Changed

- [package]: Update jest config to v.2.0.0, prettier config to v.2.0.0 and eslint config to v.2.0.0.

### Fixed

- [frontend]: Fix add plugin after upload.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.7.6] - 2026-05-01

### Development changes

- [matterbridge]: Add a persisted `uuid` properties to PlatformMatterbridge. This allows to detect a new setup in the plugin code.
- [eslint]: Remove `eslint-plugin-promise` (not actively maintained) and add optional @typescript-eslint promise rules.
- [utils]: Add `fireAndForget()` helper.
- [utils]: Add `isValidPromise()` helper.
- [tsgo]: Add experimental scripts to use `tsgo` (super fast typescript 7). Use npm run installExperimental before.
- [oxlint]: Add experimental scripts to use `oxlint` (super fast linter). Use npm run installExperimental before.
- [oxfmt]: Add experimental scripts to use `oxfmt` (super fast formatter). Use npm run installExperimental before.

### Added

- [threads]: Add `snackBar()` helper to `WorkerWrapper` to send snackbar messages from worker threads to the frontend.
- [systemcheck]: Show frontend snackbar errors for unsupported Node.js versions and network configuration issues detected by the SystemCheck worker.
- [systemcheck]: Clarify excluded network interface guidance to mention the Mdns interface setting in the frontend.
- [dockerversion]: Add snack bar message if a new Docker image exist.
- [matter]: Add [Matter.js 0.17 changes from 0.16](Matter.js-0.17.md).
- [scripts]: Add scripts\install-experimental.mjs and scripts\npm-link.mjs.
- [threads]: Add a check on the worker result and fix cleanup for errors.
- [promises]: Enforce `@typescript-eslint/no-floating-promises` rule.
- [eslint]: Add `eslint` v.2.0.0 config (co-authored by Claude Sonnet 4.6).
- [spawn]: Add `cross-spawn` v.7.0.6.
- [frontend]: After the frontend upload a package, matterbridge will try to add the plugin too (this is a best effort and may fails). Thanks Pierre-Gilles Leymarie (https://github.com/Luligu/matterbridge/discussions/544)

### Changed

- [package]: Update dependencies.
- [package]: Bump `typescript-eslint` to v.8.59.1.
- [jest]: Increase test timeout to 30 seconds in CI workflows.
- [frontend]: Bump `frontend` version to v.3.4.13.
- [frontend]: Update dependencies.
- [matter]: Remove `Waiting for controllers to connect...`. Thanks [Tamer Salah](https://github.com/tammeryousef1006).
- [eslint]: Update all docs.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.7.5] - 2026-04-24

### Development changes

- [endpoint]: Remove undefined attributes from MatterbridgeEndpoint.forEachAttribute().
- [devcontainer]: Add `Claude Code for VS Code extension` to Dev Container.

### Added

- [docker]: Add script to [run two instances of matterbridge](README-DOCKER.md#how-to-run-a-double-instance-of-matterbridge) (edge case when you need two instances of a plugin).
- [matter]: Validate out-of-range server node passcodes and discriminators before creating the server node. Thanks Alexander Thoukydides (https://github.com/Luligu/matterbridge/issues/549).

### Changed

- [package]: Update dependencies.
- [test]: Strengthen single-class device attribute assertions by aligning `forEachAttribute` checks with the base test model.
- [test]: Refactor `jestutils` module.

### Fixed

- [frontend]: Add clear authClientsTimeout to destroy().

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.7.4] - 2026-04-17

### Dev news

- [matter]: Add matterbridge/matter/model export to allow to create custom cluster with the matter.js decorator-based system.

### Added

- [agent]: Add `.github\copilot-instructions.md` for Copilot.
- [agent]: Add `.claude\CLAUDE.md` for Claude.
- [agent]: Add agent custom instructions (testing) for Copilot and Claude.
- [agent]: Add agent custom instructions (matterbridge) for Copilot and Claude.
- [agent]: Add agent prompt files.
- [matter]: Add [Matter 1.5.1 changes from 1.4.2](Matter-1.5.1.md).
- [storage]: Create storage directories on start.
- [config]: The dialog to blacklist an entity now shows only the entities not already blacklisted. Thanks [Tamer Salah](https://github.com/tammeryousef1006).

### Changed

- [package]: Update dependencies.
- [package]: Bump `matter.js` to v.0.16.11.
- [package]: Bump `node-ansi-logger` to v.3.2.1.
- [package]: Bump `node-persist-manager` to v.2.0.2.
- [frontend]: Update dependencies.
- [frontend]: Bump `frontend` version to v.3.4.12.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.7.3] - 2026-04-10

### New plugins

- [security]: Add [Security Plugin](https://www.npmjs.com/package/matterbridge-security) v.1.0.0.

### Dev news

- [frontend]: Implement rendering in config editor of array-items-enum-uniqueItems rjsf path (see the schema of Hass Plugin).
- [platform]: Add BasePlatformConfig to strictly type the platform config (see the matterbridge-irobot module.ts).

### Added

- [security]: Escape user-controlled strings in backend responses (e.g. upload `filename`) before sending them to the browser to reduce XSS risk (CodeQL).
- [security]: Apply rate limiting to backend file-transfer endpoints (upload/download) to reduce brute-force/abuse and accidental DoS (CodeQL).

### Changed

- [package]: Update dependencies.
- [frontend]: Update dependencies.
- [frontend]: Bump `frontend` version to v.3.4.11.
- [terminal]: Ignore process.stdout.isTTY that was too restrictive.

### Fixed

- [ansi]: Fix typo in getDefaultDeviceEnergyManagementModeClusterServer(). Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge/pull/542).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.7.2] - 2026-04-02

### Dev Breaking Changes

- [triggerEvent]: The overloads of `triggerEvent()` method that take Behavior.Type or ClusterType are now typed.
- [behaviors]: The matterbridge behaviors are exported from matterbridge/behaviors.
- [endpoint]: Remove createPinDoorLockClusterServer() endpoint helper because of the doorLock device type requirements (8.1.6).
- [endpoint]: Refactor MatterbridgeDoorLockServer beahavior with autoRelockTime attribute and unlockWithTimeout, setUser, getUser, clearUser, setCredential, getCredentialStatus and clearCredential commands.

### Dev news

- [endpoint]: Add internalFor() helper.

### Changed

- [package]: Update dependencies.
- [frontend]: Bump `frontend` version to v.3.4.10.
- [frontend]: Remove `matterbridge-security` from ignore list. It has been published.

### Fixed

- [ansi]: Fix --no-ansi and NO_COLOR=1 for threads and matter logger.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.7.1] - 2026-03-27

### Breaking Changes

- [cli]: Change names to mb-mdns mb-coap mb-health. The old names (mb_mdns, mb_coap and mb_health) are still available but change your scripts and setups.

### Dev news

- [utils]: Add getEnumDescription() function to log cluster enums.
- [endpoint]: Add createPinDoorLockClusterServer() endpoint helper to create a DoorLock device with PIN and COTA feature.
- [endpoint]: Add createUserPinDoorLockClusterServer() endpoint helper to create a DoorLock device with USR, PIN and COTA feature.

### Added

- [package]: Add `CODE_OF_CONDUCT.md`.
- [plugins]: Add `title` and `ui:widget` to default schema.
- [threads]: Add `DockerVersion` thread.
- [reset]: The reset commissioning clears also plugin and device with mode = server.
- [mb-mdns]: Add `mb-mdns` v.2.0.0 and refactor both bins to exported CLI entrypoints with dedicated tests.
- [mb-coap]: Add `mb-coap` v.2.0.0 and refactor both bins to exported CLI entrypoints with dedicated tests.
- [mb-run]: Add `mb-run` bin.

### Changed

- [package]: Update dependencies.
- [package]: Bump `eslint` to v.10.1.0.
- [package]: Bump `typescript` to v.6.0.2.
- [frontend]: Bump `frontend` version to v.3.4.9.
- [frontend]: Bump `typescript` to v.6.0.2.
- [frontend]: Bump `vite` version to v.8.0.1 and fix imports for the new RollDown.
- [frontend]: Bump `@rjsf` version to v.6.4.1 and refactor component ConfigPluginDialog.
- [boot]: Change boot time limit from 120 to 300 seconds.
- [frontend]: Remove `matterbridge-irobot` from ignore list. It has been published.

### Fixed

- [frontend]: `Filter by` in the Devices page is now case insensitive.
- [rvc]: Update `currentArea` parameter type to allow null in createDefaultServiceAreaClusterServer.
- [config]: Fix config editor, to send formData consistently in onAction().
- [config]: Fix config editor, to add the device name instead of newKey in properties dialog. Thanks [Tamer Salah](https://github.com/tammeryousef1006).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.7.0] - 2026-03-19

### Dev Breaking Changes

- [getAttribute]: The overloads of `getAttribute()` method that take Behavior.Type or ClusterType are now typed.
- [setAttribute]: The overloads of `setAttribute()` method that take Behavior.Type or ClusterType are now typed.
- [updateAttribute]: The overloads of `updateAttribute()` method that take Behavior.Type or ClusterType are now typed.
- [subscribeAttribute]: The overloads of `subscribeAttribute()` method that take Behavior.Type or ClusterType and the handler function are now typed.
- [addCommandHandler]: The `addCommandHandler()` method and the handler function are now typed.
  The command must be a string in the format "Cluster.command" (e.g. "OnOff.toggle"). The cluster name and command name should match the Matter specifications.
  For backward compatibility, aliases for the most used cluster commands (e.g. "on" or "off") are also supported ("toggle" is treated as "OnOff.toggle").
  When you require Matterbridge >= 3.7.0 (verifyMatterbridgeVersion('3.7.0')), prefer the fully qualified command name (e.g. "OnOff.toggle" instead of just "toggle") to avoid conflicts with other clusters that have commands with the same name. The short form is deprecated and will be removed in the next releases.

  > The attributes property of data (passed to the handler function) is writable inside the handler function.

  > YOU CANNOT CALL enpoint.setAttribute() OR endpoint.setCluster() INSIDE THE HANDLER FUNCTION.

At runtime none of these changes will create issues because this is a typing-only change (the runtime signatures didn't change).

At build time (TypeScript compile time), you may see new type errors in plugins that call these overloads, because the types are now more strict/precise.

If you hit build errors:

- update your code to match the new typings (often it is just adjusting the generic/type argument or the inferred type);
- change your verifyMatterbridgeVersion('3.7.0') to require Matterbridge >= 3.7.0.

### Dev News

- [DevContainer]: Change base image to `mcr.microsoft.com/devcontainers/javascript-node:24-trixie`.
- [DevContainer]: Add postStartCommand.

### Added

- [frontend]: Add support for `Hass Ingress` project (https://github.com/lovelylain/hass_ingress). Thanks kramttocs (https://github.com/Luligu/matterbridge/discussions/524).
- [threads]: Add `ArchiveCommand` thread.
- [endpoint]: Add `getSnapshot()` to create a snapshot of matter cluster state.
- [endpoint]: Add `removeCommandHandler()` method.

### Changed

- [package]: Update dependencies.
- [package]: Update actions versions in workflows.
- [frontend]: Bump `frontend` version to v. 3.4.8.
- [frontend]: Refactor archives creation using threads.
- [frontend]: Change basePath to pathName for BrowserRouter.
- [archive]: Use `zipjs` package.
- [archive]: Remove `archiver` and `glob` packages.

### Fixed

- [frontend]: Fix edge case when more then one device with mode = 'server' is in the same plugin. Thanks Ryan (https://github.com/Luligu/matterbridge/pull/528).
- [thermostat]: Fix Thermostat preset implementation.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.6.1] - 2026-03-13

### Dev Breaking Changes

- [getCluster]: The overloads of `getCluster()` method that take Behavior.Type or ClusterType are now typed.
- [setCluster]: The overloads of `setCluster()` method that take Behavior.Type or ClusterType are now typed.

### Added

- [package]: Enable tree-shaking for @matterbridge/utils.
- [package]: Enable tree-shaking for @matterbridge/thread.
- [threads]: Add ThreadsManager class to the cli.
- [threads]: Add WorkerWrapper class.
- [reset-sessions]: Add --reset-sessions parameter to disable resumption records. Use it only if your controller doesn't support resumption.

### Changed

- [package]: Update dependencies.
- [package]: Bump `eslint` to v.10.0.3.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.6.0] - 2026-03-06

### Dev Breaking Changes

- [Oven]: Refactor `Oven` class to use TemperatureNumber for TemperatureControlledCabinet device type.
- [Refrigerator]: Refactor `Refrigerator` class to use TemperatureNumber for TemperatureControlledCabinet device type.
- [Evse]: Refactor `Evse` class as composed device.
- [WaterHeater]: Refactor `WaterHeater` class as composed device.
- [SolarPower]: Refactor `SolarPower` class as composed device.
- [BatteryStorage]: Refactor `BatteryStorage` class as composed device.
- [HeatPump]: Refactor `HeatPump` class as composed device.

### Dev News

- [matter1.5.0]: Add SoilMeasurement cluster and corresponding test.
- [matter1.5.0]: Add ClosureControl and ClosureDimension clusters with corresponding tests.
- [matter1.5.0]: Add SoilSensor class and corresponding tests.
- [matter1.5.0]: Add IrrigationSystem class and corresponding tests.
- [matter1.5.0]: Add Closure class and corresponding tests.
- [matter1.5.0]: Add ClosurePanel class and corresponding tests.
- [matter1.5.0]: Add SoilSensor, IrrigationSystem, Closure, and ClosurePanel device types with corresponding definitions.
- [semtag]: Add `getSemtag()` helper to facilitate adding tagList to the Descriptor cluster. If you use them don't forget to require Matterbridge 3.6.0.
- [getCluster]: Add `getCluster()` method to retrive the state of a cluster. If you use them don't forget to require Matterbridge 3.6.0.
- [setCluster]: Add `setCluster()` method to set the state of a cluster. If you use them don't forget to require Matterbridge 3.6.0.
- [chip-test]: ✅ `TC_DeviceBasicComposition.py` passes.
- [chip-test]: ✅ `TC_DeviceConformance.py` passes.
- [chip-test]: ✅ `TC_DefaultWarnings.py` passes.

### Added

- [docker]: Add the image (tag **s6-rc-legacy** 83 MB). It includes only Matterbridge, using the latest release published on npm. This image is based on `node:22-bullseye-slim` (the last node version supporting armv7), supports `arm64`, `amd64` and `arm/v7` and integrates the `s6-rc overlay` system. Plugins are not included in the image: they will be installed on first run. It will be used for the legacy [Matterbridge Home Assistant Application (Legacy)](https://github.com/Luligu/matterbridge-home-assistant-addon-legacy).
- [frontend]: Add the ability to filter by plugin in the Devices page. Thanks [Tamer Salah](https://github.com/tammeryousef1006).
- [frontend]: Add in the config whiteList and blackList select a filter to remove from the list what is already added. Thanks [Tamer Salah](https://github.com/tammeryousef1006).
- [frontend]: Unregister all devices increments the BasicInformation.configurationVersion. This, if supported on controller side, allows controllers to detect changes in the configuration.

### Changed

- [package]: Update dependencies.
- [package]: Add `@eslint/json`.
- [package]: Add `@eslint/markdown`.
- [docker]: The base image `24-ubuntu-slim` is now built with the latest node 24 release.
- [frontend]: Bump `frontend` version to v. 3.4.7.
- [frontend]: Update dependencies.

### Fixed

- [thermostat]: Remove atomic commands required only with Preset and Schedule features.
- [TemperatureControlledCabinet]: Remove not mandatory Identify cluster from TemperatureControlledCabinet device type.
- [frontend]: Fix config lock from select Devices panel. It broke somehow in the past releases.
- [logger]: Fix logger level in the single class devices. Thanks Reimer Prochnow (https://github.com/Luligu/matterbridge/issues/521).
- [frontend]: Add `charset=utf-8` to type in view and download api. Thanks FredForHACS (https://github.com/Luligu/matterbridge-home-assistant-addon/issues/48).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.5.6] - 2026-02-27

### Dev Breaking Changes

- [rootNode]: The serialNumber and uniqueId for accessory plugins in childbridge mode, and for devices with mode = server, are now taken from the device. These values are persisted in storage and cannot be changed later.
- [devContainer]: Add the guide to [pair Matterbridge with Dev Container](README-DEV.md#how-to-pair-matterbridge-in-dev-containers)
- [devContainer]: Add the new [dev container setup](https://matterbridge.io/reflector/MatterbridgeDevContainer.html).
- [devContainer]: Add the new [reflector dev container setup](https://matterbridge.io/reflector/Reflector.html).

### Dev News

- [binding]: Add for test only MatterbridgeBindingServer.
- [docker]: Add **luligu/matterbridge:chip-test** image (400MB): it is based on Ubuntu LTS, Node.Js 24 LTS and includes connectedhomeip repository with chip-tool, chip-cert and all packages requierd to run yaml and phyton tests. The matterbridge instance inside the container is already paired for yaml and python test. In the container, the chip environment and phyton environment are already active. Just open a shell inside the container with bash and run the yaml or phyton tests. Matterbridge frontend is bound on port 8283. No volumes or port mapping needed.
- [styleguide]: Add [STYLEGUIDE.md](STYLEGUIDE.md).
- [contributing]: Add [CONTRIBUTING.md](CONTRIBUTING.md).

### Added

- [nvm]: Add detection for Nvm (not for production with systemd service).
- [nvm]: Clarify in systemd guides that Nvm cannot be used for production.

### Changed

- [package]: Update dependencies.
- [package]: Bump packages to `automator` v.3.1.0.
- [package]: Bump `eslint` to v.10.0.2.
- [package]: Bump `typescript-eslint` to v.8.56.1.
- [package]: Replace `eslint-plugin-import` with `eslint-plugin-simple-import-sort`.
- [package]: Bump `matter.js` to v.0.16.10. Thanks matter.js team.

### Fixed

- [advertise]: Remove no more used timeout of 15 minutes.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.5.5] - 2026-02-20

### Breaking Changes

- [Node.Js]: Consider to update all not docker based setups to Node.Js 24 that is now the LTS.
- [docker]: Use mb_health instead of curl for HEALTHCHECK. This allows to save around 15MB on the docker image size. If you override the UI port or the protocol, update the health check CMD with mb_health https://localhost/health or disable it.

### Added

- [images]: Add OCI standard labels (https://opencontainers.org/) to docker pipelines.
- [frontend]: Add frontend publishing steps to publish workflow.
- [docker]: Add dockerVersion api.

### Changed

- [package]: Update dependencies.
- [package]: Bump package to `automator` v.3.0.8.
- [package]: Bump `node-persist-manager` to v.2.0.1,
- [package]: Bump `eslint` to v.10.0.0.
- [package]: Bump `matter.js` to v.0.16.9 (suspended, waiting for https://github.com/matter-js/matter.js/issues/3232).

### Fixed

- [frontend]: Fix possible issue with some browsers in check authentication. Thanks Ludovic BOUÉ and k3067e3 (https://github.com/Luligu/matterbridge/issues/498).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.5.4] - 2026-02-13

### Dev Breaking Changes

- [exports]: Removed Matterbridge export from matterbridge.

### Breaking Changes

- [doorLock]: The default value for **DoorLock.actuatorEnabled** has been changed to true. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge/pull/509).
- [ingress]: Removed the `--ingress` parameter used in the old Home Assisant add-on. Update the Matterbridge Home Assistant Application (formerly known as add-on) if you didn't.
- [Node.Js]: Restricted **Node.Js requirents** to `>= 20.19` < 21 or `>= 22.13` < 23 or `>= 24` < 25.
- [Node.Js]: Consider to update all all not docker based setups to Node.Js 24 that is now the LTS.

### Added

- [packages]: Added **@matterbridge/types** monorepo scoped package.
- [packages]: Added **@matterbridge/core** monorepo scoped package.
- [apps]: Added **@matterbridge/frontend** monorepo scoped package.
- [monorepo]: The transition to a modern monorepo setup with scoped packages is now completed.
- [addon]: Added two other s6-rc based images to be used in the next releases of the [Home Assistant Application](https://github.com/Luligu/matterbridge-home-assistant-addon).
- [frontend]: The frontend is now built in the GitHub publish workflow.
- [SystemCheck]: Added a **system check** (run in its own thread) that starts after 2 minutes and checks the most common causes of issues: Node.Js version and network configuration.
- [SystemCheck]: Added parameter **--systemcheck** to run the system check and exit.

### Changed

- [package]: Updated dependencies.
- [matterbridge.io]: Updated docs and styles.
- [docker]: Updated docker readme file to clarify which base image is used.
- [frontend]: Bumped `frontend` version to v. 3.4.5.

### Fixed

- [worflows]: Fixed workflows that failed and dockerfiles.
- [childbridge]: Fixed sequence of disabling a plugin in childbridge mode. Thanks [Tamer Salah](https://github.com/tammeryousef1006).

### Security

During installation you may see in the log a warning that looks scary, for example:

```text
npm warn deprecated glob@10.5.0: Old versions of glob are not supported, and contain widely publicized security vulnerabilities, which have been fixed in the current version. Please update. Support for old versions may be purchased (at exorbitant rates) by contacting i@izs.me
```

This warning does not come from Matterbridge code.

It is emitted by a transitive dependency (the `archiver` package) that pulls in an older `glob` version. Matterbridge does not depend on this version of `glob` directly.

In short: you can safely ignore this message; it is a dependency warning, not a Matterbridge vulnerability.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.5.3] - 2026-02-06

### Dev Breaking Changes

- [logger]: The logger (node-ansi-logger) has been refactored and updated (v.3.2.0) to support the new features below.

### Breaking Changes

- [docker]: Updated latest and dev docker images to use node:24-trixie-slim as base.
- [node]: Consider to update all setups to node 24 that is now the LTS.

### Added

- [docker]: Added workflow, scripts and dockerfile to build the **s6-rc-base** base image used by the Matterbridge Home Assistant Application.
- [docker]: Added workflow, scripts and dockerfile to build the **24-ubuntu-slim** base image used by the ubuntu Matterbridge docker image.
- [frontend]: Added title rendering to the config editor and allow ui properties in 'oneOf', 'anyOf', 'allOf'. Thanks RinDevJunior (https://github.com/Luligu/matterbridge/pull/495).
- [frontend]: Added SearchPluginsDialog in Install plugins panel on the home page.
- [frontend]: Added version/tag selector to HomeInstallAddPlugins. Thanks RinDevJunior for the great idea (https://github.com/Luligu/matterbridge/pull/500).
- [publish]: Migrated to trusted publishing / OIDC.
- [logger]: Added parameter **--no-ansi** to disable ANSI color escape codes in all loggers. Accepts also environment variable **NO_COLOR=1** (https://no-color.org/).
- [package]: Added version.mjs, sync-workspaces.mjs, bundle-workspaces.mjs, publish-workspaces.mjs and pack-workspaces.mjs scripts for managing monorepo packages versions and dependencies.

### Changed

- [package]: Updated dependencies.
- [workflows]: Updated all workflows to use Node.js 24.
- [readme]: Updated readme files to clarify which Node.js version should be installed.
- [docker]: Updated docker readme file to clarify which base image is used.
- [matter.js]: Bump to matter.js v. 0.16.8.
- [frontend]: Bumped `frontend` version to v. 3.4.4.
- [frontend]: Updated `frontend` dependencies.
- [frontend]: Updated rendering of button actions in config editor.

### Fixed

- [publish]: Updated publish.yml to trigger the correct docker-buildx-latest.yml.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.5.2] - 2026-01-31

### Added

- [matterbridge]: Added brand to MatterbridgeAccessoryPlatform and MatterbridgeDynamicPlatform.
- [PluginManager]: Verify brand of MatterbridgePlatform, MatterbridgeAccessoryPlatform and MatterbridgeDynamicPlatform.
- [PluginManager]: Added frontend message when a plugin is not added cause it is in the pluginIgnoreList or for other issues.
- [MatterbridgePlatform]: Verify brand of MatterbridgeEndpoint.
- [BasicVideoPlayer]: Added **Basic Video Player** class (suported by SmartThings).
- [frontend]: Added **pluginIgnoreList** to avoid to install a plugin that is only a test or a name reservation on npm.
- [docker]: Added instructions about how to disable the health check when you override the frontend port or enable https.
- [Alexa]: Added a full review of supported device types and known issues. Thanks [Tamer Salah](https://github.com/tammeryousef1006).
- [virtual]: Added outlet to mounted switch device type in virtual devices (Matter 1.4.2). Now the mounted switch is supported by all controllers.
- [package]: Added @matterbridge/thread monorepo scoped package.
- [docker]: Added mb_health bin to be used with docker health check. It allows to reduce the image size by 20MB.

### Changed

- [package]: Updated dependencies.
- [docker]: Clarified in [README-DOCKER.md](README-DOCKER.md) the content of the matterbridge docker images on Docker Hub.
- [frontend]: Bumped `frontend` version to v. 3.4.3.
- [frontend]: For the matterbridge docker image with tag dev, the frontend now shows the versions with the tag git.
- [worker]: Bumped worker module to v. 1.1.0.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.5.1] - 2026-01-24

### Added

- [mb_mdns]: Added additional mDNS service types for discovery.
- [workflows]: Added npm registry URL and caching to Node.js setup in workflow files.
- [workflows]: Added concurrency settings in build.yml to cancel previous runs in GitHub Actions.
- [preset]: Added Thermostat with preset feature. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge/pull/482).
- [matter.js]: Bump to matter.j v. 0.16.6.
- [matter.js]: Bump to matter.j v. 0.16.7.
- [mb_mdns]: Added --ip-filter params to filter incoming mDns messages by sender ip.
- [express]: Added a login check for internal express api. The /health and /memory api don't need a login. Thanks Rogibaer (https://github.com/Luligu/matterbridge-hass/issues/149).
- [readme]: Added a section with the data structure and backup/restore guidelines.
- [matterbridge]: Added brand to MatterbridgePlatform and MatterbridgeEndpoint.

### Changed

- [package]: Updated dependencies.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.5.0] - 2026-01-20

### Breaking Changes

- [matter]: This release brings the upgrade to matter 1.4.2 and matter.js 0.16.x. It may cause the controllers to see a new device.
- [childbridge]: Fixed nodeLabel from deviceName in childbridge mode. It may cause the controllers to see a new device.
- [modeserver]: Fixed nodeLabel from deviceName for server node devices. It may cause the controllers to see a new device.
- [matterbridge]: On restart (typically on the Home Assistant addon), when the plugin is not found and is reinstalled, it is now reinstalled from the latest dev if it was on the dev branch.
- [docker]: Removed the arch linux/arm/v7 from all docker images.

### Changed device types in Matter 1.4.2

- [all]: Added ScenesManagement Cluster that is no more provisional.
- [onOffMountedSwitch]: Updated onOffOutlet and onOffMountedSwitch: when using the mounted device types add as well the outlet device types on the same endpoint as subset device type.
- [dimmableMountedSwitch]: Updated dimmableOutlet and dimmableMountedSwitch: when using the mounted device types add as well the outlet device types on the same endpoint as subset device type.
- [coverDevice]: Updated coverDevice rev. 4 and removed Scene Management cluster.
- [roboticVacuumCleaner]: Updated roboticVacuumCleaner rev. 4: OperationCompletion event for RVC Operational State cluster is now mandatory (TODO: check behavior).
- [laundryWasher]: Updated laundryWasher rev. 2: OperationCompletion event for Operational State cluster is now mandatory (TODO: check behavior).
- [laundryDryer]: Updated laundryDryer rev. 2: OperationCompletion event for Operational State cluster is now mandatory (TODO: check behavior).
- [dishwasher]: Updated dishwasher rev. 2: OperationCompletion event for Operational State cluster is now mandatory (TODO: check behavior).
- [refrigerator]: Updated refrigerator: Temperature Controlled Cabinet with Cooler condition.
- [microwaveOven]: Updated microwaveOven rev. 2: OperationCompletion event for Operational State cluster is now mandatory (TODO: check behavior).
- [cookSurface]: Updated cookSurface rev. 2: TemperatureLevel is the only valid temperature control mode.
- [temperatureControlledCabinetCooler]: Updated temperatureControlledCabinetCooler rev. 5: TemperatureNumber is the only valid temperature control mode.
- [temperatureControlledCabinetHeater]: Updated temperatureControlledCabinetHeater rev. 5: TemperatureNumber is the only valid temperature control mode and OperationCompletion event for Oven Cavity Operational State cluster is now mandatory (TODO: check behavior).

### Changed clusters in Matter 1.4.2

- [BridgedDeviceBasicInformation]: Revision 5 - ConfigurationVersion attribute added as P O.
- [DoorLock]: Revision 9 - Removed AlarmMask attribute.
- [ElectricalPowerMeasurement]: Revision 2 - Changed reactive and apparent power fields to use new data types. Revision 3 - Changed range of apparent current field to allow negative apparent current.
- [FanControl]: Revision 5 - Clarified attribute usage, added conformance column.
- [Thermostat]: Revision 9 - Removed AlarmMask attribute and AlarmCodeBitmap Type.
- [Identify]: Revision 6 - Added Q quality for IdentifyTime attribute.
- [WindowCovering]: Revision 6 - Marked AbsolutePosition feature and associated elements provisional.
- [RvcCleanMode]: Revision 4 - Added VacuumThenMop cleaning mode.
- [RvcOperationalState]: Revision 4 - Added several operational states and errors.
- [ServiceArea]: Revision 2 - Renamed InitialTimeEstimate to EstimatedTime.

### Added

- [jest]: Added cache inside the repo in .cache/jest.
- [frontend]: Enhanced logging for HTTP/HTTPS server binding in Frontend class.
- [matterbridge]: Excluded specific network interfaces when looking for the first external interface.
- [thermostat]: Conformance to new matter.js internal attributes externalMeasuredIndoorTemperature and externallyMeasuredOccupancy (not in Matter 1.4.2 specs).
- [scenes]: Added SceneManagement cluster when required.
- [server]: Added start and stop devices server mode in plugin restart.
- [server]: Added start and stop devices server mode in plugin enable and disable.
- [matter.js]: Bump to matter.j v. 0.16.0.
- [matter.js]: Bump to matter.j v. 0.16.1.
- [matter.js]: Bump to matter.j v. 0.16.2.
- [matter.js]: Bump to matter.j v. 0.16.3.
- [matter.js]: Bump to matter.j v. 0.16.4.
- [matter.js]: Bump to matter.j v. 0.16.5.
- [frontend]: Added the --bind parameter to bind the frontend to a specific address. Defaults to all addresses.

### Changed

- [package]: Updated dependencies.
- [eslint]: Moved cache in .cache/.eslintcache.
- [prettier]: Moved cache in .cache/.prettiercache.
- [DevContainer]: Refactor DevContainer to use bridge mode and matterbridge docker network.
- [frontend]: Bumped `frontend` version to v. 3.4.2.

### Fixed

- [evse]: Fixed the EnergyEvse.chargingEnabledUntil attribute that was wrongly set in the disable command (spec 9.3.8.4).
- [package]: Fixed the devDependencies that slipped in for a bug in 3.4.7.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.4.7] - 2026-01-12

### Added

- [docker]: Released for test and development the alpine and ubuntu images on Docker Hub. They are for amd64 arm64 and based on node 24. No plugins inside.
- [docker]: Updated [README-DOCKER.md](README-DOCKER.md) to include alpine and ubuntu images specifications.
- [package]: Added scripts for workspaces.
- [reflector]: [Full guide](https://matterbridge.io/reflector/Reflector.html).
- [@matterbridge]: Created scope @matterbridge.
- [package]: Added @matterbridge/jest-utils, @matterbridge/vitest-utils, @matterbridge/utils and @matterbridge/dgram monorepo scoped packages.
- [bug_report]: Updated the bug report issue template.
- [dockerfile]: Refactored dockerfiles and entrypoints for main, dev, ubuntu and alpine.
- [docker]: Removed from docker hub all images untagged or tag 1.x.x and 2.x.x (350 GB).
- [eslint]: Added --cache.
- [prettier]: Added --cache.

### Changed

- [package]: Updated dependencies.
- [dgram]: Bumbed version number to 1.0.3 and excluded virtual, overlay, or tunnel interfaces in Dgram class.
- [network]: Bumbed version number to 1.0.3.

### Fixed

- [macOS]: Fixed the macOS launchctl configuration file. Update it from the README-MACOS-PLIST.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.4.6] - 2026-01-02

### Added

- [MdnsReflectorClient]: Added already seen cache.
- [MdnsReflectorServer]: Added --share-with-clients to share mDNS between all reflector clients.
- [reflector]: [Full guide](https://github.com/Luligu/matterbridge/blob/dev/docker-reflector/Docker%20reflector.md).
- [package]: Moved to monorepo and workspaces.
- [package]: Refactored scripts for jest with cross-env.
- [jest]: Typed jest config.
- [vitest]: Refactored configuration.
- [eslint]: Refactored configuration.
- [docker]: Prepare to release also alpine and ubuntu images on Docker Hub. Both only for amd64 arm64 and based on node 24.

### Changed

- [package]: Updated dependencies.
- [reflector]: Bumped `reflector` version to v.1.1.0.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.4.5] - 2025-12-27

### Added

- [DevContainer]: Refactored Dev Container setup. The Matterbridge instance can now be paired on native Linux hosts or WSL 2 with Docker engine CLI integration. On Docker Desktop on Windows or macOS is not possible cause Docker Desktop runs inside a VM and not directly on the host so mDNS is not supported.
- [DevContainer]: Since is now possible to pair from Dev Container, named volumes have been added to persist storage and plugins across rebuilds.
- [mb_mdns]: Added query and advertise interval. Improved help for easy mDNS testing.
- [mb_mdns]: Advertise full DNS-SD record set (PTR/SRV/TXT/A/AAAA) for matterbridge.\_http.\_tcp.local on port 8283.
- [Mdns]: Added TXT/SRV/A/AAAA encoders into the Mdns class.
- [Mdns]: Mdns.sendResponse now accepts an array and sends multi-answer responses.
- [MdnsReflectorClient]: Added MdnsReflectorClient class.
- [MdnsReflectorServer]: Added MdnsReflectorServer class.

### Changed

- [package]: Updated dependencies.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.4.4] - 2025-12-19

### Added

- [frontend]: Set automatically autoScroll to false in mobileMode.
- [frontend]: Added Log length: 100, 200, 500, 1000.
- [frontend]: Added Log search with case-insensitive regex: use /regex/ in the search field to activate the regex search mode (i.e. /Frontend/). See [Regex](https://github.com/Luligu/matterbridge/tree/dev?tab=readme-ov-file#how-to-use-the-regex-search-in-the-log-page).
- [frontend]: Differentiated update icon color: primary color for latest and secondary color for dev.
- [frontend]: Added `Reset the frontend UI` in the Reset menu. It will reset the frontend local storage to the default and reload the page.
- [MbfTable]: Added ConditionalTooltip to show clipped column cells. Used in the Cluster table for a better user experience.
- [frontend]: Added battery level to Devices panel in the Home page. Thanks [Tamer Salah](https://github.com/tammeryousef1006).

### Changed

- [package]: Updated dependencies.
- [frontend]: Bumped `frontend` version to v.3.4.1.

### Fixed

- [doorLock]: Fixed DoorLock.supportedOperatingModes. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge/issues/454).
- [frontend]: Fixed mobileMode menu navigation. Thanks Calimerorulez (https://github.com/Luligu/matterbridge/issues/457).
- [matterbridge]: Fixed debug level of matter logger.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.4.3] - 2025-12-12

### Breaking Changes

- [frontend]: This version of the frontend features full responsiveness till a width of 360 pixel (smallest smartphones).
  Mobile mode starts automatically below 1200 x 900 pixels.
  From the View menu of the frontend is possible to request the desktop site or the mobile site for the mobile mode.

### Added

- [frontend]: Added homepage icon and link to https://matterbridge.io/.
- [frontend]: Added settings to request Desktop site or Mobile site in mobile mode.
- [matterbridge]: Added more frontend messages on start when a plugin is in error state. It is more clear when the bridge will not start for plugin errors.

### Changed

- [package]: Updated dependencies.
- [frontend]: Bumped `frontend` version to v.3.4.0.
- [package]: Changed homepage to https://matterbridge.io.
- [frontend]: Changed help link to https://matterbridge.io/README.html.
- [frontend]: Changed changelog link to https://matterbridge.io/CHANGELOG.html.
- [frontend]: Changed changelog icon to HistoryOutlinedIcon.
- [frontend]: Removed column Url from Devices panel in the Home page. It is already available on the Devices page.
- [frontend]: Mobile mode starts below 1200 x 900 and is fully resizable and responsive till a width of 360 pixel.

### Fixed

- [matterbridge]: Plugin version is now updated even if the plugin is disabled.
- [matterbridge]: Fixed default delay and fixed_delay to 120 seconds.
- [frontend]: Fixed resize in desktop mode.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.4.2] - 2025-12-05

### Race condition

We have a race condition when, after a blackout or with docker compose or with other systems that start more then one process, Matterbridge starts before other required system or network components.

Race condition can cause missing configuration or missed devices on the controller side. All Matterbridge official plugins already wait for system and network components to be ready so there is no need of delay.

To solve the race condition on blackout, use the --delay parameter. There is no delay on normal restart cause the delay is applied only in the first 5 minutes from system reboot.

To solve the race condition on docker compose, use the --fixed_delay parameter. The start will always be delayed.

### Added

- [frontend]: Added throttle and timeout to autoScroll in the logs.
- [frontend]: Log filters are now applied to existing messages too.
- [frontend]: Added close on success to Install dialog.
- [BroadcastServer]: Added check for port closed.
- [platform]: Added isShuttingDown property to MatterbridgePlatform.
- [delay]: Added --delay [seconds]. It will wait to start Matterbridge for the specified delay (default 2 minutes) if the system uptime is less then 5 minutes. It is a safe switch to avoid race conditions on start after a blackout.
- [fixed_delay]: Added --fixed_delay [seconds]. It will wait to start Matterbridge for the specified delay (default 2 minutes). It is a safe switch to always avoid race conditions on start on docker compose. Use only if really needed cause it will always wait.

### Changed

- [package]: Updated dependencies.
- [frontend]: Bumped `frontend` version to v.3.3.3.
- [thread]: Bump `BroadcastServer` to v.2.0.1.

### Fixed

- [frontend]: Fixed persistance of autoScroll.
- [frontend]: Fixed parameters info of Log panel in the Home page.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.4.1] - 2025-12-01

### Added

- [matterbridge.io]: Updated website https://matterbridge.io with all guides.
- [matterbridge]: Added addVirtualEndpoint() to match Matterbridge thread module.
- [BroadcastServer]: Backport BroadcastServer v.2.0.0 from Matterbridge thread module.
- [MatterbridgePrefix]: Added **worker thread** to get the global node_modules.
- [PluginManager]: Improved the resolve method to resolve automatically also in the plugin directory. Usefull for developing with DevContainer.

### Changed

- [package]: Updated dependencies.
- [frontend]: Updated dependencies.
- [frontend]: Bumped `frontend` version to v.3.3.2.
- [platform]: Bumped `MatterbridgePlatform` v.1.6.0.
- [thread]: Bump `BroadcastServer` to v.2.0.0.
- [updates]: The update availability check now starts after 5 minutes and each 12 hours. It can also be triggered from the frontend.

### Fixed

- [frontend]: Fixed when the user put special characters in password. Thanks Dabern (https://github.com/Luligu/matterbridge/issues/443).
- [frontend]: Fixed minimum size to 1300x1024 and add a max width to Url. Thanks Ricardo B. (https://github.com/Luligu/matterbridge-home-assistant-addon/issues/23).

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.4.0] - 2025-11-26

### Development Breaking Changes

Removed the following long deprecated elements:

- [platform]: Matterbridge instead of PlatformMatterbridge in the platform constructor (deprecated since 3.3.0).
- [endpoint]: uniqueStorageKey instead of id in MatterbridgeEndpointOptions (deprecated since months).
- [endpoint]: endpointId instead of number in MatterbridgeEndpointOptions (deprecated since months).

### Added

- [endpoint]: Added getChildEndpointById() and getChildEndpointByOriginalId().
- [endpoint]: Deprecated getChildEndpointByName(). Use getChildEndpointById() or getChildEndpointByOriginalId().
- [platform]: Added wssSendSnackbarMessage method to MatterbridgePlatform for sending snackbar notifications to the frontend.
- [doorLock]: Added autoRelockTime attribute with default 0.
- [DevContainer]: Added instructions for testing a plugin with a paired controller when using DevContainer.
- [platform]: Made internal use methods and properties hard-private.
- [platform]: Added size(), getDeviceByName(), getDeviceByUniqueId(), getDeviceBySerialNumber(), getDeviceById(), getDeviceByOriginalId(), getDeviceByNumber() and hasDeviceUniqueId() methods to retrieve a registered device.
- [platform]: Added isReady, isLoaded, isStarted and isConfigured properties.
- [matterbridge.io]: Updated website https://matterbridge.io.

### Changed

- [package]: Updated dependencies.
- [platform]: Bumped MatterbridgePlatform v.1.4.0.
- [deviceManager]: Bumped DeviceManager v.1.1.1.
- [pluginManager]: Bumped PluginManager v.1.3.1.
- [broadcastServer]: Bumped BroadcastServer v.1.0.3.
- [jest]: Bumped jestHelpers v.1.0.13.
- [spawn]: Bumped spawn module v.1.2.0.

<a href="https://www.buymeacoffee.com/luligugithub"><img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80"></a>

## [3.3.8] - 2025-11-15

### Development Breaking Changes

This will be the last release with the following long deprecated elements:

- [platform]: Matterbridge instead of PlatformMatterbridge in the platform constructor (deprecated since 3.0.0).
- [endpoint]: uniqueStorageKey instead of id in MatterbridgeEndpointOptions (deprecated since months).
- [endpoint]: endpointId instead of number in MatterbridgeEndpointOptions (deprecated since months).

So please update your plugin.

### Added

- [endpoint]: Added matterbridgeEndpointTypes.
- [devices]: Added tests for device types and their revision changes.
- [clusters]: Added test for clusters and their revision changes.
- [chip]: Added fetch script to download zcl data from connectedhomeip.
- [endpoint]: Added createDefaultPowerSourceBatteryClusterServer(). Add Power Source cluster for a generic battery device.
- [platform]: Added setSchema() to temporarly set the schema for the config editor.
- [platform]: Added getSchema() to retrieve the schema from the Matterbridge plugin manager.
- [platform]: Added return value to registerVirtualDevice().

### Changed

- [package]: Updated dependencies.
- [package]: Bumped jestHelpers v.1.0.12.
- [endpoint]: Changed long deprecated uniqueStorageKey with id in MatterbridgeEndpointOptions.
- [endpoint]: Changed long deprecated endpointId with number in MatterbridgeEndpointOptions.
- [endpoint]: Added property originalId in MatterbridgeEndpoint to store the original id passed in MatterbridgeEndpointOptions (since it can be changed for matter.js storage compatibility).
- [endpoint]: Changed logger level of single device classes.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.3.7] - 2025-11-08

### Breaking Changes

- [frontend]: When a plugin is first added, it will not be anymore started to allow to configure it before restarting.

### Added

- [matterbridge]: Added a first check for plugin existence (docker pull or Hass add-on rebuild) and reinstall it before parsing the plugin. The error messages have been removed.
- [service]: Added [configuration](README-SERVICE-OPT.md) to run matterbridge as a daemon with systemctl (Linux only), private global node_modules, user/group matterbridge and no sudo required.

### Changed

- [package]: Updated dependencies.
- [frontend]: Bumped `frontend` version to 3.3.1.
- [PluginManager]: Bumped `PluginManager` version to 1.3.0.
- [DeviceManager]: Bumped `DeviceManager` version to 1.1.0.
- [frontend]: Readded password dialog when running in Ingress.

### Fixed

- [frontend]: Fixed route fallback and cross platform path failing randomly with node prefix.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.3.6] - 2025-11-01

### Changed

- [package]: Updated dependencies.
- [frontend]: Bumped `frontend` version to 3.3.0.
- [frontend]: Updated dependencies.
- [frontend]: Removed password dialog when running in Ingress.

### Fixed

- [ingress]: Fixed websocket connection from Ingress.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.3.5] - 2025-10-31

### Breaking Changes

- [concentrationMeasurement]: Changed the default unit of measurement of some concentration measurement clusters to adapt to the generally used (and supported by Apple Home). Is is always possible to pass a different unit of measurement (Tvoc is Ugm3. Formaldehyde is Mgm3. Pm1, Pm2.5 and Pm10 are Ugm3. Ozone is Ugm3. Radon is Bqm3.)

### Added

- [thread]: Added get_log_level and set_log_level to BroadcastServer.
- [frontend]: Added password check to WebSocket.
- [service]: Added link to [configuration](README-SERVICE-LOCAL.md) to run matterbridge as a daemon with systemctl (Linux only) and with local global node_modules (no sudo required).

### Changed

- [package]: Updated dependencies.
- [frontend]: Bumped `frontend` version to 3.2.4.

### Fixed

- [service]: Fixed systemd [configuration](README-SERVICE-LOCAL.md) with local global node_modules.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.3.4] - 2025-10-24

### Breaking Changes

- [nodejs]: Matterbridge will not start if the Node.js version is less then 20.x.x.

### Added

- [frontend]: Added debounce to MatterSettings.
- [cli]: Bumped `cli` version to 3.0.0 with backport of Traker and Inspector from thread module.
- [powerSource]: Added MatterbridgePowerSourceServer. It initializes the enpointList of the PowerSource cluster.
- [thread]: Added BroadcastServer to Matterbridge.
- [service]: Added configuration [guide](README-SERVICE-LOCAL.md) to run matterbridge as a daemon with systemctl (Linux only) and with local global node_modules (no sudo required).

### Changed

- [package]: Updated dependencies.
- [package]: Optimized @matter imports.
- [endpoint]: Optimized memory requirements.
- [matter]: Bumped `matter.js` version to 0.15.6. Thanks matter.js!
- [frontend]: Bumped `frontend` version to 3.2.3.
- [thread]: Bumped `BroadcastServer` version to 1.0.1.

### Fixed

- [thrmostat]: Fixed minSetpointDeadBand data type. Thanks Apollon!

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.3.3] - 2025-10-18

### Added

- [thread]: Added timestamp to WorkerMessage.
- [macOS]: Added the [plist configuration guide](README-MACOS-PLIST.md).
- [frontend]: Added download diagnostic and download history to Download menu.
- [frontend]: Added icon to open the cpu and memory usage in System Information panel.
- [thermostat]: Added thermostatRunningState attribute. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge/pull/410).
- [ElectricalPowerMeasurement]: Added createApparentElectricalPowerMeasurementClusterServer cluster helper. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge/pull/411).
- [DeviceEnergyManagementMode]: Added logic to set optOutState. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge-example-dynamic-platform/issues/34).
- [Thermostat]: Added provisional support for setActivePresetRequest. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge-example-dynamic-platform/issues/38).

### Changed

- [package]: Updated dependencies.
- [frontend]: Bumped `frontend` version to 3.2.2.
- [frontend]: Added update check on start.
- [frontend]: Added icon to update dev in the Header and removed the yellow badges.
- [frontend]: Added icon to update plugin latest and dev and removed the yellow badges.
- [frontend]: Added plugin Path in the Name Tooltip.
- [history]: Added external and array buffers to the history chart.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.3.2] - 2025-10-13

### Fixed

- [frontend]: Fixed update to latest.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.3.1] - 2025-10-12

### Breaking Changes

- [frontend]: When a plugin is first installed, it will not be anymore started to allow to configure it before restarting.
- [index]: Removed old plugin api compatibility since it was changed one year ago.

### Added

- [network]: Added getInterfaceDetails() function.
- [network]: Added getInterfaceName() function.
- [network]: Optimized code.
- [matterbridge]: Added SharedMatterbridge readonly type.
- [thread]: Added BroadcastServer to frontend, plugins and devices.
- [cli]: Added cpu and memory history to cli.
- [cli]: Added cpu and memory peaks history to cli.
- [cli]: Added host cpu and process cpu to cli.
- [frontend]: Added process cpu to SystemInformation.
- [frontend]: Added under 'View' menu the item 'Matterbridge diagnostic log'. It shows the complete matter server nodes. The page is static and data are embedded so it can be sent for debug.
- [frontend]: Added under 'View' menu the item 'Matterbridge system history'. It shows the graph page of the last 12h of host cpu, process cpu and memory usage (rss, heap used, heap total with peaks). The page is static and data are embedded so it can be sent for debug.

### Changed

- [package]: Updated dependencies.
- [matterbridge]: Removed matterbridgeInformation. It will be recreated when the frontend requires it.
- [frontend]: Bumped `frontend` version to 3.2.1.
- [frontend]: Refactored InstallProgressDialog.
- [spawn]: Refactored spawnCommand for compatibility with InstallProgressDialog.
- [matter.js]: Bumped `matter.js` to 0.15.5. Thanks matter.js!
- [backend]: Optimized imports.
- [cli]: Bumped `cli` version to 2.1.0.

### Fixed

- [frontend]: Fixed matter log on file not setting correctly.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.3.0] - 2025-10-03

### Development Breaking Changes Notice

- [matterbridge]: Now, internal use only properties are private readonly and internal use only methods are private.
- [platform]: Now, internal use only properties are private readonly and internal use only methods are private.
- [platform]: The signature of the matterbridge param in the platform constructor has changed from Matterbridge to `PlatformMatterbridge` which has only the appropriate readonly properties from matterbridge.

This change, necessary to achieve plugin isolation, will require all plugins to be updated in two steps.

1. `After` matterbridge `3.3.0` is published as latest:

- update the plugin platform constructor with the new signature:

```typescript
  constructor(matterbridge: PlatformMatterbridge, log: AnsiLogger, config: PlatformConfig)
```

- require matterbridge 3.3.0:

```typescript
if (this.verifyMatterbridgeVersion === undefined || typeof this.verifyMatterbridgeVersion !== 'function' || !this.verifyMatterbridgeVersion('3.3.0')) {
  throw new Error(`This plugin requires Matterbridge version >= "3.3.0". Please update Matterbridge from ${this.matterbridge.matterbridgeVersion} to the latest version."`);
}
```

- check that you are not using any matterbridge calls directly (this should not be the case).

In this phase (matterbridge `3.3.x`) all plugins will continue to build and run even without updates.

2. `After` matterbridge `3.4.0` is published as latest, the new signature `PlatformMatterbridge` with the plugin isolation will be effective.

```typescript
export type PlatformMatterbridge = {
  readonly systemInformation: SystemInformation;
  readonly homeDirectory: string;
  readonly rootDirectory: string;
  readonly matterbridgeDirectory: string;
  readonly matterbridgePluginDirectory: string;
  readonly globalModulesDirectory: string;
  readonly matterbridgeVersion: string;
  readonly matterbridgeLatestVersion: string;
  readonly matterbridgeDevVersion: string;
  readonly bridgeMode: 'bridge' | 'childbridge' | 'controller' | '';
  readonly restartMode: 'service' | 'docker' | '';
  readonly aggregatorVendorId: VendorId;
  readonly aggregatorVendorName: string;
  readonly aggregatorProductId: number;
  readonly aggregatorProductName: string;
};
```

In this phase (matterbridge `3.4.x`) all plugins will not build and will not run without updates.

### Added

- [frontend]: Bumped `frontend` version to 3.2.0.
- [frontend]: Added SystemInfo to Settings.
- [frontend]: Added RvcRunMode to IconView.
- [frontend]: Added tagList to IconView.
- [frontend]: Added prettier, eslint-config-prettier and eslint-plugin-prettier.
- [matterbridge]: Added SmokeCoAlarm to frontend state update.
- [matterbridge]: Added RvcRunMode to frontend state update.
- [matterbridge]: Added RvcCleanMode to frontend state update.
- [matterbridge]: Added RvcOperationalState to frontend state update.
- [matterbridge]: Added ServiceArea to frontend state update.
- [matterbridge]: Added ModeSelect to frontend state update.

### Changed

- [package]: Updated dependencies.
- [frontend]: General improvements and small bug fixes.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.2.9] - 2025-09-27

### Breaking Changes

- [profiles]: Profile management has changed. Now, each profile has its own independent directories under `profiles` with storage, matterstorage, plugin config, and plugin directory. This means that if you are using profiles, Matterbridge will not find the old profile data. The new profile management allows to run multiple instances of matterbridge (change the frontend port and the matter port for each profile) or to simply make a test of a new plugin without modifing your production setup.

### Added

- [frontend]: Bumped `frontend` version to 3.1.0. Now, 100% on typescript and fully typed with the backend.
- [frontend]: Removed legacy `react-table` and created an autonomous component `MbfTable`. Features: unique UI for all tables with integrated column sorting and column selection.
- [frontend]: Use MbfTable for Plugins, Devices, Registered devices and Clusters tables.
- [frontend]: Optimized WebSocker message handlers. Now, the handler targets the component.
- [frontend]: Removed dangerouslySetInnerHTML from log rendering.
- [frontend]: Added push update to Icon view and table view cluster panel. Now, they updates data in real time.
- [frontend]: Added install progress dialog when installing or uploading packages.
- [endpoint]: Added occupancy feature to all Thermostat cluster helpers. When provided (either false or true) it will create a Thermostat with occupancy feature.
- [endpoint]: Added outdoorTemperature to all Thermostat cluster helpers. Default is undefined (it will be ignored).

### Changed

- [matter]: Bumped `matter.js` version to 0.15.4. Thanks matter.js!
- [package]: Updated dependencies.

### Fixed

- [frontend]: Fix default values (devices) for homePageMode (logs/devices) in MatterbridgeSettings.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.2.8] - 2025-09-20

### Added

- [logger]: Set different color for log names to matterbridge, frontend and matter.js.
- [frontend]: Bumped `frontend` version to 3.0.0.
- [frontend]: Bumped `react` version to 19.1.1.
- [frontend]: Bumped `react-router` version to 7.9.1.
- [frontend]: Bumped `@mui` version to 7.3.2.
- [frontend]: Bumped `@rjsf` version to 5.24.13.
- [frontend]: Dropped `Create React App (CRA)` and moved to `Vite`.
- [frontend]: Added `eslint` and `vitest`.
- [frontend]: Typed broadcast messages.
- [frontend]: Typed api request and api response messages.
- [frontend]: Updated the QRCode component to be used in bridge mode and childbridge mode and for the devices with mode='server'. Features: turn on and off pairing mode, resend mDns advertise, remove single fabrics, formatted manual paring code, copy to clipboard the manual pairing code.

### Changed

- [package]: Updated dependencies.

### Fixed

- [childbridge]: Fixed the case when the plugin didn't restart in childbridge mode when it didn't add any device.
- [shutdown]: Fixed the case when shutting down the http(s) server took 10 seconds.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.2.7] - 2025-09-14

### Breaking Changes

- [platform]: Typed PlatformConfig with the default properties: name, type, version, debug and unregisterOnShutdown.
- [platform]: Removed DefaultPlatformConfig interface definition.

### Added

- [jest]: Added Jest helpers module.
- [colorControl]: Added createEnhancedColorControlClusterServer (provisional to run compatibility tests on all controllers).
- [frontend]: Bumped `frontend` version to 2.7.6.
- [frontend]: Added api/view-diagnostic.
- [frontend]: Refactored the QRCode component for device with mode='server' (e.g. the Rvcs): added turn on and off pairing mode, resend mDns advertise, remove single fabrics, formatted manual paring code, copy to clipboard the manual pairing code and is fully web socket based. The main QRCode panel will have the same features (bridge mode and childbridge mode) in the next release.

### Changed

- [package]: Updated dependencies.
- [matterbridge.io]: Updated web site [matterbridge.io](https://matterbridge.io).

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.2.6] - 2025-09-06

### Added

- [frontend]: Added primary color to QR icon in childbridge mode if the plugin is not paired.
- [frontend]: Added secondary color to QR icon in childbridge mode if the plugin server node is paired but doesn't have at least 1 session and 1 subscription.
- [frontend]: Added color red to QR icon in childbridge mode if the plugin server node is not online.
- [frontend]: Added primary color to QR icon of 'server' mode devices if the device is not paired.
- [frontend]: Added secondary color to QR icon of 'server' mode devices if the device server node is paired but doesn't have at least 1 session and 1 subscription.
- [frontend]: Added color red to QR icon of 'server' mode devices if the device server node is not online.
- [frontend]: Added serialNumber to QR icon of 'server' mode devices.
- [frontend]: Bumped `frontend` version to 2.7.5.
- [childbridge]: Added restart needed when the plugin is first added in childbridge mode.
- [childbridge]: Create the server node for Dynamic plugins even if they have 0 devices. This allow to pair empty plugins in huge setup.
- [select]: Enhanced documentation for Platform setSelectDevice, setSelectDeviceEntity, and setSelectEntity methods with schema examples (see the Jsdoc of the methods).
- [MatterbridgeEndpoint]: Improved documentation in jsdoc.
- [AirConditioner]: Added AirConditioner() class and Jest test. It is not supported correctly by Google. Improved createDefaultThermostatUserInterfaceConfigurationClusterServer().
- [DeviceTypes]: Add Chapter 10. Media Device Types.
- [Speaker]: Added Speaker() class and Jest test. Supported only by SmartThings.
- [mb_mdns]: Added help screen and the ability to filter mDNS packets. Useful to see all paired and commissionable Matter devices on the network.
- [matter.js]: Removed legacy and deprecated calls to Logger.setLogger etc. and use Logger.destinations.

### Changed

- [package]: Updated dependencies.
- [package]: Bumped Jest to v. 30.1.3. (this version finally solves the broken ESM module mock).
- [jest]: Refactor all tests units.

### Fixed

- [jest]: Fixed cli test failing with Jest v. 30.1.3.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.2.5] - 2025-09-02

### Added

- [refrigerator]: Added RefrigeratorAlarm cluster.
- [refrigerator]: Added setDoorOpenState method to set the doorOpen state of RefrigeratorAlarm cluster.
- [refrigerator]: Added triggerDoorOpenState method to trigger the alert for the doorOpen state of RefrigeratorAlarm cluster.
- [frontend]: Bumped `frontend` version to 2.7.4.

### Changed

- [package]: Updated dependencies.
- [devContainer]: Updated devContainer with repository name for the container.

### Fixed

- [refrigerator]: Fixed device type.
- [frontend]: Fixed padding in QRDivDevice (devices in 'server' mode).

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.2.4] - 2025-08-29

### Added

- [platform]: Added clearEntitySelect() to Platform.

### Changed

- [package]: Updated dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.2.3] - 2025-08-20

### Added

- [Oven]: Added Oven() class and Jest test. It is not supported by the Home app.
- [MicrowaveOven]: Added MicrowaveOven() class and Jest test. It is not supported by the Home app.
- [Cooktop]: Added Cooktop() class and Jest test. It is not supported by the Home app.
- [Refrigerator]: Added Refrigerator() class and Jest test. It is not supported by the Home app.
- [Pages]: Added first draft of https://luligu.github.io/matterbridge.
- [Matter]: Added Matter Specification Version 1.0, 1.1, 1.2, 1.3, 1.4 and 1.4.1 pdf files.
- [Development]: Improved README-DEV.md.

### Changed

- [package]: Updated dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.2.2] - 2025-08-10

### Changed

- [package]: Updated dependencies.

### Fixed

- [frontend]: Fixed new Matterbridge frontend version message on the Home page.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.2.1] - 2025-08-10

### Added

- [platform]: Added uniqueId validation in registerDevice method. It prevents to register a device if the implementation didn't call createDefaultBasicInformationClusterServer() or createDefaultBridgedDeviceBasicInformationClusterServer().
- [platform]: Added deviceName validation in registerDevice method.
- [platform]: Added serialNumber validation in registerDevice method.
- [endpoint]: Removed static MatterbridgeEndpoint.bridgeMode.
- [endpoint]: Removed BasicInformationServer remap to BridgedDeviceBasicInformationServer in MatterbridgeEndpoint.
- [platform]: Added BasicInformationServer remap to BridgedDeviceBasicInformationServer in MatterbridgePlatform registerDevice method when needed (bridgeMode = `bridge` and platform type = `DynamicPlatform` in `childbridge` mode).
- [frontend]: Bumped `frontend` version to 2.7.3.
- [frontend]: Added frontend version to MatterbridgeInformation. It triggers the page reload message on the Home page when updated.
- [frontend]: Removed the sponsor badge. Added star and sponsor icons buttons.

### Changed

- [package]: Updated dependencies.
- [matter.js]: Bumped `matter.js` to 0.15.3. Thanks matter.js!
- [matter.js]: Bumped `typescript` to 5.9.2.

### Fixed

- [frontend]: Fixed pointer on Discord icon.
- [deepcopy]: Fixed Date test case to use a specific UTC timestamp. It was failing on different timezones.
- [frontend]: Fixed new Matterbridge version message on the Home page.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.2.0] - 2025-08-01

### Breaking Changes

Removed node 18 support.
Please install Node.js 22 LTS.
Don't use Node.js Current but always the Node.js LTS.
Node.js 23, like all odd-numbered versions, is not supported.

### Added

- [update]: Added a Snackbar message for available updates from npm. It differs for latest and dev versions. The update check, as always, is performed at restart (1 minute after) and each 12 hours. It can be triggered manually from the frontend.
- [update]: First steps of update and log important messages from GitHub.
- [build]: Added workflow_dispatch trigger and enhance dependency management in CI.
- [build]: Added macOS 15 to the CI matrix for Node.js builds.
- [frontend]: Bump version 2.7.2.
- [frontend]: Added the plugin name on the QR/Fabrics when in childbridge mode. Changed operational mode to one click only.

### Changed

- [package]: Updated dependencies.
- [matter.js]: Bumped `matter.js` to 0.15.2 (https://github.com/project-chip/matter.js/discussions/2203). Great job matter.js!
- [node.js]: Removed node 18 support.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.1.8] - 2025-07-28

### Added

- [Jest]: Total coverage 100%.
- [certification]: Improved certification management in pairing.json. Added pemToBuffer function for converting PEM strings to Uint8Array.
- [certification]: Improved certification management in pairing.json. Added extractPrivateKeyRaw function for extrating the raw part of PEM private key to Uint8Array.
- [workflow]: Update permissions and change GitHub token for Docker build triggers.
- [update]: Added support for retrieving and logging plugin development versions.
- [frontend]: Improved test units on Frontend class (total coverage 100%).
- [frontend]: Bump version 2.7.1.
- [frontend]: Added Changelog button that appears in the frontend when a new version is installed and the frontend needs to be updated (page refresh).
- [frontend]: Added restart plugin in childbridge mode.
- [frontend]: Added update to stable and update to dev banner. The update to new appears only if you are on the dev and there is a new dev version.
- [frontend]: Added update to stable and update to dev banner for plugins. The update to new dev appears only if you are on the dev and there is a new dev version.
- [frontend]: Added new menu item for manual update check.

### Changed

- [package]: Updated dependencies.

### Fixed

- [switch]: Added conditional handling for momentary switch events in MatterbridgeEndpoint for single press only switches.
- [advertise]: Changed the message advertise stopped to work also in childbridge mode.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.1.7] - 2025-07-25

### Added

- [docker]: Added trigger of Build Docker Image latest from publish.yml.
- [docker]: Added trigger of Build Docker Image dev from publish-dev-daily.yml.
- [docker]: Added on demand trigger for Build Docker Image latest from other plugins workflows.
- [docker]: Added on demand trigger for Build Docker Image dev from other plugins workflows.
- [mdns]: Added bin mb_mdns.
- [coap]: Added bin mb_coap.
- [operationalState]: Improved documentation on createDefaultOperationalStateClusterServer() and added the optional attribute countdownTime. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge/pull/363).
- [momentarySwitch]: Added createDefaultMomentarySwitchClusterServer(). It creates a single click only switch. It is supported by the Home app.
- [fixedLabels]: Improved documentation and added character length check.
- [userLabels]: Improved documentation and added character length check.
- [certification]: Improved certification management in pairing.json with new properties.

### Changed

- [package]: Updated dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.1.6] - 2025-07-22

### Added

- [reset]: Improved "Reset all devices" command in the frontend. It will shutdown all the plugins and recreate the devices with new state and enpoint numbers even if the device is not selected.
- [enpoint]: Enhanced HEPA and Activated Carbon Filter Monitoring Cluster Server methods with additional features and improved default parameters.
- [enpoint]: Added resetCondition MAtter command for HEPA and Activated Carbon Filter Monitoring Cluster Server.
- [dishwasher]: Added Dishwasher class and Jest test. It is not supported by the Home app.
- [extractorHood]: Added ExtractorHood class and Jest test. It is not supported by the Home app.
- [fan]: Added the createCompleteFanControlClusterServer() cluster helper that create a fan device with all the features. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge/pull/362).
- [docker]: Added logging configuration instructions to [docker setup](README-DOCKER.md).

### Changed

- [package]: Updated dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.1.5] - 2025-07-19

### Added

- [error]: Added error logging functions and corresponding tests.
- [matterbridge]: Improved test units on Matterbridge class (total coverage 99%).
- [rvc] Add RVC SupportedMaps Attribute from ServiceArea cluster. Thanks Ludovic BOUÉ (https://github.com/Luligu/matterbridge/pull/355).

### Changed

- [matterbridge]: Refactored initialization of DeviceManager and PluginManager.
- [pluginManager]: Refactored PluginManager removing unused install/uninstall methods.
- [pluginManager]: Added loading of default plugin config when a plugin is added the first time. It must be a file in the package root named '[PLUGIN-NAME].config.json'.
- [readme-dev]: Added [documentation](README-DEV.md) for default plugin config and schema files.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.1.4] - 2025-07-16

### Added

- [frontend]: Added support for p12 certificates. Add cert.p12 and cert.pass in the '.matterbridge/cert' directory. If both .p12 and cert.pem are present, only the .p12 will be used. See the README.md for more info.
- [frontend]: Added support for p12 certificates with mTLS: both the server and the client must present the correct certificate. Add the parameter '-mtls'. See the README.md for more info.
- [frontend]: Improved test units on Frontend class (total coverage 98%).

### Changed

- [package]: Updated dependencies.
- [network]: Refactor network logging to improve clarity and update logging format.

### Fixed

- [bin]: Updated matterbridge bin.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.1.3] - 2025-07-14

### Added

- [endpoint]: Improved jsdoc description on endpoint helpers.
- [endpoint]: Added createDefaultMomentarySwitchClusterServer() cluster helper.

### Changed

- [package]: Updated dependencies.
- [vendorId]: Added Shortcut Labs Flic (0x1488).
- [server]: Refactored serverNode event handlers and types.
- [matterbridge]: Removed duplicated properties.

### Fixed

- [shutdown]: Fixed error messages from frontend when Matterbridge is shutting down.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.1.2] - 2025-07-06

### Development Breaking Changes

- [exports]: The single devices (i.e. Rvc, Evse etc...) are only exported from `matterbridge/devices`. Please update your imports to use the new export path. Refer to the [documentation](README-DEV.md) for details on imports.
- [MatterbridgeEndpoint]: Added the mode property: `server` will make the device indipendent from its plugin. It has its own server node: QRCode, Fabrics and Sessions are visible in the Devices section of the Home page. This is a workaround for the Rvc Apple issue. With mode=server the Rvc (like any other device) can be paired directly to the controller like a native not bridged Matter device. Refer to the [documentation](README-DEV.md) for details on using mode.
- [RoboticVacuumCleaner]: The signature of the constructor has changed to add the mode property. Mode `server` will make the device indipendent from its plugin. It has its own server node: QRCode, Fabrics and Sessions are visible in the Devices section of the Home page. This is a workaround for the Rvc Apple issue. With mode=server the Rvc (like any other device) can be paired directly to the controller like a native not bridged Matter device. Refer to the [documentation](README-DEV.md) for details on using mode.

### Added

- [test]: Improved test units on Frontend class (coverage 97%).

### Changed

- [package]: Updated dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.1.1] - 2025-07-04

### Development Breaking Changes

- [exports]: The single devices (i.e. Rvc, Evse etc...) are only exported from `matterbridge/devices`. Please update your imports to use the new export path. Refer to the [documentation](README-DEV.md) for details on imports.
- [MatterbridgeEndpoint]: Added the mode property: `server` will make the device indipendent from its plugin. It has its own server node: QRCode, Fabrics and Sessions are visible in the Devices section of the Home page. This is a workaround for the Rvc Apple issue. With mode=server the Rvc (like any other device) can be paired directly to the controller like a native not bridged Matter device.

### Added

- [LaundryDryer]: Added LaundryDryer (not supported by the Home app) class and Jest test.
- [DeviceEnergyManagement]: Added MatterbridgeDeviceEnergyManagementServer with power adjustment methods.
- [SolarPower]: Added SolarPower class and Jest test (working on Home Assistant and SmartThings). Thanks Ludovic BOUÉ.
- [BatteryStorage]: Added BatteryStorage class and Jest test (working on Home Assistant and SmartThings). Thanks Ludovic BOUÉ.
- [HeatPump]: Added HeatPump class and Jest test (working on Home Assistant and SmartThings).
- [test]: Improved test units on Frontend class and all Matterbridge classes (coverage 93%).

### Changed

- [package]: Updated dependencies.
- [matter.js]: Bumped `matter.js` to 0.15.1 (https://github.com/project-chip/matter.js/discussions/2220). Great job matter.js!
- [frontend]: Added all esa devices.
- [frontend]: New default values: devices on the home page and icon view on the devices page.
- [imports]: Added dynamic imports to Matterbridge and Frontend classes.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.1.0] - 2025-06-28

### Added

- [DevContainer]: Added support for the [**Matterbridge Dev Container**](https://github.com/Luligu/matterbridge/blob/dev/README-DEV.md#matterbridge-dev-container) with an optimized named volume for `node_modules`.
- [DevContainer]: Added support for the [**Matterbridge Plugin Dev Container**](https://github.com/Luligu/matterbridge/blob/dev/README-DEV.md#matterbridge-plugin-dev-container) with an optimized named volume for `matterbridge` and `node_modules`.
- [GitHub]: Added GitHub issue templates for bug reports and feature requests.
- [Systemd]: Added a systemd service example file for Matterbridge in the systemd directory.
- [ESLint]: Refactored ESLint configuration for TypeScript and improved plugin integration.
- [ESLint]: Added the plugins `eslint-plugin-promise`, `eslint-plugin-jsdoc`, and `@vitest/eslint-plugin`.
- [Vitest]: Added `Vitest` for TypeScript project testing. It will replace Jest, which does not work correctly with ESM module mocks.
- [JSDoc]: Added missing JSDoc comments, including `@param` and `@returns` tags.
- [MatterbridgeEndpoint]: Add MatterbridgeEndpoint mode='server'. It allows to advertise a single device like an autonomous device with its server node to be paired. The device is not bridged (alpha stage).
- [MatterbridgeEndpoint]: Add MatterbridgeEndpoint mode='matter'. It allows to add a single device to the Matterbridge server node next to the aggregator. The device is not bridged (alpha stage).
- [storage]: Improved error handling of corrupted storage.
- [test]: Improved test units on Matterbridge classes (coverage 91%).

### Changed

- [package]: Updated package to Automator v. 2.0.0.
- [package]: Updated dependencies.
- [storage]: Bumped `node-storage-manager` to 2.0.0.
- [logger]: Bumped `node-ansi-logger` to 3.1.1.
- [matter.js]: Bumped `matter.js` to 0.15.0 (https://github.com/project-chip/matter.js/discussions/2203). Great job matter.js!

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.0.7] - 2025-06-21

### Breaking Changes

- [devices]: The single devices (i.e. Rvc, Evse etc...) are exported from matterbridge/devices. Please update your imports to use the new export path. Refer to the [documentation](README-DEV.md) for details on imports.

### Added

- [template]: Added the [Matterbridge Plugin Template](https://github.com/Luligu/matterbridge-plugin-template). It supports Dev Container and Vitest.
- [platform]: Add getDevices() method to retrieve the registered devices in MatterbridgePlatform.

### Changed

- [package]: Updated dependencies.
- [package]: Downgrade jest to 29.7.0.
- [energy]: Added parameter for cumulativeEnergyExported to the helper. For solar power device.
- [platform]: Removed long deprecated methods: validateEntityBlackList and validateDeviceWhiteBlackList. Use validateDevice and validateEntity.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.0.6] - 2025-06-13

### Added

- [tests] Update Jest test coverage on addBridgedEndpoint and removeBridgedEndpoint.
- [fan]: Added createMultiSpeedFanControlClusterServer cluster helper with MultiSpeed feature.
- [fan]: Added all parameters to the fan cluster helpers.
- [valve]: Added logic in MatterbridgeValveConfigurationAndControlServer.
- [command]: Added cluster property to commandHandler data object.
- [mb-service]: Added a link to [mb-service](https://github.com/michaelahern/mb-service) package by [Michael Ahern](https://github.com/michaelahern). It runs matterbridge as a service in macOS.

### Changed

- [package]: Updated dependencies.
- [fan]: The default fan has no more the MultiSpeed feature.
- [behaviors]: Bump Matterbridge Behaviors to 1.3.0
- [evse]: Updated class and behavior to 1.1.0.
- [waterHeater]: Updated class and behavior to 1.1.0.
- [rvc]: Updated class and behavior to 1.1.0.
- [laundryWasher]: Updated class and behavior to 1.1.0.

### Fixed

- [evse]: Fixed jsdoc on Evse.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.0.5] - 2025-06-07

### Added

- [cli]: Added takeHeapSnapshot() and triggerGarbageCollection() for internal testing.
- [LaundryWasher]: Added Evse class and Jest test. Thanks Ludovic BOUÉ.
- [LaundryWasher]: Added LaundryWasher class and Jest test.
- [WaterHeater]: Added WaterHeater class and Jest test. Thanks Ludovic BOUÉ.
- [nginx]: Added new example configurations for [nginx](README-NGINX.md).

### Changed

- [package]: Updated dependencies.
- [matter.js]: Update to 0.14.0-alpha.0-20250528-d6d12ae65.
- [matter.js]: Update to 0.14.0. Great job matter.js!

### Fixed

- [selectAreas]: Fixed MatterbridgeServiceAreaServer.selectAreas.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.0.4] - 2025-05-26

### Added

- [jsdoc]: Improved jsdoc for cluster helpers.
- [cover]: Added createDefaultLiftTiltWindowCoveringClusterServer() that create a window covering cluser with both lift and tilt features (supported by Apple Home).

### Changed

- [legacy]: Removed legacy matter.js EndpointServer and logEndpoint that will be removed in matter.js 0.14.0. For developers: if you need to log the endpoint the call is Logger.get('LogEndpoint').info(endpoint).
- [package]: Updated dependencies.
- [package]: Updated multer package to 2.0.0.

### Fixed

- [virtualDevice]: Fixed possible vulnerability in the length of the nodeLabel.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.0.3] - 2025-05-19

### New plugins

[Dyson robot](https://github.com/thoukydides/matterbridge-dyson-robot)

A Matterbridge plugin that connects Dyson robot vacuums and air treatment devices.
to the Matter smart home ecosystem via their local MQTT APIs.

[Aeg robot](https://github.com/thoukydides/matterbridge-aeg-robot)

AEG RX 9 / Electrolux Pure i9 robot vacuum plugin for Matterbridge.

### Added

- [virtual]: Added virtual devices configuration mode in the Matterbridge Settings: 'Disabled', 'Light', 'Outlet', 'Switch', 'Mounted_switch'. Switch is not supported by Alexa. Mounted Switch is not supported by Apple.
- [deviceTypes]: Added evse, waterHeater, solarPower, batteryStorage and heatPump device type.
- [waterHeater]: Added WaterHeater class to create a Water Heater Device Type in one line of code (thanks https://github.com/lboue).
- [subscribe]: Added a third parameter context (provisional implementation: when "context.offline === true" then this is a change coming from the device).

### Changed

- [package]: Updated dependencies.
- [export]: Removed long deprecated Matter exports from matterbridge. Use matterbridge/matter.
- [matterbridge]: Refactored initialize() and cleanup() methods.
- [matterbridge]: Updated -help informations.
- [rvc]: Added the parameters in the RoboticVacuumCleaner class constructor.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.0.2] - 2025-05-14

### Added

- [virtual] Added virtual devices Restart Matterbridge and Update Matterbridge and full Jest tests (can be disabled adding -novirtual to the command line).
- [virtual] Added virtual devices Reboot Matterbridge for Shelly board and full Jest tests (can be disabled adding -novirtual to the command line).
- [shelly] Refactor shelly api and added full Jest test.

### Changed

- [package]: Updated dependencies.
- [utils]: Refactor utils functions.
- [utils]: Updated Jest tests on utils functions.
- [devices]: Added RoboticVacuumCleaner class to create the Robotic Vacuum Cleaner device type in one line of code.

### Fixed

- [frontend]: Fixed refresh of start/stop sharing.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.0.1] - 2025-05-06

### Added

- [docker]: The builder for the **docker** image with tag **latest** will run each day at 00:00 UTC if there are new releases. Inside the image matterbridge and all plugins with the latest release (as published on npm) are already loaded. You can just pull the new image and matterbridge with all plugins will be updated to the latest.
- [docker]: The builder for the **docker** image with tag **dev** will run each day at 00:00 UTC if there are new commits. Inside the image matterbridge and all plugins with the dev release (as pushed on GitHub) are already loaded. You can just pull the new image and matterbridge with all plugins will be updated to the latest dev. It is possible that the devs are outdated by some published latests.
- [npm]: The dev of matterbridge is published with tag **dev** on **npm** each day at 00:00 UTC if there is a new commit. It is possible that the dev is outdated by a published latest.
- [frontend]: Added closeSnackbarMessage() to remove the notification with timeout = 0.
- [frontend]: Moved all plugin actions from express to web socket.
- [frontend]: Moved all settings from express to web socket.
- [endpoint]: Added OperationalState cluster helper and behavior.
- [behaviors]: Added Jest test on MatterbridgeBehaviors.
- [docker]: Further optimized the dockerfile for the image with tag latest.

### Changed

- [package]: Updated dependencies.
- [docker]: Updated the [Docker configurations](README-DOCKER.md).
- [frontend]: Changing configuration for a plugin now only lock configuration on that plugin.
- [frontend]: Optimized rendering of Devices and Plugins panels.
- [frontend]: Frontend v.2.6.4.

### Fixed

- [BasicInformation]: Fixed vulnerability in BasicInformation and BridgedDeviceBasicInformation cluster initialization attributes.
- [frontend]: Fixed refresh and postfix for select in HomeDevices.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [3.0.0] - 2025-04-29

## Breaking changes

This release brings Matter 1.4.

New device types:

- onOffMountedSwitch: Mounted On/Off Control (an onOff switch without client cluster!).
- dimmableMountedSwitch: Mounted Dimmable Load Control (a dimmer switch without client cluster!).

Modified clusters:

- OccupancySensing cluster.

### Added

- [addEndpoint]: Added an error handler with deep stack on aggregatorNode.add() and serverNode.add() calls.
- [endpoint]: Added createOffOnlyOnOffClusterServer().
- [endpoint]: Added createBaseFanControlClusterServer().
- [endpoint]: Added createDefaultHepaFilterMonitoringClusterServer().
- [endpoint]: Added createDefaultActivatedCarbonFilterMonitoringClusterServer().
- [endpoint]: Added createDefaultThermostatUserInterfaceConfigurationClusterServer().
- [deviceTypes]: Added Robotic device type (please read https://github.com/Luligu/matterbridge/discussions/264).
- [deviceTypes]: Added Appliances device types (please read https://github.com/Luligu/matterbridge/discussions/264).
- [frontend]: Added the matterbridge aggregator serialNumber in the QRDiv.
- [frontend]: Added Power column in the Devices panel of the Home page.
- [frontend]: Added support for appliances and robot in IconView.
- [parameter]: Added getIntArrayParameter and getStringArrayParameter.
- [frontend]: Added the view menu to load the logs directly in the browser.
- [docker]: Optimized the dockerfiles and reduced the image size by 30%.

### Changed

- [package]: Updated package.
- [package]: Updated express to v5.1.0.
- [package]: Updated dependencies.
- [frontend]: Frontend v.2.6.3.
- [frontend]: Changed icons with mdiIcons in IconView.
- [package]: Added tsconfig.jest.json with "isolatedModules": true for ts-jest.
- [deviceTypes]: Updated device types to Matter 1.4.
- [clusters]: Updated cluster helpers to Matter 1.4.
- [matter.js]: Update to 0.13.0-alpha.0-20250405-7fc7db48.
- [matter.js]: Update to 0.13.0-alpha.0-20250408-c916c7e8.
- [matter.js]: Update to 0.13.0-alpha.0-20250412-5fad64e7b.
- [matter.js]: Update to 0.13.0-alpha.0-20250413-d5a27700d.
- [matter.js]: Update to 0.13.0-alpha.0-20250415-475996bb5.
- [matter.js]: Update to 0.13.0-alpha.0-20250418-8cfc0b832.
- [matter.js]: Update to 0.13.0-alpha.0-20250420-9f45e4f77.
- [matter.js]: Update to 0.13.0-alpha.0-20250422-0d27f26be.
- [matter.js]: Update to 0.13.0-alpha.0-20250423-8917d1d1d.
- [matter.js]: Update to 0.13.0-alpha.0-20250424-4760af1f3.
- [matter.js]: Update to 0.13.0-alpha.0-20250425-94b33ff98.
- [matter.js]: Update to 0.13.0-alpha.0-20250427-e7df8aa45.
- [matter.js]: Update to 0.13.0.
- [help]: Updated cli help screen.
- [logger]: Improved frontend logger cleaning.

### Fixed

- [doorLock]: Fixed supportedOperatingModes inverted bitmap (Thanks Apollon).
- [DevicesIcon]: Fixed rendering of leak freeze and rain sensors.
- [QRCode]: Fixed rendering of QRCode panel when advertising stops.
- [matterbridge]: Fixed wrong message when advertising stops and the node has been paired.
- [frontend]: Fixed download logs that broke with express v5.1.0.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.2.9] - 2025-04-18

### Added

- [deviceTypes]: Added extendedColorLight device type.

### Changed

- [package]: Update dependencies.

### Fixed

- [QRCode]: Fixed update when the server node is no more advertising.
- [frontend]: Fixed wrong notification when the server node has been paired.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.2.8] - 2025-04-10

### Added

- [platform]: Added stack to error messages.
- [endpoint]: Added createLevelControlClusterServer()
- [endpoint]: Added createLevelTvocMeasurementClusterServer()
- [frontend]: Added a restart button on the QRCode panel when the advertising for a not paired node is expired.

### Changed

- [package]: Update dependencies.
- [package]: Use node:https.
- [endpoint]: Modified createOnOffClusterServer().

### Fixed

- [homepage]: Fixed warning log for homepage property in package.json.
- [DevicesIcon]: Fixed rendering of rain, freeze and leak sensors.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.2.7] - 2025-04-06

### Added

- [package]: Process author, homepage, repository, funding, README.md and CHANGELOG.md for third-party plugins. If the default implementation doesn't fit, it is possible to add a custom property "help" and "changelog" to the package.json.
- [frontend]: Added a link the plugin homepage (click on the plugin name or on the plugin description).

### Changed

- [frontend]: Frontend v.2.6.1.
- [package]: Update dependencies.

### Fixed

- [author]: Fixed case when author is an object in the package.json.
- [platform]: Fix getSelectDevices and getSelectEntities on node < 22.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.2.6] - 2025-04-01

### Added

- [matterbridge]: New plugin matterbridge-webhooks.
- [ipv4address]: The ipv4address entered by the user on the command line or on the frontend is validated on startup. If the value is not correct an error message is logged and the parameter is discarded.
- [ipv6address]: The ipv6address entered by the user on the command line or on the frontend is validated on startup. If the value is not correct an error message is logged and the parameter is discarded.
- [shelly-board]: For Shelly board only: added Network configuration reset and Factory reset.

### Changed

- [commissionig]: If the bridge is not paired, when the advertising stops (after 15 minutes from start) the QR code is hidden and a notification is displayed.
- [package]: Update dependencies.
- [package]: Update matter.js to 0.12.6.

### Fixed

- [ipv6address]: The ipv6address can be entered in the frontend with the scopeid. On Windows the format is ipv6%scopeid (i.e. fe80::5a71:b2f6:7bc8:d00b%8). On Linux the format is ipv6%interfaceName (i.e. fe80::5a71:b2f6:7bc8:d00b%eth0)
- [onOff]: The onOff cluster created from createOnOffClusterServer() is now correct (no Lighting feature).

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.2.5] - 2025-03-19

### Added

- [frontend]: Frontend v.2.6.0.
- [frontend]: The Devices panel on the Home page selects and unselects using the device serial or device name (it reads the plugin schema).
- [frontend]: Added download of plugins storage to the Download menu.
- [frontend]: Added download of plugins config to the Download menu.
- [frontend]: Added the possibility to show an action button in the config editor.
- [frontend]: Added the possibility to show an action button with input in the config editor.

### Changed

- [package]: Update dependencies.
- [frontend]: The select list panel in the config editor now shows as primary the device name and secondary the device serial.
- [frontend]: Removed @rjsf/mui and use @rjsf/core (this allows to update to the latest react and @mui packages).
- [frontend]: Updated @emotion @fontsource/roboto @mdi @mui @rjsf qrcode.react react-router notistack packages.

### Fixed

- [frontend]: Fixed case where more then one plugin has select in the Home page Devices panel.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.2.4] - 2025-03-10

### Added

- [frontend]: Frontend v.2.5.2.
- [frontend]: Added push updates for reachability in the Home page Devices panel.

### Changed

- [package]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.2.3] - 2025-03-05

### Added

- [frontend]: Frontend v.2.5.1.

### Changed

- [matterbridge]: Timeout on shelly board.

### Fixed

- [matterbridge]: False error notification on configure plugin.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.2.2] - 2025-03-05

### Added

- [frontend]: Frontend v.2.5.0.
- [frontend]: Added in the Header the primary color for update and restart icons when they are needed.
- [frontend]: Added in the HomeDevices a message when restart is needed and removed the Snackbar.
- [frontend]: Added in Install plugins the possibility to install a plugin from a tarball.

### Changed

- [frontend]: Optimized rendering of the main components.
- [frontend]: The config editor cannot be opened a second time before the restart.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.2.1] - 2025-03-02

### Added

- [frontend]: Frontend v.2.5.0.
- [frontend]: Added in the Settings the option to hide Install plugins and Plugins in the Home page.
- [frontend]: Added in the Settings the option to have Logs or Devices as the bottom panel in the Home page.

### Changed

- [frontend]: Refactor Home page and added HomeDevices and HomePlugins react components.
- [frontend]: Persist in localStorage the Auto scroll setting.
- [frontend]: Added @mdi package for icons.
- [package]: Update matter.js to 0.12.5.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.2.0] - 2025-02-27

### Added

- [docker]: Added health check directly in the docker image. No need to change configuration of docker compose.
- [platform]: Saving in the storage the selects for faster loading of plugins.
- [icon]: Added matterbridge svg icon (thanks: https://github.com/robvanoostenrijk https://github.com/stuntguy3000).
- [pluginManager]: Refactor PluginManager to optimize memory and load time.
- [frontend]: Frontend v.2.4.6. Please refresh the frontend page after the update.
- [frontend]: Added processUptime to SystemInfo.
- [frontend]: Added Share fabrics and Stop sharing to the menu. This allows to pair other controllers without the need to share from the first controller.
- [frontend]: Added subscriptions to QRDiv.
- [frontend]: Added autoScroll option for the logs. Default is enabled.
- [utils]: Optimized memory and loading time.
- [shelly]: Added all shelly api to be used when matterbridge is running on the shelly matterbridge board.

### Changed

- [package]: Update matter.js to 0.12.4
- [matterbridge]: The check for available updates now runs at restart and each 24 hours after.

### Fixed

- [matterbridge]: Check endpoint state in /api/devices.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.1.5] - 2025-02-11

### Added

- [frontend]: Frontend v.2.4.1.
- [frontend]: Optimized rendering of all pages.
- [frontend]: Added cpuUsed, rss and heapUsed to SystemInformation.
- [frontend]: Added UiProvider.
- [frontend]: Added wssSendCpuUpdate, wssSendMemoryUpdate and wssSendSnackbarMessage.
- [docker]: Added health check to docker images. See README-DOCKER.md with the updated configuration.

### Changed

- [matterbridge]: Calls getNpmPackageVersion() instead of npm to get latest version to optimize memory and cpu usage.
- [matterbridge]: Memory optimization on MatterbridgeEndpoint.

### Fixed

- [matterbridge]: Refactor shutdown sequences for reset and factory reset.
- [matterbridge]: Refactor reset devices adding a wait of 1 sec to allow matter to deliver all messages before shutting down.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.1.4] - 2025-02-07

### Added

- [frontend]: Added memorycheck before cleanup.
- [platform]: Added a check for not latin characters.
- [platform]: Added a check for already registered device names.

### Changed

- [package]: Update matter.js to 0.12.3.
- [matter.js]: Since matter.js storage cannot properly encode non latin names, they are encoded before passing them to matter.js.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.1.3] - 2025-02-04

### Added

- [matter.js]: Added temporary solution to prevent serverNode.close() not returning.

### Changed

- [package]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.1.2] - 2025-02-03

### Added

- [frontend]: Added rss and heap to SystemInformation.
- [memorydump]: Added cpu to memoryDump.
- [memorydump]: Added memoryinterval to memoryDump.
- [memorydump]: Added memorytimeout to memoryDump.

### Fixed

- [frontend]: Fixed update matterbridge.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.1.1] - 2025-02-02

### Fixed

- [matter.js]: Fix close server nodes.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.1.0] - 2025-02-02

### Added

- [matterbridge]: Added MatterbridgeModeSelectServer.
- [matterbridge]: Added MatterbridgeSwitchServer.
- [frontend]: Added api/advertise to turn on matter advertising in bridge mode.
- [frontend]: Frontend v.2.4.0.
- [matterbridge]: Added deep memory scan details.

### Changed

- [package]: Removed legacy imports.
- [package]: Update dependencies.
- [package]: Update matter.js to 0.12.0.
- [package]: Update matter.js to 0.12.1.
- [package]: Update matter.js to 0.12.2.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [2.0.0] - 2025-01-20

### Added

- [behavior]: Added MatterbridgeValveConfigurationAndControlServer behavior with open close command.
- [matterbridge]: Added /memory endpoint for debugging memory use.

### Changed

- [legacy]: Removed MatterbridgeDevice and MatterbridgeEdge classes.
- [factoryreset]: Now it deletes also the backup files and backup directories.
- [mattebridge]: Restyled the Matterbridge class and created the Frontend class that manages the frontend express and websocket api calls.
- [frontend]: Frontend v.2.3.12.
- [iconView]: Improved render for energySensor adding voltage, current and power.
- [iconView]: Improved render for PowerSource adding battery voltage.
- [jest]: Refactor all tests for edge.
- [frontend]: WebSocketProvider added a startTimeout of 300 sec. to start ping.
- [frontend]: WebSocketProvider changed pingIntervalSeconds to 60 sec. and offlineTimeoutSeconds to 50 sec.
- [frontend]: Search on select is no more case sensitive.
- [matterbridge]: Deferred memory intensive tasks after initialization.
- [package]: Optimized all imports from matter.js.
- [package]: Update dependencies.

### Fixed

- [sessions]: Fixed the case when Active session was not reporting correctly.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.7.3] - 2025-01-11

### Added

- [platform]: Added selectDevice list to deviceFeatureBlackList to get the device names from a list in the config editor.

### Changed

- [frontend]: Frontend v.2.3.11
- [package]: Workflows use node 22.x.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.7.2] - 2025-01-11

### Added

- [platform]: Added selectEntity to get the entity names from a list in the config editor.
- [websocket]: Added api /api/select/entities.
- [frontend]: Added the possibility to reorder the items in the config editor lists.
- [frontend]: Added custom error messages for ErrorListTemplate and FieldErrorTemplate in react-jsonschema-form for validation in the config editor.
- [frontend]: Added filter by device name and serial number to Devices page.
- [frontend]: Added Icon view to the Devices page (beta).
- [frontend]: Added the possibility to select the entities/components from a list in the config editor.
- [matterbridge]: Added /health endpoint for watchdog.

### Changed

- [frontend]: Frontend v.2.3.10
- [package]: Update dependencies.

### Fixed

- [edge]: Fixed ValveConfigurationAndControlServer behavior.
- [frontend]: Fixed restart that was not working correctly in Ingress.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.7.1] - 2025-01-07

### Added

- [platform]: Added selectDevice to get the device names from a list in the config editor.
- [websocket]: Added api /api/select.
- [frontend]: Added configUrl to Devices page.
- [frontend]: Added config button to Devices page.
- [frontend]: Added id and deviceTypes to Devices page.

### Changed

- [websocket]: Added params to /api/clusters.
- [frontend]: Frontend v.2.3.3

### Fixed

- [frontend]: Fixed WebSocketProvider online.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.7.0] - 2025-01-04

### Added

- [edge]: Added guide [README-EDGE.md](https://github.com/Luligu/matterbridge/blob/971ae9e10345045aa204421bbe1f3938131bdf88/README-EDGE.md).
- [storage]: Added conversion from old matter storage to the new api format with fabrics, resumptionRecords, network, commissioning, operationalCredentials, acl and parts number. The conversion is triggered every time you shutdown or restart matterbridge till the new storage has been used with matterbridge edge.
- [storage]: Added conversion for child endpoint numbers.
- [storage]: Added conversion for childbridge mode.
- [package]: Update README.md and README-SERVICE.md to include instructions for using SSL on port 443.
- [platform]: Added checkEndpointNumbers() to detect endpoint numbers changes.
- [frontend]: Frontend v.2.3.0
- [frontend]: Added dark and light mode to the frontend. Dark mode is now the default mode. It is possible to change the mode in Settings, Matterbridge settings.
- [frontend]: Custom rfjsreact-jsonschema-form for the config editor.
- [frontend]: Added columns configuration to Devices.
- [frontend]: Added clear logs button in Logs.
- [unregister]: Added unregister for Matterbridge edge.
- [reset]: Added reset for Matterbridge edge.
- [factoryreset]: Added factoryreset for Matterbridge edge.
- [websocket]: Added /api/clusters and removed all fetch calls from frontend.

### Changed

- [edge]: Fixes to edge mode.
- [package]: Update dependencies.

### Fixed

- [frontend]: Fixed device/cluster api that was not working in Ingress.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.6.7] - 2024-12-15

### Breaking Changes

In this release some device types and the OnOff, LevelControl and ColorControl have been updated to be fully compliant with Matter 1.3 specifications.
It is possible that some controllers see them as new devices or need time to read the new clusters. It can be useful after the upgrade to power off the controller, wait a few minutes and power it on again.

### Added

- [readme]: Update README to clarify Node.js installation instructions and emphasize LTS version.
- [deviceTypes]: Add airPurifier definition.
- [deviceTypes]: Add pumpDevice definition.
- [clusters]: Add PumpConfigurationAndControl cluster.
- [clusters]: Add ValveConfigurationAndControl cluster.

### Changed

- [Docker]: Add matterbridge-hass to Dockerfile for latest and main builds.
- [edge]: Various fixes to edge mode.
- [package]: Update dependencies.

### Fixed

- [Device]: Fix addChildDeviceType methods to include debug parameter in MatterbridgeDevice instantiation.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.6.6] - 2024-12-12

### Added

- [frontend]: Added the possibility to install a specific version or the dev of any plugin (i.e. you can install matterbridge-hass@dev or matterbridge-hass@0.0.3).
  It is also possible to use the install plugin to install a specific version of matterbridge (i.e. you can install matterbridge@dev or matterbridge@1.6.5)
- [frontend]: Added the possibility to set the matter discriminator for commissioning (you can always override passing **-discriminator [DISCRIMINATOR]** on the command line).
- [frontend]: Added the possibility to set the matter passcode for commissioning (you can always override passing **-passcode [PASSCODE]** on the command line).
- [frontend]: Added the possibility to set the matter port for commissioning (you can always override passing **-port [PORT]** on the command line).
- [deviceTypes]: Added the device type airConditioner (not supported by the Apple Home).
- [docker]: Added matterbridge-hass to docker dev.
- [platform]: Added validateDeviceWhiteBlackList and validateEntityBlackList to be used consistently by all plugins.
- [/api/devices]: Added productUrl and configUrl.

### Changed

- [package]: Update matter.js to 0.11.9-alpha.0-20241206-22f23333.
- [package]: Update matter.js to 0.11.9-alpha.0-20241207-b604cfa44
- [package]: Update matter.js to 0.11.9-alpha.0-20241209-06a8040e1
- [package]: Update matter.js to 0.11.9
- [plugin]: Removed check on package types since we are moving to production plugins.
- [package]: Set required node version to 18, 20 and 22.
- [package]: Update dependencies.
- [onOff]: Set default to OnOff.Feature.Lighting.
- [levelControl]: Set default to LevelControl.Feature.Lighting.
- [colorControl]: Set default cluster helpers to have ColorTemperature.
- [lightSensor]: Refactor lightSensor removing Group optional cluster server.
- [jest]: Update Jest tests.

### Fixed

- [device]: Fix typos in Device and Endpoint.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.6.5] - 2024-12-02

### Changed

- [matter.js]: Update to matter.js 0.11.8.
- [frontend]: Added matterbridge-hass to the plugin list.
- [package]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.6.4] - 2024-11-29

### Changed

- [matter.js]: Update to matter.js 0.11.7.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.6.3] - 2024-11-27

### Changed

- [matterbridge]: Changed default minLevel to 0 in LevelControlCluster utility methods.

### Fixed

- [matter.js]: Temporary fix the crash of matter.js on close when using command line parameters.
- [matter.js]: Update to matter.js 0.11.6.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.6.2] - 2024-11-25

### Added

- [matter.js]: Almost completed the phase 2 of migration to edge (matter.js new API).
- [nginx]: Added the route /matterbridge/ to be used with nginx proxy server [README-NGINX.md](README-NGINX.md).
- [config]: Config and schema are loaded before loading the plugin to allow to configure the plugin even when it throws error on load.
- [config]: Added version to the config.
- [frontend]: Added badge "edge" when running in edge mode.
- [matterbridge]: Added addTagList method.
- [matterbridge]: Added minLevel, maxLevel and onLevel to LevelControlCluster utility methods.

### Changed

- [matter.js]: Update to matter.js 0.11.2.
- [matter.js]: Update to matter.js 0.11.3.
- [matter.js]: Update to matter.js 0.11.4.
- [matter.js]: Update to matter.js 0.11.5.
- [matter.js]: Update to the new matter.js packages @matter/main and @mater/nodejs.
- [PluginManager]: On first load the plugin type is AnyPlatform.
- [package]: Update dependencies.
- [frontend]: Update package dependencies.
- [frontend]: Update QRCode package and QRCode level to M.
- [frontend]: Added font roboto.
- [matterbridge]: Removed BasicInformationCluster from Aggregator.

### Fixed

- [energySensor]: Fixed wrong types on ElectricalEnergyMeasurementCluster ElectricalPowerMeasurementCluster.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.6.1] - 2024-11-02

### Added

- [matterbridge]: Added automatic recovery for matterbridge node storage when it gets corrupted for a power outage or hardware failure. Unattended setups can automatically recover restoring the previous automatic backup.
- [matterbridge]: Added automatic recovery for matter storage when it gets corrupted for a power outage or hardware failure. Unattended setups can automatically recover restoring the previous automatic backup.
- [matterbridge]: Added parameter "-norestore" to avoid to restore automatically. In this case you need to manually restore the storages from a full backup made from the frontend.

### Changed

- [loggers]: Logging on file keeps the logger level of the logger (matterbridge and matter logs).
- [matterbridge]: Added more api to WebSocket for the Matterbridge cockpit dashboard (Shelly gateway).
- [package]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.6.0] - 2024-10-28

### Added

- [matterbridge]: Added WebSocket for the Matetrbridge cockpit dashboard (Shelly gateway).

### Changed

- [discord]: Discord group link: https://discord.gg/QX58CDe6hd.
- [matterbridge]: Completed phase 1 of transition to edge (matter.js new API).
- [matterbridgeDevice]: Refactor Thermostat cluster method to accept minHeatSetpointLimit, maxHeatSetpointLimit, minCoolSetpointLimit and maxCoolSetpointLimit.
- [config]: The plugins config is rewritten only after onStart and no more after onConfigure (after the plugin starts is possible to change the plugins config and it will not be rewritten after the plugin configuration).
- [matterbridgeDevice]: Removed deprecated methods of ColorControl cluster.
- [package]: Removed EveHistory (it will be used only by single plugins).
- [package]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.5.10] - 2024-10-01

### Changed

- [matterbridge]: Added '--omit=dev' to all install commands to save space and time on low powered devices.
- [matterbridge]: Integrated the DeviceManager class and removed the old array.
- [package]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.5.9] - 2024-09-23

### Fixed

- [ingress]: Fixed download routes with Ingress from the ha addon. The add-on https://github.com/Luligu/matterbridge-home-assistant-addon has been updated to v. 1.0.4.

### Changed

- [package]: Update matter-node.js to 0.10.6.
- [package]: Update matter-history to 1.1.16.
- [package]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.5.8] - 2024-09-21

### Added

- [readme]: Added podman guidelines to the README.md
- [readme]: Added instructions for setting permanent journalctl settings in service mode to prevent journal to grow
- [readme]: Added instructions for removing sudo password for npm install in service mode
- [readme]: Refactor systemd instructions for Matterbridge service
- [readme]: Added link to install matterbridge like ha addon https://github.com/Luligu/matterbridge-home-assistant-addon

### Changed

- [package]: Update matter-node.js to 0.10.5.
- [package]: Update matter-history to 1.1.15.
- [package]: Update dependencies.
- [matterbridge]: Reset session informations when the controllers are not connected.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.5.7] - 2024-09-17

### Added

- [matterbridge]: Added the [Official Matterbridge Home Assistant Add-on](https://github.com/Luligu/matterbridge-home-assistant-addon)

### Changed

- [electricalSensor]: Refactor the getDefaultElectricalEnergyMeasurementClusterServer and getDefaultElectricalPowerMeasurementClusterServer
- [package]: Update matter-node.js to 0.10.3.
- [package]: Update matter-history to 1.1.14.
- [package]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.5.6] - 2024-09-13

### Added

- [matterbridge]: Updated to support ingress (will be released soon in the [Official Matterbridge Home Assistant Add-on](https://github.com/Luligu/matterbridge-home-assistant-addon)).
- [frontend]: Updated to support ingress.

### Changed

- [package]: Updated typescript to 5.6.2.
- [package]: Updated express to 4.21.0.
- [package]: Updated dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.5.5] - 2024-09-09

### Changed

- [matterbridge]: Changed startMatterInterval from 30 to 60 seconds.
- [package]: Update matter-node.js to 0.10.1.
- [package]: Update matter-history to 1.1.11.
- [package]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.5.4] - 2024-09-05

### Changed

- [package]: Update dependencies.
- [package]: Final update to matter-node.js 0.10.0.
- [package]: Removed all local matter 1.3 clusters now present in matter.js.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.5.3] - 2024-09-04

### Added

- [frontend]: Added mattermdnsinterface, matteripv4address and matteripv6address to the matter settings. If no parameters are added, Matterbridge will use the settings from the frontend that are saved. The default is all interfaces. If you are facing issues with pairing, I suggest to try first to put the interfaceName (e.g eth0, WiFi) in the MdnsInterface field. When nothing is selected, NodeJs will choose the interface but sometimes the choice is not correct at all.

### Changed

- [package]: Update dependencies.
- [package]: Update matter-node.js to 0.10.0 and removed the Scene cluster to follow matter.js.
- [package]: Update matter-history to 1.1.8.
- [package]: Removed long deprecated exports.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.5.2] - 2024-08-30

### Breaking Changes

- [-bridge -childbridge]: You don't need anymore to add the parmeter -bridge or -childbridge on the command line or systemctl configuration or docker command: the default is bridge mode and if no parameter is added, Matterbridge uses the settings from the frontend that are saved.
- [-logger]: You don't need anymore to add the parmeter -logger [level]: the default is info and if no parameter is added, Matterbridge uses the settings from the frontend that are saved.
- [-filelogger]: You don't need anymore to add the parmeter -filelogger: the default is false and if no parameter is added, Matterbridge uses the settings from the frontend that are saved.
- [-matterlogger]: You don't need anymore to add the parmeter -matterlogger [level]: the default is info and if no parameter is added, Matterbridge uses the settings from the frontend that are saved.
- [-matterfilelogger]: You don't need anymore to add the parmeter -matterfilelogger: the default is false and if no parameter is added, Matterbridge uses the settings from the frontend that are saved.

### Breaking Changes for developers

- please read this [Development guide lines](README-DEV.md)

### Added

- [frontend]: Added a confirmation message for removing and disabling plugins.
- [matterbridge cli]: Added the parameter `-sudo` to force the use of sudo when installing or updating a package (this is useful when the internal logic is not working in your setup).
- [matterbridge cli]: Added the parameter `-nosudo` to force not using sudo when installing or updating a package (this is useful when the internal logic is not working in your setup).

### Changed

- [package]: Update dependencies.
- [spawn]: Modified the install or update function to add more info in the log.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.5.1] - 2024-08-28

### Added

### Changed

- [matterbridgeDevice]: refactor WindowCovering cluster (removed AbsolutePosition).
- [matterbridge]: Removed deprecated methods.
- [package]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.5.0] - 2024-08-27

### Added

- [frontend]: Added menu item "Update".
- [frontend]: Added menu item "Restart".
- [frontend]: Added menu item "Shutdown".
- [frontend]: Added menu item "Download".
- [frontend]: Added menu item "Backup".
- [frontend]: Added menu item "Unregister all devices" with a confirmation dialog.
- [frontend]: Added menu item "Reset commissioning" with a confirmation dialog.
- [frontend]: Added menu item "Factory reset" with a confirmation dialog.

### Changed

- [package]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.4.3] - 2024-08-22

### Added

- [frontend]: Added menu with Update, Restart and Shutdown.
- [frontend]: Added menu item Download matterbridge.log.
- [frontend]: Added menu item Download matter.log.
- [frontend]: Added menu item Download matter storage.
- [frontend]: Added menu item Download node storage.
- [frontend]: Added menu item Download plugin storage.
- [frontend]: Added the option to write the logs on file.

### Changed

- [package]: Update dependencies.
- [package]: Update node-ansi-logger to 3.0.0.
- [package]: Update matter-history to 1.1.7.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.4.2] - 2024-08-20

### Added

- [logger]: Integrated matter.js logger in the matterbridge logger.

### Changed

- [package]: Update dependencies.
- [logger]: Update node-ansi-logger to 2.0.8.
- [history]: Update matter-history to 1.1.6.
- [frontend]: Removed duplicated buttons.

### Fixed

- [package]: Fixed dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.4.1] - 2024-07-28

### Added

- [matterbridge]: Added logger levels: debug, info, notice, warn, error, fatal (parameter -logger with default info)

### Changed

- [package]: Update dependencies.
- [logger]: Update node-ansi-logger to 2.0.6.
- [storage]: Update node-persist-manager to 1.0.8.
- [matter]: Update matter.js to 0.9.4.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.4.0] - 2024-07-23

### Added

### Changed

- [package]: Update dependencies.
- [matterbridge]: Added PluginsManager.ts.
- [matterbridge]: Removed timeout on cleanup.
- [matterbridge]: Removed write cache and expired interval for node storage.
- [matterbridge]: Added matterbridgeTypes.ts
- [frontend]: The frontend reconnects to WebSocket when the connection is closed.
- [frontend]: Removed QR button for plugins in error and not enabled.
- [frontend]: The Logs page and the log in the Home page persist till you close or reload the frontend (the last 1000 lines are available).

### Fixed

- [matterbridge]: Fixed utils export

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.13] - 2024-07-11

### Added

### Changed

- [frontend]: The Logs window in the Home page has the same filter as the Logs page.
- [matterbridge]: The plugins debug is now indipendent from matterbridge debug and matter.js log level. It can be set from the plugin config.

### Fixed

- [frontend]: Fix Home page for mobile (the page doesn't "jump" anymore with touchscreens).
- [matterbridge]: Fixed npm ignore for exports.
- [matterbridge]: Fixed load plugin when the don't have author and description.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.12] - 2024-07-10

### Added

### Changed

- [frontend]: The Logs in Home page has the same filter as the Logs page.
- [matterbridge]: The plugins debug is now indipendent from matterbridge debug and matter.js log level. It can be set from the plugin config.

### Fixed

- [frontend]: Fix Home for mobile.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.11] - 2024-07-08

### Added

- [device]: Added addRequiredClusterServers and addOptionalClusterServers methods.
- [frontend]: Added separated settings for the two logging systems (Matterbridge and Matter.js).

### Changed

- [device]: Refactor contructor and loadInstance to accept DeviceTypeDefinition | AtLeastOne<DeviceTypeDefinition>.
- [frontend]: Update to 1.2.0 (initial optimization for mobile)
- [dependencies]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.10] - 2024-07-05

### Added

- [fabrics]: Added fabricInfo to matterbridge in bridge mode and to the plugins in childbridge mode.
- [sessions]: Added sessionInfo to matterbridge in bridge mode and to the plugins in childbridge mode.
- [frontend]: Added fabricInfo in bridge mode and in childbridge mode instead of QRCode if already paired.
- [frontend]: Added sessionInfo in bridge mode and in childbridge mode instead of QRCode if already paired.
- [matterbridge]: Added parsePlugin to load the updated data from the plugin even when is disabled.
- [matterbridge]: Added an automatic plugin reinstall from npm when the plugin is not found. (e.g. when the docker image is updated and the plugin is not an official plugin)

### Changed

- [dependencies]: Update dependencies.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.9] - 2024-07-02

### Fixed

- [matterbridge]: Fixed nodeLabel in childbridge mode
- [matterbridge]: Fixed MeasurementClusters

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.8] - 2024-07-01

### Fixed

- [matterbridge]: Fixed crash in childbridge mode

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.7] - 2024-06-30

### Added

- [matter.js]: Added -mdnsinterface command line parameter to limit the MdnsBroadcaster to a single interface (e.g. matterbridge -bridge -mdnsinterface eth0). Matterbridge will validate the given interface and log a message if the interface is not available and will use all available interfaces.

### Changed

- [dependencies]: Update dependencies.
- [dependencies]: Update eslint to 9.6.0.
- [dependencies]: Update matter.js to 0.9.3.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.6] - 2024-06-28

### Changed

- [matterbridge]: Unified the http server port for the frontend and the WebSockerServer.
- [matterbridge]: Unified the https server port for the frontend and the WebSockerServer.
- [certificates]: The certificates for https connections are imported from the directory ~/.matterbridge/certs with these names: cert.pem, key.pem and ca.pem (optional). Use the -ssl command line parameter to activate https for both frontend and WebSocketServer.

### Fixed

- [matterbridge]: Fixed exports
- [matterbridgeDevice]: Fixed ElectricalEnergyMeasurement and ElectricalPowerMeasurement

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.5] - 2024-06-26

### Added

- [matterbridgeDevice]: Added createDefaultLatchingSwitchClusterServer and getDefaultLatchingSwitchClusterServer for (https://github.com/Luligu/matterbridge-shelly)
- [frontend]: Added interfaceName

### Changed

- [package]: Updated to eslint 9.5.0 and adopted the flat config
- [package]: Updated to use prettier and jest with the flat config
- [matterbridge]: Updated dependencies
- [matterbridgeDevice]: Updated ColorControl commandHandlers for improved compatibility with (https://github.com/Luligu/matterbridge-shelly)
- [matterbridge]: The "plugin disable" and "plugin remove" methods now also remove the registered devices from the bridge
- [matterbridge]: The "plugin add" method now loads, starts, and configures the plugin

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.4] - 2024-06-23

### Fixed

- [matterbridge]: Fixed exports

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.3] - 2024-06-22

### Changed

- [matterbridge]: Updated dependencies
- [matterbridge]: When a plugin is in an error state, the bridge does not start to avoid causing the controllers to delete the registered devices and lose the configuration (e.g. room and automations).

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.2] - 2024-06-22

New plugin

[shelly](https://github.com/Luligu/matterbridge-shelly)

Matterbridge shelly allows you to expose Shelly Gen 1, Gen 2, and Gen 3 devices to Matter.

Features:

- Shellies are automatically discovered using mDNS.
- Discovered shellies are stored in local storage for quick loading on startup.
- In this first release, the components exposed are lights (with brightness), switches, rollers and power meters (with EveHistory electrical measurements).
- Shellies are controlled locally, eliminating the need for cloud or MQTT (which can be disabled).
- Shelly Gen 1 devices are controlled using the CoIoT protocol (see the note below).
- Shelly Gen 2 and Gen 3 devices are controlled using WebSocket.
- The Matter device takes the name configured in the Shelly device's web page.
- A 10-minute timer checks if the device has reported in that time.

### Added

- [matterbridgeDevice]: Added all clusters for airQualitySensor:
  CarbonMonoxideConcentrationMeasurement,
  CarbonDioxideConcentrationMeasurement,
  NitrogenDioxideConcentrationMeasurement,
  OzoneConcentrationMeasurement,
  FormaldehydeConcentrationMeasurement,
  Pm1ConcentrationMeasurement,
  Pm25ConcentrationMeasurement,
  Pm10ConcentrationMeasurement,
  RadonConcentrationMeasurement,

### Changed

- [matterbridge]: Updated dependencies
- [matter.js]: Updated matter.js to 0.9.2

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.1] - 2024-06-20

### Changed

- [matterbridge]: Updated dependencies
- [matterbridge]: Refactor the loading of schemas, now they load from the plugin directory.
- [matterbridge]: Moved getPluginVersion to the start also for disabled plugins.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.3.0] - 2024-06-16

This release is all about Matter 1.3

If you are wondering whether the controllers already support Matter 1.3, the answer is unfortunately no.

SmartThings and Home Automation support:

- airQualitySensor (Matter 1.2)

Home Automation supports (probably only like BooleanState cluster):

- waterFreezeDetector (Matter 1.3)
- waterLeakDetector (Matter 1.3)
- rainSensor (Matter 1.3)

### Changed

- [matterbridge]: Updated dependencies
- [matterbridge]: Default config and schema for the new plugin matterbridge-shelly (will be published after this release)

### Added

- [matterbridgeDevice]: Added waterFreezeDetector, waterLeakDetector, rainSensor, smokeCoAlarm, electricalSensor and deviceEnergyManagement device types as conformance to Matter 1.3
- [matterbridgeDevice]: Added all clusters needed for the above Matter 1.3 device types
- [matterbridgeDevice]: Added FanControl cluster (rev. 2) helper methods for the Fan device type
- [matterbridge]: Added parameter -matterlogger [debug | info | notice | warn | error | fatal] to set the matter.js Logger separately from the Matterbridge log
- [frontend]: Added logger level settings to reflect -matterlogger [debug | info | notice | warn | error | fatal]

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.2.22] - 2024-06-04

### Changed

- [matterbridge]: Updated dependencies
- [matterbridge]: Default config and schema for the new plugin matterbridge-shelly

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.2.21] - 2024-06-04

### Changed

- [matterbridge]: Updated dependencies

### Fixed

- [matterbridge]: Removed error stack from log error for npm get versions
- [matterbridge]: Fixed the error that caused -add plugin to fail at the first run of matterbridge

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.2.20] - 2024-06-03

### Changed

- [matter.js]: Update to @project-chip/matter-node.js v. 0.9.1
- [matterbridge]: Updated dependencies

### Fixed

- [matterbridge]: Log level of Plugin already configured is now info

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.2.19] - 2024-06-01

### Breaking change on Matterbridge start!

Now the plugins load and start before the controller connects.
A special thank to Tamer Salah (https://github.com/tammeryousef1006) for his help testing all controllers.

### Changed

- [matterbridge]: In bridge mode the plugins are loaded and started immediately
- [matterbridge]: In child bridge mode the plugins are loaded and started immediately
- [matterbridge]: Updated dependencies

### Fixed

- [frontend]: Fixed the error badge in the registered plugins window
- [frontend]: Added tooltip to the plugin update badge in the registered plugins window

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.2.18] - 2024-05-28

### Changed

- [matterbridgeDevice]: bridgedNode and powerSource device types as conformance to Matter 1.3

### Fixed

- [matterbridge]: Fixed /api/settings error after resetting commissioning server
- [matterbridge]: Added error message and clean shutdown when WebSocketServer or ExpressServer ports are already in use

### Added

- [frontend]: Added a dropdown menu in Add Remove plugin to select the plugins

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.2.17] - 2024-05-25

### Fixed

- [matterbridge]: Fixed the issue causing the commissioning reset for all fabrics when only one is removed. (Apple uses 2 fabrics: Home app and Key chain).

### Changed

- [matterbridge]: Preliminary integration for the new matterbridge-shelly plugin (still not published)
- [matterbridge]: Updated dependencies
- [matterbridge]: Moved eslint to @typescript-eslint/strict and @typescript-eslint/stylistic

### Added

- [frontend]: Fetch data in Home page every minute
- [device]: Added new method addClusterServerFromList
- [device]: Added ModeSelectClusterServer (only for testing)
- [matterbridge]: Added fabric info in the log on startup
- [matterbridge]: Added vendorId for Alexa

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.2.16] - 2024-05-15

### Changed

- [matter.js]: Update to @project-chip/matter-node.js v. 0.9.0

### Added

- [frontend]: Frontend updated to 1.0.0.
- [frontend]: Added check version interval.
- [frontend]: Added help and version information icons for plugins.
- [frontend]: Added version information for Matterbridge (Click on the version badge).
- [frontend]: Added help badge for Matterbridge.
- [frontend]: Added version information badge for Matterbridge.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.2.15] - 2024-05-14

### Added

- [frontend]: Added sponsor link in Header.
- [frontend]: Added sponsor link in the plugin list.

### Fixed

- [frontend]: Fixed the case when the latest version of Matterbridge or a plugin is not available.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.2.14] - 2024-05-09

### Added

- [frontend]: Frontend updated to 0.9.0.
- [frontend]: Added Plugin config editor
- [frontend]: Added tool column to registered plugins with QRCode, Config, Remove and Enable/Disable
- [frontend]: Removed Shutdown button when Matterbridge runs as a service or with docker
- [frontend]: Added Error state to registered plugins

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.2.13] - 2024-05-05

### Added

- [frontend]: Added plugin version check (you can update from the badge)
- [frontend]: Added tooltip to plugin name showing plugin path
- [matterbridge]: The plugin config file is no more saved on shutdown.
- [matterbridge]: Added plugin version check
- [frontend]: When you install a plugin now it is also added
- [frontend]: Added current and latest release to the badge in the Header section (you can update from the badge)
- [docker]: Added the docker image:dev on the docker hub with architectures: linux/amd64, linux/arm64, linux/arm/v7

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.2.12] - 2024-04-30

### Added

- [frontend]: Added the device child enpoints to the table in the Devices page
- [docker]: Added architectures to the docker image on the docker hub: linux/amd64, linux/arm64
- [frontend]: Frontend updated to 0.8.9.
- [frontend]: Added error in the logger level on the Settings page.
- [frontend]: Added unregister all devices in the Settings page. Matterbridge will shutdown to allow unregistering.
- [frontend]: Added reset in the Settings page. Matterbridge will shutdown to allow the reset.
- [frontend]: Added factoryreset in the Settings page. Matterbridge will shutdown to allow the factoryreset.

<a href="https://www.buymeacoffee.com/luligugithub">
  <img src="https://matterbridge.io/assets/bmc-button.svg" alt="Buy me a coffee" width="80">
</a>

## [1.2.11] - 2024-04-25

### Added

- [matterbridge]: Added user to system information.
- [frontend]: Persist the filter selection (debug level and search criteria) in the Logs route.
- [frontend]: Added on the header the version and two badges for bridgeMode and restartMode.
- [frontend]: Frontend updated to 0.8.8.
- [docker]: Added support for docker (BETA). The Matterbridge image is published on the docker hub.
- [docker]: See the guidelines on https://github.com/Luligu/matterbridge?tab=readme-ov-file#Run-the-Docker-container-and-start-it.
- [docker compose]: See the guidelines on https://github.com/Luligu/matterbridge?tab=readme-ov-file#Run-with-docker-compose.

### Fixed

- [matterbridge]: Fixed the case when a plugin throws errors.

### New plugin

- Matterbridge Somfy Tahoma https://github.com/Luligu/matterbridge-somfy-tahoma

## [1.2.10] - 2024-04-23

### Added

- [extension]: Finalized implementation of zigbee2MQTT internal extension v. 1.0.0.

## [1.2.9] - 2024-04-19

### Added

- [Matterbridge]: Added call to set reachability at start.

### Added

- [Matterbridge]: Added call to set reachability at start.
- [frontend]: Added filter for log level and search criteria in the Logs page.
- [frontend]: Added colors to the logs in the Home page and in the Logs page.
- [frontend]: Frontend updated to 0.8.7.

### Fixed

- [logs]: Fixed wss for some browser that didn't connect to wss.

## [1.2.8] - 2024-04-16

### Changed

- [matter.js]: Update to @project-chip/matter-node.js v. 0.8.1

### Added

- [frontend]: Added logs in the Home page and in the Log page.
- [frontend]: Frontend got updated to 0.8.6.
- [frontend]: Added log for update and plugin install.
- [extension]: Started implementation of zigbee2MQTT internal extension.

### Fixed

- [spawn]: Fixed under windows.

## [1.2.7] - 2024-04-14

### Changed

- [matterbridge]: The default frontend port is now 8283!.
- [matterbridge.service]: Updated matterbridge.service instructions to fix restart when Matterbridge runs as a daemon with systemctl.

### Added

- [frontend]: Added manual pairing code. Allows to pair Matterbridge without using the phone.
- [MatterbridgeDevice]: Added api to create child endpoints (see matterbridge-example-dynamic-platform).
- [MatterbridgeDevice]: Added FlowMeasurement cluster.

## [1.2.6] - 2024-04-11

### Added

- [matterbridge]: Added -factoryreset parameter to factory reset Matterbridge (see the readme.md for more explanations).
- [matterbridge]: Added -reset parameter to reset the commissioning of Matterbridge (bridge mode).
- [matterbridge]: Added -reset [plugin] parameter to reset the commissioning of a plugin (childbridge mode).
- [matterbridge]: Added -port [port] parameter to set the starting port for the commissioning servers (both bridge and childbridge modes).

### Changed

- [matterbridge.service]: Updated matterbridge.service instructions that fix network start issue with systemctl on Linux.

### Fixed

- [frontend]: Added sudo to the spawned command to execute update and install from frontend (for Linux this may be necessary).
- [childbridge mode]: Fixed a syncronize issue on the start.

## [1.2.5] - 2024-04-08

### Added

- [frontend]: Added update Matterbridge (spawn the command: 'npm -install -g matterbridge'). The console inherit the the spawned process running so you can check.
- [frontend]: Added install plugin (spawn the command: 'npm -install -g plugin-name'). The console inherit the the spawned process running so you can check.
- [frontend]: Added shutdown button.
- [frontend]: Added login with password (default no password). Change the password in the Settings page of frontend.
- [frontend]: Frontend got updated to 0.8.5.
- [Matterbridge]: Added configuration and guidelines in the readme to run Matterbridge like a daemon with systemctl on Linux machine.

## [1.2.4] - 2024-04-01

### Changed

- [matter.js]: Updated the code to matter.js release 0.80.0.

### Added

- [MatterbridgeDevice]: Added DoorLock and Thermostat clusters.

## [1.2.3] - 2024-03-28

### Added

- [Matterbridge]: Enable plugin now start the plugin (no need to restart in bridge mode).
- [Matterbridge]: Disable plugin now shutdown the plugin (no need to restart).

## [1.2.2] - 2024-03-26

### Added

- [MatterbridgeDevice]: Added Cluster DoorLock and command handler.

## [1.2.1] - 2024-03-25

### Added

- [frontend]: Remove plugin from frontend.
- [frontend]: Add plugin from frontend.
- [workflow]: All packages now have a workflow on GitHub.
- [frontend]: Frontend got updated to 0.8.4.

### Fixed

- [frontend]: Fixed the restart needed message.
- [matterbridge]: Fixed the delay of loading from the cli.
- [matterbridge]: Fixed the count of devices removed.

## [1.2.0] - 2024-03-23

### Breaking change on plugin default entry point and platform constructor!

- [plugin default entry point]: export default function initializePlugin(matterbridge: Matterbridge, log: AnsiLogger, config: PlatformConfig)
- [platform constructor]: constructor(matterbridge: Matterbridge, log: AnsiLogger, config: PlatformConfig)

### Added

- [platform]: Added async loadPluginConfig() and async savePluginConfig() to store plugin config.
- [platform]: Added: config: PlatformConfig (JSON) property to platforms to store plugin config.

### Changed

- [dependencies]: Updated dependencies.

## [1.1.11] - 2024-03-19

### Added

- [frontend]: Frontend got updated to 0.8.3.

## [1.1.10] - 2024-03-17

### Added

- [matterbridge]: added unregisterAllDevices() to the platforms
- [matterbridge]: added unregisterDevice(device: MatterbridgeDevice) to the platforms
- [frontend]: Enable and disable plugin are now available. Restart Matteerbridge after.
- [frontend]: Frontend got updated to 0.8.2.

## [1.1.9] - 2024-03-16

### Added

- [frontend]: Selecting a plugin in the home page show the corresponding QR code.
- [frontend]: Settings page now controll the global logger level.
- [frontend]: Restart from the header is available.
- [frontend]: Frontend got updated to 0.8.1.

## [1.1.8] - 2024-03-15

### Added

- [cli]: Resolve the plugin name from absolute or relative path or from globally installed modules (see the help).
- [frontend]: Added some fancy stuff still not visible.

### Fixed

- [install]: Fixed the error caused when the controllers disconnect and connect again.

## [1.1.7] - 2024-03-14

### Fixed

- [install]: Fixed the install error (thanks https://github.com/khaidakin).

## [1.1.6] - 2024-03-14

### Added

- [async]: Plugins are loaded started configured fully asyncronously.
- [frontend]: Added configured button.

## [1.1.5] - 2024-03-12

### Added

- [debug]: Added public property enableDebug to Matterbridge.
- [debug]: Added parameter -debug to the command line.

### Fixed

- [plugin]: Fixed the plugin.paired and plugin.commissioned in bridge mode.
- [routes]: Fixed the plugin devices route.
- [bridge]: Fixed the BasicInformationCluster in bridge mode.

## [1.1.4] - 2024-03-10

### Changed

- [cli]: Updated the loading from cli.

## [1.1.3] - 2024-03-10

### Added

- [onMatterStarted]: onMatterStarted() is called after matter server started.
- [onConfigure]: onConfigure() is called after the platform controller is commissioned.

### Changed

- [dependencies]: Updated dependencies.

### Fixed

- [Plugin route]: Fixed the plugin device route in frontend.

## [1.1.2] - 2024-03-08

### Added

- [async]: All code is asyncronous where it makes sense.
- [JSDoc]: Added JSDoc to the code.

### Removed

- [event]: Removed all event code.
