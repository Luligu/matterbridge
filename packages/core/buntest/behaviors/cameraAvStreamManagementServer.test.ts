/**
 * @file packages/core/buntest/behaviors/cameraAvStreamManagementServer.test.ts
 * @description This file contains the bun tests for cameraAvStreamManagementServer.
 * @author Luca Liguori
 */

const NAME = 'CameraAvStreamManagementServerBehavior';
const MATTER_PORT = 6003;

import { afterEach, beforeEach, describe, expect, mock, test, vi } from 'bun:test';

import { CameraAvStreamManagement } from '@matter/types/clusters/camera-av-stream-management';
import { Status, StreamUsage, type Viewport } from '@matter/types/globals';
import { addBridgedDevice, aggregator } from '@matterbridge/test-utils/buntest/matter';
import { loggerDebugSpy, loggerErrorSpy, loggerFatalSpy, loggerInfoSpy, loggerWarnSpy, setupTest } from '@matterbridge/test-utils/buntest/setup';

import type { WeriftOfferOptions } from '../../src/behaviors/weriftSession.js';
import type { MatterbridgeEndpoint as MatterbridgeEndpointType } from '../../src/matterbridgeEndpoint.js';
import { useServerNode } from '../bunUtils.js';
import { allocateStreams } from './cameraTestUtils.js';

await setupTest(NAME, false);

// captureSnapshot() runs ffmpeg: replace it before the modules that import it are loaded.
const captureSnapshot = vi.fn();
const snapshotModule = await import('../../src/behaviors/snapshot.js');
await mock.module('../../src/behaviors/snapshot.js', () => ({ ...snapshotModule, captureSnapshot }));
const { TEST_SNAPSHOT_SOURCE } = snapshotModule;
const {
  allocateStreamId,
  createDefaultAudioCameraAvStreamManagementClusterServer,
  createDefaultCameraAvStreamManagementClusterServer,
  createDefaultIntercomCameraAvStreamManagementClusterServer,
  createDefaultSnapshotCameraAvStreamManagementClusterServer,
  defaultVideoCapabilities,
  MatterbridgeCameraAvStreamManagementServer,
} = await import('../../src/behaviors/cameraAvStreamManagementServer.js');
const { addWebRtcTransportProviderClient, addWebRtcTransportRequestorClient } = await import('../../src/behaviors/clients.js');
const { createDefaultWebRtcTransportProviderClusterServer, MatterbridgeWebRtcTransportProviderServer } = await import('../../src/behaviors/webRtcTransportProviderServer.js');
const { createDefaultWebRtcTransportRequestorClusterServer } = await import('../../src/behaviors/webRtcTransportRequestorServer.js');
const { WeriftWebRtcSession } = await import('../../src/behaviors/weriftSession.js');
const { AudioDoorbell } = await import('../../src/devices/audioDoorbell.js');
const { Camera } = await import('../../src/devices/camera.js');
const { SnapshotCamera } = await import('../../src/devices/snapshotCamera.js');
const { genericSwitch, intercom: intercomDeviceType } = await import('../../src/matterbridgeDeviceTypes.js');
const { MatterbridgeEndpoint } = await import('../../src/matterbridgeEndpoint.js');

const AV = CameraAvStreamManagement;
type StreamAttribute = 'allocatedVideoStreams' | 'allocatedAudioStreams' | 'allocatedSnapshotStreams';
const captured = Buffer.from('captured-jpeg');
const priorityError = 'setStreamPriorities cannot be invoked while snapshot, video or audio streams are allocated';
const video = (fields: Partial<CameraAvStreamManagement.VideoStreamAllocateRequest> = {}): CameraAvStreamManagement.VideoStreamAllocateRequest => ({
  streamUsage: StreamUsage.LiveView,
  videoCodec: AV.VideoCodec.H264,
  minFrameRate: 15,
  maxFrameRate: 30,
  minResolution: { width: 640, height: 360 },
  maxResolution: { width: 1920, height: 1080 },
  minBitRate: 500_000,
  maxBitRate: 2_000_000,
  keyFrameInterval: 2000,
  ...fields,
});
const audio = (fields: Partial<CameraAvStreamManagement.AudioStreamAllocateRequest> = {}): CameraAvStreamManagement.AudioStreamAllocateRequest => ({
  streamUsage: StreamUsage.LiveView,
  audioCodec: AV.AudioCodec.Opus,
  channelCount: 1,
  sampleRate: 48000,
  bitRate: 32000,
  bitDepth: 16,
  ...fields,
});
const opus = { maxNumberOfChannels: 1, supportedCodecs: [AV.AudioCodec.Opus], supportedSampleRates: [48000], supportedBitDepths: [16] };

/**
 * Reads a list of allocated streams as plain values: the attribute is a live matter.js view.
 *
 * @param {MatterbridgeEndpointType} endpoint - The endpoint.
 * @param {StreamAttribute} name - The attribute.
 * @returns {Record<string, unknown>[]} The streams.
 */
const streams = (endpoint: MatterbridgeEndpointType, name: StreamAttribute): Record<string, unknown>[] =>
  JSON.parse(JSON.stringify(endpoint.getAttribute(AV, name) ?? [])) as Record<string, unknown>[];

describe('MatterbridgeCameraAvStreamManagementServer', () => {
  useServerNode(MATTER_PORT);

  beforeEach(() => {
    captureSnapshot.mockReset();
  });

  afterEach(() => {
    expect(loggerWarnSpy).not.toHaveBeenCalled();
    expect(loggerErrorSpy).not.toHaveBeenCalled();
    expect(loggerFatalSpy).not.toHaveBeenCalled();
  });

  test('snapshot streams are allocated, reused, validated and deallocated, and captureSnapshot reads its source', async () => {
    const device = new SnapshotCamera('Snapshot Camera Behavior', 'CAMERA-BEHAVIOR', {
      supportedStreamUsages: [StreamUsage.Recording, StreamUsage.LiveView],
      streamUsagePriorities: [StreamUsage.Recording, StreamUsage.LiveView],
    });
    expect(device.behaviors.has(MatterbridgeCameraAvStreamManagementServer.with(AV.Feature.Snapshot))).toBeTruthy();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    const snapshot = (fields: object): CameraAvStreamManagement.SnapshotStreamAllocateRequest => ({
      imageCodec: AV.ImageCodec.Jpeg,
      maxFrameRate: 10,
      minResolution: { width: 320, height: 240 },
      maxResolution: { width: 1280, height: 720 },
      quality: 90,
      ...fields,
    });
    const emitted: unknown[] = [];
    device.subscribeCommand(AV, 'snapshotStreamAllocate', (data) => emitted.push(data.command));
    await device.invokeBehaviorCommand(AV, 'snapshotStreamAllocate', snapshot({ maxFrameRate: 5, maxResolution: { width: 640, height: 480 }, quality: 75 }));
    // Any allocated stream blocks SetStreamPriorities.
    await expect(device.invokeBehaviorCommand(AV, 'setStreamPriorities', { streamPriorities: [StreamUsage.LiveView, StreamUsage.Recording] })).rejects.toThrow(priorityError);

    // The next identifier is allocated, a range outside SnapshotCapabilities is rejected, a contained one reuses the stream.
    await device.invokeBehaviorCommand(AV, 'snapshotStreamAllocate', snapshot({}));
    expect(streams(device, 'allocatedSnapshotStreams')).toContainEqual({
      snapshotStreamId: 1,
      imageCodec: AV.ImageCodec.Jpeg,
      frameRate: 10,
      minResolution: { width: 320, height: 240 },
      maxResolution: { width: 1280, height: 720 },
      quality: 90,
      referenceCount: 0,
      encodedPixels: false,
      hardwareEncoder: false,
    });
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('allocated snapshot stream 1'));
    await expect(
      device.invokeBehaviorCommand(AV, 'snapshotStreamAllocate', snapshot({ minResolution: { width: 100, height: 100 }, maxResolution: { width: 200, height: 200 } })),
    ).rejects.toThrow('snapshotStreamAllocate requested minResolution/maxResolution range does not match any entry in snapshotCapabilities');
    // A contained range reuses the stream with no other side effects (Matter 1.6.1 Application Cluster § 11.2.8.8.8), so the original request still finds it.
    await device.invokeBehaviorCommand(AV, 'snapshotStreamAllocate', snapshot({ minResolution: { width: 700, height: 500 } }));
    expect(streams(device, 'allocatedSnapshotStreams')).toContainEqual(
      expect.objectContaining({ snapshotStreamId: 1, minResolution: { width: 320, height: 240 }, maxResolution: { width: 1280, height: 720 } }),
    );
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('reused snapshot stream 1'));
    loggerInfoSpy.mockClear();
    await device.invokeBehaviorCommand(AV, 'snapshotStreamAllocate', snapshot({}));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('reused snapshot stream 1'));
    // A range that overlaps stream 1 without being contained in it is not reused: a new stream is allocated and stream 1 keeps its range.
    await device.invokeBehaviorCommand(AV, 'snapshotStreamAllocate', snapshot({ minResolution: { width: 640, height: 480 }, maxResolution: { width: 1920, height: 1080 } }));
    expect(streams(device, 'allocatedSnapshotStreams')).toContainEqual(
      expect.objectContaining({ snapshotStreamId: 1, minResolution: { width: 320, height: 240 }, maxResolution: { width: 1280, height: 720 } }),
    );
    expect(streams(device, 'allocatedSnapshotStreams')).toContainEqual(
      expect.objectContaining({ snapshotStreamId: 2, minResolution: { width: 640, height: 480 }, maxResolution: { width: 1920, height: 1080 } }),
    );
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('allocated snapshot stream 2'));
    await device.invokeBehaviorCommand(AV, 'snapshotStreamDeallocate', { snapshotStreamId: 2 });
    expect(emitted).toEqual(['snapshotStreamAllocate', 'snapshotStreamAllocate', 'snapshotStreamAllocate', 'snapshotStreamAllocate', 'snapshotStreamAllocate']);
    await device.invokeBehaviorCommand(AV, 'snapshotStreamDeallocate', { snapshotStreamId: 1 });
    expect(streams(device, 'allocatedSnapshotStreams')).not.toContainEqual(expect.objectContaining({ snapshotStreamId: 1 }));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('deallocated snapshot stream 1'));
    await expect(device.invokeBehaviorCommand(AV, 'snapshotStreamDeallocate', { snapshotStreamId: 99 })).rejects.toThrow(
      'snapshot stream 99 is not present in allocatedSnapshotStreams',
    );

    // Without a snapshotSource and without a WebRtcTransportProvider there is nothing to capture from.
    for (const [snapshotStreamId, label] of [
      [0, '0'],
      [null, 'auto'],
    ] as const) {
      await expect(device.invokeBehaviorCommand(AV, 'captureSnapshot', { snapshotStreamId, requestedResolution: { width: 640, height: 480 } })).rejects.toThrow(
        'cannot capture snapshot: no snapshotSource is configured and the endpoint has no WebRtcTransportProvider cluster to read the video source from',
      );
      expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining(`capturing snapshot ${label}`));
    }
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeCameraAvStreamManagementServer: captureSnapshot called with snapshotStreamId 0'));
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('cannot capture snapshot: no snapshotSource is configured and the endpoint has no WebRtcTransportProvider cluster'),
    );
    expect(captureSnapshot).not.toHaveBeenCalled();
    await expect(device.invokeBehaviorCommand(AV, 'captureSnapshot', { snapshotStreamId: 77, requestedResolution: { width: 640, height: 480 } })).rejects.toThrow(
      'snapshot stream 77 is not present in allocatedSnapshotStreams',
    );

    // A snapshotSource configured on the cluster: the test pattern, or the configured device.
    const server = MatterbridgeCameraAvStreamManagementServer.with(AV.Feature.Snapshot);
    const capture = async (): Promise<CameraAvStreamManagement.CaptureSnapshotResponse> =>
      device.act(async (agent) => agent.get(MatterbridgeCameraAvStreamManagementServer).captureSnapshot({ snapshotStreamId: 0, requestedResolution: { width: 640, height: 480 } }));
    captureSnapshot.mockResolvedValue({ data: captured, byteLength: captured.length, width: 640, height: 480, quality: 6, downgraded: false });
    await device.setStateOf(server, { snapshotSource: 'test' });
    expect(await capture()).toEqual({ data: captured, imageCodec: AV.ImageCodec.Jpeg, resolution: { width: 640, height: 480 } });
    expect(captureSnapshot).toHaveBeenLastCalledWith({ src: TEST_SNAPSHOT_SOURCE, width: 640, height: 480 });
    for (const [snapshotSource, snapshotSourceDevice] of [
      ['webcam', '/dev/video0'],
      ['rtsp', 'rtsp://user:pass@camera/stream'],
    ] as const) {
      await device.setStateOf(server, { snapshotSource, snapshotSourceDevice });
      await capture();
      expect(captureSnapshot).toHaveBeenLastCalledWith({ src: snapshotSourceDevice, width: 640, height: 480 });
    }
    captureSnapshot.mockClear();
    await device.setStateOf(server, { snapshotSource: 'webcam', snapshotSourceDevice: undefined });
    await expect(capture()).rejects.toMatchObject({ code: Status.Failure, message: expect.stringContaining('snapshotSource=webcam requires snapshotSourceDevice to be set') });
    expect(captureSnapshot).not.toHaveBeenCalled();
    await device.setStateOf(server, { snapshotSource: undefined, snapshotSourceDevice: undefined });
    loggerErrorSpy.mockClear();
  });

  test('setStreamPriorities validates the priorities once no stream is allocated', async () => {
    const device = new SnapshotCamera('Snapshot Camera Priorities', 'CAMERA-PRIORITIES', {
      supportedStreamUsages: [StreamUsage.Recording, StreamUsage.LiveView],
      streamUsagePriorities: [StreamUsage.Recording, StreamUsage.LiveView],
    });
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();
    expect(streams(device, 'allocatedSnapshotStreams')).toEqual([]);
    await expect(device.invokeBehaviorCommand(AV, 'captureSnapshot', { snapshotStreamId: null, requestedResolution: { width: 640, height: 480 } })).rejects.toThrow(
      'snapshot stream auto is not present in allocatedSnapshotStreams',
    );
    await expect(device.invokeBehaviorCommand(AV, 'setStreamPriorities', { streamPriorities: [StreamUsage.Analysis] })).rejects.toThrow(
      'streamPriorities shall only contain entries found in supportedStreamUsages',
    );
    await expect(device.invokeBehaviorCommand(AV, 'setStreamPriorities', { streamPriorities: [StreamUsage.Recording, StreamUsage.Recording] })).rejects.toThrow(
      'streamPriorities shall not contain duplicate values',
    );
    await device.invokeBehaviorCommand(AV, 'setStreamPriorities', { streamPriorities: [StreamUsage.LiveView, StreamUsage.Recording] });
    expect([...(device.getAttribute(AV, 'streamUsagePriorities') ?? [])]).toEqual([StreamUsage.LiveView, StreamUsage.Recording]);
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('setting stream priorities to [3, 1]'));
  });

  test('a camera starts without streams, then video and audio streams are allocated, reused and deallocated', async () => {
    const camera = new Camera('Camera Behavior', 'CAMERA-AV-BEHAVIOR', { maxConcurrentEncoders: 2 });
    expect(await addBridgedDevice(aggregator, camera, 0, 0, 0, 0)).toBeTruthy();
    for (const name of ['allocatedVideoStreams', 'allocatedAudioStreams', 'allocatedSnapshotStreams'] as const) expect(streams(camera, name)).toEqual([]);

    // Video: invalid requests are rejected, then streams are allocated, reused and deallocated.
    const videoRejections: [Partial<CameraAvStreamManagement.VideoStreamAllocateRequest>, string][] = [
      [{ streamUsage: StreamUsage.Analysis }, 'stream usage 2 is not present in streamUsagePriorities'],
      [{ streamUsage: StreamUsage.Internal }, 'stream usage Internal is not allowed for VideoStreamAllocate'],
      // oxlint-disable-next-line typescript/no-unsafe-enum-assignment
      [{ videoCodec: 10 as CameraAvStreamManagement.VideoCodec }, 'videoCodec 10 is not a valid VideoCodecEnum value'],
      [{ minFrameRate: 31 }, 'minFrameRate 31 must not be greater than MaxFrameRate 30'],
      [{ minBitRate: 2_000_001 }, 'minBitRate 2000001 must not be greater than MaxBitRate 2000000'],
      [
        { minResolution: { width: 7680, height: 4320 }, maxResolution: { width: 7680, height: 4320 } },
        'videoStreamAllocate requested parameters do not match any entry in rateDistortionTradeOffPoints or exceed videoSensorParams',
      ],
    ];
    for (const [fields, message] of videoRejections) await expect(camera.invokeBehaviorCommand(AV, 'videoStreamAllocate', video(fields))).rejects.toThrow(message);
    await camera.invokeBehaviorCommand(AV, 'videoStreamAllocate', video());
    expect(streams(camera, 'allocatedVideoStreams')).toContainEqual(expect.objectContaining({ videoStreamId: 0, streamUsage: StreamUsage.LiveView, referenceCount: 0 }));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('allocated video stream 0 for usage 3'));
    await camera.invokeBehaviorCommand(AV, 'videoStreamAllocate', video());
    expect(streams(camera, 'allocatedVideoStreams')).toHaveLength(1);
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('reused video stream 0 for usage 3'));
    await camera.invokeBehaviorCommand(AV, 'videoStreamAllocate', video({ streamUsage: StreamUsage.Recording }));
    expect(streams(camera, 'allocatedVideoStreams')).toContainEqual(expect.objectContaining({ videoStreamId: 1, streamUsage: StreamUsage.Recording, referenceCount: 0 }));
    await expect(camera.invokeBehaviorCommand(AV, 'videoStreamDeallocate', { videoStreamId: 99 })).rejects.toThrow('video stream 99 is not present in allocatedVideoStreams');
    await camera.invokeBehaviorCommand(AV, 'videoStreamDeallocate', { videoStreamId: 1 });
    expect(streams(camera, 'allocatedVideoStreams')).not.toContainEqual(expect.objectContaining({ videoStreamId: 1 }));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('deallocated video stream 1'));

    // Audio: the same flow.
    const audioRejections: [Partial<CameraAvStreamManagement.AudioStreamAllocateRequest>, string][] = [
      [{ streamUsage: StreamUsage.Analysis }, 'stream usage 2 is not present in streamUsagePriorities'],
      [{ streamUsage: StreamUsage.Internal }, 'stream usage Internal is not allowed for AudioStreamAllocate'],
      // oxlint-disable-next-line typescript/no-unsafe-enum-assignment
      [{ audioCodec: 10 as CameraAvStreamManagement.AudioCodec }, 'audioCodec 10 is not a valid AudioCodecEnum value'],
      [{ bitDepth: 48 }, 'bitDepth 48 is not one of 8, 16, 24, 32'],
      [{ sampleRate: 44100 }, 'audioStreamAllocate requested audioCodec, channelCount, sampleRate or bitDepth is not supported by microphoneCapabilities'],
    ];
    for (const [fields, message] of audioRejections) await expect(camera.invokeBehaviorCommand(AV, 'audioStreamAllocate', audio(fields))).rejects.toThrow(message);
    await camera.invokeBehaviorCommand(AV, 'audioStreamAllocate', audio());
    expect(streams(camera, 'allocatedAudioStreams')).toContainEqual(expect.objectContaining({ audioStreamId: 0, streamUsage: StreamUsage.LiveView, referenceCount: 0 }));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('allocated audio stream 0 for usage 3'));
    await camera.invokeBehaviorCommand(AV, 'audioStreamAllocate', audio());
    expect(streams(camera, 'allocatedAudioStreams')).toHaveLength(1);
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('reused audio stream 0 for usage 3'));
    await camera.invokeBehaviorCommand(AV, 'audioStreamAllocate', audio({ streamUsage: StreamUsage.Recording }));
    expect(streams(camera, 'allocatedAudioStreams')).toContainEqual(expect.objectContaining({ audioStreamId: 1, streamUsage: StreamUsage.Recording, referenceCount: 0 }));
    await camera.invokeBehaviorCommand(AV, 'audioStreamDeallocate', { audioStreamId: 1 });
    await expect(camera.invokeBehaviorCommand(AV, 'audioStreamDeallocate', { audioStreamId: 99 })).rejects.toThrow('audio stream 99 is not present in allocatedAudioStreams');
    await camera.invokeBehaviorCommand(AV, 'audioStreamDeallocate', { audioStreamId: 0 });
    expect(streams(camera, 'allocatedAudioStreams')).toEqual([]);
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('deallocated audio stream 0'));
  });

  test('MaxConcurrentEncoders, and an allocated video or audio stream blocking SetStreamPriorities', async () => {
    const single = new Camera('Camera Single Encoder', 'CAMERA-SINGLE-ENCODER');
    expect(await addBridgedDevice(aggregator, single, 0, 0, 0, 0)).toBeTruthy();
    await single.invokeBehaviorCommand(AV, 'videoStreamAllocate', video());
    await expect(single.invokeBehaviorCommand(AV, 'videoStreamAllocate', video({ streamUsage: StreamUsage.Recording }))).rejects.toThrow(
      'videoStreamAllocate would exceed maxConcurrentEncoders (1)',
    );

    const videoOnly = new Camera('Camera Video Priorities', 'CAMERA-VIDEO-PRIORITIES');
    expect(await addBridgedDevice(aggregator, videoOnly, 0, 0, 0, 0)).toBeTruthy();
    await videoOnly.invokeBehaviorCommand(AV, 'videoStreamAllocate', video());
    await expect(videoOnly.invokeBehaviorCommand(AV, 'setStreamPriorities', { streamPriorities: [StreamUsage.Recording, StreamUsage.LiveView] })).rejects.toThrow(priorityError);
    const audioOnly = new Camera('Camera Audio Priorities', 'CAMERA-AUDIO-PRIORITIES');
    expect(await addBridgedDevice(aggregator, audioOnly, 0, 0, 0, 0)).toBeTruthy();
    await audioOnly.invokeBehaviorCommand(AV, 'audioStreamAllocate', audio());
    await expect(audioOnly.invokeBehaviorCommand(AV, 'setStreamPriorities', { streamPriorities: [StreamUsage.Recording, StreamUsage.LiveView] })).rejects.toThrow(priorityError);
  });

  test.each([true, false])('should expose independent overlay controls when watermark is %s', async (watermark) => {
    const endpoint = new Camera(`Camera Overlay ${watermark}`, `CAMERA-OVERLAY-${watermark}`, { watermark, osd: !watermark, privacy: false });
    expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();
    await allocateStreams(endpoint);
    expect(endpoint.getAttribute(AV.id, 'featureMap')).toMatchObject({ privacy: false, watermark, onScreenDisplay: !watermark });
    const change = watermark ? { watermarkEnabled: true } : { osdEnabled: true };
    await endpoint.invokeBehaviorCommand(AV, 'videoStreamModify', { videoStreamId: 0, ...change });
    const overlays = watermark ? '(watermarkEnabled true, osdEnabled undefined)' : '(watermarkEnabled undefined, osdEnabled true)';
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining(`modifying video stream 0 ${overlays} (endpoint ${endpoint.maybeId}.${endpoint.maybeNumber})`));
    const [stream] = streams(endpoint, 'allocatedVideoStreams');
    expect([stream.watermarkEnabled, stream.osdEnabled]).toEqual(watermark ? [true, undefined] : [undefined, true]);
    await expect(endpoint.invokeBehaviorCommand(AV, 'videoStreamModify', { videoStreamId: 0, watermarkEnabled: false, osdEnabled: false })).rejects.toThrow(
      'unsupported overlay settings',
    );
    expect(streams(endpoint, 'allocatedVideoStreams')[0]).toMatchObject(change);
    await expect(endpoint.act(async (agent) => agent.get(MatterbridgeCameraAvStreamManagementServer).snapshotStreamModify({ snapshotStreamId: 0, ...change }))).rejects.toThrow(
      'requires a hardware encoder',
    );
  });

  test('should reject missing and internal streams and preserve omitted hardware snapshot settings', async () => {
    const endpoint = new Camera('Camera Modify', 'CAMERA-MODIFY', { watermark: true, osd: true });
    expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();
    await allocateStreams(endpoint);
    const server = MatterbridgeCameraAvStreamManagementServer;
    const modifyVideo = async (videoStreamId: number): Promise<unknown> => endpoint.invokeBehaviorCommand(AV, 'videoStreamModify', { videoStreamId, osdEnabled: true });
    const modifySnapshot = async (snapshotStreamId: number): Promise<void> =>
      endpoint.act(async (agent) => agent.get(server).snapshotStreamModify({ snapshotStreamId, watermarkEnabled: true }));
    await expect(modifyVideo(1)).rejects.toThrow('video stream 1 not found');
    await expect(modifySnapshot(1)).rejects.toThrow('snapshot stream 1 not found');

    const state = endpoint.stateOf(server);
    await endpoint.setStateOf(server, {
      allocatedVideoStreams: state.allocatedVideoStreams.map((stream) => ({ ...stream, streamUsage: StreamUsage.Internal })),
      allocatedSnapshotStreams: state.allocatedSnapshotStreams.map((stream) => ({ ...stream, hardwareEncoder: true, osdEnabled: true })),
    });
    await expect(modifyVideo(0)).rejects.toThrow('video stream 0 is internal');
    await modifySnapshot(0);
    expect(loggerInfoSpy).toHaveBeenCalledWith(
      expect.stringContaining(`modifying snapshot stream 0 (watermarkEnabled true, osdEnabled undefined) (endpoint ${endpoint.maybeId}.${endpoint.maybeNumber})`),
    );
    expect(streams(endpoint, 'allocatedSnapshotStreams')[0]).toMatchObject({ watermarkEnabled: true, osdEnabled: true });
  });

  test('should validate snapshot overlay fields before checking the encoder', async () => {
    const endpoint = new Camera('Camera Snapshot Modify', 'CAMERA-SNAPSHOT-MODIFY', { watermark: true, osd: true });
    expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();
    await allocateStreams(endpoint);
    const modify = async (watermarkEnabled?: boolean): Promise<void> =>
      endpoint.act(async (agent) => agent.get(MatterbridgeCameraAvStreamManagementServer).snapshotStreamModify({ snapshotStreamId: 0, watermarkEnabled }));
    await expect(modify()).rejects.toMatchObject({ code: Status.InvalidCommand });
    await expect(modify(false)).rejects.toMatchObject({ code: Status.DynamicConstraintError });
  });

  test('streams allocated without the watermark and OSD features have no overlay fields', async () => {
    const plain = new Camera('Camera Stream Features', 'CAMERA-STREAM-FEATURES');
    expect(await addBridgedDevice(aggregator, plain, 0, 0, 0, 0)).toBeTruthy();
    await allocateStreams(plain);
    expect(plain.getAttribute(AV.id, 'featureMap')).toMatchObject({ watermark: false, onScreenDisplay: false });
    const [videoStream] = streams(plain, 'allocatedVideoStreams');
    const [snapshotStream] = streams(plain, 'allocatedSnapshotStreams');
    for (const stream of [videoStream, snapshotStream]) expect([stream.watermarkEnabled, stream.osdEnabled]).toEqual([undefined, undefined]);
    expect(plain.getAttribute(AV.id, 'acceptedCommandList')).not.toContain(0x05);
    expect(plain.getAttribute(AV.id, 'acceptedCommandList')).not.toContain(0x09);
  });

  test('initialize recomputes the stale reference counts of the restored streams (Matter 1.6.1 § 11.2.6.11.13)', async () => {
    const camera = new Camera('Camera Stale References', 'CAMERA-STALE-REFERENCES', { watermark: true, osd: true });
    expect(await addBridgedDevice(aggregator, camera, 0, 0, 0, 0)).toBeTruthy();
    await allocateStreams(camera);

    // Counts persisted while three sessions were still open, as storage restores them after a restart.
    const restored = camera.stateOf(MatterbridgeCameraAvStreamManagementServer);
    await camera.setStateOf(MatterbridgeCameraAvStreamManagementServer, {
      allocatedVideoStreams: restored.allocatedVideoStreams.map((stream) => ({ ...stream, referenceCount: 3 })),
      allocatedAudioStreams: restored.allocatedAudioStreams.map((stream) => ({ ...stream, referenceCount: 3 })),
      allocatedSnapshotStreams: restored.allocatedSnapshotStreams.map((stream) => ({ ...stream, referenceCount: 1 })),
    });
    const stale = { video: streams(camera, 'allocatedVideoStreams'), audio: streams(camera, 'allocatedAudioStreams'), snapshot: streams(camera, 'allocatedSnapshotStreams') };
    expect([stale.video.length, stale.audio.length, stale.snapshot.length]).toEqual([1, 1, 1]);
    await expect(camera.invokeBehaviorCommand(AV, 'videoStreamDeallocate', { videoStreamId: 0 })).rejects.toThrow('video stream 0 is in use');

    // Run the startup path over the restored state, then again over counts that are already 0.
    for (let restart = 0; restart < 2; restart++) {
      await camera.act((agent) => agent.get(MatterbridgeCameraAvStreamManagementServer).initialize());

      // Only the counts change: the streams themselves are kept.
      expect(streams(camera, 'allocatedVideoStreams')).toEqual(stale.video.map((stream) => ({ ...stream, referenceCount: 0 })));
      expect(streams(camera, 'allocatedAudioStreams')).toEqual(stale.audio.map((stream) => ({ ...stream, referenceCount: 0 })));
      expect(streams(camera, 'allocatedSnapshotStreams')).toEqual(stale.snapshot.map((stream) => ({ ...stream, referenceCount: 0 })));
    }
    await expect(camera.invokeBehaviorCommand(AV, 'videoStreamDeallocate', { videoStreamId: 0 })).resolves.toBeUndefined();
    await expect(camera.invokeBehaviorCommand(AV, 'audioStreamDeallocate', { audioStreamId: 0 })).resolves.toBeUndefined();
    await expect(camera.invokeBehaviorCommand(AV, 'snapshotStreamDeallocate', { snapshotStreamId: 0 })).resolves.toBeUndefined();
  });

  test('should advertise a fixed resolution as the maximum and every supported resolution otherwise', () => {
    const sizes = (videoResolution?: string): string[] =>
      defaultVideoCapabilities(videoResolution).rateDistortionTradeOffPoints.map(({ resolution }) => `${resolution.width}x${resolution.height}`);

    // The advertised modes are the resolutions the WebRTC session can send.
    for (const videoResolution of [undefined, '', 'auto', '1920x1080']) expect(sizes(videoResolution)).toEqual([...WeriftWebRtcSession.SUPPORTED_VIDEO_RESOLUTIONS]);
    expect(sizes('1280x960')).toEqual(['1280x960', '1280x720', '640x480', '640x360', '320x240']);
    expect(sizes('1280x720')).toEqual(['1280x720', '640x480', '640x360', '320x240']);
    expect(sizes('640x480')).toEqual(['640x480', '640x360', '320x240']);
    expect(sizes('640x360')).toEqual(['640x360', '320x240']);
    expect(sizes('320x240')).toEqual(['320x240']);
    // An unsupported value is sent as the session default.
    expect(sizes('4000x3000')).toEqual([WeriftWebRtcSession.DEFAULT_VIDEO_RESOLUTION, '320x240']);
    expect(defaultVideoCapabilities('640x480')).toMatchObject({
      videoSensorParams: { sensorWidth: 640, sensorHeight: 480, maxFps: 60 },
      minViewportResolution: { width: 320, height: 240 },
    });
  });

  test('should keep the restored streams that a mode can serve and replace the viewport that no longer suits the configured resolution on initialize', async () => {
    // The default streams that Matterbridge up to 3.11.9 allocated at the first start for auto and for 320x240.
    const full = {
      streamUsage: StreamUsage.LiveView,
      videoCodec: AV.VideoCodec.H264,
      minFrameRate: 1,
      maxFrameRate: 60,
      minResolution: { width: 320, height: 240 },
      maxResolution: { width: 1920, height: 1080 },
      minBitRate: 1_000_000,
      maxBitRate: 4_000_000,
      keyFrameInterval: 4000,
    };
    const small = { ...full, maxResolution: { width: 320, height: 240 }, minBitRate: 150_000, maxBitRate: 600_000 };
    const controller = { ...full, minFrameRate: 30, maxFrameRate: 30, minBitRate: 150_000 };
    const weriftOfferOptions = { offerVideo: true, offerAudio: false, videoSource: 'none', audioSource: 'none' } as const;
    const fixed = new Camera('Camera Fixed Restore', 'CAMERA-FIXED-RESTORE', {
      watermark: true,
      osd: true,
      weriftOfferOptions: { ...weriftOfferOptions, videoResolution: '640x360' },
    });
    const auto = new Camera('Camera Auto Restore', 'CAMERA-AUTO-RESTORE', { watermark: true, osd: true, weriftOfferOptions });
    const restart = async (endpoint: typeof fixed, stream: Readonly<CameraAvStreamManagement.VideoStreamAllocateRequest>, viewport: Viewport): Promise<unknown> => {
      // Assigned as a whole, as a restore from storage does: setStateOf would patch the current stream field by field.
      await endpoint.act((agent) => {
        const { state } = agent.get(MatterbridgeCameraAvStreamManagementServer);
        state.allocatedVideoStreams = [{ ...stream, videoStreamId: 7, referenceCount: 0, watermarkEnabled: false, osdEnabled: false }];
        state.viewport = viewport;
      });
      await endpoint.act((agent) => agent.get(MatterbridgeCameraAvStreamManagementServer).initialize());
      return (endpoint.getAttribute(AV, 'allocatedVideoStreams') ?? []).map(({ videoStreamId, maxResolution }) => [videoStreamId, maxResolution.width, maxResolution.height]);
    };
    expect(await addBridgedDevice(aggregator, fixed, 0, 0, 0, 0)).toBeTruthy();
    expect(await addBridgedDevice(aggregator, auto, 0, 0, 0, 0)).toBeTruthy();

    // A stored stream is kept while a mode can serve it; only the viewport follows a lower maximum.
    expect(await restart(fixed, full, { x1: 0, y1: 0, x2: 1920, y2: 1080 })).toEqual([[7, 1920, 1080]]);
    expect(fixed.getAttribute(AV, 'viewport')).toEqual({ x1: 0, y1: 0, x2: 640, y2: 360 });
    expect(await restart(auto, small, { x1: 100, y1: 100, x2: 740, y2: 460 })).toEqual([[7, 320, 240]]);
    expect(auto.getAttribute(AV, 'viewport')).toEqual({ x1: 100, y1: 100, x2: 740, y2: 460 });
    expect(await restart(auto, full, { x1: 0, y1: 0, x2: 1920, y2: 1080 })).toEqual([[7, 1920, 1080]]);
    expect(await restart(fixed, controller, { x1: 0, y1: 0, x2: 640, y2: 360 })).toEqual([[7, 1920, 1080]]);
    // No mode up to 640x360 can serve this one, so it is dropped and nothing replaces it.
    expect(await restart(fixed, { ...controller, minResolution: { width: 1280, height: 720 } }, { x1: 0, y1: 0, x2: 640, y2: 360 })).toEqual([]);
  });

  test('a camera without encoder modes keeps its restored streams on initialize', async () => {
    const endpoint = new Camera('Camera No Modes', 'CAMERA-NO-MODES', { rateDistortionTradeOffPoints: [] });
    expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();
    await endpoint.act((agent) => {
      const cameraServer = agent.get(MatterbridgeCameraAvStreamManagementServer);
      cameraServer.state.allocatedVideoStreams = [
        {
          videoStreamId: 7,
          streamUsage: StreamUsage.LiveView,
          videoCodec: AV.VideoCodec.H264,
          minFrameRate: 1,
          maxFrameRate: 30,
          minResolution: { width: 320, height: 240 },
          maxResolution: { width: 1920, height: 1080 },
          minBitRate: 1_000_000,
          maxBitRate: 4_000_000,
          keyFrameInterval: 4000,
          referenceCount: 0,
        },
      ];
      cameraServer.initialize();
    });
    expect((endpoint.getAttribute(AV, 'allocatedVideoStreams') ?? []).map(({ videoStreamId }) => videoStreamId)).toEqual([7]);
  });

  test('should block snapshots for hard or live privacy but allow recording privacy', async () => {
    const endpoint = new Camera('Private Snapshot', 'PRIVATE-SNAPSHOT', {
      hardPrivacyModeOn: true,
      weriftOfferOptions: { offerVideo: true, offerAudio: false, videoSource: 'test', audioSource: 'none' },
    });
    expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();
    await allocateStreams(endpoint);
    const capture = async (snapshotStreamId: number | null): Promise<CameraAvStreamManagement.CaptureSnapshotResponse> =>
      endpoint.act(async (agent) => agent.get(MatterbridgeCameraAvStreamManagementServer).captureSnapshot({ snapshotStreamId, requestedResolution: { width: 640, height: 480 } }));
    captureSnapshot.mockReset();
    await expect(capture(99)).rejects.toMatchObject({ code: Status.NotFound });
    await expect(capture(null)).rejects.toMatchObject({ code: Status.InvalidInState });
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { hardPrivacyModeOn: false, softLivestreamPrivacyModeEnabled: true });
    await expect(capture(0)).rejects.toMatchObject({ code: Status.InvalidInState });
    expect(captureSnapshot).not.toHaveBeenCalled();
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softLivestreamPrivacyModeEnabled: false, softRecordingPrivacyModeEnabled: true });
    captureSnapshot.mockResolvedValue({ data: Buffer.from('jpeg'), byteLength: 4, width: 640, height: 480, quality: 6, downgraded: false });
    await expect(capture(null)).resolves.toMatchObject({ resolution: { width: 640, height: 480 } });
    captureSnapshot.mockImplementationOnce(async () => {
      await endpoint.setAttribute(CameraAvStreamManagement, 'hardPrivacyModeOn', true);
      return { data: Buffer.from('jpeg'), byteLength: 4, width: 640, height: 480, quality: 6, downgraded: false };
    });
    await expect(capture(null)).rejects.toMatchObject({ code: Status.InvalidInState });
  });

  test('captureSnapshot reads the WebRtcTransportProvider video source', async () => {
    const camera = new Camera('Camera Snapshot Source', 'CAMERA-SNAPSHOT-SOURCE', {
      weriftOfferOptions: { offerVideo: true, offerAudio: false, videoSource: 'test', audioSource: 'none' },
    });
    expect(await addBridgedDevice(aggregator, camera, 0, 0, 0, 0)).toBeTruthy();
    await allocateStreams(camera);
    const request = { snapshotStreamId: null, requestedResolution: { width: 1920, height: 1080 } };
    const capture = async (): Promise<CameraAvStreamManagement.CaptureSnapshotResponse> =>
      camera.act(async (agent) => agent.get(MatterbridgeCameraAvStreamManagementServer).captureSnapshot(request));
    const setVideoSource = async (options: Partial<WeriftOfferOptions>): Promise<void> => {
      const original = camera.stateOf(MatterbridgeWebRtcTransportProviderServer).weriftOfferOptions;
      await camera.setStateOf(MatterbridgeWebRtcTransportProviderServer, { weriftOfferOptions: { ...original, ...options } });
    };
    const fullHd = { data: captured, byteLength: captured.length, width: 1920, height: 1080, quality: 6, downgraded: false };
    captureSnapshot.mockResolvedValue(fullHd);

    expect(await capture()).toEqual({ data: captured, imageCodec: AV.ImageCodec.Jpeg, resolution: { width: 1920, height: 1080 } });
    expect(captureSnapshot).toHaveBeenLastCalledWith({ src: TEST_SNAPSHOT_SOURCE, width: 1920, height: 1080 });
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('captured snapshot 13B at 1920x1080, quality 6 (endpoint'));
    for (const [videoSource, videoSourceDevice] of [
      ['webcam', '/dev/video0'],
      ['rtsp', 'rtsp://user:pass@camera/stream'],
    ] as const) {
      await setVideoSource({ videoSource, videoSourceDevice });
      await capture();
      expect(captureSnapshot).toHaveBeenLastCalledWith({ src: videoSourceDevice, width: 1920, height: 1080 });
      // Without the device it is rejected before capturing.
      captureSnapshot.mockClear();
      await setVideoSource({ videoSource, videoSourceDevice: undefined });
      await expect(capture()).rejects.toThrow(`cannot capture snapshot: weriftOfferOptions.videoSource=${videoSource} requires videoSourceDevice to be set`);
      expect(captureSnapshot).not.toHaveBeenCalled();
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining(`weriftOfferOptions.videoSource=${videoSource} requires videoSourceDevice to be set`));
      loggerErrorSpy.mockClear();
    }

    // A downgraded capture reports the encoded height.
    await setVideoSource({ videoSource: 'test' });
    captureSnapshot.mockResolvedValue({ ...fullHd, width: 640, height: 360, quality: 31, downgraded: true });
    expect((await capture()).resolution).toEqual({ width: 640, height: 360 });
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('captured snapshot 13B at 640x360, quality 31 (downgraded)'));
    // A failed capture, an Error or not, is FAILURE.
    for (const [rejection, message] of [
      [new Error('Cannot capture snapshot: missing dependency ffmpeg'), 'snapshot capture failed: Cannot capture snapshot: missing dependency ffmpeg'],
      ['ffmpeg crashed', 'snapshot capture failed: ffmpeg crashed'],
    ] as const) {
      captureSnapshot.mockRejectedValue(rejection);
      await expect(capture()).rejects.toMatchObject({ code: Status.Failure, message: expect.stringContaining(message) });
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining(message));
      loggerErrorSpy.mockClear();
    }
    // videoSource none has no source at all.
    captureSnapshot.mockClear();
    await setVideoSource({ videoSource: 'none' });
    await expect(capture()).rejects.toMatchObject({ code: Status.Failure, message: expect.stringContaining('weriftOfferOptions.videoSource=none provides no video source') });
    expect(captureSnapshot).not.toHaveBeenCalled();
    loggerErrorSpy.mockClear();
  });

  test('the create helpers return the endpoint, and the intercom variant has audio but no video or snapshot', async () => {
    const jpeg = { resolution: { width: 1280, height: 720 }, maxFrameRate: 10, imageCodec: AV.ImageCodec.Jpeg, requiresEncodedPixels: false };
    const camera = new Camera('Camera Helper', 'CAMERA-HELPER');
    expect(
      createDefaultCameraAvStreamManagementClusterServer(camera, {
        maxContentBufferSize: 4_194_304,
        maxNetworkBandwidth: 10_000_000,
        supportedStreamUsages: [StreamUsage.LiveView],
        streamUsagePriorities: [StreamUsage.LiveView],
        maxConcurrentEncoders: 1,
        maxEncodedPixelRate: 1920 * 1080 * 30,
        videoSensorParams: { sensorWidth: 1920, sensorHeight: 1080, maxFps: 30 },
        minViewportResolution: { width: 640, height: 360 },
        rateDistortionTradeOffPoints: [{ codec: AV.VideoCodec.H264, resolution: { width: 1920, height: 1080 }, minBitRate: 1_000_000 }],
        currentFrameRate: 30,
        viewport: { x1: 0, y1: 0, x2: 1920, y2: 1080 },
        microphoneCapabilities: opus,
        snapshotCapabilities: [jpeg],
      }),
    ).toBe(camera);
    const doorbell = new AudioDoorbell('Audio Doorbell Helper', 'AUDIO-DOORBELL-HELPER');
    expect(
      createDefaultAudioCameraAvStreamManagementClusterServer(doorbell, {
        maxContentBufferSize: 65_536,
        maxNetworkBandwidth: 128_000,
        supportedStreamUsages: [StreamUsage.LiveView],
        streamUsagePriorities: [StreamUsage.LiveView],
        microphoneCapabilities: opus,
      }),
    ).toBe(doorbell);
    const snapshotCamera = new SnapshotCamera('Snapshot Camera Helper', 'CAMERA-HELPER', { powerSourceType: 'None' });
    expect(
      createDefaultSnapshotCameraAvStreamManagementClusterServer(snapshotCamera, {
        maxConcurrentEncoders: 1,
        maxEncodedPixelRate: 10000000,
        maxContentBufferSize: 1024,
        snapshotCapabilities: [jpeg],
        maxNetworkBandwidth: 10000,
        supportedStreamUsages: [StreamUsage.Recording],
        streamUsagePriorities: [StreamUsage.Recording],
      }),
    ).toBe(snapshotCamera);

    const intercom = new MatterbridgeEndpoint([intercomDeviceType], { id: 'IntercomHelper' });
    expect(
      createDefaultIntercomCameraAvStreamManagementClusterServer(intercom, {
        maxContentBufferSize: 65_536,
        maxNetworkBandwidth: 128_000,
        supportedStreamUsages: [StreamUsage.LiveView],
        streamUsagePriorities: [StreamUsage.LiveView],
        microphoneCapabilities: opus,
        speakerCapabilities: opus,
        twoWayTalkSupport: AV.TwoWayTalkSupportType.FullDuplex,
      }),
    ).toBe(intercom);
    createDefaultWebRtcTransportProviderClusterServer(intercom);
    createDefaultWebRtcTransportRequestorClusterServer(intercom);
    addWebRtcTransportProviderClient(intercom);
    addWebRtcTransportRequestorClient(intercom);
    intercom.addChildDeviceType('Switch', genericSwitch).createDefaultIdentifyClusterServer().createDefaultMomentarySwitchClusterServer();
    intercom.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, intercom, 0, 0, 0, 0)).toBeTruthy();
    const read = (name: string): unknown => JSON.parse(JSON.stringify(intercom.getAttribute(AV.id, name)));
    expect([read('microphoneCapabilities'), read('speakerCapabilities'), read('twoWayTalkSupport')]).toEqual([opus, opus, AV.TwoWayTalkSupportType.FullDuplex]);
    expect(['speakerMuted', 'speakerVolumeLevel', 'speakerMaxLevel', 'speakerMinLevel', 'microphoneMuted', 'microphoneVolumeLevel'].map(read)).toEqual([
      false,
      128,
      254,
      0,
      false,
      128,
    ]);
    expect(intercom.hasAttributeServer(AV, 'allocatedVideoStreams')).toBe(false);
    expect(intercom.hasAttributeServer(AV, 'allocatedSnapshotStreams')).toBe(false);
    expect(streams(intercom, 'allocatedAudioStreams')).toEqual([]);
  });

  test('should allocate stream ids monotonically, wrap past 65534, skip active ids, and throw when exhausted', () => {
    expect(allocateStreamId(0, new Set())).toEqual({ streamId: 0, nextCandidate: 1 });
    expect(allocateStreamId(1, new Set([1, 2]))).toEqual({ streamId: 3, nextCandidate: 4 });
    expect(allocateStreamId(65534, new Set())).toEqual({ streamId: 65534, nextCandidate: 0 });
    expect(allocateStreamId(65534, new Set([65534, 0]))).toEqual({ streamId: 1, nextCandidate: 2 });

    const allStreamIds = new Set(Array.from({ length: 65535 }, (_value, index) => index));
    expect(() => allocateStreamId(0, allStreamIds)).toThrow('No stream identifier is available');
  });

  test('should increment stream ids across deallocations and seed from restored streams', async () => {
    const endpoint = new Camera('Camera Monotonic Ids', 'CAMERA-MONOTONIC-IDS', { watermark: true, osd: true });
    expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();

    const videoRequest = {
      streamUsage: StreamUsage.LiveView,
      videoCodec: AV.VideoCodec.H264,
      minFrameRate: 15,
      maxFrameRate: 30,
      minResolution: { width: 640, height: 360 },
      maxResolution: { width: 1920, height: 1080 },
      minBitRate: 500_000,
      maxBitRate: 2_000_000,
      keyFrameInterval: 2000,
    };
    const audioRequest = {
      streamUsage: StreamUsage.LiveView,
      audioCodec: AV.AudioCodec.Opus,
      channelCount: 1,
      sampleRate: 48000,
      bitRate: 32000,
      bitDepth: 16,
    };
    const snapshotRequest = {
      imageCodec: AV.ImageCodec.Jpeg,
      maxFrameRate: 10,
      minResolution: { width: 320, height: 240 },
      maxResolution: { width: 640, height: 480 },
      quality: 90,
    };

    for (const expectedId of [0, 1]) {
      await endpoint.invokeBehaviorCommand(AV, 'videoStreamAllocate', videoRequest);
      await endpoint.invokeBehaviorCommand(AV, 'audioStreamAllocate', audioRequest);
      await endpoint.invokeBehaviorCommand(AV, 'snapshotStreamAllocate', snapshotRequest);
      expect(streams(endpoint, 'allocatedVideoStreams')).toEqual([expect.objectContaining({ videoStreamId: expectedId })]);
      expect(streams(endpoint, 'allocatedAudioStreams')).toEqual([expect.objectContaining({ audioStreamId: expectedId })]);
      expect(streams(endpoint, 'allocatedSnapshotStreams')).toEqual([expect.objectContaining({ snapshotStreamId: expectedId })]);
      await endpoint.invokeBehaviorCommand(AV, 'videoStreamDeallocate', { videoStreamId: expectedId });
      await endpoint.invokeBehaviorCommand(AV, 'audioStreamDeallocate', { audioStreamId: expectedId });
      await endpoint.invokeBehaviorCommand(AV, 'snapshotStreamDeallocate', { snapshotStreamId: expectedId });
    }

    // Seed past restored streams, including wrapping past 65534 back to 0.
    const restoredVideo = { ...videoRequest, videoStreamId: 7, referenceCount: 0, watermarkEnabled: false, osdEnabled: false };
    const restoredAudio = { ...audioRequest, audioStreamId: 65534, referenceCount: 0 };
    const restoredSnapshot = {
      ...snapshotRequest,
      snapshotStreamId: 5,
      frameRate: 10,
      referenceCount: 0,
      encodedPixels: false,
      hardwareEncoder: false,
      watermarkEnabled: false,
      osdEnabled: false,
    };
    await endpoint.act((agent) => {
      const server = agent.get(MatterbridgeCameraAvStreamManagementServer);
      server.state.allocatedVideoStreams = [restoredVideo];
      server.state.allocatedAudioStreams = [restoredAudio];
      server.state.allocatedSnapshotStreams = [restoredSnapshot];
      server.initialize();
    });
    await endpoint.invokeBehaviorCommand(AV, 'videoStreamDeallocate', { videoStreamId: 7 });
    await endpoint.invokeBehaviorCommand(AV, 'audioStreamDeallocate', { audioStreamId: 65534 });
    await endpoint.invokeBehaviorCommand(AV, 'snapshotStreamDeallocate', { snapshotStreamId: 5 });

    await endpoint.invokeBehaviorCommand(AV, 'videoStreamAllocate', videoRequest);
    await endpoint.invokeBehaviorCommand(AV, 'audioStreamAllocate', audioRequest);
    await endpoint.invokeBehaviorCommand(AV, 'snapshotStreamAllocate', snapshotRequest);
    expect(streams(endpoint, 'allocatedVideoStreams')).toEqual([expect.objectContaining({ videoStreamId: 8 })]);
    expect(streams(endpoint, 'allocatedAudioStreams')).toEqual([expect.objectContaining({ audioStreamId: 0 })]);
    expect(streams(endpoint, 'allocatedSnapshotStreams')).toEqual([expect.objectContaining({ snapshotStreamId: 6 })]);
  });
});
