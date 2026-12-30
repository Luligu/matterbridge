# Matterbridge cameras

The camera device types (Camera, Floodlight Camera, Video Doorbell, Intercom, Audio Doorbell) stream their media over
WebRTC. Matterbridge uses [werift](https://github.com/shinyoshiaki/werift-webrtc) as the WebRTC stack and `ffmpeg` to
produce the media itself. This page explains how a session is established and what has to be true on your network for
it to work.

## Signalling and media take different paths

This is the single most important thing to understand, and the reason a camera can be perfectly commissioned and still
show no picture.

```
  SIGNALLING (Matter, TCP)                       MEDIA (WebRTC, UDP)

  Controller                                     Controller
      |  SDP offer                                   ^
      v                                              |
  WebRtcTransportProvider.ProvideOffer               |  ICE / DTLS / RTP
      |                                              |  flows DIRECTLY
      v                                              |
  Matterbridge (werift)  -- SDP answer -->       Matterbridge (werift)
```

- The **controller** creates the `RTCPeerConnection` and the SDP offer. Matterbridge has no control over it.
- **Matter carries only the signalling** — the offer and the answer. It is a courier and nothing more.
- The **media never travels over Matter.** Once the SDP exchange is done, the controller and werift talk to each other
  directly over UDP.

So Matter working proves nothing about whether media will work. They are separate network problems.

### What is at the other end

The remote WebRTC peer is whatever the controller runs on, and that is usually **not** a browser:

- **Apple Home, Google Home, Alexa, SmartThings, Home Assistant** — the peer is the hub, phone or app itself. There is
  no browser anywhere in the picture.
- **The matter.js server** (OHF Matter Server) is the exception: it ships a **browser UI**, so there the peer is the
  browser (Edge, Chrome, Firefox, Safari) on whatever machine has the page open — which may be a completely different
  machine from the matter.js server.

This matters when you are working out what has to reach what. With a hub controller you need Matterbridge reachable
from the hub; with the matter.js browser UI you need it reachable from the machine running the browser, and the
matter.js server's own address is irrelevant to the media path.

## What has to be true

ICE has to find one candidate pair where each side can reach the other. Each side offers the addresses it knows about,
and they probe every combination. If no pair is mutually routable, the connection stalls forever in `checking`.

On a flat home network this is invisible, because it always succeeds. Matterbridge is on the LAN, the controller is on
the same LAN, and the pair `192.168.1.x <-> 192.168.1.y` works on the first try.

It stops being invisible when Matterbridge runs somewhere the peer cannot reach directly:

- Matterbridge in a **Docker bridge network**, peer on the host or elsewhere on the LAN. Matterbridge only knows its
  private address (e.g. `172.18.0.5`), which nothing outside the bridge can route to.
- Matterbridge in a **dev container or VM**, peer on the host OS.
- Peer and Matterbridge on **different subnets**, or separated by client isolation on a guest/managed Wi-Fi.

In all of these the SDP exchange succeeds, both sides think a session started, and no packet ever arrives.

## Browser peers hide their address

To protect privacy, browsers replace their real LAN address in ICE host candidates with a random `<uuid>.local` mDNS
name, for example:

```
candidate:2844074272 1 udp 2113937151 dacfb37f-7d92-4462-9c7c-3d430ca8ca94.local 62365 typ host
```

werift resolves that name with a real multicast DNS query. Docker Desktop (macOS and Windows) runs containers inside a
VM and does not forward multicast between the container network and the host, so the query never reaches the browser
and each candidate times out after 5 seconds (`ICE_CANDIDATE_APPLY_TIMEOUT_MS` in `webRtcTransportProviderServer.ts`):

```
failed ICE candidate 1/8 for session 0 after 5002ms with Error: ... timed out applying an ICE candidate after 5000ms
```

Candidates are applied concurrently and `provideIceCandidates` answers the controller without waiting for them, so these
timeouts only add log noise. What matters is which direction can still work:

- **The browser sends its real address**: Matterbridge reaches the browser through the Docker outbound NAT, the replies
  come back the same way, and the session connects without any configuration. Tested with Firefox and Docker Desktop on
  macOS: `Selected ICE candidate pair: local=172.30.1.5:41366 (host/udp) remote=192.168.1.141:56668 (host/UDP)`.
- **The browser hides its address**: only the browser-to-Matterbridge direction is left, so Matterbridge has to
  advertise a candidate the browser can reach — see [Making Matterbridge reachable](#making-matterbridge-reachable).
  werift then learns the browser's real address from its incoming connectivity checks (peer-reflexive candidate).

The obfuscation can be turned off in some browsers only:

| Browser                  | Hides the address by default | How to disable it                                                                                                                                                |
| ------------------------ | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome (macOS, Windows)  | Yes                          | `chrome://flags/#enable-webrtc-hide-local-ips-with-mdns` → **Anonymize local IPs exposed by WebRTC** = **Disabled**, then relaunch                               |
| Edge (macOS, Windows)    | Yes                          | `edge://flags/#enable-webrtc-hide-local-ips-with-mdns` → **Anonymize local IPs exposed by WebRTC** = **Disabled**, then relaunch                                 |
| Firefox (macOS, Windows) | Yes (since Firefox 74)       | `about:config` → `media.peerconnection.ice.obfuscate_host_addresses` = `false`, or add the site to `media.peerconnection.ice.obfuscate_host_addresses.blocklist` |
| Safari (macOS)           | Yes                          | No setting in current Safari: the old Develop → WebRTC → **Disable ICE Candidate Restrictions** item and the mDNS feature flag have been removed                 |

Notes:

- The browsers keep the real address for a page that was granted camera or microphone access with `getUserMedia()`. A
  camera viewer only receives media and never asks for the camera, so allowing camera/microphone for the site in the
  browser settings does not help.
- Firefox can also advertise only an IPv6 link-local address (`fe80::…`) when the page is not a secure context (plain
  `http://` from a host other than `localhost`), even with the obfuscation disabled. Serve the page over HTTPS or open
  it via `localhost`. Check `window.isSecureContext` in the devtools, or the gathered candidates in `about:webrtc`.
  Chrome and Edge were not affected under the same conditions.

The ICE variables below work with every browser and its default settings, so they are the recommended setup for a
container; disabling the obfuscation only removes the timeout warnings.

## Reading the log

Set the log level to debug. Every session logs a diagnostics snapshot every 10 seconds.

Working:

```
Selected ICE candidate pair: local=... remote=...
- iceConnectionState=connected
- dtlsTransportStates=[connected]
- outboundRtp[video:packetsSent=620, audio:packetsSent=970] (totalPacketsSent Δ+823)
```

No routable candidate pair — the network problem described above:

```
- iceConnectionState=checking          <- never leaves "checking"
- dtlsTransportStates=[new]            <- DTLS never starts
- nominatedPair(packetsSent=0, packetsReceived=0)
- outboundRtp[video:packetsSent=0, audio:packetsSent=0]
```

Connected, but no media — this is not a network problem, it is a missing encoder:

```
Cannot inject video stream: missing dependency ffmpeg
- iceConnectionState=connected
- outboundRtp[video:packetsSent=0, audio:packetsSent=0]
```

Also worth checking the gathered candidates. If every `Gathered local ICE candidate` line shows an address the peer
cannot reach, that is the whole problem:

```
Gathered local ICE candidate: candidate:... 172.18.0.5 51001 typ host
```

## Making Matterbridge reachable

Two environment variables let a session advertise a candidate a remote peer can actually route to. Both are optional
and both fall back to werift's defaults, so a flat home network needs neither.

| Variable                          | Example          | Purpose                                                                                                                                                                                            |
| --------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MATTERBRIDGE_ICE_PORT_RANGE`     | `51000-51010`    | Pins ICE to a fixed local UDP range instead of an ephemeral port, so a container runtime can publish it. Ignored if malformed, out of range, or if min is not lower than max.                      |
| `MATTERBRIDGE_ICE_HOST_ADDRESSES` | `172.27.167.141` | Comma-separated extra addresses advertised as ICE host candidates. Use the address the peer reaches your host on. Advertised only, never bound, so an address that does not exist locally is fine. |

For Docker, pin the range, publish it as UDP, and advertise the host address:

```yaml
environment:
  MATTERBRIDGE_ICE_PORT_RANGE: '51000-51010'
  MATTERBRIDGE_ICE_HOST_ADDRESSES: '192.168.1.50' # the Docker host, as the peer sees it
ports:
  - '51000-51010:51000-51010/udp'
```

The published port range and `MATTERBRIDGE_ICE_PORT_RANGE` must always match. Each session opens one UDP socket per
gathered address (every local interface plus each advertised address) and each takes its own port of the range, e.g.
`192.168.1.50:51000`, `172.30.1.2:51001` and an IPv6 address on `51002`. Size the range for that many ports per
concurrent stream. If the Docker host gets a new LAN address, update
`MATTERBRIDGE_ICE_HOST_ADDRESSES` and recreate the container.

In a dev container (`.devcontainer/*/devcontainer.json`), add the two variables to `containerEnv` and
`"--publish", "51000-51010:51000-51010/udp"` to `runArgs`, then rebuild the container: published ports cannot be added
to a running container. The address can default to the host and be overridden from the host environment with
`"${localEnv:MATTERBRIDGE_ICE_HOST_ADDRESSES:192.168.1.50}"`.

When the variables are active, every session logs them, and the advertised candidates include the host address on a
port of the range:

```
ICE overrides: portRange=51000-51010 additionalHostAddresses=192.168.1.50
Gathered local ICE candidate: candidate:... 192.168.1.50 51000 typ host
```

Do not be surprised if the selected pair shows a `prflx` (peer-reflexive) remote candidate on an address the peer
never advertised. Docker's UDP proxy rewrites the source address, ICE discovers the rewritten one during its
connectivity checks, and uses it. That is normal and the connection is fine.

Running the container with `--network=host` also solves it, and needs no variables at all — but it drops the container
off any user-defined Docker network, so containers that reached each other by name (Home Assistant, a matter.js server)
no longer can. Prefer the variables when that matters.

### Docker Desktop: kernel networking for UDP

Docker Desktop on macOS has an option to use kernel networking for UDP (`KernelForUDP` in its settings). With it
enabled, UDP packets arriving on a published port were seen inside the container with an unrelated public source
address, so werift's replies never reached the peer and ICE stayed in `checking` even with the variables above.

Disable it in Docker Desktop → **Settings** → **Resources** → **Network**, apply and restart Docker Desktop. Incoming
packets then show the Docker network gateway as source (for example `172.30.1.1`) and the replies are delivered.

To check the UDP path on its own, run a small UDP echo on a free port of the range inside the container, send a datagram
from the host to `<host address>:<port>`, and verify that the reply comes back.

### Firewalls

The pinned UDP range has to be open inbound on the host. A blocked range looks exactly like having no routable
candidate: connectivity checks leave, nothing comes back, and ICE sits in `checking`.

Firewalls matter more here than they first appear, because ICE succeeds as soon as **either** side can reach the other.
On a permissive network the Matterbridge-to-peer direction often works on its own, and no configuration is needed at
all. Tighten the firewall and that direction disappears, leaving only peer-to-Matterbridge — which is precisely the
direction that needs a reachable advertised candidate.

That is why an unchanged setup can stream perfectly on one network and stall forever on another.

**Do not rule out a firewall just because everything else works.** A stateful firewall does not block "UDP" — it blocks
traffic that arrives _unsolicited_, and permits anything that matches a flow the host itself opened. Almost everything
Matterbridge does is outbound-initiated: STUN lookups, Matter commissioning, npm, the frontend on port 8283. All of
them keep working perfectly while unsolicited inbound is blocked outright.

A successful STUN lookup is the most misleading of these. It proves the host can reach the internet and receive the
reply on the flow it just opened. It says nothing at all about whether the remote peer can reach the host. The same
packet is treated differently depending on who is at the far end:

```
STUN request     host --> [firewall routes it out] --> STUN server     outbound, state created  -> reply allowed
ICE check in     peer --> [firewall IS the destination] --> local app  unsolicited inbound      -> dropped
```

So if media stalls in `checking` while every other feature is healthy, that pattern is evidence _for_ a firewall, not
against one.

### Windows network profile

On Windows this is usually the **network profile**. A **Private** network allows inbound connections from local
subnets; a **Public** one blocks them. Open and guest Wi-Fi — hotels, cafés, offices, managed or shared-building
networks — is classified Public. Recent WSL releases also apply Windows Firewall policy to WSL traffic, so this reaches
containers running inside WSL, not just processes on Windows itself.

```powershell
Get-NetConnectionProfile | Select-Object InterfaceAlias, NetworkCategory
```

Do **not** reclassify an untrusted network as Private to work around this. That exposes the machine's inbound services
to everyone else on the network, which on shared or open Wi-Fi is a genuine risk. Set the two ICE variables instead:
they rely only on the outbound direction, which stays allowed under Public.

## Camera feature defaults

Pass these options directly to `Camera` or under `cameraOptions` for the camera child of `VideoDoorbell`
or `FloodlightCamera`. Enabling a Camera AV Stream Management feature exposes its controls, not an active setting.

| Option                  | Default               | Initial state                                                                                                                           |
| ----------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `privacy`               | `true`                | `Privacy` (PRIV): both writable soft privacy controls are off.                                                                          |
| `watermark`             | `false`               | `Watermark` (WMARK) is omitted. When `true`, `WatermarkEnabled` is false on default streams.                                            |
| `osd`                   | `false`               | `OnScreenDisplay` (OSD) is omitted. When `true`, `OSDEnabled` is false on default streams.                                              |
| `nightVision`           | `false`               | `NightVision` (NV) is omitted. When `true`, `NightVisionUsesInfrared` is `true` and `NightVision` / `NightVisionIllum` start at `Auto`. |
| `storage`               | `false`               | `LocalStorage` (STOR) is omitted. When `true`, `LocalVideoRecordingEnabled` and `LocalSnapshotRecordingEnabled` start as `true`.        |
| `imageControl`          | `false`               | When enabled, `ImageRotation` starts at 0° and both `ImageFlipHorizontal` and `ImageFlipVertical` start as `false`.                     |
| `hardPrivacyModeOn`     | `undefined`           | The read-only `HardPrivacyModeOn` attribute is absent.                                                                                  |
| `statusLightEnabled`    | `true`                | The status light is enabled (`StatusLightEnabled`).                                                                                     |
| `statusLightBrightness` | `ThreeLevelAuto.Auto` | The status light brightness is `Auto` (`StatusLightBrightness`).                                                                        |

Set `privacy` to `false` to omit it. Set `watermark` or `osd` to `true` only if the plugin draws that overlay itself.

**Camera (1601)** and **Camera PTZ (16011)** set `imageControl: true` in both normal and CHIP test runs.
Endpoint 1601 also sets `nightVision: true`, `storage: true` and `hardPrivacyModeOn: false`.
The simulated privacy switch starts off. The CHIP test app pipe can toggle it.

Set `ptz: true` to enable pan, tilt and zoom. Each omitted axis in `mptzPosition` uses its own default.
For example, `mptzPosition: { pan: 10 }` starts at 10° pan, 0° tilt and 1× zoom.
Omitting `mptzPosition` or passing `{}` starts at 0° pan, 0° tilt and 1× zoom.

## Watermark and on-screen display

Both features are off by default. With `watermark: true` or `osd: true`, controllers can request overlays when allocating video and snapshot streams. `VideoStreamModify` changes
only the supplied settings. `SnapshotStreamModify` returns `INVALID_COMMAND` if both `WatermarkEnabled`
and `OSDEnabled` are omitted. A valid request for a software-encoded snapshot returns `DYNAMIC_CONSTRAINT_ERROR`.
Matterbridge stores the requested settings but does not draw a watermark or text on the media.

## Privacy controls

Both soft controls retain their values across restarts. The physical switch is independent of `PRIV`:
even with `privacy: false`, passing `hardPrivacyModeOn: false` or `true` exposes the switch in that state.
Controllers can read it, but only the plugin reports changes from the hardware.

```ts
import { Camera } from 'matterbridge/devices/camera';
import { CameraAvStreamManagement } from 'matterbridge/matter/clusters';

const camera = new Camera('Front door', 'CAM-01', { hardPrivacyModeOn: false });

// After registration, report a change from the physical switch.
await camera.setAttribute(CameraAvStreamManagement, 'hardPrivacyModeOn', true);
```

| Attribute set to true              | Active WebRTC sessions         | New sessions blocked   | Snapshots |
| ---------------------------------- | ------------------------------ | ---------------------- | --------- |
| `SoftRecordingPrivacyModeEnabled`  | End Recording and Analysis     | Recording and Analysis | Allowed   |
| `SoftLivestreamPrivacyModeEnabled` | End LiveView                   | LiveView               | Blocked   |
| `HardPrivacyModeOn`                | Pause outgoing audio and video | All usages             | Blocked   |

The controls apply together. Turning the switch off resumes only sessions that are still open. Soft privacy
ends affected sessions with `End(PrivacyMode)` and releases their stream references. A controller must start
a new session after clearing the corresponding soft control. Privacy blocks new `SolicitOffer` and
`ProvideOffer` sessions and captures of allocated snapshot streams with `INVALID_IN_STATE`.
The plugin remains responsible for the physical switch and the camera hardware. Matterbridge pauses media
delivery to WebRTC peers while keeping the transport and capture processes open.

See Matter 1.6.1 Application Cluster § 11.2.7.20, § 11.2.7.21, § 11.2.7.22, § 11.2.8.13.3, § 11.5.6.1.10 and § 11.5.6.3.12.

## Stream resolution and stream allocation

In Matter a controller chooses the stream resolution and bitrate when it allocates a video stream with
`CameraAvStreamManagement.VideoStreamAllocate` (`MinResolution`/`MaxResolution`, `MinBitRate`/`MaxBitRate`).
`SolicitOffer`/`ProvideOffer` carry no resolution: they only reference allocated streams (`VideoStreams`). A snapshot is
different: `CaptureSnapshot` carries its own `RequestedResolution`.

For each WebRTC session, Matterbridge resolves the video resolution in this order:

1. A fixed `weriftOfferOptions.videoResolution` set by the plugin, one of the supported resolutions below, is the
   maximum. The camera advertises only the supported resolutions that fit it (sensor size and
   `RateDistortionTradeOffPoints`), so a controller cannot expect a larger video. Explicit capabilities set by the plugin win.
2. Up to that maximum, or up to 1920x1080 with `auto` or no setting, Matterbridge selects the largest supported mode advertised for the allocated stream's
   codec. Both dimensions must fall within the stream's bounds and the mode's minimum bitrate must fit the stream's
   maximum bitrate (Matter 1.6.1 Application Cluster § 11.2.6.8, § 11.2.6.11). For example, with the default camera,
   a stream up to 1280x960 capped at 500 kbps uses 1280x720. The 1280x960 mode requires at least 700 kbps.
   An incompatible persisted allocation fails with `DYNAMIC_CONSTRAINT_ERROR` before a new session is created.
3. When no allocation is available, the session defaults to 640x360. A fixed setting is then used as is.
   An unsupported fixed setting counts as 640x360 and logs a warning.

The supported resolutions:

| 16:9        | 4:3        |
| ----------- | ---------- |
| `1920x1080` | `1280x960` |
| `1280x720`  | `640x480`  |
| `640x360`   | `320x240`  |

It applies to every video source (`test`, `webcam` and `rtsp`). The `test` pattern is generated at that size and
`webcam` captures at it, so the webcam must offer that mode. An `rtsp` camera streams at its own size and is scaled to
fit, keeping its aspect ratio, with black bars filling the rest: a 16:9 camera at a 4:3 resolution is letterboxed, not
stretched. The plugin's `videoBitrate` sets the target in kbps (default 1000). For automatic resolution selection,
Matterbridge keeps that target within the allocated bitrate range and the selected mode's minimum bitrate.

Snapshots use the `RequestedResolution` of `CaptureSnapshot` and preserve the source aspect ratio with padding.
Odd dimensions use full chroma before padding to keep the exact image size. If the JPEG exceeds 64000 bytes at
the lowest quality, the fallback caps the width at 640 pixels and scales the requested height proportionally.
`CaptureSnapshotResponse.Resolution` reports the output dimensions on both passes (§ 11.2.8.14.3).

The default cameras (Camera, VideoDoorbell and FloodlightCamera) advertise one H.264 `RateDistortionTradeOffPoints`
entry per supported resolution, largest first, and one `SnapshotCapabilities` entry per supported resolution. The order
matters for the CHIP AVSM tests: they allocate from `MinViewportResolution` to the sensor size with the first entry's
`MinBitRate`, so the first entry must lie in that range.

Camera, VideoDoorbell and FloodlightCamera default to a 320x240 `MinViewportResolution`. This is the minimum
sensor crop for digital zoom (Matter 1.6.1 Application Cluster § 11.2.7.5). The matter.js server dashboard also
uses it to filter the live resolution menu, so all six default modes are available. Plugins can override
`minViewportResolution` independently of the encoded video resolutions. Digital PTZ uses a fixed allocation's
aspect ratio or, for a range, the original source viewport's aspect ratio when zooming back out.

At startup Matterbridge allocates a default video, audio and snapshot stream (id 0) for a camera that has none, because
some controllers never allocate streams. The video stream uses the codec of the mode with the most pixels.
Its width and height bounds are calculated independently across that codec's modes (320x240 to 1920x1080 by
default). The snapshot stream spans the advertised `SnapshotCapabilities`. The allocated streams are persisted, so they are restored at the next start: a
stream allocated by an older version keeps its old range until it is deallocated.

The WebRTC sessions using a stream are not persisted, so at startup Matterbridge resets the `ReferenceCount` of every
restored stream to 0, as the spec requires (Matter 1.6.1 § 11.2.6.11.13 for video, § 11.2.6.12.8 for audio and
§ 11.2.6.13.7 for snapshot). Without this reset, a count saved while sessions were still open would last through
the restart, and the controller could never deallocate that stream (`INVALID_IN_STATE`). This happens even when
`MATTERBRIDGE_SKIP_AUTO_ALLOCATE_CAMERA_AV_STREAM_MANAGEMENT=1` skips the default allocation.

A controller that does not allocate its own stream ends up on the default stream 0 in one of two ways:

- It references stream 0 in `ProvideOffer`/`SolicitOffer` without allocating it (the matter.js server did in 1.4.0, see
  below).
- It sends no stream fields at all (Home Assistant, SmartThings). Unless `MATTERBRIDGE_STRICT_WEBRTCTRANSPORT=1`,
  Matterbridge then reuses an allocated stream with the same stream usage, or the first allocated one. It allocates a new
  one, with the same range as the default stream 0, only when none exists.

Stream selection follows the endpoint's Camera AV Stream Management features. Cameras can select video and audio.
`Intercom` and `AudioDoorbell` select audio only. Both enforce hard privacy and keep the audio stream in use until
the last session releases it. An explicit request for an unsupported stream type fails with `INVALID_IN_STATE`.
When the remote SDP offers both media types, the answer marks any unselected media section inactive.

For video streams, the plugin `videoResolution` setting decides what happens next:

| Plugin `videoResolution` | Default stream 0 present (normal)                             | No allocated stream (`MATTERBRIDGE_SKIP_AUTO_ALLOCATE_CAMERA_AV_STREAM_MANAGEMENT=1` and nothing persisted)                                 |
| ------------------------ | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `auto`                   | The largest supported resolution fitting stream 0 (1920x1080) | Stream 0 referenced but missing: `640x360`. No stream fields: a new stream is allocated up to the largest supported resolution (1920x1080). |
| A supported resolution   | That resolution                                               | Stream 0 referenced but missing: that resolution. No stream fields: a new stream is allocated up to that resolution.                        |

The video always follows the allocated stream, which is the controller's own stream only if the controller really
allocated one and references it. A fixed resolution is the maximum, so a controller that asks for less gets less, and one
that accepts only larger sizes is refused with `DYNAMIC_CONSTRAINT_ERROR`. After a change of `videoResolution`, the
restart replaces the saved default stream and drops the saved streams the camera can no longer serve.

Matter itself does not require any specific resolution; a camera advertises its own. The matter.js server dashboard
lists the `RateDistortionTradeOffPoints` sizes plus common sizes, from `MinViewportResolution` up to the sensor size.

With the matter.js server dashboard (OHF Matter Server 1.6.2), the live view sends the picked size as the maximum
resolution. The default stream 0 goes up to 1920x1080 at 60 fps, which exceeds what a browser normally offers, so the
server frees it when no session uses it and allocates a stream for the request. With `auto` the video then follows the
picked size; the dashboard's own "Auto" gives at most 1280x720. The server also frees its stream when the live view
ends, so no video stream is left until a controller needs one or Matterbridge restarts. If the stream cannot be freed,
the server may use another one or fail. A fixed `videoResolution` limits the sizes offered. Older versions (1.4.0)
reused stream 0 for every choice, so `auto` always gave 1920x1080. The snapshot quality choice is separate: it goes in
the `RequestedResolution` of `CaptureSnapshot`.

Two environment variables control this behavior, mainly for testing:

| Variable                                                      | Value | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MATTERBRIDGE_SKIP_AUTO_ALLOCATE_CAMERA_AV_STREAM_MANAGEMENT` | `1`   | Skips the default stream allocation at startup. Streams already persisted are still restored, so to start without a video stream the persisted `allocatedVideoStreams` entry must be removed from the storage (or deallocated by the controller).                                                                                                                                                                                                                       |
| `MATTERBRIDGE_STRICT_WEBRTCTRANSPORT`                         | `1`   | Strict spec conformance for `SolicitOffer`/`ProvideOffer`, for the CHIP WebRTC Transport Provider tests (`TC_WEBRTCP_2_*`): a request without stream fields is rejected with `InvalidCommand`, and a stream id that is not allocated is rejected (`InvalidInState` when none is allocated, `DynamicConstraintError` for an unknown id). By default these requests are accepted with automatic stream selection, for compatibility with controllers that never allocate. |

Do not set `MATTERBRIDGE_STRICT_WEBRTCTRANSPORT` with controllers that send no stream fields (Home Assistant,
SmartThings) or reference a stream that is not allocated: their offers would be rejected.

## Test video source

The `test` video source streams an ffmpeg synthetic moving test pattern (`testsrc`), so a camera can be validated end to
end without a real capture device; the `test` audio source (`audioSource: test`) adds a 440 Hz test tone. The video
follows `videoResolution` and `videoBitrate` like the other sources.

Its frame rate defaults to 30 fps and can be changed with `MATTERBRIDGE_TEST_VIDEO_FPS` (an integer from 1 to 60; an
invalid value is ignored with a warning). The encoder sends a keyframe every 2 seconds (`-g` = 2 × fps), so the stream
starts and recovers from packet loss at the same pace at any frame rate. The `webcam` source captures at 30 fps and the
`rtsp` source keeps the camera frame rate; both send a keyframe every 20 frames.

The `webcam` source also forces a constant 30 fps output (`-fps_mode cfr -r 30`) on every platform. macOS avfoundation
reports no usable frame rate (only its 1/1000000 time base), so without it ffmpeg treats the output as 1,000,000 fps,
logs `frame duplication too large, skipping`, and the encoder ignores the bitrate cap: a 1000 kbps webcam was measured at
about 7 Mbps and the browser showed a gray picture. Windows dshow and Linux v4l2 report 30 fps and stay at the configured
bitrate either way; the option keeps them safe from drivers that do not.

The debug log shows the values in use:

```
Test pattern params: resolution=1920x1080, fps=30, description="synthetic moving test pattern (1920x1080, 30fps)", bitrateKbps=1000
```

## ffmpeg

`ffmpeg` is searched on `PATH`, then in `/usr/bin`, `/bin` and `/usr/local/bin`, and on Windows in the winget
(`%LOCALAPPDATA%\Microsoft\WinGet\Packages`) and `%ProgramFiles%` / `%ProgramFiles(x86)%` install folders. It is
resolved **once, on first use**, and the result is kept for the life of the process: if you install it by hand while
Matterbridge is running, restart Matterbridge before trying again. Installing it with the plugin's install action
(`installFfmpeg()`) resolves it again without a restart. Without it a session negotiates and connects
normally and then sends no RTP, logging `Cannot inject video stream: missing dependency ffmpeg`. A rebuilt container
starts from its image, so an ffmpeg installed by hand in the previous container is gone.

## Sessions ended by the camera

Some controllers (SmartThings, for example) close the live view without sending `EndSession`. The camera then ends the
session itself, as Matter 1.6.1 Application Cluster § 11.4.3.1 requires: it closes the peer connection and its ffmpeg
processes, removes the session from `CurrentSessions`, releases its references on the allocated streams and invokes
`End` on the controller's WebRtcTransportRequestor. This happens when:

| Event                                                                    | `End` reason    |
| ------------------------------------------------------------------------ | --------------- |
| [Soft privacy](#privacy-controls) is enabled for the session's usage     | `PrivacyMode`   |
| The controller closes the DTLS transport                                 | `UserHangup`    |
| A DTLS transport fails                                                   | `ICEFailed`     |
| ICE fails on an established session and stays down for 5 seconds         | `MediaTimeout`  |
| The offer/answer exchange is not completed within 30 seconds             | `InviteTimeout` |
| The offer/answer exchange completed, but no connection within 30 seconds | `ICEFailed`     |

The 30 seconds start with the camera's SDP offer or answer. A session that never leaves `checking` (see
[Reading the log](#reading-the-log)) is therefore closed after 30 seconds. The log shows
`Closing session N: ...` from the session, then
`released self-closed webRTC session N (<cause>, end reason <reason>)` from the camera endpoint.

Once connected, a session can lose its media path while DTLS stays open. The camera ignores transient ICE
`disconnected` events. When ICE reaches `failed`, the camera keeps the connection open for 5 seconds to allow
an ICE restart. If ICE returns to `connected` or `completed`, streaming can continue. Otherwise the camera ends
the session with `MediaTimeout` and releases its streams (Matter 1.6.1 Application Cluster § 11.5.6.7.3).
An `EndSession` or DTLS teardown cancels the recovery timer.

A controller that hangs up properly often closes its connection first and sends `EndSession` a few milliseconds later.
So when the controller closes the DTLS transport, the camera closes the peer connection and its ffmpeg processes at once,
but keeps the session in `CurrentSessions` for a grace period of 5 seconds. An `EndSession` received in that time ends
the session as usual and nothing else happens. The camera releases the session and sends `End` only if the grace period
passes without one. If the controller answers our `End` with `NOT_FOUND`, it had already dropped the session.
The camera logs this at info level.

## Closing sessions on plugin shutdown

Each camera endpoint owns its WebRTC sessions. A session stays open, with its peer connection and its ffmpeg processes,
until the controller ends it or the camera ends it (see [Sessions ended by the camera](#sessions-ended-by-the-camera)).
Matterbridge does not close them when a plugin shuts down or restarts, so a plugin closes
its own sessions in `onShutdown` with `closeWebRtcSessions` from `matterbridge/devices/camera`. Call it before
`super.onShutdown()`, which clears the registered devices, so `getDevices()` would return nothing after it:

```typescript
override async onShutdown(reason?: string): Promise<void> {
  for (const device of this.getDevices()) await closeWebRtcSessions(device);
  await super.onShutdown(reason);
}
```

It closes the sessions of the device and of its child endpoints (the camera child of a Floodlight Camera or a Video
Doorbell), and skips devices without the WebRtcTransportProvider cluster. Sessions of other plugins are not touched.

## Environment variables

All the environment variables of the Matterbridge camera and WebRTC implementation:

| Variable                                                      | Default            | Section                                                                             | Effect                                                                                   |
| ------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `MATTERBRIDGE_ICE_PORT_RANGE`                                 | random port        | [Making Matterbridge reachable](#making-matterbridge-reachable)                     | Fixed UDP port range for ICE, e.g. `51000-51010`, to publish from a container.           |
| `MATTERBRIDGE_ICE_HOST_ADDRESSES`                             | none               | [Making Matterbridge reachable](#making-matterbridge-reachable)                     | Extra ICE host candidate addresses, e.g. the Docker host address.                        |
| `MATTERBRIDGE_TEST_VIDEO_FPS`                                 | `30`               | [Test video source](#test-video-source)                                             | Frame rate of the `test` video source, 1 to 60.                                          |
| `MATTERBRIDGE_SKIP_AUTO_ALLOCATE_CAMERA_AV_STREAM_MANAGEMENT` | unset (allocate)   | [Stream resolution and stream allocation](#stream-resolution-and-stream-allocation) | `1` skips the default video, audio and snapshot stream allocation at startup.            |
| `MATTERBRIDGE_STRICT_WEBRTCTRANSPORT`                         | unset (compatible) | [Stream resolution and stream allocation](#stream-resolution-and-stream-allocation) | `1` enables strict spec conformance for `SolicitOffer`/`ProvideOffer` (CHIP tests only). |

## Diagnosing from scratch

1. Is `ffmpeg` on `PATH`? If not, install it and restart Matterbridge.
2. Does the log reach `iceConnectionState=connected`? If not, it is a routing problem — go to step 3. If yes and
   `packetsSent` stays 0, it is ffmpeg.
3. Look at the `Gathered local ICE candidate` lines. Can the peer's machine reach any of those addresses? Try to ping
   one from it. Remember the peer is the hub or app running the controller, or the machine with the matter.js browser
   UI open — not necessarily the matter.js server itself.
4. If not, set `MATTERBRIDGE_ICE_PORT_RANGE` and `MATTERBRIDGE_ICE_HOST_ADDRESSES`, publish the range as UDP, and
   restart. Check that the log shows the `ICE overrides` line.
5. Still stuck in `checking` with a correct-looking candidate? A firewall is dropping the range. On Windows, check the
   network profile first — Public blocks the inbound direction that a permissive network let through. On Docker Desktop
   for macOS, disable kernel networking for UDP.
6. Every remote candidate fails with `timed out applying an ICE candidate`? The peer is a browser hiding its address
   behind `.local` names: harmless once step 4 is done, or disable the obfuscation in the browser.
