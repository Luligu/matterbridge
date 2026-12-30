/**
 * @file packages/core/src/behaviors/cameraAvStreamManagementServer.ts
 * @description This file contains the MatterbridgeCameraAvStreamManagementServer class of Matterbridge.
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

/**
 * Builds a stream for the codec of the highest-pixel-count point. The dimensions are independent bounds
 * (Matter 1.6.1 Application Cluster § 11.2.6.11.6–7), so the tallest mode need not be the widest one.
 *
 * @param {readonly CameraAvStreamManagement.RateDistortionTradeOffPoints[]} points - Nonempty list of advertised encoder modes.
 * @param {StreamUsage} streamUsage - Requested stream usage.
 * @param {number} maxFrameRate - Sensor frame rate limit.
 * @returns {CameraAvStreamManagement.VideoStreamAllocateRequest} Default allocation parameters for the selected codec.
 */
export function defaultVideoStreamRequest(
  points: readonly CameraAvStreamManagement.RateDistortionTradeOffPoints[],
  streamUsage: StreamUsage,
  maxFrameRate: number,
): Readonly<CameraAvStreamManagement.VideoStreamAllocateRequest> {
  let largest = points[0];
  for (const point of points) {
    if (point.resolution.width * point.resolution.height > largest.resolution.width * largest.resolution.height) largest = point;
  }
  const { codec, minBitRate } = largest;
  const { width, height } = largest.resolution;
  const minResolution = { width, height };
  const maxResolution = { width, height };
  for (const { codec: candidate, resolution } of points) {
    if (candidate !== codec) continue;
    minResolution.width = Math.min(minResolution.width, resolution.width);
    minResolution.height = Math.min(minResolution.height, resolution.height);
    maxResolution.width = Math.max(maxResolution.width, resolution.width);
    maxResolution.height = Math.max(maxResolution.height, resolution.height);
  }
  // § 11.2.6.8 defines only a bitrate floor. Keep the existing 4x headroom for variable bitrate encoding.
  return {
    streamUsage,
    videoCodec: codec,
    minFrameRate: 1,
    maxFrameRate,
    minResolution,
    maxResolution,
    minBitRate,
    maxBitRate: minBitRate * 4,
    keyFrameInterval: 4000,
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

  /**
   * @param {OverlaySettings} [settings] - Overlay settings requested during allocation.
   * @returns {OverlaySettings} Supported overlay fields, initially off unless requested.
   */
  #overlaySettings(settings: OverlaySettings = {}): OverlaySettings {
    const { watermarkEnabled = false, osdEnabled = false } = settings;
    return {
      ...(this.features.watermark && { watermarkEnabled }),
      ...(this.features.onScreenDisplay && { osdEnabled }),
    };
  }

  /**
   * Whether {@link initialize}'s default stream self-allocation is skipped entirely. Set via the
   * `MATTERBRIDGE_SKIP_AUTO_ALLOCATE_CAMERA_AV_STREAM_MANAGEMENT` environment variable (`1` to skip), for the CHIP
   * WebRTC/AVSM conformance test suite: `TC_AVSM_2_2`/`TC_AVSM_2_5` assert `AllocatedSnapshotStreams`/
   * `AllocatedAudioStreams` are empty immediately after commissioning, which self-allocation would otherwise violate
   * — the certification suite models allocation as purely commissioner-driven and never anticipates a device
   * pre-allocating on its own. Left unset (the default), self-allocation runs normally.
   *
   * @returns {boolean} True if self-allocation should be skipped.
   */
  #isAutoAllocateSkipped(): boolean {
    return process.env.MATTERBRIDGE_SKIP_AUTO_ALLOCATE_CAMERA_AV_STREAM_MANAGEMENT === '1';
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
      for (const stream of this.state.allocatedVideoStreams) if (stream.referenceCount > 0) stream.referenceCount = 0;
    }
    if (this.features.audio) {
      for (const stream of this.state.allocatedAudioStreams) if (stream.referenceCount > 0) stream.referenceCount = 0;
    }
    if (this.features.snapshot) {
      for (const stream of this.state.allocatedSnapshotStreams) if (stream.referenceCount > 0) stream.referenceCount = 0;
    }
  }

  /**
   * Self-allocates a default video/audio/snapshot stream for any feature this endpoint supports that has none
   * allocated yet, so `AllocatedVideoStreams`/`AllocatedAudioStreams`/`AllocatedSnapshotStreams` are never
   * unexpectedly empty for a client that assumes the Matter 1.6.1 Application Cluster § 11.2.1.1 "Stream Lifecycle" recommendation
   * holds (a Commissioner allocates once at commissioning time, and the resulting streams then have very long
   * lifetimes) but never actually calls `VideoStreamAllocate`/`AudioStreamAllocate`/`SnapshotStreamAllocate` itself
   * (e.g. SmartThings, observed in production only ever sending `ProvideOffer` with a guessed stream id and no prior
   * allocation — see `chipTests.md`'s "Real-World Client Traces"). Also a safety net against
   * `AllocatedVideoStreams`/`AllocatedAudioStreams`/`AllocatedSnapshotStreams` (`N`-quality, i.e. Matter-mandated
   * non-volatile per Matter 1.6.1 Application Cluster § 11.2.7) being legitimately reset by matter.js when this cluster's `FeatureMap` changes between
   * restarts, since a passive client has no reason to notice or reallocate after that.
   *
   * Runs once per endpoint construction, after persisted state (if any) has already been loaded — so this only ever
   * populates streams that are genuinely absent, never overwrites a real allocation (including one restored from
   * storage). Bypasses the `videoStreamAllocate`/`audioStreamAllocate`/`snapshotStreamAllocate` command handlers
   * entirely (calling a command on this same behavior from within its own `initialize()`, before construction
   * finishes, is not safe) and instead constructs the same struct shape those handlers build, directly. Skipped
   * entirely when {@link #isAutoAllocateSkipped} is true.
   *
   * Before that, and regardless of {@link #isAutoAllocateSkipped}, recomputes the ReferenceCount of every restored
   * stream (see {@link #resetReferenceCounts}).
   */
  override initialize(): void {
    this.#resetReferenceCounts();

    if (this.#isAutoAllocateSkipped()) return;

    if (this.features.video && this.state.allocatedVideoStreams.length === 0 && this.state.rateDistortionTradeOffPoints.length > 0 && this.state.streamUsagePriorities.length > 0) {
      const { rateDistortionTradeOffPoints } = this.state;
      this.state.allocatedVideoStreams = [
        {
          videoStreamId: 0,
          ...defaultVideoStreamRequest(rateDistortionTradeOffPoints, this.state.streamUsagePriorities[0], this.state.videoSensorParams.maxFps),
          ...this.#overlaySettings(),
          referenceCount: 0,
        },
      ];
    }

    if (
      this.features.audio &&
      this.state.allocatedAudioStreams.length === 0 &&
      this.state.microphoneCapabilities.supportedCodecs.length > 0 &&
      this.state.streamUsagePriorities.length > 0
    ) {
      const { microphoneCapabilities } = this.state;
      this.state.allocatedAudioStreams = [
        {
          audioStreamId: 0,
          streamUsage: this.state.streamUsagePriorities[0],
          audioCodec: microphoneCapabilities.supportedCodecs[0],
          channelCount: microphoneCapabilities.maxNumberOfChannels,
          sampleRate: microphoneCapabilities.supportedSampleRates[0],
          bitRate: 32_000,
          bitDepth: microphoneCapabilities.supportedBitDepths[0],
          referenceCount: 0,
        },
      ];
    }

    if (this.features.snapshot && this.state.allocatedSnapshotStreams.length === 0 && this.state.snapshotCapabilities.length > 0) {
      const { snapshotCapabilities } = this.state;
      // Span the full supported resolution range (smallest to largest capability) rather than a single fixed point, so
      // that a real client's request for any of the device's own advertised snapshotCapabilities entries (not just the
      // smallest one) dedup-matches this default stream in snapshotStreamAllocate (Matter 1.6.1 Application Cluster § 11.2.8.8.8) instead of
      // spawning an unwanted duplicate allocation.
      let smallestCapability = snapshotCapabilities[0];
      let largestCapability = snapshotCapabilities[0];
      for (const capability of snapshotCapabilities) {
        if (capability.resolution.width * capability.resolution.height < smallestCapability.resolution.width * smallestCapability.resolution.height)
          smallestCapability = capability;
        if (capability.resolution.width * capability.resolution.height > largestCapability.resolution.width * largestCapability.resolution.height) largestCapability = capability;
      }
      this.state.allocatedSnapshotStreams = [
        {
          snapshotStreamId: 0,
          imageCodec: largestCapability.imageCodec,
          frameRate: largestCapability.maxFrameRate,
          minResolution: smallestCapability.resolution,
          maxResolution: largestCapability.resolution,
          quality: 90,
          referenceCount: 0,
          encodedPixels: false,
          hardwareEncoder: false,
          ...this.#overlaySettings(),
        },
      ];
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

    let videoStreamId = 0;
    for (const stream of this.state.allocatedVideoStreams) {
      videoStreamId = Math.max(videoStreamId, stream.videoStreamId + 1);
    }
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
    // Matter 1.6.1 § 11.2.8.6.4: Only existing, non-internal streams can be modified.
    const stream = this.state.allocatedVideoStreams.find((entry) => entry.videoStreamId === request.videoStreamId);
    if (!stream)
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: video stream ${request.videoStreamId} not found (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.NotFound,
      );
    if (stream.streamUsage === StreamUsage.Internal) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: video stream ${request.videoStreamId} is internal (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.DynamicConstraintError,
      );
    }
    this.#validateOverlaySettings(request);
    device.log.info(
      `MatterbridgeCameraAvStreamManagementServer: modifying video stream ${request.videoStreamId} (watermarkEnabled ${request.watermarkEnabled}, osdEnabled ${request.osdEnabled}) (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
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

    let audioStreamId = 0;
    for (const stream of this.state.allocatedAudioStreams) {
      audioStreamId = Math.max(audioStreamId, stream.audioStreamId + 1);
    }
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
    let snapshotStreamId = 0;
    for (const stream of this.state.allocatedSnapshotStreams) {
      snapshotStreamId = Math.max(snapshotStreamId, stream.snapshotStreamId + 1);
    }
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
    // Matter 1.6.1 § 11.2.8.11: The .c+ choice requires at least one overlay before checking the stream.
    this.#validateOverlaySettings(request);
    // Matter 1.6.1 § 11.2.8.11.4: Software snapshots cannot be modified independently.
    const stream = this.state.allocatedSnapshotStreams.find((entry) => entry.snapshotStreamId === request.snapshotStreamId);
    if (!stream)
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: snapshot stream ${request.snapshotStreamId} not found (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.NotFound,
      );
    if (!stream.hardwareEncoder) {
      throw new StatusResponseError(
        `MatterbridgeCameraAvStreamManagementServer: snapshot stream ${request.snapshotStreamId} requires a hardware encoder (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
        Status.DynamicConstraintError,
      );
    }
    device.log.info(
      `MatterbridgeCameraAvStreamManagementServer: modifying snapshot stream ${request.snapshotStreamId} (watermarkEnabled ${request.watermarkEnabled}, osdEnabled ${request.osdEnabled}) (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
    );
    this.#modifyOverlays(stream, request);
    this.endpoint.emitCommand(MatterbridgeCameraAvStreamManagementServer.id, 'snapshotStreamModify', request, this.context);
  }

  #validateOverlaySettings(request: OverlaySettings): void {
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
    if (request.watermarkEnabled !== undefined) stream.watermarkEnabled = request.watermarkEnabled;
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
    // Matter 1.6.1 Application Cluster § 11.2.8.13.3 checks privacy after stream lookup and before capture.
    // First check: fail before starting ffmpeg when privacy is already on.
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
    this.#checkSnapshotPrivacy();
    // Matter 1.6.1 Application Cluster § 11.2.8.14.3 requires the dimensions of the supplied JPEG.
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
