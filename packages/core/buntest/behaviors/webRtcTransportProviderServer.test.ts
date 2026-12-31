/**
 * @file packages/core/buntest/behaviors/webRtcTransportProviderServer.test.ts
 * @description This file contains the bun tests for webRtcTransportProviderServer.
 * @author Luca Liguori
 */

const NAME = 'WebRtcTransportProviderServerBehavior';
const MATTER_PORT = 6005;

import { afterEach, describe, expect, mock, spyOn, test, vi } from 'bun:test';
import { EventEmitter } from 'node:events';

import { ClientNode, Node } from '@matter/main';
import { WebRtcTransportRequestorClient } from '@matter/node/behaviors/web-rtc-transport-requestor';
import { CameraAvStreamManagement } from '@matter/types/clusters/camera-av-stream-management';
import { WebRtcTransportDefinitions } from '@matter/types/clusters/web-rtc-transport-definitions';
import { WebRtcTransportProvider } from '@matter/types/clusters/web-rtc-transport-provider';
import { StatusResponseError } from '@matter/types/common';
import { EndpointNumber, FabricIndex, NodeId } from '@matter/types/datatype';
import { Status, StreamUsage, ThreeLevelAuto } from '@matter/types/globals';
import { addBridgedDevice, aggregator, server } from '@matterbridge/test-utils/buntest/matter';
import { loggerDebugSpy, loggerErrorSpy, loggerFatalSpy, loggerInfoSpy, loggerNoticeSpy, loggerWarnSpy, setupTest } from '@matterbridge/test-utils/buntest/setup';
import { MediaStreamTrack, RTCIceCandidate, RTCPeerConnection, RtpHeader, RtpPacket } from 'werift';

import { createDefaultAudioCameraAvStreamManagementClusterServer, MatterbridgeCameraAvStreamManagementServer } from '../../src/behaviors/cameraAvStreamManagementServer.js';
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
import { advanceTimersByTimeAsync, useServerNode, waitFor } from '../bunUtils.js';
import { allocateStreams } from './cameraTestUtils.js';

await setupTest(NAME, false);

// Disable the default public STUN server (stun.l.google.com:19302) and reuse the process DTLS certificate so
// offers/answers finish in ~1ms instead of stalling on network I/O or 5s STUN timeouts.
const weriftModule = await import('werift');
class FastRTCPeerConnection extends weriftModule.RTCPeerConnection {
  constructor(config?: ConstructorParameters<typeof weriftModule.RTCPeerConnection>[0]) {
    super({ iceServers: [], iceUseDefaultStunServer: false, certificateScope: 'process', ...config });
  }
}
await mock.module('werift', () => ({ ...weriftModule, RTCPeerConnection: FastRTCPeerConnection }));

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
const ffmpegModule = await import('../../src/behaviors/ffmpeg.js');
const runFfmpeg = vi.fn(() => createFakeFfmpeg());
await mock.module('../../src/behaviors/ffmpeg.js', () => ({ ...ffmpegModule, hasFfmpeg: vi.fn(() => true), runFfmpeg }));

const AV = CameraAvStreamManagement;
const WEBRTC = WebRtcTransportProvider;
const NO_VIDEO_CODEC = 'No injectable video codec available on negotiated transceivers';
const hangup = WebRtcTransportDefinitions.WebRtcEndReason.UserHangup;
type SessionFields = { id: number; streamUsage: number; videoStreams?: number[]; audioStreams?: number[] };

/**
 * Checks that every logged warning is one of the expected ones, then clears them.
 *
 * @param {...string} expected - The expected warning fragments.
 * @returns {void}
 */
function clearExpectedWarnings(...expected: string[]): void {
  expect(loggerWarnSpy.mock.calls.filter(([message]) => !expected.some((fragment) => message.includes(fragment)))).toEqual([]);
  loggerWarnSpy.mockClear();
}

/**
 * Reads the CurrentSessions of an endpoint as plain values.
 *
 * @param {MatterbridgeEndpoint} endpoint - The endpoint.
 * @returns {SessionFields[]} The sessions.
 */
const sessions = (endpoint: MatterbridgeEndpoint): SessionFields[] =>
  JSON.parse(
    JSON.stringify(endpoint.getAttribute(WEBRTC, 'currentSessions') ?? [], (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value)),
  ) as SessionFields[];
const lastSession = (endpoint: MatterbridgeEndpoint): SessionFields => sessions(endpoint).toReversed()[0];
const referenceCount = (endpoint: MatterbridgeEndpoint, name: 'allocatedVideoStreams' | 'allocatedAudioStreams'): unknown =>
  (endpoint.getAttribute(AV, name)?.[0] as { referenceCount?: number } | undefined)?.referenceCount;
const solicit = async (endpoint: MatterbridgeEndpoint, fields: Record<string, unknown> = {}): Promise<unknown> =>
  endpoint.invokeBehaviorCommand(WEBRTC, 'solicitOffer', { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), ...fields } as never);
const provide = async (endpoint: MatterbridgeEndpoint, fields: Record<string, unknown> = {}): Promise<unknown> =>
  endpoint.invokeBehaviorCommand(WEBRTC, 'provideOffer', { webRtcSessionId: null, sdp: 'v=0 o=- offer', ...fields } as never);
const end = async (endpoint: MatterbridgeEndpoint, webRtcSessionId: number): Promise<unknown> =>
  endpoint.invokeBehaviorCommand(WEBRTC, 'endSession', { webRtcSessionId, reason: hangup });
const logged = (spy: typeof loggerInfoSpy, text: string): void => expect(spy).toHaveBeenCalledWith(expect.stringContaining(text));

/**
 * Creates and adds a bridged node with the WebRtcTransportProvider server and no WebRtcTransportRequestor client.
 *
 * @param {string} id - The endpoint id.
 * @param {boolean} [audio] - Also add an audio only camera AV stream management server and allocate audio stream 0.
 * @returns {Promise<MatterbridgeEndpoint>} The endpoint.
 */
async function addProviderOnly(id: string, audio = false): Promise<MatterbridgeEndpoint> {
  const endpoint = new MatterbridgeEndpoint([bridgedNode], { id });
  if (audio) {
    createDefaultAudioCameraAvStreamManagementClusterServer(endpoint, {
      maxContentBufferSize: 65_536,
      maxNetworkBandwidth: 128_000,
      supportedStreamUsages: [StreamUsage.LiveView],
      streamUsagePriorities: [StreamUsage.LiveView],
      microphoneCapabilities: { maxNumberOfChannels: 1, supportedCodecs: [AV.AudioCodec.Opus], supportedSampleRates: [48_000], supportedBitDepths: [16] },
    });
  }
  createDefaultWebRtcTransportProviderClusterServer(endpoint);
  endpoint.addRequiredClusterServers();
  expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();
  if (audio) await allocateStreams(endpoint);
  return endpoint;
}

/**
 * Creates and adds a camera, then allocates its streams.
 *
 * @param {string} name - The camera name, also used as serial number.
 * @param {Array<'video' | 'audio' | 'snapshot'>} [allocate] - The streams to allocate.
 * @returns {Promise<Camera>} The camera.
 */
async function addCamera(name: string, allocate: Array<'video' | 'audio' | 'snapshot'> = ['video', 'audio', 'snapshot']): Promise<Camera> {
  const endpoint = new Camera(name, name.toUpperCase().replaceAll(' ', '-'));
  expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();
  await allocateStreams(endpoint, allocate);
  return endpoint;
}

/**
 * Allocates a LiveView H264 video stream.
 *
 * @param {MatterbridgeEndpoint} endpoint - The camera endpoint.
 * @returns {Promise<number>} The id of the first allocated video stream.
 */
async function allocateVideo(endpoint: MatterbridgeEndpoint): Promise<number> {
  await endpoint.invokeBehaviorCommand(AV, 'videoStreamAllocate', {
    streamUsage: StreamUsage.LiveView,
    videoCodec: AV.VideoCodec.H264,
    minFrameRate: 15,
    maxFrameRate: 30,
    minResolution: { width: 640, height: 480 },
    maxResolution: { width: 1920, height: 1080 },
    minBitRate: 1_000_000,
    maxBitRate: 2_000_000,
    keyFrameInterval: 4000,
  });
  return (endpoint.getAttribute(AV, 'allocatedVideoStreams') ?? [])[0].videoStreamId;
}

describe('MatterbridgeWebRtcTransportProviderServer', () => {
  useServerNode(MATTER_PORT);
  let device: Camera;

  afterEach(() => {
    vi.useRealTimers();
    expect(loggerWarnSpy).not.toHaveBeenCalled();
    expect(loggerErrorSpy).not.toHaveBeenCalled();
    expect(loggerFatalSpy).not.toHaveBeenCalled();
  });

  test('should defer peer commands, trickle only gathered ICE candidates and report end failures', async () => {
    const endpoint = await addCamera('Peer Commands');
    const peer = new ClientNode({ owner: server, id: 'requestor' });
    peer.construction.start();
    await peer.construction;
    const requestor = peer.endpoints.require(1);
    const commands = { offer: vi.fn(), answer: vi.fn(), iceCandidates: vi.fn(), end: vi.fn() };
    // Keep matter.js endpoint and behavior resolution, replacing only the outbound commands.
    Object.assign(requestor.commands, { [WebRtcTransportRequestorClient.id]: commands });
    const lookup = spyOn(server.peers, 'forAddress').mockResolvedValue(peer);
    const realSetTimeout = globalThis.setTimeout;
    const deferred: Array<() => void> = [];
    const setTimeoutSpy = spyOn(globalThis, 'setTimeout').mockImplementation(((callback: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) => {
      if (delay === 250 && typeof callback === 'function') {
        deferred.push(() => callback(...args));
        return { unref: () => {} } as unknown as ReturnType<typeof setTimeout>;
      }
      return realSetTimeout(callback, delay, ...args);
    }) as typeof setTimeout);
    try {
      const fields = { originatingEndpointId: EndpointNumber(1), audioStreams: [0] };
      await solicit(endpoint, fields);
      expect(commands.offer).not.toHaveBeenCalled();
      await provide(endpoint, fields);
      expect(commands.answer).not.toHaveBeenCalled();
      const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
      const [offering, answering] = [...(internal?.sessions.values() ?? [])];
      const candidate = 'candidate:1 1 udp 1 192.0.2.1 5000 typ host';
      offering.peerConnection.onIceCandidate.execute(new RTCIceCandidate({ candidate }));
      expect(answering.localIceCandidates).toEqual([]);
      for (const webRtcSessionId of [0, 1]) {
        await endpoint.invokeBehaviorCommand(WEBRTC, 'provideIceCandidates', { webRtcSessionId, iceCandidates: [] });
      }
      expect(commands.iceCandidates).not.toHaveBeenCalled();
      // Fill the five available slots and force the sixth session to be evicted.
      for (let i = 2; i < 5; i++) await provide(endpoint, fields);
      await solicit(endpoint, fields);
      for (const run of deferred.splice(0)) run();
      await waitFor(() => commands.end.mock.calls.length === 1 && commands.iceCandidates.mock.calls.length === 1);
      expect(commands.offer).toHaveBeenCalledTimes(1);
      expect(commands.offer).toHaveBeenCalledWith({ webRtcSessionId: 0, sdp: offering.peerConnection.localDescription?.sdp });
      expect(commands.answer).toHaveBeenCalledWith({ webRtcSessionId: 1, sdp: answering.peerConnection.localDescription?.sdp });
      expect(commands.iceCandidates).toHaveBeenCalledTimes(1);
      expect(commands.iceCandidates).toHaveBeenCalledWith({ webRtcSessionId: 0, iceCandidates: offering.localIceCandidates });
      expect(commands.end).toHaveBeenCalledWith({ webRtcSessionId: 5, reason: WebRtcTransportDefinitions.WebRtcEndReason.OutOfResources });

      commands.end.mockRejectedValueOnce(new StatusResponseError('already ended', Status.NotFound)).mockRejectedValueOnce(new Error('end failed')).mockRejectedValueOnce('offline');
      await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softLivestreamPrivacyModeEnabled: true });
      await waitFor(() => {
        for (const run of deferred.splice(0)) run();
        return commands.end.mock.calls.length === 6 && loggerErrorSpy.mock.calls.length === 2;
      });
      expect(sessions(endpoint)).toEqual([]);
      expect(commands.end).toHaveBeenCalledWith({ webRtcSessionId: 0, reason: WebRtcTransportDefinitions.WebRtcEndReason.PrivacyMode });
      logged(loggerInfoSpy, 'End answered NOT_FOUND');
      logged(loggerErrorSpy, 'WebRtcTransportRequestor: end failed');
      logged(loggerErrorSpy, 'WebRtcTransportRequestor: offline');
      loggerErrorSpy.mockClear();
    } finally {
      setTimeoutSpy.mockRestore();
      lookup.mockRestore();
      await peer.close();
    }
  });

  test('should reject new offers before allocation when the requested usage is private', async () => {
    const endpoint = new Camera('Privacy', 'PRIVACY', { hardPrivacyModeOn: true });
    expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();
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
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softRecordingPrivacyModeEnabled: true });
    await check(StreamUsage.Recording);
    await check(StreamUsage.Analysis);
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softLivestreamPrivacyModeEnabled: true });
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

  test('should pause media for hard privacy and end only sessions affected by soft privacy', async () => {
    const endpoint = new Camera('Privacy Sessions', 'PRIVACY-SESSIONS', {
      hardPrivacyModeOn: false,
      supportedStreamUsages: [StreamUsage.LiveView, StreamUsage.Recording, StreamUsage.Analysis],
    });
    expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();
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
    await waitFor(() => videoSender.track === null);
    expect(audioSender.track).toBeNull();
    video.writeRtp(packet);
    audio.writeRtp(packet);
    expect(sendVideo).toHaveBeenCalledTimes(1);
    expect(sendAudio).toHaveBeenCalledTimes(1);
    expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toHaveLength(3);
    await endpoint.setAttribute(CameraAvStreamManagement, 'hardPrivacyModeOn', false);
    await waitFor(() => videoSender.track === video);
    expect(audioSender.track).toBe(audio);
    video.writeRtp(packet);
    audio.writeRtp(packet);
    expect(sendVideo).toHaveBeenCalledTimes(2);
    expect(sendAudio).toHaveBeenCalledTimes(2);
    sendVideo.mockRestore();
    sendAudio.mockRestore();
    await endpoint.setAttribute(CameraAvStreamManagement, 'hardPrivacyModeOn', true);
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softRecordingPrivacyModeEnabled: true });
    await waitFor(() => sessions(endpoint).length === 1);
    expect(recording.peerConnection.signalingState).toBe('closed');
    expect(analysis.peerConnection.signalingState).toBe('closed');
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedVideoStreams')?.[0].referenceCount).toBe(1);
    await endpoint.setAttribute(CameraAvStreamManagement, 'hardPrivacyModeOn', false);
    await waitFor(() => videoSender.track === video);
    expect(internal?.sessions.size).toBe(1);
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softLivestreamPrivacyModeEnabled: true });
    await waitFor(() => sessions(endpoint).length === 0);
    expect(internal?.sessions.size).toBe(0);
    expect(endpoint.getAttribute(CameraAvStreamManagement, 'allocatedAudioStreams')?.[0].referenceCount).toBe(0);
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softRecordingPrivacyModeEnabled: false, softLivestreamPrivacyModeEnabled: false });
  });

  test('should stop media and release references even if the private peer fails to close', async () => {
    const endpoint = await addCamera('Privacy Close');
    await solicit(endpoint, { videoStreams: [0] });
    clearExpectedWarnings(NO_VIDEO_CODEC);
    const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
    const [peer] = [...(internal?.sessions.values() ?? [])];
    const sender = peer.peerConnection.addTrack(new MediaStreamTrack({ kind: 'video' }));
    const close = spyOn(peer, 'close').mockRejectedValueOnce(new Error('close failed'));
    try {
      await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, { softLivestreamPrivacyModeEnabled: true });
      await waitFor(() => sessions(endpoint).length === 0);
      expect(sender.track).toBeNull();
      expect(referenceCount(endpoint, 'allocatedVideoStreams')).toBe(0);
      logged(loggerErrorSpy, 'failed to close private session 0');
      loggerErrorSpy.mockClear();
    } finally {
      close.mockRestore();
      await peer.close();
    }
  });

  test('an offer without stream fields is rejected and allocates nothing', async () => {
    device = new Camera('WebRtc Behavior', 'WEBRTC-BEHAVIOR', { maxConcurrentEncoders: 10, watermark: true, osd: true });
    expect(device.behaviors.has(MatterbridgeWebRtcTransportProviderServer)).toBeTruthy();
    expect(await addBridgedDevice(aggregator, device, 0, 0, 0, 0)).toBeTruthy();

    const message = 'requires at least one of videoStreams, audioStreams, videoStreamId or audioStreamId to be present';
    for (const allocated of [0, 1]) {
      await expect(solicit(device)).rejects.toThrow(`solicitOffer: ${message}`);
      await expect(provide(device)).rejects.toThrow(`provideOffer: ${message}`);
      expect(sessions(device)).toEqual([]);
      expect(device.getAttribute(AV, 'allocatedVideoStreams')).toHaveLength(allocated);
      expect(device.getAttribute(AV, 'allocatedAudioStreams')).toHaveLength(allocated);
      await allocateStreams(device);
    }
  });

  test('sessions are solicited and provided, track the stream reference counts, and end', async () => {
    // Session 0 holds the streams until it ends.
    await solicit(device, { videoStreams: [0], audioStreams: [0] });
    logged(loggerInfoSpy, 'MatterbridgeWebRtcTransportProviderServer.solicitOffer: solicited a WebRTC offer for session 0');
    expect(sessions(device)[0]).toMatchObject({ videoStreams: [0], audioStreams: [0] });
    clearExpectedWarnings(NO_VIDEO_CODEC);
    expect([referenceCount(device, 'allocatedVideoStreams'), referenceCount(device, 'allocatedAudioStreams')]).toEqual([1, 1]);
    await expect(device.invokeBehaviorCommand(AV, 'videoStreamDeallocate', { videoStreamId: 0 })).rejects.toThrow('video stream 0 is in use');
    await expect(device.invokeBehaviorCommand(AV, 'audioStreamDeallocate', { audioStreamId: 0 })).rejects.toThrow('audio stream 0 is in use');
    await end(device, 0);
    expect([referenceCount(device, 'allocatedVideoStreams'), referenceCount(device, 'allocatedAudioStreams')]).toEqual([0, 0]);

    // Sessions 1 and 2 are solicited and announced; 2 is ended.
    const emitted: string[] = [];
    device.subscribeCommand(WEBRTC, 'solicitOffer', (data) => emitted.push(data.command));
    device.subscribeCommand(WEBRTC, 'endSession', (data) => emitted.push(data.command));
    await solicit(device, { videoStreams: [0] });
    logged(loggerInfoSpy, 'solicited a WebRTC offer for session 1');
    expect(sessions(device)).toMatchObject([{ id: 1, streamUsage: StreamUsage.LiveView }]);
    clearExpectedWarnings(NO_VIDEO_CODEC);
    await solicit(device, { streamUsage: StreamUsage.Recording, audioStreams: [0] });
    logged(loggerInfoSpy, 'solicited a WebRTC offer for session 2');
    await end(device, 2);
    expect(sessions(device).map((session) => session.id)).toEqual([1]);
    expect(emitted).toEqual(['solicitOffer', 'solicitOffer', 'endSession']);

    // Session 3: a provided offer with both streams.
    await provide(device, { videoStreams: [0], audioStreams: [0] });
    logged(loggerInfoSpy, 'MatterbridgeWebRtcTransportProviderServer.provideOffer: received an SDP offer for session 3');
    expect(sessions(device)[1]).toMatchObject({ videoStreams: [0], audioStreams: [0] });
    expect([referenceCount(device, 'allocatedVideoStreams'), referenceCount(device, 'allocatedAudioStreams')]).toEqual([2, 1]);
    await end(device, 3);

    // Session 4 (kept), 5 with the default usage, 6 and 7 with the deprecated single stream ids.
    await provide(device, { streamUsage: StreamUsage.Recording, audioStreams: [0] });
    logged(loggerInfoSpy, 'received an SDP offer for session 4');
    expect(lastSession(device).id).toBe(4);
    await provide(device, { videoStreams: [0] });
    expect(lastSession(device)).toMatchObject({ id: 5, streamUsage: StreamUsage.LiveView });
    await end(device, 5);
    await provide(device, { videoStreamId: 0, audioStreamId: null });
    expect(lastSession(device)).toMatchObject({ id: 6, videoStreams: [0], audioStreams: [0] });
    await end(device, 6);
    await provide(device, { audioStreamId: 0 });
    expect(lastSession(device)).toMatchObject({ id: 7, audioStreams: [0] });
    await end(device, 7);
    expect(sessions(device)).toHaveLength(2);

    // A null deprecated videoStreamId selects the allocated stream and leaves audio out.
    await provide(device, { videoStreamId: null });
    expect(lastSession(device)).toMatchObject({ id: 8, videoStreams: [0] });
    expect(lastSession(device).audioStreams).toBeUndefined();
    await end(device, 8);
  });

  test('an existing session takes a new offer, an answer and ICE candidates; unknown sessions are rejected', async () => {
    await solicit(device, { videoStreams: [0] });
    clearExpectedWarnings(NO_VIDEO_CODEC);
    const existing = lastSession(device).id;
    await provide(device, { webRtcSessionId: existing, sdp: 'v=0 o=- re-offer' });
    logged(loggerInfoSpy, `MatterbridgeWebRtcTransportProviderServer.provideOffer: received an SDP offer for session ${existing}`);
    clearExpectedWarnings(NO_VIDEO_CODEC);
    // A peer requestor that cannot be resolved with a non-Error reason is logged.
    spyOn(Node, 'forEndpoint').mockImplementationOnce(() => {
      // oxlint-disable-next-line typescript/only-throw-error -- the non-Error reason is the case under test.
      throw 'boom';
    });
    await provide(device, { webRtcSessionId: existing, sdp: 'v=0 o=- re-offer' });
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringMatching(/could not resolve peer WebRtcTransportRequestor endpoint.*boom/));
    clearExpectedWarnings();
    await end(device, existing);
    await expect(provide(device, { webRtcSessionId: 99 })).rejects.toThrow('webRTC session 99 is not present in currentSessions');

    await device.invokeBehaviorCommand(WEBRTC, 'provideIceCandidates', {
      webRtcSessionId: 1,
      iceCandidates: [{ candidate: 'candidate:1 1 UDP 1 127.0.0.1 1 typ host', sdpMid: null, sdpmLineIndex: 0 }],
    });
    logged(loggerInfoSpy, 'MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: received 1 ICE candidate(s) for session 1');

    await solicit(device, { videoStreams: [0] });
    clearExpectedWarnings(NO_VIDEO_CODEC);
    const answered = lastSession(device).id;
    await device.invokeBehaviorCommand(WEBRTC, 'provideAnswer', { webRtcSessionId: answered, sdp: 'v=0 o=- answer' });
    logged(loggerInfoSpy, `MatterbridgeWebRtcTransportProviderServer.provideAnswer: received an SDP answer for session ${answered}`);
    await end(device, answered);

    for (const [command, request, message] of [
      [
        'provideAnswer',
        { webRtcSessionId: 99, sdp: 'v=0 o=- answer' },
        'MatterbridgeWebRtcTransportProviderServer.provideAnswer: webRTC session 99 is not present in currentSessions',
      ],
      [
        'provideIceCandidates',
        { webRtcSessionId: 99, iceCandidates: [] },
        'MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: webRTC session 99 is not present in currentSessions',
      ],
      ['endSession', { webRtcSessionId: 99, reason: hangup }, 'MatterbridgeWebRtcTransportProviderServer.endSession: webRTC session 99 is not present in currentSessions'],
    ] as const) {
      await expect(device.invokeBehaviorCommand(WEBRTC, command, request as never)).rejects.toThrow(message);
    }
  });

  test('ICE candidates are applied concurrently, an mDNS host is delegated to werift, failures and timeouts warn', async () => {
    const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(device, 'webRtcTransportProvider');
    const peer = internal?.sessions.get(1);
    if (!peer) throw new Error('session 1 has no peer connection');
    const provideCandidates = async (iceCandidates: { candidate: string; sdpMid: null; sdpmLineIndex: number | null }[]): Promise<unknown> =>
      device.invokeBehaviorCommand(WEBRTC, 'provideIceCandidates', { webRtcSessionId: 1, iceCandidates });
    const warned = (text: string): boolean => loggerWarnSpy.mock.calls.some(([message]) => message.includes(text));

    // An mDNS host candidate is passed to werift as is.
    const mdns = 'candidate:1 1 UDP 1 8f4f3af1-a0a0-4f2c-9276-c6b423a3d2fd.local 54321 typ host';
    const add = spyOn(peer, 'addIceCandidate').mockResolvedValueOnce();
    await provideCandidates([{ candidate: mdns, sdpMid: null, sdpmLineIndex: null }]);
    expect(add).toHaveBeenCalledWith(mdns, null, null);
    logged(loggerDebugSpy, 'MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: applying ICE candidate 1/1');
    add.mockRestore();

    // A failing candidate warns.
    const failing = spyOn(peer, 'addIceCandidate').mockRejectedValueOnce(new Error('addIceCandidate failed'));
    await provideCandidates([{ candidate: 'candidate:1 1 UDP 1 127.0.0.1 1 typ host', sdpMid: null, sdpmLineIndex: null }]);
    await waitFor(() => warned('MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: failed ICE candidate'));
    loggerWarnSpy.mockClear();
    failing.mockRestore();

    // A stuck candidate times out after 5 s without delaying its sibling.
    vi.useFakeTimers();
    const stuck = spyOn(peer, 'addIceCandidate')
      .mockImplementationOnce(async () => new Promise(() => {}))
      .mockResolvedValueOnce();
    const invocation = provideCandidates([
      { candidate: 'candidate:1 1 UDP 1 stuck-interface.local 1 typ host', sdpMid: null, sdpmLineIndex: 0 },
      { candidate: 'candidate:2 1 UDP 1 127.0.0.1 1 typ host', sdpMid: null, sdpmLineIndex: 1 },
    ]);
    await advanceTimersByTimeAsync(0);
    expect(stuck).toHaveBeenCalledTimes(2);
    logged(loggerDebugSpy, 'MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: applied ICE candidate 2/2');
    await advanceTimersByTimeAsync(5000, 10);
    await expect(invocation).resolves.toBeUndefined();
    expect(warned('MatterbridgeWebRtcTransportProviderServer.provideIceCandidates: failed ICE candidate 1/2')).toBe(true);
    expect(warned('timed out applying an ICE candidate after 5000ms')).toBe(true);
    loggerWarnSpy.mockClear();
    stuck.mockRestore();
    vi.useRealTimers();

    await end(device, 1);
    logged(loggerInfoSpy, 'MatterbridgeWebRtcTransportProviderServer.endSession: ended webRTC session 1');
    expect(sessions(device).map((session) => session.id)).toEqual([4]);
  });

  test('allocateWebRtcSessionId allocates, wraps, skips the active ids and reports exhaustion', () => {
    expect(allocateWebRtcSessionId(0, new Set())).toEqual({ webRtcSessionId: 0, nextCandidate: 1 });
    expect(allocateWebRtcSessionId(65534, new Set())).toEqual({ webRtcSessionId: 65534, nextCandidate: 0 });
    expect(allocateWebRtcSessionId(0, new Set([0]))).toEqual({ webRtcSessionId: 1, nextCandidate: 2 });
    expect(() => allocateWebRtcSessionId(0, new Set(Array.from({ length: 65535 }, (_, id) => id)))).toThrow('No WebRTC session identifier is available');
  });

  test('webcam capture uses the configured video resolution, and an unreachable requestor is logged', async () => {
    const originalOptions = device.stateOf(MatterbridgeWebRtcTransportProviderServer).weriftOfferOptions;
    await device.setStateOf(MatterbridgeWebRtcTransportProviderServer, {
      weriftOfferOptions: { ...originalOptions, videoSource: 'webcam', videoSourceDevice: 'test-webcam-device', videoResolution: '1280x720' },
    });
    try {
      await device.invokeBehaviorCommand(AV, 'videoStreamAllocate', {
        streamUsage: StreamUsage.LiveView,
        videoCodec: AV.VideoCodec.H264,
        minFrameRate: 15,
        maxFrameRate: 30,
        minResolution: { width: 640, height: 480 },
        maxResolution: { width: 1920, height: 1080 },
        minBitRate: 1_000_000,
        maxBitRate: 2_000_000,
        keyFrameInterval: 4000,
      });
      const { videoStreamId } = (device.getAttribute(AV, 'allocatedVideoStreams') ?? []).at(-1) as { videoStreamId: number };
      await solicit(device, { videoStreams: [videoStreamId] });
      logged(loggerDebugSpy, 'local webcam (test-webcam-device, 1280x720)');
      clearExpectedWarnings(NO_VIDEO_CODEC, 'Cannot inject video stream: missing dependency ffmpeg', 'ffmpeg could not be resolved on this host');
      await end(device, lastSession(device).id);
      await device.invokeBehaviorCommand(AV, 'videoStreamDeallocate', { videoStreamId });
    } finally {
      await device.setStateOf(MatterbridgeWebRtcTransportProviderServer, { weriftOfferOptions: originalOptions });
    }

    // No bound requestor: the offer is still solicited, the requestor is unreachable.
    await solicit(device, { videoStreams: [0] });
    logged(loggerInfoSpy, "MatterbridgeWebRtcTransportProviderServer.solicitOffer: could not reach the peer's WebRtcTransportRequestor");
    clearExpectedWarnings(NO_VIDEO_CODEC);
    await end(device, lastSession(device).id);
    loggerInfoSpy.mockClear();
    // No WebRtcTransportRequestor client at all, for a solicited and a provided offer.
    const solicitOnly = await addProviderOnly('WebRtcNoClientCluster', true);
    await solicit(solicitOnly, { audioStreams: [0] });
    logged(loggerInfoSpy, "MatterbridgeWebRtcTransportProviderServer.solicitOffer: could not reach the peer's WebRtcTransportRequestor");
    await end(solicitOnly, 0);
    const provideOnly = await addProviderOnly('WebRtcProvideOfferNoClientCluster', true);
    await provide(provideOnly, { audioStreams: [0] });
    logged(loggerInfoSpy, "MatterbridgeWebRtcTransportProviderServer.provideOffer: could not reach the peer's WebRtcTransportRequestor");
    await end(provideOnly, 0);
  });

  test.each([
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
    expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();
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

  test('rejects an incompatible persisted allocation without creating a session or taking a reference', async () => {
    const endpoint = new Camera('Unavailable Video Mode', 'UNAVAILABLE-VIDEO-MODE', {
      watermark: true,
      osd: true,
      rateDistortionTradeOffPoints: [
        { codec: AV.VideoCodec.H264, resolution: { width: 640, height: 480 }, minBitRate: 250_000 },
        { codec: AV.VideoCodec.Hevc, resolution: { width: 1280, height: 720 }, minBitRate: 500_000 },
      ],
    });
    expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();
    await allocateStreams(endpoint);
    const [stream] = endpoint.stateOf(MatterbridgeCameraAvStreamManagementServer).allocatedVideoStreams;
    await endpoint.setStateOf(MatterbridgeCameraAvStreamManagementServer, {
      allocatedVideoStreams: [{ ...stream, videoCodec: AV.VideoCodec.H264, minResolution: { width: 800, height: 600 } }],
    });
    await expect(
      endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'solicitOffer', { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), videoStreams: [0] }),
    ).rejects.toThrow(`MatterbridgeWebRtcTransportProviderServer: no supported resolution for allocated video stream 0 (endpoint ${endpoint.maybeId}.${endpoint.maybeNumber})`);
    expect(endpoint.getAttribute(WebRtcTransportProvider, 'currentSessions')).toEqual([]);
    expect(endpoint.stateOf(MatterbridgeCameraAvStreamManagementServer).allocatedVideoStreams[0].referenceCount).toBe(0);
  });

  test.each([
    [{ width: 1920, height: 1080 }, '1920x1080', 2_000_000],
    [{ width: 1280, height: 960 }, '1280x960', 2_000_000],
    [{ width: 1024, height: 768 }, '640x480', 2_000_000],
    [{ width: 640, height: 360 }, '640x360', 2_000_000],
    [{ width: 320, height: 240 }, '320x240', 2_000_000],
    [{ width: 1280, height: 960 }, '1280x720', 500_000],
  ] as const)(
    'webcam capture with videoResolution auto uses the largest supported resolution fitting the allocated stream maxResolution %o (%s)',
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
            videoCodec: AV.VideoCodec.H264,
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
        await solicit(device, { videoStreams: [videoStreamId] });
        logged(loggerDebugSpy, `local webcam (test-webcam-device, ${expected})`);
        const expectedBitrate = expected === '1920x1080' ? 1000 : Math.min(800, maxBitRate / 1000);
        expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`bitrateKbps=${expectedBitrate}`));
        clearExpectedWarnings(NO_VIDEO_CODEC, 'Cannot inject video stream: missing dependency ffmpeg', 'ffmpeg could not be resolved on this host');
        await end(device, lastSession(device).id);
      } finally {
        await device.setStateOf(MatterbridgeCameraAvStreamManagementServer, { allocatedVideoStreams: originalStreams });
        await device.setStateOf(MatterbridgeWebRtcTransportProviderServer, { weriftOfferOptions: originalOptions });
      }
    },
  );

  test('past MAX_CONCURRENT_SESSIONS solicitOffer evicts the newest session, provideOffer is ResourceExhausted', async () => {
    const solicited = await addProviderOnly('WebRtcCapacitySolicit', true);
    for (let i = 0; i < 6; i++) await solicit(solicited, { audioStreams: [0] });
    expect(sessions(solicited)).toHaveLength(5);
    logged(loggerNoticeSpy, 'session 5 exceeds MAX_CONCURRENT_SESSIONS (5); evicting with WebRtcEndReason.OutOfResources');

    const provided = await addProviderOnly('WebRtcCapacityProvide', true);
    for (let i = 0; i < 5; i++) await provide(provided, { audioStreams: [0] });
    await expect(provide(provided, { audioStreams: [0] })).rejects.toThrow('cannot sustain more than MAX_CONCURRENT_SESSIONS (5) concurrent webRTC sessions');
    expect(sessions(provided)).toHaveLength(5);
  });

  for (const Device of [AudioDoorbell, Intercom]) {
    test(`should select and release only audio for both offers on ${Device.name}`, async () => {
      const endpoint = new Device(Device.name, 'AUDIO-OFFERS');
      expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();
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

        // A released stream is allocated again with the next identifier.
        await endpoint.invokeBehaviorCommand(CameraAvStreamManagement, 'audioStreamDeallocate', { audioStreamId: 0 });
        await allocateStreams(endpoint);
        remote.addTransceiver('video', { direction: 'recvonly' });
        const mixed = await remote.createOffer();
        await endpoint.invokeBehaviorCommand(WebRtcTransportProvider, 'provideOffer', { ...offer, audioStreams: [1], sdp: mixed.sdp });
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

    test(`should enforce privacy and validate stream types on ${Device.name}`, async () => {
      const endpoint = new Device(Device.name, 'AUDIO-VALIDATION');
      expect(await addBridgedDevice(aggregator, endpoint, 0, 0, 0, 0)).toBeTruthy();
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

  test('without stream fields, stream management or a video capability, or with both stream forms, the offers are rejected', async () => {
    const NO_STREAM = 'requires at least one of videoStreams, audioStreams, videoStreamId or audioStreamId to be present';
    const CONFLICT = 'videoStreams/audioStreams and the deprecated videoStreamId/audioStreamId fields are mutually exclusive';
    const providerOnly = await addProviderOnly('WebRtcNoCameraAvStreamManagement');
    await expect(solicit(providerOnly)).rejects.toThrow(`solicitOffer: ${NO_STREAM}`);
    await expect(provide(providerOnly)).rejects.toThrow(`provideOffer: ${NO_STREAM}`);
    await expect(solicit(providerOnly, { videoStreamId: 0, videoStreams: [0] })).rejects.toThrow(CONFLICT);
    await expect(provide(providerOnly, { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), audioStreamId: 0, audioStreams: [0] })).rejects.toThrow(
      CONFLICT,
    );
    // With no CameraAvStreamManagement the empty streamUsagePriorities reject before the stream ids are resolved.
    for (const fields of [{ videoStreamId: null }, { audioStreamId: null }]) await expect(solicit(providerOnly, fields)).rejects.toThrow('is not present in streamUsagePriorities');

    const noCapability = new MatterbridgeEndpoint([bridgedNode], { id: 'WebRtcNoAssignableCapability' });
    noCapability.behaviors.require(MatterbridgeCameraAvStreamManagementServer.with(AV.Feature.Video, AV.Feature.Snapshot, AV.Feature.ImageControl), {
      maxContentBufferSize: 4_194_304,
      maxNetworkBandwidth: 10_000_000,
      supportedStreamUsages: [StreamUsage.LiveView],
      streamUsagePriorities: [StreamUsage.LiveView],
      maxConcurrentEncoders: 1,
      maxEncodedPixelRate: 1920 * 1080 * 30,
      videoSensorParams: { sensorWidth: 1920, sensorHeight: 1080, maxFps: 30 },
      minViewportResolution: { width: 640, height: 360 },
      rateDistortionTradeOffPoints: [],
      currentFrameRate: 30,
      viewport: { x1: 0, y1: 0, x2: 1920, y2: 1080 },
      snapshotCapabilities: [],
      allocatedSnapshotStreams: [],
      allocatedVideoStreams: [],
      hardPrivacyModeOn: false,
      statusLightEnabled: false,
      statusLightBrightness: ThreeLevelAuto.Auto,
      imageRotation: 0,
      imageFlipVertical: false,
      imageFlipHorizontal: false,
    });
    createDefaultWebRtcTransportProviderClusterServer(noCapability);
    noCapability.addRequiredClusterServers();
    expect(await addBridgedDevice(aggregator, noCapability, 0, 0, 0, 0)).toBeTruthy();
    await expect(solicit(noCapability, { videoStreams: [0] })).rejects.toThrow('no video stream is allocated (AllocatedVideoStreams is empty)');
    await expect(solicit(noCapability, { audioStreams: [0] })).rejects.toMatchObject({ code: Status.InvalidInState });
  });

  test('only a stream usage present in streamUsagePriorities is accepted', async () => {
    await expect(solicit(device, { streamUsage: StreamUsage.Analysis, videoStreams: [0] })).rejects.toThrow('stream usage 2 is not present in streamUsagePriorities');
    await solicit(device, { streamUsage: StreamUsage.Recording, videoStreams: [0] });
    clearExpectedWarnings(NO_VIDEO_CODEC);
    await end(device, lastSession(device).id);
  });

  test('an offer with only empty stream lists is rejected with ConstraintError', async () => {
    const lists = { videoStreams: [], audioStreams: [] };
    await expect(solicit(device, lists)).rejects.toMatchObject({ code: Status.ConstraintError });
    await expect(provide(device, lists)).rejects.toMatchObject({ code: Status.ConstraintError });
  });

  test('resolves the explicit video stream ids against the allocated streams', async () => {
    // Nothing allocated: the SmartThings shape (present ids, nothing ever allocated) and null ids are rejected.
    const empty = await addCamera('WebRtc Video Ids', []);
    for (const ids of [0, null])
      await expect(solicit(empty, { videoStreamId: ids, audioStreamId: ids })).rejects.toThrow('no video stream is allocated (AllocatedVideoStreams is empty)');
    await expect(provide(empty, { streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(0), videoStreamId: 0, audioStreamId: 0 })).rejects.toThrow(
      'no video stream is allocated (AllocatedVideoStreams is empty)',
    );

    // One allocated stream: a null id selects it, an unknown id and duplicates are rejected.
    const videoStreamId = await allocateVideo(empty);
    await solicit(empty, { videoStreamId: null });
    clearExpectedWarnings(NO_VIDEO_CODEC);
    expect(lastSession(empty).videoStreams).toEqual([videoStreamId]);
    expect(lastSession(empty).audioStreams).toBeUndefined();
    await expect(solicit(empty, { videoStreamId: videoStreamId + 1 })).rejects.toThrow(`video stream ${videoStreamId + 1} is not present in AllocatedVideoStreams`);
    await expect(solicit(empty, { videoStreams: [videoStreamId, videoStreamId] })).rejects.toThrow('duplicate video stream id in the request');

    // provideOffer without streamUsage defaults to LiveView.
    await provide(empty, { originatingEndpointId: EndpointNumber(0), videoStreamId: null });
    clearExpectedWarnings(NO_VIDEO_CODEC, 'Cannot inject video stream: missing dependency ffmpeg', 'ffmpeg could not be resolved on this host');
    expect(lastSession(empty)).toMatchObject({ videoStreams: [videoStreamId], streamUsage: StreamUsage.LiveView });
  });

  test('resolves the explicit audio stream ids against the allocated streams', async () => {
    const endpoint = await addCamera('WebRtc Audio Ids', ['video', 'snapshot']);
    await expect(solicit(endpoint, { audioStreamId: null })).rejects.toThrow('no audio stream is allocated (AllocatedAudioStreams is empty)');

    await endpoint.invokeBehaviorCommand(AV, 'audioStreamAllocate', {
      streamUsage: StreamUsage.LiveView,
      audioCodec: AV.AudioCodec.Opus,
      channelCount: 1,
      sampleRate: 48000,
      bitRate: 32_000,
      bitDepth: 16,
    });
    const { audioStreamId } = (endpoint.getAttribute(AV, 'allocatedAudioStreams') ?? [])[0];
    // A null id selects the allocated stream, an explicit id and an explicit list match it.
    for (const fields of [{ audioStreamId: null }, { audioStreamId }, { audioStreams: [audioStreamId] }]) {
      await solicit(endpoint, fields);
      clearExpectedWarnings(NO_VIDEO_CODEC);
      expect(lastSession(endpoint).audioStreams).toEqual([audioStreamId]);
      if ('audioStreamId' in fields && fields.audioStreamId === null) expect(lastSession(endpoint).videoStreams).toBeUndefined();
      await end(endpoint, lastSession(endpoint).id);
    }
  });

  test('a session restored from persisted state without a peer connection is answered and ended safely', async () => {
    // currentSessions is persisted across restarts, the werift peer connection in `internal` is not: seed the session directly.
    const endpoint = await addProviderOnly('WebRtcOrphanSession');
    await endpoint.setAttribute(WEBRTC, 'currentSessions', [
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
    await endpoint.invokeBehaviorCommand(WEBRTC, 'provideAnswer', { webRtcSessionId: 0, sdp: 'v=0 o=- answer' });
    await endpoint.invokeBehaviorCommand(WEBRTC, 'provideIceCandidates', {
      webRtcSessionId: 0,
      iceCandidates: [{ candidate: 'candidate:1 1 UDP 1 127.0.0.1 1 typ host', sdpMid: null, sdpmLineIndex: 0 }],
    });
    await end(endpoint, 0);
    expect(sessions(endpoint)).toEqual([]);
  });

  test('commands for a session of another fabric or another node are rejected with NotFound', async () => {
    const endpoint = await addProviderOnly('WebRtcForeignSession');
    // invokeBehaviorCommand calls as node 100 on fabric 1: each session differs from the caller by one of the two only.
    const session = { peerEndpointId: EndpointNumber(1), streamUsage: StreamUsage.LiveView, metadataEnabled: false, videoStreams: [0], audioStreams: undefined };
    await endpoint.setAttribute(WEBRTC, 'currentSessions', [
      { ...session, id: 0, peerNodeId: NodeId(100), fabricIndex: FabricIndex(2) },
      { ...session, id: 1, peerNodeId: NodeId(1), fabricIndex: FabricIndex(1) },
    ]);

    for (const webRtcSessionId of [0, 1]) {
      await expect(endpoint.invokeBehaviorCommand(WEBRTC, 'provideOffer', { webRtcSessionId, sdp: 'v=0 o=- offer' })).rejects.toMatchObject({ code: Status.NotFound });
      await expect(endpoint.invokeBehaviorCommand(WEBRTC, 'provideAnswer', { webRtcSessionId, sdp: 'v=0 o=- answer' })).rejects.toMatchObject({ code: Status.NotFound });
      await expect(
        endpoint.invokeBehaviorCommand(WEBRTC, 'provideIceCandidates', {
          webRtcSessionId,
          iceCandidates: [{ candidate: 'candidate:1 1 UDP 1 127.0.0.1 1 typ host', sdpMid: null, sdpmLineIndex: 0 }],
        }),
      ).rejects.toMatchObject({ code: Status.NotFound });
      await expect(endpoint.invokeBehaviorCommand(WEBRTC, 'endSession', { webRtcSessionId, reason: hangup })).rejects.toMatchObject({ code: Status.NotFound });
    }
    expect(sessions(endpoint).map(({ id }) => id)).toEqual([0, 1]);
  });

  describe('self-closed sessions', () => {
    type Hooks = { hooks: WeriftSessionHooks };
    const internalOf = async (endpoint: MatterbridgeEndpoint): Promise<MatterbridgeWebRtcTransportProviderServer.Internal | undefined> =>
      internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
    const solicitPeer = async (endpoint: MatterbridgeEndpoint): Promise<[number, WeriftWebRtcSession]> => {
      await solicit(endpoint, { videoStreams: [0], audioStreams: [0] });
      clearExpectedWarnings(NO_VIDEO_CODEC);
      const entry = [...((await internalOf(endpoint))?.sessions.entries() ?? [])].at(-1);
      if (!entry) throw new Error('no werift session was created');
      return entry;
    };

    test('a DTLS transport closed by the peer releases the session, its stream references and its werift session', async () => {
      const endpoint = await addCamera('WebRtc Self Close');
      const [webRtcSessionId, webRtcPeer] = await solicitPeer(endpoint);
      expect(referenceCount(endpoint, 'allocatedVideoStreams')).toBe(1);
      const [dtlsTransport] = webRtcPeer.peerConnection.dtlsTransports;
      (webRtcPeer as unknown as Hooks).hooks.dtlsCloseGraceMs = 25;
      (dtlsTransport as unknown as { setState(state: string): void }).setState('closed');

      // Closed at once, but still listed during the grace period.
      expect(sessions(endpoint)).toHaveLength(1);
      await waitFor(() => sessions(endpoint).length === 0);
      expect([referenceCount(endpoint, 'allocatedVideoStreams'), referenceCount(endpoint, 'allocatedAudioStreams')]).toEqual([0, 0]);
      expect((await internalOf(endpoint))?.sessions.size).toBe(0);
      logged(loggerInfoSpy, `released self-closed webRTC session ${webRtcSessionId} (dtlsClosed, end reason ${hangup})`);
      await expect(end(endpoint, webRtcSessionId)).rejects.toThrow(`webRTC session ${webRtcSessionId} is not present in currentSessions`);
    });

    test('an EndSession sent right after the DTLS close ends the session without a second release', async () => {
      const endpoint = await addCamera('WebRtc Self Close Race');
      const [webRtcSessionId, webRtcPeer] = await solicitPeer(endpoint);
      const [dtlsTransport] = webRtcPeer.peerConnection.dtlsTransports;
      const onSelfClose = spyOn((webRtcPeer as unknown as Hooks).hooks, 'onSelfClose');
      (webRtcPeer as unknown as Hooks).hooks.dtlsCloseGraceMs = 25;
      (dtlsTransport as unknown as { setState(state: string): void }).setState('closed');
      await end(endpoint, webRtcSessionId);
      expect([sessions(endpoint).length, referenceCount(endpoint, 'allocatedVideoStreams')]).toEqual([0, 0]);
      await new Promise((resolve) => setTimeout(resolve, 75));
      expect(onSelfClose).not.toHaveBeenCalled();
      expect(loggerInfoSpy).not.toHaveBeenCalledWith(expect.stringContaining(`released self-closed webRTC session ${webRtcSessionId}`));
      expect(referenceCount(endpoint, 'allocatedVideoStreams')).toBe(0);
    });

    test('should wait for a concurrent offer to commit before releasing a self-closed session', async () => {
      const endpoint = await addCamera('WebRtc Concurrent Release');
      const [webRtcSessionId, webRtcPeer] = await solicitPeer(endpoint);
      const internal = await internalOf(endpoint);
      try {
        const second = await endpoint.act(async (agent) => {
          const provider = agent.get(MatterbridgeWebRtcTransportProviderServer);
          const offer = await provider.solicitOffer({ streamUsage: StreamUsage.LiveView, originatingEndpointId: EndpointNumber(1), videoStreams: [0], audioStreams: [0] });
          // Both behavior locks are still held until this actor returns.
          (webRtcPeer.peerConnection.dtlsTransports[0] as unknown as { setState(state: string): void }).setState('failed');
          expect(internal?.sessions.get(webRtcSessionId)).toBe(webRtcPeer);
          return offer;
        });
        clearExpectedWarnings(NO_VIDEO_CODEC);
        await waitFor(() => sessions(endpoint).length === 1);
        expect(sessions(endpoint).map((session) => session.id)).toEqual([second.webRtcSessionId]);
        expect([referenceCount(endpoint, 'allocatedVideoStreams'), referenceCount(endpoint, 'allocatedAudioStreams')]).toEqual([1, 1]);
        expect([...(internal?.sessions.keys() ?? [])]).toEqual([second.webRtcSessionId]);
      } finally {
        await closeWebRtcSessions(endpoint);
      }
    });

    test.each(['EndSession', 'shutdown'])('should wait for a self-close when %s releases the other session', async (action) => {
      const endpoint = await addCamera(`WebRtc Overlap ${action}`);
      const [, first] = await solicitPeer(endpoint);
      const [secondId] = await solicitPeer(endpoint);

      (first.peerConnection.dtlsTransports[0] as unknown as { setState(state: string): void }).setState('failed');
      if (action === 'shutdown') await closeWebRtcSessions(endpoint);
      else {
        await endpoint.invokeBehaviorCommand(WEBRTC, 'endSession', { webRtcSessionId: secondId, reason: hangup });
      }

      expect(sessions(endpoint)).toEqual([]);
      expect([referenceCount(endpoint, 'allocatedVideoStreams'), referenceCount(endpoint, 'allocatedAudioStreams')]).toEqual([0, 0]);
      expect((await internalOf(endpoint))?.sessions.size).toBe(0);
    });

    test.each([
      ['dtlsFailed', WebRtcTransportDefinitions.WebRtcEndReason.IceFailed],
      ['iceFailed', WebRtcTransportDefinitions.WebRtcEndReason.MediaTimeout],
      ['answerTimeout', WebRtcTransportDefinitions.WebRtcEndReason.InviteTimeout],
      ['connectTimeout', WebRtcTransportDefinitions.WebRtcEndReason.IceFailed],
    ] as const)('a session closed with %s is released with end reason %d', async (reason, endReason) => {
      const endpoint = await addCamera(`WebRtc Self Close ${reason}`);
      const [webRtcSessionId, webRtcPeer] = await solicitPeer(endpoint);
      (webRtcPeer as unknown as Hooks).hooks.onSelfClose?.(webRtcPeer, reason);
      await waitFor(() => sessions(endpoint).length === 0);
      expect(referenceCount(endpoint, 'allocatedVideoStreams')).toBe(0);
      logged(loggerInfoSpy, `released self-closed webRTC session ${webRtcSessionId} (${reason}, end reason ${endReason})`);
      await webRtcPeer.close();
    });

    test('a self-close of an ended or orphan session is ignored, and a failed release is logged', async () => {
      const endpoint = await addCamera('WebRtc Self Close Ignored');
      const [endedId, ended] = await solicitPeer(endpoint);
      await end(endpoint, endedId);
      const [orphanId, orphan] = await solicitPeer(endpoint);
      const [keptId, kept] = await solicitPeer(endpoint);
      await endpoint.setAttribute(
        WEBRTC,
        'currentSessions',
        (endpoint.getAttribute(WEBRTC, 'currentSessions') ?? []).filter((session) => session.id !== orphanId),
      );
      loggerInfoSpy.mockClear();
      (ended as unknown as Hooks).hooks.onSelfClose?.(ended, 'dtlsClosed');
      (orphan as unknown as Hooks).hooks.onSelfClose?.(orphan, 'dtlsClosed');
      const internal = await internalOf(endpoint);
      await waitFor(() => internal?.sessions.has(orphanId) === false);
      expect(internal?.sessions.get(keptId)).toBe(kept);
      expect(sessions(endpoint).map((session) => session.id)).toEqual([keptId]);
      expect(loggerInfoSpy).not.toHaveBeenCalledWith(expect.stringContaining('released self-closed webRTC session'));
      await orphan.close();

      const act = spyOn(endpoint, 'act')
        .mockRejectedValueOnce(new Error('act failed') as never)
        .mockRejectedValueOnce('act rejected' as never);
      (kept as unknown as Hooks).hooks.onSelfClose?.(kept, 'dtlsClosed');
      (kept as unknown as Hooks).hooks.onSelfClose?.(kept, 'dtlsFailed');
      await waitFor(() => loggerErrorSpy.mock.calls.length === 2);
      logged(loggerErrorSpy, `failed to release self-closed webRTC session ${keptId} (dtlsClosed): act failed`);
      logged(loggerErrorSpy, `failed to release self-closed webRTC session ${keptId} (dtlsFailed): act rejected`);
      loggerErrorSpy.mockClear();
      act.mockRestore();
      await closeWebRtcSessions(endpoint);
    });
  });

  test('uses the ICE servers and the ICE transport policy of solicitOffer and provideOffer', async () => {
    const endpoint = await addCamera('WebRtc Ice Servers');
    const peer = new ClientNode({ owner: server, id: 'ice-requestor' });
    peer.construction.start();
    await peer.construction;
    const requestor = peer.endpoints.require(1);
    const commands = { offer: vi.fn(), answer: vi.fn(), iceCandidates: vi.fn(), end: vi.fn() };
    Object.assign(requestor.commands, { [WebRtcTransportRequestorClient.id]: commands });
    const lookup = spyOn(server.peers, 'forAddress').mockResolvedValue(peer);
    const realSetTimeout = globalThis.setTimeout;
    const deferred: Array<() => void> = [];
    const setTimeoutSpy = spyOn(globalThis, 'setTimeout').mockImplementation(((callback: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) => {
      if (delay === 250 && typeof callback === 'function') {
        deferred.push(() => callback(...args));
        return { unref: () => {} } as unknown as ReturnType<typeof setTimeout>;
      }
      return realSetTimeout(callback, delay, ...args);
    }) as typeof setTimeout);
    // Without a credential the TURN server is skipped, so nothing is contacted.
    const fields = { audioStreams: [0], iceServers: [{ urls: ['turn:127.0.0.1:9'], username: 'user' }], iceTransportPolicy: 'relay' };
    try {
      await solicit(endpoint, fields);
      await provide(endpoint, { ...fields, originatingEndpointId: EndpointNumber(1) });
      const internal = await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider');
      const sessionsList = [...(internal?.sessions.values() ?? [])];
      const configurations = sessionsList.map((session) => session.peerConnection.getConfiguration());
      expect(configurations).toHaveLength(2);
      for (const configuration of configurations)
        expect(configuration).toMatchObject({ iceServers: [{ urls: ['turn:127.0.0.1:9'], username: 'user' }], iceTransportPolicy: 'relay' });
      for (const run of deferred.splice(0)) run();
      await waitFor(() => commands.offer.mock.calls.length === 1 && commands.answer.mock.calls.length === 1);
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
    /**
     * Solicits one session with a video and an audio stream.
     *
     * @param {MatterbridgeEndpoint} endpoint - The camera endpoint.
     * @returns {Promise<void>} Resolves once the session exists.
     */
    async function solicitSession(endpoint: MatterbridgeEndpoint): Promise<void> {
      await solicit(endpoint, { videoStreams: [0], audioStreams: [0] });
      clearExpectedWarnings(NO_VIDEO_CODEC);
    }
    const peersOf = async (endpoint: MatterbridgeEndpoint): Promise<MatterbridgeWebRtcTransportProviderServer.Internal['sessions'] | undefined> =>
      (await internalFor<MatterbridgeWebRtcTransportProviderServer.Internal>(endpoint, 'webRtcTransportProvider'))?.sessions;

    test('closes only the sessions of the given device and releases its stream reference counts', async () => {
      const first = await addCamera('WebRtc Close First');
      const second = await addCamera('WebRtc Close Second');
      await solicitSession(first);
      await solicitSession(first);
      await solicitSession(second);
      expect(referenceCount(first, 'allocatedVideoStreams')).toBe(2);
      const firstPeers = await peersOf(first);
      const closeSpies = [...(firstPeers?.values() ?? [])].map((webRtcPeer) => spyOn(webRtcPeer, 'close'));
      expect(closeSpies).toHaveLength(2);

      await closeWebRtcSessions(first);
      for (const closeSpy of closeSpies) expect(closeSpy).toHaveBeenCalledTimes(1);
      expect(firstPeers?.size).toBe(0);
      expect(sessions(first)).toEqual([]);
      expect([referenceCount(first, 'allocatedVideoStreams'), referenceCount(first, 'allocatedAudioStreams')]).toEqual([0, 0]);
      logged(loggerInfoSpy, 'MatterbridgeWebRtcTransportProviderServer.closeAllSessions: closed 2 webRTC session(s)');

      // The other device keeps its session until it is closed in turn.
      const secondPeers = await peersOf(second);
      expect([secondPeers?.size, sessions(second).length]).toEqual([1, 1]);
      await closeWebRtcSessions(second);
      expect([secondPeers?.size, sessions(second).length]).toEqual([0, 0]);
    });

    test('skips a device without the provider and closes the camera child endpoint of a composed device', async () => {
      await expect(closeWebRtcSessions(new MatterbridgeEndpoint([camera], { id: 'WebRtcCloseNoProvider' }))).resolves.toBeUndefined();
      expect(loggerInfoSpy).not.toHaveBeenCalledWith(expect.stringContaining('closeAllSessions'));

      const floodlight = new FloodlightCamera('WebRtc Close Floodlight', 'WEBRTC-CLOSE-FLOODLIGHT');
      expect(await addBridgedDevice(aggregator, floodlight, 0, 0, 0, 0)).toBeTruthy();
      const cameraChild = floodlight.getChildEndpoints().find((child) => child.behaviors.has(MatterbridgeWebRtcTransportProviderServer));
      if (!cameraChild) throw new Error('the floodlight has no camera child endpoint');
      await allocateStreams(cameraChild);
      await solicitSession(cameraChild);
      expect(sessions(cameraChild)).toHaveLength(1);
      await closeWebRtcSessions(floodlight);
      expect(sessions(cameraChild)).toEqual([]);
      logged(loggerInfoSpy, 'MatterbridgeWebRtcTransportProviderServer.closeAllSessions: closed 1 webRTC session(s)');
    });

    test('logs a session that fails to close and still closes the others', async () => {
      const endpoint = await addCamera('WebRtc Close Failure');
      for (let i = 0; i < 3; i++) await solicitSession(endpoint);
      const peers = await peersOf(endpoint);
      const [[errorId, errorPeer], [stringId, stringPeer], [, okPeer]] = [...(peers?.entries() ?? [])];
      const errorSpy = spyOn(errorPeer, 'close').mockRejectedValueOnce(new Error('close failed'));
      const stringSpy = spyOn(stringPeer, 'close').mockRejectedValueOnce('close rejected');
      const okSpy = spyOn(okPeer, 'close');

      await closeWebRtcSessions(endpoint);
      expect(okSpy).toHaveBeenCalledTimes(1);
      expect(peers?.size).toBe(0);
      expect(sessions(endpoint)).toEqual([]);
      logged(loggerErrorSpy, `closeAllSessions: failed to close webRTC session ${errorId}: close failed`);
      logged(loggerErrorSpy, `closeAllSessions: failed to close webRTC session ${stringId}: close rejected`);
      loggerErrorSpy.mockClear();

      // The mocked closes skipped the real cleanup: close the two peer connections for real so the test leaks nothing.
      errorSpy.mockRestore();
      stringSpy.mockRestore();
      await errorPeer.close();
      await stringPeer.close();
    });
  });
});
