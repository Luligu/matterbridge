/**
 * @file packages/core/src/behaviors/webRtcTransportProviderServer.ts
 * @description This file contains the MatterbridgeWebRtcTransportProviderServer class of Matterbridge.
 * @author Luca Liguori
 * @contributor Ludovic BOUÉ
 * @created 2026-07-13
 * @version 2.1.0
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

import type { Endpoint, ServerNode } from '@matter/main';
import { Node } from '@matter/main';
import { WebRtcTransportProviderServer } from '@matter/node/behaviors/web-rtc-transport-provider';
import { WebRtcTransportRequestorClient } from '@matter/node/behaviors/web-rtc-transport-requestor';
import { WebRtcTransportDefinitions } from '@matter/types/clusters/web-rtc-transport-definitions';
import { WebRtcTransportProvider } from '@matter/types/clusters/web-rtc-transport-provider';
import { StatusResponseError } from '@matter/types/common';
import { EndpointNumber, FabricIndex, NodeId } from '@matter/types/datatype';
import { Status, StreamUsage } from '@matter/types/globals';

import type { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import { protectPrototype } from '../protectPrototypes.js';
import { defaultVideoStreamRequest, matchesVideoStream, MatterbridgeCameraAvStreamManagementServer } from './cameraAvStreamManagementServer.js';
import { MatterbridgeServer } from './matterbridgeServer.js';
import { type WeriftOfferOptions, type WeriftSessionCloseReason, WeriftWebRtcSession } from './weriftSession.js';

/**
 * Delay before firing a deferred Offer/Answer invoke on the peer's WebRtcTransportRequestor (see
 * {@link MatterbridgeWebRtcTransportProviderServer.#invokeDeferred}). The peer needs to receive and process our own
 * SolicitOffer/ProvideOffer response first, since that response is what tells it the session id this invoke is for;
 * without this delay, an invoke to a peer with an already-established Matter session can outrace our own response.
 */
const DEFERRED_INVOKE_DELAY_MS = 250;

/**
 * Per-candidate timeout for {@link MatterbridgeWebRtcTransportProviderServer.provideIceCandidates}. mDNS host
 * candidates (`*.local`) are resolved by werift-ice via a real multicast DNS query before being applied (see the
 * method's doc comment), so this must leave enough headroom for a multicast round trip on the LAN in addition to
 * the candidate application itself, while still failing well before werift-ice's own 10s internal mDNS timeout so
 * a candidate that truly can't be resolved (e.g. no multicast routing between subnets) is reported promptly.
 */
const ICE_CANDIDATE_APPLY_TIMEOUT_MS = 5000;

/** Highest WebRTC session identifier allocated before the Matter-mandated wrap to zero. */
const MAX_WEB_RTC_SESSION_ID = 0xfffe;

/**
 * Maximum number of concurrent WebRTC sessions this implementation sustains at once (see
 * {@link MatterbridgeWebRtcTransportProviderServer.#evictIfOverCapacity}). Matter 1.6.1 Application Cluster § 11.4.5.2's
 * WebRTCEndReasonEnum.OutOfResources exists precisely for a provider that can accept a session request but can't
 * actually sustain it; a real camera's concurrent-stream capacity is finite (encoder/CPU/bandwidth), so this caps
 * it rather than accepting unbounded sessions.
 */
const MAX_CONCURRENT_SESSIONS = 5;

/** Matter 1.6.1 Application Cluster § 11.4.5.2. Loss of an established media path is a media timeout. */
const SELF_CLOSE_END_REASONS = {
  dtlsClosed: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup,
  dtlsFailed: WebRtcTransportDefinitions.WebRtcEndReason.IceFailed,
  answerTimeout: WebRtcTransportDefinitions.WebRtcEndReason.InviteTimeout,
  connectTimeout: WebRtcTransportDefinitions.WebRtcEndReason.IceFailed,
  iceFailed: WebRtcTransportDefinitions.WebRtcEndReason.MediaTimeout,
} satisfies Record<WeriftSessionCloseReason, WebRtcTransportDefinitions.WebRtcEndReason>;

/**
 * Allocates a WebRTC session identifier according to the Matter specification.
 *
 * Identifiers start at zero, increase monotonically for every new allocation, wrap after 65534, and skip any
 * identifier that is still active.
 *
 * @param {number} nextCandidate - The next monotonically increasing identifier candidate.
 * @param {ReadonlySet<number>} activeSessionIds - Identifiers belonging to active sessions.
 * @returns {{ webRtcSessionId: number; nextCandidate: number }} The allocated identifier and the following candidate.
 * @throws {StatusResponseError} With status ResourceExhausted if every allocatable identifier is active.
 */
export function allocateWebRtcSessionId(nextCandidate: number, activeSessionIds: ReadonlySet<number>): { webRtcSessionId: number; nextCandidate: number } {
  const firstCandidate = nextCandidate;
  let candidate = firstCandidate;

  do {
    const followingCandidate = candidate === MAX_WEB_RTC_SESSION_ID ? 0 : candidate + 1;
    if (!activeSessionIds.has(candidate)) return { webRtcSessionId: candidate, nextCandidate: followingCandidate };
    candidate = followingCandidate;
  } while (candidate !== firstCandidate);

  throw new StatusResponseError('No WebRTC session identifier is available', Status.ResourceExhausted);
}

/**
 * The subset of a remote command context's session used by {@link MatterbridgeWebRtcTransportProviderServer.#getPeerInfo}.
 */
interface RemoteActorSessionContext {
  session?: {
    peerNodeId?: NodeId;
    fabric?: { fabricIndex: FabricIndex };
  };
}

/**
 * WebRtcTransportProvider server that tracks WebRTC session bookkeeping (SolicitOffer, ProvideOffer, ProvideAnswer,
 * ProvideIceCandidates, EndSession) in the CurrentSessions attribute.
 *
 * Each session is backed by a real werift RTCPeerConnection (see {@link WeriftWebRtcSession}). WebRtcTransportProvider
 * and WebRtcTransportRequestor address each other directly using the peer node id captured from the incoming
 * request's session (comparable to the OTA Provider/Requestor cluster pair) — see
 * {@link #resolvePeerRequestorEndpoint} — rather than via the Binding cluster:
 * - SolicitOffer creates the session's peer connection and invokes Offer, with a real generated SDP offer, on the
 *   peer's WebRtcTransportRequestor, if it can be reached; otherwise the Offer is silently skipped.
 * - ProvideOffer applies the received SDP offer to the session's peer connection (creating one first for a new
 *   session) and invokes Answer, with the real generated SDP answer, on the peer's WebRtcTransportRequestor, if it
 *   can be reached; otherwise the Answer is silently skipped.
 * - ProvideAnswer and ProvideIceCandidates apply the received SDP answer/ICE candidates to the session's peer
 *   connection, if one exists.
 * - EndSession closes the session's peer connection.
 *
 * This implementation has no mechanism to send a deferred Offer/Answer later once the peer becomes reachable after
 * the fact. The underlying WeriftWebRtcSession can inject a synthetic moving test pattern video track for end-to-end media
 * validation when video is negotiated.
 *
 */
export class MatterbridgeWebRtcTransportProviderServer extends WebRtcTransportProviderServer {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;

  declare state: MatterbridgeWebRtcTransportProviderServer.State;

  /**
   * Behaviors are ephemeral (matter.js constructs a new instance per Agent), so the werift peer connection wrappers
   * must live in `internal` state, which is backed by the endpoint rather than the instance, to survive from the
   * command that creates a session (SolicitOffer/ProvideOffer) to the later, separate commands that use it
   * (ProvideAnswer/ProvideIceCandidates/EndSession). A plain instance field would silently reset between them.
   */
  declare internal: MatterbridgeWebRtcTransportProviderServer.Internal;

  /**
   * Look up stream management by ID. AudioDoorbell and Intercom use audio-only variants of the same server.
   *
   * @returns {MatterbridgeCameraAvStreamManagementServer | undefined} The concrete camera server, if present.
   */
  get #camera(): MatterbridgeCameraAvStreamManagementServer | undefined {
    return this.endpoint.behaviors.has(MatterbridgeCameraAvStreamManagementServer.id) ? this.agent.get(MatterbridgeCameraAvStreamManagementServer) : undefined;
  }

  /** Observe committed privacy changes on the camera that owns these transports. */
  override initialize(): void {
    const camera = this.#camera;
    if (!camera) return;
    // A controller write has read-only access to CurrentSessions. Use a local transaction for all fabrics.
    const options = { offline: true };
    this.maybeReactTo(
      camera.events.hardPrivacyModeOn$Changed,
      async function (this: MatterbridgeWebRtcTransportProviderServer, paused) {
        await this.#lockSessionState();
        await Promise.all([...this.internal.sessions.values()].map(async (peer) => peer.setMediaPaused(paused)));
      },
      options,
    );
    if (!camera.features.privacy) return;
    this.reactTo(
      camera.events.softLivestreamPrivacyModeEnabled$Changed,
      async function (this: MatterbridgeWebRtcTransportProviderServer, enabled) {
        if (enabled) await this.#endPrivateSessions([StreamUsage.LiveView]);
      },
      options,
    );
    this.reactTo(
      camera.events.softRecordingPrivacyModeEnabled$Changed,
      async function (this: MatterbridgeWebRtcTransportProviderServer, enabled) {
        if (enabled) await this.#endPrivateSessions([StreamUsage.Recording, StreamUsage.Analysis]);
      },
      options,
    );
  }

  /**
   * Check privacy before validation or stream allocation, including for compatibility-mode offers.
   *
   * @param {StreamUsage} usage - Requested transport usage.
   * @throws {StatusResponseError} InvalidInState when privacy prevents a new session.
   */
  #checkPrivacy(usage: StreamUsage): void {
    const state = this.#camera?.state;
    // Matter 1.6.1 Application Cluster § 11.5.6.1.10, § 11.5.6.3.12 apply this check only to new sessions.
    if (
      state?.hardPrivacyModeOn ||
      (state?.softLivestreamPrivacyModeEnabled && usage === StreamUsage.LiveView) ||
      (state?.softRecordingPrivacyModeEnabled && (usage === StreamUsage.Recording || usage === StreamUsage.Analysis))
    ) {
      throw new StatusResponseError(
        `MatterbridgeWebRtcTransportProviderServer: privacy blocks stream usage ${usage} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.InvalidInState,
      );
    }
  }

  /**
   * Terminate only the affected sessions and send End with PrivacyMode (Matter 1.6.1 Application Cluster § 11.2.7.20, § 11.2.7.21).
   *
   * @param {StreamUsage[]} usages - Stream usages disabled by the soft privacy control.
   * @returns {Promise<void>} Resolves after closing the peers and scheduling their End commands.
   */
  async #endPrivateSessions(usages: StreamUsage[]): Promise<void> {
    await this.#lockSessionState();
    const sessions = this.state.currentSessions.filter((session) => usages.includes(session.streamUsage));
    if (!sessions.length) return;
    this.state.currentSessions = this.state.currentSessions.filter((session) => !usages.includes(session.streamUsage));
    await Promise.all(
      sessions.map(async (session) => {
        this.#updateStreamReferenceCounts(session.videoStreams, session.audioStreams, -1);
        this.internal.trickledSessions.delete(session.id);
        const peer = this.internal.sessions.get(session.id);
        this.internal.sessions.delete(session.id);
        try {
          // Stop delivery even if closing the peer connection fails.
          await peer?.setMediaPaused(true);
          await peer?.close();
        } catch (error) {
          this.endpoint
            .stateOf(MatterbridgeServer)
            .log.error(
              `MatterbridgeWebRtcTransportProviderServer: failed to close private session ${session.id}: ${String(error)} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
            );
        }
        await this.#sendEnd(session, WebRtcTransportDefinitions.WebRtcEndReason.PrivacyMode);
      }),
    );
  }

  /**
   * Fires an outbound Offer/Answer invoke on the peer's WebRtcTransportRequestor without awaiting it.
   *
   * The peer must receive and process our own SolicitOffer/ProvideOffer response (which carries the session id it
   * needs to accept this invoke) before this invoke reaches it. Awaiting the invoke here, before returning our
   * response, would send it first and the peer would reject it as an unknown session.
   *
   * @param {() => void | PromiseLike<void>} action - Invokes the command on the peer's WebRtcTransportRequestor.
   * @param {string} description - Human-readable description of the invoke, for the error log on failure.
   */
  #invokeDeferred(action: () => void | PromiseLike<void>, description: string): void {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    // Captured now, for the same reason as in provideIceCandidates below: this behavior instance is ephemeral (see
    // this class's doc comment) and may no longer be valid by the time the deferred callback runs.
    const endpointLabel = `${this.endpoint.maybeId}.${this.endpoint.maybeNumber}`;
    setTimeout(() => {
      Promise.resolve(action()).catch((error: unknown) => {
        device.log.error(
          `MatterbridgeWebRtcTransportProviderServer: failed to invoke ${description} on the peer's WebRtcTransportRequestor: ${error instanceof Error ? error.message : String(error)} (endpoint ${endpointLabel})`,
        );
      });
    }, DEFERRED_INVOKE_DELAY_MS);
  }

  /**
   * Trickles this session's gathered local ICE candidates to the peer's WebRtcTransportRequestor via ICECandidates.
   *
   * Matter 1.6.1 Application Cluster § 11.4.3.1 describes the ICE exchange as bidirectional (ProvideICECandidates inbound, ICECandidates
   * outbound), and Matter 1.6.1 Application Cluster § 11.4.3.2 expects the camera to be the side that trickles. The candidates are already embedded in
   * the Offer/Answer SDP (see {@link WeriftWebRtcSession.createOffer}/{@link WeriftWebRtcSession.createAnswer}, which
   * both return the post-gathering localDescription), so this invoke is redundant for a peer that reads them from the
   * SDP — but a peer that waits for the trickle command never sees them otherwise. Re-sending a candidate is
   * idempotent, so sending both is harmless.
   *
   * Sent only in reply to the peer's own ProvideICECandidates, never pushed straight after the Offer/Answer. Receiving
   * the peer's candidates is the one signal that it has applied our SDP as its remote description; pushing ours before
   * that reaches a peer mid-negotiation, and a libdatachannel-based controller aborts the process outright on it
   * ("Got a remote candidate without remote description"). A peer that never trickles still gets every candidate, as
   * they are already embedded in the Offer/Answer SDP.
   *
   * @param {Endpoint} requestorEndpoint - The peer's WebRtcTransportRequestor endpoint.
   * @param {number} webRtcSessionId - The session the candidates belong to.
   * @param {WeriftWebRtcSession} webRtcPeer - The werift session holding the gathered candidates.
   * @returns {Promise<void>} Resolves once the invoke has been sent, or immediately if there is nothing to send.
   */
  async #trickleLocalIceCandidates(requestorEndpoint: Endpoint, webRtcSessionId: number, webRtcPeer: WeriftWebRtcSession): Promise<void> {
    const iceCandidates = webRtcPeer.localIceCandidates;
    // Matter 1.6.1 Application Cluster § 11.5.6.6: the ICECandidates list is constrained to min 1, so an empty gathering sends nothing.
    if (iceCandidates.length === 0) return;
    await requestorEndpoint.commandsOf(WebRtcTransportRequestorClient).iceCandidates({ webRtcSessionId, iceCandidates });
    this.endpoint
      .stateOf(MatterbridgeServer)
      .log.info(
        `MatterbridgeWebRtcTransportProviderServer: invoked ICECandidates with ${iceCandidates.length} local candidate(s) for session ${webRtcSessionId} on the peer's WebRtcTransportRequestor (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
  }

  /**
   * Resolves the peer's WebRtcTransportRequestor client endpoint by connecting directly to the peer node that sent
   * the current request (identified by peerNodeId/fabricIndex from the incoming session, and peerEndpointId from
   * originatingEndpointId) — WebRtcTransportProvider/Requestor address each other this way, comparable to the OTA
   * Provider/Requestor cluster pair, and do not use the Binding cluster.
   *
   * @param {NodeId} peerNodeId - The peer's node id.
   * @param {FabricIndex} fabricIndex - The fabric shared with the peer.
   * @param {EndpointNumber} peerEndpointId - The peer's endpoint hosting WebRtcTransportRequestor.
   * @returns {Promise<Endpoint | undefined>} The peer's WebRtcTransportRequestor endpoint, or undefined if the peer
   * could not be reached (e.g. no real remote peer is connected, as in this project's vitest harness).
   */
  async #resolvePeerRequestorEndpoint(peerNodeId: NodeId, fabricIndex: FabricIndex, peerEndpointId: EndpointNumber): Promise<Endpoint | undefined> {
    try {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- this endpoint always belongs to the Matterbridge server node.
      const serverNode = Node.forEndpoint(this.endpoint) as ServerNode;
      const peerNode = await serverNode.peers.forAddress({ nodeId: peerNodeId, fabricIndex });
      const peerEndpoint = peerNode.endpoints.require(peerEndpointId);
      peerEndpoint.behaviors.require(WebRtcTransportRequestorClient);
      return peerEndpoint;
    } catch (error) {
      this.endpoint
        .stateOf(MatterbridgeServer)
        .log.debug(
          `MatterbridgeWebRtcTransportProviderServer: could not resolve peer WebRtcTransportRequestor endpoint (peerNodeId=${peerNodeId}, fabricIndex=${fabricIndex}, peerEndpointId=${peerEndpointId}): ${error instanceof Error ? error.message : String(error)} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        );
      return undefined;
    }
  }

  /**
   * Reads the accessing peer's node id and fabric index off the current command context.
   *
   * Not all commands are necessarily invoked by a remote actor (e.g. the test harness), so `this.context` is read
   * defensively via a narrow structural cast instead of matter.js's own `hasRemoteActor` type guard, which lives in the
   * matter.js protocol package and is not reliably resolvable as a direct dependency of this plugin.
   *
   * @returns {{ peerNodeId: NodeId; fabricIndex: FabricIndex }} The peer node id and fabric index, or fallback values if the command was not invoked by a remote actor.
   */
  #getPeerInfo(): { peerNodeId: NodeId; fabricIndex: FabricIndex } {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see this method's doc comment above.
    const session = (this.context as unknown as RemoteActorSessionContext).session;
    return {
      peerNodeId: session?.peerNodeId ?? NodeId(0),
      // WebRtcSession is fabric-scoped data: FabricIndex.NO_FABRIC (0) is rejected by the schema for list entries, so fall
      // back to the first valid fabric index instead.
      fabricIndex: session?.fabric?.fabricIndex ?? FabricIndex(1),
    };
  }

  /**
   * Allocates the next WebRTC session identifier according to the Matter specification.
   *
   * Identifiers start at zero, increase monotonically for every new allocation, wrap after 65534, and skip any
   * identifier that is still present in CurrentSessions.
   *
   * @returns {number} The next unique WebRTC session identifier.
   * @throws {StatusResponseError} With status ResourceExhausted if every allocatable identifier is active.
   */
  #allocateWebRtcSessionId(): number {
    const activeSessionIds = new Set(this.state.currentSessions.map((session) => session.id));
    const allocation = allocateWebRtcSessionId(this.internal.nextWebRtcSessionId, activeSessionIds);
    this.internal.nextWebRtcSessionId = allocation.nextCandidate;
    return allocation.webRtcSessionId;
  }

  /**
   * Resolves the effective video/audio stream lists for a SolicitOffer/ProvideOffer request, folding the deprecated
   * cluster revision 1 `videoStreamId`/`audioStreamId` fields into the `videoStreams`/`audioStreams` lists when the
   * modern list fields are not provided, per the Matter specification's backwards-compatibility rules.
   *
   * @param {{ videoStreams?: number[]; audioStreams?: number[]; videoStreamId?: number | null; audioStreamId?: number | null }} request - The relevant fields of the SolicitOffer/ProvideOffer request.
   * @returns {{ videoStreams?: number[]; audioStreams?: number[] }} The resolved stream lists.
   */
  #resolveStreamLists(request: { videoStreams?: number[]; audioStreams?: number[]; videoStreamId?: number | null; audioStreamId?: number | null }): {
    videoStreams?: number[];
    audioStreams?: number[];
  } {
    return {
      videoStreams: request.videoStreams ?? (request.videoStreamId !== undefined && request.videoStreamId !== null ? [request.videoStreamId] : undefined),
      audioStreams: request.audioStreams ?? (request.audioStreamId !== undefined && request.audioStreamId !== null ? [request.audioStreamId] : undefined),
    };
  }

  /**
   * Whether a SolicitOffer/ProvideOffer request has none of videoStreams, audioStreams, videoStreamId or
   * audioStreamId present at all (as opposed to present but empty/null).
   *
   * @param {{ videoStreams?: number[]; audioStreams?: number[]; videoStreamId?: number | null; audioStreamId?: number | null }} request - The relevant fields of the SolicitOffer/ProvideOffer request.
   * @returns {boolean} True if none of the four stream-identifying fields is present in the request.
   */
  #hasNoStreamFields(request: { videoStreams?: number[]; audioStreams?: number[]; videoStreamId?: number | null; audioStreamId?: number | null }): boolean {
    return request.videoStreams === undefined && request.audioStreams === undefined && request.videoStreamId === undefined && request.audioStreamId === undefined;
  }

  /**
   * Validates that a SolicitOffer/ProvideOffer request does not present both the deprecated `videoStreamId`/
   * `audioStreamId` fields and their modern `videoStreams`/`audioStreams` list counterparts for the same stream
   * type, per Matter 1.6.1 Application Cluster § 11.5.6.1.10, § 11.5.6.3.12.
   *
   * @param {{ videoStreams?: number[]; audioStreams?: number[]; videoStreamId?: number | null; audioStreamId?: number | null }} request - The relevant fields of the SolicitOffer/ProvideOffer request.
   * @throws {StatusResponseError} With status InvalidCommand if both the deprecated and modern fields are present for video and/or audio.
   */
  #validateNoConflictingStreamFields(request: { videoStreams?: number[]; audioStreams?: number[]; videoStreamId?: number | null; audioStreamId?: number | null }): void {
    // Matter 1.6.1 Application Cluster § 11.5.6.1.10, § 11.5.6.3.12: Fail with INVALID_COMMAND if the VideoStreams or AudioStreams fields are present together with the deprecated VideoStreamID or AudioStreamID fields.
    if ((request.videoStreams !== undefined && request.videoStreamId !== undefined) || (request.audioStreams !== undefined && request.audioStreamId !== undefined)) {
      throw new StatusResponseError(
        `MatterbridgeWebRtcTransportProviderServer: videoStreams/audioStreams and the deprecated videoStreamId/audioStreamId fields are mutually exclusive (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.InvalidCommand,
      );
    }
  }

  /**
   * Checks media support before accessing feature-specific stream lists, including for strict null IDs.
   *
   * @param {{ videoStreams?: number[]; audioStreams?: number[]; videoStreamId?: number | null; audioStreamId?: number | null }} request - The relevant fields of the SolicitOffer/ProvideOffer request.
   * @throws {StatusResponseError} With status InvalidInState for an unsupported media kind.
   */
  #validateSupportedStreamKinds(request: { videoStreams?: number[]; audioStreams?: number[]; videoStreamId?: number | null; audioStreamId?: number | null }): void {
    // A strict null ID selects an existing stream of that kind. Compatibility mode treats null as unspecified.
    const camera = this.#camera;
    if (!camera) return;
    const strict = this.#isStrictWebRtcTransport();
    const wantsVideo = strict
      ? request.videoStreams !== undefined || request.videoStreamId !== undefined
      : !!request.videoStreams?.length || typeof request.videoStreamId === 'number';
    const wantsAudio = strict
      ? request.audioStreams !== undefined || request.audioStreamId !== undefined
      : !!request.audioStreams?.length || typeof request.audioStreamId === 'number';
    // Matter 1.6.1 Application Cluster § 11.5.6.1.10 and § 11.5.6.3.12: Fail with INVALID_IN_STATE if a requested video or audio stream kind has no allocated streams (including when that media feature is unsupported).
    if ((!camera.features.video && wantsVideo) || (!camera.features.audio && wantsAudio)) {
      throw new StatusResponseError(
        `MatterbridgeWebRtcTransportProviderServer: requested stream type is unsupported (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.InvalidInState,
      );
    }
  }

  /**
   * Whether SolicitOffer/ProvideOffer requests with no stream-identifying fields at all should be rejected with
   * InvalidCommand instead of falling back to automatic stream selection (see {@link #autoAssignStreams}).
   *
   * The Matter specification's choice conformance for these commands requires at least one of videoStreams,
   * audioStreams, videoStreamId or audioStreamId to be present; matter.js logs this as a conformance warning but
   * does not enforce it, so by default this server instead treats a completely empty request as a request for
   * automatic stream selection, for compatibility with revision-1 clients that never allocate streams explicitly
   * (e.g. Home Assistant's Matter camera integration). Setting the `MATTERBRIDGE_STRICT_WEBRTCTRANSPORT`
   * environment variable to `1` switches to strict spec conformance instead, for use against the CHIP WebRTC
   * Transport Provider conformance test suite (`TC_WEBRTCP_2_2`, `2_3`, `2_5`, `2_27`, `2_28`, `2_29`, `2_31`).
   *
   * @returns {boolean} True if a completely empty request should be rejected with InvalidCommand.
   */
  #isStrictWebRtcTransport(): boolean {
    return process.env.MATTERBRIDGE_STRICT_WEBRTCTRANSPORT === '1';
  }

  /**
   * Selects the largest advertised encoder mode supported by Werift within the first allocated stream's
   * limits (Matter 1.6.1 Application Cluster §§ 11.2.6.8 and 11.2.6.11). A fixed plugin resolution takes precedence.
   *
   * @param {readonly number[]} [videoStreams] - Resolved video stream identifiers for the session.
   * @returns {Partial<WeriftOfferOptions>} Session overrides for the capture resolution and target bitrate in kbps.
   * @throws {StatusResponseError} If no encoder mode can satisfy a known allocation.
   */
  #resolveVideoOptions(videoStreams?: readonly number[]): Partial<WeriftOfferOptions> {
    const { videoResolution, videoBitrate } = this.state.weriftOfferOptions;
    const videoStreamId = videoStreams?.[0];
    const camera = this.#camera;
    if (videoStreamId === undefined || (videoResolution && videoResolution !== 'auto') || !camera?.features.video) return {};
    const { allocatedVideoStreams, rateDistortionTradeOffPoints } = camera.state;
    const stream = allocatedVideoStreams.find((allocatedStream) => allocatedStream.videoStreamId === videoStreamId);
    if (!stream) return {};
    // The supported modes are ordered by decreasing pixel count, independently of the camera's point order.
    for (const resolution of WeriftWebRtcSession.SUPPORTED_VIDEO_RESOLUTIONS) {
      const point = rateDistortionTradeOffPoints.find(
        (candidate) => `${candidate.resolution.width}x${candidate.resolution.height}` === resolution && matchesVideoStream(candidate, stream),
      );
      if (!point) continue;
      const target = videoBitrate !== undefined && Number.isFinite(videoBitrate) && videoBitrate > 0 ? videoBitrate : WeriftWebRtcSession.DEFAULT_BITRATE_KBPS;
      const bitrate = Math.min(stream.maxBitRate, Math.max(stream.minBitRate, point.minBitRate, target * 1000));
      return { videoResolution: resolution, videoBitrate: bitrate / 1000 };
    }
    throw new StatusResponseError(
      `MatterbridgeWebRtcTransportProviderServer: no supported resolution for allocated video stream ${videoStreamId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      Status.DynamicConstraintError,
    );
  }

  /**
   * Selects an already allocated video stream id matching the request's stream usage, falling back to the
   * endpoint's first allocated video stream, without allocating a new one. Used to auto-select from an existing
   * `AllocatedVideoStreams` entry when a request's `VideoStreamID` is present and `null` (Matter 1.6.1/1.5.1
   * Matter 1.6.1 Application Cluster § 11.5.6.1.10: "Automatically select an existing video stream").
   *
   * Both call sites already guarantee a CameraAvStreamManagement cluster is bound before calling this:
   * {@link #autoAssignStreams} has its own early-return when unbound, and {@link #resolveStrictStreamLists} is
   * only reached after {@link #validateStreamUsage} has already confirmed the cluster is present.
   *
   * @param {StreamUsage} streamUsage - The requested stream usage.
   * @returns {number | undefined} The selected video stream id, or undefined if no video stream is allocated at all.
   */
  #selectExistingVideoStreamId(streamUsage: StreamUsage): number | undefined {
    // Spread into a plain array first: state's list attributes throw on out-of-bounds index access (e.g. `[0]` on
    // an empty list) instead of returning undefined like a normal JS array.
    const allocatedVideoStreams = [...this.agent.get(MatterbridgeCameraAvStreamManagementServer).state.allocatedVideoStreams];
    return (allocatedVideoStreams.find((stream) => stream.streamUsage === streamUsage) ?? allocatedVideoStreams[0])?.videoStreamId;
  }

  /**
   * Selects an already allocated audio stream id matching the request's stream usage, falling back to the
   * endpoint's first allocated audio stream, without allocating a new one. See {@link #selectExistingVideoStreamId},
   * the audio counterpart (including the call-site invariant that the cluster is already known to be bound).
   *
   * @param {StreamUsage} streamUsage - The requested stream usage.
   * @returns {number | undefined} The selected audio stream id, or undefined if no audio stream is allocated at all.
   */
  #selectExistingAudioStreamId(streamUsage: StreamUsage): number | undefined {
    const allocatedAudioStreams = [...this.agent.get(MatterbridgeCameraAvStreamManagementServer).state.allocatedAudioStreams];
    return (allocatedAudioStreams.find((stream) => stream.streamUsage === streamUsage) ?? allocatedAudioStreams[0])?.audioStreamId;
  }

  /**
   * Resolves the video/audio stream ids for a SolicitOffer/ProvideOffer request that omitted videoStreams and
   * audioStreams (and their deprecated single-id counterparts), per the Matter specification's automatic stream
   * selection for revision 1 clients (e.g. Home Assistant's Matter camera integration and SmartThings, neither of
   * which allocates streams explicitly), which never allocates streams explicitly and expects the camera to select
   * or allocate them on its own.
   *
   * Reuses an already allocated stream matching the request's stream usage (via {@link #selectExistingVideoStreamId}/
   * {@link #selectExistingAudioStreamId}), and only allocates a new one, from the endpoint's CameraAvStreamManagement
   * default video/audio capabilities, when none exists yet. This is a deliberate compatibility extension beyond the
   * Matter specification (see {@link #validateAllocatedStreamIds}'s doc comment) — used only when
   * {@link #isStrictWebRtcTransport} is false.
   *
   * @param {StreamUsage} streamUsage - The requested stream usage.
   * @returns {{ videoStreams?: number[]; audioStreams?: number[] }} The resolved video/audio stream id lists; a list is omitted if the endpoint has no CameraAvStreamManagement cluster or no allocatable stream of that kind.
   */
  #autoAssignStreams(streamUsage: StreamUsage): { videoStreams?: number[]; audioStreams?: number[] } {
    const camera = this.#camera;
    if (!camera) return {};
    // Allocate within the same transaction that locked privacy and the session list.
    const { features, state } = camera;

    let videoStreamId = features.video ? this.#selectExistingVideoStreamId(streamUsage) : undefined;
    if (features.video && videoStreamId === undefined && state.rateDistortionTradeOffPoints.length > 0) {
      const request = defaultVideoStreamRequest(state.rateDistortionTradeOffPoints, streamUsage, state.videoSensorParams.maxFps);
      ({ videoStreamId } = camera.videoStreamAllocate(request));
    }

    let audioStreamId = features.audio ? this.#selectExistingAudioStreamId(streamUsage) : undefined;
    if (features.audio && audioStreamId === undefined && state.microphoneCapabilities.supportedCodecs.length > 0) {
      const { microphoneCapabilities } = state;
      ({ audioStreamId } = camera.audioStreamAllocate({
        streamUsage,
        audioCodec: microphoneCapabilities.supportedCodecs[0],
        channelCount: microphoneCapabilities.maxNumberOfChannels,
        sampleRate: microphoneCapabilities.supportedSampleRates[0],
        bitRate: 32_000,
        bitDepth: microphoneCapabilities.supportedBitDepths[0],
      }));
    }

    return {
      videoStreams: videoStreamId === undefined ? undefined : [videoStreamId],
      audioStreams: audioStreamId === undefined ? undefined : [audioStreamId],
    };
  }

  /**
   * Validates a resolved `videoStreams`/`audioStreams` id list against the endpoint's `AllocatedVideoStreams`/
   * `AllocatedAudioStreams` attribute, per Matter 1.6.1 Application Cluster § 11.5.6.1.10 (mirrored
   * for ProvideOffer at Matter 1.6.1 Application Cluster § 11.5.6.3.5): "If VideoStreams is present: If AllocatedVideoStreams is empty, fail with
   * InvalidInState; if there are duplicate entries, fail with AlreadyExists; for each entry, if not found in
   * AllocatedVideoStreams, fail with DynamicConstraintError" (identically for AudioStreams/AllocatedAudioStreams).
   *
   * `AllocatedVideoStreams`/`AllocatedAudioStreams` (Matter 1.6.1 Application Cluster § 11.2.7.16/.17) are `CameraAvStreamManagement` attributes,
   * populated exclusively by that cluster's own `VideoStreamAllocate`/`AudioStreamAllocate` commands —
   * `WebRtcTransportProvider` has no authority anywhere in the spec to create entries in them. Only enforced when
   * {@link #isStrictWebRtcTransport} is true; the default (non-strict) behavior is {@link #autoAssignStreams}'s
   * looser compatibility extension instead, since real clients observed in production (e.g. SmartThings) send
   * stream ids without ever calling `VideoStreamAllocate`/`AudioStreamAllocate` at all.
   *
   * Only ever called (via {@link #resolveStrictStreamLists}) after {@link #validateStreamUsage} has already
   * confirmed a CameraAvStreamManagement cluster is bound to this endpoint — an unbound endpoint has no
   * StreamUsagePriorities to match against and is rejected there first, so this can assume the cluster is present.
   *
   * @param {'video' | 'audio'} kind - Which stream type is being validated.
   * @param {number[]} ids - The resolved videoStreams/audioStreams id list to validate.
   * @throws {StatusResponseError} With status InvalidInState if no stream of this kind is allocated at all.
   * @throws {StatusResponseError} With status AlreadyExists if `ids` contains a duplicate entry.
   * @throws {StatusResponseError} With status DynamicConstraintError if an id in `ids` is not present in the allocated list.
   */
  #validateAllocatedStreamIds(kind: 'video' | 'audio', ids: number[]): void {
    const state = this.agent.get(MatterbridgeCameraAvStreamManagementServer).state;
    const attributeName = kind === 'video' ? 'AllocatedVideoStreams' : 'AllocatedAudioStreams';
    const allocatedIds = kind === 'video' ? state.allocatedVideoStreams.map((stream) => stream.videoStreamId) : state.allocatedAudioStreams.map((stream) => stream.audioStreamId);
    // Matter 1.6.1 Application Cluster § 11.5.6.1.10, § 11.5.6.3.12: Fail with INVALID_IN_STATE if the corresponding allocated-streams attribute is empty.
    if (allocatedIds.length === 0) {
      throw new StatusResponseError(
        `MatterbridgeWebRtcTransportProviderServer: no ${kind} stream is allocated (${attributeName} is empty) (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.InvalidInState,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.5.6.1.10, § 11.5.6.3.12: Fail with ALREADY_EXISTS if the requested stream list contains duplicate entries.
    if (new Set(ids).size !== ids.length) {
      throw new StatusResponseError(
        `MatterbridgeWebRtcTransportProviderServer: duplicate ${kind} stream id in the request (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.AlreadyExists,
      );
    }
    for (const id of ids) {
      // Matter 1.6.1 Application Cluster § 11.5.6.1.10, § 11.5.6.3.12: Fail with DYNAMIC_CONSTRAINT_ERROR if a requested stream id is not found in the allocated-streams attribute.
      if (!allocatedIds.includes(id)) {
        throw new StatusResponseError(
          `MatterbridgeWebRtcTransportProviderServer: ${kind} stream ${id} is not present in ${attributeName} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
          Status.DynamicConstraintError,
        );
      }
    }
  }

  /**
   * Validates a SolicitOffer/ProvideOffer request's StreamUsage against the bound CameraAvStreamManagement
   * cluster's StreamUsagePriorities, per Matter 1.6.1 Application Cluster § 11.5.6.1.10, § 11.5.6.3.5 ("If StreamUsage is not found in the
   * StreamUsagePriorities: Fail the command with the status code DYNAMIC_CONSTRAINT_ERROR"). This check runs
   * before stream-id resolution/validation ({@link #resolveStrictStreamLists}/{@link #validateAllocatedStreamIds}),
   * matching the Effect-on-Receipt ordering in the spec. Only enforced when {@link #isStrictWebRtcTransport} is
   * true — no real client observed in production (see chipTests.md's "Real-World Client Traces") has ever sent a
   * StreamUsage outside StreamUsagePriorities, so the lenient default is left unchanged.
   *
   * @param {StreamUsage} streamUsage - The requested stream usage.
   * @throws {StatusResponseError} With status DynamicConstraintError if streamUsage is not present in StreamUsagePriorities.
   */
  #validateStreamUsage(streamUsage: StreamUsage): void {
    const streamUsagePriorities = this.#camera?.state.streamUsagePriorities ?? [];
    // Matter 1.6.1 Application Cluster § 11.5.6.1.10, § 11.5.6.3.12: Fail with DYNAMIC_CONSTRAINT_ERROR if StreamUsage is not found in StreamUsagePriorities.
    if (!streamUsagePriorities.includes(streamUsage)) {
      throw new StatusResponseError(
        `MatterbridgeWebRtcTransportProviderServer: stream usage ${streamUsage} is not present in streamUsagePriorities (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.DynamicConstraintError,
      );
    }
  }

  /**
   * Resolves and validates the video/audio stream ids for a SolicitOffer/ProvideOffer request under strict Matter
   * specification conformance (see {@link #isStrictWebRtcTransport}), per Matter 1.6.1 Application Cluster § 11.5.6.1.10, § 11.5.6.3.5: a present
   * `VideoStreamID`/`AudioStreamID` that is `null` is resolved by selecting from already-allocated streams (see
   * {@link #selectExistingVideoStreamId}/{@link #selectExistingAudioStreamId}, never allocating a new one); a
   * present non-null id, or an explicit `videoStreams`/`audioStreams` list, is used as-is. Either way, the result is
   * then validated against `AllocatedVideoStreams`/`AllocatedAudioStreams` via {@link #validateAllocatedStreamIds}.
   *
   * @param {{ videoStreams?: number[]; audioStreams?: number[]; videoStreamId?: number | null; audioStreamId?: number | null }} request - The relevant fields of the SolicitOffer/ProvideOffer request.
   * @param {StreamUsage} streamUsage - The requested stream usage.
   * @returns {{ videoStreams?: number[]; audioStreams?: number[] }} The resolved and validated stream id lists; a list is omitted if the corresponding fields were not present in the request at all.
   * @throws {StatusResponseError} With status InvalidInState, AlreadyExists, or DynamicConstraintError — see {@link #validateAllocatedStreamIds}.
   */
  #resolveStrictStreamLists(
    request: { videoStreams?: number[]; audioStreams?: number[]; videoStreamId?: number | null; audioStreamId?: number | null },
    streamUsage: StreamUsage,
  ): { videoStreams?: number[]; audioStreams?: number[] } {
    let videoStreams: number[] | undefined;
    if (request.videoStreams !== undefined) {
      videoStreams = request.videoStreams;
    } else if (request.videoStreamId === null) {
      const selected = this.#selectExistingVideoStreamId(streamUsage);
      videoStreams = selected === undefined ? [] : [selected];
    } else if (request.videoStreamId !== undefined) {
      videoStreams = [request.videoStreamId];
    }
    if (videoStreams !== undefined) this.#validateAllocatedStreamIds('video', videoStreams);

    let audioStreams: number[] | undefined;
    if (request.audioStreams !== undefined) {
      audioStreams = request.audioStreams;
    } else if (request.audioStreamId === null) {
      const selected = this.#selectExistingAudioStreamId(streamUsage);
      audioStreams = selected === undefined ? [] : [selected];
    } else if (request.audioStreamId !== undefined) {
      audioStreams = [request.audioStreamId];
    }
    if (audioStreams !== undefined) this.#validateAllocatedStreamIds('audio', audioStreams);

    return { videoStreams, audioStreams };
  }

  /**
   * Builds the deprecated single-id `videoStreamId`/`audioStreamId` echo fields for a SolicitOfferResponse/ProvideOfferResponse.
   *
   * Per the Matter specification, their presence in the response is tied to the corresponding deprecated request field
   * (`videoStreamId`/`audioStreamId`) being present, regardless of whether the modern `videoStreams`/`audioStreams` list
   * was used instead: revision 1 clients (e.g. Home Assistant's Matter camera integration) send the deprecated field as
   * null to request automatic stream selection, and read the response's echoed id to learn which stream was selected.
   *
   * @param {{ videoStreamId?: number | null; audioStreamId?: number | null }} request - The relevant deprecated fields of the SolicitOffer/ProvideOffer request.
   * @param {number[]} [videoStreams] - The resolved videoStreams ids for the request (see {@link #resolveStreamLists}/{@link #autoAssignStreams}).
   * @param {number[]} [audioStreams] - The resolved audioStreams ids for the request (see {@link #resolveStreamLists}/{@link #autoAssignStreams}).
   * @returns {{ videoStreamId?: number | null; audioStreamId?: number | null }} The echo fields to include in the response; a field is omitted if the corresponding deprecated request field was not present.
   */
  #echoDeprecatedStreamIds(
    request: { videoStreamId?: number | null; audioStreamId?: number | null },
    videoStreams?: number[],
    audioStreams?: number[],
  ): { videoStreamId?: number | null; audioStreamId?: number | null } {
    return {
      videoStreamId: request.videoStreamId === undefined ? undefined : (videoStreams?.[0] ?? null),
      audioStreamId: request.audioStreamId === undefined ? undefined : (audioStreams?.[0] ?? null),
    };
  }

  /**
   * Enforces {@link MAX_CONCURRENT_SESSIONS} for SolicitOffer: if `webRtcSessionId` (just added to `currentSessions`
   * by the caller, before any werift peer connection exists for it) pushed the session count past the cap, evicts it
   * immediately — removes it from `currentSessions` and invokes End on the peer's WebRtcTransportRequestor with
   * reason `OutOfResources` (Matter 1.6.1 Application Cluster § 11.4.5.2). The session is still accepted normally up to this point (a real
   * SolicitOfferResponse with a valid session id), per Matter 1.6.1 Application Cluster § 11.5.6.1: "unable to provide another WebRTC
   * session: Invoke End with Reason set to OutOfResources, and end processing with no other side effects".
   *
   * ProvideOffer deliberately does not use this: Matter 1.6.1 Application Cluster § 11.5.6.3 requires it to respond with a RESOURCE_EXHAUSTED status
   * instead, which it does inline rather than accepting the session and ending it afterwards.
   *
   * @param {number} webRtcSessionId - The just-created session id to evict if it pushed the count over capacity.
   * @param {Endpoint | undefined} requestorEndpoint - The peer's WebRtcTransportRequestor endpoint, if reachable.
   * @returns {boolean} true if the session was evicted; callers must skip any further SDP/peer-connection setup
   * and Offer/Answer invoke for it.
   */
  #evictIfOverCapacity(webRtcSessionId: number, requestorEndpoint: Endpoint | undefined): boolean {
    if (this.state.currentSessions.length <= MAX_CONCURRENT_SESSIONS) return false;

    // Matter 1.6.1 Application Cluster § 11.4.5.2: Drop a session the provider cannot sustain and signal WebRTCEndReasonEnum.OutOfResources to the peer.
    this.state.currentSessions = this.state.currentSessions.filter((session) => session.id !== webRtcSessionId);
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.notice(
      `MatterbridgeWebRtcTransportProviderServer: session ${webRtcSessionId} exceeds MAX_CONCURRENT_SESSIONS (${MAX_CONCURRENT_SESSIONS}); evicting with WebRtcEndReason.OutOfResources (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    if (requestorEndpoint) {
      this.#invokeDeferred(
        async () => requestorEndpoint.commandsOf(WebRtcTransportRequestorClient).end({ webRtcSessionId, reason: WebRtcTransportDefinitions.WebRtcEndReason.OutOfResources }),
        `End (OutOfResources) for session ${webRtcSessionId}`,
      );
    }
    return true;
  }

  /**
   * Updates the AVSM reference count once per stream used by a WebRTC session.
   *
   * @param {readonly number[] | null | undefined} videoStreams - Video streams used by the session.
   * @param {readonly number[] | null | undefined} audioStreams - Audio streams used by the session.
   * @param {1 | -1} change - Increment on session creation or decrement on session removal.
   * @returns {void}
   */
  #updateStreamReferenceCounts(videoStreams: readonly number[] | null | undefined, audioStreams: readonly number[] | null | undefined, change: 1 | -1): void {
    const camera = this.#camera;
    if (camera?.features.video && videoStreams?.length) {
      for (const stream of camera.state.allocatedVideoStreams) {
        if (videoStreams.includes(stream.videoStreamId)) stream.referenceCount = Math.max(0, stream.referenceCount + change);
      }
    }
    if (camera?.features.audio && audioStreams?.length) {
      for (const stream of camera.state.allocatedAudioStreams) {
        if (audioStreams.includes(stream.audioStreamId)) stream.referenceCount = Math.max(0, stream.referenceCount + change);
      }
    }
  }

  /**
   * Creates the werift peer connection backing a session, wired to {@link #releaseSelfClosedSession} so a session that
   * closes itself (DTLS teardown, loss of ICE connectivity or a connection timeout) is also released here. After a
   * DTLS close the werift session notifies only once its grace period has passed without an EndSession (see
   * `WeriftSessionHooks.dtlsCloseGraceMs`).
   *
   * The hook runs outside any transaction, long after this ephemeral behavior instance is gone, so it captures the
   * endpoint and reaches a fresh agent through endpoint.act() to change state.
   *
   * @param {number} webRtcSessionId - The session the peer connection backs.
   * @returns {WeriftWebRtcSession} The new werift session.
   */
  #createWebRtcPeer(webRtcSessionId: number): WeriftWebRtcSession {
    const endpoint = this.endpoint;
    const device = endpoint.stateOf(MatterbridgeServer);
    const endpointLabel = `${endpoint.maybeId}.${endpoint.maybeNumber}`;
    return new WeriftWebRtcSession(webRtcSessionId, this.state.weriftOfferOptions, {
      onSelfClose: (webRtcPeer, reason): void => {
        const release = async (): Promise<void> =>
          endpoint.act(async (agent) => agent.get(MatterbridgeWebRtcTransportProviderServer).#releaseSelfClosedSession(webRtcSessionId, webRtcPeer, reason));
        release().catch((error: unknown) => {
          device.log.error(
            `MatterbridgeWebRtcTransportProviderServer: failed to release self-closed webRTC session ${webRtcSessionId} (${reason}): ${error instanceof Error ? error.message : String(error)} (endpoint ${endpointLabel})`,
          );
        });
      },
    });
  }

  /**
   * Waits for any concurrent offer or cleanup to commit before reading sessions or changing the non-transactional
   * peer maps. Lock both behaviors together so the session list and its stream references stay in sync.
   *
   * @returns {void | PromiseLike<void>} Resolves when the transaction holds the required locks.
   */
  #lockSessionState(): void | PromiseLike<void> {
    const av = this.#camera;
    return this.context.transaction.lock(this, ...(av ? [av] : []));
  }

  /**
   * Releases a session whose werift peer connection closed itself (see {@link WeriftSessionCloseReason}), as
   * EndSession would: decrements the stream reference counts, removes the session from currentSessions and from
   * `internal`, then invokes End on the peer's WebRtcTransportRequestor, since Matter 1.6.1 Application Cluster
   * § 11.4.3.1 requires the camera to send End when it ends the session. A no-op when the session was already ended
   * (EndSession or closeAllSessions) or its id now belongs to another peer connection.
   *
   * @param {number} webRtcSessionId - The session to release.
   * @param {WeriftWebRtcSession} webRtcPeer - The werift session that closed itself.
   * @param {WeriftSessionCloseReason} reason - Why the werift session closed itself.
   * @returns {Promise<void>} Resolves once the session has been released and the End invoke scheduled.
   */
  async #releaseSelfClosedSession(webRtcSessionId: number, webRtcPeer: WeriftWebRtcSession, reason: WeriftSessionCloseReason): Promise<void> {
    await this.#lockSessionState();
    // The controller may have ended this session while we waited.
    if (this.internal.sessions.get(webRtcSessionId) !== webRtcPeer) return;
    const session = this.state.currentSessions.find((session) => session.id === webRtcSessionId);
    if (session) {
      // Matter 1.6.1 Application Cluster § 11.5.6.7.3 also requires this cleanup when the provider detects a media timeout.
      this.#updateStreamReferenceCounts(session.videoStreams, session.audioStreams, -1);
      this.state.currentSessions = this.state.currentSessions.filter((session) => session.id !== webRtcSessionId);
    }
    this.internal.sessions.delete(webRtcSessionId);
    this.internal.trickledSessions.delete(webRtcSessionId);
    if (!session) return;
    const endReason = SELF_CLOSE_END_REASONS[reason];
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeWebRtcTransportProviderServer: released self-closed webRTC session ${webRtcSessionId} (${reason}, end reason ${endReason}) (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    await this.#sendEnd(session, endReason);
  }

  /**
   * Notify the requestor when the camera terminates a session.
   *
   * @param {WebRtcTransportDefinitions.WebRtcSession} session - The released session.
   * @param {WebRtcTransportDefinitions.WebRtcEndReason} endReason - Reason reported to the requestor.
   * @returns {Promise<void>} Resolves after scheduling the End invoke.
   */
  async #sendEnd(session: WebRtcTransportDefinitions.WebRtcSession, endReason: WebRtcTransportDefinitions.WebRtcEndReason): Promise<void> {
    const webRtcSessionId = session.id;
    const device = this.endpoint.stateOf(MatterbridgeServer);
    const requestorEndpoint = await this.#resolvePeerRequestorEndpoint(session.peerNodeId, session.fabricIndex, session.peerEndpointId);
    if (requestorEndpoint) {
      const endpointLabel = `${this.endpoint.maybeId}.${this.endpoint.maybeNumber}`;
      this.#invokeDeferred(async () => {
        try {
          await requestorEndpoint.commandsOf(WebRtcTransportRequestorClient).end({ webRtcSessionId, reason: endReason });
        } catch (error) {
          // A controller that already dropped the session (e.g. one that ended it after the grace period) answers NOT_FOUND: nothing is left to end.
          if (!StatusResponseError.is(error, Status.NotFound)) throw error;
          device.log.info(
            `MatterbridgeWebRtcTransportProviderServer: the peer had already ended webRTC session ${webRtcSessionId} (End answered NOT_FOUND) (endpoint ${endpointLabel})`,
          );
        }
      }, `End (${endReason}) for session ${webRtcSessionId}`);
    }
  }

  /**
   * Handles the SolicitOffer command.
   * Creates a real werift peer connection for the new session (see {@link WeriftWebRtcSession}) and, if a
   * WebRtcTransportRequestor is bound to this endpoint, invokes Offer on it with the SDP offer generated by that
   * peer connection. If no requestor is bound yet, the Offer is silently skipped; this implementation has no
   * mechanism to send it later once a binding is established. If accepting this session pushes the concurrent
   * session count past {@link MAX_CONCURRENT_SESSIONS}, the session is evicted instead (see
   * {@link #evictIfOverCapacity}): the response below is still returned normally, but no SDP offer is ever
   * generated or sent, and the peer instead receives a deferred End invoke with reason OutOfResources.
   *
   * @param {WebRtcTransportProvider.SolicitOfferRequest} request - SolicitOffer request payload.
   * @returns {Promise<WebRtcTransportProvider.SolicitOfferResponse>} The newly allocated session identifier, with deferredOffer set to false: this
   * implementation has no standby/low-power state, so stream resolution and SDP offer generation both complete before this response is built.
   * @throws {StatusResponseError} With status InvalidCommand if MATTERBRIDGE_STRICT_WEBRTCTRANSPORT=1 and none of videoStreams, audioStreams, videoStreamId or audioStreamId is present (see {@link #isStrictWebRtcTransport}).
   * @throws {StatusResponseError} With status DynamicConstraintError if MATTERBRIDGE_STRICT_WEBRTCTRANSPORT=1 and streamUsage is not present in streamUsagePriorities (see {@link #validateStreamUsage}).
   * @throws {StatusResponseError} With status InvalidInState, AlreadyExists, or DynamicConstraintError if MATTERBRIDGE_STRICT_WEBRTCTRANSPORT=1 (see {@link #resolveStrictStreamLists}/{@link #validateAllocatedStreamIds}).
   * @throws {StatusResponseError} With status InvalidInState if privacy blocks the requested usage.
   * @throws {StatusResponseError} With status ConstraintError if neither videoStreams nor audioStreams is provided or automatically assignable (see {@link #autoAssignStreams}).
   * @throws {StatusResponseError} With status InvalidCommand if both a deprecated single-id field and its modern list counterpart are present (see {@link #validateNoConflictingStreamFields}).
   * @throws {StatusResponseError} With status InvalidInState for an unsupported media kind (see {@link #validateSupportedStreamKinds}).
   */
  override async solicitOffer(request: WebRtcTransportProvider.SolicitOfferRequest): Promise<WebRtcTransportProvider.SolicitOfferResponse> {
    await this.#lockSessionState();
    // Matter 1.6.1 Application Cluster § 11.5.6.1.10: Fail SolicitOffer with INVALID_IN_STATE if hard or soft privacy blocks the requested stream usage.
    this.#checkPrivacy(request.streamUsage);
    // Matter 1.6.1 Application Cluster § 11.5.6.1.10: Fail with INVALID_COMMAND if the VideoStreams or AudioStreams fields are present together with the deprecated VideoStreamID or AudioStreamID fields.
    this.#validateNoConflictingStreamFields(request);
    let videoStreams: number[] | undefined;
    let audioStreams: number[] | undefined;
    if (this.#isStrictWebRtcTransport()) {
      // Matter 1.6.1 Application Cluster § 11.5.6.1: Reject with INVALID_COMMAND; from cluster revision 2 the VideoStreams and AudioStreams fields carry a choice conformance, so at least one stream field is required.
      if (this.#hasNoStreamFields(request)) {
        throw new StatusResponseError(
          `MatterbridgeWebRtcTransportProviderServer.solicitOffer: requires at least one of videoStreams, audioStreams, videoStreamId or audioStreamId to be present (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
          Status.InvalidCommand,
        );
      }
      // Matter 1.6.1 Application Cluster § 11.5.6.1.10: Fail SolicitOffer with DYNAMIC_CONSTRAINT_ERROR if StreamUsage is not found in StreamUsagePriorities.
      this.#validateStreamUsage(request.streamUsage);
      // Matter 1.6.1 Application Cluster § 11.5.6.1.10: Fail SolicitOffer with INVALID_IN_STATE if a requested video or audio stream kind has no allocated streams (including when unsupported).
      this.#validateSupportedStreamKinds(request);
      // Matter 1.6.1 Application Cluster § 11.5.6.1.10: Resolve the requested stream lists, failing with INVALID_IN_STATE, ALREADY_EXISTS or DYNAMIC_CONSTRAINT_ERROR as the allocated-streams checks require.
      ({ videoStreams, audioStreams } = this.#resolveStrictStreamLists(request, request.streamUsage));
    } else {
      // Matter 1.6.1 Application Cluster § 11.5.6.1.10: Fail SolicitOffer with INVALID_IN_STATE if an explicitly requested video or audio stream kind is unsupported.
      this.#validateSupportedStreamKinds(request);
      ({ videoStreams, audioStreams } = this.#resolveStreamLists(request));
      if (!videoStreams?.length && !audioStreams?.length) {
        ({ videoStreams, audioStreams } = this.#autoAssignStreams(request.streamUsage));
      }
    }
    // Matter 1.6.1 Application Cluster § 11.5.6.1: VideoStreams and AudioStreams have choice conformance (.b+), so reject with CONSTRAINT_ERROR when neither resolves to a stream.
    if (!videoStreams?.length && !audioStreams?.length) {
      throw new StatusResponseError(
        `MatterbridgeWebRtcTransportProviderServer.solicitOffer: requires at least one of videoStreams or audioStreams; the camera has no video or audio stream to assign automatically (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.ConstraintError,
      );
    }
    const device = this.endpoint.stateOf(MatterbridgeServer);
    const videoOptions = this.#resolveVideoOptions(videoStreams);
    // Matter 1.6.1 Application Cluster § 11.5.6.1.10: Create a new WebRTCSessionID for the session.
    const webRtcSessionId = this.#allocateWebRtcSessionId();
    const { peerNodeId, fabricIndex } = this.#getPeerInfo();
    // Matter 1.6.1 Application Cluster § 11.5.6.1.10: Create a WebRTCSessionStruct associated with the accessing fabric, using OriginatingEndpointID as PeerEndpointID and the Secure Session Context's peer node id as PeerNodeID.
    this.state.currentSessions = [
      ...this.state.currentSessions,
      {
        id: webRtcSessionId,
        peerNodeId,
        peerEndpointId: request.originatingEndpointId,
        streamUsage: request.streamUsage,
        metadataEnabled: request.metadataEnabled ?? false,
        videoStreams,
        audioStreams,
        // Deprecated but still optionally-present per Matter 1.6.1 Application Cluster § 11.4.5.5 (fields 4/5 of WebRTCSessionStruct),
        // distinct from the VideoStreams/AudioStreams lists above; a legacy client reading CurrentSessions
        // through these fields (rather than the modern lists) should still see the resolved stream.
        videoStreamId: videoStreams?.[0] ?? null,
        audioStreamId: audioStreams?.[0] ?? null,
        fabricIndex,
      },
    ];
    device.log.info(
      `MatterbridgeWebRtcTransportProviderServer.solicitOffer: solicited a WebRTC offer for session ${webRtcSessionId} (stream usage ${request.streamUsage}) (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );

    const requestorEndpoint = await this.#resolvePeerRequestorEndpoint(peerNodeId, fabricIndex, request.originatingEndpointId);
    if (this.#evictIfOverCapacity(webRtcSessionId, requestorEndpoint)) {
      const response = { webRtcSessionId, deferredOffer: false, ...this.#echoDeprecatedStreamIds(request, videoStreams, audioStreams) };
      this.endpoint.emitCommand(WebRtcTransportProvider, 'solicitOffer', request, this.context);
      return response;
    }

    // Matter 1.6.1 Application Cluster § 11.5.6.1.10: Increment ReferenceCount on each used video and audio stream.
    this.#updateStreamReferenceCounts(videoStreams, audioStreams, 1);
    const webRtcPeer = this.#createWebRtcPeer(webRtcSessionId);
    this.internal.sessions.set(webRtcSessionId, webRtcPeer);
    // The media kinds are per request, not per configuration: only the streams the client actually asked for (or that
    // were auto-assigned for it above) get a sendonly transceiver, so the offer never advertises media the client did
    // not request. The resolution follows the client's allocated video stream only when none is configured. They are
    // stored on the session so the later track injection sees the same values.
    const sdp = await webRtcPeer.createOffer({
      offerVideo: !!videoStreams?.length,
      offerAudio: !!audioStreams?.length,
      ...videoOptions,
    });

    if (requestorEndpoint) {
      this.#invokeDeferred(async () => requestorEndpoint.commandsOf(WebRtcTransportRequestorClient).offer({ webRtcSessionId, sdp }), `Offer for session ${webRtcSessionId}`);
      device.log.info(
        `MatterbridgeWebRtcTransportProviderServer.solicitOffer: invoking Offer on the peer's WebRtcTransportRequestor for session ${webRtcSessionId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
    } else {
      device.log.info(
        `MatterbridgeWebRtcTransportProviderServer.solicitOffer: could not reach the peer's WebRtcTransportRequestor; the Offer for session ${webRtcSessionId} was not sent (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
    }

    const response = { webRtcSessionId, deferredOffer: false, ...this.#echoDeprecatedStreamIds(request, videoStreams, audioStreams) };
    this.endpoint.emitCommand(WebRtcTransportProvider, 'solicitOffer', request, this.context);
    return response;
  }

  /**
   * Handles the ProvideOffer command.
   * Records the SDP offer against a new or existing session, applies it to that session's real werift peer
   * connection (see {@link WeriftWebRtcSession}), and, if a WebRtcTransportRequestor is bound to this endpoint,
   * invokes Answer on it with the SDP answer generated by that peer connection. If no requestor is bound yet, the
   * Answer is silently skipped; this implementation has no mechanism to send it later once a binding is established.
   * If a null webRtcSessionId creates a new session that pushes the concurrent session count past
   * {@link MAX_CONCURRENT_SESSIONS}, the command is rejected with a RESOURCE_EXHAUSTED status and the new session is
   * rolled back, per Matter 1.6.1 Application Cluster § 11.5.6.3 — unlike SolicitOffer, which accepts the session and ends it afterwards
   * with OutOfResources (see {@link #evictIfOverCapacity}).
   *
   * @param {WebRtcTransportProvider.ProvideOfferRequest} request - ProvideOffer request payload.
   * @returns {Promise<WebRtcTransportProvider.ProvideOfferResponse>} The session identifier the offer was recorded against.
   * @throws {StatusResponseError} With status NotFound if a non-null webRtcSessionId is not present in currentSessions.
   * @throws {StatusResponseError} With status ResourceExhausted if a null webRtcSessionId would push the concurrent session count past {@link MAX_CONCURRENT_SESSIONS}.
   * @throws {StatusResponseError} With status InvalidCommand if webRtcSessionId is null, MATTERBRIDGE_STRICT_WEBRTCTRANSPORT=1, and none of videoStreams, audioStreams, videoStreamId or audioStreamId is present (see {@link #isStrictWebRtcTransport}).
   * @throws {StatusResponseError} With status DynamicConstraintError if webRtcSessionId is null, MATTERBRIDGE_STRICT_WEBRTCTRANSPORT=1, and streamUsage is not present in streamUsagePriorities (see {@link #validateStreamUsage}).
   * @throws {StatusResponseError} With status InvalidInState, AlreadyExists, or DynamicConstraintError if webRtcSessionId is null and MATTERBRIDGE_STRICT_WEBRTCTRANSPORT=1 (see {@link #resolveStrictStreamLists}/{@link #validateAllocatedStreamIds}).
   * @throws {StatusResponseError} With status InvalidInState if privacy blocks a new session.
   * @throws {StatusResponseError} With status ConstraintError if webRtcSessionId is null and neither videoStreams nor audioStreams is provided or automatically assignable (see {@link #autoAssignStreams}).
   * @throws {StatusResponseError} With status InvalidCommand if webRtcSessionId is null and both a deprecated single-id field and its modern list counterpart are present (see {@link #validateNoConflictingStreamFields}).
   * @throws {StatusResponseError} With status InvalidInState for new sessions with an unsupported media kind (see {@link #validateSupportedStreamKinds}).
   */
  override async provideOffer(request: WebRtcTransportProvider.ProvideOfferRequest): Promise<WebRtcTransportProvider.ProvideOfferResponse> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    let videoOptions: Partial<WeriftOfferOptions>;
    await this.#lockSessionState();
    let webRtcSessionId = request.webRtcSessionId;
    if (webRtcSessionId === null) {
      // Matter 1.6.1 Application Cluster § 11.5.6.3.12: Fail ProvideOffer with INVALID_IN_STATE if hard or soft privacy blocks the requested stream usage.
      this.#checkPrivacy(request.streamUsage ?? StreamUsage.LiveView);
      // Matter 1.6.1 Application Cluster § 11.5.6.3.12: Fail with INVALID_COMMAND if the VideoStreams or AudioStreams fields are present together with the deprecated VideoStreamID or AudioStreamID fields.
      this.#validateNoConflictingStreamFields(request);
      let videoStreams: number[] | undefined;
      let audioStreams: number[] | undefined;
      if (this.#isStrictWebRtcTransport()) {
        // Matter 1.6.1 Application Cluster § 11.5.6.3: Reject with INVALID_COMMAND; from cluster revision 2 the VideoStreams and AudioStreams fields carry a choice conformance, so at least one stream field is required.
        if (this.#hasNoStreamFields(request)) {
          throw new StatusResponseError(
            `MatterbridgeWebRtcTransportProviderServer.provideOffer: requires at least one of videoStreams, audioStreams, videoStreamId or audioStreamId to be present (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
            Status.InvalidCommand,
          );
        }
        // Matter 1.6.1 Application Cluster § 11.5.6.3.12: Fail ProvideOffer with DYNAMIC_CONSTRAINT_ERROR if StreamUsage is not found in StreamUsagePriorities.
        this.#validateStreamUsage(request.streamUsage ?? StreamUsage.LiveView);
        // Matter 1.6.1 Application Cluster § 11.5.6.3.12: Fail ProvideOffer with INVALID_IN_STATE if a requested video or audio stream kind has no allocated streams (including when unsupported).
        this.#validateSupportedStreamKinds(request);
        // Matter 1.6.1 Application Cluster § 11.5.6.3.12: Resolve the requested stream lists, failing with INVALID_IN_STATE, ALREADY_EXISTS or DYNAMIC_CONSTRAINT_ERROR as the allocated-streams checks require.
        ({ videoStreams, audioStreams } = this.#resolveStrictStreamLists(request, request.streamUsage ?? StreamUsage.LiveView));
      } else {
        // Matter 1.6.1 Application Cluster § 11.5.6.3.12: Fail ProvideOffer with INVALID_IN_STATE if an explicitly requested video or audio stream kind is unsupported.
        this.#validateSupportedStreamKinds(request);
        ({ videoStreams, audioStreams } = this.#resolveStreamLists(request));
        if (!videoStreams?.length && !audioStreams?.length) {
          ({ videoStreams, audioStreams } = this.#autoAssignStreams(request.streamUsage ?? StreamUsage.LiveView));
        }
      }
      // Matter 1.6.1 Application Cluster § 11.5.6.3: VideoStreams and AudioStreams have choice conformance (.b+), so reject with CONSTRAINT_ERROR when neither resolves to a stream.
      if (!videoStreams?.length && !audioStreams?.length) {
        throw new StatusResponseError(
          `MatterbridgeWebRtcTransportProviderServer.provideOffer: requires at least one of videoStreams or audioStreams; the camera has no video or audio stream to assign automatically (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
          Status.ConstraintError,
        );
      }
      videoOptions = this.#resolveVideoOptions(videoStreams);
      // Matter 1.6.1 Application Cluster § 11.5.6.3.12: Create a new WebRTCSessionID when the command carries a null WebRTCSessionID.
      webRtcSessionId = this.#allocateWebRtcSessionId();
      const { peerNodeId, fabricIndex } = this.#getPeerInfo();
      // Matter 1.6.1 Application Cluster § 11.5.6.3.12: Create a WebRTCSessionStruct associated with the accessing fabric, using OriginatingEndpointID as PeerEndpointID and the Secure Session Context's peer node id as PeerNodeID.
      this.state.currentSessions = [
        ...this.state.currentSessions,
        {
          id: webRtcSessionId,
          peerNodeId,
          peerEndpointId: request.originatingEndpointId ?? EndpointNumber(0),
          streamUsage: request.streamUsage ?? StreamUsage.LiveView,
          metadataEnabled: request.metadataEnabled ?? false,
          videoStreams,
          audioStreams,
          // See the equivalent comment in solicitOffer above.
          videoStreamId: videoStreams?.[0] ?? null,
          audioStreamId: audioStreams?.[0] ?? null,
          fabricIndex,
        },
      ];

      // Matter 1.6.1 Application Cluster § 11.5.6.3.12: If unable to provide another WebRTC session, respond with a response status of
      // RESOURCE_EXHAUSTED. This is deliberately not SolicitOffer's behavior (Matter 1.6.1 Application Cluster § 11.5.6.1 invokes End with
      // OutOfResources on the peer and still responds successfully — see #evictIfOverCapacity): ProvideOffer rejects
      // the command outright instead, so the session just added above is rolled back to leave no other side effects.
      // The reference counts are not touched here, as they are only incremented below once the session is accepted.
      if (this.state.currentSessions.length > MAX_CONCURRENT_SESSIONS) {
        // Matter 1.6.1 Application Cluster § 11.5.6.3.12: Remove the session just added, so the RESOURCE_EXHAUSTED response does not leave a session in CurrentSessions.
        this.state.currentSessions = this.state.currentSessions.filter((session) => session.id !== webRtcSessionId);
        throw new StatusResponseError(
          `MatterbridgeWebRtcTransportProviderServer.provideOffer: cannot sustain more than MAX_CONCURRENT_SESSIONS (${MAX_CONCURRENT_SESSIONS}) concurrent webRTC sessions (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
          Status.ResourceExhausted,
        );
      }
      // Matter 1.6.1 Application Cluster § 11.5.6.3.12: Increment ReferenceCount only when creating a new session.
      this.#updateStreamReferenceCounts(videoStreams, audioStreams, 1);
      // Matter 1.6.1 Application Cluster § 11.5.6.3.12: Respond with NOT_FOUND if a non-null WebRTCSessionID does not match a value in CurrentSessions.
    } else {
      const existing = this.state.currentSessions.find((session) => session.id === webRtcSessionId);
      if (!existing) {
        throw new StatusResponseError(
          `MatterbridgeWebRtcTransportProviderServer.provideOffer: webRTC session ${webRtcSessionId} is not present in currentSessions (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
          Status.NotFound,
        );
      }
      videoOptions = this.#resolveVideoOptions(existing.videoStreams);
    }
    device.log.info(
      `MatterbridgeWebRtcTransportProviderServer.provideOffer: received an SDP offer for session ${webRtcSessionId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    device.log.debug(
      `MatterbridgeWebRtcTransportProviderServer.provideOffer: received an SDP offer for session ${webRtcSessionId}:\n${request.sdp}\n(endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );

    // oxlint-disable-next-line typescript/no-non-null-assertion -- the session was just created or found above.
    const session = this.state.currentSessions.find((s) => s.id === webRtcSessionId)!;
    const webRtcPeer = this.internal.sessions.get(webRtcSessionId) ?? this.#createWebRtcPeer(webRtcSessionId);
    this.internal.sessions.set(webRtcSessionId, webRtcPeer);
    // The remote offer creates the transceivers. Enable only media selected for this session.
    const sdp = await webRtcPeer.createAnswer(request.sdp, {
      offerVideo: !!session.videoStreams?.length,
      offerAudio: !!session.audioStreams?.length,
      ...videoOptions,
    });

    const requestorEndpoint = await this.#resolvePeerRequestorEndpoint(session.peerNodeId, session.fabricIndex, session.peerEndpointId);
    if (requestorEndpoint) {
      this.#invokeDeferred(async () => requestorEndpoint.commandsOf(WebRtcTransportRequestorClient).answer({ webRtcSessionId, sdp }), `Answer for session ${webRtcSessionId}`);
      device.log.info(
        `MatterbridgeWebRtcTransportProviderServer.provideOffer: invoking Answer on the peer's WebRtcTransportRequestor for session ${webRtcSessionId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
    } else {
      device.log.info(
        `MatterbridgeWebRtcTransportProviderServer.provideOffer: could not reach the peer's WebRtcTransportRequestor; the Answer for session ${webRtcSessionId} was not sent (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
    }

    // Spread into plain arrays first: state's list attributes throw on out-of-bounds index access (e.g. `[0]` on an
    // empty list) instead of returning undefined like a normal JS array.
    const response = {
      webRtcSessionId,
      ...this.#echoDeprecatedStreamIds(request, session.videoStreams && [...session.videoStreams], session.audioStreams && [...session.audioStreams]),
    };
    this.endpoint.emitCommand(WebRtcTransportProvider, 'provideOffer', request, this.context);
    return response;
  }

  /**
   * Handles the ProvideAnswer command.
   * Records the SDP answer received in response to a previously sent offer and applies it to that session's real
   * werift peer connection (see {@link WeriftWebRtcSession}), if one was created by {@link solicitOffer} or
   * {@link provideOffer}.
   *
   * @param {WebRtcTransportProvider.ProvideAnswerRequest} request - ProvideAnswer request payload.
   * @returns {Promise<void>} Resolves once the answer has been recorded and, if applicable, applied.
   * @throws {StatusResponseError} With status NotFound if webRtcSessionId is not present in currentSessions.
   */
  override async provideAnswer(request: WebRtcTransportProvider.ProvideAnswerRequest): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    // Matter 1.6.1 Application Cluster § 11.5.6.5: Respond with NOT_FOUND if WebRTCSessionID does not match an entry in CurrentSessions.
    if (!this.state.currentSessions.some((session) => session.id === request.webRtcSessionId)) {
      throw new StatusResponseError(
        `MatterbridgeWebRtcTransportProviderServer.provideAnswer: webRTC session ${request.webRtcSessionId} is not present in currentSessions (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.NotFound,
      );
    }
    device.log.info(
      `MatterbridgeWebRtcTransportProviderServer.provideAnswer: received an SDP answer for session ${request.webRtcSessionId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    device.log.debug(
      `MatterbridgeWebRtcTransportProviderServer.provideAnswer: received SDP answer for session ${request.webRtcSessionId}:\n${request.sdp}\n(endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );

    const webRtcPeer = this.internal.sessions.get(request.webRtcSessionId);
    if (webRtcPeer) {
      await webRtcPeer.applyAnswer(request.sdp);
    }
    this.endpoint.emitCommand(WebRtcTransportProvider, 'provideAnswer', request, this.context);
  }

  /**
   * Handles the ProvideIceCandidates command.
   * Records the ICE candidates gathered for a session and applies them to that session's real werift peer
   * connection (see {@link WeriftWebRtcSession}), if one was created by {@link solicitOffer} or {@link provideOffer}.
   *
   * mDNS host candidates (`*.local`, e.g. from a browser with WebRTC IP obfuscation enabled) are applied like any
   * other candidate: werift-ice resolves them via a real multicast DNS query before pairing them (see
   * `IceGatherer.addRemoteCandidate` in the werift-ice dependency), so this method does not need to special-case
   * them itself.
   *
   * Candidates are applied concurrently rather than one at a time, and this command does not wait for that
   * application to finish before returning: a browser routinely offers one host candidate per local network
   * interface, and an interface with no multicast route to this peer (e.g. an inactive VPN/virtual adapter) makes
   * its candidate's mDNS resolution run out the full {@link ICE_CANDIDATE_APPLY_TIMEOUT_MS} budget. A sibling
   * candidate on a reachable interface routinely succeeds in milliseconds, so blocking this command's response on
   * every candidate (even applied concurrently) would still needlessly hold the peer waiting on the doomed one for
   * up to {@link ICE_CANDIDATE_APPLY_TIMEOUT_MS} — the same reason {@link #invokeDeferred} does not block
   * SolicitOffer/ProvideOffer's response on the peer's Offer/Answer invoke.
   *
   * @param {WebRtcTransportProvider.ProvideIceCandidatesRequest} request - ProvideIceCandidates request payload.
   * @returns {Promise<void>} Resolves once the candidates have been recorded; their application against the peer
   * connection continues in the background and is only reflected in the log.
   * @throws {StatusResponseError} With status NotFound if webRtcSessionId is not present in currentSessions.
   */
  // oxlint-disable-next-line typescript/require-await
  override async provideIceCandidates(request: WebRtcTransportProvider.ProvideIceCandidatesRequest): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    // Matter 1.6.1 Application Cluster § 11.5.6.6: Respond with NOT_FOUND if WebRTCSessionID does not match an entry in CurrentSessions.
    if (!this.state.currentSessions.some((session) => session.id === request.webRtcSessionId)) {
      throw new StatusResponseError(
        `MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: webRTC session ${request.webRtcSessionId} is not present in currentSessions (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.NotFound,
      );
    }
    // Captured now, rather than read again from `this.endpoint` in the background application below: this behavior
    // instance is ephemeral (see this class's doc comment) and may no longer be valid by the time that code runs.
    const endpointLabel = `${this.endpoint.maybeId}.${this.endpoint.maybeNumber}`;
    device.log.info(
      `MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: received ${request.iceCandidates.length} ICE candidate(s) for session ${request.webRtcSessionId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );

    const webRtcPeer = this.internal.sessions.get(request.webRtcSessionId);
    if (webRtcPeer) {
      // Not awaited: see this method's doc comment for why the command response must not wait on candidate
      // application. Every candidate's own errors/timeouts are caught below, so this can never reject.
      void Promise.allSettled(
        request.iceCandidates.map(async (candidate, index) => {
          const startedAt = Date.now();
          device.log.debug(
            `MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: applying ICE candidate ${index + 1}/${request.iceCandidates.length} for session ${request.webRtcSessionId} ` +
              `(mid=${candidate.sdpMid ?? 'null'}, mLine=${candidate.sdpmLineIndex ?? 'null'}, endOfCandidates=${candidate.candidate.trim() === ''}) ` +
              `(endpoint ${endpointLabel})`,
          );
          try {
            let timeout: NodeJS.Timeout | undefined;
            try {
              await Promise.race([
                webRtcPeer.addIceCandidate(candidate.candidate, candidate.sdpMid, candidate.sdpmLineIndex),
                new Promise<void>((resolve, reject) => {
                  timeout = setTimeout(
                    () =>
                      // No endpoint fragment here: this Error never surfaces on its own, it is only ever stringified into
                      // the warn below, which appends the fragment itself.
                      reject(
                        new Error(`MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: timed out applying an ICE candidate after ${ICE_CANDIDATE_APPLY_TIMEOUT_MS}ms`),
                      ),
                    ICE_CANDIDATE_APPLY_TIMEOUT_MS,
                  );
                }),
              ]);
            } finally {
              clearTimeout(timeout);
            }
            device.log.debug(
              `MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: applied ICE candidate ${index + 1}/${request.iceCandidates.length} for session ${request.webRtcSessionId} ` +
                `in ${Date.now() - startedAt}ms (endpoint ${endpointLabel})`,
            );
          } catch (error) {
            device.log.warn(
              `MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: failed ICE candidate ${index + 1}/${request.iceCandidates.length} for session ${request.webRtcSessionId} after ${Date.now() - startedAt}ms ` +
                `with ${String(error)} (endpoint ${endpointLabel})`,
            );
          }
        }),
      );

      // Matter 1.6.1 Application Cluster § 11.4.3.2: the camera is the side expected to trickle via ICECandidates. The peer's own
      // candidates arriving here are the signal that it has applied our SDP, so replying is safe — see
      // #trickleLocalIceCandidates. Deferred for the same reason as the Offer/Answer invokes: the command response
      // must reach the peer first.
      const session = this.state.currentSessions.find((candidateSession) => candidateSession.id === request.webRtcSessionId);
      if (session && !this.internal.trickledSessions.has(request.webRtcSessionId)) {
        this.internal.trickledSessions.add(request.webRtcSessionId);
        this.#invokeDeferred(async () => {
          const requestorEndpoint = await this.#resolvePeerRequestorEndpoint(session.peerNodeId, session.fabricIndex, session.peerEndpointId);
          if (requestorEndpoint) await this.#trickleLocalIceCandidates(requestorEndpoint, request.webRtcSessionId, webRtcPeer);
        }, `ICECandidates for session ${request.webRtcSessionId}`);
      }
    }
    this.endpoint.emitCommand(WebRtcTransportProvider, 'provideIceCandidates', request, this.context);
  }

  /**
   * Handles the EndSession command.
   * Removes the session from currentSessions and closes its real werift peer connection, if one was created by
   * {@link solicitOffer}.
   *
   * @param {WebRtcTransportProvider.EndSessionRequest} request - EndSession request payload.
   * @throws {StatusResponseError} With status NotFound if webRtcSessionId is not present in currentSessions.
   */
  override async endSession(request: WebRtcTransportProvider.EndSessionRequest): Promise<void> {
    await this.#lockSessionState();
    const device = this.endpoint.stateOf(MatterbridgeServer);
    const session = this.state.currentSessions.find((session) => session.id === request.webRtcSessionId);
    // Matter 1.6.1 Application Cluster § 11.5.6.7.3: Fail EndSession with NOT_FOUND if WebRTCSessionID does not match a value in CurrentSessions.
    if (!session) {
      throw new StatusResponseError(
        `MatterbridgeWebRtcTransportProviderServer.endSession: webRTC session ${request.webRtcSessionId} is not present in currentSessions (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.NotFound,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.5.6.7.3: Decrement ReferenceCount on each used video and audio stream.
    this.#updateStreamReferenceCounts(session.videoStreams, session.audioStreams, -1);
    // Matter 1.6.1 Application Cluster § 11.5.6.7.3: Remove the entry for WebRTCSessionID from CurrentSessions.
    this.state.currentSessions = this.state.currentSessions.filter((session) => session.id !== request.webRtcSessionId);
    this.internal.trickledSessions.delete(request.webRtcSessionId);
    const webRtcPeer = this.internal.sessions.get(request.webRtcSessionId);
    if (webRtcPeer) {
      this.internal.sessions.delete(request.webRtcSessionId);
      await webRtcPeer.close();
    }
    device.log.info(
      `MatterbridgeWebRtcTransportProviderServer.endSession: ended webRTC session ${request.webRtcSessionId} (reason ${request.reason}) (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    this.endpoint.emitCommand(WebRtcTransportProvider, 'endSession', request, this.context);
  }

  /**
   * Closes every WebRTC session of this endpoint, e.g. from the plugin's onShutdown (see {@link closeWebRtcSessions}).
   * Only the sessions owned by this endpoint are touched: each session is removed from currentSessions, its stream
   * reference counts are released as EndSession does, and its werift peer connection (with its ffmpeg processes) is
   * closed. A session whose close fails is logged and does not prevent the others from closing.
   *
   * @returns {Promise<void>} Resolves once every session of this endpoint has been closed.
   */
  async closeAllSessions(): Promise<void> {
    await this.#lockSessionState();
    const device = this.endpoint.stateOf(MatterbridgeServer);
    for (const session of this.state.currentSessions) this.#updateStreamReferenceCounts(session.videoStreams, session.audioStreams, -1);
    this.state.currentSessions = [];
    this.internal.trickledSessions.clear();
    const webRtcPeers = [...this.internal.sessions.entries()];
    this.internal.sessions.clear();
    const results = await Promise.allSettled(webRtcPeers.map(async ([, webRtcPeer]) => webRtcPeer.close()));
    for (const [index, result] of results.entries()) {
      if (result.status === 'rejected') {
        device.log.error(
          `MatterbridgeWebRtcTransportProviderServer.closeAllSessions: failed to close webRTC session ${webRtcPeers[index][0]}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        );
      }
    }
    device.log.info(
      `MatterbridgeWebRtcTransportProviderServer.closeAllSessions: closed ${webRtcPeers.length} webRTC session(s) (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
  }
}

// Freeze the prototype so the methods of this class cannot be patched
protectPrototype(MatterbridgeWebRtcTransportProviderServer);

/**
 * matter.js's own Behavior subclasses declare Internal/State/Events this way (see e.g. @matter/node's
 * SubscriptionsServer.ts); it's how the framework resolves `this.internal`'s type, so an ES module can't replace it.
 */
// oxlint-disable-next-line typescript-eslint/no-namespace
export namespace MatterbridgeWebRtcTransportProviderServer {
  /** Configuration and cluster attributes for the WebRTC transport provider. */
  export class State extends WebRtcTransportProviderServer.State {
    /** Media negotiation and source options for WebRTC sessions; source injection is disabled by default. */
    weriftOfferOptions: WeriftOfferOptions = { offerVideo: true, offerAudio: true, videoSource: 'none', audioSource: 'none' };
  }

  /**
   * Internal (endpoint-scoped, not instance-scoped) state for {@link MatterbridgeWebRtcTransportProviderServer}.
   */
  export class Internal {
    /** The next WebRTC session identifier candidate, retained across ephemeral behavior agents. */
    nextWebRtcSessionId = 0;

    /**
     * The real werift peer connection wrappers backing each session in {@link WebRtcTransportProvider.State.currentSessions},
     * keyed by WebRTC session id.
     */
    sessions = new Map<number, WeriftWebRtcSession>();

    /**
     * The session ids this provider has already trickled its own ICE candidates to, so a peer that sends
     * ProvideICECandidates more than once for a session does not get the same candidate list sent back each time.
     */
    trickledSessions = new Set<number>();
  }
  // The class is already defined, so the compiler-generated namespace fallback (`Foo || (Foo = {})`) is unreachable.
  /* v8 ignore next 1 */
}

/**
 * Creates a default WebRtcTransportProvider cluster server on the given endpoint.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to create the WebRtcTransportProvider cluster server on.
 * @param {WeriftOfferOptions} [weriftOfferOptions] - The media negotiation and source options; defaults to both media kinds with source injection disabled.
 * @returns {MatterbridgeEndpoint} The endpoint with the WebRtcTransportProvider cluster server created.
 */
export function createDefaultWebRtcTransportProviderClusterServer(
  endpoint: MatterbridgeEndpoint,
  weriftOfferOptions: WeriftOfferOptions = { offerVideo: true, offerAudio: true, videoSource: 'none', audioSource: 'none' },
): MatterbridgeEndpoint {
  endpoint.behaviors.require(MatterbridgeWebRtcTransportProviderServer, { currentSessions: [], weriftOfferOptions });
  return endpoint;
}

/**
 * Closes every WebRTC session of a device: on the device endpoint itself and on its child endpoints (a Floodlight
 * Camera or a Video Doorbell has its WebRtcTransportProvider cluster on the camera child). Each endpoint closes only
 * its own sessions (see {@link MatterbridgeWebRtcTransportProviderServer.closeAllSessions}), so a plugin closes its
 * own sessions without affecting other plugins. A device without the cluster is skipped, so a plugin can call this
 * for all its devices in onShutdown, before super.onShutdown() which clears the registered devices:
 *
 * ```typescript
 * for (const device of this.getDevices()) await closeWebRtcSessions(device);
 * await super.onShutdown(reason);
 * ```
 *
 * @param {MatterbridgeEndpoint} device - The device whose WebRTC sessions to close.
 * @returns {Promise<void>} Resolves once every WebRTC session of the device has been closed.
 */
export async function closeWebRtcSessions(device: MatterbridgeEndpoint): Promise<void> {
  await Promise.all(
    [device, ...device.getChildEndpoints()]
      .filter((endpoint) => endpoint.behaviors.has(MatterbridgeWebRtcTransportProviderServer))
      .map(async (endpoint) => endpoint.act(async (agent) => agent.get(MatterbridgeWebRtcTransportProviderServer).closeAllSessions())),
  );
}
