/**
 * @file packages/core/src/behaviors/cameraAvStreamManagementServer.ts
 * @description This file contains the MatterbridgeCameraAvStreamManagementServer class of Matterbridge.
 * @author Luca Liguori
 * @contributor Ludovic BOUÉ
 * @created 2026-07-13
 * @version 2.2.0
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

import { CameraAvStreamManagementServer } from '@matter/node/behaviors/camera-av-stream-management';
import { WebRtcTransportProviderServer } from '@matter/node/behaviors/web-rtc-transport-provider';
import { CameraAvStreamManagement } from '@matter/types/clusters/camera-av-stream-management';
import { StatusResponseError } from '@matter/types/common';
import { Status, StreamUsage, ThreeLevelAuto, type Viewport } from '@matter/types/globals';

import type { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import { MatterbridgeServer } from './matterbridgeServer.js';
import { captureSnapshot, TEST_SNAPSHOT_SOURCE } from './snapshot.js';
import type { WeriftOfferOptions } from './weriftSession.js';

/**
 * Valid AudioStreamAllocate BitDepth values per Matter 1.6.1 Application Cluster § 11.2.8.1 ("8, 16, 24, 32").
 * This is a discrete set rather than a simple min/max range, so matter.js does not enforce it automatically.
 */
const AUDIO_STREAM_BIT_DEPTHS = [8, 16, 24, 32];

/**
 * Returns the numeric member values of a matter.js numeric enum object, ignoring the reverse string mappings
 * TypeScript generates alongside them.
 *
 * @param {Record<string, number | string>} enumObject - The enum object to read member values from.
 * @returns {number[]} The enum's numeric member values.
 */
function numericEnumValues(enumObject: Record<string, number | string>): number[] {
  return Object.values(enumObject).filter((value): value is number => typeof value === 'number');
}

/** Valid AudioCodecEnum member values; unlike ImageCodec, matter.js does not reject unknown AudioCodec values before the command handler runs. */
const AUDIO_CODECS = numericEnumValues(CameraAvStreamManagement.AudioCodec);

/** Valid VideoCodecEnum member values; unlike ImageCodec, matter.js does not reject unknown VideoCodec values before the command handler runs. */
const VIDEO_CODECS = numericEnumValues(CameraAvStreamManagement.VideoCodec);

/** Highest stream identifier allocated before the Matter-mandated wrap to zero (§ 11.2.6.15–17). */
const MAX_STREAM_ID = 0xfffe;

/**
 * Allocates the next video, audio, or snapshot stream identifier according to Matter 1.6.1 Application Cluster
 * § 11.2.6.15 (VideoStreamID), § 11.2.6.16 (AudioStreamID), and § 11.2.6.17 (SnapshotStreamID).
 *
 * Identifiers start at zero, increase monotonically by 1 for each new allocation, wrap to 0 past 65534, and skip any
 * identifier currently in use.
 *
 * @param {number} nextCandidate - The next monotonically increasing identifier candidate.
 * @param {ReadonlySet<number>} activeStreamIds - Identifiers belonging to currently allocated streams.
 * @param {string} [exhaustedMessage] - Error message used when every allocatable identifier is active.
 * @returns {{ streamId: number; nextCandidate: number }} The allocated identifier and the following candidate.
 * @throws {StatusResponseError} With status ResourceExhausted if every allocatable identifier is active.
 */
export function allocateStreamId(
  nextCandidate: number,
  activeStreamIds: ReadonlySet<number>,
  exhaustedMessage: string = 'No stream identifier is available',
): { streamId: number; nextCandidate: number } {
  const firstCandidate = nextCandidate;
  let candidate = firstCandidate;

  do {
    const followingCandidate = candidate >= MAX_STREAM_ID ? 0 : candidate + 1;
    if (!activeStreamIds.has(candidate)) return { streamId: candidate, nextCandidate: followingCandidate };
    candidate = followingCandidate;
  } while (candidate !== firstCandidate);

  // Matter 1.6.1 Application Cluster § 11.2.6.15, § 11.2.6.16, § 11.2.6.17: Every allocatable stream ID (0..65534) is active; fail with RESOURCE_EXHAUSTED.
  throw new StatusResponseError(exhaustedMessage, Status.ResourceExhausted);
}

/**
 * Computes the next candidate stream identifier after the highest ID present in a list of restored streams,
 * wrapping past 65534 to 0. Returns 0 when the list is empty.
 *
 * @param {readonly number[]} streamIds - Currently allocated stream identifiers.
 * @returns {number} The next candidate stream identifier.
 */
function nextStreamIdAfter(streamIds: readonly number[]): number {
  return streamIds.length === 0 ? 0 : (Math.max(...streamIds) + 1) % (MAX_STREAM_ID + 1);
}

/** Encoder modes advertised by default, largest first: one for each resolution the WebRTC session can send. */
const DEFAULT_VIDEO_MODES: readonly CameraAvStreamManagement.RateDistortionTradeOffPoints[] = [
  { codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 1920, height: 1080 }, minBitRate: 1_000_000 },
  { codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 1280, height: 960 }, minBitRate: 700_000 },
  { codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 1280, height: 720 }, minBitRate: 500_000 },
  { codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 640, height: 480 }, minBitRate: 250_000 },
  { codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 640, height: 360 }, minBitRate: 200_000 },
  { codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 320, height: 240 }, minBitRate: 150_000 },
];

/** Maximum used for an unsupported fixed resolution: the size the WebRTC session falls back to. */
const FALLBACK_VIDEO_RESOLUTION: CameraAvStreamManagement.VideoResolution = { width: 640, height: 360 };

/** Capabilities advertised for the video sent with a given `videoResolution` setting. */
export interface DefaultVideoCapabilities {
  /** Sensor parameters: the maximum resolution, at 60 fps. */
  videoSensorParams: CameraAvStreamManagement.VideoSensorParams;
  /** Minimum viewport: the smallest supported resolution. */
  minViewportResolution: CameraAvStreamManagement.VideoResolution;
  /** Encoder modes that fit the maximum resolution, largest first. */
  rateDistortionTradeOffPoints: CameraAvStreamManagement.RateDistortionTradeOffPoints[];
}

/**
 * Returns the maximum resolution set by a fixed `videoResolution`.
 *
 * @param {string} [videoResolution] - The configured resolution, e.g. "1280x720".
 * @returns {CameraAvStreamManagement.VideoResolution | undefined} The maximum resolution (640x360 for an unsupported value), or undefined when unset or `auto`.
 */
export function maxVideoResolution(videoResolution?: string): CameraAvStreamManagement.VideoResolution | undefined {
  if (!videoResolution || videoResolution === 'auto') return undefined;
  return DEFAULT_VIDEO_MODES.find(({ resolution }) => `${resolution.width}x${resolution.height}` === videoResolution)?.resolution ?? FALLBACK_VIDEO_RESOLUTION;
}

/**
 * Checks both dimensions of a resolution against a maximum.
 *
 * @param {CameraAvStreamManagement.VideoResolution} resolution - The resolution to check.
 * @param {CameraAvStreamManagement.VideoResolution} [maximum] - The maximum resolution; no limit when omitted.
 * @returns {boolean} Whether the resolution fits.
 */
export function fitsVideoResolution(resolution: CameraAvStreamManagement.VideoResolution, maximum?: CameraAvStreamManagement.VideoResolution): boolean {
  return maximum === undefined || (resolution.width <= maximum.width && resolution.height <= maximum.height);
}

/**
 * Returns the default video capabilities of a camera. A fixed `videoResolution` is the maximum the camera advertises,
 * so a controller never allocates a stream larger than the video it will receive.
 *
 * @param {string} [videoResolution] - The configured resolution; unset or `auto` advertises every supported resolution.
 * @returns {DefaultVideoCapabilities} The sensor parameters, minimum viewport and encoder modes to advertise.
 */
export function defaultVideoCapabilities(videoResolution?: string): DefaultVideoCapabilities {
  const maximum = maxVideoResolution(videoResolution) ?? DEFAULT_VIDEO_MODES[0].resolution;
  return {
    videoSensorParams: { sensorWidth: maximum.width, sensorHeight: maximum.height, maxFps: 60 },
    minViewportResolution: { width: 320, height: 240 },
    rateDistortionTradeOffPoints: DEFAULT_VIDEO_MODES.filter(({ resolution }) => fitsVideoResolution(resolution, maximum)).map(({ codec, resolution, minBitRate }) => ({
      codec,
      resolution: { width: resolution.width, height: resolution.height },
      minBitRate,
    })),
  };
}

/**
 * Checks the codec, both dimensions and bitrate floor of an encoder mode against the stream's limits.
 *
 * @param {CameraAvStreamManagement.RateDistortionTradeOffPoints} point - Advertised encoder mode (§ 11.2.6.8).
 * @param {CameraAvStreamManagement.VideoStreamAllocateRequest} stream - Requested or allocated stream (§ 11.2.8.4).
 * @returns {boolean} Whether the mode can satisfy this stream.
 */
export function matchesVideoStream(point: CameraAvStreamManagement.RateDistortionTradeOffPoints, stream: CameraAvStreamManagement.VideoStreamAllocateRequest): boolean {
  return (
    point.codec === stream.videoCodec &&
    point.resolution.width >= stream.minResolution.width &&
    point.resolution.width <= stream.maxResolution.width &&
    point.resolution.height >= stream.minResolution.height &&
    point.resolution.height <= stream.maxResolution.height &&
    point.minBitRate <= stream.maxBitRate
  );
}

/**
 * Snapshot capture source configured directly on the CameraAvStreamManagement cluster (see
 * MatterbridgeCameraAvStreamManagementServer.State), for devices without a WebRtcTransportProvider cluster to derive
 * it from: the synthetic ffmpeg test pattern (`test`), a local capture device (`webcam`), or an RTSP stream (`rtsp`).
 */
export type SnapshotSource = 'test' | 'webcam' | 'rtsp';

/**
 * Narrows a sibling WebRtcTransportProvider behavior state to one carrying Matterbridge's `weriftOfferOptions`
 * (see MatterbridgeWebRtcTransportProviderServer.State). Kept as a structural guard instead of importing that
 * server class, which already imports this module and would otherwise create an import cycle.
 *
 * @param {object} state - The WebRtcTransportProvider behavior state read from the endpoint.
 * @returns {boolean} True if the state carries `weriftOfferOptions`.
 */
function hasWeriftOfferOptions(state: object): state is { weriftOfferOptions: WeriftOfferOptions } {
  return 'weriftOfferOptions' in state && typeof state.weriftOfferOptions === 'object' && state.weriftOfferOptions !== null;
}

type OverlaySettings = Pick<CameraAvStreamManagement.VideoStreamModifyRequest, 'watermarkEnabled' | 'osdEnabled'>;
// matter.js exposes command 0x09 at runtime but omits its request type from the cluster declarations.
type SnapshotStreamModifyRequest = OverlaySettings & { snapshotStreamId: number };

/** Featured matter.js base of {@link MatterbridgeCameraAvStreamManagementServer}; also the base of its State, so feature-gated attributes keep their types. */
const MatterbridgeCameraAvStreamManagementServerBase = CameraAvStreamManagementServer.with(
  CameraAvStreamManagement.Feature.Video,
  CameraAvStreamManagement.Feature.Audio,
  CameraAvStreamManagement.Feature.Snapshot,
  CameraAvStreamManagement.Feature.Privacy,
  CameraAvStreamManagement.Feature.Watermark,
  CameraAvStreamManagement.Feature.OnScreenDisplay,
);

/**
 * Camera AV Stream Management server shared by Camera and its audio and snapshot variants.
 */
export class MatterbridgeCameraAvStreamManagementServer extends MatterbridgeCameraAvStreamManagementServerBase {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;
  declare readonly state: MatterbridgeCameraAvStreamManagementServer.State;
  declare protected internal: MatterbridgeCameraAvStreamManagementServer.Internal;

  /**
   * Allocates the next unique video stream identifier.
   *
   * @returns {number} The allocated VideoStreamID.
   * @throws {StatusResponseError} With status ResourceExhausted if every allocatable identifier is active.
   */
  #allocateVideoStreamId(): number {
    const activeIds = new Set(this.state.allocatedVideoStreams.map((stream) => stream.videoStreamId));
    // Matter 1.6.1 Application Cluster § 11.2.6.15: Increment VideoStreamID until it matches no allocated stream, wrapping to 0 past 65534.
    const allocation = allocateStreamId(
      this.internal.nextVideoStreamId,
      activeIds,
      `MatterbridgeCameraAvStreamManagementServer: no video stream identifier is available (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    this.internal.nextVideoStreamId = allocation.nextCandidate;
    return allocation.streamId;
  }

  /**
   * Allocates the next unique audio stream identifier.
   *
   * @returns {number} The allocated AudioStreamID.
   * @throws {StatusResponseError} With status ResourceExhausted if every allocatable identifier is active.
   */
  #allocateAudioStreamId(): number {
    const activeIds = new Set(this.state.allocatedAudioStreams.map((stream) => stream.audioStreamId));
    // Matter 1.6.1 Application Cluster § 11.2.6.16: Increment AudioStreamID until it matches no allocated stream, wrapping to 0 past 65534.
    const allocation = allocateStreamId(
      this.internal.nextAudioStreamId,
      activeIds,
      `MatterbridgeCameraAvStreamManagementServer: no audio stream identifier is available (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    this.internal.nextAudioStreamId = allocation.nextCandidate;
    return allocation.streamId;
  }

  /**
   * Allocates the next unique snapshot stream identifier.
   *
   * @returns {number} The allocated SnapshotStreamID.
   * @throws {StatusResponseError} With status ResourceExhausted if every allocatable identifier is active.
   */
  #allocateSnapshotStreamId(): number {
    const activeIds = new Set(this.state.allocatedSnapshotStreams.map((stream) => stream.snapshotStreamId));
    // Matter 1.6.1 Application Cluster § 11.2.6.17: Increment SnapshotStreamID until it matches no allocated stream, wrapping to 0 past 65534.
    const allocation = allocateStreamId(
      this.internal.nextSnapshotStreamId,
      activeIds,
      `MatterbridgeCameraAvStreamManagementServer: no snapshot stream identifier is available (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    this.internal.nextSnapshotStreamId = allocation.nextCandidate;
    return allocation.streamId;
  }

  /**
   * @param {OverlaySettings} settings - Overlay settings requested during allocation.
   * @returns {OverlaySettings} Supported overlay fields, initially off unless requested.
   */
  #overlaySettings(settings: OverlaySettings): OverlaySettings {
    const { watermarkEnabled = false, osdEnabled = false } = settings;
    return {
      ...(this.features.watermark && { watermarkEnabled }),
      ...(this.features.onScreenDisplay && { osdEnabled }),
    };
  }

  /**
   * Recomputes the ReferenceCount of the allocated streams restored from storage, as Matter 1.6.1 Application Cluster
   * § 11.2.6.11.13 (video), § 11.2.6.12.8 (audio) and § 11.2.6.13.7 (snapshot) require: "The node SHALL recompute this
   * field to reflect the correct value at runtime (e.g., when restored from a persisted value after a reboot)". The
   * allocated streams are non-volatile, but the WebRTC sessions that reference them (CurrentSessions) are not, so no
   * stream is in use at startup and every count is reset to 0. Without this, a count persisted while a session was
   * still open (e.g. one the controller abandoned without EndSession) survives the restart, and the stream can never
   * be deallocated (VideoStreamDeallocate / AudioStreamDeallocate / SnapshotStreamDeallocate fail with INVALID_IN_STATE).
   * The counts are updated in place, as MatterbridgeWebRtcTransportProviderServer does, and only where they are stale.
   */
  #resetReferenceCounts(): void {
    if (this.features.video) {
      // Matter 1.6.1 Application Cluster § 11.2.6.11.13: Recompute ReferenceCount after a restart; no session is using a restored video stream.
      for (const stream of this.state.allocatedVideoStreams) if (stream.referenceCount > 0) stream.referenceCount = 0;
    }
    if (this.features.audio) {
      // Matter 1.6.1 Application Cluster § 11.2.6.12.8: Recompute ReferenceCount after a restart; no session is using a restored audio stream.
      for (const stream of this.state.allocatedAudioStreams) if (stream.referenceCount > 0) stream.referenceCount = 0;
    }
    if (this.features.snapshot) {
      // Matter 1.6.1 Application Cluster § 11.2.6.13.7: Recompute ReferenceCount after a restart; nothing is using a restored snapshot stream.
      for (const stream of this.state.allocatedSnapshotStreams) if (stream.referenceCount > 0) stream.referenceCount = 0;
    }
  }

  /**
   * Drops the restored video streams that no encoder mode can serve anymore, since the advertised modes change with
   * the `videoResolution` setting. Every other stream is kept, as AllocatedVideoStreams is non-volatile
   * (Matter 1.6.1 Application Cluster § 11.2.7).
   */
  #dropStaleVideoStreams(): void {
    const { allocatedVideoStreams, rateDistortionTradeOffPoints: points } = this.state;
    if (points.length === 0) return;
    const kept = allocatedVideoStreams.filter((stream) => points.some((point) => matchesVideoStream(point, stream)));
    // Matter 1.6.1 Application Cluster § 11.2.7.6, § 11.2.8.4.12: Keep in AllocatedVideoStreams only streams supported by RateDistortionTradeOffPoints.
    if (kept.length < allocatedVideoStreams.length) this.state.allocatedVideoStreams = kept;
  }

  /**
   * Prepares the state restored from storage: recomputes the ReferenceCount of every restored stream (see
   * {@link #resetReferenceCounts}), resets a Viewport that lies outside the sensor, drops the video streams that no
   * encoder mode can serve (see {@link #dropStaleVideoStreams}) and continues the stream ids past the restored ones.
   *
   * It never allocates a stream: only the controller does, with VideoStreamAllocate, AudioStreamAllocate and
   * SnapshotStreamAllocate (Matter 1.6.1 Application Cluster § 11.2.1.1).
   */
  override initialize(): void {
    // Matter 1.6.1 Application Cluster § 11.2.6.11.13, § 11.2.6.12.8, § 11.2.6.13.7: Recompute every ReferenceCount restored from a persisted value.
    this.#resetReferenceCounts();

    if (this.features.video) {
      const { viewport, videoSensorParams } = this.state;
      const { sensorWidth, sensorHeight } = videoSensorParams;
      // Matter 1.6.1 Application Cluster § 11.2.7.25: Viewport lies within the SensorWidth x SensorHeight plane.
      if (viewport.x2 > sensorWidth || viewport.y2 > sensorHeight) this.state.viewport = { x1: 0, y1: 0, x2: sensorWidth, y2: sensorHeight };
      // Matter 1.6.1 Application Cluster § 11.2.7.6, § 11.2.8.4.12: Drop restored AllocatedVideoStreams entries no longer supported by RateDistortionTradeOffPoints.
      this.#dropStaleVideoStreams();
      // Matter 1.6.1 Application Cluster § 11.2.6.15: Continue VideoStreamID allocation past any restored stream IDs.
      this.internal.nextVideoStreamId = nextStreamIdAfter(this.state.allocatedVideoStreams.map((stream) => stream.videoStreamId));
    }
    if (this.features.audio) {
      // Matter 1.6.1 Application Cluster § 11.2.6.16: Continue AudioStreamID allocation past any restored stream IDs.
      this.internal.nextAudioStreamId = nextStreamIdAfter(this.state.allocatedAudioStreams.map((stream) => stream.audioStreamId));
    }
    if (this.features.snapshot) {
      // Matter 1.6.1 Application Cluster § 11.2.6.17: Continue SnapshotStreamID allocation past any restored stream IDs.
      this.internal.nextSnapshotStreamId = nextStreamIdAfter(this.state.allocatedSnapshotStreams.map((stream) => stream.snapshotStreamId));
    }
  }

  /**
   * Handles the SetStreamPriorities command.
   * Sets the relative priorities of the various stream usages on the camera.
   *
   * @param {CameraAvStreamManagement.SetStreamPrioritiesRequest} request - SetStreamPriorities request payload.
   * @throws {StatusResponseError} With status InvalidInState if a snapshot, video, or audio stream is currently allocated.
   * @throws {StatusResponseError} With status DynamicConstraintError if streamPriorities contains an unsupported stream usage.
   * @throws {StatusResponseError} With status AlreadyExists if streamPriorities contains a duplicate value.
   */
  override setStreamPriorities(request: CameraAvStreamManagement.SetStreamPrioritiesRequest): void {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    // Matter 1.6.1 Application Cluster § 11.2.8.12.2: Fail SetStreamPriorities with INVALID_IN_STATE if any entry exists in AllocatedSnapshotStreams, AllocatedVideoStreams or AllocatedAudioStreams.
    if (
      (this.features.snapshot && this.state.allocatedSnapshotStreams.length > 0) ||
      (this.features.video && this.state.allocatedVideoStreams.length > 0) ||
      (this.features.audio && this.state.allocatedAudioStreams.length > 0)
    ) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: setStreamPriorities cannot be invoked while snapshot, video or audio streams are allocated (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.InvalidInState,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.12.2: Fail SetStreamPriorities with DYNAMIC_CONSTRAINT_ERROR if a requested StreamPriorities value is not found in SupportedStreamUsages.
    if (!request.streamPriorities.every((usage) => this.state.supportedStreamUsages.includes(usage))) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: streamPriorities shall only contain entries found in supportedStreamUsages (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.DynamicConstraintError,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.12.2: Fail SetStreamPriorities with ALREADY_EXISTS if StreamPriorities contains duplicate stream usages.
    if (new Set(request.streamPriorities).size !== request.streamPriorities.length) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: streamPriorities shall not contain duplicate values (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.AlreadyExists,
      );
    }
    device.log.info(
      `MatterbridgeCameraAvStreamManagementServer: setting stream priorities to [${request.streamPriorities.join(', ')}] (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    // Matter 1.6.1 Application Cluster § 11.2.8.12.2: Update the StreamUsagePriorities attribute with the contents of StreamPriorities.
    this.state.streamUsagePriorities = request.streamPriorities;
    this.endpoint.emitCommand(CameraAvStreamManagement, 'setStreamPriorities', request, this.context);
  }

  /**
   * Handles the VideoStreamAllocate command.
   * Allocates a video stream on the camera and returns the newly allocated video stream identifier, reusing an
   * already allocated stream's identifier when one matches the request.
   *
   * @param {CameraAvStreamManagement.VideoStreamAllocateRequest} request - VideoStreamAllocate request payload.
   * @returns {CameraAvStreamManagement.VideoStreamAllocateResponse} The newly allocated or reused video stream identifier.
   * @throws {StatusResponseError} With status ConstraintError if the requested stream usage is Internal, or videoCodec is not a valid VideoCodecEnum value.
   * @throws {StatusResponseError} With status InvalidInState if the requested stream usage is not present in streamUsagePriorities.
   * @throws {StatusResponseError} With status DynamicConstraintError if no entry in rateDistortionTradeOffPoints matches the requested videoCodec, minResolution/maxResolution range and maxBitRate, or maxFrameRate exceeds videoSensorParams.
   * @throws {StatusResponseError} With status ResourceExhausted if allocating a new (non-reused) stream would exceed maxConcurrentEncoders.
   */
  override videoStreamAllocate(request: CameraAvStreamManagement.VideoStreamAllocateRequest): CameraAvStreamManagement.VideoStreamAllocateResponse {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    // Matter 1.6.1 Application Cluster § 11.2.8.4: Reject with CONSTRAINT_ERROR; the VideoStreamAllocate StreamUsage field is constrained to Recording, Analysis and LiveView, so Internal is out of range.
    if (request.streamUsage === StreamUsage.Internal) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: stream usage Internal is not allowed for VideoStreamAllocate (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.ConstraintError,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.4.12: Fail VideoStreamAllocate with INVALID_IN_STATE if the requested StreamUsage is not found in StreamUsagePriorities.
    if (!this.state.streamUsagePriorities.includes(request.streamUsage)) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: stream usage ${request.streamUsage} is not present in streamUsagePriorities (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.InvalidInState,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.4: Reject with CONSTRAINT_ERROR; the VideoCodec field is constrained to the VideoCodecEnum values.
    if (!VIDEO_CODECS.includes(request.videoCodec)) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: videoCodec ${request.videoCodec} is not a valid VideoCodecEnum value (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.ConstraintError,
      );
    }
    // These two are cross-field bounds, which matter.js does not auto-enforce from the cluster definition.
    // Matter 1.6.1 Application Cluster § 11.2.8.4: Reject with CONSTRAINT_ERROR; the MinFrameRate field is constrained to "1 to MaxFrameRate".
    if (request.minFrameRate > request.maxFrameRate) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: minFrameRate ${request.minFrameRate} must not be greater than MaxFrameRate ${request.maxFrameRate} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.ConstraintError,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.4: Reject with CONSTRAINT_ERROR; the MinBitRate field is constrained to "1 to MaxBitRate".
    if (request.minBitRate > request.maxBitRate) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: minBitRate ${request.minBitRate} must not be greater than MaxBitRate ${request.maxBitRate} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.ConstraintError,
      );
    }
    const matchesTradeOffPoint = this.state.rateDistortionTradeOffPoints.some((point) => matchesVideoStream(point, request));
    // Matter 1.6.1 Application Cluster § 11.2.8.4.12: Fail VideoStreamAllocate with DYNAMIC_CONSTRAINT_ERROR if an unsupported codec, frame rate, resolution or bit rate is requested.
    if (!matchesTradeOffPoint || request.maxFrameRate > this.state.videoSensorParams.maxFps) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: videoStreamAllocate requested parameters do not match any entry in rateDistortionTradeOffPoints or exceed videoSensorParams (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.DynamicConstraintError,
      );
    }

    const overlays = this.#overlaySettings(request);
    const existingStream = this.state.allocatedVideoStreams.find(
      (stream) =>
        stream.streamUsage === request.streamUsage &&
        stream.videoCodec === request.videoCodec &&
        stream.minFrameRate === request.minFrameRate &&
        stream.maxFrameRate === request.maxFrameRate &&
        stream.minResolution.width === request.minResolution.width &&
        stream.minResolution.height === request.minResolution.height &&
        stream.maxResolution.width === request.maxResolution.width &&
        stream.maxResolution.height === request.maxResolution.height &&
        stream.minBitRate === request.minBitRate &&
        stream.maxBitRate === request.maxBitRate &&
        stream.keyFrameInterval === request.keyFrameInterval &&
        stream.watermarkEnabled === overlays.watermarkEnabled &&
        stream.osdEnabled === overlays.osdEnabled,
    );
    // Matter 1.6.1 Application Cluster § 11.2.8.4.12: Return the existing VideoStreamID when an entry in AllocatedVideoStreams matches the request, with no other side effects.
    if (existingStream) {
      device.log.info(
        `MatterbridgeCameraAvStreamManagementServer: reused video stream ${existingStream.videoStreamId} for usage ${request.streamUsage} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
      this.endpoint.emitCommand(CameraAvStreamManagement, 'videoStreamAllocate', request, this.context);
      return { videoStreamId: existingStream.videoStreamId };
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.4.12: Fail VideoStreamAllocate with RESOURCE_EXHAUSTED if there are not enough resources to allocate a new video stream.
    if (this.state.allocatedVideoStreams.length >= this.state.maxConcurrentEncoders) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: videoStreamAllocate would exceed maxConcurrentEncoders (${this.state.maxConcurrentEncoders}) (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.ResourceExhausted,
      );
    }

    // Matter 1.6.1 Application Cluster § 11.2.6.15: Allocate VideoStreamID monotonically starting at 0, wrapping past 65534, and skipping allocated IDs.
    const videoStreamId = this.#allocateVideoStreamId();
    // Matter 1.6.1 Application Cluster § 11.2.8.4.12: Allocate a new VideoStreamID and append its VideoStreamStruct to AllocatedVideoStreams.
    this.state.allocatedVideoStreams = [
      ...this.state.allocatedVideoStreams,
      {
        videoStreamId,
        streamUsage: request.streamUsage,
        videoCodec: request.videoCodec,
        minFrameRate: request.minFrameRate,
        maxFrameRate: request.maxFrameRate,
        minResolution: request.minResolution,
        maxResolution: request.maxResolution,
        minBitRate: request.minBitRate,
        maxBitRate: request.maxBitRate,
        keyFrameInterval: request.keyFrameInterval,
        ...overlays,
        referenceCount: 0,
      },
    ];
    device.log.info(
      `MatterbridgeCameraAvStreamManagementServer: allocated video stream ${videoStreamId} for usage ${request.streamUsage} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    this.endpoint.emitCommand(CameraAvStreamManagement, 'videoStreamAllocate', request, this.context);
    return { videoStreamId };
  }

  /**
   * Updates the requested overlays on an allocated video stream.
   *
   * @param {CameraAvStreamManagement.VideoStreamModifyRequest} request - Stream identifier and overlay changes.
   */
  override videoStreamModify(request: CameraAvStreamManagement.VideoStreamModifyRequest): void {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    const stream = this.state.allocatedVideoStreams.find((entry) => entry.videoStreamId === request.videoStreamId);
    // Matter 1.6.1 Application Cluster § 11.2.8.6.4: Fail VideoStreamModify with NOT_FOUND if VideoStreamID does not match an entry in AllocatedVideoStreams.
    if (!stream)
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: video stream ${request.videoStreamId} not found (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.NotFound,
      );
    // Matter 1.6.1 Application Cluster § 11.2.8.6.4: Fail VideoStreamModify with DYNAMIC_CONSTRAINT_ERROR if the StreamUsage of the stream is Internal.
    if (stream.streamUsage === StreamUsage.Internal) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: video stream ${request.videoStreamId} is internal (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.DynamicConstraintError,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.6: Reject with INVALID_COMMAND; WatermarkEnabled and OSDEnabled carry a choice conformance, so at least one supported overlay is required.
    this.#validateOverlaySettings(request);
    device.log.info(
      `MatterbridgeCameraAvStreamManagementServer: modifying video stream ${request.videoStreamId} (watermarkEnabled ${request.watermarkEnabled}, osdEnabled ${request.osdEnabled}) (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    // Matter 1.6.1 Application Cluster § 11.2.8.6.4: Modify the fields of the video stream corresponding to VideoStreamID.
    this.#modifyOverlays(stream, request);
    this.endpoint.emitCommand(CameraAvStreamManagement, 'videoStreamModify', request, this.context);
  }

  /**
   * Handles the VideoStreamDeallocate command.
   * Deallocates the video stream on the camera corresponding to the given video stream identifier.
   *
   * @param {CameraAvStreamManagement.VideoStreamDeallocateRequest} request - VideoStreamDeallocate request payload.
   * @throws {StatusResponseError} With status NotFound if the requested videoStreamId is not present in allocatedVideoStreams.
   * @throws {StatusResponseError} With status InvalidInState if the stream is in use.
   */
  override videoStreamDeallocate(request: CameraAvStreamManagement.VideoStreamDeallocateRequest): void {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    // Matter 1.6.1 Application Cluster § 11.2.8.7.2: Fail VideoStreamDeallocate with NOT_FOUND if VideoStreamID does not match an entry in AllocatedVideoStreams.
    if (!this.state.allocatedVideoStreams.some((stream) => stream.videoStreamId === request.videoStreamId)) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: video stream ${request.videoStreamId} is not present in allocatedVideoStreams (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.NotFound,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.7.2: Fail with INVALID_IN_STATE while the stream is referenced.
    if (this.state.allocatedVideoStreams.some((stream) => stream.videoStreamId === request.videoStreamId && stream.referenceCount > 0)) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: video stream ${request.videoStreamId} is in use (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.InvalidInState,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.7.2: Deallocate the stream and remove its VideoStreamID entry from AllocatedVideoStreams.
    this.state.allocatedVideoStreams = this.state.allocatedVideoStreams.filter((stream) => stream.videoStreamId !== request.videoStreamId);
    device.log.info(
      `MatterbridgeCameraAvStreamManagementServer: deallocated video stream ${request.videoStreamId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    this.endpoint.emitCommand(CameraAvStreamManagement, 'videoStreamDeallocate', request, this.context);
  }

  /**
   * Handles the AudioStreamAllocate command.
   * Allocates an audio stream on the camera and returns the newly allocated audio stream identifier, reusing an
   * already allocated stream's identifier when one matches the request.
   *
   * @param {CameraAvStreamManagement.AudioStreamAllocateRequest} request - AudioStreamAllocate request payload.
   * @returns {CameraAvStreamManagement.AudioStreamAllocateResponse} The newly allocated or reused audio stream identifier.
   * @throws {StatusResponseError} With status ConstraintError if the requested stream usage is Internal.
   * @throws {StatusResponseError} With status InvalidInState if the requested stream usage is not present in streamUsagePriorities.
   * @throws {StatusResponseError} With status ConstraintError if the requested audioCodec is not a valid AudioCodecEnum value, or bitDepth is not one of 8, 16, 24, or 32.
   * @throws {StatusResponseError} With status DynamicConstraintError if the requested audioCodec, channelCount, sampleRate or bitDepth is not supported by microphoneCapabilities.
   */
  override audioStreamAllocate(request: CameraAvStreamManagement.AudioStreamAllocateRequest): CameraAvStreamManagement.AudioStreamAllocateResponse {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    // Matter 1.6.1 Application Cluster § 11.2.8.1: Reject with CONSTRAINT_ERROR; the AudioStreamAllocate StreamUsage field is constrained to Recording, Analysis and LiveView, so Internal is out of range.
    if (request.streamUsage === StreamUsage.Internal) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: stream usage Internal is not allowed for AudioStreamAllocate (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.ConstraintError,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.1.7: Fail AudioStreamAllocate with INVALID_IN_STATE if the requested StreamUsage is not found in StreamUsagePriorities.
    if (!this.state.streamUsagePriorities.includes(request.streamUsage)) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: stream usage ${request.streamUsage} is not present in streamUsagePriorities (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.InvalidInState,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.1: Reject with CONSTRAINT_ERROR; the AudioCodec field is constrained to the AudioCodecEnum values.
    if (!AUDIO_CODECS.includes(request.audioCodec)) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: audioCodec ${request.audioCodec} is not a valid AudioCodecEnum value (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.ConstraintError,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.1.6: BitDepth "SHALL indicate the number of bits of information (8, 16, 24 or 32 bits) used to represent each sample of the audio signal", so reject any other value with CONSTRAINT_ERROR.
    if (!AUDIO_STREAM_BIT_DEPTHS.includes(request.bitDepth)) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: bitDepth ${request.bitDepth} is not one of ${AUDIO_STREAM_BIT_DEPTHS.join(', ')} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.ConstraintError,
      );
    }
    const { microphoneCapabilities } = this.state;
    // Matter 1.6.1 Application Cluster § 11.2.8.1.7: Fail AudioStreamAllocate with DYNAMIC_CONSTRAINT_ERROR if an unsupported AudioCodec, ChannelCount, SampleRate or BitDepth is requested.
    if (
      !microphoneCapabilities.supportedCodecs.includes(request.audioCodec) ||
      request.channelCount < 1 ||
      request.channelCount > microphoneCapabilities.maxNumberOfChannels ||
      !microphoneCapabilities.supportedSampleRates.includes(request.sampleRate) ||
      !microphoneCapabilities.supportedBitDepths.includes(request.bitDepth)
    ) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: audioStreamAllocate requested audioCodec, channelCount, sampleRate or bitDepth is not supported by microphoneCapabilities (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.DynamicConstraintError,
      );
    }

    const existingStream = this.state.allocatedAudioStreams.find(
      (stream) =>
        stream.streamUsage === request.streamUsage &&
        stream.audioCodec === request.audioCodec &&
        stream.channelCount === request.channelCount &&
        stream.sampleRate === request.sampleRate &&
        stream.bitRate === request.bitRate &&
        stream.bitDepth === request.bitDepth,
    );
    // Matter 1.6.1 Application Cluster § 11.2.8.1.7: Return the existing AudioStreamID when an entry in AllocatedAudioStreams matches the request, with no other side effects.
    if (existingStream) {
      device.log.info(
        `MatterbridgeCameraAvStreamManagementServer: reused audio stream ${existingStream.audioStreamId} for usage ${request.streamUsage} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
      this.endpoint.emitCommand(CameraAvStreamManagement, 'audioStreamAllocate', request, this.context);
      return { audioStreamId: existingStream.audioStreamId };
    }

    // Matter 1.6.1 Application Cluster § 11.2.6.16: Allocate AudioStreamID monotonically starting at 0, wrapping past 65534, and skipping allocated IDs.
    const audioStreamId = this.#allocateAudioStreamId();
    // Matter 1.6.1 Application Cluster § 11.2.8.1.7: Allocate a new AudioStreamID and append its AudioStreamStruct to AllocatedAudioStreams.
    this.state.allocatedAudioStreams = [
      ...this.state.allocatedAudioStreams,
      {
        audioStreamId,
        streamUsage: request.streamUsage,
        audioCodec: request.audioCodec,
        channelCount: request.channelCount,
        sampleRate: request.sampleRate,
        bitRate: request.bitRate,
        bitDepth: request.bitDepth,
        referenceCount: 0,
      },
    ];
    device.log.info(
      `MatterbridgeCameraAvStreamManagementServer: allocated audio stream ${audioStreamId} for usage ${request.streamUsage} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    this.endpoint.emitCommand(CameraAvStreamManagement, 'audioStreamAllocate', request, this.context);
    return { audioStreamId };
  }

  /**
   * Handles the AudioStreamDeallocate command.
   * Deallocates the audio stream on the camera corresponding to the given audio stream identifier.
   *
   * @param {CameraAvStreamManagement.AudioStreamDeallocateRequest} request - AudioStreamDeallocate request payload.
   * @throws {StatusResponseError} With status NotFound if the requested audioStreamId is not present in allocatedAudioStreams.
   * @throws {StatusResponseError} With status InvalidInState if the stream is in use.
   */
  override audioStreamDeallocate(request: CameraAvStreamManagement.AudioStreamDeallocateRequest): void {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    // Matter 1.6.1 Application Cluster § 11.2.8.3.2: Fail AudioStreamDeallocate with NOT_FOUND if AudioStreamID does not match an entry in AllocatedAudioStreams.
    if (!this.state.allocatedAudioStreams.some((stream) => stream.audioStreamId === request.audioStreamId)) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: audio stream ${request.audioStreamId} is not present in allocatedAudioStreams (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.NotFound,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.3.2: Fail with INVALID_IN_STATE while the stream is referenced.
    if (this.state.allocatedAudioStreams.some((stream) => stream.audioStreamId === request.audioStreamId && stream.referenceCount > 0)) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: audio stream ${request.audioStreamId} is in use (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.InvalidInState,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.3.2: Deallocate the stream and remove its AudioStreamID entry from AllocatedAudioStreams.
    this.state.allocatedAudioStreams = this.state.allocatedAudioStreams.filter((stream) => stream.audioStreamId !== request.audioStreamId);
    device.log.info(
      `MatterbridgeCameraAvStreamManagementServer: deallocated audio stream ${request.audioStreamId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    this.endpoint.emitCommand(CameraAvStreamManagement, 'audioStreamDeallocate', request, this.context);
  }

  /**
   * Handles the SnapshotStreamAllocate command (SNP).
   * Allocates a new snapshot stream from the parameters passed in the request and returns its generated identifier.
   *
   * @param {CameraAvStreamManagement.SnapshotStreamAllocateRequest} request - SnapshotStreamAllocate request payload.
   * @returns {Promise<CameraAvStreamManagement.SnapshotStreamAllocateResponse>} The newly allocated snapshot stream identifier.
   * @throws {StatusResponseError} With status DynamicConstraintError if no entry in snapshotCapabilities has a resolution within the requested minResolution/maxResolution range.
   */
  // oxlint-disable-next-line typescript/require-await
  override async snapshotStreamAllocate(request: CameraAvStreamManagement.SnapshotStreamAllocateRequest): Promise<CameraAvStreamManagement.SnapshotStreamAllocateResponse> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    const { minResolution, maxResolution } = request;
    const matchesCapability = this.state.snapshotCapabilities.some(
      (capability) =>
        capability.resolution.width >= minResolution.width &&
        capability.resolution.width <= maxResolution.width &&
        capability.resolution.height >= minResolution.height &&
        capability.resolution.height <= maxResolution.height,
    );
    // Matter 1.6.1 Application Cluster § 11.2.8.8.8: Fail SnapshotStreamAllocate with DYNAMIC_CONSTRAINT_ERROR if an unsupported ImageCodec, MaxFrameRate, MinResolution, MaxResolution or Quality is requested.
    if (!matchesCapability) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: snapshotStreamAllocate requested minResolution/maxResolution range does not match any entry in snapshotCapabilities (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.DynamicConstraintError,
      );
    }
    // A request "matches" an existing stream (Matter 1.6.1 Application Cluster § 11.2.8.8.8) when its non-resolution parameters are identical and its
    // requested resolution range is contained in the existing stream's range. The client selects the actual resolution of each capture through the
    // CaptureSnapshot RequestedResolution field, so the existing range already serves the request without being narrowed.
    const overlays = this.#overlaySettings(request);
    const existingStream = this.state.allocatedSnapshotStreams.find(
      (stream) =>
        stream.imageCodec === request.imageCodec &&
        stream.frameRate === request.maxFrameRate &&
        stream.quality === request.quality &&
        stream.watermarkEnabled === overlays.watermarkEnabled &&
        stream.osdEnabled === overlays.osdEnabled &&
        request.minResolution.width >= stream.minResolution.width &&
        request.minResolution.height >= stream.minResolution.height &&
        request.maxResolution.width <= stream.maxResolution.width &&
        request.maxResolution.height <= stream.maxResolution.height,
    );
    // Matter 1.6.1 Application Cluster § 11.2.8.8.8: Return the existing SnapshotStreamID when an entry in AllocatedSnapshotStreams matches the request, with no other side effects.
    if (existingStream) {
      device.log.info(
        `MatterbridgeCameraAvStreamManagementServer: reused snapshot stream ${existingStream.snapshotStreamId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
      this.endpoint.emitCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', request, this.context);
      return { snapshotStreamId: existingStream.snapshotStreamId };
    }
    // Matter 1.6.1 Application Cluster § 11.2.6.17: Allocate SnapshotStreamID monotonically starting at 0, wrapping past 65534, and skipping allocated IDs.
    const snapshotStreamId = this.#allocateSnapshotStreamId();
    // Matter 1.6.1 Application Cluster § 11.2.8.8.8: Allocate a new SnapshotStreamID and append its SnapshotStreamStruct to AllocatedSnapshotStreams.
    this.state.allocatedSnapshotStreams = [
      ...this.state.allocatedSnapshotStreams,
      {
        snapshotStreamId,
        imageCodec: request.imageCodec,
        frameRate: request.maxFrameRate,
        minResolution: request.minResolution,
        maxResolution: request.maxResolution,
        quality: request.quality,
        referenceCount: 0,
        encodedPixels: false,
        hardwareEncoder: false,
        ...overlays,
      },
    ];
    device.log.info(`MatterbridgeCameraAvStreamManagementServer: allocated snapshot stream ${snapshotStreamId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    this.endpoint.emitCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', request, this.context);
    return { snapshotStreamId };
  }

  /**
   * Updates the requested overlays on a hardware-encoded snapshot stream.
   *
   * @param {SnapshotStreamModifyRequest} request - Stream identifier and overlay changes.
   */
  snapshotStreamModify(request: SnapshotStreamModifyRequest): void {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    // Matter 1.6.1 Application Cluster § 11.2.8.11: Reject with INVALID_COMMAND; WatermarkEnabled and OSDEnabled carry a choice conformance, so at least one supported overlay is required.
    this.#validateOverlaySettings(request);
    const stream = this.state.allocatedSnapshotStreams.find((entry) => entry.snapshotStreamId === request.snapshotStreamId);
    // Matter 1.6.1 Application Cluster § 11.2.8.11.4: Fail SnapshotStreamModify with NOT_FOUND if SnapshotStreamID does not match an entry in AllocatedSnapshotStreams.
    if (!stream)
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: snapshot stream ${request.snapshotStreamId} not found (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.NotFound,
      );
    // Matter 1.6.1 Application Cluster § 11.2.8.11.4: Fail SnapshotStreamModify with DYNAMIC_CONSTRAINT_ERROR if the stream does not require a hardware encoder.
    if (!stream.hardwareEncoder) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: snapshot stream ${request.snapshotStreamId} requires a hardware encoder (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.DynamicConstraintError,
      );
    }
    device.log.info(
      `MatterbridgeCameraAvStreamManagementServer: modifying snapshot stream ${request.snapshotStreamId} (watermarkEnabled ${request.watermarkEnabled}, osdEnabled ${request.osdEnabled}) (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    // Matter 1.6.1 Application Cluster § 11.2.8.11.4: Modify the fields of the snapshot stream corresponding to SnapshotStreamID.
    this.#modifyOverlays(stream, request);
    this.endpoint.emitCommand(MatterbridgeCameraAvStreamManagementServer.id, 'snapshotStreamModify', request, this.context);
  }

  #validateOverlaySettings(request: OverlaySettings): void {
    // Matter 1.6.1 Application Cluster § 11.2.8.6, § 11.2.8.11: Reject with INVALID_COMMAND; WatermarkEnabled and OSDEnabled carry a choice conformance, so at least one supported overlay is required.
    if (
      (request.watermarkEnabled === undefined && request.osdEnabled === undefined) ||
      (request.watermarkEnabled !== undefined && !this.features.watermark) ||
      (request.osdEnabled !== undefined && !this.features.onScreenDisplay)
    ) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: missing or unsupported overlay settings (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.InvalidCommand,
      );
    }
  }

  #modifyOverlays(stream: OverlaySettings, request: OverlaySettings): void {
    // Matter 1.6.1 Application Cluster § 11.2.8.6.4, § 11.2.8.11.4: Modify WatermarkEnabled on the stream when the field is present.
    if (request.watermarkEnabled !== undefined) stream.watermarkEnabled = request.watermarkEnabled;
    // Matter 1.6.1 Application Cluster § 11.2.8.6.4, § 11.2.8.11.4: Modify OSDEnabled on the stream when the field is present.
    if (request.osdEnabled !== undefined) stream.osdEnabled = request.osdEnabled;
  }

  /**
   * Handles the SnapshotStreamDeallocate command (SNP).
   * Removes the snapshot stream identified in the request from the allocated snapshot streams.
   *
   * @param {CameraAvStreamManagement.SnapshotStreamDeallocateRequest} request - SnapshotStreamDeallocate request payload.
   * @throws {StatusResponseError} With status NotFound if the requested snapshotStreamId is not present in allocatedSnapshotStreams.
   */
  // oxlint-disable-next-line typescript/require-await
  override async snapshotStreamDeallocate(request: CameraAvStreamManagement.SnapshotStreamDeallocateRequest): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    // Matter 1.6.1 Application Cluster § 11.2.8.10.2: Fail SnapshotStreamDeallocate with NOT_FOUND if SnapshotStreamID does not match an entry in AllocatedSnapshotStreams.
    if (!this.state.allocatedSnapshotStreams.some((stream) => stream.snapshotStreamId === request.snapshotStreamId)) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: snapshot stream ${request.snapshotStreamId} is not present in allocatedSnapshotStreams (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.NotFound,
      );
    }
    // Matter 1.6.1 Application Cluster § 11.2.8.10.2: Deallocate the stream and remove its SnapshotStreamID entry from AllocatedSnapshotStreams.
    this.state.allocatedSnapshotStreams = this.state.allocatedSnapshotStreams.filter((stream) => stream.snapshotStreamId !== request.snapshotStreamId);
    device.log.info(
      `MatterbridgeCameraAvStreamManagementServer: deallocated snapshot stream ${request.snapshotStreamId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    this.endpoint.emitCommand(CameraAvStreamManagement, 'snapshotStreamDeallocate', request, this.context);
  }

  /**
   * Resolves the ffmpeg snapshot source: the cluster's own `snapshotSource`/`snapshotSourceDevice` state when set
   * (a SnapshotCamera has no video stream to share a source with), otherwise the sibling WebRtcTransportProvider
   * cluster's `weriftOfferOptions`, so CaptureSnapshot returns a still frame of the same source the WebRTC video
   * stream is injected from. Either way the source maps to {@link TEST_SNAPSHOT_SOURCE} for `test`, and to the
   * configured device (webcam device or RTSP url) for `webcam`/`rtsp`. There is no placeholder image: an endpoint
   * with no usable source cannot answer CaptureSnapshot at all, so this fails the command rather than returning
   * something that isn't the camera.
   *
   * @returns {string} The snapshot source.
   * @throws {StatusResponseError} Failure if no `snapshotSource` is set and the endpoint has no WebRtcTransportProvider cluster (or its `videoSource` is `none`), or a `webcam`/`rtsp` source has no device configured.
   */
  #resolveSnapshotSource(): string {
    const fail = (reason: string): StatusResponseError => {
      this.endpoint
        .stateOf(MatterbridgeServer)
        .log.error(`MatterbridgeCameraAvStreamManagementServer: cannot capture snapshot: ${reason} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
      return new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: cannot capture snapshot: ${reason} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.Failure,
      );
    };
    const sourceFor = (source: SnapshotSource, device: string | undefined, sourceOption: string, deviceOption: string): string => {
      if (source === 'test') return TEST_SNAPSHOT_SOURCE;
      if (device) return device;
      throw fail(`${sourceOption}=${source} requires ${deviceOption} to be set`);
    };
    const { snapshotSource, snapshotSourceDevice } = this.state;
    if (snapshotSource !== undefined) return sourceFor(snapshotSource, snapshotSourceDevice, 'snapshotSource', 'snapshotSourceDevice');
    if (!this.endpoint.behaviors.has(WebRtcTransportProviderServer)) {
      throw fail('no snapshotSource is configured and the endpoint has no WebRtcTransportProvider cluster to read the video source from');
    }
    const state = this.endpoint.stateOf(WebRtcTransportProviderServer);
    /* v8 ignore next -- unreachable: every Matterbridge camera device installs MatterbridgeWebRtcTransportProviderServer,
     * whose State always declares weriftOfferOptions; only matter.js's bare WebRtcTransportProviderServer would lack it. */
    if (!hasWeriftOfferOptions(state)) throw fail('the WebRtcTransportProvider cluster state has no weriftOfferOptions');
    const { videoSource, videoSourceDevice } = state.weriftOfferOptions;
    if (videoSource === 'none') throw fail(`weriftOfferOptions.videoSource=${videoSource} provides no video source`);
    return sourceFor(videoSource, videoSourceDevice, 'weriftOfferOptions.videoSource', 'videoSourceDevice');
  }

  /**
   * Blocks snapshot delivery while HardPrivacyModeOn or SoftLivestreamPrivacyModeEnabled is true
   * (Matter 1.6.1 Application Cluster § 11.2.8.13.3).
   * Reads the committed endpoint state rather than this.state, so a privacy change committed by another
   * transaction while the command was running is seen.
   *
   * @throws {StatusResponseError} InvalidInState when privacy blocks snapshot delivery.
   */
  #checkSnapshotPrivacy(): void {
    const state: Pick<CameraAvStreamManagement.BaseAttributes, 'hardPrivacyModeOn'> & Partial<CameraAvStreamManagement.PrivacyAttributes> =
      this.endpoint.stateOf(CameraAvStreamManagementServer);
    // Matter 1.6.1 Application Cluster § 11.2.8.13.3: Fail CaptureSnapshot with INVALID_IN_STATE if either SoftLivestreamPrivacyModeEnabled or HardPrivacyModeOn is true.
    if (state.hardPrivacyModeOn || state.softLivestreamPrivacyModeEnabled) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: privacy blocks snapshot capture (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.InvalidInState,
      );
    }
  }

  /**
   * Handles the CaptureSnapshot command.
   * Returns a snapshot from the camera for the requested (or automatically selected) snapshot stream, captured via
   * ffmpeg (see {@link captureSnapshot}) from the same source the sibling WebRtcTransportProvider cluster streams
   * video from — the synthetic test pattern for `weriftOfferOptions.videoSource=test`, or the configured webcam
   * device / RTSP url for `webcam`/`rtsp` — and kept within the 64000 byte limit by the capture pipeline's
   * quality/resolution retries. A downgraded capture reports height -1 (derived by ffmpeg from the aspect ratio),
   * which is recomputed from the requested aspect for the response.
   *
   * @param {CameraAvStreamManagement.CaptureSnapshotRequest} request - CaptureSnapshot request payload.
   * @returns {Promise<CameraAvStreamManagement.CaptureSnapshotResponse>} The captured snapshot.
   * @throws {StatusResponseError} InvalidInState if hard or livestream privacy is active.
   * @throws {StatusResponseError} NotFound if snapshotStreamId does not match an entry in allocatedSnapshotStreams, or if snapshotStreamId is null (automatic selection) and no snapshot stream is allocated; Failure if no video source is configured (see {@link #resolveSnapshotSource}) or the ffmpeg capture fails (missing ffmpeg, unreachable camera, timeout, or no JPEG within the byte limit).
   */
  override async captureSnapshot(request: CameraAvStreamManagement.CaptureSnapshotRequest): Promise<CameraAvStreamManagement.CaptureSnapshotResponse> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    const { snapshotStreamId } = request;
    const stream = this.state.allocatedSnapshotStreams.find((s) => snapshotStreamId === null || s.snapshotStreamId === snapshotStreamId);
    // Matter 1.6.1 Application Cluster § 11.2.8.13.3: Fail CaptureSnapshot with NOT_FOUND if AllocatedSnapshotStreams is empty, or if a non-null SnapshotStreamID does not match an entry in it.
    if (!stream) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: snapshot stream ${snapshotStreamId ?? 'auto'} is not present in allocatedSnapshotStreams (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.NotFound,
      );
    }
    // First check: fail before starting ffmpeg when privacy is already on.
    // Matter 1.6.1 Application Cluster § 11.2.8.13.3: After the stream lookup, fail with INVALID_IN_STATE if either SoftLivestreamPrivacyModeEnabled or HardPrivacyModeOn is true.
    this.#checkSnapshotPrivacy();
    device.log.info(
      `MatterbridgeCameraAvStreamManagementServer: capturing snapshot ${snapshotStreamId ?? 'auto'} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    device.log.debug(
      `MatterbridgeCameraAvStreamManagementServer: captureSnapshot called with snapshotStreamId ${request.snapshotStreamId} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    const src = this.#resolveSnapshotSource();
    const { width, height } = request.requestedResolution;
    let captured;
    try {
      captured = await captureSnapshot({ src, width, height });
    } catch (error) {
      const message = `MatterbridgeCameraAvStreamManagementServer: snapshot capture failed: ${error instanceof Error ? error.message : String(error)} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`;
      device.log.error(message);
      throw new StatusResponseError(message, Status.Failure);
    }
    // Second check: the ffmpeg capture can take seconds, and privacy may have turned on meanwhile.
    // Discard the frame instead of delivering an image taken while privacy was being enabled.
    // Matter 1.6.1 Application Cluster § 11.2.8.13.3: Fail with INVALID_IN_STATE if either SoftLivestreamPrivacyModeEnabled or HardPrivacyModeOn is true.
    this.#checkSnapshotPrivacy();
    // Matter 1.6.1 Application Cluster § 11.2.8.14.3: Return in Resolution the resolution of the supplied image.
    const resolution = { width: captured.width, height: captured.height };
    device.log.info(
      `MatterbridgeCameraAvStreamManagementServer: captured snapshot ${captured.byteLength}B at ${resolution.width}x${resolution.height}, quality ${captured.quality}${captured.downgraded ? ' (downgraded)' : ''} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    this.endpoint.emitCommand(CameraAvStreamManagement, 'captureSnapshot', request, this.context);
    return {
      data: captured.data,
      imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg,
      resolution,
    };
  }
}

/**
 * matter.js's own Behavior subclasses declare State this way (see e.g. @matter/node's SubscriptionsServer.ts); it's
 * how the framework resolves `this.state`'s type, so an ES module can't replace it.
 */
// oxlint-disable-next-line typescript-eslint/no-namespace
export namespace MatterbridgeCameraAvStreamManagementServer {
  /** Internal state for MatterbridgeCameraAvStreamManagementServer. */
  export class Internal {
    /** Next candidate VideoStreamID (Matter 1.6.1 Application Cluster § 11.2.6.15). */
    nextVideoStreamId = 0;
    /** Next candidate AudioStreamID (Matter 1.6.1 Application Cluster § 11.2.6.16). */
    nextAudioStreamId = 0;
    /** Next candidate SnapshotStreamID (Matter 1.6.1 Application Cluster § 11.2.6.17). */
    nextSnapshotStreamId = 0;
  }

  /** Snapshot capture configuration in addition to the standard CameraAvStreamManagement attributes. */
  export class State extends MatterbridgeCameraAvStreamManagementServerBase.State {
    /**
     * Snapshot capture source for CaptureSnapshot. When unset (the default), the source is derived from the sibling
     * WebRtcTransportProvider cluster's `weriftOfferOptions.videoSource`; set it on devices without one (SnapshotCamera).
     */
    snapshotSource?: SnapshotSource = undefined;
    /** Webcam device identifier or RTSP url for `snapshotSource` `webcam`/`rtsp`; ignored for `test`. */
    snapshotSourceDevice?: string = undefined;
  }
  // The class is already defined, so the compiler-generated namespace fallback (`Foo || (Foo = {})`) is unreachable.
  /* v8 ignore next 1 */
}

/**
 * Initial state accepted by {@link createDefaultCameraAvStreamManagementClusterServer}.
 */
export interface CameraAvStreamManagementClusterOptions {
  /** Enable both soft privacy controls. */
  privacy?: boolean;
  /** Advertise watermark control (WMARK). Default: false. */
  watermark?: boolean;
  /** Advertise on-screen display control (OSD). Default: false. */
  osd?: boolean;
  /** Advertise night vision control (NV). Default: false. */
  nightVision?: boolean;
  /** Advertise local storage recording controls (STOR). Default: false. */
  storage?: boolean;
  /** Advertise image control (ICTL) attributes: image rotation, horizontal and vertical flip. Default: false. */
  imageControl?: boolean;
  /** Initial physical privacy state, omitted when no switch is present. */
  hardPrivacyModeOn?: boolean;
  /** Indicates whether the status light is enabled. Default: true */
  statusLightEnabled?: boolean;
  /** Indicates the brightness level of the status light. Default: ThreeLevelAuto.Auto */
  statusLightBrightness?: ThreeLevelAuto;
  /** Indicates the maximum size, in bytes, of the content buffer used for pre-roll, queued transmissions and metadata */
  maxContentBufferSize: number;
  /** Indicates the maximum network bandwidth, in bits per second, that the device would consume for the transmission of its media streams */
  maxNetworkBandwidth: number;
  /** Indicates the list of stream usages that are supported by the camera */
  supportedStreamUsages: StreamUsage[];
  /** Indicates the ranked stream usage priorities; only usages found in supportedStreamUsages can be included */
  streamUsagePriorities: StreamUsage[];
  /** Indicates the maximum number of concurrent encoders supported by the camera */
  maxConcurrentEncoders: number;
  /** Indicates the maximum data rate, in encoded pixels per second, that the camera can produce */
  maxEncodedPixelRate: number;
  /** Indicates the video sensor parameters for the camera */
  videoSensorParams: CameraAvStreamManagement.VideoSensorParams;
  /** Indicates the minimum resolution, in pixels, that the camera allows for its viewport */
  minViewportResolution: CameraAvStreamManagement.VideoResolution;
  /** Indicates the rate distortion trade-off points between resolution, frame rate and bitrate for each supported hardware encoder */
  rateDistortionTradeOffPoints: CameraAvStreamManagement.RateDistortionTradeOffPoints[];
  /** Indicates the current logical frame rate of the sensor in frames per second */
  currentFrameRate: number;
  /** Indicates the viewport to apply to all streams */
  viewport: Viewport;
  /** Indicates the audio capabilities of the microphone in terms of the codec used, supported sample rates and the number of channels */
  microphoneCapabilities: CameraAvStreamManagement.AudioCapabilities;
  /** Indicates the list of supported snapshot capabilities */
  snapshotCapabilities: CameraAvStreamManagement.SnapshotCapabilities[];
}

/**
 * Creates a Camera server with optional privacy, watermark, on-screen display, night vision, local storage and image control features.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to create the CameraAvStreamManagement cluster server on.
 * @param {CameraAvStreamManagementClusterOptions} options - The initial state of the CameraAvStreamManagement cluster server.
 * @returns {MatterbridgeEndpoint} The endpoint with the CameraAvStreamManagement cluster server created.
 */
export function createDefaultCameraAvStreamManagementClusterServer(endpoint: MatterbridgeEndpoint, options: CameraAvStreamManagementClusterOptions): MatterbridgeEndpoint {
  const {
    privacy = true,
    watermark = false,
    osd = false,
    nightVision = false,
    storage = false,
    imageControl = false,
    hardPrivacyModeOn,
    statusLightEnabled = true,
    statusLightBrightness = ThreeLevelAuto.Auto,
    ...attributes
  } = options;
  const state = {
    ...attributes,
    ...(privacy && { softRecordingPrivacyModeEnabled: false, softLivestreamPrivacyModeEnabled: false }),
    ...(hardPrivacyModeOn !== undefined && { hardPrivacyModeOn }),
    ...(nightVision && {
      nightVisionUsesInfrared: true,
      nightVision: CameraAvStreamManagement.TriStateAuto.Auto,
      nightVisionIllum: CameraAvStreamManagement.TriStateAuto.Auto,
    }),
    ...(storage && {
      localVideoRecordingEnabled: true,
      localSnapshotRecordingEnabled: true,
    }),
    ...(imageControl && {
      imageRotation: 0,
      imageFlipVertical: false,
      imageFlipHorizontal: false,
    }),
    statusLightEnabled,
    statusLightBrightness,
    allocatedVideoStreams: [],
    allocatedAudioStreams: [],
    allocatedSnapshotStreams: [],
    microphoneMuted: false,
    microphoneVolumeLevel: 128,
    microphoneMaxLevel: 254,
    microphoneMinLevel: 0,
    microphoneAgcEnabled: false,
  };
  endpoint.behaviors.require(
    MatterbridgeCameraAvStreamManagementServer.with(
      CameraAvStreamManagement.Feature.Video,
      CameraAvStreamManagement.Feature.Audio,
      CameraAvStreamManagement.Feature.Snapshot,
      ...(privacy ? [CameraAvStreamManagement.Feature.Privacy] : []),
      ...(watermark ? [CameraAvStreamManagement.Feature.Watermark] : []),
      ...(osd ? [CameraAvStreamManagement.Feature.OnScreenDisplay] : []),
      ...(nightVision ? [CameraAvStreamManagement.Feature.NightVision] : []),
      ...(storage ? [CameraAvStreamManagement.Feature.LocalStorage] : []),
      ...(imageControl ? [CameraAvStreamManagement.Feature.ImageControl] : []),
    ),
    state,
  );
  return endpoint;
}

/**
 * Initial state accepted by {@link createDefaultAudioCameraAvStreamManagementClusterServer}.
 */
export interface AudioCameraAvStreamManagementClusterOptions {
  /** Indicates the maximum size, in bytes, of the content buffer used for pre-roll, queued transmissions and metadata */
  maxContentBufferSize: number;
  /** Indicates the maximum network bandwidth, in bits per second, that the device would consume for the transmission of its media streams */
  maxNetworkBandwidth: number;
  /** Indicates the list of stream usages that are supported by the device */
  supportedStreamUsages: StreamUsage[];
  /** Indicates the ranked stream usage priorities; only usages found in supportedStreamUsages can be included */
  streamUsagePriorities: StreamUsage[];
  /** Indicates the audio capabilities of the microphone in terms of the codec used, supported sample rates and the number of channels */
  microphoneCapabilities: CameraAvStreamManagement.AudioCapabilities;
}

/**
 * Creates a default CameraAvStreamManagement cluster server, specialized for the Audio feature only, on the given
 * endpoint. The Video, Snapshot and ImageControl features are not enabled, as required by the Matter specification
 * for the Audio Doorbell device type.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to create the CameraAvStreamManagement cluster server on.
 * @param {AudioCameraAvStreamManagementClusterOptions} options - The initial state of the CameraAvStreamManagement cluster server.
 * @returns {MatterbridgeEndpoint} The endpoint with the CameraAvStreamManagement cluster server created.
 */
export function createDefaultAudioCameraAvStreamManagementClusterServer(
  endpoint: MatterbridgeEndpoint,
  options: AudioCameraAvStreamManagementClusterOptions,
): MatterbridgeEndpoint {
  endpoint.behaviors.require(MatterbridgeCameraAvStreamManagementServer.with(CameraAvStreamManagement.Feature.Audio), {
    ...options,
    hardPrivacyModeOn: false,
    statusLightEnabled: false,
    allocatedAudioStreams: [],
    microphoneMuted: false,
    microphoneVolumeLevel: 128,
    microphoneMaxLevel: 254,
    microphoneMinLevel: 0,
    microphoneAgcEnabled: false,
  });
  return endpoint;
}

/**
 * Initial state accepted by {@link createDefaultIntercomCameraAvStreamManagementClusterServer}.
 */
export interface IntercomCameraAvStreamManagementClusterOptions {
  /** Indicates the maximum size, in bytes, of the content buffer used for pre-roll, queued transmissions and metadata */
  maxContentBufferSize: number;
  /** Indicates the maximum network bandwidth, in bits per second, that the device would consume for the transmission of its media streams */
  maxNetworkBandwidth: number;
  /** Indicates the list of stream usages that are supported by the device */
  supportedStreamUsages: StreamUsage[];
  /** Indicates the ranked stream usage priorities; only usages found in supportedStreamUsages can be included */
  streamUsagePriorities: StreamUsage[];
  /** Indicates the audio capabilities of the microphone in terms of the codec used, supported sample rates and the number of channels */
  microphoneCapabilities: CameraAvStreamManagement.AudioCapabilities;
  /** Indicates the audio capabilities of the speaker in terms of the codec used, supported sample rates and the number of channels */
  speakerCapabilities: CameraAvStreamManagement.AudioCapabilities;
  /** Indicates the type of two-way talk support the device has */
  twoWayTalkSupport: CameraAvStreamManagement.TwoWayTalkSupportType;
}

/**
 * Creates a default CameraAvStreamManagement cluster server, specialized for the Audio and Speaker features, on the
 * given endpoint. The Video, Snapshot and ImageControl features are not enabled, as required by the Matter
 * specification for the Intercom device type. Unlike {@link createDefaultAudioCameraAvStreamManagementClusterServer}
 * (Audio only, one-way from the visitor to the resident), the Intercom needs the Speaker feature too so it can both
 * capture and play back audio for genuine two-way communication.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to create the CameraAvStreamManagement cluster server on.
 * @param {IntercomCameraAvStreamManagementClusterOptions} options - The initial state of the CameraAvStreamManagement cluster server.
 * @returns {MatterbridgeEndpoint} The endpoint with the CameraAvStreamManagement cluster server created.
 */
export function createDefaultIntercomCameraAvStreamManagementClusterServer(
  endpoint: MatterbridgeEndpoint,
  options: IntercomCameraAvStreamManagementClusterOptions,
): MatterbridgeEndpoint {
  endpoint.behaviors.require(MatterbridgeCameraAvStreamManagementServer.with(CameraAvStreamManagement.Feature.Audio, CameraAvStreamManagement.Feature.Speaker), {
    ...options,
    hardPrivacyModeOn: false,
    statusLightEnabled: false,
    allocatedAudioStreams: [],
    microphoneMuted: false,
    microphoneVolumeLevel: 128,
    microphoneMaxLevel: 254,
    microphoneMinLevel: 0,
    microphoneAgcEnabled: false,
    speakerMuted: false,
    speakerVolumeLevel: 128,
    speakerMaxLevel: 254,
    speakerMinLevel: 0,
  });
  return endpoint;
}

export interface SnapshotCameraAvStreamManagementClusterOptions {
  maxConcurrentEncoders: number;
  maxEncodedPixelRate: number;
  maxContentBufferSize: number;
  snapshotCapabilities: CameraAvStreamManagement.SnapshotCapabilities[];
  maxNetworkBandwidth: number;
  supportedStreamUsages: StreamUsage[];
  streamUsagePriorities: StreamUsage[];
  /** Snapshot capture source for CaptureSnapshot (see {@link SnapshotSource}). When unset, CaptureSnapshot fails: a snapshot-only endpoint has no WebRtcTransportProvider cluster to derive a source from. */
  snapshotSource?: SnapshotSource;
  /** Webcam device identifier or RTSP url for `snapshotSource` `webcam`/`rtsp`; ignored for `test`. */
  snapshotSourceDevice?: string;
}

/**
 *  Creates a default CameraAvStreamManagement cluster server, specialized for the Snapshot feature, on the given endpoint.
 * @param {MatterbridgeEndpoint} endpoint - The endpoint to create the CameraAvStreamManagement cluster server on.
 * @param {SnapshotCameraAvStreamManagementClusterOptions} options - The options for configuring the CameraAvStreamManagement cluster server.
 * @returns {MatterbridgeEndpoint} The endpoint with the CameraAvStreamManagement cluster server created.
 */
export function createDefaultSnapshotCameraAvStreamManagementClusterServer(
  endpoint: MatterbridgeEndpoint,
  options: SnapshotCameraAvStreamManagementClusterOptions,
): MatterbridgeEndpoint {
  endpoint.behaviors.require(MatterbridgeCameraAvStreamManagementServer.with(CameraAvStreamManagement.Feature.Snapshot), {
    // mandatory attributes
    maxContentBufferSize: options.maxContentBufferSize, // M
    maxNetworkBandwidth: options.maxNetworkBandwidth, // M
    supportedStreamUsages: options.supportedStreamUsages, // M
    streamUsagePriorities: options.streamUsagePriorities, // M
    // CameraAvStreamManagement.Feature.Snapshot
    maxConcurrentEncoders: options.maxConcurrentEncoders, // VDO | SNP
    maxEncodedPixelRate: options.maxEncodedPixelRate, // VDO | SNP
    snapshotCapabilities: options.snapshotCapabilities, // SNP
    allocatedSnapshotStreams: [], // SNP, persisted by matter.js — never seeded from options
    // Matterbridge snapshot capture source (not a Matter attribute)
    snapshotSource: options.snapshotSource,
    snapshotSourceDevice: options.snapshotSourceDevice,
  });
  return endpoint;
}
