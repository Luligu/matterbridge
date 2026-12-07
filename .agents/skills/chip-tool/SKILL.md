---
name: chip-tool
description: Pair or unpair Matterbridge, reset the local CHIP Tool controller storage in ./temp, or run commands and read or write attributes on a Matterbridge endpoint with CHIP Tool. v.1.0.0
---

# CHIP Tool

## Execution requirements

Run every command in this workflow outside the sandbox with network access enabled, including preflight, the selected action, and verification. The environment must be able to reach the Matterbridge frontend and support local Matter discovery and traffic. The user’s request to run this skill authorizes requesting outside-sandbox execution for the requested workflow.

In Codex, use `sandbox_permissions: "require_escalated"` with a justification on the first preflight command and every subsequent shell tool call. Submit the tool request directly. The platform’s approval review still applies. If approval or network access is unavailable, stop and report the blocker.

In GitHub Copilot (CLI and app), a command sandbox may block mDNS (multicast UDP 5353) and local Matter traffic, so commissioning and discovery fail inside it. Do not work around this: if a command fails with discovery, timeout or network errors, or the sandbox is on, request execution outside the sandbox for that command and ask the user to approve it. In the Copilot app, the user can turn the command sandbox off for the session; otherwise approve each command outside the sandbox when prompted. If it cannot be granted, stop and report the blocker.

In the GitHub Copilot Chat extension for VS Code, pass the request on the terminal tool call itself: call `run_in_terminal` with `requestUnsandboxedExecution: true` and a short `requestUnsandboxedExecutionReason` such as "chip-tool needs mDNS and local network access to reach Matterbridge". Do this on every command of the workflow, starting with the first preflight command, and let the user approve the confirmation prompt. Do not retry the command inside the sandbox.

## Matterbridge frontend

The Matterbridge frontend is served at `http://localhost:8283` or `http://[::1]:8283` (default port `8283`, unless Matterbridge was started with a different `--frontend` port). Use whichever address is reachable for the preflight checks and the `/api/matter` and `/api/settings` requests.

## Preflight

1. From the repository root, run the preflight script outside the sandbox. It needs no dependencies and prints one JSON object:

   ```sh
   node .agents/skills/chip-tool/scripts/preflight.mjs
   ```

   Options: `--port 8283` (frontend port), `--password ''` (frontend password, empty by default), `--storage ./temp` (controller storage), `--timeout 5000` (ms per request). It creates `./temp` if missing, logs in to the frontend with the password and queries `/api/settings`, `/api/plugins`, `/api/devices` and `/api/matter` over the WebSocket. It never starts CHIP Tool. Each `matter` entry includes the full `/api/matter` response in `api`, with the manual pairing code and the QR payload.

2. Read `status` and act on it:

   | `status`       | Meaning                                                                               | Next step                                                          |
   | -------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
   | `NO_CHIP_TOOL` | `chip-tool` is not on PATH                                                            | Report it and stop                                                 |
   | `NOT_RUNNING`  | The Matterbridge frontend is not reachable                                            | Report it. Ask the user to start Matterbridge or give the port     |
   | `RUNNING`      | The frontend is reachable, but no server node is paired to this CHIP Tool controller  | Only **Pair** or **Reset** can run                                 |
   | `READY`        | `./temp` holds controller storage and a server node has a CHIP Tool fabric (`0xFFF1`) | **Command**, **Read**, **Write**, **Unpair** and **Reset** can run |

   The other fields: `chipTool` (path), `storage` (`directory`, `present`, `files`), `frontend` (base URL), `settings` (`profile`, `bridgeMode`, `matterbridgeDirectory`, `fileLogger`, `matterFileLogger`, and `matterbridgeLog` / `matterLog` with `path` and `readable`), `plugins`, `devices` (`plugin`, `deviceName`, `serialNumber`, `endpoint`, `deviceType`), `matter` (one entry per server node: `id`, `commissioned`, `windowOpen`, `chipToolFabric`, `fabrics`, `api`) and `errors`. Use `devices[].endpoint` as `ENDPOINT` and `storage.directory` as `STORAGE`.

3. Report a short summary from the JSON: status, profile, devices with their endpoints, pairing state and file logging. Leave logging settings unchanged.
4. If CHIP Tool is unavailable, stop after reporting the summary. Otherwise ask the user to choose **pair**, **unpair**, **reset**, **command**, **read**, or **write**. If they already specified the action, use it. Run **Pair**, **Unpair**, or **Reset** only when explicitly requested. Device commands and attribute reads and writes use the existing CHIP Tool fabric. Identify the target Matterbridge profile and node. The examples below use node ID `1` and the default CHIP Tool commissioner (`alpha`). For existing pairings, match the node ID and commissioner originally used. If the target is ambiguous, ask before mutating it. In the command examples, `NODE_ID` and `STORAGE` are shell variables holding the selected values. For a non-default commissioner, pass its `--commissioner-name` on every relevant command.

## Pair

1. If controller storage already exists, use the live check under **Unpair** before opening a commissioning window. If the target already has this controller fabric, report that it is already paired and finish without running a pairing command or opening the commissioning window. If another node answers on that ID, use a different, unused node ID. Resolve inconclusive results from the target profile before reusing the ID.
2. Check the target profile in the Matterbridge frontend. Confirm whether its commissioning window is open and that the active window has a manual pairing code or QR payload. If closed, use **Start pairing** for that profile and check again. If the frontend is inaccessible, ask the user to open the window and supply the current code.
3. For terminal access to a profile with no frontend password, send `POST /api/login` with an empty password to the profile's frontend, then query `/api/matter` on that frontend's WebSocket using a request shaped like the following.

   ```json
   { "id": 1, "method": "/api/matter", "src": "Frontend", "dst": "Matterbridge", "params": { "id": "Matterbridge" } }
   ```

   The parameter `id` selects the server node. Read `windowStatus`, `advertising`, `advertiseTime`, and the pairing codes from the matching successful response. A nonzero `windowStatus` or an advertisement flagged active and started within the last 15 minutes indicates an open window. If the window is closed, send `startCommission: true` inside `params`, then query status again with a new request ID because the start response can contain the prior status. Matterbridge’s Start pairing action opens a basic commissioning window using the node’s existing manual pairing code or QR payload. Use HTTPS and WSS for an HTTPS frontend. For a password-protected frontend, use its authenticated UI or ask the user for the active code. Use a bounded timeout for requests.

4. Commission with the chosen code. Set `PAIRING_CODE` from the active window (`matter[].api.manualPairingCode` in the preflight output). The on-network flag is for Matterbridge on the local network.

   ```sh
   chip-tool pairing code "$NODE_ID" "$PAIRING_CODE" --storage-directory "$STORAGE" --use-only-onnetwork-discovery 1
   ```

5. Wait for commissioning to complete and verify that a live Basic Information read on endpoint `0` identifies the intended Matterbridge node. If commissioning or verification fails, report which step failed and check the window and fabric state before retrying.

## Unpair

1. Inspect `./temp` before invoking CHIP Tool. Look for controller files such as `chip_tool_config.ini`, `chip_tool_config.alpha.ini`, other commissioner-specific `chip_tool_config.<commissioner>.ini` files, and `chip_tool_kvs`. A CHIP Tool invocation can create storage. If there is none, report that there is no local pairing to remove.
2. With existing storage, verify the target using these authenticated reads:

   ```sh
   chip-tool basicinformation read serial-number "$NODE_ID" 0 --storage-directory "$STORAGE"
   chip-tool operationalcredentials read current-fabric-index "$NODE_ID" 0 --storage-directory "$STORAGE"
   ```

   Compare the serial number with the selected profile and record the fabric index returned for this controller. If the reads fail, check the selected profile's fabric list and available controller identity to resolve the pairing state. An unreachable node or timeout alone leaves the pairing state unknown. If the fabric is confirmed absent, report that it is already unpaired. If the target or pairing state remains unresolved, stop before removing anything.

3. Remove the fabric belonging to this controller from the verified node:

   ```sh
   chip-tool pairing unpair "$NODE_ID" --storage-directory "$STORAGE"
   ```

   Check for successful completion and, when the frontend is available, verify that the recorded fabric disappeared from the target profile's fabric list. Keep the local controller storage for ordinary unpair.

## Reset

1. Before starting the reset, close any CHIP Tool interactive process using this storage, using `quit` for an interactive prompt. Wait for any other CHIP Tool operations using the same directory to finish.
2. Follow **Unpair**. Continue after successful unpairing or positive verification that the target is already unpaired. If no local storage exists, there is nothing to reset. Keep storage if unpair fails or the pairing state is unresolved.
3. CHIP Tool storage can be shared by multiple commissioner profiles and paired nodes. Before deleting it, establish that this storage has no other pairings that would be lost. If other pairings exist, retain the storage and report them. If the storage scope is unclear, ask the user to verify it before deleting.
4. After unpair completes, verify again that no CHIP Tool process is using the storage. Check active processes and open files where the platform supports it, such as with `lsof` on macOS and Linux. If the storage is in use or you cannot determine whether it is safe to delete, keep it and report the blocker.
5. Delete the identified CHIP Tool entries directly inside the preflight directory using exact paths for `chip_tool_config.ini`, commissioner-specific INI files, `chip_tool_kvs`, its verified sidecars such as `chip_tool_kvs-wal` and `chip_tool_kvs-shm`, and `chip_tool_history` if present. Preserve `./temp` and unrelated files. Verify removal by inspecting the directory without starting CHIP Tool again.

## Interactive mode for multiple operations

For a sequence on the same paired node, such as a command followed by a readback, start one CHIP Tool process with the existing controller storage:

```sh
chip-tool interactive start --storage-directory "$STORAGE"
```

At the CHIP Tool prompt, enter each command without the `chip-tool` prefix. Check the Matter response or error for each operation before proceeding. For example, turn off node `1`, endpoint `4`, read its state, then exit:

```text
onoff off 1 4
onoff read on-off 1 4
quit
```

Finish scripted input with `quit` and use a bounded timeout. The interactive process can exit with code `0` after a command fails. Verify each operation separately from its response, attribute value, or error. If a mutating operation fails or its outcome is unclear, stop the sequence and report it.

The first operation establishes a CASE session on the existing fabric. Later operations in that process can reuse the session while it is available. Separate CHIP Tool invocations establish separate CASE sessions. A `Pairing request` message from `CaseServer` describes the CASE handshake on the existing fabric.

## Command

1. Resolve the requested operation, Matterbridge node, and endpoint. Use the existing pairing and `./temp` storage. Keep that fabric and storage in place across device commands. If controller storage is missing or the pairing cannot be used, report the blocker and wait for an explicit pairing request. Ask if the target or operation is ambiguous.
2. Choose the Matter cluster and command. Pass the command arguments first, then the node ID and endpoint, followed by `--storage-directory "$STORAGE"`. Run `chip-tool <cluster> <command>` without arguments to see the installed CLI's usage. If unsure which clusters the endpoint supports, read its Descriptor `server-list`. Read a cluster's `accepted-command-list` to check which commands the endpoint accepts.
3. Run the command for the user's request. For a standalone invocation, check the exit status and Matter response. In interactive mode, check each operation as described above. For a timed transition, allow it to finish before reading back the affected attribute. Report the node, endpoint, whether the command succeeded, and any verified state. If the command was accepted and readback failed, report both outcomes.

### Examples

Set these variables from the target and preflight. These examples use node `1` and endpoint `4`.

```sh
NODE_ID=1
ENDPOINT=4
STORAGE="$PWD/temp"
```

**Turn on or off.** Send `on` or `off` as requested, then read `on-off` to verify.

```sh
chip-tool onoff on "$NODE_ID" "$ENDPOINT" --storage-directory "$STORAGE"
chip-tool onoff off "$NODE_ID" "$ENDPOINT" --storage-directory "$STORAGE"
chip-tool onoff read on-off "$NODE_ID" "$ENDPOINT" --storage-directory "$STORAGE"
```

**Set brightness to about 50%.** Set level `127` on the Matter scale of `0` to `254`. The transition time is `10` tenths of a second and `0 0` uses the endpoint’s stored options. See **Options gate** below for an off endpoint.

```sh
chip-tool levelcontrol move-to-level 127 10 0 0 "$NODE_ID" "$ENDPOINT" --storage-directory "$STORAGE"
chip-tool levelcontrol read current-level "$NODE_ID" "$ENDPOINT" --storage-directory "$STORAGE"
```

**Set color temperature to 300 mireds.** Use a value within the endpoint's supported range. The transition time is one second. See **Options gate** below if the endpoint is off.

```sh
chip-tool colorcontrol move-to-color-temperature 300 10 0 0 "$NODE_ID" "$ENDPOINT" --storage-directory "$STORAGE"
chip-tool colorcontrol read color-temperature-mireds "$NODE_ID" "$ENDPOINT" --storage-directory "$STORAGE"
```

### Options gate

`OptionsMask` and `OptionsOverride` are the two option arguments after the transition time in the examples above. For each bit, a mask bit of `0` uses the cluster’s stored `Options` bit, and a mask bit of `1` takes the value from the same bit in `OptionsOverride`. The override applies to this command. Read the stored bitmap with `chip-tool levelcontrol read options "$NODE_ID" "$ENDPOINT" --storage-directory "$STORAGE"` or the equivalent `colorcontrol read options`.

| Mask | Override        | Effect                                                                                            |
| ---- | --------------- | ------------------------------------------------------------------------------------------------- |
| `0`  | `0`             | Use all stored options                                                                            |
| `1`  | `0`             | Clear `ExecuteIfOff` for this command                                                             |
| `1`  | `1`             | Set `ExecuteIfOff` for this command                                                               |
| `2`  | `0` or `2`      | Clear or set `CoupleColorTempToLevel` on a Level Control endpoint with Lighting and Color Control |
| `3`  | `0` through `3` | Override both Level Control bits independently                                                    |

Bit 0 is `ExecuteIfOff`. On Matterbridge’s Level Control server, it gates plain `move-to-level`, `move`, `step`, and `stop` when the OnOff feature and server are present and the endpoint is off. If the effective bit is clear, Matter can report success while skipping the Level Control state change and command subscription event. Matterbridge’s explicit plugin command handler runs before this gate, so a state readback verifies the resulting Matter state.

Use `1 1` to update the level while leaving the endpoint off. Use `move-to-level-with-on-off` when the request calls for turning it on. With On/Off support, that command bypasses the gate and a target above `MinLevel` turns the endpoint on. A target at `MinLevel` turns it off. Read both `current-level` and `on-off` when the requested operation affects both.

Color Control uses bit 0 and its own stored `Options`. With an OnOff server present, the same off-state condition can skip a color temperature change. Use `1 1` when the user requests updating the color temperature while off, and verify `color-temperature-mireds`.

## Read

1. Identify the requested attribute, its Matter cluster, and the target node and endpoint. Use the existing CHIP Tool pairing and storage. If the pairing cannot be used, report the blocker and wait for an explicit pairing request.
2. Run `chip-tool <cluster> read <attribute> "$NODE_ID" "$ENDPOINT" --storage-directory "$STORAGE"`. For example, to read the On/Off state of endpoint `4` on node `1`, run:

   ```sh
   chip-tool onoff read on-off 1 4 --storage-directory "$PWD/temp"
   ```

   To read all the attributes of a cluster, including the global ones such as `FeatureMap` and `ClusterRevision`, use `read-by-id` with the wildcard attribute ID `0xFFFFFFFF`. Use the endpoint `0xFFFF` for every endpoint that has the cluster: endpoints without it are skipped. Use `any read-by-id` with the cluster ID when you know only the number. Cluster, attribute and endpoint IDs accept comma-separated lists such as `0,0xFFFC,0xFFFD`, with these rules:
   - Only one of the three can be a list. Two lists in the same command fail with `CHIP Error 0x0000002F: Invalid argument`, so run one command per list instead. A list combined with a wildcard is fine.
   - Every listed path is read. If one doesn't exist, for example a cluster missing on a listed endpoint, CHIP Tool prints the other values but fails with `UNSUPPORTED_CLUSTER` and exit code `1`. Prefer the `0xFFFF` wildcard to a list of endpoints.

   ```sh
   chip-tool onoff read-by-id 0xFFFFFFFF 1 4 --storage-directory "$PWD/temp"
   chip-tool onoff read-by-id 0,0xFFFC,0xFFFD 1 4 --storage-directory "$PWD/temp"
   chip-tool onoff read-by-id 0,0xFFFD 1 0xFFFF --storage-directory "$PWD/temp"
   chip-tool any read-by-id 0x0201 0xFFFFFFFF 1 5 --storage-directory "$PWD/temp"
   chip-tool any read-by-id 0x0006,0x0201 0xFFFD 1 0xFFFF --storage-directory "$PWD/temp"
   ```

   The full CHIP Tool log is long, mostly discovery and session lines. The decoded values are on the `[TOO]` lines. To keep only those, without the color codes, pipe any command through this filter in a POSIX shell:

   ```sh
   chip-tool onoff read-by-id 0xFFFFFFFF 1 4 --storage-directory "$PWD/temp" 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep '\[TOO\]' | sed 's/^.*\[TOO\] //'
   ```

   In PowerShell, use `2>&1 | ForEach-Object { "$_" -replace '\x1b\[[0-9;]*m', '' } | Select-String '\[TOO\] (.*)' | ForEach-Object { $_.Matches[0].Groups[1].Value }`. The pipeline hides CHIP Tool's exit status and errors, so run the command unfiltered when it fails or the output is empty.

3. Check the CHIP Tool exit status and the returned attribute values for that endpoint. Report each value, including units if applicable, or the read failure.

## Write

1. Identify the requested attribute, Matter cluster, target node, endpoint, and value. Check that the attribute is writable and that the value fits its Matter type and constraints. Use the existing CHIP Tool pairing and storage. If the pairing cannot be used, report the blocker and wait for an explicit pairing request.
2. Run `chip-tool <cluster> write <attribute> <value> "$NODE_ID" "$ENDPOINT" --storage-directory "$STORAGE"`. Keep a string value as one shell argument. For example, set Basic Information `NodeLabel` to `Chip-tool` on endpoint `0` of node `1`:

   ```sh
   chip-tool basicinformation write node-label 'Chip-tool' 1 0 --storage-directory "$PWD/temp"
   chip-tool basicinformation read node-label 1 0 --storage-directory "$PWD/temp"
   ```

3. Check the write's exit status and Matter response. Read the attribute back when it is readable, and report the resulting value or the reason verification failed. If the write was rejected, report the Matter status.
