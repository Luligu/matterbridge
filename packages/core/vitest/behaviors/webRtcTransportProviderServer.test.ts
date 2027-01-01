/**
 * @file packages/core/vitest/behaviors/webRtcTransportProviderServer.test.ts
 * @description This file contains the tests for the MatterbridgeWebRtcTransportProviderServer behavior.
 * @author Luca Liguori
 */

// Tests mock werift's RTCPeerConnection to skip the default public STUN server (stun.l.google.com:19302) and reuse the
// process DTLS certificate so offers/answers finish in ~1ms instead of stalling on network I/O or 5s STUN timeouts.

const NAME = 'WebRtcTransportProviderServerBehavior';
const MATTER_PORT = 6005;
const MATTER_CREATE_ONLY = true;

import { EventEmitter } from 'node:events';

import { ClientNode, Node } from '@matter/main';
import { WebRtcTransportRequestorClient } from '@matter/node/behaviors/web-rtc-transport-requestor';
import { CameraAvStreamManagement } from '@matter/types/clusters/camera-av-stream-management';
import { WebRtcTransportDefinitions } from '@matter/types/clusters/web-rtc-transport-definitions';
import { WebRtcTransportProvider } from '@matter/types/clusters/web-rtc-transport-provider';
import { StatusResponseError } from '@matter/types/common';
import { EndpointNumber, FabricIndex, NodeId } from '@matter/types/datatype';
import { Status, StreamUsage, ThreeLevelAuto } from '@matter/types/globals';
import {
  addBridgedDevice,
  aggregator,
  createServerNode,
  createTestEnvironment,
  destroyTestEnvironment,
  flushServerNode,
  server,
  startServerNode,
  stopServerNode,
} from '@matterbridge/test-utils/vitest/matter';
import { loggerDebugSpy, loggerErrorSpy, loggerFatalSpy, loggerInfoSpy, loggerNoticeSpy, loggerWarnSpy, setupTest } from '@matterbridge/test-utils/vitest/setup';
import { MediaStreamTrack, RTCIceCandidate, RTCPeerConnection, RtpHeader, RtpPacket } from 'werift';

import {
  createDefaultAudioCameraAvStreamManagementClusterServer,
  createDefaultSnapshotCameraAvStreamManagementClusterServer,
  MatterbridgeCameraAvStreamManagementServer,
} from '../../src/behaviors/cameraAvStreamManagementServer.js';
import {
  allocateWebRtcSessionId,
  closeWebRtcSessions,
  createDefaultWebRtcTransportProviderClusterServer,
  MatterbridgeWebRtcTransportProviderServer,
} from '../../src/behaviors/webRtcTransportProviderServer.js';
import type { WeriftSessionHooks, WeriftWebRtcSession } from '../../src/behaviors/weriftSession.js';
import { AudioDoorbell } from '../../src/devices/audioDoorbell.js';
import { Camera } from '../../src/devices/camera.js';
import { FloodlightCamera } from '../../src/devices/floodlightCamera.js';
import { Intercom } from '../../src/devices/intercom.js';
import { bridgedNode, camera } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';
import { internalFor } from '../../src/matterbridgeEndpointHelpers.js';
import { allocateStreams } from './cameraTestUtils.js';

vi.mock('werift', async (importOriginal) => {
  const actual = await importOriginal<typeof import('werift')>();
  class FastRTCPeerConnection extends actual.RTCPeerConnection {
    constructor(config?: ConstructorParameters<typeof actual.RTCPeerConnection>[0]) {
      super({ iceServers: [], iceUseDefaultStunServer: false, certificateScope: 'process', ...config });
    }
  }
  return { ...actual, RTCPeerConnection: FastRTCPeerConnection };
});

let nextFakePid = 20_000;

/**
 * Creates an in-memory fake ffmpeg process so provider tests avoid spawning real OS processes.
 *
 * @returns {EventEmitter & { pid: number; killed: boolean; stderr: EventEmitter; kill(signal?: NodeJS.Signals | number): boolean }} A fake ChildProcess.
 */
function createFakeFfmpeg(): EventEmitter & { pid: number; killed: boolean; stderr: EventEmitter; kill(signal?: NodeJS.Signals | number): boolean } {
  const stderr = new EventEmitter();
  const proc = Object.assign(new EventEmitter(), {
    pid: nextFakePid++,
    killed: false,
    stderr,
    kill(signal?: NodeJS.Signals | number): boolean {
      if (!proc.killed) {
        proc.killed = true;
        queueMicrotask(() => proc.emit('exit', null, typeof signal === 'string' ? signal : 'SIGTERM'));
      }
      return true;
    },
  });
  return proc;
}

// The webcam used by these tests doesn't exist, so replace ffmpeg with an in-memory fake process that runs until closed.
vi.mock('../../src/behaviors/ffmpeg.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/behaviors/ffmpeg.js')>();
  return { ...actual, hasFfmpeg: vi.fn(() => true), runFfmpeg: vi.fn(() => createFakeFfmpeg()) };
});

// Setup the test environment
await setupTest(NAME, false);

describe('MatterbridgeWebRtcTransportProviderServer', () => {
  let device: Camera;
  let testExistingSessionId: number;

  /**
   * Adds an audio only camera AV stream management server to an endpoint without a WebRtcTransportRequestor client.
   *
   * @param {MatterbridgeEndpoint} endpoint - The endpoint, not yet added to the server node.
   */
  function createAudioStreamManagement(endpoint: MatterbridgeEndpoint): void {
    createDefaultAudioCameraAvStreamManagementClusterServer(endpoint, {
      maxContentBufferSize: 65_536,
      maxNetworkBandwidth: 128_000,
      supportedStreamUsages: [StreamUsage.LiveView],
      streamUsagePriorities: [StreamUsage.LiveView],
      microphoneCapabilities: {
        maxNumberOfChannels: 1,
        supportedCodecs: [CameraAvStreamManagement.AudioCodec.Opus],
        supportedSampleRates: [48_000],
        supportedBitDepths: [16],
      },
    });
  }

  function clearExpectedWarnings(...expectedMessages: string[]): void {
    const unexpectedWarnings = loggerWarnSpy.mock.calls.filter(([message]) => !expectedMessages.some((expectedMessage) => message.includes(expectedMessage)));
    expect(unexpectedWarnings).toEqual([]);
    loggerWarnSpy.mockClear();
  }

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

  it('should defer peer commands, trickle only gathered ICE candidates and report end failures', async () => {
    const endpoint = new Camera('Peer Commands', 'PEER-COMMANDS');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);
    const peer = new ClientNode({ owner: server, id: 'requestor' });
    peer.construction.start();
    await peer.construction;
    const requestor = peer.endpoints.require(1);
    const commands = { offer: vi.fn(), answer: vi.fn(), iceCandidates: vi.fn(), end: vi.fn() };
    // Keep matter.js endpoint and behavior resolution, replacing only the outbound commands.
    Object.assign(requestor.commands, { [WebRtcTransportRequestorClient.id]: commands });
    const lookup = vi.spyOn(server.peers, 'forAddress').mockResolvedValue(peer);
    const realSetTimeout = globalThis.setTimeout;
    const deferred: Array<() => void> = [];
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((callback: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) => {
      if (delay === 250 && typeof callback === 'function') {
        deferred.push(() => callback(...args));
        return { unref: () => {} } as unknown as ReturnType<typeof setTimeout>;
      }
      return realSetTimeout(callback, delay, ...args);
    }) as typeof setTimeout);
    try {
      const fields = { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), audioStreams: [0] };
      const remoteOffer = { ...fields, webRtcSessionId: null, sdp: 'v=0 o=- offer' };
      await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', fields);
      expect(commands.offer).not.toHaveBeenCalled();
      await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', remoteOffer);
      expect(commands.answer).not.toHaveBeenCalled();
      const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
      const [offering, answering] = [...(internal?.sessions.values() ?? [])];
      const candidate = 'candidate:1 1 udp 1 192.0.2.1 5000 typ host';
      offering.peerConnection.onIceCandidate.execute(new RTCIceCandidate({ candidate }));
      expect(answering.localIceCandidates).toEqual([]);
      for (const webRtcSessionId of [0, 1]) {
        await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideIceCandidates', { webRtcSessionId, iceCandidates: [] });
      }
      expect(commands.iceCandidates).not.toHaveBeenCalled();
      // Fill the five available slots and force the sixth session to be evicted.
      for (let i = 2; i < 5; i++) await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', remoteOffer);
      await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', fields);
      for (const run of deferred.splice(0)) run();
      await vi.waitFor(() => {
        expect(commands.end).toHaveBeenCalledTimes(1);
        expect(commands.iceCandidates).toHaveBeenCalledTimes(1);
      });
      expect(commands.offer).toHaveBeenCalledTimes(1);
      expect(commands.offer).toHaveBeenCalledWith({ webRtcSessionId: 0, sdp: offering.peerConnection.localDescription?.sdp });
      expect(commands.answer).toHaveBeenCalledWith({ webRtcSessionId: 1, sdp: answering.peerConnection.localDescription?.sdp });
      expect(commands.iceCandidates).toHaveBeenCalledTimes(1);
      expect(commands.iceCandidates).toHaveBeenCalledWith({ webRtcSessionId: 0, iceCandidates: offering.localIceCandidates });
      expect(commands.end).toHaveBeenCalledWith({ webRtcSessionId: 5, reason: WebRtcTransportDefinitions.WebRtcEndReason.OutOfResources });

      commands.end.mockRejectedValueOnce(new StatusResponseError('already ended', Status.NotFound)).mockRejectedValueOnce(new Error('end failed')).mockRejectedValueOnce('offline');
      await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softLivestreamPrivacyModeEnabled: true });
      await vi.waitFor(() => {
        for (const run of deferred.splice(0)) run();
        expect(commands.end).toHaveBeenCalledTimes(6);
        expect(loggerErrorSpy).toHaveBeenCalledTimes(2);
      });
      expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]);
      expect(commands.end).toHaveBeenCalledWith({ webRtcSessionId: 0, reason: WebRtcTransportDefinitions.WebRtcEndReason.PrivacyMode });
      expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('End answered NOT_FOUND'));
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('WebRtcTransportRequestor: end failed'));
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('WebRtcTransportRequestor: offline'));
      loggerErrorSpy.mockClear();
    } finally {
      setTimeoutSpy.mockRestore();
      lookup.mockRestore();
      await peer.close();
    }
  });

  it('should reject new offers before allocation when the requested usage is private', async () => {
    const endpoint = new Camera('Privacy', 'PRIVACY', { hardPrivacyModeOn: true, watermark: false });
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    const check = async (streamUsage: StreamUsage): Promise<void> => {
      const request = { streamUsage, originatingEndpointId: EndpointNumber(1) };
      await expect(endpoint.act(async (agent) => agent.get(MatterbridgeWebRtcTransportProviderServer).solicitOffer(request))).rejects.toMatchObject({
        code: Status.InvalidInState,
      });
      await expect(
        endpoint.act(async (agent) => agent.get(MatterbridgeWebRtcTransportProviderServer).provideOffer({ ...request, webRtcSessionId: null, sdp: '' })),
      ).rejects.toMatchObject({ code: Status.InvalidInState });
    };
    for (const usage of [StreamUsage.LiveView, StreamUsage.Recording, StreamUsage.Analysis]) await check(usage);
    expect(await endpoint.setAttribute(CameraAvStreamManagement, 'hardPrivacyModeOn', false)).toBe(true);
    await endpoint.setAttribute(CameraAvStreamManagement, 'softRecordingPrivacyModeEnabled', true);
    await check(StreamUsage.Recording);
    await check(StreamUsage.Analysis);
    await endpoint.setAttribute(CameraAvStreamManagement, 'softLivestreamPrivacyModeEnabled', true);
    await check(StreamUsage.LiveView);
    await expect(endpoint.act(async (agent) => agent.get(MatterbridgeWebRtcTransportProviderServer).provideOffer({ webRtcSessionId: null, sdp: '' }))).rejects.toMatchObject({
      code: Status.InvalidInState,
    });
    await expect(endpoint.act(async (agent) => agent.get(MatterbridgeWebRtcTransportProviderServer).provideOffer({ webRtcSessionId: 99, sdp: '' }))).rejects.toMatchObject({
      code: Status.NotFound,
    });
    expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')).toEqual([]);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')).toEqual([]);
  });

  it('should pause media for hard privacy and end only sessions affected by soft privacy', async () => {
    const endpoint = new Camera('Privacy Sessions', 'PRIVACY-SESSIONS', {
      hardPrivacyModeOn: false,
      supportedStreamUsages: [StreamUsage.LiveView, StreamUsage.Recording, StreamUsage.Analysis],
    });
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);
    for (const streamUsage of [StreamUsage.LiveView, StreamUsage.Recording, StreamUsage.Analysis]) {
      await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage,
        originatingEndpointId: EndpointNumber(1),
        videoStreams: [0],
        audioStreams: [0],
      });
    }
    clearExpectedWarnings('No injectable video codec available on negotiated transceivers');
    const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
    const [live, recording, analysis] = [...(internal?.sessions.values() ?? [])];
    const video = new MediaStreamTrack({ kind: 'video' });
    const audio = new MediaStreamTrack({ kind: 'audio' });
    const videoSender = live.peerConnection.addTrack(video);
    const audioSender = recording.peerConnection.addTrack(audio);
    const sendVideo = vi.spyOn(videoSender, 'sendRtp').mockResolvedValue();
    const sendAudio = vi.spyOn(audioSender, 'sendRtp').mockResolvedValue();
    const packet = new RtpPacket(new RtpHeader(), Buffer.from([1]));
    video.writeRtp(packet);
    audio.writeRtp(packet);
    expect(sendVideo).toHaveBeenCalledTimes(1);
    expect(sendAudio).toHaveBeenCalledTimes(1);
    await endpoint.setAttribute(CameraAvStreamManagement, 'hardPrivacyModeOn', true);
    await vi.waitFor(() => expect(videoSender.track).toBeNull());
    expect(audioSender.track).toBeNull();
    video.writeRtp(packet);
    audio.writeRtp(packet);
    expect(sendVideo).toHaveBeenCalledTimes(1);
    expect(sendAudio).toHaveBeenCalledTimes(1);
    expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toHaveLength(3);
    await endpoint.setAttribute(CameraAvStreamManagement, 'hardPrivacyModeOn', false);
    await vi.waitFor(() => expect(videoSender.track).toBe(video));
    expect(audioSender.track).toBe(audio);
    video.writeRtp(packet);
    audio.writeRtp(packet);
    expect(sendVideo).toHaveBeenCalledTimes(2);
    expect(sendAudio).toHaveBeenCalledTimes(2);
    sendVideo.mockRestore();
    sendAudio.mockRestore();
    await endpoint.setAttribute(CameraAvStreamManagement, 'hardPrivacyModeOn', true);
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softRecordingPrivacyModeEnabled: true });
    await vi.waitFor(() => expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toHaveLength(1));
    expect(recording.peerConnection.signalingState).toBe('closed');
    expect(analysis.peerConnection.signalingState).toBe('closed');
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(1);
    await endpoint.setAttribute(CameraAvStreamManagement, 'hardPrivacyModeOn', false);
    await vi.waitFor(() => expect(videoSender.track).toBe(video));
    expect(internal?.sessions.size).toBe(1);
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softLivestreamPrivacyModeEnabled: true });
    await vi.waitFor(() => expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]));
    expect(internal?.sessions.size).toBe(0);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')?.[0].referenceCount).toBe(0);
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softRecordingPrivacyModeEnabled: false, softLivestreamPrivacyModeEnabled: false });
  });

  it('should stop media and release references even if the private peer fails to close', async () => {
    const endpoint = new Camera('Privacy Close', 'PRIVACY-CLOSE');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);
    await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
      streamUsage: StreamUsage.LiveView,
      originatingEndpointId: EndpointNumber(1),
      videoStreams: [0],
    });
    clearExpectedWarnings('No injectable video codec available on negotiated transceivers');
    const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
    const [peer] = [...(internal?.sessions.values() ?? [])];
    const sender = peer.peerConnection.addTrack(new MediaStreamTrack({ kind: 'video' }));
    const close = vi.spyOn(peer, 'close').mockRejectedValueOnce(new Error('close failed'));
    try {
      await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softLivestreamPrivacyModeEnabled: true });
      await vi.waitFor(() => expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]));
      expect(sender.track).toBeNull();
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(0);
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('failed to close private session 0'));
      loggerErrorSpy.mockClear();
    } finally {
      close.mockRestore();
      await peer.close();
    }
  });

  it('should create and register a camera device using the MatterbridgeWebRtcTransportProviderServer behavior', async () => {
    // maxConcurrentEncoders is raised above the default of 1 because this shared device accumulates allocated
    // video streams across many tests in this file.
    device = new Camera('WebRtc Behavior', 'WEBRTC-BEHAVIOR', { maxConcurrentEncoders: 10, watermark: true, osd: true });
    expect(device.behaviors.has(MatterbridgeWebRtcTransportProviderServer)).toBeTruthy();
    expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
    await allocateStreams(device);
  });

  it('should solicit an offer with a video and an audio stream', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        videoStreams: [0],
        audioStreams: [0],
      }),
    ).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.solicitOffer: solicited a WebRTC offer for session 0'));
    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions[0].videoStreams).toEqual([0]);
    expect(currentSessions[0].audioStreams).toEqual([0]);
    clearExpectedWarnings('No injectable video codec available on negotiated transceivers');

    expect(device.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(1);
    expect(device.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')?.[0].referenceCount).toBe(1);

    await expect(device.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamDeallocate', { videoStreamId: 0 })).rejects.toThrow('video stream 0 is in use');
    await expect(device.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamDeallocate', { audioStreamId: 0 })).rejects.toThrow('audio stream 0 is in use');

    // Restores currentSessions to empty without resetting the monotonically increasing session id allocator.
    await device.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: 0, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup });
    expect(device.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(0);
    expect(device.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')?.[0].referenceCount).toBe(0);
  });

  it('should solicit an offer and record a deferred session', async () => {
    const listener = vi.fn();
    device.subscribeCommand(WebRtcTransportProvider, 'solicitOffer', listener);
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        videoStreams: [0],
      }),
    ).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.solicitOffer: solicited a WebRTC offer for session 1'));
    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions).toHaveLength(1);
    expect(currentSessions[0].id).toBe(1);
    expect(currentSessions[0].streamUsage).toBe(StreamUsage.LiveView);
    clearExpectedWarnings('No injectable video codec available on negotiated transceivers');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({
        command: 'solicitOffer',
        cluster: WebRtcTransportProvider.name[0].toLowerCase() + WebRtcTransportProvider.name.slice(1),
        endpoint: device,
        context: expect.anything(),
      }),
    );
  });

  it('should solicit a second offer with an incremented session id', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.Recording,
        originatingEndpointId: EndpointNumber(1),
        audioStreams: [0],
      }),
    ).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.solicitOffer: solicited a WebRTC offer for session 2'));
    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions).toHaveLength(2);
    expect(currentSessions[1].id).toBe(2);
  });

  it('should end the second solicited session', async () => {
    const listener = vi.fn();
    device.subscribeCommand(WebRtcTransportProvider, 'endSession', listener);
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: 2, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup }),
    ).resolves.toBeUndefined();

    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions).toHaveLength(1);
    expect(currentSessions[0].id).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({
        command: 'endSession',
        cluster: WebRtcTransportProvider.name[0].toLowerCase() + WebRtcTransportProvider.name.slice(1),
        endpoint: device,
        context: expect.anything(),
      }),
    );
  });

  it('should provide an offer for a new session with a video and an audio stream', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { webRtcSessionId: null, sdp: 'v=0 o=- offer', videoStreams: [0], audioStreams: [0] }),
    ).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.provideOffer: received an SDP offer for session 3'));
    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions).toHaveLength(2);
    expect(currentSessions[1].videoStreams).toEqual([0]);
    expect(currentSessions[1].audioStreams).toEqual([0]);

    expect(device.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(2);
    expect(device.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')?.[0].referenceCount).toBe(1);

    // Restores currentSessions to the session created by the main flow.
    await device.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: 3, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup });
  });

  it('should provide an offer for a new session', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', {
        webRtcSessionId: null,
        sdp: 'v=0 o=- offer',
        streamUsage: StreamUsage.Recording,
        audioStreams: [0],
      }),
    ).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.provideOffer: received an SDP offer for session 4'));
    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions).toHaveLength(2);
    expect(currentSessions[1].id).toBe(4);
  });

  it('should provide an offer for a new session with default stream usage and originating endpoint', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { webRtcSessionId: null, sdp: 'v=0 o=- offer', videoStreams: [0] }),
    ).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.provideOffer: received an SDP offer for session 5'));
    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions).toHaveLength(3);
    expect(currentSessions[2].streamUsage).toBe(StreamUsage.LiveView);
  });

  it('should end the session created with default stream usage and originating endpoint', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: 5, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup }),
    ).resolves.toBeUndefined();

    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions).toHaveLength(2);
  });

  it('should provide an offer for a new session using the deprecated videoStreamId field', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { webRtcSessionId: null, sdp: 'v=0 o=- offer', videoStreamId: 0, audioStreamId: null }),
    ).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.provideOffer: received an SDP offer for session 6'));
    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions).toHaveLength(3);
    expect(currentSessions[2].videoStreams).toEqual([0]);
    expect(currentSessions[2].audioStreams).toEqual([0]);
  });

  it('should end the session created with the deprecated videoStreamId field', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: 6, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup }),
    ).resolves.toBeUndefined();

    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions).toHaveLength(2);
  });

  it('should provide an offer for a new session using the deprecated audioStreamId field', async () => {
    await expect(device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { webRtcSessionId: null, sdp: 'v=0 o=- offer', audioStreamId: 0 })).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.provideOffer: received an SDP offer for session 7'));
    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions).toHaveLength(3);
    expect(currentSessions[2].audioStreams).toEqual([0]);
  });

  it('should end the session created with the deprecated audioStreamId field', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: 7, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup }),
    ).resolves.toBeUndefined();

    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions).toHaveLength(2);
  });

  it('should echo the selected stream when the deprecated videoStreamId is null', async () => {
    const response = await device.act(async (agent) =>
      agent.get(MatterbridgeWebRtcTransportProviderServer).provideOffer({ webRtcSessionId: null, sdp: 'v=0 o=- offer', videoStreamId: null, audioStreamId: 0 }),
    );

    expect(response).toMatchObject({ videoStreamId: 0, audioStreamId: 0 });
    const session = (device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? []).at(-1);
    expect(session).toMatchObject({ id: response.webRtcSessionId, videoStreams: [0], audioStreams: [0] });

    // The session belongs to the in-process caller, so the same caller ends it.
    await device.act(async (agent) =>
      agent.get(MatterbridgeWebRtcTransportProviderServer).endSession({
        webRtcSessionId: response.webRtcSessionId,
        reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup,
      }),
    );
  });

  it('should provide an offer for an existing session', async () => {
    // Renegotiating session 1 here (rather than creating a dedicated session) would feed a real werift peer
    // connection a remote re-offer with no media sections, wiping out the video m-line the later ICE-candidate and
    // provideAnswer tests below depend on. Use a disposable session instead so session 1 stays untouched.
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        videoStreams: [0],
      }),
    ).resolves.toBeUndefined();
    clearExpectedWarnings('No injectable video codec available on negotiated transceivers');

    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    const existingSessionId = currentSessions[currentSessions.length - 1].id;

    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', {
        webRtcSessionId: existingSessionId,
        sdp: 'v=0 o=- re-offer',
      }),
    ).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(
      expect.stringContaining(`MatterbridgeWebRtcTransportProviderServer.provideOffer: received an SDP offer for session ${existingSessionId}`),
    );
    // werift rolls back the pending local offer (glare): the video transceiver survives without negotiated codecs.
    clearExpectedWarnings('No injectable video codec available on negotiated transceivers');

    // Kept alive for the "log a non-Error rejection reason" test below; ended there.
    testExistingSessionId = existingSessionId;
  });

  it('should log a non-Error rejection reason when the peer WebRtcTransportRequestor endpoint cannot be resolved', async () => {
    vi.spyOn(Node, 'forEndpoint').mockImplementationOnce(() => {
      // oxlint-disable-next-line typescript/only-throw-error -- intentionally exercises the non-Error branch of the catch's error formatting.
      throw 'boom';
    });

    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', {
        webRtcSessionId: testExistingSessionId,
        sdp: 'v=0 o=- re-offer',
      }),
    ).resolves.toBeUndefined();

    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringMatching(/could not resolve peer WebRtcTransportRequestor endpoint.*boom/));
    clearExpectedWarnings();

    await device.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', {
      webRtcSessionId: testExistingSessionId,
      reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup,
    });
  });

  it('should reject provideOffer for an unknown session', async () => {
    await expect(device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { webRtcSessionId: 99, sdp: 'v=0 o=- offer' })).rejects.toThrow(
      'webRTC session 99 is not present in currentSessions',
    );
  });

  // Applied to session 1 before provideAnswer below: session 1's real local offer (from solicitOffer) already has a
  // real video m-line, and the ICE candidate lookup resolves against it. Applying provideAnswer's fake, media-less
  // SDP first would clear that m-line and leave nothing for sdpMLineIndex 0 to resolve against.
  it('should provide ICE candidates for an existing session', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideIceCandidates', {
        webRtcSessionId: 1,
        iceCandidates: [{ candidate: 'candidate:1 1 UDP 1 127.0.0.1 1 typ host', sdpMid: null, sdpmLineIndex: 0 }],
      }),
    ).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(
      expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: received 1 ICE candidate(s) for session 1'),
    );
  });

  it('should provide an answer for an existing session', async () => {
    // Uses a dedicated session rather than session 1: session 1 already has a real ICE candidate buffered against
    // its real video m-line (see the ICE-candidate test above), and applying this fake, media-less answer SDP to it
    // would drop that m-line, so werift's flush of the buffered candidate against the new answer fails to resolve.
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        videoStreams: [0],
      }),
    ).resolves.toBeUndefined();
    clearExpectedWarnings('No injectable video codec available on negotiated transceivers');

    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    const answerSessionId = currentSessions[currentSessions.length - 1].id;

    await expect(device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideAnswer', { webRtcSessionId: answerSessionId, sdp: 'v=0 o=- answer' })).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(
      expect.stringContaining(`MatterbridgeWebRtcTransportProviderServer.provideAnswer: received an SDP answer for session ${answerSessionId}`),
    );

    await device.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: answerSessionId, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup });
  });

  it('should reject provideAnswer for an unknown session', async () => {
    await expect(device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideAnswer', { webRtcSessionId: 99, sdp: 'v=0 o=- answer' })).rejects.toThrow(
      'MatterbridgeWebRtcTransportProviderServer.provideAnswer: webRTC session 99 is not present in currentSessions',
    );
  });

  it('should apply mDNS host ICE candidates by delegating mDNS resolution to werift-ice', async () => {
    const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(device, 'webRtcTransportProvider');
    const webRtcPeer = internal?.sessions.get(1);
    // oxlint-disable-next-line typescript/no-non-null-assertion -- the session was created by an earlier test in this flow.
    const addIceCandidateSpy = vi.spyOn(webRtcPeer!, 'addIceCandidate').mockResolvedValueOnce();

    const candidate = 'candidate:1 1 UDP 1 8f4f3af1-a0a0-4f2c-9276-c6b423a3d2fd.local 54321 typ host';
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideIceCandidates', {
        webRtcSessionId: 1,
        iceCandidates: [{ candidate, sdpMid: null, sdpmLineIndex: null }],
      }),
    ).resolves.toBeUndefined();

    expect(addIceCandidateSpy).toHaveBeenCalledWith(candidate, null, null);
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: applying ICE candidate 1/1'));
  });

  it('should log a warning when applying an ICE candidate fails', async () => {
    const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(device, 'webRtcTransportProvider');
    const webRtcPeer = internal?.sessions.get(1);
    // oxlint-disable-next-line typescript/no-non-null-assertion -- the session was created by an earlier test in this flow.
    vi.spyOn(webRtcPeer!, 'addIceCandidate').mockRejectedValueOnce(new Error('addIceCandidate failed'));

    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideIceCandidates', {
        webRtcSessionId: 1,
        iceCandidates: [{ candidate: 'candidate:1 1 UDP 1 127.0.0.1 1 typ host', sdpMid: null, sdpmLineIndex: null }],
      }),
    ).resolves.toBeUndefined();

    // The command response no longer waits on candidate application (see provideIceCandidates's doc comment), so
    // the warning is logged in the background and must be awaited rather than asserted immediately.
    await vi.waitFor(() =>
      expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: failed ICE candidate')),
    );
    loggerWarnSpy.mockClear();
  });

  it('should log a warning when applying an ICE candidate times out', async () => {
    vi.useFakeTimers();
    try {
      const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(device, 'webRtcTransportProvider');
      const webRtcPeer = internal?.sessions.get(1);
      // oxlint-disable-next-line typescript/no-non-null-assertion -- the session was created by an earlier test in this flow.
      vi.spyOn(webRtcPeer!, 'addIceCandidate').mockImplementationOnce(async () => new Promise(() => {}));

      const invocation = device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideIceCandidates', {
        webRtcSessionId: 1,
        iceCandidates: [{ candidate: 'candidate:1 1 UDP 1 127.0.0.1 1 typ host', sdpMid: null, sdpmLineIndex: 0 }],
      });
      await vi.advanceTimersByTimeAsync(5000);

      await expect(invocation).resolves.toBeUndefined();
      expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('timed out applying an ICE candidate after 5000ms'));
      loggerWarnSpy.mockClear();
    } finally {
      vi.useRealTimers();
    }
  });

  it('should apply ICE candidates concurrently so one candidate timing out does not delay a sibling candidate', async () => {
    vi.useFakeTimers();
    try {
      const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(device, 'webRtcTransportProvider');
      const webRtcPeer = internal?.sessions.get(1);
      // oxlint-disable-next-line typescript/no-non-null-assertion -- the session was created by an earlier test in this flow.
      const peer = webRtcPeer!;
      const addIceCandidateSpy = vi
        .spyOn(peer, 'addIceCandidate')
        .mockImplementationOnce(async () => new Promise(() => {}))
        .mockResolvedValueOnce();

      const invocation = device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideIceCandidates', {
        webRtcSessionId: 1,
        iceCandidates: [
          { candidate: 'candidate:1 1 UDP 1 stuck-interface.local 1 typ host', sdpMid: null, sdpmLineIndex: 0 },
          { candidate: 'candidate:2 1 UDP 1 127.0.0.1 1 typ host', sdpMid: null, sdpmLineIndex: 1 },
        ],
      });

      // Let both candidates start applying before the first one's timeout fires, proving they run concurrently
      // rather than the second one waiting for the first's 5s timeout to elapse first.
      await vi.advanceTimersByTimeAsync(0);
      expect(addIceCandidateSpy).toHaveBeenCalledTimes(2);
      expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: applied ICE candidate 2/2'));

      await vi.advanceTimersByTimeAsync(5000);
      await expect(invocation).resolves.toBeUndefined();
      expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: failed ICE candidate 1/2'));
      loggerWarnSpy.mockClear();
    } finally {
      vi.useRealTimers();
    }
  });

  it('should reject provideIceCandidates for an unknown session', async () => {
    await expect(device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideIceCandidates', { webRtcSessionId: 99, iceCandidates: [] })).rejects.toThrow(
      'MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: webRTC session 99 is not present in currentSessions',
    );
  });

  it('should reject endSession for an unknown session', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: 99, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup }),
    ).rejects.toThrow('MatterbridgeWebRtcTransportProviderServer.endSession: webRTC session 99 is not present in currentSessions');
  });

  it('should end an existing session', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: 1, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup }),
    ).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.endSession: ended webRTC session 1'));
    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions).toHaveLength(1);
    expect(currentSessions[0].id).toBe(4);
  });

  it('should allocate, wrap, skip active, and exhaust WebRTC session ids', () => {
    expect(allocateWebRtcSessionId(0, new Set())).toEqual({ webRtcSessionId: 0, nextCandidate: 1 });
    expect(allocateWebRtcSessionId(65534, new Set())).toEqual({ webRtcSessionId: 65534, nextCandidate: 0 });
    expect(allocateWebRtcSessionId(0, new Set([0]))).toEqual({ webRtcSessionId: 1, nextCandidate: 2 });

    const allSessionIds = new Set<number>();
    for (let id = 0; id <= 65534; id++) allSessionIds.add(id);
    expect(() => allocateWebRtcSessionId(0, allSessionIds)).toThrow('No WebRTC session identifier is available');
  });

  it('should cap the webcam capture at the configured resolution when the allocated stream allows a larger one', async () => {
    const originalOptions = device.stateOf(MatterbridgeWebRtcTransportProviderServer).weriftOfferOptions;
    await device.setStateOf(MatterbridgeWebRtcTransportProviderServer, {
      weriftOfferOptions: { ...originalOptions, videoSource: 'webcam', videoSourceDevice: 'test-webcam-device', videoResolution: '1280x720' },
    });

    try {
      // maxResolution must bracket the device's default rateDistortionTradeOffPoints entry (1920x1080, Matter 1.6.1 Application Cluster § 11.2.8.4.8).
      await device.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        videoCodec: CameraAvStreamManagement.VideoCodec.H264,
        minFrameRate: 15,
        maxFrameRate: 30,
        minResolution: { width: 640, height: 480 },
        maxResolution: { width: 1920, height: 1080 },
        minBitRate: 1_000_000,
        maxBitRate: 2_000_000,
        keyFrameInterval: 4000,
      });
      const allocatedVideoStreams = device.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams') ?? [];
      const { videoStreamId } = allocatedVideoStreams[allocatedVideoStreams.length - 1];

      await expect(
        device.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
          streamUsage: StreamUsage.LiveView,
          originatingEndpointId: EndpointNumber(1),
          videoStreams: [videoStreamId],
        }),
      ).resolves.toBeUndefined();

      expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('local webcam (test-webcam-device, 1280x720)'));
      clearExpectedWarnings(
        'No injectable video codec available on negotiated transceivers',
        'Cannot inject video stream: missing dependency ffmpeg',
        'ffmpeg could not be resolved on this host',
      );

      const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
      const webRtcSessionId = currentSessions[currentSessions.length - 1].id;
      await device.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup });
      await device.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamDeallocate', { videoStreamId });
    } finally {
      await device.setStateOf(MatterbridgeWebRtcTransportProviderServer, { weriftOfferOptions: originalOptions });
    }
  });

  it('rejects an incompatible persisted allocation without creating a session or taking a reference', async () => {
    const endpoint = new Camera('Unavailable Video Mode', 'UNAVAILABLE-VIDEO-MODE', {
      watermark: true,
      osd: true,
      rateDistortionTradeOffPoints: [
        { codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 640, height: 480 }, minBitRate: 250_000 },
        { codec: CameraAvStreamManagement.VideoCodec.Hevc, resolution: { width: 1280, height: 720 }, minBitRate: 500_000 },
      ],
    });
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);
    const [stream] = endpoint.stateOf(MatterbridgeCameraAvStreamManagementServer).allocatedVideoStreams;
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, {
      allocatedVideoStreams: [{ ...stream, videoCodec: CameraAvStreamManagement.VideoCodec.H264, minResolution: { width: 800, height: 600 } }],
    });
    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), videoStreams: [0] }),
    ).rejects.toThrow(`MatterbridgeWebRtcTransportProviderServer: no supported resolution for allocated video stream 0 (endpoint ${endpoint.maybeId}.${endpoint.maybeNumber})`);
    expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]);
    expect(endpoint.stateOf(MatterbridgeCameraAvStreamManagementServer).allocatedVideoStreams[0].referenceCount).toBe(0);
  });

  it.each([
    [{ width: 1920, height: 1080 }, '1920x1080', 2_000_000],
    [{ width: 1280, height: 960 }, '1280x960', 2_000_000],
    [{ width: 1024, height: 768 }, '640x480', 2_000_000],
    [{ width: 640, height: 360 }, '640x360', 2_000_000],
    [{ width: 320, height: 240 }, '320x240', 2_000_000],
    [{ width: 1280, height: 960 }, '1280x720', 500_000],
  ])(
    'should capture the webcam at the largest supported resolution fitting the allocated stream maxResolution %o (%s) when videoResolution is auto',
    async (maxResolution, expected, maxBitRate) => {
      const originalOptions = device.stateOf(MatterbridgeWebRtcTransportProviderServer).weriftOfferOptions;
      // A copy: the state list is a live view, so restoring the list itself would keep the injected stream.
      const originalStreams = device.stateOf(MatterbridgeCameraAvStreamManagementServer).allocatedVideoStreams.map((stream) => ({ ...stream }));
      const videoStreamId = 100;
      await device.setStateOf(MatterbridgeWebRtcTransportProviderServer, {
        weriftOfferOptions: { ...originalOptions, videoSource: 'webcam', videoSourceDevice: 'test-webcam-device', videoResolution: 'auto', videoBitrate: 800 },
      });
      await device.setStateOf(MatterbridgeCameraAvStreamManagementServer, {
        allocatedVideoStreams: [
          ...originalStreams,
          {
            videoStreamId,
            streamUsage: StreamUsage.LiveView,
            videoCodec: CameraAvStreamManagement.VideoCodec.H264,
            minFrameRate: 15,
            maxFrameRate: 30,
            minResolution: { width: 160, height: 120 },
            maxResolution,
            minBitRate: 150_000,
            maxBitRate,
            keyFrameInterval: 4000,
            referenceCount: 0,
          },
        ],
      });

      try {
        await expect(
          device.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
            streamUsage: StreamUsage.LiveView,
            originatingEndpointId: EndpointNumber(1),
            videoStreams: [videoStreamId],
          }),
        ).resolves.toBeUndefined();

        expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`local webcam (test-webcam-device, ${expected})`));
        const expectedBitrate = expected === '1920x1080' ? 1000 : Math.min(800, maxBitRate / 1000);
        expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`bitrateKbps=${expectedBitrate}`));
        clearExpectedWarnings(
          'No injectable video codec available on negotiated transceivers',
          'Cannot inject video stream: missing dependency ffmpeg',
          'ffmpeg could not be resolved on this host',
        );

        const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
        const webRtcSessionId = currentSessions[currentSessions.length - 1].id;
        await device.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup });
      } finally {
        await device.setStateOf(MatterbridgeCameraAvStreamManagementServer, { allocatedVideoStreams: originalStreams });
        await device.setStateOf(MatterbridgeWebRtcTransportProviderServer, { weriftOfferOptions: originalOptions });
      }
    },
  );

  it.each([
    ['1280x720', { width: 640, height: 360 }, 2_000_000, '640x360'],
    ['1280x720', { width: 1280, height: 720 }, 2_000_000, '1280x720'],
    ['1280x720', { width: 1920, height: 1080 }, 2_000_000, '1280x720'],
    ['1280x720', { width: 1920, height: 1080 }, 300_000, '640x480'],
    ['1920x1080', { width: 1280, height: 720 }, 2_000_000, '1280x720'],
    ['4000x3000', { width: 1920, height: 1080 }, 2_000_000, '640x360'],
  ] as const)('should use the fixed resolution %s as the maximum for a stream up to %o and %i bps', async (videoResolution, maxResolution, maxBitRate, expected) => {
    const id = `FIXED-${videoResolution}-${maxResolution.width}-${maxBitRate}`;
    const endpoint = new Camera(id, id, {
      watermark: true,
      osd: true,
      weriftOfferOptions: {
        offerVideo: true,
        offerAudio: false,
        videoSource: 'webcam',
        videoSourceDevice: 'test-webcam-device',
        videoResolution,
        videoBitrate: 800,
        audioSource: 'none',
      },
    });
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);
    const [stream] = endpoint.stateOf(MatterbridgeCameraAvStreamManagementServer).allocatedVideoStreams;
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { allocatedVideoStreams: [{ ...stream, maxResolution, minBitRate: 150_000, maxBitRate }] });

    await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
      streamUsage: StreamUsage.LiveView,
      originatingEndpointId: EndpointNumber(1),
      videoStreams: [0],
    });

    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`local webcam (test-webcam-device, ${expected})`));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`bitrateKbps=${Math.min(800, maxBitRate / 1000)}`));
    const unsupported = 'MatterbridgeWebRtcTransportProviderServer: unsupported videoResolution "4000x3000"';
    expect(loggerWarnSpy.mock.calls.some(([message]) => message.includes(unsupported))).toBe(videoResolution === '4000x3000');
    clearExpectedWarnings(
      unsupported,
      'No injectable video codec available on negotiated transceivers',
      'Cannot inject video stream: missing dependency ffmpeg',
      'ffmpeg could not be resolved on this host',
    );
    await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: 0, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup });
  });

  it('should not solicit an offer without a bound WebRtcTransportRequestor', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), videoStreams: [0] }),
    ).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(
      expect.stringContaining("MatterbridgeWebRtcTransportProviderServer.solicitOffer: could not reach the peer's WebRtcTransportRequestor"),
    );
    clearExpectedWarnings('No injectable video codec available on negotiated transceivers');

    // solicitOffer with a video stream creates a real WeriftWebRtcSession backed by a real ffmpeg process; end it so
    // the test doesn't leak that process.
    const currentSessions = device.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    const webRtcSessionId = currentSessions[currentSessions.length - 1].id;
    await device.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup });
  });

  it('should not solicit an offer when no WebRtcTransportRequestor client is registered at all', async () => {
    const endpoint = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcNoClientCluster' });
    createAudioStreamManagement(endpoint);
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), audioStreams: [0] }),
    ).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(
      expect.stringContaining("MatterbridgeWebRtcTransportProviderServer.solicitOffer: could not reach the peer's WebRtcTransportRequestor"),
    );

    await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: 0, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup });
  });

  it('should not provide an offer when no WebRtcTransportRequestor client is registered at all', async () => {
    const endpoint = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcProvideOfferNoClientCluster' });
    createAudioStreamManagement(endpoint);
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { webRtcSessionId: null, sdp: 'v=0 o=- offer', audioStreams: [0] }),
    ).resolves.toBeUndefined();

    expect(loggerInfoSpy).toHaveBeenCalledWith(
      expect.stringContaining("MatterbridgeWebRtcTransportProviderServer.provideOffer: could not reach the peer's WebRtcTransportRequestor"),
    );

    await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: 0, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup });
  });

  it('should evict the newest session with OutOfResources when solicitOffer exceeds MAX_CONCURRENT_SESSIONS', async () => {
    const endpoint = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcCapacitySolicit' });
    createAudioStreamManagement(endpoint);
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);

    for (let i = 0; i < 5; i++) {
      await expect(
        endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), audioStreams: [0] }),
      ).resolves.toBeUndefined();
    }
    expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toHaveLength(5);

    // The 6th session is accepted normally (a real session id is allocated) but immediately evicted since it pushes
    // the count past MAX_CONCURRENT_SESSIONS=5; currentSessions stays capped at 5, no Offer is ever sent for it.
    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), audioStreams: [0] }),
    ).resolves.toBeUndefined();

    expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toHaveLength(5);
    expect(loggerNoticeSpy).toHaveBeenCalledWith(expect.stringContaining('session 5 exceeds MAX_CONCURRENT_SESSIONS (5); evicting with WebRtcEndReason.OutOfResources'));
  });

  it('should reject provideOffer with ResourceExhausted when it exceeds MAX_CONCURRENT_SESSIONS', async () => {
    const endpoint = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcCapacityProvide' });
    createAudioStreamManagement(endpoint);
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);

    for (let i = 0; i < 5; i++) {
      await expect(
        endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { webRtcSessionId: null, sdp: 'v=0 o=- offer', audioStreams: [0] }),
      ).resolves.toBeUndefined();
    }
    expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toHaveLength(5);

    // Matter 1.6.1 Application Cluster § 11.5.6.3: unlike solicitOffer above, the 6th provideOffer is rejected outright with
    // RESOURCE_EXHAUSTED rather than accepted and ended afterwards, and the rolled-back session leaves
    // currentSessions capped at 5.
    await expect(endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { webRtcSessionId: null, sdp: 'v=0 o=- offer', audioStreams: [0] })).rejects.toThrow(
      'cannot sustain more than MAX_CONCURRENT_SESSIONS (5) concurrent webRTC sessions',
    );

    expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toHaveLength(5);
  });

  it('should reject solicitOffer without videoStreams or audioStreams when the endpoint has no CameraAvStreamManagement cluster', async () => {
    const endpoint = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcNoCameraAvStreamManagement' });
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1) }),
    ).rejects.toThrow('solicitOffer: requires at least one of videoStreams, audioStreams, videoStreamId or audioStreamId to be present');
  });

  it('should reject provideOffer without videoStreams or audioStreams when the endpoint has no CameraAvStreamManagement cluster', async () => {
    const endpoint = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcProvideOfferNoCameraAvStreamManagement' });
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await expect(endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { webRtcSessionId: null, sdp: 'v=0 o=- offer' })).rejects.toThrow(
      'provideOffer: requires at least one of videoStreams, audioStreams, videoStreamId or audioStreamId to be present',
    );
  });

  it('should reject solicitOffer with both videoStreamId and videoStreams present', async () => {
    const endpoint = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcConflictingVideoFields' });
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        videoStreamId: 0,
        videoStreams: [0],
      }),
    ).rejects.toThrow('videoStreams/audioStreams and the deprecated videoStreamId/audioStreamId fields are mutually exclusive');
  });

  it('should reject provideOffer with both audioStreamId and audioStreams present', async () => {
    const endpoint = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcConflictingAudioFields' });
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', {
        webRtcSessionId: null,
        sdp: 'v=0 o=- offer',
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        audioStreamId: 0,
        audioStreams: [0],
      }),
    ).rejects.toThrow('videoStreams/audioStreams and the deprecated videoStreamId/audioStreamId fields are mutually exclusive');
  });

  for (const Device of [AudioDoorbell, Intercom]) {
    it(`should select and release only audio for both offers on ${Device.name}`, async () => {
      const endpoint = new Device(Device.name, 'AUDIO-OFFERS');
      expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
      await allocateStreams(endpoint);
      const request = { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), audioStreams: [0] };
      const remote = new RTCPeerConnection({ iceServers: [] });
      try {
        remote.addTransceiver('audio', { direction: 'recvonly' });
        const { sdp } = await remote.createOffer();
        const offer = { ...request, webRtcSessionId: null, sdp };
        await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', request);
        await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', offer);
        const current = endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
        expect(current).toHaveLength(2);
        const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
        for (const session of current) {
          expect(session.audioStreams).toEqual([0]);
          expect(session.videoStreams).toBeUndefined();
          const description = internal?.sessions.get(session.id)?.peerConnection.localDescription;
          expect(description?.sdp).toContain('m=audio');
          expect(description?.sdp).not.toContain('m=video');
        }
        const references = (): number | undefined => endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')?.[0].referenceCount;
        expect(references()).toBe(2);
        await expect(endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamDeallocate', { audioStreamId: 0 })).rejects.toMatchObject({
          code: Status.InvalidInState,
        });
        await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', {
          webRtcSessionId: current[0].id,
          reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup,
        });
        expect(references()).toBe(1);
        await closeWebRtcSessions(endpoint);
        expect(references()).toBe(0);

        // A stream allocated after a release gets a new id.
        await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamDeallocate', { audioStreamId: 0 });
        await allocateStreams(endpoint);
        remote.addTransceiver('video', { direction: 'recvonly' });
        const mixed = await remote.createOffer();
        await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { ...offer, sdp: mixed.sdp, audioStreams: [1] });
        expect(references()).toBe(1);
        const [answer] = [...(internal?.sessions.values() ?? [])];
        const sections = answer.peerConnection.localDescription?.sdp.split('m=');
        expect(sections?.find((section) => section.startsWith('audio'))).toContain('a=sendonly');
        expect(sections?.find((section) => section.startsWith('video'))).toContain('a=inactive');
      } finally {
        await closeWebRtcSessions(endpoint);
        await remote.close();
      }
    });

    it(`should enforce privacy and validate stream types on ${Device.name}`, async () => {
      const endpoint = new Device(Device.name, 'AUDIO-VALIDATION');
      expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
      await allocateStreams(endpoint);
      const request = { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), audioStreams: [0] };
      const offer = { ...request, webRtcSessionId: null, sdp: 'v=0 o=- offer' };
      try {
        await endpoint.setAttribute(CameraAvStreamManagement, 'hardPrivacyModeOn', true);
        await expect(endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', request)).rejects.toMatchObject({ code: Status.InvalidInState });
        await expect(endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', offer)).rejects.toMatchObject({ code: Status.InvalidInState });
        expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]);
        await endpoint.setAttribute(CameraAvStreamManagement, 'hardPrivacyModeOn', false);
        await expect(endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', { ...request, videoStreams: [0] })).rejects.toMatchObject({
          code: Status.InvalidInState,
        });
        await expect(
          endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', { ...request, streamUsage: StreamUsage.Recording, videoStreams: [0] }),
        ).rejects.toMatchObject({ code: Status.DynamicConstraintError });
        await expect(
          endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { ...offer, streamUsage: StreamUsage.Recording, videoStreams: [0] }),
        ).rejects.toMatchObject({ code: Status.DynamicConstraintError });
        await expect(endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { ...offer, videoStreamId: null })).rejects.toMatchObject({
          code: Status.InvalidInState,
        });
        await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', request);
        await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', offer);
        expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')?.[0].referenceCount).toBe(2);
      } finally {
        await closeWebRtcSessions(endpoint);
      }
    });
  }

  it('should reject solicitOffer with no stream fields at all', async () => {
    const endpoint = new Camera('WebRtc Solicit', 'WEBRTC-SOLICIT');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1) }),
    ).rejects.toThrow('solicitOffer: requires at least one of videoStreams, audioStreams, videoStreamId or audioStreamId to be present');
  });

  it('should reject provideOffer with no stream fields at all', async () => {
    const endpoint = new Camera('WebRtc Provide', 'WEBRTC-PROVIDE');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await expect(endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { webRtcSessionId: null, sdp: 'v=0 o=- offer' })).rejects.toThrow(
      'provideOffer: requires at least one of videoStreams, audioStreams, videoStreamId or audioStreamId to be present',
    );
  });

  it('should reject an audio stream on a camera without the Audio feature', async () => {
    const endpoint = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcNoAudioFeature' });
    createDefaultSnapshotCameraAvStreamManagementClusterServer(endpoint, {
      maxConcurrentEncoders: 1,
      maxEncodedPixelRate: 640 * 480 * 10,
      maxContentBufferSize: 65_536,
      maxNetworkBandwidth: 128_000,
      supportedStreamUsages: [StreamUsage.LiveView],
      streamUsagePriorities: [StreamUsage.LiveView],
      snapshotCapabilities: [{ resolution: { width: 640, height: 480 }, maxFrameRate: 10, imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg, requiresEncodedPixels: false }],
    });
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    const request = { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), audioStreams: [0] };
    await expect(endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', request)).rejects.toMatchObject({ code: Status.InvalidInState });
  });

  it('should reference only the streams of the session and echo null for a kind it does not use', async () => {
    const endpoint = new Camera('WebRtc Audio References', 'WEBRTC-AUDIO-REFERENCES');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);
    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', {
      streamUsage: StreamUsage.Recording,
      audioCodec: CameraAvStreamManagement.AudioCodec.Opus,
      channelCount: 1,
      sampleRate: 48_000,
      bitRate: 32_000,
      bitDepth: 16,
    });
    const offer = { sdp: 'v=0 o=- offer' };
    const provide = async (request: Omit<WebRtcTransportProvider.ProvideOfferRequest, 'sdp'>): Promise<WebRtcTransportProvider.ProvideOfferResponse> =>
      endpoint.act(async (agent) => agent.get(MatterbridgeWebRtcTransportProviderServer).provideOffer({ ...offer, ...request }));
    try {
      const { webRtcSessionId: audioSession } = await provide({ webRtcSessionId: null, audioStreams: [1] });
      expect((endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams') ?? []).map(({ referenceCount }) => referenceCount)).toEqual([0, 1]);
      expect(await provide({ webRtcSessionId: audioSession, videoStreamId: null, audioStreamId: null })).toMatchObject({ videoStreamId: null, audioStreamId: 1 });
      const { webRtcSessionId: videoSession } = await provide({ webRtcSessionId: null, videoStreams: [0] });
      expect(await provide({ webRtcSessionId: videoSession, videoStreamId: null, audioStreamId: null })).toMatchObject({ videoStreamId: 0, audioStreamId: null });
    } finally {
      await closeWebRtcSessions(endpoint);
      clearExpectedWarnings('No injectable video codec available on negotiated transceivers');
    }
  });

  it('should reject solicitOffer and provideOffer with only empty stream lists', async () => {
    const lists = { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), videoStreams: [], audioStreams: [] };
    await expect(device.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', lists)).rejects.toMatchObject({ code: Status.ConstraintError });
    await expect(device.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { ...lists, webRtcSessionId: null, sdp: 'v=0 o=- offer' })).rejects.toMatchObject({
      code: Status.ConstraintError,
    });
  });

  it('should reject solicitOffer with an explicit non-null videoStreamId when nothing is allocated', async () => {
    const endpoint = new Camera('WebRtc Solicit NonNull Empty', 'WEBRTC-SOLICIT-NONNULL-EMPTY');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        videoStreamId: 0,
        audioStreamId: 0,
      }),
    ).rejects.toThrow('no video stream is allocated (AllocatedVideoStreams is empty)');
  });

  it('should reject solicitOffer with an explicit null videoStreamId when nothing is allocated', async () => {
    const endpoint = new Camera('WebRtc Solicit Null Empty', 'WEBRTC-SOLICIT-NULL-EMPTY');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        videoStreamId: null,
        audioStreamId: null,
      }),
    ).rejects.toThrow('no video stream is allocated (AllocatedVideoStreams is empty)');
  });

  it('should reject solicitOffer with an explicit null audioStreamId when nothing is allocated for audio', async () => {
    const endpoint = new Camera('WebRtc Solicit Audio Null Empty', 'WEBRTC-SOLICIT-AUDIO-NULL-EMPTY');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    // A video stream is allocated, so only the audio request below is invalid.
    await allocateStreams(endpoint, ['video']);

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        audioStreamId: null,
      }),
    ).rejects.toThrow('no audio stream is allocated (AllocatedAudioStreams is empty)');
  });

  it('should select an existing allocated video stream for solicitOffer with an explicit null videoStreamId', async () => {
    const endpoint = new Camera('WebRtc Solicit Null Existing', 'WEBRTC-SOLICIT-NULL-EXISTING');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
      streamUsage: StreamUsage.LiveView,
      videoCodec: CameraAvStreamManagement.VideoCodec.H264,
      minFrameRate: 15,
      maxFrameRate: 30,
      minResolution: { width: 640, height: 480 },
      maxResolution: { width: 1920, height: 1080 },
      minBitRate: 1_000_000,
      maxBitRate: 2_000_000,
      keyFrameInterval: 4000,
    });
    const [{ videoStreamId }] = endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams') ?? [];

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        videoStreamId: null,
      }),
    ).resolves.toBeUndefined();

    clearExpectedWarnings('No injectable video codec available on negotiated transceivers');
    const currentSessions = endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions[0].videoStreams).toEqual([videoStreamId]);
    expect(currentSessions[0].audioStreams).toBeUndefined();
  });

  it('should reject solicitOffer with a videoStreamId that does not match any allocated stream', async () => {
    const endpoint = new Camera('WebRtc Solicit Not Found', 'WEBRTC-SOLICIT-NOT-FOUND');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
      streamUsage: StreamUsage.LiveView,
      videoCodec: CameraAvStreamManagement.VideoCodec.H264,
      minFrameRate: 15,
      maxFrameRate: 30,
      minResolution: { width: 640, height: 480 },
      maxResolution: { width: 1920, height: 1080 },
      minBitRate: 1_000_000,
      maxBitRate: 2_000_000,
      keyFrameInterval: 4000,
    });
    const [{ videoStreamId }] = endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams') ?? [];

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        videoStreamId: videoStreamId + 1,
      }),
    ).rejects.toThrow(`video stream ${videoStreamId + 1} is not present in AllocatedVideoStreams`);
  });

  it('should reject solicitOffer with duplicate entries in videoStreams', async () => {
    const endpoint = new Camera('WebRtc Solicit Duplicate', 'WEBRTC-SOLICIT-DUPLICATE');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
      streamUsage: StreamUsage.LiveView,
      videoCodec: CameraAvStreamManagement.VideoCodec.H264,
      minFrameRate: 15,
      maxFrameRate: 30,
      minResolution: { width: 640, height: 480 },
      maxResolution: { width: 1920, height: 1080 },
      minBitRate: 1_000_000,
      maxBitRate: 2_000_000,
      keyFrameInterval: 4000,
    });
    const [{ videoStreamId }] = endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams') ?? [];

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        videoStreams: [videoStreamId, videoStreamId],
      }),
    ).rejects.toThrow('duplicate video stream id in the request');
  });

  it('should select an existing allocated audio stream for solicitOffer with an explicit null audioStreamId', async () => {
    const endpoint = new Camera('WebRtc Solicit Audio Null Existing', 'WEBRTC-SOLICIT-AUDIO-NULL-EXISTING');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', {
      streamUsage: StreamUsage.LiveView,
      audioCodec: CameraAvStreamManagement.AudioCodec.Opus,
      channelCount: 1,
      sampleRate: 48000,
      bitRate: 32_000,
      bitDepth: 16,
    });
    const [{ audioStreamId }] = endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams') ?? [];

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        audioStreamId: null,
      }),
    ).resolves.toBeUndefined();

    clearExpectedWarnings('No injectable video codec available on negotiated transceivers');
    const currentSessions = endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions[0].audioStreams).toEqual([audioStreamId]);
    expect(currentSessions[0].videoStreams).toBeUndefined();
  });

  it('should accept an explicit non-null audioStreamId and an explicit audioStreams list matching an allocated stream', async () => {
    const endpoint = new Camera('WebRtc Solicit Audio NonNull', 'WEBRTC-SOLICIT-AUDIO-NONNULL');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamAllocate', {
      streamUsage: StreamUsage.LiveView,
      audioCodec: CameraAvStreamManagement.AudioCodec.Opus,
      channelCount: 1,
      sampleRate: 48000,
      bitRate: 32_000,
      bitDepth: 16,
    });
    const [{ audioStreamId }] = endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams') ?? [];

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        audioStreamId,
      }),
    ).resolves.toBeUndefined();
    let currentSessions = endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions[currentSessions.length - 1].audioStreams).toEqual([audioStreamId]);
    await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', {
      webRtcSessionId: currentSessions[currentSessions.length - 1].id,
      reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup,
    });

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        audioStreams: [audioStreamId],
      }),
    ).resolves.toBeUndefined();

    clearExpectedWarnings('No injectable video codec available on negotiated transceivers');
    currentSessions = endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions[currentSessions.length - 1].audioStreams).toEqual([audioStreamId]);
  });

  it('should reject solicitOffer with a null videoStreamId when the endpoint has no CameraAvStreamManagement cluster', async () => {
    const endpoint = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcNoAvsmVideo' });
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    // With no CameraAvStreamManagement cluster bound, streamUsagePriorities defaults to empty, so the
    // #validateStreamUsage check (which runs before stream-id resolution/validation) rejects first.
    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        videoStreamId: null,
      }),
    ).rejects.toThrow('is not present in streamUsagePriorities');
  });

  it('should reject solicitOffer with a null audioStreamId when the endpoint has no CameraAvStreamManagement cluster', async () => {
    const endpoint = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcNoAvsmAudio' });
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    // See the equivalent comment in the videoStreamId variant above.
    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(1),
        audioStreamId: null,
      }),
    ).rejects.toThrow('is not present in streamUsagePriorities');
  });

  it('should reject solicitOffer with an unsupported streamUsage', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.Analysis,
        originatingEndpointId: EndpointNumber(1),
        videoStreams: [0],
      }),
    ).rejects.toThrow('stream usage 2 is not present in streamUsagePriorities');
  });

  it('should accept solicitOffer with a supported non-default streamUsage', async () => {
    await expect(
      device.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
        streamUsage: StreamUsage.Recording,
        originatingEndpointId: EndpointNumber(1),
        videoStreams: [0],
      }),
    ).resolves.toBeUndefined();
    clearExpectedWarnings('No injectable video codec available on negotiated transceivers');
  });

  it('should reject provideOffer with explicit non-null stream ids when nothing is allocated', async () => {
    const endpoint = new Camera('WebRtc Provide NonNull Empty', 'WEBRTC-PROVIDE-NONNULL-EMPTY');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', {
        webRtcSessionId: null,
        sdp: 'v=0 o=- offer',
        streamUsage: StreamUsage.LiveView,
        originatingEndpointId: EndpointNumber(0),
        videoStreamId: 0,
        audioStreamId: 0,
      }),
    ).rejects.toThrow('no video stream is allocated (AllocatedVideoStreams is empty)');
  });

  it('should default to LiveView stream usage for provideOffer when streamUsage is omitted', async () => {
    const endpoint = new Camera('WebRtc Provide Default Usage', 'WEBRTC-PROVIDE-DEFAULT-USAGE');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'videoStreamAllocate', {
      streamUsage: StreamUsage.LiveView,
      videoCodec: CameraAvStreamManagement.VideoCodec.H264,
      minFrameRate: 15,
      maxFrameRate: 30,
      minResolution: { width: 640, height: 480 },
      maxResolution: { width: 1920, height: 1080 },
      minBitRate: 1_000_000,
      maxBitRate: 2_000_000,
      keyFrameInterval: 4000,
    });
    const [{ videoStreamId }] = endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams') ?? [];

    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', {
        webRtcSessionId: null,
        sdp: 'v=0 o=- offer',
        originatingEndpointId: EndpointNumber(0),
        videoStreamId: null,
      }),
    ).resolves.toBeUndefined();

    clearExpectedWarnings(
      'No injectable video codec available on negotiated transceivers',
      'Cannot inject video stream: missing dependency ffmpeg',
      'ffmpeg could not be resolved on this host',
    );
    const currentSessions = endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? [];
    expect(currentSessions[0].videoStreams).toEqual([videoStreamId]);
    expect(currentSessions[0].streamUsage).toBe(StreamUsage.LiveView);
  });

  it('should not touch a real peer connection for a session restored from persisted state without one', async () => {
    // currentSessions is a replicated attribute (persisted across restarts); the werift peer connection in `internal`
    // is not. Seed a session directly, bypassing solicitOffer/provideOffer, to simulate that post-restart state.
    const endpoint = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcOrphanSession' });
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();

    await endpoint.setAttribute(WebRtcTransportProvider, 'currentSessions', [
      {
        id: 0,
        peerNodeId: NodeId(100), // The peer used by invokeBehaviorCommand
        peerEndpointId: EndpointNumber(1),
        streamUsage: StreamUsage.LiveView,
        metadataEnabled: false,
        videoStreams: [0],
        audioStreams: undefined,
        fabricIndex: FabricIndex(1),
      },
    ]);

    await expect(endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideAnswer', { webRtcSessionId: 0, sdp: 'v=0 o=- answer' })).resolves.toBeUndefined();
    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideIceCandidates', {
        webRtcSessionId: 0,
        iceCandidates: [{ candidate: 'candidate:1 1 UDP 1 127.0.0.1 1 typ host', sdpMid: null, sdpmLineIndex: 0 }],
      }),
    ).resolves.toBeUndefined();
    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: 0, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup }),
    ).resolves.toBeUndefined();
  });

  it('should reject commands for a session of another fabric or another node with NotFound', async () => {
    const endpoint = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcForeignSession' });
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    endpoint.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    // invokeBehaviorCommand calls as node 100 on fabric 1: each session differs from the caller by one of the two only.
    const session = { peerEndpointId: EndpointNumber(1), streamUsage: StreamUsage.LiveView, metadataEnabled: false, videoStreams: [0], audioStreams: undefined };
    await endpoint.setAttribute(WebRtcTransportProvider, 'currentSessions', [
      { ...session, id: 0, peerNodeId: NodeId(100), fabricIndex: FabricIndex(2) },
      { ...session, id: 1, peerNodeId: NodeId(1), fabricIndex: FabricIndex(1) },
    ]);

    for (const webRtcSessionId of [0, 1]) {
      await expect(endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { webRtcSessionId, sdp: 'v=0 o=- offer' })).rejects.toMatchObject({
        code: Status.NotFound,
      });
      await expect(endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideAnswer', { webRtcSessionId, sdp: 'v=0 o=- answer' })).rejects.toMatchObject({
        code: Status.NotFound,
      });
      await expect(
        endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideIceCandidates', {
          webRtcSessionId,
          iceCandidates: [{ candidate: 'candidate:1 1 UDP 1 127.0.0.1 1 typ host', sdpMid: null, sdpmLineIndex: 0 }],
        }),
      ).rejects.toMatchObject({ code: Status.NotFound });
      await expect(
        endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup }),
      ).rejects.toMatchObject({ code: Status.NotFound });
    }
    expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')?.map(({ id }) => id)).toEqual([0, 1]);
  });

  describe('self-closed sessions', () => {
    type Hooks = { hooks: WeriftSessionHooks };

    async function solicitPeer(endpoint: Camera): Promise<{ webRtcSessionId: number; webRtcPeer: WeriftWebRtcSession }> {
      await allocateStreams(endpoint);
      await expect(
        endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
          streamUsage: StreamUsage.LiveView,
          originatingEndpointId: EndpointNumber(1),
          videoStreams: [0],
          audioStreams: [0],
        }),
      ).resolves.toBeUndefined();
      clearExpectedWarnings('No injectable video codec available on negotiated transceivers');
      const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
      const [webRtcSessionId, webRtcPeer] = [...(internal?.sessions.entries() ?? [])].at(-1) ?? [];
      if (webRtcSessionId === undefined || !webRtcPeer) throw new Error('no werift session was created');
      return { webRtcSessionId, webRtcPeer };
    }

    it('should release a session whose DTLS transport the peer closed without EndSession', async () => {
      const endpoint = new Camera('WebRtc Self Close', 'WEBRTC-SELF-CLOSE');
      expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
      const { webRtcSessionId, webRtcPeer } = await solicitPeer(endpoint);
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(1);
      const [dtlsTransport] = webRtcPeer.peerConnection.dtlsTransports;
      if (!dtlsTransport) throw new Error('no DTLS transport negotiated');
      (webRtcPeer as unknown as Hooks).hooks.dtlsCloseGraceMs = 25;

      (dtlsTransport as unknown as { setState(state: string): void }).setState('closed');

      // The peer connection is closed at once, but the session stays listed during the grace period.
      expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toHaveLength(1);
      await vi.waitFor(() => expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]));
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(0);
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')?.[0].referenceCount).toBe(0);
      const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
      expect(internal?.sessions.size).toBe(0);
      expect(loggerInfoSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          `MatterbridgeWebRtcTransportProviderServer: released self-closed webRTC session ${webRtcSessionId} (dtlsClosed, end reason ${WebRtcTransportDefinitions.WebRtcEndReason.UserHangup})`,
        ),
      );
      // The session is gone, so a late EndSession from the peer is answered with NOT_FOUND.
      await expect(
        endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup }),
      ).rejects.toThrow(`webRTC session ${webRtcSessionId} is not present in currentSessions`);
    });

    it('should let an EndSession sent right after the DTLS close end the session, without a second release', async () => {
      const endpoint = new Camera('WebRtc Self Close Race', 'WEBRTC-SELF-CLOSE-RACE');
      expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
      const { webRtcSessionId, webRtcPeer } = await solicitPeer(endpoint);
      const [dtlsTransport] = webRtcPeer.peerConnection.dtlsTransports;
      if (!dtlsTransport) throw new Error('no DTLS transport negotiated');
      const onSelfClose = vi.spyOn((webRtcPeer as unknown as Hooks).hooks, 'onSelfClose');
      (webRtcPeer as unknown as Hooks).hooks.dtlsCloseGraceMs = 25;

      // The controller closes its connection, then sends EndSession, as a controller that hangs up properly does.
      (dtlsTransport as unknown as { setState(state: string): void }).setState('closed');
      await expect(
        endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup }),
      ).resolves.toBeUndefined();

      expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]);
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(0);
      // Past the grace period: the cancelled notification never fires, so the session is not released a second time.
      await new Promise((resolve) => setTimeout(resolve, 75));
      expect(onSelfClose).not.toHaveBeenCalled();
      expect(loggerInfoSpy).not.toHaveBeenCalledWith(expect.stringContaining(`released self-closed webRTC session ${webRtcSessionId}`));
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(0);
    });

    it('should wait for a concurrent offer to commit before releasing a self-closed session', async () => {
      const endpoint = new Camera('WebRtc Concurrent Release', 'WEBRTC-CONCURRENT-RELEASE');
      expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
      const { webRtcSessionId, webRtcPeer } = await solicitPeer(endpoint);
      const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
      try {
        const second = await endpoint.act(async (agent) => {
          const provider = agent.get(MatterbridgeWebRtcTransportProviderServer);
          const offer = await provider.solicitOffer({
            streamUsage: StreamUsage.LiveView,
            originatingEndpointId: EndpointNumber(1),
            videoStreams: [0],
            audioStreams: [0],
          });
          // Both behavior locks are still held until this actor returns.
          (webRtcPeer.peerConnection.dtlsTransports[0] as unknown as { setState(state: string): void }).setState('failed');
          expect(internal?.sessions.get(webRtcSessionId)).toBe(webRtcPeer);
          return offer;
        });
        clearExpectedWarnings('No injectable video codec available on negotiated transceivers');
        await vi.waitFor(() => expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')?.map((session) => session.id)).toEqual([second.webRtcSessionId]));
        expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(1);
        expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')?.[0].referenceCount).toBe(1);
        expect([...(internal?.sessions.keys() ?? [])]).toEqual([second.webRtcSessionId]);
      } finally {
        await closeWebRtcSessions(endpoint);
      }
    });

    it.each(['EndSession', 'shutdown'])('should wait for a self-close when %s releases the other session', async (action) => {
      const endpoint = new Camera(`WebRtc Overlap ${action}`, `WEBRTC-OVERLAP-${action.toUpperCase()}`);
      expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
      const { webRtcPeer: first } = await solicitPeer(endpoint);
      const { webRtcSessionId: secondId } = await solicitPeer(endpoint);

      (first.peerConnection.dtlsTransports[0] as unknown as { setState(state: string): void }).setState('failed');
      if (action === 'shutdown') await closeWebRtcSessions(endpoint);
      else {
        await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', { webRtcSessionId: secondId, reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup });
      }

      expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]);
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(0);
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')?.[0].referenceCount).toBe(0);
      const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
      expect(internal?.sessions.size).toBe(0);
    });

    it.each([
      ['dtlsFailed', WebRtcTransportDefinitions.WebRtcEndReason.IceFailed],
      ['iceFailed', WebRtcTransportDefinitions.WebRtcEndReason.MediaTimeout],
      ['answerTimeout', WebRtcTransportDefinitions.WebRtcEndReason.InviteTimeout],
      ['connectTimeout', WebRtcTransportDefinitions.WebRtcEndReason.IceFailed],
    ] as const)('should release a session that closed itself with %s and map it to end reason %s', async (reason, endReason) => {
      const endpoint = new Camera(`WebRtc Self Close ${reason}`, `WEBRTC-SELF-CLOSE-${reason.toUpperCase()}`);
      expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
      const { webRtcSessionId, webRtcPeer } = await solicitPeer(endpoint);

      (webRtcPeer as unknown as Hooks).hooks.onSelfClose?.(webRtcPeer, reason);

      await vi.waitFor(() => expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]));
      expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(0);
      expect(loggerInfoSpy).toHaveBeenCalledWith(
        expect.stringContaining(`MatterbridgeWebRtcTransportProviderServer: released self-closed webRTC session ${webRtcSessionId} (${reason}, end reason ${endReason})`),
      );
      await webRtcPeer.close();
    });

    it('should ignore a self-close of a session already ended or no longer in currentSessions', async () => {
      const endpoint = new Camera('WebRtc Self Close Ended', 'WEBRTC-SELF-CLOSE-ENDED');
      expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
      const ended = await solicitPeer(endpoint);
      await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'endSession', {
        webRtcSessionId: ended.webRtcSessionId,
        reason: WebRtcTransportDefinitions.WebRtcEndReason.UserHangup,
      });
      const orphan = await solicitPeer(endpoint);
      const kept = await solicitPeer(endpoint);
      // Drops the orphan from currentSessions only, as if it had been removed without its werift session.
      await endpoint.setAttribute(
        WebRtcTransportProvider,
        'currentSessions',
        (endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions') ?? []).filter((session) => session.id !== orphan.webRtcSessionId),
      );
      loggerInfoSpy.mockClear();

      (ended.webRtcPeer as unknown as Hooks).hooks.onSelfClose?.(ended.webRtcPeer, 'dtlsClosed');
      (orphan.webRtcPeer as unknown as Hooks).hooks.onSelfClose?.(orphan.webRtcPeer, 'dtlsClosed');

      const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
      await vi.waitFor(() => expect(internal?.sessions.has(orphan.webRtcSessionId)).toBe(false));
      expect(internal?.sessions.get(kept.webRtcSessionId)).toBe(kept.webRtcPeer);
      expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')?.map((session) => session.id)).toEqual([kept.webRtcSessionId]);
      expect(loggerInfoSpy).not.toHaveBeenCalledWith(expect.stringContaining('released self-closed webRTC session'));

      await orphan.webRtcPeer.close();
      await closeWebRtcSessions(endpoint);
    });

    it('should log an error when a self-closed session cannot be released', async () => {
      const endpoint = new Camera('WebRtc Self Close Error', 'WEBRTC-SELF-CLOSE-ERROR');
      expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
      const { webRtcSessionId, webRtcPeer } = await solicitPeer(endpoint);
      const actSpy = vi.spyOn(endpoint, 'act').mockRejectedValueOnce(new Error('act failed')).mockRejectedValueOnce('act rejected');

      (webRtcPeer as unknown as Hooks).hooks.onSelfClose?.(webRtcPeer, 'dtlsClosed');
      (webRtcPeer as unknown as Hooks).hooks.onSelfClose?.(webRtcPeer, 'dtlsFailed');

      await vi.waitFor(() => {
        expect(loggerErrorSpy).toHaveBeenCalledWith(
          expect.stringContaining(`MatterbridgeWebRtcTransportProviderServer: failed to release self-closed webRTC session ${webRtcSessionId} (dtlsClosed): act failed`),
        );
        expect(loggerErrorSpy).toHaveBeenCalledWith(
          expect.stringContaining(`MatterbridgeWebRtcTransportProviderServer: failed to release self-closed webRTC session ${webRtcSessionId} (dtlsFailed): act rejected`),
        );
      });
      loggerErrorSpy.mockClear();
      actSpy.mockRestore();
      await closeWebRtcSessions(endpoint);
    });
  });

  it('should use the ICE servers and the ICE transport policy of solicitOffer and provideOffer', async () => {
    const endpoint = new Camera('WebRtc Ice Servers', 'WEBRTC-ICE-SERVERS');
    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    await allocateStreams(endpoint);
    const peer = new ClientNode({ owner: server, id: 'ice-requestor' });
    peer.construction.start();
    await peer.construction;
    const requestor = peer.endpoints.require(1);
    const commands = { offer: vi.fn(), answer: vi.fn(), iceCandidates: vi.fn(), end: vi.fn() };
    Object.assign(requestor.commands, { [WebRtcTransportRequestorClient.id]: commands });
    const lookup = vi.spyOn(server.peers, 'forAddress').mockResolvedValue(peer);
    const realSetTimeout = globalThis.setTimeout;
    const deferred: Array<() => void> = [];
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((callback: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) => {
      if (delay === 250 && typeof callback === 'function') {
        deferred.push(() => callback(...args));
        return { unref: () => {} } as unknown as ReturnType<typeof setTimeout>;
      }
      return realSetTimeout(callback, delay, ...args);
    }) as typeof setTimeout);
    // Without a credential the TURN server is skipped, so nothing is contacted.
    const fields = { audioStreams: [0], iceServers: [{ urls: ['turn:127.0.0.1:9'], username: 'user' }], iceTransportPolicy: 'relay' };
    try {
      await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', { ...fields, streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1) });
      await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', {
        ...fields,
        webRtcSessionId: null,
        originatingEndpointId: EndpointNumber(1),
        sdp: 'v=0 o=- offer',
      });
      const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
      const sessionsList = [...(internal?.sessions.values() ?? [])];
      const configurations = sessionsList.map((session) => session.peerConnection.getConfiguration());
      expect(configurations).toHaveLength(2);
      for (const configuration of configurations)
        expect(configuration).toMatchObject({ iceServers: [{ urls: ['turn:127.0.0.1:9'], username: 'user' }], iceTransportPolicy: 'relay' });
      for (const run of deferred.splice(0)) run();
      await vi.waitFor(() => {
        expect(commands.offer).toHaveBeenCalledTimes(1);
        expect(commands.answer).toHaveBeenCalledTimes(1);
      });
      expect(commands.offer).toHaveBeenCalledWith({
        webRtcSessionId: 0,
        sdp: sessionsList[0].peerConnection.localDescription?.sdp,
        iceServers: fields.iceServers,
        iceTransportPolicy: fields.iceTransportPolicy,
      });
    } finally {
      setTimeoutSpy.mockRestore();
      lookup.mockRestore();
      await peer.close();
      await closeWebRtcSessions(endpoint);
    }
  });

  describe('closeWebRtcSessions', () => {
    async function solicitSession(endpoint: MatterbridgeEndpoint): Promise<void> {
      await allocateStreams(endpoint);
      await expect(
        endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', {
          streamUsage: StreamUsage.LiveView,
          originatingEndpointId: EndpointNumber(1),
          videoStreams: [0],
          audioStreams: [0],
        }),
      ).resolves.toBeUndefined();
      clearExpectedWarnings('No injectable video codec available on negotiated transceivers');
    }

    it('should close only the sessions of the given device and release its stream reference counts', async () => {
      const first = new Camera('WebRtc Close First', 'WEBRTC-CLOSE-FIRST');
      const second = new Camera('WebRtc Close Second', 'WEBRTC-CLOSE-SECOND');
      expect(await addBridgedDevice(aggregator, first)).toBeTruthy();
      expect(await addBridgedDevice(aggregator, second)).toBeTruthy();
      await solicitSession(first);
      await solicitSession(first);
      await solicitSession(second);
      expect(first.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(2);

      const firstInternal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(first, 'webRtcTransportProvider');
      const firstPeers = [...(firstInternal?.sessions.values() ?? [])];
      expect(firstPeers).toHaveLength(2);
      const closeSpies = firstPeers.map((webRtcPeer) => vi.spyOn(webRtcPeer, 'close'));

      await closeWebRtcSessions(first);

      for (const closeSpy of closeSpies) expect(closeSpy).toHaveBeenCalledTimes(1);
      expect(firstInternal?.sessions.size).toBe(0);
      expect(first.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]);
      expect(first.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(0);
      expect(first.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')?.[0].referenceCount).toBe(0);
      expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.closeAllSessions: closed 2 webRTC session(s)'));

      // The other device keeps its session.
      const secondInternal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(second, 'webRtcTransportProvider');
      expect(secondInternal?.sessions.size).toBe(1);
      expect(second.getAttribute(WebRtcTransportProvider, 'currentSessions')).toHaveLength(1);

      await closeWebRtcSessions(second);
      expect(secondInternal?.sessions.size).toBe(0);
      expect(second.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]);
    });

    it('should close the sessions on the camera child endpoint of a composed device', async () => {
      const floodlight = new FloodlightCamera('WebRtc Close Floodlight', 'WEBRTC-CLOSE-FLOODLIGHT');
      expect(await addBridgedDevice(aggregator, floodlight)).toBeTruthy();
      const cameraChild = floodlight.getChildEndpoints().find((child) => child.behaviors.has(MatterbridgeWebRtcTransportProviderServer));
      expect(cameraChild).toBeDefined();
      // oxlint-disable-next-line typescript/no-non-null-assertion -- checked just above.
      await solicitSession(cameraChild!);
      // oxlint-disable-next-line typescript/no-non-null-assertion -- checked just above.
      expect(cameraChild!.getAttribute(WebRtcTransportProvider, 'currentSessions')).toHaveLength(1);

      await closeWebRtcSessions(floodlight);

      // oxlint-disable-next-line typescript/no-non-null-assertion -- checked just above.
      expect(cameraChild!.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]);
      expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('MatterbridgeWebRtcTransportProviderServer.closeAllSessions: closed 1 webRTC session(s)'));
    });

    it('should skip a device without the WebRtcTransportProvider cluster', async () => {
      const endpoint = new MatterbridgeEndpoint([camera], { id: 'WebRtcCloseNoProvider' });

      await expect(closeWebRtcSessions(endpoint)).resolves.toBeUndefined();

      expect(loggerInfoSpy).not.toHaveBeenCalledWith(expect.stringContaining('closeAllSessions'));
    });

    it('should log a session that fails to close and still close the others', async () => {
      const endpoint = new Camera('WebRtc Close Failure', 'WEBRTC-CLOSE-FAILURE');
      expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
      await solicitSession(endpoint);
      await solicitSession(endpoint);
      await solicitSession(endpoint);
      const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
      const [[errorId, errorPeer], [stringId, stringPeer], [, okPeer]] = [...(internal?.sessions.entries() ?? [])];
      const errorSpy = vi.spyOn(errorPeer, 'close').mockRejectedValueOnce(new Error('close failed'));
      const stringSpy = vi.spyOn(stringPeer, 'close').mockRejectedValueOnce('close rejected');
      const okSpy = vi.spyOn(okPeer, 'close');

      await closeWebRtcSessions(endpoint);

      expect(okSpy).toHaveBeenCalledTimes(1);
      expect(internal?.sessions.size).toBe(0);
      expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]);
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining(`closeAllSessions: failed to close webRTC session ${errorId}: close failed`));
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining(`closeAllSessions: failed to close webRTC session ${stringId}: close rejected`));
      loggerErrorSpy.mockClear();

      // The mocked closes skipped the real cleanup: close the two peer connections for real so the test leaks nothing.
      errorSpy.mockRestore();
      stringSpy.mockRestore();
      await errorPeer.close();
      await stringPeer.close();
    });
  });
});
