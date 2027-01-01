/**
 * @file packages/core/buntest/behaviors/cameraTestUtils.ts
 * @description This file contains the test helpers of the camera servers: allocation of the video, audio and snapshot streams.
 * @author Luca Liguori
 */

import { CameraAvStreamManagement } from '@matter/types/clusters/camera-av-stream-management';
import { StreamUsage } from '@matter/types/globals';

import type { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';

/**
 * Allocates one stream of each given kind the camera supports, through the cluster commands like a controller does.
 *
 * The video stream covers every resolution of the codec with the largest advertised mode, the audio stream uses the
 * first supported values and the snapshot stream covers every snapshot capability.
 *
 * @param {MatterbridgeEndpoint} endpoint - The camera endpoint, already added to the server node.
 * @param {('video' | 'audio' | 'snapshot')[]} [kinds] - The kinds to allocate; the unsupported ones are skipped.
 * @returns {Promise<void>} Resolves when the streams are allocated.
 */
export async function allocateStreams(endpoint: MatterbridgeEndpoint, kinds: ('video' | 'audio' | 'snapshot')[] = ['video', 'audio', 'snapshot']): Promise<void> {
  const [streamUsage] = endpoint.getAttribute(CameraAvStreamManagement, 'streamUsagePriorities') ?? [StreamUsage.LiveView];
  const supports = (kind: 'video' | 'audio' | 'snapshot', attribute: string): boolean => kinds.includes(kind) && endpoint.hasAttributeServer(CameraAvStreamManagement, attribute);
  if (supports('video', 'allocatedVideoStreams')) {
    const points = endpoint.getAttribute(CameraAvStreamManagement, 'rateDistortionTradeOffPoints') ?? [];
    const area = ({ resolution }: CameraAvStreamManagement.RateDistortionTradeOffPoints): number => resolution.width * resolution.height;
    const [{ codec, minBitRate }] = points.toSorted((a, b) => area(b) - area(a));
    const resolutions = points.filter((point) => point.codec === codec).map((point) => point.resolution);
    const widths = resolutions.map(({ width }) => width);
    const heights = resolutions.map(({ height }) => height);
    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
      streamUsage,
      videoCodec: codec,
      minFrameRate: 1,
      maxFrameRate: endpoint.getAttribute(CameraAvStreamManagement, 'videoSensorParams')?.maxFps ?? 30,
      minResolution: { width: Math.min(...widths), height: Math.min(...heights) },
      maxResolution: { width: Math.max(...widths), height: Math.max(...heights) },
      minBitRate,
      maxBitRate: minBitRate * 4,
      keyFrameInterval: 4000,
    });
  }
  const microphone = supports('audio', 'allocatedAudioStreams') ? endpoint.getAttribute(CameraAvStreamManagement, 'microphoneCapabilities') : undefined;
  if (microphone) {
    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', {
      streamUsage,
      audioCodec: microphone.supportedCodecs[0],
      channelCount: microphone.maxNumberOfChannels,
      sampleRate: microphone.supportedSampleRates[0],
      bitRate: 32_000,
      bitDepth: microphone.supportedBitDepths[0],
    });
  }
  if (supports('snapshot', 'allocatedSnapshotStreams')) {
    const capabilities = endpoint.getAttribute(CameraAvStreamManagement, 'snapshotCapabilities') ?? [];
    const sorted = capabilities.toSorted((a, b) => a.resolution.width * a.resolution.height - b.resolution.width * b.resolution.height);
    const [smallest] = sorted;
    const largest = sorted[sorted.length - 1];
    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', {
      imageCodec: largest.imageCodec,
      maxFrameRate: largest.maxFrameRate,
      minResolution: smallest.resolution,
      maxResolution: largest.resolution,
      quality: 90,
    });
  }
}
