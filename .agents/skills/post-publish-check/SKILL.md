---
name: post-publish-check
description: After a publish, verify the published Docker images by checking that Docker and the mdns-reflector container are running, then running every docker:run:hub script from package.json one at a time and checking each container's logs for warnings and errors. v.1.0.0
---

# Post-publish check of the Docker hub images

Run this after a release has been published (npm and Docker images) to confirm that every published `luligu/matterbridge` image starts and logs cleanly.

Rules:

- Do one step at a time and report the result of each before moving on.
- Never hard-code the script list: always read it from [package.json](../../../package.json).
- Run scripts only through `npm run <script>`; never invoke the underlying `docker run` by hand except where a step says so.
- Do not modify the repository, `package.json`, or any Docker volume or network.
- Do not stop the checks silently on a failure: record it, report it, and ask whether to continue.

## Step 1 — Check that Docker is running

```bash
docker info --format '{{.ServerVersion}}'
```

- If the command fails (daemon not running, permission denied, command not found), report it and stop: the remaining steps cannot run.
- On success, report the Docker server version.

## Step 2 — Check that the mdns-reflector container is running

```bash
docker ps --filter "name=mdns-reflector" --format '{{.Names}}\t{{.Image}}\t{{.Status}}'
```

- Pass if at least one container whose name contains `mdns-reflector` is listed with status `Up`.
- If none is listed, also run `docker ps -a --filter "name=mdns-reflector"` to tell "stopped" from "not present", report it, and ask whether to continue (the hub containers start without it, but mDNS discovery across the `matterbridge` network is not verified).
- Also verify the `matterbridge` network exists: `docker network inspect matterbridge --format '{{.Name}} ipv6={{.EnableIPv6}}'`.

## Step 3 — List the docker:run:hub scripts

Read the `scripts` of `package.json` and list every key that starts with `docker:run:hub` (for example with `node -e` reading `package.json`, or by grepping `"docker:run:hub`).

Show them to the user as a numbered table with three columns: script name, image tag it pulls (the `luligu/matterbridge:<tag>` at the end of the command), and kind:

- **service**: detached (`-d`), with `--restart always`, named `matterbridge-<tag>-hub`, published on port 8283. These keep running and are checked through their logs.
- **shell**: interactive (`-it --rm ... bash`): `node-ubuntu-slim`, `bun-ubuntu-slim`, `node-dev-container`, `bun-dev-container`. These only need to load properly and exit; they have no Matterbridge logs.
- **skipped**: `chip-test` is never run by this skill (it is the CHIP conformance image, not a published hub); list it as skipped.
- **tag**: a service pinned to a version tag (for example `s6-rc:tag`, `s6-rc-legacy:tag`); the tag must match the version just published, so flag it if it does not.

Mark `docker:run:hub:chip-test` as skipped by default, then **stop and ask the user to confirm the list** (all, or a subset) before running anything. Wait for the answer.

## Step 4 — Run each confirmed script and check its logs

Process the confirmed scripts strictly one after another, never in parallel: every service script starts with `npm run docker:rm:all`, which removes the previous hub container and frees port 8283.

For each **service** script:

1. Run `npm run <script>` and confirm it exits 0 (the image is pulled with `--pull always`, so this also verifies the tag exists on Docker Hub).
2. Read the container name from the script (`--name <name>`) and confirm it is `running`:
   `docker inspect -f '{{.State.Status}} restarts={{.RestartCount}}' <name>`
3. Wait for startup by re-reading the logs with a bounded loop (maximum about 120 seconds) until Matterbridge reports it has started (frontend listening on port 8283) or the container exits. Do not use a fixed blind sleep and never gate on `docker logs -f ... | grep -m1`, which can hang.
4. Check the Matterbridge API with the bundled script, from the repository root:

   ```bash
   node .agents/skills/post-publish-check/api-check.mjs <latest|dev>
   ```

   Pass `dev` for the images that ship the dev build (`dev`, `bundev`) and `latest` for all the others (`latest`, `ubuntu`, `alpine`, `s6-rc*`, `bun`). The script:
   - calls `POST /api/login` first (empty password; the frontend authorizes by client IP and otherwise logs a "blocked unauthorized access" warning caused by the check itself), retrying until the frontend is listening;
   - calls `GET /api/settings` and compares `matterbridgeInformation.matterbridgeVersion` with `npm view matterbridge@<tag> version` (for `dev` the `-dev-...` suffix may differ only if the image is newer than the last npm dev publish: report it); it also prints the bridge mode and Node.js version;
   - polls `GET /api/plugins` every 5 seconds (up to 150 seconds) until every plugin is **connected** (`enabled`, `loaded`, `started`, `configured` all true and `error` not true), because plugins are configured a while after the frontend is up; it lists every plugin that is not connected.

   Exit code 0 means ok. Any `FAIL` line (login invalid, wrong version, plugin not connected) makes the script a FAIL for that image.

5. Read the full logs with `docker logs <name> 2>&1` and look for warnings and errors by log level. Matterbridge colors the message text by level: warnings are `38;5;220` (yellow) and errors are red (`38;5;196`, `38;5;160`, `38;5;9`, `31`); `grep -F` on the raw escape codes finds them. Also match, after stripping the ANSI codes, `error`, `fatal`, `exception`, `unhandled`, `ECONNREFUSED`, `EADDRINUSE`, `cannot find module`, `segfault`. A plain grep for the word `warn` misses most warnings because the level is not printed.
6. Report per script: status, restart count, API result (login, settings, plugins connected N/M), number of warnings, number of errors, and the exact offending log lines (deduplicated). Decide:
   - **PASS**: running, 0 restarts, API ok, all plugins connected, no errors, no warnings.
   - **WARN**: running and API ok, but warnings (or a plugin not connected because it is disabled); show them.
   - **FAIL**: not running, restarting, API unreachable or login invalid, an enabled plugin not connected, or any error/fatal line.
7. Leave the container running until the next script replaces it, then move on.

For each **shell** script:

1. Do not attach an interactive terminal. Run the script's own `docker run` once so that it loads and exits straight away: same image, name and volumes, `-it` removed, and the trailing `bash` replaced by `bash -c 'exit 0'`. Show the exact command before running it.
2. PASS if the image pulls, starts and exits with code 0. Report the exit code and any pull or start error. There are no Matterbridge logs to check.

After the last script, run `npm run docker:rm:all` to leave the machine clean, unless the user asks to keep the last container.

## Step 5 — Summary

Print one table, one row per script: script, image tag, PASS / WARN / FAIL, plugins connected, warnings count, errors count. Under it list every distinct warning and error line once, with the script(s) it came from, and state plainly any script that was skipped or could not be checked.
