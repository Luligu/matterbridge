/**
 * @file packages/core/vitest/behaviors/cameraAvStreamManagementServer.test.ts
 * @description This file contains the tests for the MatterbridgeCameraAvStreamManagementServer behavior.
 * @author Luca Liguori
 */

const NAME = 'CameraAvStreamManagementServerBehavior';
const MATTER_PORT = 6003;
const MATTER_CREATE_ONLY = true;

import { CameraAvStreamManagement } from '@matter/types/clusters/camera-av-stream-management';
import { Status, StreamUsage, type Viewport } from '@matter/types/globals';
import {
  addBridgedDevice,
  aggregator,
  createServerNode,
  createTestEnvironment,
  destroyTestEnvironment,
  flushServerNode,
  startServerNode,
  stopServerNode,
} from '@matterbridge/test-utils/vitest/matter';
import { loggerDebugSpy, loggerErrorSpy, loggerFatalSpy, loggerInfoSpy, loggerWarnSpy, setupTest } from '@matterbridge/test-utils/vitest/setup';

import {
  allocateStreamId,
  createDefaultAudioCameraAvStreamManagementClusterServer,
  createDefaultCameraAvStreamManagementClusterServer,
  createDefaultIntercomCameraAvStreamManagementClusterServer,
  createDefaultSnapshotCameraAvStreamManagementClusterServer,
  defaultVideoCapabilities,
  MatterbridgeCameraAvStreamManagementServer,
} from '../../src/behaviors/cameraAvStreamManagementServer.js';
import { addWebRtcTransportProviderClient, addWebRtcTransportRequestorClient } from '../../src/behaviors/clients.js';
import { captureSnapshot, TEST_SNAPSHOT_SOURCE } from '../../src/behaviors/snapshot.js';
import { createDefaultWebRtcTransportProviderClusterServer, MatterbridgeWebRtcTransportProviderServer } from '../../src/behaviors/webRtcTransportProviderServer.js';
import { createDefaultWebRtcTransportRequestorClusterServer } from '../../src/behaviors/webRtcTransportRequestorServer.js';
import { type WeriftOfferOptions, WeriftWebRtcSession } from '../../src/behaviors/weriftSession.js';
import { AudioDoorbell } from '../../src/devices/audioDoorbell.js';
import { Camera } from '../../src/devices/camera.js';
import { SnapshotCamera } from '../../src/devices/snapshotCamera.js';
import { genericSwitch, intercom as intercomDeviceType } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';
import { allocateStreams } from './cameraTestUtils.js';

// Setup the test environment
await setupTest(NAME, false);

vi.mock('../../src/behaviors/snapshot.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/behaviors/snapshot.js')>();
  return { ...original, captureSnapshot: vi.fn() };
});

describe('MatterbridgeCameraAvStreamManagementServer', () => {
  let device: SnapshotCamera;
  let priorityDevice: SnapshotCamera;
  let camera: Camera;

  beforeAll(async () => {
    // Setup the Matter test environment
    await createTestEnvironment();

    // Create the server node and aggregator
    await createServerNode(MATTER_PORT);

    // Start the server node if not in create-only mode
    if (!MATTER_CREATE_ONLY) await startServerNode();
  });

  beforeEach(() => {
    // Clear all mocks
    vi.clearAllMocks();
  });

  afterEach(() => {
    // No errors logged during tests
    expect(loggerWarnSpy).not.toHaveBeenCalled();
    expect(loggerErrorSpy).not.toHaveBeenCalled();
    expect(loggerFatalSpy).not.toHaveBeenCalled();
  });

  afterAll(async () => {
    // Stop or flush the server node depending on the create-only mode
    if (MATTER_CREATE_ONLY) await flushServerNode();
    else await stopServerNode();
    // Destroy the Matter test environment
    await destroyTestEnvironment();
    // Restore all mocks
    vi.restoreAllMocks();
  });

  it('should create and register a snapshot camera using the Camera AV Stream Management behavior', async () => {
    device = new SnapshotCamera('Snapshot Camera Behavior', 'CAMERA-BEHAVIOR', {
      supportedStreamUsages: [StreamUsage.Recording, StreamUsage.LiveView],
      streamUsagePriorities: [StreamUsage.Recording, StreamUsage.LiveView],
    });
    expect(device.behaviors.has(MatterbridgeCameraAvStreamManagementServer.with(CameraAvStreamManagement.Feature.Snapshot))).toBeTruthy();
    expect(await addBridgedDevice(aggregator, device)).toBeTruthy();

    // allocatedSnapshotStreams is persisted (not a constructor option), so the fixture the tests below build on is allocated here.
    await device.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', {
      imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg,
      maxFrameRate: 5,
      minResolution: { width: 320, height: 240 },
      maxResolution: { width: 640, height: 480 },
      quality: 75,
    });
  });

  it('should reject setting stream priorities while a snapshot stream is allocated', async () => {
    await expect(
      device.invokeBehaviorCommand(CameraAvStreamManagement, 'setStreamPriorities', {
        streamPriorities: [StreamUsage.LiveView, StreamUsage.Recording],
      }),
    ).rejects.toThrow('setStreamPriorities cannot be invoked while snapshot, video or audio streams are allocated');
  });

  it('should allocate a snapshot stream with the next available identifier', async () => {
    const listener = vi.fn();
    device.subscribeCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', listener);
    await expect(
      device.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', {
        imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg,
        maxFrameRate: 10,
        minResolution: { width: 320, height: 240 },
        maxResolution: { width: 1280, height: 720 },
        quality: 90,
      }),
    ).resolves.toBeUndefined();

    expect(device.getAttribute(CameraAvStreamManagement, 'allocatedSnapshotStreams')).toContainEqual({
      snapshotStreamId: 1,
      imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg,
      frameRate: 10,
      minResolution: { width: 320, height: 240 },
      maxResolution: { width: 1280, height: 720 },
      quality: 90,
      referenceCount: 0,
      encodedPixels: false,
      hardwareEncoder: false,
    });
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('allocated snapshot stream 1'));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({
        command: 'snapshotStreamAllocate',
        cluster: CameraAvStreamManagement.name[0].toLowerCase() + CameraAvStreamManagement.name.slice(1),
        endpoint: device,
        context: expect.anything(),
      }),
    );
  });

  it('should reject allocating a snapshot stream with a resolution range not present in snapshotCapabilities', async () => {
    const listener = vi.fn();
    device.subscribeCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', listener);
    await expect(
      device.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', {
        imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg,
        maxFrameRate: 10,
        minResolution: { width: 100, height: 100 },
        maxResolution: { width: 200, height: 200 },
        quality: 90,
      }),
    ).rejects.toThrow('snapshotStreamAllocate requested minResolution/maxResolution range does not match any entry in snapshotCapabilities');
    expect(listener).not.toHaveBeenCalled();
  });

  it('should reuse an existing snapshot stream whose resolution range contains a narrower request', async () => {
    const listener = vi.fn();
    device.subscribeCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', listener);
    // Contained only in the stream allocated above (snapshotStreamId 1, range 320x240-1280x720), not in the pre-existing
    // one (snapshotStreamId 0, range 320x240-640x480), and still matches the 1280x720 snapshotCapabilities entry.
    await expect(
      device.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', {
        imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg,
        maxFrameRate: 10,
        minResolution: { width: 700, height: 500 },
        maxResolution: { width: 1280, height: 720 },
        quality: 90,
      }),
    ).resolves.toBeUndefined();

    // Matter 1.6.1 Application Cluster § 11.2.8.8.8: reuse has no other side effects, so stream 1 keeps its range.
    expect(device.getAttribute(CameraAvStreamManagement, 'allocatedSnapshotStreams')).toContainEqual(
      expect.objectContaining({ snapshotStreamId: 1, minResolution: { width: 320, height: 240 }, maxResolution: { width: 1280, height: 720 } }),
    );
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('reused snapshot stream 1'));
    expect(listener).toHaveBeenCalledTimes(1);

    // The request that allocated stream 1 still finds stream 1 after the reuse above.
    loggerInfoSpy.mockClear();
    await expect(
      device.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', {
        imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg,
        maxFrameRate: 10,
        minResolution: { width: 320, height: 240 },
        maxResolution: { width: 1280, height: 720 },
        quality: 90,
      }),
    ).resolves.toBeUndefined();
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('reused snapshot stream 1'));
    expect(device.getAttribute(CameraAvStreamManagement, 'allocatedSnapshotStreams')).toHaveLength(2);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({
        command: 'snapshotStreamAllocate',
        cluster: CameraAvStreamManagement.name[0].toLowerCase() + CameraAvStreamManagement.name.slice(1),
        endpoint: device,
        context: expect.anything(),
      }),
    );
  });

  it('should allocate a new snapshot stream when the requested resolution range only partially overlaps an existing one', async () => {
    const listener = vi.fn();
    device.subscribeCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', listener);
    // Overlaps stream 1 (320x240-1280x720) without being contained in it, so it is not reused and stream 1 keeps its range.
    // It still matches the 640x480 and 1280x720 snapshotCapabilities entries.
    await expect(
      device.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', {
        imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg,
        maxFrameRate: 10,
        minResolution: { width: 640, height: 480 },
        maxResolution: { width: 1920, height: 1080 },
        quality: 90,
      }),
    ).resolves.toBeUndefined();

    const streams = device.getAttribute(CameraAvStreamManagement, 'allocatedSnapshotStreams');
    expect(streams).toContainEqual(expect.objectContaining({ snapshotStreamId: 1, minResolution: { width: 320, height: 240 }, maxResolution: { width: 1280, height: 720 } }));
    expect(streams).toContainEqual(expect.objectContaining({ snapshotStreamId: 2, minResolution: { width: 640, height: 480 }, maxResolution: { width: 1920, height: 1080 } }));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('allocated snapshot stream 2'));
    expect(loggerInfoSpy).not.toHaveBeenCalledWith(expect.stringContaining('reused snapshot stream'));
    expect(listener).toHaveBeenCalledTimes(1);

    // Restore the fixture the tests below build on.
    await device.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamDeallocate', { snapshotStreamId: 2 });
    expect(device.getAttribute(CameraAvStreamManagement, 'allocatedSnapshotStreams')).not.toContainEqual(expect.objectContaining({ snapshotStreamId: 2 }));
  });

  it('should deallocate an existing snapshot stream', async () => {
    await expect(device.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamDeallocate', { snapshotStreamId: 1 })).resolves.toBeUndefined();

    expect(device.getAttribute(CameraAvStreamManagement, 'allocatedSnapshotStreams')).not.toContainEqual(expect.objectContaining({ snapshotStreamId: 1 }));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('deallocated snapshot stream 1'));
  });

  it('should reject deallocation when the snapshot stream does not exist', async () => {
    await expect(device.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamDeallocate', { snapshotStreamId: 99 })).rejects.toThrow(
      'snapshot stream 99 is not present in allocatedSnapshotStreams',
    );
  });

  it('should reject capturing a snapshot for the requested stream without a snapshotSource or a WebRtcTransportProvider cluster', async () => {
    vi.mocked(captureSnapshot).mockClear();

    await expect(
      device.invokeBehaviorCommand(CameraAvStreamManagement, 'captureSnapshot', {
        snapshotStreamId: 0,
        requestedResolution: { width: 640, height: 480 },
      }),
    ).rejects.toThrow('cannot capture snapshot: no snapshotSource is configured and the endpoint has no WebRtcTransportProvider cluster to read the video source from');

    expect(captureSnapshot).not.toHaveBeenCalled();
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('capturing snapshot 0'));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeCameraAvStreamManagementServer: captureSnapshot called with snapshotStreamId 0'));
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('cannot capture snapshot: no snapshotSource is configured and the endpoint has no WebRtcTransportProvider cluster'),
    );
    loggerErrorSpy.mockClear();
  });

  it('should reject capturing a snapshot with automatic stream selection without a snapshotSource or a WebRtcTransportProvider cluster', async () => {
    await expect(
      device.invokeBehaviorCommand(CameraAvStreamManagement, 'captureSnapshot', {
        snapshotStreamId: null,
        requestedResolution: { width: 1280, height: 720 },
      }),
    ).rejects.toThrow('cannot capture snapshot: no snapshotSource is configured and the endpoint has no WebRtcTransportProvider cluster to read the video source from');

    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('capturing snapshot auto'));
    loggerErrorSpy.mockClear();
  });

  describe('captureSnapshot with a snapshotSource configured on the cluster', () => {
    const captured = Buffer.from('captured-jpeg');
    // The snapshot camera installs the Snapshot-only derivation, so its state must be addressed through that same feature set.
    const snapshotServer = MatterbridgeCameraAvStreamManagementServer.with(CameraAvStreamManagement.Feature.Snapshot);

    /**
     * Invokes CaptureSnapshot directly on the snapshot camera's behavior so the response is available to assert on.
     *
     * @returns {Promise<CameraAvStreamManagement.CaptureSnapshotResponse>} The command response.
     */
    async function capture(): Promise<CameraAvStreamManagement.CaptureSnapshotResponse> {
      return device.act(async (agent) =>
        agent.get(MatterbridgeCameraAvStreamManagementServer).captureSnapshot({ snapshotStreamId: 0, requestedResolution: { width: 640, height: 480 } }),
      );
    }

    beforeEach(() => {
      vi.mocked(captureSnapshot).mockReset();
      vi.mocked(captureSnapshot).mockResolvedValue({ data: captured, byteLength: captured.length, width: 640, height: 480, quality: 6, downgraded: false });
    });

    afterAll(async () => {
      await device.setStateOf(snapshotServer, { snapshotSource: undefined, snapshotSourceDevice: undefined });
    });

    it('should capture the synthetic test pattern for snapshotSource=test', async () => {
      await device.setStateOf(snapshotServer, { snapshotSource: 'test' });

      const response = await capture();

      expect(captureSnapshot).toHaveBeenCalledWith({ src: TEST_SNAPSHOT_SOURCE, width: 640, height: 480 });
      expect(response).toEqual({ data: captured, imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg, resolution: { width: 640, height: 480 } });
    });

    it.each([
      ['webcam', '/dev/video0'],
      ['rtsp', 'rtsp://user:pass@camera/stream'],
    ] as const)('should capture from the configured device for snapshotSource=%s', async (snapshotSource, snapshotSourceDevice) => {
      await device.setStateOf(snapshotServer, { snapshotSource, snapshotSourceDevice });

      await capture();

      expect(captureSnapshot).toHaveBeenCalledWith({ src: snapshotSourceDevice, width: 640, height: 480 });
    });

    it('should reject without capturing when snapshotSourceDevice is missing for snapshotSource=webcam', async () => {
      await device.setStateOf(snapshotServer, { snapshotSource: 'webcam', snapshotSourceDevice: undefined });

      await expect(capture()).rejects.toMatchObject({ code: Status.Failure, message: expect.stringContaining('snapshotSource=webcam requires snapshotSourceDevice to be set') });

      expect(captureSnapshot).not.toHaveBeenCalled();
      loggerErrorSpy.mockClear();
    });
  });

  it('should reject capturing a snapshot with a snapshotStreamId not present in allocatedSnapshotStreams', async () => {
    await expect(
      device.invokeBehaviorCommand(CameraAvStreamManagement, 'captureSnapshot', {
        snapshotStreamId: 77,
        requestedResolution: { width: 640, height: 480 },
      }),
    ).rejects.toThrow('snapshot stream 77 is not present in allocatedSnapshotStreams');
  });

  it('should create and register a snapshot camera with no allocated streams for setStreamPriorities validation', async () => {
    priorityDevice = new SnapshotCamera('Snapshot Camera Priorities', 'CAMERA-PRIORITIES', {
      supportedStreamUsages: [StreamUsage.Recording, StreamUsage.LiveView],
      streamUsagePriorities: [StreamUsage.Recording, StreamUsage.LiveView],
    });
    expect(await addBridgedDevice(aggregator, priorityDevice)).toBeTruthy();

    expect(priorityDevice.getAttribute(CameraAvStreamManagement, 'allocatedSnapshotStreams')).toEqual([]);
  });

  it('should reject capturing a snapshot with automatic selection when no snapshot stream is allocated', async () => {
    await expect(
      priorityDevice.invokeBehaviorCommand(CameraAvStreamManagement, 'captureSnapshot', {
        snapshotStreamId: null,
        requestedResolution: { width: 640, height: 480 },
      }),
    ).rejects.toThrow('snapshot stream auto is not present in allocatedSnapshotStreams');
  });

  it('should reject setting stream priorities with an unsupported stream usage', async () => {
    await expect(
      priorityDevice.invokeBehaviorCommand(CameraAvStreamManagement, 'setStreamPriorities', {
        streamPriorities: [StreamUsage.Analysis],
      }),
    ).rejects.toThrow('streamPriorities shall only contain entries found in supportedStreamUsages');
  });

  it('should reject setting stream priorities with duplicate values', async () => {
    await expect(
      priorityDevice.invokeBehaviorCommand(CameraAvStreamManagement, 'setStreamPriorities', {
        streamPriorities: [StreamUsage.Recording, StreamUsage.Recording],
      }),
    ).rejects.toThrow('streamPriorities shall not contain duplicate values');
  });

  it('should replace stream usage priorities', async () => {
    await expect(
      priorityDevice.invokeBehaviorCommand(CameraAvStreamManagement, 'setStreamPriorities', {
        streamPriorities: [StreamUsage.LiveView, StreamUsage.Recording],
      }),
    ).resolves.toBeUndefined();

    expect(priorityDevice.getAttribute(CameraAvStreamManagement, 'streamUsagePriorities')).toEqual([StreamUsage.LiveView, StreamUsage.Recording]);
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('setting stream priorities to [3, 1]'));
  });

  it('should create and register a camera without allocated streams', async () => {
    camera = new Camera('Camera Behavior', 'CAMERA-AV-BEHAVIOR', { maxConcurrentEncoders: 2 });
    expect(await addBridgedDevice(aggregator, camera)).toBeTruthy();

    // Matter 1.6.1 Application Cluster § 11.2.1.1: The controller allocates the streams, so a new camera has none.
    expect(camera.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')).toEqual([]);
    expect(camera.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')).toEqual([]);
    expect(camera.getAttribute(CameraAvStreamManagement, 'allocatedSnapshotStreams')).toEqual([]);
  });

  it('should reject allocating a video stream with an unsupported stream usage', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
        streamUsage: StreamUsage.Analysis,
        videoCodec: CameraAvStreamManagement.VideoCodec.H264,
        minFrameRate: 15,
        maxFrameRate: 30,
        minResolution: { width: 640, height: 360 },
        maxResolution: { width: 1920, height: 1080 },
        minBitRate: 500_000,
        maxBitRate: 2_000_000,
        keyFrameInterval: 2000,
      }),
    ).rejects.toThrow('stream usage 2 is not present in streamUsagePriorities');
  });

  it('should reject allocating a video stream with stream usage Internal', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
        streamUsage: StreamUsage.Internal,
        videoCodec: CameraAvStreamManagement.VideoCodec.H264,
        minFrameRate: 15,
        maxFrameRate: 30,
        minResolution: { width: 640, height: 360 },
        maxResolution: { width: 1920, height: 1080 },
        minBitRate: 500_000,
        maxBitRate: 2_000_000,
        keyFrameInterval: 2000,
      }),
    ).rejects.toThrow('stream usage Internal is not allowed for VideoStreamAllocate');
  });

  it('should reject allocating a video stream with an invalid videoCodec', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        // oxlint-disable-next-line typescript/no-unsafe-enum-assignment
        videoCodec: 10 as CameraAvStreamManagement.VideoCodec,
        minFrameRate: 15,
        maxFrameRate: 30,
        minResolution: { width: 640, height: 360 },
        maxResolution: { width: 1920, height: 1080 },
        minBitRate: 500_000,
        maxBitRate: 2_000_000,
        keyFrameInterval: 2000,
      }),
    ).rejects.toThrow('videoCodec 10 is not a valid VideoCodecEnum value');
  });

  it('should reject allocating a video stream with minFrameRate greater than maxFrameRate', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        videoCodec: CameraAvStreamManagement.VideoCodec.H264,
        minFrameRate: 31,
        maxFrameRate: 30,
        minResolution: { width: 640, height: 360 },
        maxResolution: { width: 1920, height: 1080 },
        minBitRate: 500_000,
        maxBitRate: 2_000_000,
        keyFrameInterval: 2000,
      }),
    ).rejects.toThrow('minFrameRate 31 must not be greater than MaxFrameRate 30');
  });

  it('should reject allocating a video stream with minBitRate greater than maxBitRate', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        videoCodec: CameraAvStreamManagement.VideoCodec.H264,
        minFrameRate: 15,
        maxFrameRate: 30,
        minResolution: { width: 640, height: 360 },
        maxResolution: { width: 1920, height: 1080 },
        minBitRate: 2_000_001,
        maxBitRate: 2_000_000,
        keyFrameInterval: 2000,
      }),
    ).rejects.toThrow('minBitRate 2000001 must not be greater than MaxBitRate 2000000');
  });

  it('should reject allocating a video stream that does not match any rateDistortionTradeOffPoints entry', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        videoCodec: CameraAvStreamManagement.VideoCodec.H264,
        minFrameRate: 15,
        maxFrameRate: 30,
        minResolution: { width: 7680, height: 4320 },
        maxResolution: { width: 7680, height: 4320 },
        minBitRate: 500_000,
        maxBitRate: 2_000_000,
        keyFrameInterval: 2000,
      }),
    ).rejects.toThrow('videoStreamAllocate requested parameters do not match any entry in rateDistortionTradeOffPoints or exceed videoSensorParams');
  });

  it('should allocate a video stream with the next available identifier', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        videoCodec: CameraAvStreamManagement.VideoCodec.H264,
        minFrameRate: 15,
        maxFrameRate: 30,
        minResolution: { width: 640, height: 360 },
        maxResolution: { width: 1920, height: 1080 },
        minBitRate: 500_000,
        maxBitRate: 2_000_000,
        keyFrameInterval: 2000,
      }),
    ).resolves.toBeUndefined();

    expect(camera.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')).toContainEqual(
      expect.objectContaining({ videoStreamId: 0, streamUsage: StreamUsage.LiveView, referenceCount: 0 }),
    );
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('allocated video stream 0 for usage 3'));
  });

  it('should reuse an existing video stream that matches an identical request', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        videoCodec: CameraAvStreamManagement.VideoCodec.H264,
        minFrameRate: 15,
        maxFrameRate: 30,
        minResolution: { width: 640, height: 360 },
        maxResolution: { width: 1920, height: 1080 },
        minBitRate: 500_000,
        maxBitRate: 2_000_000,
        keyFrameInterval: 2000,
      }),
    ).resolves.toBeUndefined();

    expect(camera.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')).toHaveLength(1);
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('reused video stream 0 for usage 3'));
  });

  it('should reject allocating a video stream that would exceed maxConcurrentEncoders', async () => {
    const singleEncoderCamera = new Camera('Camera Single Encoder', 'CAMERA-SINGLE-ENCODER');
    expect(await addBridgedDevice(aggregator, singleEncoderCamera)).toBeTruthy();

    await expect(
      singleEncoderCamera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        videoCodec: CameraAvStreamManagement.VideoCodec.H264,
        minFrameRate: 15,
        maxFrameRate: 30,
        minResolution: { width: 640, height: 360 },
        maxResolution: { width: 1920, height: 1080 },
        minBitRate: 500_000,
        maxBitRate: 2_000_000,
        keyFrameInterval: 2000,
      }),
    ).resolves.toBeUndefined();

    await expect(
      singleEncoderCamera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
        streamUsage: StreamUsage.Recording,
        videoCodec: CameraAvStreamManagement.VideoCodec.H264,
        minFrameRate: 15,
        maxFrameRate: 30,
        minResolution: { width: 640, height: 360 },
        maxResolution: { width: 1920, height: 1080 },
        minBitRate: 500_000,
        maxBitRate: 2_000_000,
        keyFrameInterval: 2000,
      }),
    ).rejects.toThrow('videoStreamAllocate would exceed maxConcurrentEncoders (1)');
  });

  it('should allocate a second video stream with an incremented identifier', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
        streamUsage: StreamUsage.Recording,
        videoCodec: CameraAvStreamManagement.VideoCodec.H264,
        minFrameRate: 15,
        maxFrameRate: 30,
        minResolution: { width: 640, height: 360 },
        maxResolution: { width: 1920, height: 1080 },
        minBitRate: 500_000,
        maxBitRate: 2_000_000,
        keyFrameInterval: 2000,
      }),
    ).resolves.toBeUndefined();

    expect(camera.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')).toContainEqual(
      expect.objectContaining({ videoStreamId: 1, streamUsage: StreamUsage.Recording, referenceCount: 0 }),
    );
  });

  it('should reject deallocating a video stream that does not exist', async () => {
    await expect(camera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamDeallocate', { videoStreamId: 99 })).rejects.toThrow(
      'video stream 99 is not present in allocatedVideoStreams',
    );
  });

  it('should deallocate an existing video stream', async () => {
    await expect(camera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamDeallocate', { videoStreamId: 1 })).resolves.toBeUndefined();

    expect(camera.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')).not.toContainEqual(expect.objectContaining({ videoStreamId: 1 }));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('deallocated video stream 1'));
  });

  it('should reject allocating an audio stream with an unsupported stream usage', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', {
        streamUsage: StreamUsage.Analysis,
        audioCodec: CameraAvStreamManagement.AudioCodec.Opus,
        channelCount: 1,
        sampleRate: 48000,
        bitRate: 32000,
        bitDepth: 16,
      }),
    ).rejects.toThrow('stream usage 2 is not present in streamUsagePriorities');
  });

  it('should reject allocating an audio stream with stream usage Internal', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', {
        streamUsage: StreamUsage.Internal,
        audioCodec: CameraAvStreamManagement.AudioCodec.Opus,
        channelCount: 1,
        sampleRate: 48000,
        bitRate: 32000,
        bitDepth: 16,
      }),
    ).rejects.toThrow('stream usage Internal is not allowed for AudioStreamAllocate');
  });

  it('should reject allocating an audio stream with an invalid audioCodec', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        // oxlint-disable-next-line typescript/no-unsafe-enum-assignment
        audioCodec: 10 as CameraAvStreamManagement.AudioCodec,
        channelCount: 1,
        sampleRate: 48000,
        bitRate: 32000,
        bitDepth: 16,
      }),
    ).rejects.toThrow('audioCodec 10 is not a valid AudioCodecEnum value');
  });

  it('should reject allocating an audio stream with an invalid bitDepth', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        audioCodec: CameraAvStreamManagement.AudioCodec.Opus,
        channelCount: 1,
        sampleRate: 48000,
        bitRate: 32000,
        bitDepth: 48,
      }),
    ).rejects.toThrow('bitDepth 48 is not one of 8, 16, 24, 32');
  });

  it('should reject allocating an audio stream not supported by microphoneCapabilities', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        audioCodec: CameraAvStreamManagement.AudioCodec.Opus,
        channelCount: 1,
        sampleRate: 44100,
        bitRate: 32000,
        bitDepth: 16,
      }),
    ).rejects.toThrow('audioStreamAllocate requested audioCodec, channelCount, sampleRate or bitDepth is not supported by microphoneCapabilities');
  });

  it('should allocate an audio stream with the next available identifier', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        audioCodec: CameraAvStreamManagement.AudioCodec.Opus,
        channelCount: 1,
        sampleRate: 48000,
        bitRate: 32000,
        bitDepth: 16,
      }),
    ).resolves.toBeUndefined();

    expect(camera.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')).toContainEqual(
      expect.objectContaining({ audioStreamId: 0, streamUsage: StreamUsage.LiveView, referenceCount: 0 }),
    );
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('allocated audio stream 0 for usage 3'));
  });

  it('should reuse an existing audio stream that matches an identical request', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        audioCodec: CameraAvStreamManagement.AudioCodec.Opus,
        channelCount: 1,
        sampleRate: 48000,
        bitRate: 32000,
        bitDepth: 16,
      }),
    ).resolves.toBeUndefined();

    expect(camera.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')).toHaveLength(1);
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('reused audio stream 0 for usage 3'));
  });

  it('should allocate a second audio stream with an incremented identifier', async () => {
    await expect(
      camera.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', {
        streamUsage: StreamUsage.Recording,
        audioCodec: CameraAvStreamManagement.AudioCodec.Opus,
        channelCount: 1,
        sampleRate: 48000,
        bitRate: 32000,
        bitDepth: 16,
      }),
    ).resolves.toBeUndefined();

    expect(camera.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')).toContainEqual(
      expect.objectContaining({ audioStreamId: 1, streamUsage: StreamUsage.Recording, referenceCount: 0 }),
    );
  });

  it('should deallocate the second audio stream', async () => {
    await expect(camera.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamDeallocate', { audioStreamId: 1 })).resolves.toBeUndefined();

    expect(camera.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')).not.toContainEqual(expect.objectContaining({ audioStreamId: 1 }));
  });

  it('should reject deallocating an audio stream that does not exist', async () => {
    await expect(camera.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamDeallocate', { audioStreamId: 99 })).rejects.toThrow(
      'audio stream 99 is not present in allocatedAudioStreams',
    );
  });

  it('should deallocate an existing audio stream', async () => {
    await expect(camera.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamDeallocate', { audioStreamId: 0 })).resolves.toBeUndefined();

    expect(camera.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')).not.toContainEqual(expect.objectContaining({ audioStreamId: 0 }));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('deallocated audio stream 0'));
  });

  it('should reject setting stream priorities while a video stream is allocated', async () => {
    const videoOnlyCamera = new Camera('Camera Video Priorities', 'CAMERA-VIDEO-PRIORITIES');
    expect(await addBridgedDevice(aggregator, videoOnlyCamera)).toBeTruthy();

    await expect(
      videoOnlyCamera.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        videoCodec: CameraAvStreamManagement.VideoCodec.H264,
        minFrameRate: 15,
        maxFrameRate: 30,
        minResolution: { width: 640, height: 360 },
        maxResolution: { width: 1920, height: 1080 },
        minBitRate: 500_000,
        maxBitRate: 2_000_000,
        keyFrameInterval: 2000,
      }),
    ).resolves.toBeUndefined();

    await expect(
      videoOnlyCamera.invokeBehaviorCommand(CameraAvStreamManagement, 'setStreamPriorities', {
        streamPriorities: [StreamUsage.Recording, StreamUsage.LiveView],
      }),
    ).rejects.toThrow('setStreamPriorities cannot be invoked while snapshot, video or audio streams are allocated');
  });

  it('should reject setting stream priorities while an audio stream is allocated', async () => {
    const audioOnlyCamera = new Camera('Camera Audio Priorities', 'CAMERA-AUDIO-PRIORITIES');
    expect(await addBridgedDevice(aggregator, audioOnlyCamera)).toBeTruthy();

    await expect(
      audioOnlyCamera.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        audioCodec: CameraAvStreamManagement.AudioCodec.Opus,
        channelCount: 1,
        sampleRate: 48000,
        bitRate: 32000,
        bitDepth: 16,
      }),
    ).resolves.toBeUndefined();

    await expect(
      audioOnlyCamera.invokeBehaviorCommand(CameraAvStreamManagement, 'setStreamPriorities', {
        streamPriorities: [StreamUsage.Recording, StreamUsage.LiveView],
      }),
    ).rejects.toThrow('setStreamPriorities cannot be invoked while snapshot, video or audio streams are allocated');
  });

  it('should leave watermark and OSD unset and unadvertised by default', async () => {
    const endpoint = new Camera('Camera Default Stream Features', 'CAMERA-DEFAULT-STREAM-FEATURES');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);

    expect(endpoint.getAttribute(CameraAvStreamManagement.id, 'featureMap')).toMatchObject({ watermark: false, onScreenDisplay: false });

    const videoStreams = endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams');
    const snapshotStreams = endpoint.getAttribute(CameraAvStreamManagement, 'allocatedSnapshotStreams');
    expect(videoStreams).toEqual([expect.objectContaining({ videoStreamId: 0, streamUsage: StreamUsage.LiveView })]);
    expect(snapshotStreams).toEqual([expect.objectContaining({ snapshotStreamId: 0 })]);
    expect(videoStreams?.[0].watermarkEnabled).toBeUndefined();
    expect(videoStreams?.[0].osdEnabled).toBeUndefined();
    expect(snapshotStreams?.[0].watermarkEnabled).toBeUndefined();
    expect(snapshotStreams?.[0].osdEnabled).toBeUndefined();

    expect(endpoint.getAttribute(CameraAvStreamManagement.id, 'acceptedCommandList')).not.toContain(0x05);
    expect(endpoint.getAttribute(CameraAvStreamManagement.id, 'acceptedCommandList')).not.toContain(0x09);
  });

  it.each([true, false])('should expose independent overlay controls when watermark is %s', async (watermark) => {
    const endpoint = new Camera(`Camera Overlay ${watermark}`, `CAMERA-OVERLAY-${watermark}`, { watermark, osd: !watermark, privacy: false });
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);
    expect(endpoint.getAttribute(CameraAvStreamManagement.id, 'featureMap')).toMatchObject({ privacy: false, watermark, onScreenDisplay: !watermark });
    const change = watermark ? { watermarkEnabled: true } : { osdEnabled: true };
    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamModify', { videoStreamId: 0, ...change });
    const overlays = watermark ? '(watermarkEnabled true, osdEnabled undefined)' : '(watermarkEnabled undefined, osdEnabled true)';
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining(`modifying video stream 0 ${overlays} (endpoint ${endpoint.maybeId}.${endpoint.maybeNumber})`));
    const video = endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0];
    expect(video?.watermarkEnabled).toBe(watermark ? true : undefined);
    expect(video?.osdEnabled).toBe(watermark ? undefined : true);
    await expect(endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamModify', { videoStreamId: 0, watermarkEnabled: false, osdEnabled: false })).rejects.toThrow(
      'unsupported overlay settings',
    );
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0]).toMatchObject(change);
    await expect(endpoint.act(async (agent) => agent.get(MatterbridgeCameraAvStreamManagementServer).snapshotStreamModify({ snapshotStreamId: 0, ...change }))).rejects.toThrow(
      'requires a hardware encoder',
    );
  });

  it('should validate snapshot overlay fields before checking the encoder', async () => {
    const endpoint = new Camera('Camera Snapshot Modify', 'CAMERA-SNAPSHOT-MODIFY', { watermark: true, osd: true });
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);
    const modify = async (watermarkEnabled?: boolean): Promise<void> =>
      endpoint.act(async (agent) => agent.get(MatterbridgeCameraAvStreamManagementServer).snapshotStreamModify({ snapshotStreamId: 0, watermarkEnabled }));
    await expect(modify()).rejects.toMatchObject({ code: Status.InvalidCommand });
    await expect(modify(false)).rejects.toMatchObject({ code: Status.DynamicConstraintError });
  });

  it('should reject missing and internal streams and preserve omitted hardware snapshot settings', async () => {
    const endpoint = new Camera('Camera Modify', 'CAMERA-MODIFY', { watermark: true, osd: true });
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);
    const server = MatterbridgeCameraAvStreamManagementServer;
    const modifyVideo = async (videoStreamId: number): Promise<void> =>
      endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamModify', { videoStreamId, osdEnabled: true });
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
    expect(endpoint.stateOf(server).allocatedSnapshotStreams[0]).toMatchObject({ watermarkEnabled: true, osdEnabled: true });
  });

  it('should recompute the stale reference counts of the restored streams on initialize (Matter 1.6.1 § 11.2.6.11.13)', async () => {
    const endpoint = new Camera('Camera Stale References', 'CAMERA-STALE-REFERENCES', { watermark: true, osd: true });
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);

    // Counts persisted while three sessions were still open, as storage restores them after a restart.
    const restored = endpoint.stateOf(MatterbridgeCameraAvStreamManagementServer);
    const videoStreams = restored.allocatedVideoStreams.map((stream) => ({ ...stream, referenceCount: 3 }));
    const audioStreams = restored.allocatedAudioStreams.map((stream) => ({ ...stream, referenceCount: 3 }));
    const snapshotStreams = restored.allocatedSnapshotStreams.map((stream) => ({ ...stream, referenceCount: 1 }));
    expect(videoStreams).toHaveLength(1);
    expect(audioStreams).toHaveLength(1);
    expect(snapshotStreams).toHaveLength(1);
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, {
      allocatedVideoStreams: videoStreams,
      allocatedAudioStreams: audioStreams,
      allocatedSnapshotStreams: snapshotStreams,
    });
    await expect(endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamDeallocate', { videoStreamId: 0 })).rejects.toThrow('video stream 0 is in use');

    // Run the startup path over the restored state, then again over counts that are already 0.
    for (let restart = 0; restart < 2; restart++) {
      await endpoint.act((agent) => agent.get(MatterbridgeCameraAvStreamManagementServer).initialize());

      // Only the counts change: the streams themselves are kept.
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')).toEqual(videoStreams.map((stream) => ({ ...stream, referenceCount: 0 })));
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')).toEqual(audioStreams.map((stream) => ({ ...stream, referenceCount: 0 })));
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedSnapshotStreams')).toEqual(snapshotStreams.map((stream) => ({ ...stream, referenceCount: 0 })));
    }
    await expect(endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamDeallocate', { videoStreamId: 0 })).resolves.toBeUndefined();
    await expect(endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamDeallocate', { audioStreamId: 0 })).resolves.toBeUndefined();
    await expect(endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamDeallocate', { snapshotStreamId: 0 })).resolves.toBeUndefined();
  });

  it('should advertise a fixed resolution as the maximum and every supported resolution otherwise', () => {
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

  it('should keep the restored streams that a mode can serve and replace the viewport that no longer suits the configured resolution on initialize', async () => {
    // The default streams that Matterbridge up to 3.11.9 allocated at the first start for auto and for 320x240.
    const full = {
      streamUsage: StreamUsage.LiveView,
      videoCodec: CameraAvStreamManagement.VideoCodec.H264,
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
      return (endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams') ?? []).map(({ videoStreamId, maxResolution }) => [
        videoStreamId,
        maxResolution.width,
        maxResolution.height,
      ]);
    };
    expect(await addBridgedDevice(aggregator, fixed)).toBeTruthy();
    expect(await addBridgedDevice(aggregator, auto)).toBeTruthy();

    // A stored stream is kept while a mode can serve it; only the viewport follows a lower maximum.
    expect(await restart(fixed, full, { x1: 0, y1: 0, x2: 1920, y2: 1080 })).toEqual([[7, 1920, 1080]]);
    expect(fixed.getAttribute(CameraAvStreamManagement, 'viewport')).toEqual({ x1: 0, y1: 0, x2: 640, y2: 360 });
    expect(await restart(auto, small, { x1: 100, y1: 100, x2: 740, y2: 460 })).toEqual([[7, 320, 240]]);
    expect(auto.getAttribute(CameraAvStreamManagement, 'viewport')).toEqual({ x1: 100, y1: 100, x2: 740, y2: 460 });
    expect(await restart(auto, full, { x1: 0, y1: 0, x2: 1920, y2: 1080 })).toEqual([[7, 1920, 1080]]);
    expect(await restart(fixed, controller, { x1: 0, y1: 0, x2: 640, y2: 360 })).toEqual([[7, 1920, 1080]]);
    // No mode up to 640x360 can serve this one, so it is dropped and nothing replaces it.
    expect(await restart(fixed, { ...controller, minResolution: { width: 1280, height: 720 } }, { x1: 0, y1: 0, x2: 640, y2: 360 })).toEqual([]);
  });

  it('should keep the restored streams of a camera without encoder modes on initialize', async () => {
    const endpoint = new Camera('Camera No Modes', 'CAMERA-NO-MODES', { rateDistortionTradeOffPoints: [] });
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await endpoint.act((agent) => {
      const cameraServer = agent.get(MatterbridgeCameraAvStreamManagementServer);
      cameraServer.state.allocatedVideoStreams = [
        {
          videoStreamId: 7,
          streamUsage: StreamUsage.LiveView,
          videoCodec: CameraAvStreamManagement.VideoCodec.H264,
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
    expect((endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams') ?? []).map(({ videoStreamId }) => videoStreamId)).toEqual([7]);
  });

  it('should block snapshots for hard or live privacy but allow recording privacy', async () => {
    const endpoint = new Camera('Private Snapshot', 'PRIVATE-SNAPSHOT', {
      hardPrivacyModeOn: true,
      weriftOfferOptions: { offerVideo: true, offerAudio: false, videoSource: 'test', audioSource: 'none' },
    });
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);
    const capture = async (snapshotStreamId: number | null): Promise<CameraAvStreamManagement.CaptureSnapshotResponse> =>
      endpoint.act(async (agent) => agent.get(MatterbridgeCameraAvStreamManagementServer).captureSnapshot({ snapshotStreamId, requestedResolution: { width: 640, height: 480 } }));
    vi.mocked(captureSnapshot).mockReset();
    await expect(capture(99)).rejects.toMatchObject({ code: Status.NotFound });
    await expect(capture(null)).rejects.toMatchObject({ code: Status.InvalidInState });
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { hardPrivacyModeOn: false, softLivestreamPrivacyModeEnabled: true });
    await expect(capture(0)).rejects.toMatchObject({ code: Status.InvalidInState });
    expect(captureSnapshot).not.toHaveBeenCalled();
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softLivestreamPrivacyModeEnabled: false, softRecordingPrivacyModeEnabled: true });
    vi.mocked(captureSnapshot).mockResolvedValue({ data: Buffer.from('jpeg'), byteLength: 4, width: 640, height: 480, quality: 6, downgraded: false });
    await expect(capture(null)).resolves.toMatchObject({ resolution: { width: 640, height: 480 } });
    vi.mocked(captureSnapshot).mockImplementationOnce(async () => {
      await endpoint.setAttribute(CameraAvStreamManagement, 'hardPrivacyModeOn', true);
      return { data: Buffer.from('jpeg'), byteLength: 4, width: 640, height: 480, quality: 6, downgraded: false };
    });
    await expect(capture(null)).rejects.toMatchObject({ code: Status.InvalidInState });
  });

  describe('captureSnapshot with a WebRtcTransportProvider video source', () => {
    let webRtcCamera: Camera;
    const request = { snapshotStreamId: null, requestedResolution: { width: 1920, height: 1080 } };
    const captured = Buffer.from('captured-jpeg');

    /**
     * Updates the sibling WebRtcTransportProvider cluster's offer options on the test camera.
     *
     * @param {Partial<WeriftOfferOptions>} options - The offer options to override.
     * @returns {Promise<void>} Resolves once the state has been written.
     */
    async function setVideoSource(options: Partial<WeriftOfferOptions>): Promise<void> {
      const original = webRtcCamera.stateOf(MatterbridgeWebRtcTransportProviderServer).weriftOfferOptions;
      await webRtcCamera.setStateOf(MatterbridgeWebRtcTransportProviderServer, { weriftOfferOptions: { ...original, ...options } });
    }

    /**
     * Invokes CaptureSnapshot directly on the behavior so the response is available to assert on.
     *
     * @returns {Promise<CameraAvStreamManagement.CaptureSnapshotResponse>} The command response.
     */
    async function capture(): Promise<CameraAvStreamManagement.CaptureSnapshotResponse> {
      return webRtcCamera.act(async (agent) => agent.get(MatterbridgeCameraAvStreamManagementServer).captureSnapshot(request));
    }

    beforeAll(async () => {
      webRtcCamera = new Camera('Camera Snapshot Source', 'CAMERA-SNAPSHOT-SOURCE', {
        weriftOfferOptions: { offerVideo: true, offerAudio: false, videoSource: 'test', audioSource: 'none' },
      });
      expect(await addBridgedDevice(aggregator, webRtcCamera)).toBeTruthy();
      await allocateStreams(webRtcCamera);
    });

    beforeEach(() => {
      vi.mocked(captureSnapshot).mockReset();
      vi.mocked(captureSnapshot).mockResolvedValue({ data: captured, byteLength: captured.length, width: 1920, height: 1080, quality: 6, downgraded: false });
    });

    it('should capture the synthetic test pattern for videoSource=test', async () => {
      const response = await capture();

      expect(captureSnapshot).toHaveBeenCalledWith({ src: TEST_SNAPSHOT_SOURCE, width: 1920, height: 1080 });
      expect(response).toEqual({ data: captured, imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg, resolution: { width: 1920, height: 1080 } });
      expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('captured snapshot 13B at 1920x1080, quality 6 (endpoint'));
    });

    it('should capture from the configured device for videoSource=webcam', async () => {
      await setVideoSource({ videoSource: 'webcam', videoSourceDevice: '/dev/video0' });

      await capture();

      expect(captureSnapshot).toHaveBeenCalledWith({ src: '/dev/video0', width: 1920, height: 1080 });
    });

    it('should capture from the configured url for videoSource=rtsp', async () => {
      await setVideoSource({ videoSource: 'rtsp', videoSourceDevice: 'rtsp://user:pass@camera/stream' });

      await capture();

      expect(captureSnapshot).toHaveBeenCalledWith({ src: 'rtsp://user:pass@camera/stream', width: 1920, height: 1080 });
    });

    it.each(['webcam', 'rtsp'] as const)('should reject without capturing when the device is missing for videoSource=%s', async (videoSource) => {
      await setVideoSource({ videoSource, videoSourceDevice: undefined });

      await expect(capture()).rejects.toThrow(`cannot capture snapshot: weriftOfferOptions.videoSource=${videoSource} requires videoSourceDevice to be set`);

      expect(captureSnapshot).not.toHaveBeenCalled();
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining(`weriftOfferOptions.videoSource=${videoSource} requires videoSourceDevice to be set`));
      loggerErrorSpy.mockClear();
    });

    it('should report the encoded height of a downgraded capture', async () => {
      await setVideoSource({ videoSource: 'test' });
      vi.mocked(captureSnapshot).mockResolvedValue({ data: captured, byteLength: captured.length, width: 640, height: 360, quality: 31, downgraded: true });

      const response = await capture();

      expect(response.resolution).toEqual({ width: 640, height: 360 });
      expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('captured snapshot 13B at 640x360, quality 31 (downgraded)'));
    });

    it('should reject with FAILURE when the capture fails', async () => {
      vi.mocked(captureSnapshot).mockRejectedValue(new Error('Cannot capture snapshot: missing dependency ffmpeg'));

      await expect(capture()).rejects.toMatchObject({
        code: Status.Failure,
        message: expect.stringContaining('snapshot capture failed: Cannot capture snapshot: missing dependency ffmpeg'),
      });

      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('snapshot capture failed: Cannot capture snapshot: missing dependency ffmpeg'));
      loggerErrorSpy.mockClear();
    });

    it('should reject with FAILURE when the capture rejects with a non-Error value', async () => {
      await setVideoSource({ videoSource: 'test' });
      vi.mocked(captureSnapshot).mockRejectedValue('ffmpeg crashed');

      await expect(capture()).rejects.toMatchObject({ code: Status.Failure, message: expect.stringContaining('snapshot capture failed: ffmpeg crashed') });

      loggerErrorSpy.mockClear();
    });

    it('should reject without capturing for videoSource=none', async () => {
      await setVideoSource({ videoSource: 'none' });

      await expect(capture()).rejects.toMatchObject({ code: Status.Failure, message: expect.stringContaining('weriftOfferOptions.videoSource=none provides no video source') });

      expect(captureSnapshot).not.toHaveBeenCalled();
      loggerErrorSpy.mockClear();
    });
  });

  it('should add createDefaultCameraAvStreamManagementClusterServer to an endpoint', () => {
    const device = new Camera('Camera Helper', 'CAMERA-HELPER');
    // The constructor already creates the CameraAvStreamManagement cluster server; calling the helper again should return the same endpoint.
    expect(
      createDefaultCameraAvStreamManagementClusterServer(device, {
        maxContentBufferSize: 4_194_304,
        maxNetworkBandwidth: 10_000_000,
        supportedStreamUsages: [StreamUsage.LiveView],
        streamUsagePriorities: [StreamUsage.LiveView],
        maxConcurrentEncoders: 1,
        maxEncodedPixelRate: 1920 * 1080 * 30,
        videoSensorParams: { sensorWidth: 1920, sensorHeight: 1080, maxFps: 30 },
        minViewportResolution: { width: 640, height: 360 },
        rateDistortionTradeOffPoints: [{ codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 1920, height: 1080 }, minBitRate: 1_000_000 }],
        currentFrameRate: 30,
        viewport: { x1: 0, y1: 0, x2: 1920, y2: 1080 },
        microphoneCapabilities: { maxNumberOfChannels: 1, supportedCodecs: [CameraAvStreamManagement.AudioCodec.Opus], supportedSampleRates: [48000], supportedBitDepths: [16] },
        snapshotCapabilities: [{ resolution: { width: 1280, height: 720 }, maxFrameRate: 10, imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg, requiresEncodedPixels: false }],
      }),
    ).toBe(device);
  });

  it('should add createDefaultAudioCameraAvStreamManagementClusterServer to an endpoint', () => {
    const device = new AudioDoorbell('Audio Doorbell Helper', 'AUDIO-DOORBELL-HELPER');
    // The constructor already creates the CameraAvStreamManagement cluster server; calling the helper again should return the same endpoint.
    expect(
      createDefaultAudioCameraAvStreamManagementClusterServer(device, {
        maxContentBufferSize: 65_536,
        maxNetworkBandwidth: 128_000,
        supportedStreamUsages: [StreamUsage.LiveView],
        streamUsagePriorities: [StreamUsage.LiveView],
        microphoneCapabilities: { maxNumberOfChannels: 1, supportedCodecs: [CameraAvStreamManagement.AudioCodec.Opus], supportedSampleRates: [48000], supportedBitDepths: [16] },
      }),
    ).toBe(device);
  });

  it('should add createDefaultSnapshotCameraAvStreamManagementClusterServer to an endpoint', () => {
    const device = new SnapshotCamera('Snapshot Camera Helper', 'CAMERA-HELPER', { powerSourceType: 'None' });

    expect(
      createDefaultSnapshotCameraAvStreamManagementClusterServer(device, {
        maxConcurrentEncoders: 1,
        maxEncodedPixelRate: 10000000,
        maxContentBufferSize: 1024,
        snapshotCapabilities: [{ resolution: { width: 1280, height: 720 }, maxFrameRate: 10, imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg, requiresEncodedPixels: false }],
        maxNetworkBandwidth: 10000,
        supportedStreamUsages: [StreamUsage.Recording],
        streamUsagePriorities: [StreamUsage.Recording],
      }),
    ).toBe(device);
  });

  it('should add createDefaultIntercomCameraAvStreamManagementClusterServer to an endpoint', async () => {
    const audioCapabilities = { maxNumberOfChannels: 1, supportedCodecs: [CameraAvStreamManagement.AudioCodec.Opus], supportedSampleRates: [48000], supportedBitDepths: [16] };
    const endpoint = new MatterbridgeEndpoint([intercomDeviceType], { id: 'IntercomHelper' });

    expect(
      createDefaultIntercomCameraAvStreamManagementClusterServer(endpoint, {
        maxContentBufferSize: 65_536,
        maxNetworkBandwidth: 128_000,
        supportedStreamUsages: [StreamUsage.LiveView],
        streamUsagePriorities: [StreamUsage.LiveView],
        microphoneCapabilities: audioCapabilities,
        speakerCapabilities: audioCapabilities,
        twoWayTalkSupport: CameraAvStreamManagement.TwoWayTalkSupportType.FullDuplex,
      }),
    ).toBe(endpoint);

    // The other clusters and the Generic Switch component required by the Intercom device type
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    createDefaultWebRtcTransportRequestorClusterServer(endpoint);
    addWebRtcTransportProviderClient(endpoint);
    addWebRtcTransportRequestorClient(endpoint);
    endpoint.addChildDeviceType('Switch', genericSwitch).createDefaultIdentifyClusterServer().createDefaultMomentarySwitchClusterServer();

    // TODO: use addRequiredClusters() here once the Intercom device type's required WebRtcTransportProvider/WebRtcTransportRequestor
    // client clusters have a registered client behavior: today it logs "addClusterClients: no client behavior found" warnings, which
    // this suite's afterEach rejects. The Intercom device wires those clients itself via addWebRtcTransportProviderClient()/
    // addWebRtcTransportRequestorClient(), so they are not part of this helper's contract.
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    // The Audio and Speaker features are enabled, the Video, Snapshot and ImageControl features are not.
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'microphoneCapabilities')).toEqual(audioCapabilities);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'speakerCapabilities')).toEqual(audioCapabilities);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'twoWayTalkSupport')).toBe(CameraAvStreamManagement.TwoWayTalkSupportType.FullDuplex);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'speakerMuted')).toBe(false);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'speakerVolumeLevel')).toBe(128);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'speakerMaxLevel')).toBe(254);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'speakerMinLevel')).toBe(0);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'microphoneMuted')).toBe(false);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'microphoneVolumeLevel')).toBe(128);
    expect(endpoint.hasAttributeServer(CameraAvStreamManagement, 'allocatedVideoStreams')).toBe(false);
    expect(endpoint.hasAttributeServer(CameraAvStreamManagement, 'allocatedSnapshotStreams')).toBe(false);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')).toEqual([]);
  });

  it('should allocate stream ids monotonically, wrap past 65534, skip active ids, and throw when exhausted', () => {
    expect(allocateStreamId(0, new Set())).toEqual({ streamId: 0, nextCandidate: 1 });
    expect(allocateStreamId(1, new Set([1, 2]))).toEqual({ streamId: 3, nextCandidate: 4 });
    expect(allocateStreamId(65534, new Set())).toEqual({ streamId: 65534, nextCandidate: 0 });
    expect(allocateStreamId(65534, new Set([65534, 0]))).toEqual({ streamId: 1, nextCandidate: 2 });

    const allStreamIds = new Set(Array.from({ length: 65535 }, (_value, index) => index));
    expect(() => allocateStreamId(0, allStreamIds)).toThrow('No stream identifier is available');
  });

  it('should increment stream ids across deallocations and seed from restored streams', async () => {
    const endpoint = new Camera('Camera Monotonic Ids', 'CAMERA-MONOTONIC-IDS', { watermark: true, osd: true });
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    const videoRequest = {
      streamUsage: StreamUsage.LiveView,
      videoCodec: CameraAvStreamManagement.VideoCodec.H264,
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
      audioCodec: CameraAvStreamManagement.AudioCodec.Opus,
      channelCount: 1,
      sampleRate: 48000,
      bitRate: 32000,
      bitDepth: 16,
    };
    const snapshotRequest = {
      imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg,
      maxFrameRate: 10,
      minResolution: { width: 320, height: 240 },
      maxResolution: { width: 640, height: 480 },
      quality: 90,
    };

    for (const expectedId of [0, 1]) {
      await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', videoRequest);
      await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', audioRequest);
      await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', snapshotRequest);
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')).toEqual([expect.objectContaining({ videoStreamId: expectedId })]);
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')).toEqual([expect.objectContaining({ audioStreamId: expectedId })]);
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedSnapshotStreams')).toEqual([expect.objectContaining({ snapshotStreamId: expectedId })]);
      await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamDeallocate', { videoStreamId: expectedId });
      await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamDeallocate', { audioStreamId: expectedId });
      await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamDeallocate', { snapshotStreamId: expectedId });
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
    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamDeallocate', { videoStreamId: 7 });
    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamDeallocate', { audioStreamId: 65534 });
    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamDeallocate', { snapshotStreamId: 5 });

    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', videoRequest);
    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', audioRequest);
    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'snapshotStreamAllocate', snapshotRequest);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')).toEqual([expect.objectContaining({ videoStreamId: 8 })]);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')).toEqual([expect.objectContaining({ audioStreamId: 0 })]);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedSnapshotStreams')).toEqual([expect.objectContaining({ snapshotStreamId: 6 })]);
  });
});
