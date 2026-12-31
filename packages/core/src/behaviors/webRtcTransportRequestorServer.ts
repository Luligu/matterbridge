/**
 * @file packages/core/src/behaviors/webRtcTransportRequestorServer.ts
 * @description This file contains the helper that creates a default WebRtcTransportRequestor cluster server on a MatterbridgeEndpoint.
 * @author Luca Liguori
 * @contributor Ludovic BOUÉ
 * @created 2026-07-20
 * @version 1.0.0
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

import { WebRtcTransportRequestorServer } from '@matter/node/behaviors/web-rtc-transport-requestor';
import { WebRtcTransportRequestor } from '@matter/types/clusters/web-rtc-transport-requestor';

import type { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import { protectPrototype } from '../protectPrototypes.js';
import { MatterbridgeServer } from './matterbridgeServer.js';

/** Notifies command subscribers after the default WebRTC requestor handles signaling. */
export class MatterbridgeWebRtcTransportRequestorServer extends WebRtcTransportRequestorServer {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;

  /**
   * Handles Offer and notifies command subscribers after successful processing.
   *
   * @param {WebRtcTransportRequestor.OfferRequest} request - The command payload.
   * @returns {Promise<void>} Resolves after processing and notifying subscribers.
   */
  override async offer(request: WebRtcTransportRequestor.OfferRequest): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeWebRtcTransportRequestorServer: received an SDP offer for session ${request.webRtcSessionId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    // Matter 1.6.1 Application Cluster § 11.6.5.1: Respond with NOT_FOUND if WebRTCSessionID does not match an entry in CurrentSessions for the accessing fabric and PeerNodeID.
    await super.offer(request);
    this.endpoint.emitCommand(WebRtcTransportRequestor, 'offer', request, this.context);
  }

  /**
   * Handles Answer and notifies command subscribers after successful processing.
   *
   * @param {WebRtcTransportRequestor.AnswerRequest} request - The command payload.
   * @returns {Promise<void>} Resolves after processing and notifying subscribers.
   */
  override async answer(request: WebRtcTransportRequestor.AnswerRequest): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeWebRtcTransportRequestorServer: received an SDP answer for session ${request.webRtcSessionId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    // Matter 1.6.1 Application Cluster § 11.6.5.2: Respond with NOT_FOUND if WebRTCSessionID does not match an entry in CurrentSessions for the accessing fabric and PeerNodeID.
    await super.answer(request);
    this.endpoint.emitCommand(WebRtcTransportRequestor, 'answer', request, this.context);
  }

  /**
   * Handles IceCandidates and notifies command subscribers after successful processing.
   *
   * @param {WebRtcTransportRequestor.IceCandidatesRequest} request - The command payload.
   * @returns {Promise<void>} Resolves after processing and notifying subscribers.
   */
  override async iceCandidates(request: WebRtcTransportRequestor.IceCandidatesRequest): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeWebRtcTransportRequestorServer: received ${request.iceCandidates.length} ICE candidate(s) for session ${request.webRtcSessionId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    // Matter 1.6.1 Application Cluster § 11.6.5.3: Respond with NOT_FOUND if WebRTCSessionID does not match an entry in CurrentSessions for the accessing fabric and PeerNodeID.
    await super.iceCandidates(request);
    this.endpoint.emitCommand(WebRtcTransportRequestor, 'iceCandidates', request, this.context);
  }

  /**
   * Handles End and notifies command subscribers after successful processing.
   *
   * @param {WebRtcTransportRequestor.EndRequest} request - The command payload.
   * @returns {Promise<void>} Resolves after processing and notifying subscribers.
   */
  override async end(request: WebRtcTransportRequestor.EndRequest): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(
      `MatterbridgeWebRtcTransportRequestorServer: ending session ${request.webRtcSessionId} with reason ${request.reason} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    // Matter 1.6.1 Application Cluster § 11.6.5.4.3: Respond with NOT_FOUND if WebRTCSessionID does not match an entry in CurrentSessions for the accessing fabric and PeerNodeID; otherwise remove that entry.
    await super.end(request);
    this.endpoint.emitCommand(WebRtcTransportRequestor, 'end', request, this.context);
  }
}

// Freeze the prototype so the methods of this class cannot be patched
protectPrototype(MatterbridgeWebRtcTransportRequestorServer);

/**
 * Creates a default WebRtcTransportRequestor cluster server on the given endpoint, using matter.js's own default
 * implementation with command subscription notifications: it validates incoming Offer/Answer/
 * IceCandidates/End invokes against the session's originating fabric and peer node, tracks live sessions in the
 * currentSessions attribute, and re-emits the signaling through its Events observables, so a real WebRTC peer
 * connection could be driven from those events. This example does not subscribe to those events, so it only
 * bookkeeps sessions without applying the signaling to a real peer connection; see
 * `MatterbridgeWebRtcTransportProviderServer` in `src/behaviors/webRtcTransportProviderServer.ts` for the provider
 * side, which does drive a real werift peer connection.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to create the WebRtcTransportRequestor cluster server on.
 * @returns {MatterbridgeEndpoint} The endpoint with the WebRtcTransportRequestor cluster server created.
 */
export function createDefaultWebRtcTransportRequestorClusterServer(endpoint: MatterbridgeEndpoint): MatterbridgeEndpoint {
  endpoint.behaviors.require(MatterbridgeWebRtcTransportRequestorServer, { currentSessions: [] });
  return endpoint;
}
