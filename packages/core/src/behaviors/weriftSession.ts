/**
 * @file packages/core/src/behaviors/weriftSession.ts
 * @description This file contains the WeriftWebRtcSession class, wrapping a werift RTCPeerConnection.
 * @author Luca Liguori
 * @contributor Ludovic BOUÉ
 * @created 2026-07-14
 * @version 1.3.0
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

import type { ChildProcess } from 'node:child_process';

import { fireAndForget, getErrorMessage, getFreePort } from '@matterbridge/utils';
import { AnsiLogger, LogLevel, MAGENTA, TimestampFormat } from 'node-ansi-logger';
import type { MediaStreamTrack, RTCDtlsTransport, RTCIceCandidatePairStats, RTCOutboundRtpStreamStats, RTCRtpSender } from 'werift';
import { RTCPeerConnection, RTCRtpCodecParameters, useH264, useOPUS, usePCMU, useVP8 } from 'werift';
import { navigator } from 'werift/nonstandard';

import { protectPrototype } from '../protectPrototypes.js';
import { hasFfmpeg, runFfmpeg } from './ffmpeg.js';

type VideoSource = 'none' | 'test' | 'webcam' | 'rtsp';

type AudioSource = 'none' | 'test' | 'microphone' | 'rtsp';

/**
 * Media kinds to negotiate when creating a real WebRTC offer for a WebRtcTransportProvider session.
 */
export interface WeriftOfferOptions {
  /**
   * Whether to send video in a local offer or answer.
   * Overridden per request with the client's requested video streams.
   */
  offerVideo: boolean;
  /**
   * Whether to send audio in a local offer or answer.
   * Overridden per request with the client's requested audio streams.
   */
  offerAudio: boolean;
  /**
   * Video source: no injected track (`none`), a synthetic
   * pattern (`test`), a local capture device (`webcam`), or an RTSP stream (`rtsp`). Use `none` to disable source injection.
   * The CameraAvStreamManagement CaptureSnapshot command captures its JPEG from this same source unless the cluster has its own
   * `snapshotSource`; with `none` and no `snapshotSource`, CaptureSnapshot fails.
   */
  videoSource: VideoSource;
  /**
   * Webcam device identifier or RTSP URL.
   * Webcam identifiers are a device path on Linux, an avfoundation index on macOS, or a dshow name on Windows.
   * A missing device for webcam or RTSP capture is a configuration error: no video track is injected.
   */
  videoSourceDevice?: string;
  /**
   * Capture resolution for this session: 1920x1080, 1280x720 or 640x360 (16:9), or 1280x960, 640x480 or 320x240
   * (4:3). When unset, `auto`, or unsupported, the resolution falls back to 640x360.
   * On a camera a fixed value is the maximum: it limits what the camera advertises, and a smaller allocated stream gets a smaller video.
   * Applies to the synthetic test pattern, webcam and RTSP sources.
   */
  videoResolution?: string;
  /**
   * Target video encoder bitrate in kbps.
   * Must be a finite positive number. The default is 1000 kbps.
   */
  videoBitrate?: number;
  /**
   * Audio source: no injected track (`none`), a synthetic
   * tone (`test`), a local capture device (`microphone`), or an RTSP stream (`rtsp`). Use `none` to disable source injection.
   */
  audioSource: AudioSource;
  /**
   * Microphone device identifier or RTSP URL.
   * Microphone identifiers are an ALSA device on Linux, an avfoundation index on macOS, or a dshow name on Windows.
   * A missing device for microphone or RTSP capture is a configuration error: no audio track is injected.
   */
  audioSourceDevice?: string;
}

/**
 * Per-session overrides applied on top of a session's stored {@link WeriftOfferOptions}, so values that are only known
 * per request (e.g. which media kinds the client actually asked for) can be supplied at
 * {@link WeriftWebRtcSession.createOffer} / {@link WeriftWebRtcSession.createAnswer} time instead of at construction.
 */
export type WeriftOfferOverrides = Partial<WeriftOfferOptions>;

/** An ICE server requested by the client for a session: the fields of the Matter ICEServerStruct used by werift. */
export interface WeriftIceServer {
  /** The `stun:`, `stuns:`, `turn:` or `turns:` URLs of the server. */
  urls: readonly string[];
  /** The username, required by werift for a TURN server. */
  username?: string;
  /** The credential, required by werift for a TURN server. */
  credential?: string;
}

/**
 * Why a {@link WeriftWebRtcSession} closed itself, without an EndSession or a closeAllSessions from the provider:
 * - `dtlsClosed`: a DTLS transport reached `closed` on its own (the peer tore the connection down, e.g. a controller
 *   that closes its view without sending EndSession).
 * - `dtlsFailed`: a DTLS transport reached `failed` on its own.
 * - `iceFailed`: an established session lost ICE connectivity and did not recover within the grace period.
 * - `answerTimeout`: the offer/answer exchange did not complete within the connect timeout (e.g. a solicited Offer
 *   that was never answered with ProvideAnswer).
 * - `connectTimeout`: the offer/answer exchange completed but the peer connection never reached `connected` within
 *   the connect timeout (e.g. ICE stuck in `checking`).
 */
export type WeriftSessionCloseReason = 'dtlsClosed' | 'dtlsFailed' | 'iceFailed' | 'answerTimeout' | 'connectTimeout';

/** Optional lifecycle hooks of a {@link WeriftWebRtcSession}. */
export interface WeriftSessionHooks {
  /**
   * Called once when the session closes itself (see {@link WeriftSessionCloseReason}), so the owner can release
   * whatever it holds for the session. Called right after the close has started, except for `dtlsClosed`, which is
   * notified only after {@link dtlsCloseGraceMs}. Not called for a close() made by the owner, including one made
   * within that grace period (e.g. on the EndSession a controller sends right after closing its own connection).
   */
  onSelfClose?: (session: WeriftWebRtcSession, reason: WeriftSessionCloseReason) => void;
  /**
   * Milliseconds to wait, after a `dtlsClosed` self-close, before calling {@link onSelfClose}. The peer connection
   * closes at once; only the notification waits, leaving a controller that hangs up properly the time to send its
   * own EndSession. Defaults to {@link WeriftWebRtcSession.DEFAULT_DTLS_CLOSE_GRACE_MS}.
   */
  dtlsCloseGraceMs?: number;
  /**
   * Milliseconds to allow an established session to recover from ICE failure before closing it.
   * Defaults to {@link WeriftWebRtcSession.DEFAULT_ICE_FAILURE_GRACE_MS}.
   */
  iceFailureGraceMs?: number;
  /**
   * Milliseconds, counted from the first local description (createOffer or createAnswer), within which the peer
   * connection must reach `connected`; otherwise the session closes itself. Defaults to
   * {@link WeriftWebRtcSession.DEFAULT_CONNECT_TIMEOUT_MS}.
   */
  connectTimeoutMs?: number;
  /**
   * Milliseconds to wait for the ICE servers requested by the client before sending the local description without them.
   * Defaults to {@link WeriftWebRtcSession.DEFAULT_ICE_GATHERING_TIMEOUT_MS}.
   */
  iceGatheringTimeoutMs?: number;
}

/**
 * Wraps a werift RTCPeerConnection for a single WebRtcTransportProvider session (see
 * MatterbridgeWebRtcTransportProviderServer in ../behaviors/webRtcTransportProviderServer.ts), so the session's SDP
 * offer/answer and ICE candidates are handled by a real WebRTC peer connection instead of being just recorded.
 *
 * In addition to SDP/ICE negotiation, this session can inject a video source using werift/nonstandard + ffmpeg so an
 * end-to-end media path can be validated without a real camera capture pipeline. The source is a synthetic moving
 * test pattern when `options.videoSource=test`, a local webcam capture device when the source is
 * `webcam`, a real RTSP camera stream when the source is `rtsp`, or no injected track when the source is unset or
 * `none`. options.videoSourceDevice identifies the webcam device (e.g. /dev/video0 on Linux, an
 * avfoundation index on macOS, or a dshow device name on Windows) for `webcam`, or the RTSP url (e.g.
 * rtsp://user:password@host:554/path) for `rtsp`. The video resolution of every source defaults to 640x360 and can be
 * set to any of {@link WeriftWebRtcSession.SUPPORTED_VIDEO_RESOLUTIONS} with options.videoResolution.
 *
 * Similarly, the audio track can inject a synthetic test tone (e.g. for an Intercom's "Listen" live view) when
 * `options.audioSource=test`, capture from a local microphone when the source is `microphone`, or pull
 * the audio from a real RTSP camera stream when the source is `rtsp`; unset or `none` negotiates the audio
 * transceiver without attaching a track. options.audioSourceDevice identifies the microphone device
 * (e.g. a hw:X,Y ALSA device on Linux, an avfoundation audio index on macOS, or a dshow device name on Windows) for
 * `microphone`, or the RTSP url for `rtsp`.
 *
 * A `webcam`/`rtsp`/`microphone` source whose device is missing, or whose capture isn't supported on this platform,
 * is a configuration error: that track is simply not injected (logged as an error). The synthetic test pattern and
 * test tone are never substituted for a real capture device, so a misconfigured camera is obvious instead of
 * silently looking like a working one.
 */
export class WeriftWebRtcSession {
  /**
   * Every live session, so the process `exit` handler below can kill any ffmpeg processes still running if the host
   * process exits without every session's close() being called (e.g. Matterbridge being killed rather than shut
   * down gracefully).
   */
  private static readonly activeSessions = new Set<WeriftWebRtcSession>();

  private static exitHandlerRegistered = false;

  /** The underlying werift peer connection for this session. */
  readonly peerConnection: RTCPeerConnection;

  /** The logger for this session. */
  private readonly log: AnsiLogger;

  /** The WebRtcTransportProvider session identifier this instance backs. */
  private readonly webRtcSessionId: number;

  /** Media negotiation and source options for this session, updated by {@link applyOptionOverrides}. */
  private readonly options: WeriftOfferOptions;

  /** Detached senders keep their negotiated transports and discard queued media during hard privacy. */
  private pausedTracks?: Map<RTCRtpSender, MediaStreamTrack>;

  private testVideoGenerator?: ChildProcess;

  private testVideoUdpDisposer?: () => void;

  private testVideoAttached = false;

  private testAudioGenerator?: ChildProcess;

  private testAudioUdpDisposer?: () => void;

  private testAudioAttached = false;

  /**
   * Periodic diagnostics timer started in the constructor and cleared in {@link close}; see
   * {@link logDiagnosticsSnapshot}.
   */
  private diagnosticsInterval?: NodeJS.Timeout;

  /** How often {@link logDiagnosticsSnapshot} runs while a session is alive. */
  private static readonly DIAGNOSTICS_INTERVAL_MS = 10_000;

  /** The default of {@link WeriftSessionHooks.connectTimeoutMs}. */
  static readonly DEFAULT_CONNECT_TIMEOUT_MS = 30_000;

  /** The default of {@link WeriftSessionHooks.dtlsCloseGraceMs}. */
  static readonly DEFAULT_DTLS_CLOSE_GRACE_MS = 5_000;

  /** The default of {@link WeriftSessionHooks.iceFailureGraceMs}. */
  static readonly DEFAULT_ICE_FAILURE_GRACE_MS = 5_000;

  /** The default of {@link WeriftSessionHooks.iceGatheringTimeoutMs}. */
  static readonly DEFAULT_ICE_GATHERING_TIMEOUT_MS = 3_000;

  /** How often {@link waitForIceServers} checks the gathered candidates. */
  private static readonly ICE_GATHERING_POLL_MS = 20;

  /**
   * The local candidate types expected from the ICE servers requested by the client, or undefined when it requested none.
   * See {@link configureIce} and {@link waitForIceServers}.
   */
  private expectedIceCandidateTypes?: ('srflx' | 'relay')[];

  /** Pending close after an established ICE connection fails. Cancelled on recovery or close. */
  private iceFailureTimeout?: NodeJS.Timeout;

  /** Pending `dtlsClosed` notification armed by {@link selfClose}, cancelled by a later close() from the owner. */
  private dtlsCloseNotification?: NodeJS.Timeout;

  /** The lifecycle hooks given to the constructor. */
  private readonly hooks: WeriftSessionHooks;

  /**
   * Connect timer armed by {@link armConnectTimeout} with the first local description, and cleared once the peer
   * connection reaches `connected` or the session closes.
   */
  private connectTimeout?: NodeJS.Timeout;

  /** Set once the peer connection has reached `connected`, so a later renegotiation does not arm the connect timer again. */
  private connected = false;

  /**
   * The nominated candidate-pair and outbound-rtp packet counters from the previous {@link logDiagnosticsSnapshot}
   * tick, so it can report deltas (packets actually moved since the last tick) instead of only cumulative totals.
   */
  private lastDiagnosticsCounters?: { candidatePairPacketsSent: number; candidatePairPacketsReceived: number; outboundRtpPacketsSent: number };

  /**
   * DTLS transports already covered by {@link logDtlsTransportStateChanges}'s onStateChange subscription, so a
   * transport already listened to is not subscribed twice if that method runs again (e.g. an ICE restart).
   */
  private readonly dtlsTransportsWithStateLogging = new Set<RTCDtlsTransport>();

  /**
   * The local ICE candidates gathered so far, in the order werift discovered them.
   *
   * {@link createOffer} / {@link createAnswer} gather every candidate into the SDP they return (see the comments
   * there), so this list is already complete by the time that SDP is sent, unless an ICE server requested by the client
   * answers later than {@link waitForIceServers} waits. It is kept so the provider can also
   * trickle the same candidates to the peer's WebRtcTransportRequestor via ICECandidates, which Matter 1.6.1
   * Matter 1.6.1 Application Cluster § 11.4.3.2 expects the camera to send — see {@link localIceCandidates}.
   *
   * Matter 1.6.1 Application Cluster § 11.4.5.4.1 requires sdpMid/sdpMLineIndex to travel as named struct fields rather than being
   * serialized into the candidate string, so all three are kept separately here. werift leaves either undefined when
   * the candidate has no such association; the Matter struct spells that case as null.
   */
  private readonly gatheredIceCandidates: { candidate: string; sdpMid: string | null; sdpmLineIndex: number | null }[] = [];

  /**
   * Remote ICE candidates received before the remote description, from the first one without sdpMid and sdpMLineIndex
   * onwards, in order. See {@link addIceCandidate}.
   */
  private readonly heldIceCandidates: { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null }[] = [];

  /**
   * The fixed local UDP port range ICE binds its candidates to, from the `MATTERBRIDGE_ICE_PORT_RANGE` environment
   * variable in `min-max` form (e.g. `50000-50010`). Left unset, werift picks an ephemeral port per session, which a
   * container runtime cannot publish ahead of time; pinning the range lets a deployment publish exactly those UDP
   * ports so a peer outside the container network can reach them. werift rejects a range whose bounds are equal.
   *
   * @returns {[number, number] | undefined} The parsed port range, or undefined when unset or malformed.
   */
  private static parseIcePortRange(): [number, number] | undefined {
    const raw = process.env.MATTERBRIDGE_ICE_PORT_RANGE?.trim();
    if (!raw) return undefined;
    const match = /^(\d{1,5})-(\d{1,5})$/.exec(raw);
    if (!match) return undefined;
    const min = Number(match[1]);
    const max = Number(match[2]);
    if (min < 1024 || max > 65_535 || min >= max) return undefined;
    return [min, max];
  }

  /**
   * Extra local addresses advertised as ICE host candidates, from the comma-separated
   * `MATTERBRIDGE_ICE_HOST_ADDRESSES` environment variable. A container on a bridge network only knows its private
   * address, which a peer outside that network cannot route to; advertising the host address that forwards the
   * published ICE ports gives such a peer a candidate it can actually reach.
   *
   * @returns {string[] | undefined} The parsed addresses, or undefined when unset or empty.
   */
  private static parseIceAdditionalHostAddresses(): string[] | undefined {
    const addresses =
      process.env.MATTERBRIDGE_ICE_HOST_ADDRESSES?.split(',')
        .map((address) => address.trim())
        .filter((address) => address.length > 0) ?? [];
    return addresses.length > 0 ? addresses : undefined;
  }

  /**
   * Creates a new werift RTCPeerConnection configured with the codecs this session can negotiate and inject.
   *
   * @param {number} webRtcSessionId - The WebRtcTransportProvider session identifier this instance backs, used as this session's log name.
   * @param {WeriftOfferOptions} options - The media negotiation and source options to store for this session.
   * @param {WeriftSessionHooks} [hooks] - Optional lifecycle hooks: the self-close notification and the connect timeout.
   */
  constructor(webRtcSessionId: number, options: WeriftOfferOptions, hooks: WeriftSessionHooks = {}) {
    this.webRtcSessionId = webRtcSessionId;
    this.hooks = hooks;
    // Cloned so the per-session overrides applied by applyOptionOverrides never write back into the caller's object,
    // which is the endpoint's (immutable outside a transaction) behavior state.
    this.options = { ...options };
    const icePortRange = WeriftWebRtcSession.parseIcePortRange();
    const iceAdditionalHostAddresses = WeriftWebRtcSession.parseIceAdditionalHostAddresses();
    this.peerConnection = new RTCPeerConnection({ codecs: { audio: [useOPUS(), usePCMU()], video: [useH264(), useVP8()] }, icePortRange, iceAdditionalHostAddresses });
    this.log = new AnsiLogger({ logName: `WebRTC session ${webRtcSessionId}`, logLevel: LogLevel.DEBUG, logNameColor: MAGENTA, logTimestampFormat: TimestampFormat.TIME_MILLIS });
    if (icePortRange || iceAdditionalHostAddresses) {
      this.log.debug(
        `ICE overrides: portRange=${icePortRange ? `${icePortRange[0]}-${icePortRange[1]}` : 'default'} additionalHostAddresses=${iceAdditionalHostAddresses?.join(', ') ?? 'none'}`,
      );
    }
    // Log when local ICE candidate discovery starts or completes.
    this.peerConnection.iceGatheringStateChange.subscribe((state) => {
      this.log.info(`ICE gathering state: ${state}`);
    });
    // Log each discovered local candidate, or the end-of-candidates signal.
    this.peerConnection.onIceCandidate.subscribe((candidate) => {
      this.log.debug(candidate ? `Gathered local ICE candidate: ${candidate.candidate}` : 'ICE candidate gathering completed');
      if (candidate) {
        this.gatheredIceCandidates.push({ candidate: candidate.candidate, sdpMid: candidate.sdpMid ?? null, sdpmLineIndex: candidate.sdpMLineIndex ?? null });
      }
    });
    // Log progress while ICE tests candidate pairs and establishes connectivity.
    this.peerConnection.iceConnectionStateChange.subscribe((state) => {
      this.log.info(`ICE connection state: ${state}`);
      // Consent can expire while DTLS stays connected. A transient 'disconnected' can still recover on its own.
      if (state === 'failed' && this.connected && !this.closing && !this.iceFailureTimeout) {
        const graceMs = this.hooks.iceFailureGraceMs ?? WeriftWebRtcSession.DEFAULT_ICE_FAILURE_GRACE_MS;
        this.log.debug(`Waiting ${graceMs}ms for ICE to recover on session ${this.webRtcSessionId}`);
        this.iceFailureTimeout = setTimeout(() => {
          this.log.info(`Closing session ${this.webRtcSessionId}: ICE did not recover within ${graceMs}ms`);
          this.selfClose('iceFailed');
        }, graceMs).unref();
      }
      if (state === 'connected' || state === 'completed') {
        clearTimeout(this.iceFailureTimeout);
        this.iceFailureTimeout = undefined;
        for (const transport of this.peerConnection.iceTransports) {
          const pair = transport.connection.nominated;
          if (!pair) continue;
          const local = pair.localCandidate;
          const remote = pair.remoteCandidate;
          // Log the nominated local-to-remote route that carries WebRTC traffic.
          this.log.info(
            `Selected ICE candidate pair: local=${local.host}:${local.port} (${local.type}/${local.transport}) ` +
              `remote=${remote.host}:${remote.port} (${remote.type}/${remote.transport})`,
          );
        }
      }
    });
    // Log the aggregate peer connection state, including ICE and secure transports.
    this.peerConnection.connectionStateChange.subscribe((state) => {
      this.log.info(`Peer connection state: ${state}`);
      // connectionState, not iceConnectionState: werift can report a spurious early `completed` ICE state before any
      // candidate pair was checked, while connectionState reaches `connected` only once ICE and DTLS are both up.
      if (state === 'connected') {
        this.connected = true;
        clearTimeout(this.connectTimeout);
        this.connectTimeout = undefined;
      }
    });
    this.log.debug(`Created RTCPeerConnection with codecs: audio=[OPUS, PCMU], video=[H264, VP8] for session ${webRtcSessionId}`);

    // Unref'd: the diagnostics timer only logs and must not keep the process alive on its own.
    this.diagnosticsInterval = setInterval(() => void this.logDiagnosticsSnapshot(), WeriftWebRtcSession.DIAGNOSTICS_INTERVAL_MS).unref();

    WeriftWebRtcSession.activeSessions.add(this);
    if (!WeriftWebRtcSession.exitHandlerRegistered) {
      WeriftWebRtcSession.exitHandlerRegistered = true;
      process.on('exit', () => {
        for (const session of WeriftWebRtcSession.activeSessions) {
          if (!session.testVideoGenerator && !session.testAudioGenerator) continue;
          session.log.info('Process exiting: killing leftover ffmpeg processes for this session');
          session.testVideoGenerator?.kill('SIGTERM');
          session.testAudioGenerator?.kill('SIGTERM');
        }
      });
    }
  }

  /**
   * The local ICE candidates gathered for this session, shaped as Matter ICECandidateStruct fields.
   *
   * @returns {{ candidate: string; sdpMid: string | null; sdpmLineIndex: number | null }[]} A copy of the gathered
   * candidates, empty until ICE gathering has produced any.
   */
  get localIceCandidates(): { candidate: string; sdpMid: string | null; sdpmLineIndex: number | null }[] {
    return [...this.gatheredIceCandidates];
  }

  /**
   * Builds a short, log-friendly summary of an SDP body (length and negotiated media kinds).
   *
   * @param {string} sdp - The SDP body to summarize.
   * @returns {string} A summary string such as `length=1234 media=[video,audio]`.
   */
  private summarizeSdp(sdp: string): string {
    const mediaKinds = sdp
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.startsWith('m='))
      .map((line) => line.slice(2).split(' ')[0]);
    return `length=${sdp.length} media=[${mediaKinds.join(',')}]`;
  }

  /**
   * Allocates an ephemeral local UDP port for ffmpeg to send the injected video track's RTP stream to.
   * The probe binds `0.0.0.0`, the address werift's `getUdpMedia` binds the port on, so a port in use on any
   * interface is not returned.
   *
   * @returns {Promise<number>} The allocated port number, free on all interfaces.
   */
  private async getFreeUdpPort(): Promise<number> {
    const port = await getFreePort('udp4', '0.0.0.0');
    this.log.debug(`Allocated free UDP port ${port}`);
    return port;
  }

  /**
   * Finds the first VP8 or H264 codec negotiated on any video transceiver, i.e. a codec ffmpeg can encode to for
   * the injected test/webcam video track.
   *
   * @returns {RTCRtpCodecParameters | undefined} The preferred codec, or `undefined` if no video transceiver
   * negotiated VP8 or H264.
   */
  private getPreferredInjectableVideoCodec(): RTCRtpCodecParameters | undefined {
    for (const transceiver of this.peerConnection.getTransceivers()) {
      if (transceiver.kind !== 'video') continue;
      const preferredCodec = transceiver.codecs.find((codec) => {
        const mimeType = codec.mimeType.toLowerCase();
        return mimeType === 'video/vp8' || mimeType === 'video/h264';
      });
      if (preferredCodec) {
        this.log.debug(`Preferred injectable video codec: ${preferredCodec.mimeType}`);
        return preferredCodec;
      }
    }
    this.log.debug('No preferred injectable video codec (VP8/H264) negotiated on any video transceiver');
    return undefined;
  }

  /**
   * Finds the first Opus codec negotiated on any audio transceiver, i.e. a codec ffmpeg can encode to for the
   * injected audio track.
   *
   * @returns {RTCRtpCodecParameters | undefined} The preferred codec, or `undefined` if no audio transceiver
   * negotiated Opus.
   */
  private getPreferredInjectableAudioCodec(): RTCRtpCodecParameters | undefined {
    for (const transceiver of this.peerConnection.getTransceivers()) {
      if (transceiver.kind !== 'audio') continue;
      const preferredCodec = transceiver.codecs.find((codec) => codec.mimeType.toLowerCase() === 'audio/opus');
      if (preferredCodec) {
        this.log.debug(`Preferred injectable audio codec: ${preferredCodec.mimeType}`);
        return preferredCodec;
      }
    }
    this.log.debug('No preferred injectable audio codec (Opus) negotiated on any audio transceiver');
    return undefined;
  }

  /**
   * Capture/output resolutions supported via options.videoResolution, largest first: 16:9 (1920x1080, 1280x720,
   * 640x360) and 4:3 (1280x960, 640x480, 320x240). Any other value falls back to {@link DEFAULT_VIDEO_RESOLUTION}.
   */
  static readonly SUPPORTED_VIDEO_RESOLUTIONS: readonly string[] = ['1920x1080', '1280x960', '1280x720', '640x480', '640x360', '320x240'];

  /** Resolution used when options.videoResolution is unset, `auto`, or not one of {@link SUPPORTED_VIDEO_RESOLUTIONS}. */
  static readonly DEFAULT_VIDEO_RESOLUTION = '640x360';

  /**
   * Default target encoder bitrate (kbps), used as the fallback when
   * options.videoBitrate is unset or invalid. Without an explicit -b:v, ffmpeg falls back to a generic
   * ~200kbps default that is far too low even at 640x480 and produces heavy blocking artifacts.
   */
  static readonly DEFAULT_BITRATE_KBPS = 1000;

  /** Default frame rate of the synthetic test pattern, overridable with `MATTERBRIDGE_TEST_VIDEO_FPS`. */
  private static readonly DEFAULT_TEST_VIDEO_FPS = 30;

  /** Highest frame rate accepted from `MATTERBRIDGE_TEST_VIDEO_FPS`. */
  private static readonly MAX_TEST_VIDEO_FPS = 60;

  /**
   * The largest video RTP packet in bytes ffmpeg may send (its default is 1472). It leaves room for the SRTP, TURN and
   * UDP/IP overhead below a 1500 byte MTU: larger packets get fragmented, and fragments are often lost on mobile networks.
   */
  private static readonly MAX_VIDEO_RTP_PACKET_SIZE = 1200;

  /**
   * Resolves the frame rate of the synthetic test pattern from the `MATTERBRIDGE_TEST_VIDEO_FPS` environment
   * variable, an integer from 1 to {@link MAX_TEST_VIDEO_FPS}. Falls back to {@link DEFAULT_TEST_VIDEO_FPS} when
   * unset, and with a warning when the value is not a valid integer in range.
   *
   * @returns {number} The test pattern frame rate in frames per second.
   */
  private getTestVideoFps(): number {
    const raw = process.env.MATTERBRIDGE_TEST_VIDEO_FPS?.trim();
    if (!raw) return WeriftWebRtcSession.DEFAULT_TEST_VIDEO_FPS;
    const fps = Number(raw);
    if (!/^\d+$/.test(raw) || fps < 1 || fps > WeriftWebRtcSession.MAX_TEST_VIDEO_FPS) {
      this.log.warn(
        `Invalid MATTERBRIDGE_TEST_VIDEO_FPS "${raw}" (supported: 1-${WeriftWebRtcSession.MAX_TEST_VIDEO_FPS}); falling back to ${WeriftWebRtcSession.DEFAULT_TEST_VIDEO_FPS}`,
      );
      return WeriftWebRtcSession.DEFAULT_TEST_VIDEO_FPS;
    }
    return fps;
  }

  /**
   * Resolves the configured encoder bitrate (kbps) from options.videoBitrate, applied regardless of the
   * capture resolution; falls back to {@link DEFAULT_BITRATE_KBPS} (with a warning) if unset or not a positive
   * number.
   *
   * @returns {number} The target encoder bitrate in kbps.
   */
  private getConfiguredVideoBitrate(): number {
    const configured = this.options.videoBitrate;
    if (configured === undefined) return WeriftWebRtcSession.DEFAULT_BITRATE_KBPS;
    const bitrateKbps = configured;
    if (!Number.isFinite(bitrateKbps) || bitrateKbps <= 0) {
      this.log.warn(`Invalid options.videoBitrate "${configured}"; falling back to ${WeriftWebRtcSession.DEFAULT_BITRATE_KBPS}kbps`);
      return WeriftWebRtcSession.DEFAULT_BITRATE_KBPS;
    }
    return bitrateKbps;
  }

  /**
   * Resolves the capture/output resolution to use. When options.videoResolution names a supported fixed
   * resolution, that value is used. Unset, `auto`, or unsupported values fall back to {@link DEFAULT_VIDEO_RESOLUTION}.
   *
   * @returns {string} The resolution to use, e.g. "1280x720".
   */
  private getConfiguredVideoResolution(): string {
    const defaultResolution = WeriftWebRtcSession.DEFAULT_VIDEO_RESOLUTION;
    const configured = this.options.videoResolution;

    if (configured && configured !== 'auto') {
      if (WeriftWebRtcSession.SUPPORTED_VIDEO_RESOLUTIONS.includes(configured)) {
        this.log.debug(`Using configured options.videoResolution ${configured}`);
        return configured;
      }
      this.log.warn(
        `Unsupported options.videoResolution "${configured}" (supported: ${WeriftWebRtcSession.SUPPORTED_VIDEO_RESOLUTIONS.join(', ')}, auto); falling back to ${defaultResolution}`,
      );
      return defaultResolution;
    }

    return defaultResolution;
  }

  /**
   * Resolves the configured injected video source.
   *
   * @returns {VideoSource} `none` by default, or the configured `test`/`webcam`/`rtsp` source.
   */
  private getConfiguredVideoSource(): VideoSource {
    const source = this.options.videoSource?.trim().toLowerCase() ?? 'none';
    switch (source) {
      case 'none':
      case 'test':
      case 'webcam':
      case 'rtsp':
        return source;
      default:
        this.log.warn(`Unsupported options.videoSource "${source}" (supported: test, webcam, rtsp, none); falling back to none`);
        return 'none';
    }
  }

  /**
   * Resolves the ffmpeg input arguments and a human-readable description for the configured video source.
   *
   * Uses the synthetic moving test pattern for `test`, or options.videoSourceDevice for `webcam`/`rtsp`
   * (the RTSP url for `rtsp`); yields no source (logging an error) if the device/url is missing or webcam capture
   * isn't supported on this platform, so a misconfigured camera is never silently replaced by the test pattern. The output resolution is resolved via
   * {@link getConfiguredVideoResolution}: a fixed options.videoResolution (one of
   * {@link SUPPORTED_VIDEO_RESOLUTIONS}) is used, while `auto` (or unset) falls back to {@link DEFAULT_VIDEO_RESOLUTION}.
   * For `test` this sets the size of the generated pattern; for `webcam` it selects the capture resolution directly;
   * for `rtsp` the camera streams at its own native resolution and is scaled to fit the resolved resolution keeping
   * its aspect ratio, then padded with black bars to the exact size (e.g. a 16:9 camera at 640x480 is letterboxed
   * instead of stretched). The encoder bitrate defaults to {@link DEFAULT_BITRATE_KBPS} and can be overridden with
   * options.videoBitrate, regardless of resolution and source. The test pattern frame rate comes from
   * {@link getTestVideoFps}, with a keyframe every 2 seconds (`-g` = 2 × fps); the other sources keep a keyframe
   * every 20 frames.
   *
   * @param {'test' | 'webcam' | 'rtsp'} videoSource - The configured video source after `none` has been handled by the caller.
   * @returns {{ args: string[]; description: string; bitrateKbps: number; keyFrameInterval: number } | undefined} The ffmpeg input arguments, a description of the source for logging, the target encoder bitrate and the keyframe interval in frames; `undefined` when the configured source is unusable and no track should be injected.
   */
  private buildFfmpegVideoInputArgs(videoSource: 'test' | 'webcam' | 'rtsp'): { args: string[]; description: string; bitrateKbps: number; keyFrameInterval: number } | undefined {
    if (videoSource === 'test') {
      const resolution = this.getConfiguredVideoResolution();
      const bitrateKbps = this.getConfiguredVideoBitrate();
      const fps = this.getTestVideoFps();
      const description = `synthetic moving test pattern (${resolution}, ${fps}fps)`;
      this.log.debug(`Test pattern params: resolution=${resolution}, fps=${fps}, description="${description}", bitrateKbps=${bitrateKbps}`);
      return { args: ['-re', '-f', 'lavfi', '-i', `testsrc=size=${resolution}:rate=${fps}`], description, bitrateKbps, keyFrameInterval: fps * 2 };
    }

    const device = this.options.videoSourceDevice;
    if (!device) {
      this.log.error(`options.videoSource=${videoSource} requires options.videoSourceDevice to be set; not injecting a video track`);
      return undefined;
    }

    const resolution = this.getConfiguredVideoResolution();
    const bitrateKbps = this.getConfiguredVideoBitrate();

    if (videoSource === 'rtsp') {
      const description = `RTSP camera (${device}, ${resolution})`;
      this.log.debug(`RTSP capture params: url=${device}, resolution=${resolution}, description="${description}", bitrateKbps=${bitrateKbps}`);
      const [width, height] = resolution.split('x');
      const filter = `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`;
      return { args: ['-rtsp_transport', 'tcp', '-i', device, '-vf', filter], description, bitrateKbps, keyFrameInterval: 20 };
    }

    const description = `local webcam (${device}, ${resolution})`;
    this.log.debug(`Webcam capture params: device=${device}, resolution=${resolution}, description="${description}", bitrateKbps=${bitrateKbps}`);
    switch (process.platform) {
      case 'linux':
        return {
          args: ['-f', 'v4l2', '-video_size', resolution, '-framerate', '30', '-i', device, '-fps_mode', 'cfr', '-r', '30'],
          description,
          bitrateKbps,
          keyFrameInterval: 20,
        };
      case 'darwin':
        return {
          args: ['-f', 'avfoundation', '-video_size', resolution, '-framerate', '30', '-i', device, '-fps_mode', 'cfr', '-r', '30'],
          description,
          bitrateKbps,
          keyFrameInterval: 20,
        };
      case 'win32':
        return {
          args: ['-f', 'dshow', '-video_size', resolution, '-framerate', '30', '-i', `video=${device}`, '-fps_mode', 'cfr', '-r', '30'],
          description,
          bitrateKbps,
          keyFrameInterval: 20,
        };
      default:
        this.log.error(`Webcam capture via ffmpeg is not supported on platform "${process.platform}"; not injecting a video track`);
        return undefined;
    }
  }

  /**
   * Forwards an injected track's ffmpeg process stderr into this session's log.
   *
   * The generators are spawned with `-loglevel error`, so ffmpeg only writes here when something actually goes
   * wrong (an unavailable capture device, an unreachable RTSP url, a missing encoder). Without this the stream
   * would sit unread in the child's pipe: the process exits, the track carries no media, and nothing explains why,
   * since the `error` event only covers failures to spawn at all. Logged at debug, so it costs nothing until the
   * log level is raised to diagnose exactly that case.
   *
   * @param {ChildProcess} generator - The spawned ffmpeg process.
   * @param {'video' | 'audio'} kind - The injected track kind, used to label the log line.
   * @returns {void}
   */
  private logFfmpegStderr(generator: ChildProcess, kind: 'video' | 'audio'): void {
    generator.stderr?.on('data', (chunk: Buffer) => {
      const message = chunk.toString().trim();
      if (message) this.log.debug(`Ffmpeg ${kind} generator: ${message}`);
    });
  }

  /**
   * Warns when an injected track's ffmpeg process exits while its track is still attached. A generator streams until
   * the session stops it (see {@link cleanupTestVideoArtifacts} and {@link cleanupTestAudioArtifacts}), so exiting on
   * its own (an RTSP camera dropping the stream, a capture device unplugged, an encoder failure) leaves the track
   * without media. The exit of a generator the session stopped is not reported here: it is no longer the attached one.
   *
   * @param {ChildProcess} generator - The spawned ffmpeg process.
   * @param {'video' | 'audio'} kind - The injected track kind, used to find the attached generator and label the log line.
   * @returns {void}
   */
  private watchGeneratorExit(generator: ChildProcess, kind: 'video' | 'audio'): void {
    generator.once('exit', (code: number | null, signal: NodeJS.Signals | null) => {
      const attached = kind === 'video' ? this.testVideoGenerator : this.testAudioGenerator;
      if (attached !== generator) return;
      this.log.warn(`Ffmpeg ${kind} generator exited unexpectedly with ${signal ? `signal ${signal}` : `code ${code}`}: the ${kind} track carries no more media`);
    });
  }

  /**
   * Pause outgoing audio and video without ending the session (Matter 1.6.1 Application Cluster § 11.2.7.22).
   * Werift's track.enabled flag does not gate RTP. Detaching also discards queued packets and retransmissions.
   *
   * @param {boolean} paused - Whether the physical privacy switch is on.
   * @returns {Promise<void>} Resolves when all previously detached tracks have been restored on resume.
   */
  async setMediaPaused(paused: boolean): Promise<void> {
    if (paused) {
      this.pausedTracks ??= new Map();
      for (const sender of this.peerConnection.getSenders()) {
        if (!sender.track) continue;
        this.pausedTracks.set(sender, sender.track);
        sender.detachTrack();
      }
    } else if (this.pausedTracks) {
      const tracks = this.pausedTracks;
      this.pausedTracks = undefined;
      await Promise.all([...tracks].map(async ([sender, track]) => sender.replaceTrack(track)));
    }
  }

  /**
   * Keep tracks added during renegotiation paused while the switch is on.
   *
   * @param {MediaStreamTrack} track - The new audio or video source.
   */
  private attachTrack(track: MediaStreamTrack): void {
    const sender = this.peerConnection.addTrack(track);
    if (this.pausedTracks) {
      this.pausedTracks.set(sender, track);
      sender.detachTrack();
    }
  }

  /**
   * Attaches an injected video track (test pattern, webcam, or RTSP camera, per {@link buildFfmpegVideoInputArgs}) to the peer
   * connection by spawning ffmpeg to encode into it over a local UDP/RTP loop, unless one is already attached, the
   * configured source is `none`, or ffmpeg can't be resolved. Failures are logged and swallowed rather than thrown,
   * since the offer/answer exchange should still proceed without video.
   *
   * @param {RTCRtpCodecParameters} [codec] - The negotiated codec to encode into, from {@link getPreferredInjectableVideoCodec}; defaults to VP8.
   * @returns {Promise<void>} Resolves once the attach attempt (successful or not) has completed.
   */
  private async generateVideoTrack(codec?: RTCRtpCodecParameters): Promise<void> {
    if (this.testVideoAttached) return;
    const videoSource = this.getConfiguredVideoSource();
    if (videoSource === 'none') {
      this.log.debug('Video injection disabled by options.videoSource=none');
      return;
    }

    const videoInput = this.buildFfmpegVideoInputArgs(videoSource);
    if (!videoInput) return;
    this.log.debug(`Attempting to attach ${videoInput.description} video track at ${videoInput.bitrateKbps}kbps`);

    if (!hasFfmpeg()) {
      this.log.warn('Cannot inject video stream: missing dependency ffmpeg');
      return;
    }

    const selectedMimeType = (codec?.mimeType ?? 'video/vp8').toLowerCase();
    const selectedPayloadType = codec?.payloadType ?? 120;
    try {
      const udpPort = await this.getFreeUdpPort();
      const { track, disposer } = navigator.mediaDevices.getUdpMedia({
        port: udpPort,
        codec: new RTCRtpCodecParameters({ mimeType: selectedMimeType, clockRate: 90000, payloadType: selectedPayloadType }),
      });
      this.attachTrack(track);

      const bitrate = `${videoInput.bitrateKbps}k`;
      const keyFrameInterval = String(videoInput.keyFrameInterval);
      const encoderArgs =
        selectedMimeType === 'video/h264'
          ? [
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-tune',
              'zerolatency',
              '-pix_fmt',
              'yuv420p',
              '-g',
              keyFrameInterval,
              '-b:v',
              bitrate,
              '-maxrate',
              bitrate,
              '-bufsize',
              bitrate,
            ]
          : ['-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '4', '-pix_fmt', 'yuv420p', '-g', keyFrameInterval, '-b:v', bitrate, '-maxrate', bitrate, '-bufsize', bitrate];

      const ffmpegArgs = [
        '-hide_banner',
        '-loglevel',
        'error',
        ...videoInput.args,
        '-an',
        ...encoderArgs,
        '-f',
        'rtp',
        '-payload_type',
        String(selectedPayloadType),
        `rtp://127.0.0.1:${udpPort}?pkt_size=${WeriftWebRtcSession.MAX_VIDEO_RTP_PACKET_SIZE}`,
      ];
      const generator = runFfmpeg(ffmpegArgs);
      this.logFfmpegStderr(generator, 'video');
      this.watchGeneratorExit(generator, 'video');

      generator.once('error', (error: unknown) => {
        this.log.warn(`Video generator failed: ${getErrorMessage(error)}`);
      });

      this.testVideoUdpDisposer = disposer;
      this.testVideoGenerator = generator;
      this.testVideoAttached = true;
      this.log.info(`Attached ${videoInput.description} video track (codec=${selectedMimeType}, payloadType=${selectedPayloadType}, sourcePort=${udpPort})`);
    } catch (error) {
      this.log.warn(`Failed to attach ${videoInput.description} video track: ${getErrorMessage(error)}`);
    }
  }

  /**
   * Restricts every negotiated video transceiver's codec list to the given mime type, so werift's answer/offer only
   * proposes the codec ffmpeg will actually encode into.
   *
   * @param {string} mimeType - The codec mime type to keep, e.g. `"video/vp8"`.
   * @returns {void}
   */
  private preferVideoCodecOnTransceivers(mimeType: string): void {
    let adjustedTransceivers = 0;
    for (const transceiver of this.peerConnection.getTransceivers()) {
      if (transceiver.kind !== 'video') continue;
      const preferredCodecs = transceiver.codecs.filter((codec) => codec.mimeType.toLowerCase() === mimeType);
      if (!preferredCodecs.length) continue;
      transceiver.codecs = preferredCodecs;
      adjustedTransceivers += 1;
    }
    /* v8 ignore else -- unreachable: callers only ever pass a mimeType they just found on one of these same
     * transceivers via getPreferredInjectableVideoCodec(), so adjustedTransceivers always ends up > 0. */
    if (adjustedTransceivers > 0) {
      this.log.debug(`Preferred ${mimeType.toUpperCase()} codecs on ${adjustedTransceivers} video transceiver(s)`);
    }
  }

  /**
   * Restricts every negotiated audio transceiver's codec list to the given mime type, so werift's answer/offer only
   * proposes the codec ffmpeg will actually encode into.
   *
   * @param {string} mimeType - The codec mime type to keep, e.g. `"audio/opus"`.
   * @returns {void}
   */
  private preferAudioCodecOnTransceivers(mimeType: string): void {
    let adjustedTransceivers = 0;
    for (const transceiver of this.peerConnection.getTransceivers()) {
      if (transceiver.kind !== 'audio') continue;
      const preferredCodecs = transceiver.codecs.filter((codec) => codec.mimeType.toLowerCase() === mimeType);
      if (!preferredCodecs.length) continue;
      transceiver.codecs = preferredCodecs;
      adjustedTransceivers += 1;
    }
    /* v8 ignore else -- unreachable: callers only ever pass a mimeType they just found on one of these same
     * transceivers via getPreferredInjectableAudioCodec(), so adjustedTransceivers always ends up > 0. */
    if (adjustedTransceivers > 0) {
      this.log.debug(`Preferred ${mimeType.toUpperCase()} codecs on ${adjustedTransceivers} audio transceiver(s)`);
    }
  }

  /**
   * ffmpeg `sine` lavfi graph used as the synthetic audio source: a continuous 440 Hz carrier whose presence proves
   * the stream is flowing, plus the filter's built-in beep once per second (`beep_factor` times the carrier, so
   * 1760 Hz) which proves it is advancing in real time rather than stalled on a buffer — the audible counterpart of
   * the moving box in the video `testsrc` pattern.
   *
   * Generated rather than read from a file, so no media asset has to ship with the package. ffmpeg's `sine` filter
   * is quiet: its carrier peaks near -18 dBFS, which is easy to miss on a phone speaker. The `volume=6dB` stage in
   * the graph lifts the encoded result to about -2 dBFS peak, leaving headroom so the once-per-second beep (the
   * loudest part) never clips.
   */
  private static readonly TEST_TONE_INPUT = 'sine=frequency=440:beep_factor=4:sample_rate=48000,volume=6dB';

  /**
   * Resolves the configured injected audio source.
   *
   * @returns {AudioSource} `none` by default, or the configured `test`/`microphone`/`rtsp` source.
   */
  private getConfiguredAudioSource(): AudioSource {
    const source = this.options.audioSource?.trim().toLowerCase() ?? 'none';
    switch (source) {
      case 'none':
      case 'test':
      case 'microphone':
      case 'rtsp':
        return source;
      default:
        this.log.warn(`Unsupported options.audioSource "${source}" (supported: test, microphone, rtsp, none); falling back to none`);
        return 'none';
    }
  }

  /**
   * Resolves the ffmpeg input arguments and a human-readable description for the configured audio source.
   *
   * Uses the synthetic test tone ({@link TEST_TONE_INPUT}) for `test`, or options.audioSourceDevice for
   * `microphone`/`rtsp` (the RTSP url for `rtsp`); yields no source (logging an error) if the device/url is missing
   * or microphone capture isn't supported on this platform, so a misconfigured microphone is never silently replaced
   * by the test tone.
   *
   * @param {'test' | 'microphone' | 'rtsp'} audioSource - The configured audio source after `none` has been handled by the caller.
   * @returns {{ args: string[]; description: string } | undefined} The ffmpeg input arguments and a description of the source for logging; `undefined` when the configured source is unusable and no track should be injected.
   */
  private buildFfmpegAudioInputArgs(audioSource: 'test' | 'microphone' | 'rtsp'): { args: string[]; description: string } | undefined {
    if (audioSource === 'test') {
      return { args: ['-re', '-f', 'lavfi', '-i', WeriftWebRtcSession.TEST_TONE_INPUT], description: 'synthetic test tone' };
    }

    const device = this.options.audioSourceDevice;
    if (!device) {
      this.log.error(`options.audioSource=${audioSource} requires options.audioSourceDevice to be set; not injecting an audio track`);
      return undefined;
    }

    if (audioSource === 'rtsp') {
      const description = `RTSP camera audio (${device})`;
      this.log.debug(`RTSP audio capture params: url=${device}, description="${description}"`);
      return { args: ['-rtsp_transport', 'tcp', '-i', device], description };
    }

    const description = `local microphone (${device})`;
    this.log.debug(`Microphone capture params: device=${device}, description="${description}"`);
    switch (process.platform) {
      case 'linux':
        return { args: ['-f', 'alsa', '-i', device], description };
      case 'darwin':
        return { args: ['-f', 'avfoundation', '-i', `:${device}`], description };
      case 'win32':
        return { args: ['-f', 'dshow', '-i', `audio=${device}`], description };
      default:
        this.log.error(`Microphone capture via ffmpeg is not supported on platform "${process.platform}"; not injecting an audio track`);
        return undefined;
    }
  }

  /**
   * Attaches an injected audio track (synthetic test tone, microphone, or RTSP camera audio, per
   * {@link buildFfmpegAudioInputArgs}) to the peer connection by spawning ffmpeg to encode into it over a local
   * UDP/RTP loop, so an end-to-end audio path (e.g. an Intercom's "Listen" live view) can be verified without a
   * real microphone capture pipeline. Mirrors {@link generateVideoTrack}; only injects when
   * options.audioSource is `test`, `microphone`, or `rtsp`.
   *
   * @param {RTCRtpCodecParameters} codec - The negotiated Opus codec parameters to encode and send as.
   * @returns {Promise<void>} Resolves once the track is attached, or once injection is skipped/failed (logged, not thrown).
   */
  private async generateAudioTrack(codec: RTCRtpCodecParameters): Promise<void> {
    if (this.testAudioAttached) return;
    const audioSource = this.getConfiguredAudioSource();
    if (audioSource === 'none') {
      this.log.debug('Audio injection disabled by options.audioSource=none');
      return;
    }

    const audioInput = this.buildFfmpegAudioInputArgs(audioSource);
    if (!audioInput) return;
    this.log.debug(`Attempting to attach ${audioInput.description} audio track`);

    if (!hasFfmpeg()) {
      this.log.warn('Cannot inject audio stream: missing dependency ffmpeg');
      return;
    }

    const selectedMimeType = codec.mimeType.toLowerCase();
    const selectedPayloadType = codec.payloadType;
    const clockRate = codec.clockRate;
    const channels = codec.channels;
    try {
      const udpPort = await this.getFreeUdpPort();
      const { track, disposer } = navigator.mediaDevices.getUdpMedia({
        port: udpPort,
        codec: new RTCRtpCodecParameters({ mimeType: selectedMimeType, clockRate, channels, payloadType: selectedPayloadType }),
      });
      this.attachTrack(track);

      const ffmpegArgs = [
        '-hide_banner',
        '-loglevel',
        'error',
        ...audioInput.args,
        '-vn',
        '-c:a',
        'libopus',
        '-b:a',
        '32k',
        // Encode a single channel. RFC 7587 § 7 fixes the Opus RTP encoding parameter at 2 whatever the stream
        // actually carries (so codec.channels above is always 2 and must stay 2 on the track), while the real
        // channel count is signalled by the `stereo` fmtp parameter, which defaults to 0 and which this answer
        // never sets. Encoding two channels therefore hands the peer a stereo stream it negotiated as mono, and
        // spends half the 32 kbps on a duplicate channel.
        '-ac',
        '1',
        '-ar',
        String(clockRate),
        '-f',
        'rtp',
        '-payload_type',
        String(selectedPayloadType),
        `rtp://127.0.0.1:${udpPort}`,
      ];
      const generator = runFfmpeg(ffmpegArgs);
      this.logFfmpegStderr(generator, 'audio');
      this.watchGeneratorExit(generator, 'audio');

      generator.once('error', (error: unknown) => {
        this.log.warn(`Audio generator failed: ${getErrorMessage(error)}`);
      });

      this.testAudioUdpDisposer = disposer;
      this.testAudioGenerator = generator;
      this.testAudioAttached = true;
      this.log.info(`Attached ${audioInput.description} audio track (codec=${selectedMimeType}, payloadType=${selectedPayloadType}, sourcePort=${udpPort})`);
    } catch (error) {
      this.log.warn(`Failed to attach ${audioInput.description} audio track: ${getErrorMessage(error)}`);
    }
  }

  /**
   * Kills the injected video track's ffmpeg process (if any) and disposes its UDP media resources.
   *
   * @returns {void}
   */
  private cleanupTestVideoArtifacts(): void {
    if (this.testVideoGenerator) {
      this.log.debug(`Stopping ffmpeg video generator (pid ${this.testVideoGenerator.pid ?? 'unknown'})`);
      this.testVideoGenerator.kill('SIGTERM');
      this.testVideoGenerator = undefined;
    }
    this.testVideoUdpDisposer?.();
    this.testVideoUdpDisposer = undefined;
    this.testVideoAttached = false;
  }

  /**
   * Kills the injected audio track's ffmpeg process (if any) and disposes its UDP media resources.
   *
   * @returns {void}
   */
  private cleanupTestAudioArtifacts(): void {
    if (this.testAudioGenerator) {
      this.log.debug(`Stopping ffmpeg audio generator (pid ${this.testAudioGenerator.pid ?? 'unknown'})`);
      this.testAudioGenerator.kill('SIGTERM');
      this.testAudioGenerator = undefined;
    }
    this.testAudioUdpDisposer?.();
    this.testAudioUdpDisposer = undefined;
    this.testAudioAttached = false;
  }

  /**
   * Merges per-session overrides into this session's stored options, so a value known only at offer/answer time (e.g.
   * the media kinds the client actually requested) replaces the one configured at construction and stays in effect for
   * the rest of the session, including the later track injection that reads the same options.
   *
   * Entries whose value is `undefined` are skipped, so a partially populated override object cannot clear a configured
   * option (e.g. passing only `video`/`audio` leaves `videoResolution` as configured).
   *
   * @param {WeriftOfferOverrides} [overrides] - The per-session overrides to store, or `undefined` to keep the stored options as they are.
   * @returns {void}
   */
  private applyOptionOverrides(overrides?: WeriftOfferOverrides): void {
    if (!overrides) return;
    Object.assign(this.options, Object.fromEntries(Object.entries(overrides).filter(([, value]) => value !== undefined)));
  }

  /**
   * Applies the ICE servers and the ICE transport policy requested by the client. Call it before {@link createOffer} or
   * {@link createAnswer}. On a session that has already gathered its candidates, they apply when the peer restarts ICE.
   *
   * With at least one server, only the requested servers are used, not the default public STUN server.
   *
   * @param {readonly WeriftIceServer[]} [iceServers] - The requested ICE servers. The current ones are kept when undefined or empty.
   * @param {string} [iceTransportPolicy] - The requested policy, `all` or `relay`. The current one is kept when undefined or unknown.
   * @returns {void}
   */
  configureIce(iceServers?: readonly WeriftIceServer[], iceTransportPolicy?: string): void {
    const policy = iceTransportPolicy === 'all' || iceTransportPolicy === 'relay' ? iceTransportPolicy : undefined;
    if (iceTransportPolicy !== undefined && !policy) this.log.warn(`Ignoring unknown ICE transport policy '${iceTransportPolicy}' (supported: all, relay)`);
    if (policy) this.peerConnection.setConfiguration({ iceTransportPolicy: policy });
    if (iceServers?.length) {
      this.peerConnection.setConfiguration({
        iceServers: iceServers.map(({ urls, username, credential }) => ({ urls: [...urls], username, credential })),
        iceUseDefaultStunServer: false,
        // Do not block on a server that does not answer: werift would delay the local description, and the ICE checks with it.
        iceGatheringCompletion: 'standard',
      });
      const hasServer = (scheme: RegExp, usable: (server: WeriftIceServer) => boolean): boolean =>
        iceServers.some((server) => usable(server) && server.urls.some((url) => scheme.test(url)));
      this.expectedIceCandidateTypes = [];
      if (hasServer(/^stuns?:/i, () => true)) this.expectedIceCandidateTypes.push('srflx');
      if (hasServer(/^turns?:/i, ({ username, credential }) => !!username && !!credential)) this.expectedIceCandidateTypes.push('relay');
    }
    if (policy || iceServers?.length) {
      // Never log the username and the credential.
      this.log.debug(`ICE configuration: servers=${iceServers?.length ? iceServers.flatMap(({ urls }) => urls).join(', ') : 'default'} policy=${policy ?? 'default'}`);
    }
  }

  /**
   * Waits until the ICE servers requested by the client have given the local description a candidate of each expected
   * type, the gathering completes, or the timeout expires. Later candidates remain usable: ICE keeps checking them and
   * {@link localIceCandidates} returns them.
   *
   * @returns {Promise<void>} Resolves at once when the client requested no ICE servers, as werift has already gathered every candidate.
   */
  private async waitForIceServers(): Promise<void> {
    if (!this.expectedIceCandidateTypes) return;
    const relayOnly = this.peerConnection.getConfiguration().iceTransportPolicy === 'relay';
    const expected = this.expectedIceCandidateTypes.filter((type) => type === 'relay' || !relayOnly);
    const isReady = (): boolean => {
      if (this.closing || this.peerConnection.iceGatheringState !== 'gathering') return true;
      // Always set: this runs after setLocalDescription, as in createOffer and createAnswer.
      // oxlint-disable-next-line typescript-eslint/no-non-null-assertion
      const { sdp } = this.peerConnection.localDescription!;
      return expected.length > 0 && expected.every((type) => sdp.includes(` typ ${type}`));
    };
    const timeoutMs = this.hooks.iceGatheringTimeoutMs ?? WeriftWebRtcSession.DEFAULT_ICE_GATHERING_TIMEOUT_MS;
    const deadline = Date.now() + timeoutMs;
    while (!isReady()) {
      if (Date.now() >= deadline) {
        this.log.info(`Not all the requested ICE servers answered within ${timeoutMs}ms: continuing with the candidates gathered so far`);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, WeriftWebRtcSession.ICE_GATHERING_POLL_MS));
    }
  }

  /**
   * Adds a sendonly transceiver for each requested media kind and creates a real local SDP offer.
   *
   * @param {WeriftOfferOverrides} [overrides] - Per-session overrides stored via {@link applyOptionOverrides} before the offer is built.
   * @returns {Promise<string>} The generated local SDP offer.
   */
  async createOffer(overrides?: WeriftOfferOverrides): Promise<string> {
    this.applyOptionOverrides(overrides);
    const options = this.options;
    this.log.debug(`CreateOffer requested (offerVideo=${options.offerVideo}, offerAudio=${options.offerAudio}, videoResolution=${options.videoResolution ?? 'undefined'})`);
    if (options.offerVideo) {
      const preferredCodec = this.getPreferredInjectableVideoCodec();
      if (preferredCodec) {
        this.preferVideoCodecOnTransceivers(preferredCodec.mimeType.toLowerCase());
      } else {
        this.log.warn('No injectable video codec available on negotiated transceivers (supported: VP8, H264)');
      }
      await this.generateVideoTrack(preferredCodec);
      if (!this.testVideoAttached) this.peerConnection.addTransceiver('video', { direction: 'sendonly' });
    }
    if (options.offerAudio) this.peerConnection.addTransceiver('audio', { direction: 'sendonly' });
    const offer = await this.peerConnection.createOffer();
    await this.withDescriptionOperation(async () => this.peerConnection.setLocalDescription(offer));
    await this.waitForIceServers();
    // setLocalDescription gathers ICE candidates into the SDP it stores as localDescription; offer.sdp itself
    // predates that gathering, so localDescription (always set once setLocalDescription above resolves) is returned.
    // oxlint-disable-next-line typescript-eslint/no-non-null-assertion
    const sdp = this.peerConnection.localDescription!.sdp;
    this.log.info(`Created local SDP offer (${this.summarizeSdp(sdp)})`);
    this.logDtlsTransportStateChanges();
    this.armConnectTimeout();
    return sdp;
  }

  /**
   * Applies a remote SDP offer and creates a real local SDP answer for it.
   *
   * @param {string} offerSdp - The remote SDP offer to answer.
   * @param {WeriftOfferOverrides} [overrides] - Per-session overrides stored via {@link applyOptionOverrides} before the answer is built.
   * @returns {Promise<string>} The generated local SDP answer.
   */
  async createAnswer(offerSdp: string, overrides?: WeriftOfferOverrides): Promise<string> {
    this.applyOptionOverrides(overrides);
    this.log.debug(`CreateAnswer requested for remote offer (${this.summarizeSdp(offerSdp)}, videoResolution=${this.options.videoResolution ?? 'undefined'})`);
    await this.withDescriptionOperation(async () => this.peerConnection.setRemoteDescription({ type: 'offer', sdp: offerSdp }));
    await this.applyHeldIceCandidates();
    const hasVideoTransceiver = this.peerConnection.getTransceivers().some((transceiver) => transceiver.kind === 'video');
    this.log.debug(`Remote offer created video transceiver: ${hasVideoTransceiver}`);
    if (hasVideoTransceiver && this.options.offerVideo) {
      const preferredCodec = this.getPreferredInjectableVideoCodec();
      // No injectable codec when a remote offer arrives during a pending local offer: werift rolls the local offer
      // back (glare) and the locally added video transceiver survives without negotiated codecs.
      if (preferredCodec) {
        this.preferVideoCodecOnTransceivers(preferredCodec.mimeType.toLowerCase());
      } else {
        this.log.warn('No injectable video codec available on negotiated transceivers (supported: VP8, H264)');
      }
      await this.generateVideoTrack(preferredCodec);
    }
    const hasAudioTransceiver = this.peerConnection.getTransceivers().some((transceiver) => transceiver.kind === 'audio');
    this.log.debug(`Remote offer created audio transceiver: ${hasAudioTransceiver}`);
    if (hasAudioTransceiver && this.options.offerAudio) {
      const preferredAudioCodec = this.getPreferredInjectableAudioCodec();
      if (preferredAudioCodec) {
        this.preferAudioCodecOnTransceivers(preferredAudioCodec.mimeType.toLowerCase());
        await this.generateAudioTrack(preferredAudioCodec);
      } else {
        this.log.warn('No injectable audio codec available on negotiated transceivers (supported: Opus)');
      }
    }
    // Keep selected media sendonly even before a track is attached. Explicitly mark other sections inactive
    // so a mixed offer cannot enable video on an audio-only session.
    for (const transceiver of this.peerConnection.getTransceivers()) {
      const enabled = transceiver.kind === 'video' ? this.options.offerVideo : this.options.offerAudio;
      transceiver.setDirection(enabled ? 'sendonly' : 'inactive');
    }
    const answer = await this.peerConnection.createAnswer();
    await this.withDescriptionOperation(async () => this.peerConnection.setLocalDescription(answer));
    await this.waitForIceServers();
    // See the matching comment in createOffer above: localDescription (not answer.sdp) carries the gathered candidates.
    // oxlint-disable-next-line typescript-eslint/no-non-null-assertion
    const sdp = this.peerConnection.localDescription!.sdp;
    this.log.info(`Created local SDP answer (${this.summarizeSdp(sdp)})`);
    this.logDtlsTransportStateChanges();
    this.armConnectTimeout();
    return sdp;
  }

  /**
   * Applies a remote SDP answer received in response to a local offer created by {@link createOffer}.
   *
   * @param {string} answerSdp - The remote SDP answer to apply.
   * @returns {Promise<void>} Resolves once the remote description has been applied.
   */
  async applyAnswer(answerSdp: string): Promise<void> {
    this.log.debug(`ApplyAnswer requested (${this.summarizeSdp(answerSdp)})`);
    await this.withDescriptionOperation(async () => this.peerConnection.setRemoteDescription({ type: 'answer', sdp: answerSdp }));
    await this.applyHeldIceCandidates();
    this.log.info(`Remote SDP answer applied (signalingState=${this.peerConnection.signalingState})`);
    this.logDtlsTransportStateChanges();
  }

  /**
   * Applies a remote ICE candidate gathered after the initial offer/answer exchange.
   *
   * SDPMid and SDPMLineIndex are both null when the candidate is not associated with a media section
   * (Matter 1.6.1 Application Cluster § 11.4.5.4.2, § 11.4.5.4.3), but werift rejects a candidate without either. Such a
   * candidate is offered to every ICE transport, see {@link addUnassociatedIceCandidate}. Before the remote description the
   * transports are not known yet, so it is held, with everything after it to keep the order.
   *
   * @param {string} candidate - The RFC 8839 candidate-attribute field in string form, empty for end of candidates.
   * @param {string | null} sdpMid - The media stream identification tag the candidate is associated with, or null.
   * @param {number | null} sdpMLineIndex - The zero-based media description index the candidate is associated with, or null.
   * @returns {Promise<void>} Resolves once the candidate has been applied or held.
   * @throws {Error} If no media section accepts the candidate.
   */
  async addIceCandidate(candidate: string, sdpMid: string | null, sdpMLineIndex: number | null): Promise<void> {
    const unassociated = sdpMid === null && sdpMLineIndex === null;
    if (!this.peerConnection.remoteDescription && (unassociated || this.heldIceCandidates.length > 0)) {
      this.log.debug('Holding ICE candidate until the remote description is applied');
      this.heldIceCandidates.push({ candidate, sdpMid, sdpMLineIndex });
      return;
    }
    this.log.debug(`Applying ICE candidate (mid=${sdpMid ?? 'null'}, mLine=${sdpMLineIndex ?? 'null'}, endOfCandidates=${candidate.trim() === ''})`);
    if (unassociated && candidate.trim() !== '') {
      await this.addUnassociatedIceCandidate(candidate);
      return;
    }
    // End of candidates (an empty candidate) without identifiers keeps both undefined, so it applies to every media section.
    await this.peerConnection.addIceCandidate({ candidate, sdpMid: sdpMid ?? undefined, sdpMLineIndex: sdpMLineIndex ?? undefined });
  }

  /**
   * Offers a remote ICE candidate without sdpMid and sdpMLineIndex to every ICE transport
   *
   * Edge cases:
   *  - bundled media sections share a transport, which gets the candidate once (werift does not drop duplicates)
   *  - a rejected media section has no transport and is skipped
   *  - when the candidate has a ufrag, werift accepts it only for the media sections with that ufrag
   *
   * @param {string} candidate - The RFC 8839 candidate-attribute field in string form.
   * @returns {Promise<void>} Resolves once at least one media section has accepted the candidate.
   * @throws {Error} If no media section accepts the candidate.
   */
  private async addUnassociatedIceCandidate(candidate: string): Promise<void> {
    const midByTransport = new Map<string, string>();
    for (const { mid, dtlsTransport } of this.peerConnection.getTransceivers()) {
      const transportId = dtlsTransport?.iceTransport.id;
      if (mid && transportId && !midByTransport.has(transportId)) midByTransport.set(transportId, mid);
    }
    const errors: string[] = [];
    for (const sdpMid of midByTransport.values()) {
      try {
        await this.peerConnection.addIceCandidate({ candidate, sdpMid });
      } catch (error) {
        errors.push(getErrorMessage(error));
      }
    }
    if (errors.length === midByTransport.size) throw new Error(`No media section accepted the ICE candidate: ${errors.join(', ') || 'no ICE transport'}`);
  }

  /**
   * Applies the ICE candidates held by {@link addIceCandidate}, once the remote description is applied
   *
   * A candidate that cannot be applied is logged and skipped, so it does not fail the offer/answer exchange.
   *
   * @returns {Promise<void>} Resolves once every held candidate has been processed.
   */
  private async applyHeldIceCandidates(): Promise<void> {
    for (const { candidate, sdpMid, sdpMLineIndex } of this.heldIceCandidates.splice(0)) {
      if (this.closing) return;
      try {
        await this.addIceCandidate(candidate, sdpMid, sdpMLineIndex);
      } catch (error) {
        this.log.warn(`Failed to apply a held ICE candidate: ${getErrorMessage(error)}`);
      }
    }
  }

  /**
   * Set at the very start of {@link close}, before it awaits anything, so:
   * - a concurrent/duplicate call to {@link close} (e.g. from {@link logDtlsTransportStateChanges}'s own auto-close,
   *   or a second DTLS transport reaching `closed`/`failed`) is a no-op instead of doing the cleanup work twice.
   * - {@link logDtlsTransportStateChanges} can tell a DTLS transport reaching `closed` as a *side effect of our own*
   *   close() (every close — EndSession, this same auto-close — stops the DTLS transports, which
   *   triggers this same onStateChange) apart from one reaching `closed` on its own, unprompted, which is the real
   *   orphaned-session signal that should trigger an auto-close.
   */
  private closing = false;

  /**
   * Number of werift description operations (setLocalDescription / setRemoteDescription) currently in flight, see
   * {@link withDescriptionOperation}. Since werift 0.26.0 negotiation is a single transaction that replaces and
   * retires DTLS transports inside these calls (cleanupInitialProvisional, commit), so a transport reaching `closed`
   * while this is non-zero is werift's own negotiation, not the peer tearing the session down. Auto-closing then
   * would close the peer connection from inside the operation, which werift rejects with InvalidStateError.
   */
  private descriptionOperations = 0;

  /**
   * Runs a werift description operation while {@link descriptionOperations} is incremented, so
   * {@link logDtlsTransportStateChanges} ignores the DTLS transport changes werift makes during the negotiation.
   *
   * @template T
   * @param {() => Promise<T>} operation - The setLocalDescription / setRemoteDescription call to run.
   * @returns {Promise<T>} The result of the operation.
   */
  private async withDescriptionOperation<T>(operation: () => Promise<T>): Promise<T> {
    this.descriptionOperations++;
    try {
      return await operation();
    } finally {
      this.descriptionOperations--;
    }
  }

  /**
   * Subscribes each of this session's DTLS transports' onStateChange event to a dedicated log line — rather than
   * relying only on the periodic {@link logDiagnosticsSnapshot} tick to notice a transition — and, once a transport
   * reaches `closed` or `failed`, closes this session. Safe to call more than once (e.g. after createOffer and again
   * after createAnswer) — already-subscribed transports are skipped via {@link dtlsTransportsWithStateLogging}.
   *
   * This matters because a DTLS transport reaching `closed`/`failed` looks like a real, one-way teardown signal from
   * the peer (see the `dtls.onClose`/`onError` handlers in werift/lib/webrtc/src/transport/dtls.js), unlike
   * iceConnectionState's `disconnected`, which can recover and must never trigger a close by itself.
   * The aggregate peerConnection.connectionState does not reflect a closed DTLS transport either,
   * so without this dedicated subscription an abandoned session (e.g. a controller that never sends EndSession)
   * would otherwise stay open — peer connection, ffmpeg generators and all — until the whole platform shuts down.
   * A transport werift replaces or retires during a negotiation (see {@link descriptionOperations}) is ignored.
   *
   * @returns {void}
   */
  private logDtlsTransportStateChanges(): void {
    for (const transport of this.peerConnection.dtlsTransports) {
      if (this.dtlsTransportsWithStateLogging.has(transport)) continue;
      this.dtlsTransportsWithStateLogging.add(transport);
      transport.onStateChange.subscribe((state) => {
        this.log.info(`DTLS transport state: ${state}`);
        if ((state === 'closed' || state === 'failed') && !this.closing) {
          // A transport werift replaced or retired during a negotiation is not a peer teardown (see descriptionOperations).
          if (this.descriptionOperations > 0 || !this.peerConnection.dtlsTransports.includes(transport)) {
            this.log.debug(`Ignoring DTLS transport state ${state} for session ${this.webRtcSessionId}: transport replaced or retired by the negotiation`);
            return;
          }
          this.log.info(`Closing session ${this.webRtcSessionId}: DTLS transport reached ${state}`);
          this.selfClose(state === 'closed' ? 'dtlsClosed' : 'dtlsFailed');
        }
      });
    }
  }

  /**
   * Arms the connect timer once, with the first local description: if the peer connection has not reached
   * `connected` when it fires, the session closes itself with `answerTimeout` (the offer/answer exchange never
   * completed) or `connectTimeout` (it completed, but ICE/DTLS never connected). A no-op when the timer is already
   * armed, the session already connected once or the session is closing. Unref'd, so it never keeps the process alive.
   *
   * @returns {void}
   */
  private armConnectTimeout(): void {
    if (this.connectTimeout || this.connected || this.closing) return;
    const timeoutMs = this.hooks.connectTimeoutMs ?? WeriftWebRtcSession.DEFAULT_CONNECT_TIMEOUT_MS;
    this.connectTimeout = setTimeout(() => {
      // Reaching `connected` and close() both clear this timer, so here the session is still open and not connected.
      this.connectTimeout = undefined;
      const answered = this.peerConnection.signalingState === 'stable' && this.peerConnection.remoteDescription !== undefined;
      this.log.info(
        `Closing session ${this.webRtcSessionId}: ${answered ? 'peer connection not connected' : 'offer/answer exchange not completed'} within ${timeoutMs}ms ` +
          `(connectionState=${this.peerConnection.connectionState}, iceConnectionState=${this.peerConnection.iceConnectionState}, signalingState=${this.peerConnection.signalingState})`,
      );
      this.selfClose(answered ? 'connectTimeout' : 'answerTimeout');
    }, timeoutMs).unref();
  }

  /**
   * Closes this session on its own initiative and notifies the owner through {@link WeriftSessionHooks.onSelfClose}.
   * close() sets {@link closing} synchronously, before its first await, so the session is already marked closing when
   * the hook runs. For `dtlsClosed` the notification waits {@link WeriftSessionHooks.dtlsCloseGraceMs} (unref'd, so it
   * never keeps the process alive): a controller that closes its connection and then sends EndSession ends the session
   * through the owner's close(), which cancels it, so the owner never releases the session twice or races the
   * EndSession.
   *
   * @param {WeriftSessionCloseReason} reason - Why the session closes itself.
   * @returns {void}
   */
  private selfClose(reason: WeriftSessionCloseReason): void {
    fireAndForget(this.close(), this.log, `Failed to auto-close session ${this.webRtcSessionId} (${reason})`);
    if (reason === 'dtlsClosed') {
      const graceMs = this.hooks.dtlsCloseGraceMs ?? WeriftWebRtcSession.DEFAULT_DTLS_CLOSE_GRACE_MS;
      this.log.debug(`Waiting ${graceMs}ms for the controller to end session ${this.webRtcSessionId} before releasing it`);
      this.dtlsCloseNotification = setTimeout(() => {
        this.dtlsCloseNotification = undefined;
        this.notifySelfClose(reason);
      }, graceMs).unref();
      return;
    }
    this.notifySelfClose(reason);
  }

  /**
   * Calls {@link WeriftSessionHooks.onSelfClose}, logging an error it throws instead of letting it propagate into
   * werift's event dispatch or a timer.
   *
   * @param {WeriftSessionCloseReason} reason - Why the session closed itself.
   * @returns {void}
   */
  private notifySelfClose(reason: WeriftSessionCloseReason): void {
    try {
      this.hooks.onSelfClose?.(this, reason);
    } catch (error) {
      this.log.error(`Self-close hook failed for session ${this.webRtcSessionId} (${reason}): ${getErrorMessage(error)}`);
    }
  }

  /**
   * Logs a snapshot of every state this session's werift peer connection exposes: the aggregate connection and
   * signaling states, the per-transport ICE and DTLS states, and packet-flow counters from getStats().
   * The counters help diagnose transient ICE disconnections. Only transport events and timers trigger cleanup.
   *
   * @returns {Promise<void>} Resolves once the snapshot has been logged.
   */
  private async logDiagnosticsSnapshot(): Promise<void> {
    const iceStates = this.peerConnection.iceTransports.map((transport) => transport.state).join(',') || 'none';
    const dtlsStates = this.peerConnection.dtlsTransports.map((transport) => transport.state).join(',') || 'none';

    const stats = [...(await this.peerConnection.getStats()).values()];
    // werift's RTCStats subtypes (RTCIceCandidatePairStats, RTCOutboundRtpStreamStats, ...) aren't combined into a
    // discriminated union in its type declarations, so narrowing past the `type` check still needs an assertion.
    // oxlint-disable typescript/no-unsafe-type-assertion
    const nominatedPair = stats
      .filter((stat) => stat.type === 'candidate-pair')
      .map((stat) => stat as RTCIceCandidatePairStats)
      .find((pair) => pair.nominated === true);
    const outboundRtp = stats.filter((stat) => stat.type === 'outbound-rtp').map((stat) => stat as RTCOutboundRtpStreamStats);
    // oxlint-enable typescript/no-unsafe-type-assertion

    const candidatePairPacketsSent = nominatedPair?.packetsSent ?? 0;
    const candidatePairPacketsReceived = nominatedPair?.packetsReceived ?? 0;
    const outboundRtpPacketsSent = outboundRtp.reduce((sum, stat) => sum + (stat.packetsSent ?? 0), 0);

    const previous = this.lastDiagnosticsCounters;
    this.lastDiagnosticsCounters = { candidatePairPacketsSent, candidatePairPacketsReceived, outboundRtpPacketsSent };

    const delta = (current: number, previousValue: number | undefined): string =>
      previousValue === undefined ? 'n/a' : `${current - previousValue >= 0 ? '+' : ''}${current - previousValue}`;
    const outboundRtpSummary = outboundRtp.map((stat) => `${stat.kind ?? 'unknown'}:packetsSent=${stat.packetsSent ?? 0}`).join(', ') || 'none';

    this.log.debug(
      [
        'Diagnostics:',
        `- connectionState=${this.peerConnection.connectionState}`,
        `- iceConnectionState=${this.peerConnection.iceConnectionState}`,
        `- iceGatheringState=${this.peerConnection.iceGatheringState}`,
        `- signalingState=${this.peerConnection.signalingState}`,
        `- iceTransportStates=[${iceStates}]`,
        `- dtlsTransportStates=[${dtlsStates}]`,
        `- nominatedPair(packetsSent=${candidatePairPacketsSent} Δ${delta(candidatePairPacketsSent, previous?.candidatePairPacketsSent)}, packetsReceived=${candidatePairPacketsReceived} Δ${delta(candidatePairPacketsReceived, previous?.candidatePairPacketsReceived)})`,
        `- outboundRtp[${outboundRtpSummary}] (totalPacketsSent Δ${delta(outboundRtpPacketsSent, previous?.outboundRtpPacketsSent)})`,
      ].join('\n'),
    );
  }

  /**
   * Closes the underlying peer connection. A no-op if this session is already closing/closed — see {@link closing} —
   * except that it always cancels a pending `dtlsClosed` notification (see {@link selfClose}): the owner closing the
   * session itself has already released it.
   *
   * @returns {Promise<void>} Resolves once the peer connection is closed.
   */
  async close(): Promise<void> {
    clearTimeout(this.dtlsCloseNotification);
    this.dtlsCloseNotification = undefined;
    if (this.closing) return;
    this.closing = true;
    this.heldIceCandidates.length = 0;
    this.pausedTracks = undefined;
    this.log.debug('Closing RTCPeerConnection');
    clearInterval(this.diagnosticsInterval);
    this.diagnosticsInterval = undefined;
    clearTimeout(this.connectTimeout);
    this.connectTimeout = undefined;
    clearTimeout(this.iceFailureTimeout);
    this.iceFailureTimeout = undefined;
    await this.peerConnection.close();
    this.cleanupTestVideoArtifacts();
    this.cleanupTestAudioArtifacts();
    WeriftWebRtcSession.activeSessions.delete(this);
    this.log.info(`RTCPeerConnection closed (connectionState=${this.peerConnection.connectionState})`);
  }
}

// Freeze the prototype so the methods of this class cannot be patched
protectPrototype(WeriftWebRtcSession);
