# Matterbridge Agents Instructions (v.1.0.13)

## Git — HARD RULES (non-negotiable)

- Read-only Git commands are always allowed: status, diff, log, show, blame, and branch/tag listing. Fetch is also allowed, although it updates remote-tracking refs; do not use options that delete refs, such as --prune.
- NEVER rewrite existing history: no rebase, amend, force-push, reset --hard, filter-branch, or reflog edits. These actions are prohibited even under the authorization procedure below.
- NEVER delete branches or tags (no branch -D, branch -d, push --delete, or tag -d).
- Staging changes, making local commits, pushing, and creating new branches are allowed ONLY when I ask for them AND authorize the exact command using the procedure below. My initial request is not authorization.
- Except for the explicitly allowed commands above, every Git command that changes the working tree, index, refs, or history requires authorization using the same procedure. This includes pull, merge, checkout/switch, restore, clean, cherry-pick, revert, tag creation, and stash operations.
- NEVER run a destructive or irreversible Git command without authorization. Actions explicitly prohibited above remain prohibited.

### Authorization procedure

1. Show the exact command in a bash code block. Specify the repository and branch, plus the affected files and full commit message where applicable.
2. Ask exactly: **"Do you authorize me to run this command to <action> in `<repo>` (`<branch>`)?"**
3. End your turn and wait.
4. Run the command only after an explicit affirmative answer to that question (e.g. "yes", "ok", "go", "authorized"). A question, change request, silence, or the original task request is NOT authorization.
5. Authorization covers only that exact command, that repository, and one execution. Run it exactly as shown. Any changed command or retry after a failure requires new authorization.

Without authorization, or when in doubt about whether authorization is required, do nothing: show the command and ask. Never work around missing authorization with an equivalent command, script, alias, or tool.

## Style And Formatting

- Follow [STYLEGUIDE.md](./STYLEGUIDE.md) for code style, naming, JSDoc, validation, logging, and formatting expectations.
- JSDoc requirements are enforced by the configured linter. Treat missing or incomplete JSDoc on required APIs as a real lint issue, not optional documentation.
- Import and export ordering are enforced by the formatter. Preserve the existing grouped and sorted order unless a change requires updating it.
- Formatting is enforced by oxfmt. Follow the existing formatting and do not fight the formatter.

## Scope And Safety

- Keep changes minimal and scoped to the request. Avoid unrelated refactors or broad cleanup.
- Do not modify production code only to make a test pass. If a failing test points to a likely source issue, explain the issue and change behavior only when required by the task.
- Preserve cross-platform behavior. Changes must work on Windows, macOS, and Linux, especially for paths, shell commands, environment variables, and networking behavior.
- Maintain compatibility with the supported Node.js versions in this repository: 22.13, 24 and 26.

## Context And Reading

- Read only the files the request needs. Start from the files the user names or the obvious entry point, and widen the search only when the task requires it.
- Prefer targeted searches (grep / glob) and partial reads (line ranges) over reading whole large files or scanning the whole repository.
- Do not read generated or vendored content unless the task is about it: `node_modules/`, `dist/`, `build/`, `coverage/`, `temp/`, lockfiles (`package-lock.json`, `bun.lock`), and `*.tsbuildinfo`.
- Read `.agents/rules/*` files and skills only when the task matches their topic, not up front.
- For a question or a small change, do not explore unrelated areas, run the full test suite, or summarize the project unasked.

## Project Architecture

- This repository uses TypeScript and ESM. Follow existing project patterns for imports, exports, build configuration, and test setup.

## Testing And Validation

- HARD RULE: never invoke `tsc`, `vitest`, `bun test`, `oxlint`, or `oxfmt` directly (via `npx`, `node node_modules/...`, or any other ad hoc form). Always use the matching entry in [package.json](./package.json) `scripts` or [tasks.json](./.vscode/tasks.json) — e.g. `npm run typecheck` (not `npx tsc`), `npm run lint` (not `npx oxlint`; `npm run lint:fix` rewrites files, so run it only when the user asks), `npm run format`/`npm run format:check` (not `npx oxfmt`), `npm run test`/`npm run test:coverage` or a specific `Test: <Area>` task (not `npx vitest`/`node node_modules/vitest/vitest.mjs` typed out by hand), `npm run test:bun` (not `bun test`). If a touched area has no matching script or task, say so and ask before improvising a raw invocation — do not silently fall back to `npx`.
- Keep tests deterministic and simple. Prefer small data sets and straightforward setup.
- Some tests are intentionally multi-step flows. State may persist across successive steps within a single test flow, but each test unit must remain isolated from other tests.
- For validation, run the relevant full test file or the matching suite/task for the touched area rather than assuming arbitrary isolated single-test execution is reliable.

## Documentation

- When behavior changes, update the relevant tests and documentation.

## Git Commits

- Do not manually add a `Signed-off-by:` trailer to commit messages. VS Code’s Git interface adds it through `git.alwaysSignOff`; when committing through a terminal, always use `git commit -s`.
- Never write a personal email address or any sensitive data into commit messages, trailers, or any generated text.

## Additional Agent Guidance

For task-specific guidance, read relevant files in [.agents/rules](./.agents/rules/):

- `.agents/rules/testing.instructions.md` for testing and validation expectations;
- `.agents/rules/matterbridge.instructions.md` for instruction about using matterbridge in a plugin;
- `.agents/rules/plugin-frontend.instructions.md` for guidance on plugin frontend SPAs and custom REST APIs;
- `.agents/rules/matterbridge-chip-tests.instructions.md` for guidance on the Matterbridge CHIP conformance test harness.

The following workflows are available as skills in [.agents/skills](./.agents/skills/), discovered automatically and invocable with `$<name>` (Codex), `@<name>` (Bionic / LM Studio) or `/<name>` (Claude Code, Copilot, Gemini / Antigravity):

- `$chip-tool` for pairing or unpairing Matterbridge, resetting the local CHIP Tool storage, and running commands or reading and writing attributes with CHIP Tool.
- `$matterjs-pr-workflow` for opening a PR against matter.js from the local fork when a change belongs upstream rather than in matterbridge.
- `$post-publish-check` for verifying the published Docker images after a release: Docker and mdns-reflector running, then each `docker:run:hub` script run in turn with its logs checked for warnings and errors.
- `$verify-agent-context` for verifying which coding agent is running and that it loaded the shared instructions, rules and skills from AGENTS.md and `.agents/`.
- `$verify-npm-alignment` for verifying that matterbridge and all the workspace packages published on npm are aligned on the `latest` and `dev` dist-tags.
- `$verify-server-endpoint-context` for verifying server message endpoint context, plugin forwarding order, and Matter 1.6.1 comments on validation and state updates.
- `$verify-version-alignment` for verifying package, Docker build, test utility helper, docs update JSON files, and Docker workflow tags match the expected root version.

## Matter Specification

These specifications are taken from the Connectivity Standards Alliance specification site (https://csa-iot.org/developer-resource/specifications-download-request/), one copy per Matter release.

- The full Matter 1.6.1 specifications are available locally under [~/GitHub/Matter/1.6.1/specs](../Matter/1.6.1/specs/). Treat them as the authoritative source when working on Matter behavior, revisions, qualities, device types, and cluster definitions.
  - Read and search the Markdown files (`Matter-1.6.1-<spec>.md`): UTF-8 text with the headings and tables of the spec, converted from the PDFs and cross-checked against the XML definitions.
  - For a figure (diagrams, device composition drawings), use the HTML files, since the Markdown has no images but keeps the captions (`Figure 2. Example of an Irrigation System`): find the caption in `Matter-1.6.1-<spec>.html`; the image is the `<img>` just before it, in the `Matter-1.6.1-<spec>_files/` folder (e.g. `image006.gif`).
  - The PDFs are the original documents the Markdown is converted from.
- The full Matter 1.6.0 specifications are available locally under [~/GitHub/Matter/1.6.0/specs](../Matter/1.6.0/specs/), with the same layout as 1.6.1: Markdown for reading and searching, HTML for the figures, PDF as the original. CSA names the files of this release `Matter-1.6-<spec>` (without `.0`). Use them for historical comparisons and delta analysis against Matter 1.6.1, but keep 1.6.1 as the authoritative source.
- The full Matter 1.5.1 specifications are available locally under [~/GitHub/Matter/1.5.1/specs](../Matter/1.5.1/specs/), with the same layout as 1.6.1: Markdown for reading and searching, HTML for the figures, PDF as the original. Use them for historical comparisons and delta analysis against Matter 1.6.1, but keep 1.6.1 as the authoritative source.
- The full Matter 1.5.0 specifications are available locally under [~/GitHub/Matter/1.5.0/specs](../Matter/1.5.0/specs/) as Markdown for reading and searching, and PDF as the original; there is no HTML, so no separate figures. CSA names the files of this release `Matter-1.5-<spec>` (without `.0`). Use them for historical comparisons and delta analysis against Matter 1.6.1, but keep 1.6.1 as the authoritative source.

## Matter XML Definitions

These XML files are taken from the [project-chip/connectedhomeip](https://github.com/project-chip/connectedhomeip) repository (`data_model/<version>`, e.g. [data_model/1.6.1](https://github.com/project-chip/connectedhomeip/tree/master/data_model/1.6.1)), one copy per Matter release.

- The Matter 1.6.1 XML cluster, device type and namespace definitions are available locally under [~/GitHub/Matter/1.6.1/xml](../Matter/1.6.1/xml/): clusters in [~/GitHub/Matter/1.6.1/xml/clusters](../Matter/1.6.1/xml/clusters/), device types in [~/GitHub/Matter/1.6.1/xml/device_types](../Matter/1.6.1/xml/device_types/), namespaces in [~/GitHub/Matter/1.6.1/xml/namespaces](../Matter/1.6.1/xml/namespaces/), plus the id maps [cluster_ids.json](../Matter/1.6.1/xml/cluster_ids.json) and [device_type_ids.json](../Matter/1.6.1/xml/device_type_ids.json). Treat those XML files as the authoritative machine-readable source, together with the 1.6.1 HTML specs.
- The Matter 1.6.0 XML definitions are available under [~/GitHub/Matter/1.6.0/xml](../Matter/1.6.0/xml/) with the same layout. Use them for historical comparisons and delta analysis against Matter 1.6.1, but keep 1.6.1 as the authoritative source.
- The Matter 1.5.1 XML definitions are available under [~/GitHub/Matter/1.5.1/xml](../Matter/1.5.1/xml/) with the same layout. Use them for historical comparisons and delta analysis against Matter 1.6.1, but keep 1.6.1 as the authoritative source.
- The Matter 1.5.0 XML definitions are available under [~/GitHub/Matter/1.5.0/xml](../Matter/1.5.0/xml/) with the same layout. Use them for historical comparisons and delta analysis against Matter 1.6.1, but keep 1.6.1 as the authoritative source.

## RFCs

The RFC texts are taken from the RFC Editor (https://www.rfc-editor.org/rfc/rfcNNNN.txt) and are available locally under [~/GitHub/Rfcs](../Rfcs/), shared by all the repositories. Treat them as the authoritative source for the networking and cryptography protocols listed below.

### mDNS and DNS-SD

- [RFC 6762 — Multicast DNS](../Rfcs/rfc6762.txt).
- [RFC 6763 — DNS-Based Service Discovery](../Rfcs/rfc6763.txt).

### UDP (`Dgram`, `Unicast`)

- [RFC 768 — User Datagram Protocol](../Rfcs/rfc768.txt).
- [RFC 8085 — UDP Usage Guidelines (BCP 145)](../Rfcs/rfc8085.txt): message size, fragmentation, rate limiting and multicast senders.

### TCP

- [RFC 9293 — Transmission Control Protocol (TCP)](../Rfcs/rfc9293.txt): the reference of Matter Core § 4.15; connection failures (§ 3.8.3), keep-alives (§ 3.8.4) and half-closed connections (§ 3.6.1).
- [RFC 1122 — Requirements for Internet Hosts — Communication Layers](../Rfcs/rfc1122.txt): § 4.2 TCP host requirements, including keep-alives (§ 4.2.3.6).
- [RFC 5482 — TCP User Timeout Option](../Rfcs/rfc5482.txt): the TCP User Timeout of Matter Core § 4.15.2.1.

### IPv4 multicast (`Multicast`)

- [RFC 1112 — Host Extensions for IP Multicasting](../Rfcs/rfc1112.txt): group membership, TTL and loopback.
- [RFC 2236 — IGMP Version 2](../Rfcs/rfc2236.txt) and [RFC 3376 — IGMP Version 3](../Rfcs/rfc3376.txt): handled by the kernel, useful to debug lost joins.
- [RFC 5771 — IANA Guidelines for IPv4 Multicast Address Assignments](../Rfcs/rfc5771.txt).

### IPv6 addressing and multicast

- [RFC 4291 — IP Version 6 Addressing Architecture](../Rfcs/rfc4291.txt): multicast scopes (e.g. `ff02::fb` is link-local).
- [RFC 4007 — IPv6 Scoped Address Architecture](../Rfcs/rfc4007.txt): the `%zone` index and the scope id of link-local addresses.
- [RFC 3810 — Multicast Listener Discovery Version 2 (MLDv2)](../Rfcs/rfc3810.txt): handled by the kernel, useful to debug lost joins.

### Socket API

- [RFC 3493 — Basic Socket Interface Extensions for IPv6](../Rfcs/rfc3493.txt): `IPV6_JOIN_GROUP`, `IPV6_MULTICAST_IF`, `IPV6_MULTICAST_HOPS` and `sin6_scope_id`, the base of the Node.js `dgram` IPv6 multicast options.
- [RFC 3678 — Socket Interface Extensions for Multicast Source Filters](../Rfcs/rfc3678.txt): source-specific membership.

### CoAP (`Coap`)

- [RFC 7252 — The Constrained Application Protocol (CoAP)](../Rfcs/rfc7252.txt).
- [RFC 7641 — Observing Resources in CoAP](../Rfcs/rfc7641.txt).
- [RFC 7959 — Block-Wise Transfers in the Constrained Application Protocol (CoAP)](../Rfcs/rfc7959.txt).
- [RFC 6690 — Constrained RESTful Environments (CoRE) Link Format](../Rfcs/rfc6690.txt): the `/.well-known/core` discovery format.
- [RFC 8132 — PATCH and FETCH Methods for the Constrained Application Protocol (CoAP)](../Rfcs/rfc8132.txt).
- [RFC 8323 — CoAP (Constrained Application Protocol) over TCP, TLS, and WebSockets](../Rfcs/rfc8323.txt).
- [RFC 7390 — Group Communication for the Constrained Application Protocol (CoAP)](../Rfcs/rfc7390.txt): Experimental, multicast requests.

### Cryptography and certificates

- [RFC 2986 — PKCS #10 Certification Request Syntax](../Rfcs/rfc2986.txt).
- [RFC 3610 — Counter with CBC-MAC (CCM)](../Rfcs/rfc3610.txt).
- [RFC 5280 — Internet X.509 Public Key Infrastructure Certificate and CRL Profile](../Rfcs/rfc5280.txt).
- [RFC 5758 — DSA and ECDSA with SHA-2 in X.509](../Rfcs/rfc5758.txt).
- [RFC 5869 — HMAC-based Extract-and-Expand Key Derivation Function (HKDF)](../Rfcs/rfc5869.txt).
