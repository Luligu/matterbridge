/**
 * @file packages/core/vitest/behaviors/weriftSession.test.ts
 * @description This file contains the tests for the WeriftWebRtcSession class.
 * @author Luca Liguori
 */

// Tests mock werift's RTCPeerConnection to skip the default public STUN server (stun.l.google.com:19302) and reuse the
// process DTLS certificate so offers/answers finish in ~1ms instead of stalling on network I/O or 5s STUN timeouts.

const NAME = 'WeriftSession';

import { ChildProcess } from 'node:child_process';
import { createSocket } from 'node:dgram';
import { EventEmitter } from 'node:events';

import { loggerDebugSpy, loggerErrorSpy, loggerInfoSpy, loggerWarnSpy, setupTest } from '@matterbridge/test-utils/vitest/setup';
import { getFreePortRange } from '@matterbridge/utils/port';
import { Candidate, CandidatePair, classes, Message, methods, parseMessage, RTCPeerConnection, RTCRtpCodecParameters, StunProtocol, useH264, usePCMU } from 'werift';
import { navigator } from 'werift/nonstandard';

import { hasFfmpeg, runFfmpeg } from '../../src/behaviors/ffmpeg.js';
import { type WeriftOfferOptions, WeriftWebRtcSession } from '../../src/behaviors/weriftSession.js';

vi.mock('werift', async (importOriginal) => {
  const actual = await importOriginal<typeof import('werift')>();
  class FastRTCPeerConnection extends actual.RTCPeerConnection {
    constructor(config?: ConstructorParameters<typeof actual.RTCPeerConnection>[0]) {
      super({ iceServers: [], iceUseDefaultStunServer: false, certificateScope: 'process', ...config });
    }
  }
  return { ...actual, RTCPeerConnection: FastRTCPeerConnection };
});

vi.mock('../../src/behaviors/ffmpeg.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/behaviors/ffmpeg.js')>();
  return { ...actual, hasFfmpeg: vi.fn(actual.hasFfmpeg), runFfmpeg: vi.fn(actual.runFfmpeg) };
});

// Setup the test environment
await setupTest(NAME, false);

// The dev container exports MATTERBRIDGE_ICE_PORT_RANGE / MATTERBRIDGE_ICE_HOST_ADDRESSES for manual WebRTC testing. Unset
// them here so every session in this file starts from werift's defaults (the ICE override tests stub them explicitly, and
// vi.unstubAllEnvs() then restores this unset state), and so parallel workers don't all fight over the same 11-port range.
delete process.env.MATTERBRIDGE_ICE_PORT_RANGE;
delete process.env.MATTERBRIDGE_ICE_HOST_ADDRESSES;

const realHasFfmpeg = await vi.importActual<typeof import('../../src/behaviors/ffmpeg.js')>('../../src/behaviors/ffmpeg.js').then((m) => m.hasFfmpeg);

let nextFakePid = 10_000;

/**
 * Creates an in-memory fake ffmpeg process so injection lifecycle tests avoid spawning real OS processes.
 *
 * @returns {ChildProcess & { stderr: EventEmitter }} A fake ChildProcess with an EventEmitter stderr pipe.
 */
function createFakeFfmpeg(): ChildProcess & { stderr: EventEmitter } {
  const stderr = new EventEmitter();
  const proc = Object.assign(new EventEmitter(), {
    pid: nextFakePid++,
    killed: false,
    stderr,
    kill(signal?: NodeJS.Signals | number): boolean {
      if (!proc.killed) {
        proc.killed = true;
        // Emit asynchronously like a real OS signal so session.close() clears its generator reference first.
        queueMicrotask(() => proc.emit('exit', null, typeof signal === 'string' ? signal : 'SIGTERM'));
      }
      return true;
    },
  });
  return proc as unknown as ChildProcess & { stderr: EventEmitter };
}

/**
 * Makes `runFfmpeg` return an in-memory fake process instead of spawning ffmpeg, so injection lifecycle (attach,
 * kill-on-close) can be exercised without a real ffmpeg dependency.
 */
function mockResolvableFfmpeg(): void {
  vi.mocked(hasFfmpeg).mockReturnValue(true);
  vi.mocked(runFfmpeg).mockImplementation(() => createFakeFfmpeg());
}

/**
 * Creates a real SDP offer from a throwaway remote peer connection, to feed into a WeriftWebRtcSession under test as
 * if it came from a real remote peer over the WebRtcTransportProvider cluster.
 *
 * @returns {Promise<string>} A real SDP offer with a single sendonly video transceiver.
 */
async function createRemoteOfferSdp(): Promise<string> {
  const remote = new RTCPeerConnection();
  remote.addTransceiver('video', { direction: 'sendonly' });
  const offer = await remote.createOffer();
  await remote.setLocalDescription(offer);
  const sdp = remote.localDescription?.sdp ?? offer.sdp;
  await remote.close();
  return sdp;
}

/**
 * Creates a real SDP offer from a throwaway remote peer connection, to feed into a WeriftWebRtcSession under test as
 * if it came from a real remote peer over the WebRtcTransportProvider cluster.
 *
 * @returns {Promise<string>} A real SDP offer with a single sendonly audio transceiver.
 */
async function createRemoteAudioOfferSdp(): Promise<string> {
  const remote = new RTCPeerConnection();
  remote.addTransceiver('audio', { direction: 'sendonly' });
  const offer = await remote.createOffer();
  await remote.setLocalDescription(offer);
  const sdp = remote.localDescription?.sdp ?? offer.sdp;
  await remote.close();
  return sdp;
}

/**
 * Creates a real SDP offer whose audio media section only advertises PCMU, matching controllers that do not offer Opus.
 *
 * @returns {Promise<string>} A real SDP offer with a single sendonly PCMU-only audio transceiver.
 */
async function createPcmuOnlyRemoteOfferSdp(): Promise<string> {
  const remote = new RTCPeerConnection({ codecs: { audio: [usePCMU()] } });
  remote.addTransceiver('audio', { direction: 'sendonly' });
  const offer = await remote.createOffer();
  await remote.setLocalDescription(offer);
  const sdp = remote.localDescription?.sdp ?? offer.sdp;
  await remote.close();
  return sdp;
}

/**
 * Creates a real SDP offer whose video media section only advertises H264, matching controllers that do not offer VP8.
 *
 * @returns {Promise<string>} A real SDP offer with a single sendonly H264 video transceiver.
 */
async function createH264RemoteOfferSdp(): Promise<string> {
  const remote = new RTCPeerConnection({ codecs: { video: [useH264()] } });
  remote.addTransceiver('video', { direction: 'sendonly' });
  const offer = await remote.createOffer();
  await remote.setLocalDescription(offer);
  const sdp = remote.localDescription?.sdp ?? offer.sdp;
  await remote.close();
  return sdp;
}

/**
 * Creates a real SDP answer from a throwaway remote peer connection, answering the given SDP offer, to feed into a
 * WeriftWebRtcSession under test as if it came from a real remote peer over the WebRtcTransportProvider cluster.
 *
 * @param {string} offerSdp - The SDP offer to answer.
 * @returns {Promise<string>} A real SDP answer for the given offer.
 */
async function createRemoteAnswerSdp(offerSdp: string): Promise<string> {
  const remote = new RTCPeerConnection();
  await remote.setRemoteDescription({ type: 'offer', sdp: offerSdp });
  const answer = await remote.createAnswer();
  await remote.setLocalDescription(answer);
  const sdp = remote.localDescription?.sdp ?? answer.sdp;
  await remote.close();
  return sdp;
}

/**
 * Starts a local UDP STUN/TURN server.
 *
 * @param {boolean} answers - Whether it answers. A silent server only receives the requests.
 * @returns {Promise<{ port: number; requests: () => number; close: () => void }>} The server port, its request counter and its close function.
 */
async function startIceServer(answers: boolean): Promise<{ port: number; requests: () => number; close: () => void }> {
  const socket = createSocket('udp4');
  let requests = 0;
  socket.on('message', (data, remote) => {
    requests++;
    const request = parseMessage(data);
    if (!answers || !request) return;
    const response = new Message(request.messageMethod, classes.RESPONSE, request.transactionId).setAttribute('XOR-MAPPED-ADDRESS', ['203.0.113.1', 40_000]);
    if (request.messageMethod === methods.ALLOCATE) response.setAttribute('XOR-RELAYED-ADDRESS', ['203.0.113.2', 50_000]).setAttribute('LIFETIME', 600);
    socket.send(response.bytes, remote.port, remote.address);
  });
  await new Promise<void>((resolve) => {
    socket.bind(0, '127.0.0.1', resolve);
  });
  return { port: socket.address().port, requests: () => requests, close: () => void socket.close() };
}

describe('WeriftWebRtcSession', () => {
  let options: WeriftOfferOptions;

  beforeEach(() => {
    options = { offerVideo: true, offerAudio: true, videoSource: 'test', audioSource: 'test' };
    mockResolvableFfmpeg();
  });

  afterEach(() => {
    // vite.config.ts sets clearMocks/restoreMocks to false, so a test-local hasFfmpeg/runFfmpeg override would
    // otherwise leak into every later test.
    vi.mocked(hasFfmpeg).mockImplementation(realHasFfmpeg);
    vi.mocked(runFfmpeg).mockReset();
  });

  describe('ICE servers of the client', () => {
    const candidateTypes = (sdp: string): string[] => [...new Set([...sdp.matchAll(/a=candidate.* typ (\w+)/g)].map((match) => match[1]))].toSorted();
    const audioOnly = (): WeriftOfferOptions => ({ ...options, offerVideo: false });

    it('should use the requested STUN and TURN servers and never log their credentials', async () => {
      const server = await startIceServer(true);
      const session = new WeriftWebRtcSession(1, audioOnly());
      try {
        session.configureIce([{ urls: [`turn:127.0.0.1:${server.port}`, `stun:127.0.0.1:${server.port}`], username: 'secret-user', credential: 'secret-pass' }], 'all');
        const sdp = await session.createAnswer(await createRemoteAudioOfferSdp());
        expect(candidateTypes(sdp)).toEqual(['host', 'relay', 'srflx']);
        expect(sdp).toContain('203.0.113.2 50000 typ relay');
        expect(session.peerConnection.getConfiguration().iceUseDefaultStunServer).toBe(false);
        expect(loggerDebugSpy).toHaveBeenCalledWith(`ICE configuration: servers=turn:127.0.0.1:${server.port}, stun:127.0.0.1:${server.port} policy=all`);
        for (const spy of [loggerDebugSpy, loggerInfoSpy, loggerWarnSpy]) expect(JSON.stringify(spy.mock.calls)).not.toContain('secret-');
      } finally {
        await session.close();
        server.close();
      }
    });

    it('should offer only relay candidates with the relay policy', async () => {
      const server = await startIceServer(true);
      const session = new WeriftWebRtcSession(1, audioOnly());
      try {
        session.configureIce([{ urls: [`stun:127.0.0.1:${server.port}`] }, { urls: [`turn:127.0.0.1:${server.port}`], username: 'user', credential: 'pass' }], 'relay');
        expect(candidateTypes(await session.createOffer())).toEqual(['relay']);
      } finally {
        await session.close();
        server.close();
      }
    });

    it('should not let a silent server delay the local description beyond the gathering timeout', async () => {
      const server = await startIceServer(false);
      const session = new WeriftWebRtcSession(1, audioOnly(), { iceGatheringTimeoutMs: 100 });
      try {
        session.configureIce([{ urls: [`turn:127.0.0.1:${server.port}`], username: 'user', credential: 'pass' }]);
        const start = Date.now();
        const sdp = await session.createOffer();
        // werift alone waits more than 6 seconds for a silent TURN server.
        expect(Date.now() - start).toBeLessThan(3_000);
        expect(server.requests()).toBeGreaterThan(0);
        expect(candidateTypes(sdp)).toEqual(['host']);
        expect(loggerInfoSpy).toHaveBeenCalledWith('Not all the requested ICE servers answered within 100ms: continuing with the candidates gathered so far');
      } finally {
        await session.close();
        server.close();
      }
    });

    it('should stop waiting for the servers when the session closes', async () => {
      const server = await startIceServer(false);
      const session = new WeriftWebRtcSession(1, audioOnly(), { iceGatheringTimeoutMs: 60_000 });
      try {
        session.configureIce([{ urls: [`turn:127.0.0.1:${server.port}`], username: 'user', credential: 'pass' }]);
        const offer = session.createOffer();
        while (server.requests() === 0) await new Promise((resolve) => setTimeout(resolve, 5));
        await session.close();
        expect(await offer).toContain('m=audio');
      } finally {
        await session.close();
        server.close();
      }
    });

    it('should not wait for the servers when nothing is gathering', async () => {
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: false, offerAudio: false }, { iceGatheringTimeoutMs: 500 });
      try {
        session.configureIce([{ urls: ['turn:127.0.0.1:9'], username: 'user', credential: 'pass' }]);
        await session.createOffer();
        // Without media there is no ICE transport, so the gathering never starts.
        expect(session.peerConnection.iceGatheringState).toBe('new');
        expect(loggerInfoSpy).not.toHaveBeenCalledWith(expect.stringContaining('ICE servers answered within 500ms'));
      } finally {
        await session.close();
      }
    });

    it('should keep the default configuration without servers and ignore an unknown policy', async () => {
      const session = new WeriftWebRtcSession(1, audioOnly());
      try {
        const before = session.peerConnection.getConfiguration();
        session.configureIce();
        session.configureIce([], 'none');
        const { iceServers, iceTransportPolicy, iceGatheringCompletion } = session.peerConnection.getConfiguration();
        expect({ iceServers, iceTransportPolicy, iceGatheringCompletion }).toEqual({
          iceServers: before.iceServers,
          iceTransportPolicy: 'all',
          iceGatheringCompletion: 'blocking',
        });
        expect(loggerWarnSpy).toHaveBeenCalledWith("Ignoring unknown ICE transport policy 'none' (supported: all, relay)");
        // Without servers the relay policy leaves no candidate.
        session.configureIce(undefined, 'relay');
        expect(candidateTypes(await session.createOffer())).toEqual([]);
      } finally {
        await session.close();
      }
    });
  });

  it('should log the selected ICE route only after a pair is nominated', async () => {
    const session = new WeriftWebRtcSession(1, options);
    try {
      const pc = session.peerConnection;
      pc.addTransceiver('audio');
      const { connection } = pc.iceTransports[0];
      pc.iceConnectionStateChange.execute('connected');
      expect(loggerInfoSpy).not.toHaveBeenCalledWith(expect.stringContaining('Selected ICE candidate pair'));
      const protocol = new StunProtocol();
      protocol.localCandidate = Candidate.fromSdp('1 1 udp 1 192.0.2.1 5000 typ host');
      connection.nominated = new CandidatePair(protocol, Candidate.fromSdp('2 1 udp 1 192.0.2.2 6000 typ host'), true);
      pc.iceConnectionStateChange.execute('completed');
      expect(loggerInfoSpy).toHaveBeenCalledWith('Selected ICE candidate pair: local=192.0.2.1:5000 (host/udp) remote=192.0.2.2:6000 (host/udp)');
    } finally {
      await session.close();
    }
  });

  it.each(['video', 'audio'] as const)('should report %s generator errors and negotiate even when media attachment fails', async (kind) => {
    const generator = new ChildProcess();
    vi.spyOn(generator, 'kill').mockReturnValue(true);
    vi.mocked(runFfmpeg).mockReturnValueOnce(generator);
    const offer = await (kind === 'video' ? createRemoteOfferSdp() : createRemoteAudioOfferSdp());
    const session = new WeriftWebRtcSession(1, options);
    try {
      await session.createAnswer(offer);
      generator.emit('error', new Error('encoder failed'));
      expect(loggerWarnSpy).toHaveBeenCalledWith(`${kind === 'video' ? 'Video' : 'Audio'} generator failed: encoder failed`);
    } finally {
      await session.close();
    }

    const fallback = new WeriftWebRtcSession(2, options);
    const media = vi.spyOn(navigator.mediaDevices, 'getUdpMedia').mockImplementationOnce(() => {
      throw new Error('port unavailable');
    });
    try {
      expect(await fallback.createAnswer(offer)).toContain(`m=${kind}`);
      expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining(`${kind} track: port unavailable`));
    } finally {
      media.mockRestore();
      await fallback.close();
    }
  });

  it('should gather local ICE candidates, defaulting a missing sdpMid/sdpMLineIndex to null and ignoring the end-of-candidates signal', async () => {
    const session = new WeriftWebRtcSession(1, { ...options, offerVideo: false, offerAudio: false });

    expect(session.localIceCandidates).toEqual([]);

    // werift always reports these two, but they are optional on its RTCIceCandidate and the Matter ICECandidateStruct
    // spells "no association" as null (Matter 1.6.1 Application Cluster § 11.4.5.4.2, § 11.4.5.4.3), so both shapes are normalized here.
    session.peerConnection.onIceCandidate.execute({ candidate: 'candidate:1 1 udp 2130706431 192.0.2.1 5000 typ host', sdpMid: '0', sdpMLineIndex: 0 } as never);
    session.peerConnection.onIceCandidate.execute({ candidate: 'candidate:2 1 udp 2130706431 192.0.2.2 5001 typ host' } as never);
    // The end-of-candidates signal carries no candidate and must not be added to the list. The explicit undefined is
    // required, not useless: werift types this event as Event<[RTCIceCandidate | undefined]>, a one-element tuple, so
    // execute() with no argument does not compile, and null is not the value werift signals end-of-candidates with.
    // oxlint-disable-next-line unicorn/no-useless-undefined
    session.peerConnection.onIceCandidate.execute(undefined);

    expect(session.localIceCandidates).toEqual([
      { candidate: 'candidate:1 1 udp 2130706431 192.0.2.1 5000 typ host', sdpMid: '0', sdpmLineIndex: 0 },
      { candidate: 'candidate:2 1 udp 2130706431 192.0.2.2 5001 typ host', sdpMid: null, sdpmLineIndex: null },
    ]);

    // The getter returns a copy, so a caller cannot mutate the session's own list.
    session.localIceCandidates.push({ candidate: 'candidate:3', sdpMid: null, sdpmLineIndex: null });
    expect(session.localIceCandidates).toHaveLength(2);

    await session.close();
  });

  it('should not let the diagnostics timer keep the process alive', async () => {
    const session = new WeriftWebRtcSession(1, { ...options, offerVideo: false, offerAudio: false });

    const { diagnosticsInterval } = session as unknown as { diagnosticsInterval: NodeJS.Timeout };
    expect(diagnosticsInterval.hasRef()).toBe(false);

    await session.close();
    expect((session as unknown as { diagnosticsInterval?: NodeJS.Timeout }).diagnosticsInterval).toBeUndefined();
  });

  it('should log the transport states of a negotiated session when the diagnostics interval elapses', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const session = new WeriftWebRtcSession(1, { ...options, offerAudio: false });
      await session.createOffer();
      const iceStates = session.peerConnection.iceTransports.map((transport) => transport.state).join(',');
      const dtlsStates = session.peerConnection.dtlsTransports.map((transport) => transport.state).join(',');
      expect(iceStates).not.toBe('');
      expect(dtlsStates).not.toBe('');
      loggerDebugSpy.mockClear();

      vi.advanceTimersByTime((WeriftWebRtcSession as unknown as { DIAGNOSTICS_INTERVAL_MS: number }).DIAGNOSTICS_INTERVAL_MS);

      await vi.waitFor(() => expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`iceTransportStates=[${iceStates}]`)));
      expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`dtlsTransportStates=[${dtlsStates}]`));

      await session.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it('should log the nominated pair and the packet counter deltas when a diagnostics snapshot is taken', async () => {
    const session = new WeriftWebRtcSession(1, { ...options, offerVideo: false, offerAudio: false });
    const snapshot = async (): Promise<void> => (session as unknown as { logDiagnosticsSnapshot: () => Promise<void> }).logDiagnosticsSnapshot();
    const getStats = vi.spyOn(session.peerConnection, 'getStats');

    // No previous snapshot and no stats: the summary falls back to none and the deltas to n/a.
    getStats.mockResolvedValueOnce(new Map() as never);
    loggerDebugSpy.mockClear();
    await snapshot();
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('nominatedPair(packetsSent=0 Δn/a, packetsReceived=0 Δn/a)'));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('outboundRtp[none] (totalPacketsSent Δn/a)'));

    // Only the nominated pair is reported, and an outbound RTP stream without kind or counter counts as unknown and 0.
    getStats.mockResolvedValueOnce(
      new Map<string, unknown>([
        ['p0', { type: 'candidate-pair', nominated: false, packetsSent: 99 }],
        ['p1', { type: 'candidate-pair', nominated: true, packetsSent: 5, packetsReceived: 3 }],
        ['o1', { type: 'outbound-rtp', kind: 'video', packetsSent: 7 }],
        ['o2', { type: 'outbound-rtp' }],
      ]) as never,
    );
    loggerDebugSpy.mockClear();
    await snapshot();
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('nominatedPair(packetsSent=5 Δ+5, packetsReceived=3 Δ+3)'));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('outboundRtp[video:packetsSent=7, unknown:packetsSent=0] (totalPacketsSent Δ+7)'));

    // Counters going back produce a negative delta.
    getStats.mockResolvedValueOnce(new Map<string, unknown>([['p1', { type: 'candidate-pair', nominated: true }]]) as never);
    loggerDebugSpy.mockClear();
    await snapshot();
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('nominatedPair(packetsSent=0 Δ-5, packetsReceived=0 Δ-3)'));

    getStats.mockRestore();
    await session.close();
  });

  it('should create a real SDP offer with a video transceiver when video is requested', async () => {
    const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });

    const sdp = await session.createOffer();

    expect(sdp).toContain('v=0');
    expect(sdp).toContain('m=video');
    expect(sdp).not.toContain('m=audio');

    await session.close();
  });

  it('should create a real SDP offer with both a video and an audio transceiver when both are requested', async () => {
    const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: true });

    const sdp = await session.createOffer();

    expect(sdp).toContain('m=video');
    expect(sdp).toContain('m=audio');

    await session.close();
  });

  it('should create a real SDP offer with no media transceivers when neither video nor audio is requested', async () => {
    const session = new WeriftWebRtcSession(1, { ...options, offerVideo: false, offerAudio: false });

    const sdp = await session.createOffer();

    expect(sdp).toContain('v=0');
    expect(sdp).not.toContain('m=video');
    expect(sdp).not.toContain('m=audio');

    await session.close();
  });

  it('should close without throwing', async () => {
    const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
    await session.createOffer();

    await expect(session.close()).resolves.toBeUndefined();
  });

  it('should not attach a second test video track when creating a subsequent offer on the same session', async () => {
    const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
    await session.createOffer();

    const sdp = await session.createOffer();

    expect(sdp).toContain('m=video');

    await session.close();
  });

  it('should create a real SDP answer for a remote SDP offer', async () => {
    const session = new WeriftWebRtcSession(1, { ...options });
    const offerSdp = await createRemoteOfferSdp();

    const answerSdp = await session.createAnswer(offerSdp);

    expect(answerSdp).toContain('v=0');
    expect(answerSdp).toContain('m=video');
    expect(session.peerConnection.signalingState).toBe('stable');

    await session.close();
  });

  it('should create a real SDP answer for a remote H264-only SDP offer', async () => {
    const session = new WeriftWebRtcSession(1, { ...options });
    const offerSdp = await createH264RemoteOfferSdp();

    const answerSdp = await session.createAnswer(offerSdp);

    expect(answerSdp).toContain('v=0');
    expect(answerSdp).toContain('m=video');
    expect(answerSdp.toLowerCase()).toContain('h264/90000');
    expect(session.peerConnection.signalingState).toBe('stable');

    await session.close();
  });

  it('should mark unselected media inactive and skip ffmpeg injection when answering a mixed offer', async () => {
    const remote = new RTCPeerConnection({ iceServers: [] });
    let offerSdp: string;
    try {
      remote.addTransceiver('audio', { direction: 'recvonly' });
      remote.addTransceiver('video', { direction: 'recvonly' });
      const offer = await remote.createOffer();
      await remote.setLocalDescription(offer);
      offerSdp = remote.localDescription?.sdp ?? offer.sdp;
    } finally {
      await remote.close();
    }

    vi.mocked(runFfmpeg).mockClear();
    const audioOnly = new WeriftWebRtcSession(1, { ...options, offerVideo: false, offerAudio: true });
    try {
      const answerSdp = await audioOnly.createAnswer(offerSdp);
      const sections = answerSdp.split('m=');
      expect(sections.find((section) => section.startsWith('audio'))).toContain('a=sendonly');
      expect(sections.find((section) => section.startsWith('video'))).toContain('a=inactive');
      expect(runFfmpeg).toHaveBeenCalledTimes(1);
      const args = vi.mocked(runFfmpeg).mock.calls[0]?.[0] ?? [];
      expect(args).toContain('libopus');
      expect(args).toContain('-vn');
      expect(args.join(' ')).not.toContain('testsrc');
    } finally {
      await audioOnly.close();
    }

    vi.mocked(runFfmpeg).mockClear();
    const videoOnly = new WeriftWebRtcSession(2, { ...options, offerVideo: true, offerAudio: false });
    try {
      const answerSdp = await videoOnly.createAnswer(offerSdp);
      const sections = answerSdp.split('m=');
      expect(sections.find((section) => section.startsWith('video'))).toContain('a=sendonly');
      expect(sections.find((section) => section.startsWith('audio'))).toContain('a=inactive');
      expect(runFfmpeg).toHaveBeenCalledTimes(1);
      const args = vi.mocked(runFfmpeg).mock.calls[0]?.[0] ?? [];
      expect(args.join(' ')).toContain('testsrc');
      expect(args).toContain('-an');
      expect(args).not.toContain('libopus');
      // Larger packets get fragmented by the SRTP and TURN overhead and are lost on mobile networks.
      expect(args.at(-1)).toMatch(/^rtp:\/\/127\.0\.0\.1:\d+\?pkt_size=1200$/);
    } finally {
      await videoOnly.close();
    }
  });

  it('should apply a real remote SDP answer to a local offer', async () => {
    const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
    const offerSdp = await session.createOffer();
    const answerSdp = await createRemoteAnswerSdp(offerSdp);

    await expect(session.applyAnswer(answerSdp)).resolves.toBeUndefined();
    expect(session.peerConnection.signalingState).toBe('stable');

    await session.close();
  });

  it('should apply a remote ICE candidate after a completed offer/answer exchange', async () => {
    const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
    const offerSdp = await session.createOffer();
    const answerSdp = await createRemoteAnswerSdp(offerSdp);
    await session.applyAnswer(answerSdp);

    await expect(session.addIceCandidate('candidate:1 1 UDP 1 127.0.0.1 1 typ host', null, 0)).resolves.toBeUndefined();
    await expect(session.addIceCandidate('candidate:1 1 UDP 1 127.0.0.1 1 typ host', '0', null)).resolves.toBeUndefined();

    await session.close();
  });

  describe('remote ICE candidates without sdpMid and sdpMLineIndex', () => {
    const candidate = 'candidate:9 1 UDP 1 127.0.0.1 9 typ host';
    const mediaOptions: WeriftOfferOptions = { offerVideo: true, offerAudio: true, videoSource: 'none', audioSource: 'none' };

    /**
     * Creates a session that has answered a remote offer with an audio (0) and a video (1) section, still trickling.
     *
     * @param {boolean} bundled - Whether the two sections share a transport.
     * @param {(sdp: string) => string} [edit] - Changes the offer before it is answered.
     * @returns {Promise<InstanceType<typeof WeriftWebRtcSession>>} The session.
     */
    async function answeredSession(bundled: boolean, edit: (sdp: string) => string = (sdp) => sdp): Promise<InstanceType<typeof WeriftWebRtcSession>> {
      const remote = new RTCPeerConnection({ bundlePolicy: bundled ? 'max-compat' : 'disable' });
      remote.addTransceiver('audio', { direction: 'recvonly' });
      remote.addTransceiver('video', { direction: 'recvonly' });
      const offer = await remote.createOffer();
      await remote.setLocalDescription(offer);
      const sdp = (remote.localDescription?.sdp ?? offer.sdp).replaceAll('a=end-of-candidates\r\n', '');
      await remote.close();
      const session = new WeriftWebRtcSession(1, mediaOptions);
      await session.createAnswer(edit(sdp));
      return session;
    }

    /**
     * Returns the indexes of the remote media sections holding the test candidate.
     *
     * @param {InstanceType<typeof WeriftWebRtcSession>} session - The session.
     * @returns {number[]} The media section indexes.
     */
    function sectionsWithCandidate(session: InstanceType<typeof WeriftWebRtcSession>): number[] {
      const sections = (session.peerConnection.remoteDescription?.sdp ?? '').split(/^m=/m).slice(1);
      return sections.flatMap((section, index) => (/a=candidate:9 1 udp 1 127\.0\.0\.1 9 typ host/i.test(section) ? [index] : []));
    }

    /**
     * Gives the video section its own ICE ufrag.
     *
     * @param {string} sdp - The offer.
     * @returns {string} The changed offer.
     */
    function withVideoUfrag(sdp: string): string {
      const video = sdp.indexOf('m=video');
      return sdp.slice(0, video) + sdp.slice(video).replace(/a=ice-ufrag:\S+/, 'a=ice-ufrag:vvvv');
    }

    it('should offer the candidate once when the sections are bundled', async () => {
      const session = await answeredSession(true);
      const addIceCandidateSpy = vi.spyOn(session.peerConnection, 'addIceCandidate');
      await session.addIceCandidate(candidate, null, null);
      expect(addIceCandidateSpy).toHaveBeenCalledTimes(1);
      expect(sectionsWithCandidate(session)).toEqual([0]);

      // End of candidates is not bound to a media section.
      await session.addIceCandidate('', null, null);
      expect(addIceCandidateSpy).toHaveBeenLastCalledWith({ candidate: '', sdpMid: undefined, sdpMLineIndex: undefined });
      await session.close();
    });

    it('should offer the candidate to every section when they are not bundled', async () => {
      const session = await answeredSession(false);
      await session.addIceCandidate(candidate, null, null);
      expect(sectionsWithCandidate(session)).toEqual([0, 1]);
      await session.close();
    });

    it('should skip a rejected first section', async () => {
      const session = await answeredSession(true, (sdp) => sdp.replace(/m=audio \d+/, 'm=audio 0').replace('a=group:BUNDLE 0 1', 'a=group:BUNDLE 1'));
      await session.addIceCandidate(candidate, null, null);
      expect(sectionsWithCandidate(session)).toEqual([1]);
      await session.close();
    });

    it('should offer a candidate with a ufrag only to the matching section', async () => {
      const session = await answeredSession(false, withVideoUfrag);
      await session.addIceCandidate(`${candidate} ufrag vvvv`, null, null);
      expect(sectionsWithCandidate(session)).toEqual([1]);
      await session.close();
    });

    it('should reject a candidate that no section accepts', async () => {
      const session = await answeredSession(false, withVideoUfrag);
      await expect(session.addIceCandidate(`${candidate} ufrag other`, null, null)).rejects.toThrow('No media section accepted the ICE candidate: No media section matched');
      await session.close();

      const rejected = await answeredSession(false, (sdp) => sdp.replaceAll(/m=(audio|video) \d+/g, 'm=$1 0'));
      await expect(rejected.addIceCandidate(candidate, null, null)).rejects.toThrow('No media section accepted the ICE candidate: no ICE transport');
      await rejected.close();
    });

    it('should hold candidates until the answer is applied', async () => {
      const session = new WeriftWebRtcSession(1, mediaOptions);
      const answerSdp = (await createRemoteAnswerSdp(await session.createOffer())).replaceAll('a=end-of-candidates\r\n', '');
      const addIceCandidateSpy = vi.spyOn(session.peerConnection, 'addIceCandidate');
      loggerWarnSpy.mockClear();
      await session.addIceCandidate(candidate, null, null);
      await session.addIceCandidate(candidate, 'unknown', null);
      await session.addIceCandidate('', null, null);
      expect(addIceCandidateSpy).not.toHaveBeenCalled();

      // A held candidate that cannot be applied does not fail the answer.
      await session.applyAnswer(answerSdp);
      expect(session.peerConnection.signalingState).toBe('stable');
      expect(sectionsWithCandidate(session)).toContain(0);
      expect(loggerWarnSpy).toHaveBeenCalledTimes(1);
      expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Failed to apply a held ICE candidate'));
      expect(addIceCandidateSpy).toHaveBeenLastCalledWith({ candidate: '', sdpMid: undefined, sdpMLineIndex: undefined });
      await session.close();
    });

    it('should stop applying held candidates if the session closes mid-replay', async () => {
      const session = new WeriftWebRtcSession(1, mediaOptions);
      const answerSdp = (await createRemoteAnswerSdp(await session.createOffer())).replaceAll('a=end-of-candidates\r\n', '');
      await session.addIceCandidate(candidate, null, null);
      await session.addIceCandidate('', null, null);
      const addIceCandidateSpy = vi.spyOn(session.peerConnection, 'addIceCandidate').mockImplementationOnce(async () => {
        await session.close();
      });

      await session.applyAnswer(answerSdp);
      expect(addIceCandidateSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('environment-to-options behavior compatibility', () => {
    /**
     * Builds the RTSP `-vf` filter that fits the camera into the given size keeping its aspect ratio, then pads to it.
     *
     * @param {string} size - The target size as "width:height".
     * @returns {string} The ffmpeg video filter.
     */
    const fitFilter = (size: string): string => {
      const [width, height] = size.split(':');
      return `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`;
    };

    it.each([
      ['1920x1080', '1920:1080'],
      ['1280x960', '1280:960'],
      ['1280x720', '1280:720'],
      ['640x480', '640:480'],
      ['640x360', '640:360'],
      ['320x240', '320:240'],
      ['auto', '640:360'],
      [undefined, '640:360'],
      ['4000x3000', '640:360'],
    ])('should use constructor resolution %s when creating an offer', async (resolution, expected) => {
      const session = new WeriftWebRtcSession(1, {
        ...options,
        videoSource: 'rtsp',
        videoSourceDevice: 'rtsp://camera.local/live',
        videoResolution: resolution,
      });
      try {
        await session.createOffer();
        const args = vi.mocked(runFfmpeg).mock.calls[0]?.[0] ?? [];
        expect(args.slice(args.indexOf('-vf'), args.indexOf('-vf') + 2)).toEqual(['-vf', fitFilter(expected)]);
      } finally {
        await session.close();
      }
    });

    it.each([
      ['1920x1080', '1920:1080'],
      ['1280x960', '1280:960'],
      ['1280x720', '1280:720'],
      ['640x480', '640:480'],
      ['640x360', '640:360'],
      ['320x240', '320:240'],
      ['auto', '640:360'],
      [undefined, '640:360'],
      ['4000x3000', '640:360'],
    ])('should use constructor resolution %s when answering', async (configured, expected) => {
      options.videoSource = 'rtsp';
      options.videoSourceDevice = 'rtsp://camera.local/live';
      options.videoResolution = configured;
      const session = new WeriftWebRtcSession(1, { ...options });
      try {
        await session.createAnswer(await createRemoteOfferSdp());
        const args = vi.mocked(runFfmpeg).mock.calls[0]?.[0] ?? [];
        expect(args.slice(args.indexOf('-i'), args.indexOf('-i') + 2)).toEqual(['-i', 'rtsp://camera.local/live']);
        expect(args.slice(args.indexOf('-vf'), args.indexOf('-vf') + 2)).toEqual(['-vf', fitFilter(expected)]);
      } finally {
        await session.close();
      }
    });

    it.each([
      [undefined, '1000k'],
      [2500, '2500k'],
      [0, '1000k'],
      [-1, '1000k'],
      [Number.NaN, '1000k'],
      [Number.POSITIVE_INFINITY, '1000k'],
    ])('should preserve encoder bitrate fallback for %s', async (configured, expected) => {
      options.videoSource = 'rtsp';
      options.videoSourceDevice = 'rtsp://camera.local/live';
      options.videoBitrate = configured;
      const session = new WeriftWebRtcSession(1, { ...options });
      try {
        await session.createOffer();
        const args = vi.mocked(runFfmpeg).mock.calls[0]?.[0] ?? [];
        for (const flag of ['-b:v', '-maxrate', '-bufsize']) {
          expect(args.slice(args.indexOf(flag), args.indexOf(flag) + 2)).toEqual([flag, expected]);
        }
      } finally {
        await session.close();
      }
    });

    it.each([
      [undefined, undefined, 'testsrc=size=640x360:rate=30', '1000k'],
      ['auto', undefined, 'testsrc=size=640x360:rate=30', '1000k'],
      ['1280x960', 2000, 'testsrc=size=1280x960:rate=30', '2000k'],
      ['320x240', 500, 'testsrc=size=320x240:rate=30', '500k'],
      ['1280x720', 2000, 'testsrc=size=1280x720:rate=30', '2000k'],
      ['1920x1080', 2500, 'testsrc=size=1920x1080:rate=30', '2500k'],
    ])('should size the synthetic pattern from videoResolution=%s and videoBitrate=%s', async (resolution, bitrate, input, expectedBitrate) => {
      options.videoResolution = resolution;
      options.videoBitrate = bitrate;
      const session = new WeriftWebRtcSession(1, { ...options });
      try {
        await session.createOffer();
        const args = vi.mocked(runFfmpeg).mock.calls[0]?.[0] ?? [];
        expect(args).toContain(input);
        expect(args.slice(args.indexOf('-b:v'), args.indexOf('-b:v') + 2)).toEqual(['-b:v', expectedBitrate]);
      } finally {
        await session.close();
      }
    });

    it.each([
      [undefined, 'testsrc=size=640x360:rate=30', '60'],
      ['10', 'testsrc=size=640x360:rate=10', '20'],
      [' 60 ', 'testsrc=size=640x360:rate=60', '120'],
      ['0', 'testsrc=size=640x360:rate=30', '60'],
      ['61', 'testsrc=size=640x360:rate=30', '60'],
      ['12.5', 'testsrc=size=640x360:rate=30', '60'],
      ['abc', 'testsrc=size=640x360:rate=30', '60'],
    ])('should set the synthetic pattern frame rate and keyframe interval from MATTERBRIDGE_TEST_VIDEO_FPS=%s', async (fps, input, keyFrameInterval) => {
      if (fps !== undefined) vi.stubEnv('MATTERBRIDGE_TEST_VIDEO_FPS', fps);
      const session = new WeriftWebRtcSession(1, { ...options });
      try {
        await session.createOffer();
        const args = vi.mocked(runFfmpeg).mock.calls[0]?.[0] ?? [];
        expect(args).toContain(input);
        expect(args.slice(args.indexOf('-g'), args.indexOf('-g') + 2)).toEqual(['-g', keyFrameInterval]);
      } finally {
        await session.close();
        vi.unstubAllEnvs();
      }
    });

    it('should keep a keyframe every 20 frames for the RTSP source regardless of MATTERBRIDGE_TEST_VIDEO_FPS', async () => {
      vi.stubEnv('MATTERBRIDGE_TEST_VIDEO_FPS', '10');
      const session = new WeriftWebRtcSession(1, { ...options, videoSource: 'rtsp', videoSourceDevice: 'rtsp://camera.local/live' });
      try {
        await session.createOffer();
        const args = vi.mocked(runFfmpeg).mock.calls[0]?.[0] ?? [];
        expect(args).not.toContain('testsrc=size=640x360:rate=10');
        expect(args.slice(args.indexOf('-g'), args.indexOf('-g') + 2)).toEqual(['-g', '20']);
      } finally {
        await session.close();
        vi.unstubAllEnvs();
      }
    });

    it('should ignore conflicting environment values when constructor options are supplied', async () => {
      vi.stubEnv('MATTERBRIDGE_CAMERA_VIDEO_SOURCE', 'none');
      vi.stubEnv('MATTERBRIDGE_CAMERA_AUDIO_SOURCE', 'none');
      const session = new WeriftWebRtcSession(1, { ...options });
      try {
        await session.createAnswer(await createRemoteAudioOfferSdp());
        expect(vi.mocked(runFfmpeg).mock.calls[0]?.[0]).toEqual(expect.arrayContaining(['-f', 'lavfi', '-i', expect.stringContaining('sine=')]));
      } finally {
        await session.close();
        vi.unstubAllEnvs();
      }
    });
  });

  describe('ICE environment overrides', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    /**
     * Collects the address and port of every `typ host` candidate in an SDP. Server-reflexive candidates are skipped
     * because their port is the NAT mapping, not the local port the range pins.
     *
     * @param {string} sdp - The SDP to read the candidate lines from.
     * @returns {{ address: string; port: number }[]} The host candidates found.
     */
    function hostCandidates(sdp: string): { address: string; port: number }[] {
      return [...sdp.matchAll(/^a=candidate:\S+ \d+ udp \d+ (\S+) (\d+) typ host/gm)].map((match) => ({ address: match[1], port: Number(match[2]) }));
    }

    it('should bind host candidates inside the range when MATTERBRIDGE_ICE_PORT_RANGE is set', async () => {
      const [min, max] = await getFreePortRange(11, 'udp4');
      vi.stubEnv('MATTERBRIDGE_ICE_PORT_RANGE', `${min}-${max}`);
      const session = new WeriftWebRtcSession(1, { ...options });
      try {
        const candidates = hostCandidates(await session.createOffer());
        expect(candidates.length).toBeGreaterThan(0);
        for (const candidate of candidates) {
          expect(candidate.port).toBeGreaterThanOrEqual(min);
          expect(candidate.port).toBeLessThanOrEqual(max);
        }
      } finally {
        await session.close();
      }
    });

    it('should advertise an extra host candidate when MATTERBRIDGE_ICE_HOST_ADDRESSES is set', async () => {
      // RFC 5737 TEST-NET-3, so the address is guaranteed not to exist on any test machine.
      vi.stubEnv('MATTERBRIDGE_ICE_HOST_ADDRESSES', '203.0.113.9');
      const session = new WeriftWebRtcSession(1, { ...options });
      try {
        const addresses = hostCandidates(await session.createOffer()).map((candidate) => candidate.address);
        expect(addresses).toContain('203.0.113.9');
      } finally {
        await session.close();
      }
    });

    it('should fall back to ephemeral ports when MATTERBRIDGE_ICE_PORT_RANGE is malformed', async () => {
      vi.stubEnv('MATTERBRIDGE_ICE_PORT_RANGE', '51000');
      const session = new WeriftWebRtcSession(1, { ...options });
      try {
        expect(hostCandidates(await session.createOffer()).length).toBeGreaterThan(0);
      } finally {
        await session.close();
      }
    });

    it('should fall back to ephemeral ports when MATTERBRIDGE_ICE_PORT_RANGE has equal bounds', async () => {
      vi.stubEnv('MATTERBRIDGE_ICE_PORT_RANGE', '51000-51000');
      const session = new WeriftWebRtcSession(1, { ...options });
      try {
        expect(hostCandidates(await session.createOffer()).length).toBeGreaterThan(0);
      } finally {
        await session.close();
      }
    });
  });

  describe('video source selection', () => {
    const originalPlatform = process.platform;

    afterEach(() => {
      Object.defineProperty(process, 'platform', { value: originalPlatform });
    });

    it('should not inject a video track when videoSource is missing at runtime', async () => {
      // @ts-expect-error Exercise missing configuration supplied by an untyped caller.
      options.videoSource = undefined;
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');
      expect((session as unknown as { testVideoAttached: boolean }).testVideoAttached).toBe(false);

      await session.close();
    });

    it('should attach the synthetic moving test pattern track when videoSource=test', async () => {
      options.videoSource = 'test';
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');

      await session.close();
    });

    it('should fall back to no injected track when videoSource is unsupported', async () => {
      // @ts-expect-error Exercise invalid configuration supplied by an untyped caller.
      options.videoSource = 'unsupported';
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');
      expect((session as unknown as { testVideoAttached: boolean }).testVideoAttached).toBe(false);

      await session.close();
    });

    it('should not attach a video track when videoSource=webcam is set without a device', async () => {
      loggerErrorSpy.mockClear();
      options.videoSource = 'webcam';
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });

      const sdp = await session.createOffer();

      // The transceiver is still negotiated; only the injected track is skipped, so the test pattern is never
      // silently substituted for the missing webcam.
      expect(sdp).toContain('m=video');
      expect((session as unknown as { testVideoAttached: boolean }).testVideoAttached).toBe(false);
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('options.videoSource=webcam requires options.videoSourceDevice to be set; not injecting a video track'));

      await session.close();
    });

    it('should not attach a video track when webcam capture is unsupported on this platform', async () => {
      loggerErrorSpy.mockClear();
      options.videoSource = 'webcam';
      options.videoSourceDevice = '/dev/video0';
      Object.defineProperty(process, 'platform', { value: 'freebsd' });
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');
      expect((session as unknown as { testVideoAttached: boolean }).testVideoAttached).toBe(false);
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Webcam capture via ffmpeg is not supported on platform "freebsd"; not injecting a video track'));

      await session.close();
    });

    it.each([
      ['linux', '/dev/video0', 'v4l2', '/dev/video0'],
      ['darwin', '0', 'avfoundation', '0'],
      ['win32', 'Integrated Camera', 'dshow', 'video=Integrated Camera'],
    ])('should attach a video track from the configured webcam device on platform %s with a constant 30 fps output', async (platform, device, format, input) => {
      options.videoSource = 'webcam';
      options.videoSourceDevice = device;
      Object.defineProperty(process, 'platform', { value: platform });
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');
      const args = vi.mocked(runFfmpeg).mock.calls.at(-1)?.[0] ?? [];
      expect(args.slice(args.indexOf('-f'), args.indexOf('-f') + 2)).toEqual(['-f', format]);
      const inputIndex = args.indexOf('-i');
      expect(args.slice(inputIndex, inputIndex + 6)).toEqual(['-i', input, '-fps_mode', 'cfr', '-r', '30']);

      await session.close();
    });

    it.each(['1920x1080', '1280x960', '1280x720', '640x480', '640x360', '320x240'])('should attach a video track using the requested videoResolution=%s', async (resolution) => {
      options.videoSource = 'webcam';
      options.videoSourceDevice = '/dev/video0';
      options.videoResolution = resolution;
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');

      await session.close();
    });

    it('should still attach a video track, falling back to 640x360, when videoResolution is not one of the supported resolutions', async () => {
      options.videoSource = 'webcam';
      options.videoSourceDevice = '/dev/video0';
      options.videoResolution = '4000x3000';
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');

      await session.close();
    });

    it('should answer with the configured 1280x720 webcam resolution', async () => {
      options.videoSource = 'webcam';
      options.videoSourceDevice = '/dev/video0';
      options.videoResolution = '1280x720';
      const session = new WeriftWebRtcSession(1, { ...options });

      const sdp = await session.createAnswer(await createRemoteOfferSdp());

      expect(sdp).toContain('m=video');

      await session.close();
    });

    it('should answer with the configured 640x480 webcam resolution', async () => {
      options.videoSource = 'webcam';
      options.videoSourceDevice = '/dev/video0';
      options.videoResolution = '640x480';
      const session = new WeriftWebRtcSession(1, { ...options });

      const sdp = await session.createAnswer(await createRemoteOfferSdp());

      expect(sdp).toContain('m=video');

      await session.close();
    });

    it('should answer with the default webcam resolution when videoResolution=auto', async () => {
      options.videoSource = 'webcam';
      options.videoSourceDevice = '/dev/video0';
      options.videoResolution = 'auto';
      const session = new WeriftWebRtcSession(1, { ...options });

      const sdp = await session.createAnswer(await createRemoteOfferSdp());

      expect(sdp).toContain('m=video');

      await session.close();
    });
  });

  describe('rtsp video source', () => {
    it('should not attach a video track when videoSource=rtsp is set without a url', async () => {
      loggerErrorSpy.mockClear();
      options.videoSource = 'rtsp';
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');
      expect((session as unknown as { testVideoAttached: boolean }).testVideoAttached).toBe(false);
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('options.videoSource=rtsp requires options.videoSourceDevice to be set; not injecting a video track'));

      await session.close();
    });

    it('should attach a video track from the configured RTSP url', async () => {
      options.videoSource = 'rtsp';
      options.videoSourceDevice = 'rtsp://admin:password@192.168.1.100:554/ch1/main';
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');

      await session.close();
    });

    it('should scale the RTSP camera to the configured answer resolution', async () => {
      options.videoSource = 'rtsp';
      options.videoSourceDevice = 'rtsp://admin:password@192.168.1.100:554/ch1/main';
      options.videoResolution = '1280x720';
      const session = new WeriftWebRtcSession(1, { ...options });

      const sdp = await session.createAnswer(await createRemoteOfferSdp());

      expect(sdp).toContain('m=video');

      await session.close();
    });

    it('should scale the RTSP camera to the default answer resolution when videoResolution=auto', async () => {
      options.videoSource = 'rtsp';
      options.videoSourceDevice = 'rtsp://admin:password@192.168.1.100:554/ch1/main';
      options.videoResolution = 'auto';
      const session = new WeriftWebRtcSession(1, { ...options });

      const sdp = await session.createAnswer(await createRemoteOfferSdp());

      expect(sdp).toContain('m=video');

      await session.close();
    });
  });

  describe('disabled video source', () => {
    it('should still negotiate a video transceiver but not inject a track when videoSource=none', async () => {
      options.videoSource = 'none';
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');
      expect((session as unknown as { testVideoAttached: boolean }).testVideoAttached).toBe(false);

      await session.close();
    });
  });

  describe('test audio injection toggle', () => {
    it('should still negotiate an audio transceiver but not inject a track when audioSource=none', async () => {
      options.audioSource = 'none';
      const session = new WeriftWebRtcSession(1, { ...options });
      const offerSdp = await createRemoteAudioOfferSdp();

      const answerSdp = await session.createAnswer(offerSdp);

      expect(answerSdp).toContain('m=audio');

      await session.close();
    });
  });

  describe('audio source selection', () => {
    const originalPlatform = process.platform;

    afterEach(() => {
      Object.defineProperty(process, 'platform', { value: originalPlatform });
    });

    it('should not inject a track when audioSource is omitted', async () => {
      // @ts-expect-error Exercise a missing option from an untyped caller.
      options.audioSource = undefined;
      const session = new WeriftWebRtcSession(1, { ...options });
      loggerDebugSpy.mockClear();

      const answerSdp = await session.createAnswer(await createRemoteAudioOfferSdp());

      expect(answerSdp).toContain('m=audio');
      expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('Audio injection disabled by options.audioSource=none'));

      await session.close();
    });

    it('should fall back to no injected track when audioSource is unsupported', async () => {
      // @ts-expect-error Exercise invalid configuration supplied by an untyped caller.
      options.audioSource = 'unsupported';
      const session = new WeriftWebRtcSession(1, { ...options });
      const offerSdp = await createRemoteAudioOfferSdp();

      const answerSdp = await session.createAnswer(offerSdp);

      expect(answerSdp).toContain('m=audio');
      expect((session as unknown as { testAudioAttached: boolean }).testAudioAttached).toBe(false);

      await session.close();
    });

    it('should not attach an audio track when audioSource=microphone is set without a device', async () => {
      loggerErrorSpy.mockClear();
      options.audioSource = 'microphone';
      const session = new WeriftWebRtcSession(1, { ...options });
      const offerSdp = await createRemoteAudioOfferSdp();

      const answerSdp = await session.createAnswer(offerSdp);

      // The transceiver is still negotiated; only the injected track is skipped, so the test tone is never
      // silently substituted for the missing microphone.
      expect(answerSdp).toContain('m=audio');
      expect((session as unknown as { testAudioAttached: boolean }).testAudioAttached).toBe(false);
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('options.audioSource=microphone requires options.audioSourceDevice to be set; not injecting an audio track'),
      );

      await session.close();
    });

    it('should not attach an audio track when microphone capture is unsupported on this platform', async () => {
      loggerErrorSpy.mockClear();
      options.audioSource = 'microphone';
      options.audioSourceDevice = 'hw:0,0';
      Object.defineProperty(process, 'platform', { value: 'freebsd' });
      const session = new WeriftWebRtcSession(1, { ...options });
      const offerSdp = await createRemoteAudioOfferSdp();

      const answerSdp = await session.createAnswer(offerSdp);

      expect(answerSdp).toContain('m=audio');
      expect((session as unknown as { testAudioAttached: boolean }).testAudioAttached).toBe(false);
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Microphone capture via ffmpeg is not supported on platform "freebsd"; not injecting an audio track'));

      await session.close();
    });

    it.each([
      ['linux', 'hw:0,0'],
      ['darwin', '0'],
      ['win32', 'Microphone Array'],
    ])('should attach an audio track from the configured microphone device on platform %s', async (platform, device) => {
      options.audioSource = 'microphone';
      options.audioSourceDevice = device;
      Object.defineProperty(process, 'platform', { value: platform });
      const session = new WeriftWebRtcSession(1, { ...options });
      const offerSdp = await createRemoteAudioOfferSdp();

      const answerSdp = await session.createAnswer(offerSdp);

      expect(answerSdp).toContain('m=audio');

      await session.close();
    });
  });

  describe('rtsp audio source', () => {
    it('should not attach an audio track when audioSource=rtsp is set without a url', async () => {
      loggerErrorSpy.mockClear();
      options.audioSource = 'rtsp';
      const session = new WeriftWebRtcSession(1, { ...options });
      const offerSdp = await createRemoteAudioOfferSdp();

      const answerSdp = await session.createAnswer(offerSdp);

      expect(answerSdp).toContain('m=audio');
      expect((session as unknown as { testAudioAttached: boolean }).testAudioAttached).toBe(false);
      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('options.audioSource=rtsp requires options.audioSourceDevice to be set; not injecting an audio track'));

      await session.close();
    });

    it('should attach an audio track from the configured RTSP url', async () => {
      options.audioSource = 'rtsp';
      options.audioSourceDevice = 'rtsp://admin:password@192.168.1.100:554/ch1/main';
      const session = new WeriftWebRtcSession(1, { ...options });
      const offerSdp = await createRemoteAudioOfferSdp();

      const answerSdp = await session.createAnswer(offerSdp);

      expect(answerSdp).toContain('m=audio');

      await session.close();
    });
  });

  describe('injectable codec selection', () => {
    it('should prefer an already-negotiated injectable codec when creating a subsequent offer', async () => {
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      const transceiver = session.peerConnection.addTransceiver('video', { direction: 'sendonly' });
      transceiver.codecs = [new RTCRtpCodecParameters({ mimeType: 'video/VP8', clockRate: 90000, payloadType: 96 })];

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');

      await session.close();
    });

    it('should prefer an already-negotiated H264 codec, using the H264 ffmpeg encoder, when creating a subsequent offer', async () => {
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      const transceiver = session.peerConnection.addTransceiver('video', { direction: 'sendonly' });
      transceiver.codecs = [new RTCRtpCodecParameters({ mimeType: 'video/h264', clockRate: 90000, payloadType: 97 })];

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');

      await session.close();
    });

    it('should skip non-video transceivers when selecting and preferring an injectable codec', async () => {
      const session = new WeriftWebRtcSession(1, { ...options });
      const remote = new RTCPeerConnection();
      // Audio added before video so the answering session encounters the non-video transceiver first in each loop.
      remote.addTransceiver('audio', { direction: 'sendonly' });
      remote.addTransceiver('video', { direction: 'sendonly' });
      const offer = await remote.createOffer();
      await remote.setLocalDescription(offer);
      const offerSdp = remote.localDescription?.sdp ?? offer.sdp;
      await remote.close();

      const answerSdp = await session.createAnswer(offerSdp);

      expect(answerSdp).toContain('m=video');
      expect(answerSdp).toContain('m=audio');

      await session.close();
    });

    it('should skip non-audio transceivers when selecting and preferring an injectable audio codec', async () => {
      const session = new WeriftWebRtcSession(1, { ...options });
      const remote = new RTCPeerConnection();
      // Video added before audio so the answering session encounters the non-audio transceiver first in the audio codec loop.
      remote.addTransceiver('video', { direction: 'sendonly' });
      remote.addTransceiver('audio', { direction: 'sendonly' });
      const offer = await remote.createOffer();
      await remote.setLocalDescription(offer);
      const offerSdp = remote.localDescription?.sdp ?? offer.sdp;
      await remote.close();

      const answerSdp = await session.createAnswer(offerSdp);

      expect(answerSdp).toContain('m=video');
      expect(answerSdp).toContain('m=audio');

      await session.close();
    });

    it('should create an SDP answer without an injectable audio codec when the remote offer only supports PCMU', async () => {
      type TestAudioState = { testAudioAttached: boolean; testAudioGenerator?: { killed: boolean } };
      const session = new WeriftWebRtcSession(1, { ...options });
      // A resolvable ffmpeg command would let a wrongly-defaulted Opus track slip through; asserting testAudioAttached
      // stays false below proves injection is skipped because no codec was negotiated, not because ffmpeg is missing.
      mockResolvableFfmpeg();
      const offerSdp = await createPcmuOnlyRemoteOfferSdp();

      const answerSdp = await session.createAnswer(offerSdp);

      expect(answerSdp).toContain('m=audio');
      expect(answerSdp.toLowerCase()).not.toContain('opus');
      expect((session as unknown as TestAudioState).testAudioAttached).toBe(false);
      expect((session as unknown as TestAudioState).testAudioGenerator).toBeUndefined();

      await session.close();
    });

    it('should not treat a non-injectable codec as preferred when creating an offer for a pre-existing transceiver', async () => {
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      const transceiver = session.peerConnection.addTransceiver('video', { direction: 'sendonly' });
      transceiver.codecs = [new RTCRtpCodecParameters({ mimeType: 'video/VP9', clockRate: 90000, payloadType: 98 })];

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');

      await session.close();
    });

    it('should only adjust the video transceiver(s) that actually have the preferred codec available', async () => {
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      const withPreferredCodec = session.peerConnection.addTransceiver('video', { direction: 'sendonly' });
      withPreferredCodec.codecs = [new RTCRtpCodecParameters({ mimeType: 'video/VP8', clockRate: 90000, payloadType: 96 })];
      const withoutPreferredCodec = session.peerConnection.addTransceiver('video', { direction: 'sendonly' });
      withoutPreferredCodec.codecs = [new RTCRtpCodecParameters({ mimeType: 'video/VP9', clockRate: 90000, payloadType: 98 })];

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');

      await session.close();
    });

    it('should only adjust the audio transceiver(s) that actually have the preferred codec available', async () => {
      const session = new WeriftWebRtcSession(1, { ...options });

      const remote = new RTCPeerConnection();
      // Two audio m-lines: the first offers Opus and PCMU (the default), the second is restricted to PCMU only, so
      // after negotiation only one of the resulting local audio transceivers ends up with an injectable Opus codec.
      remote.addTransceiver('audio', { direction: 'sendonly' });
      const pcmuOnlyTransceiver = remote.addTransceiver('audio', { direction: 'sendonly' });
      pcmuOnlyTransceiver.codecs = [new RTCRtpCodecParameters({ mimeType: 'audio/PCMU', clockRate: 8000, payloadType: 0 })];
      const offer = await remote.createOffer();
      await remote.setLocalDescription(offer);
      const offerSdp = remote.localDescription?.sdp ?? offer.sdp;
      await remote.close();

      const answerSdp = await session.createAnswer(offerSdp);

      expect(answerSdp.match(/m=audio/g)).toHaveLength(2);

      await session.close();
    });
  });

  describe('answering an offer with no video media', () => {
    it('should create an SDP answer without attempting video codec selection when the remote offer has no video transceiver', async () => {
      const session = new WeriftWebRtcSession(1, { ...options });
      const remote = new RTCPeerConnection();
      remote.addTransceiver('audio', { direction: 'sendonly' });
      const offer = await remote.createOffer();
      await remote.setLocalDescription(offer);
      const offerSdp = remote.localDescription?.sdp ?? offer.sdp;
      await remote.close();

      const answerSdp = await session.createAnswer(offerSdp);

      expect(answerSdp).toContain('m=audio');
      expect(answerSdp).not.toContain('m=video');

      await session.close();
    });
  });

  describe('per-session webcam resolution', () => {
    it('should use the configured per-session resolution when it names a supported resolution', async () => {
      options.videoResolution = '1280x720';
      options.videoSource = 'webcam';
      options.videoSourceDevice = '/dev/video0';
      const session = new WeriftWebRtcSession(1, { ...options });

      const sdp = await session.createAnswer(await createRemoteOfferSdp());

      expect(sdp).toContain('m=video');

      await session.close();
    });
  });

  describe('missing ffmpeg dependency', () => {
    it('should still negotiate a video transceiver but not inject a track when ffmpeg cannot be resolved', async () => {
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      vi.mocked(hasFfmpeg).mockReturnValue(false);

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');

      await session.close();
    });

    it('should still negotiate an audio transceiver but not inject a track when ffmpeg cannot be resolved', async () => {
      const session = new WeriftWebRtcSession(1, { ...options });
      vi.mocked(hasFfmpeg).mockReturnValue(false);
      const offerSdp = await createRemoteAudioOfferSdp();

      const answerSdp = await session.createAnswer(offerSdp);

      expect(answerSdp).toContain('m=audio');

      await session.close();
    });
  });

  describe('video track injection lifecycle', () => {
    it('should attach a default VP8 video track only once when no codec is already preferred', async () => {
      type TestVideoState = { testVideoAttached: boolean; testVideoGenerator?: { killed: boolean } };
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      mockResolvableFfmpeg();

      const firstSdp = await session.createOffer();
      const secondSdp = await session.createOffer();

      expect(firstSdp).toContain('m=video');
      expect(secondSdp).toContain('m=video');
      expect((session as unknown as TestVideoState).testVideoAttached).toBe(true);
      expect((session as unknown as TestVideoState).testVideoGenerator).toBeDefined();

      await session.close();
    });

    it.each([
      ['VP8', new RTCRtpCodecParameters({ mimeType: 'video/VP8', clockRate: 90000, payloadType: 96 })],
      ['H264', new RTCRtpCodecParameters({ mimeType: 'video/H264', clockRate: 90000, payloadType: 97 })],
    ])('should attach and clean up a %s video track when command resolution succeeds', async (_name, codec) => {
      type TestVideoState = { testVideoAttached: boolean; testVideoGenerator?: { killed: boolean } };
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      mockResolvableFfmpeg();
      const transceiver = session.peerConnection.addTransceiver('video', { direction: 'sendonly' });
      transceiver.codecs = [codec];

      const sdp = await session.createOffer();

      expect(sdp).toContain('m=video');
      expect((session as unknown as TestVideoState).testVideoAttached).toBe(true);
      expect((session as unknown as TestVideoState).testVideoGenerator).toBeDefined();

      await session.close();

      expect((session as unknown as TestVideoState).testVideoAttached).toBe(false);
      expect((session as unknown as TestVideoState).testVideoGenerator).toBeUndefined();
    });
  });

  describe('media pause', () => {
    it('should keep a track attached while paused detached until media is resumed', async () => {
      const session = new WeriftWebRtcSession(1, { ...options, offerAudio: false });
      const tracks = (): unknown[] => session.peerConnection.getSenders().flatMap((sender) => (sender.track ? [sender.track] : []));
      const addTrack = vi.spyOn(session.peerConnection, 'addTrack');

      await session.setMediaPaused(true);
      await session.createOffer();
      expect(addTrack).toHaveBeenCalledTimes(1);
      expect(tracks()).toEqual([]);

      await session.setMediaPaused(false);
      expect(tracks()).toHaveLength(1);
      expect(tracks()[0]).toBe(addTrack.mock.calls[0]?.[0]);

      await session.close();
    });

    it('should leave the attached track in place when media is resumed without having been paused', async () => {
      const session = new WeriftWebRtcSession(1, { ...options, offerAudio: false });
      await session.createOffer();
      const tracks = session.peerConnection.getSenders().map((sender) => sender.track);
      expect(tracks.some((track) => track)).toBe(true);

      await session.setMediaPaused(false);

      session.peerConnection.getSenders().forEach((sender, index) => expect(sender.track).toBe(tracks[index]));

      await session.close();
    });
  });

  describe('ffmpeg generator exit logging', () => {
    type GeneratorState = { testVideoGenerator?: ChildProcess; testAudioGenerator?: ChildProcess };

    /** Makes runFfmpeg return an in-memory fake process that stays alive until killed, like a real ffmpeg generator. */
    function mockStreamingFfmpeg(): void {
      vi.mocked(hasFfmpeg).mockReturnValue(true);
      vi.mocked(runFfmpeg).mockImplementation(() => createFakeFfmpeg());
    }

    /**
     * Creates a session with an attached video generator.
     *
     * @returns {Promise<WeriftWebRtcSession>} The session.
     */
    async function createVideoSession(): Promise<WeriftWebRtcSession> {
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      const transceiver = session.peerConnection.addTransceiver('video', { direction: 'sendonly' });
      transceiver.codecs = [new RTCRtpCodecParameters({ mimeType: 'video/VP8', clockRate: 90000, payloadType: 96 })];
      await session.createOffer();
      return session;
    }

    it('should log the stop of a generator and not warn when the session closes it', async () => {
      mockStreamingFfmpeg();
      const session = await createVideoSession();
      const generator = (session as unknown as GeneratorState).testVideoGenerator;
      expect(generator).toBeDefined();
      const exited = new Promise((resolve) => generator?.once('exit', resolve));
      loggerWarnSpy.mockClear();

      await session.close();
      await exited;

      expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`Stopping ffmpeg video generator (pid ${generator?.pid})`));
      expect(loggerWarnSpy).not.toHaveBeenCalledWith(expect.stringContaining('exited unexpectedly'));
    });

    it('should log an unknown pid when the stopped generator never spawned', async () => {
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: false, offerAudio: false });
      const kill = vi.fn();
      (session as unknown as { testVideoGenerator?: unknown }).testVideoGenerator = { pid: undefined, kill };
      loggerDebugSpy.mockClear();

      await session.close();

      expect(kill).toHaveBeenCalledWith('SIGTERM');
      expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('Stopping ffmpeg video generator (pid unknown)'));
    });

    it('should warn when a video generator is killed while its track is attached', async () => {
      mockStreamingFfmpeg();
      const session = await createVideoSession();
      loggerWarnSpy.mockClear();

      (session as unknown as GeneratorState).testVideoGenerator?.kill('SIGKILL');

      await vi.waitFor(() =>
        expect(loggerWarnSpy).toHaveBeenCalledWith(
          expect.stringContaining('Ffmpeg video generator exited unexpectedly with signal SIGKILL: the video track carries no more media'),
        ),
      );
      await session.close();
    });

    it('should warn when an audio generator exits on its own while its track is attached', async () => {
      const generator = createFakeFfmpeg();
      vi.mocked(hasFfmpeg).mockReturnValue(true);
      vi.mocked(runFfmpeg).mockReturnValueOnce(generator);
      const session = new WeriftWebRtcSession(1, { ...options });
      loggerWarnSpy.mockClear();

      await session.createAnswer(await createRemoteAudioOfferSdp());
      expect((session as unknown as GeneratorState).testAudioGenerator).toBe(generator);
      generator.emit('exit', 1, null);

      expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Ffmpeg audio generator exited unexpectedly with code 1'));
      await session.close();
      expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('Stopping ffmpeg audio generator'));
    });
  });

  describe('audio track injection lifecycle', () => {
    it('should not attach a second test audio track when creating a subsequent answer on the same session', async () => {
      type TestAudioState = { testAudioAttached: boolean; testAudioGenerator?: { killed: boolean } };
      const session = new WeriftWebRtcSession(1, { ...options });
      mockResolvableFfmpeg();
      const offerSdp = await createRemoteAudioOfferSdp();

      await session.createAnswer(offerSdp);
      const answerSdp = await session.createAnswer(offerSdp);

      expect(answerSdp).toContain('m=audio');
      expect((session as unknown as TestAudioState).testAudioAttached).toBe(true);
      expect((session as unknown as TestAudioState).testAudioGenerator).toBeDefined();

      await session.close();

      expect((session as unknown as TestAudioState).testAudioAttached).toBe(false);
      expect((session as unknown as TestAudioState).testAudioGenerator).toBeUndefined();
    });
  });

  describe('ffmpeg generator stderr logging', () => {
    it('should log the ffmpeg generator stderr at debug level', async () => {
      loggerDebugSpy.mockClear();
      const generator = createFakeFfmpeg();
      vi.mocked(hasFfmpeg).mockReturnValue(true);
      vi.mocked(runFfmpeg).mockReturnValueOnce(generator);
      const session = new WeriftWebRtcSession(1, { ...options });
      const offerSdp = await createRemoteAudioOfferSdp();

      await session.createAnswer(offerSdp);
      generator.stderr.emit('data', Buffer.from('Invalid argument\n'));

      expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('Ffmpeg audio generator: Invalid argument'));

      await session.close();
    });

    it('should ignore a whitespace-only stderr chunk and a generator with no stderr pipe', async () => {
      loggerDebugSpy.mockClear();
      const stderr = new EventEmitter();
      const withStderr = Object.assign(new EventEmitter(), { stderr, kill: vi.fn() }) as unknown as ChildProcess;
      const withoutStderr = Object.assign(new EventEmitter(), { stderr: null, kill: vi.fn() }) as unknown as ChildProcess;
      vi.mocked(hasFfmpeg).mockReturnValue(true);
      vi.mocked(runFfmpeg).mockReturnValueOnce(withStderr).mockReturnValueOnce(withoutStderr);

      const first = new WeriftWebRtcSession(1, { ...options });
      await first.createAnswer(await createRemoteAudioOfferSdp());
      stderr.emit('data', Buffer.from('  \n'));

      // The second session's generator exposes no stderr pipe at all, so nothing is attached to it.
      const second = new WeriftWebRtcSession(2, { ...options });
      await second.createAnswer(await createRemoteAudioOfferSdp());

      expect(loggerDebugSpy).not.toHaveBeenCalledWith(expect.stringContaining('Ffmpeg audio generator:'));

      await first.close();
      await second.close();
    });
  });

  describe('process exit cleanup', () => {
    it('should kill a leftover ffmpeg process when the process emits exit', async () => {
      type SessionState = { testVideoGenerator?: ChildProcess };
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      mockResolvableFfmpeg();

      await session.createOffer();
      const videoGenerator = (session as unknown as SessionState).testVideoGenerator;

      if (!videoGenerator) throw new Error('videoGenerator was not attached');
      const killSpy = vi.spyOn(videoGenerator, 'kill');

      process.emit('exit', 0);

      expect(killSpy).toHaveBeenCalledWith('SIGTERM');

      await session.close();
    });

    it('should not throw when the process emits exit for a session with no leftover ffmpeg process', async () => {
      const session = new WeriftWebRtcSession(1, { ...options });

      expect(() => process.emit('exit', 0)).not.toThrow();

      await session.close();
    });
  });

  describe('DTLS-triggered auto-close', () => {
    it('should close the session once a DTLS transport reaches closed on its own', async () => {
      type DtlsTransportState = { setState(state: string, emitEvent?: boolean): void };
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      const closeSpy = vi.spyOn(session, 'close');
      await session.createOffer();
      const [dtlsTransport] = session.peerConnection.dtlsTransports;
      if (!dtlsTransport) throw new Error('no DTLS transport negotiated');

      (dtlsTransport as unknown as DtlsTransportState).setState('closed');

      await vi.waitFor(() => expect(closeSpy).toHaveBeenCalledTimes(1));
      await closeSpy.mock.results[0]?.value;
      expect((session as unknown as { closing: boolean }).closing).toBe(true);
    });

    it('should close the session once a DTLS transport reaches failed on its own', async () => {
      type DtlsTransportState = { setState(state: string, emitEvent?: boolean): void };
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      const closeSpy = vi.spyOn(session, 'close');
      await session.createOffer();
      const [dtlsTransport] = session.peerConnection.dtlsTransports;
      if (!dtlsTransport) throw new Error('no DTLS transport negotiated');

      (dtlsTransport as unknown as DtlsTransportState).setState('failed');

      await vi.waitFor(() => expect(closeSpy).toHaveBeenCalledTimes(1));
      await closeSpy.mock.results[0]?.value;
    });

    it('should not call close a second time when a normal close() itself drives the DTLS transport to closed', async () => {
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      const closeSpy = vi.spyOn(session, 'close');
      await session.createOffer();

      await session.close();

      // A normal close() also stops the DTLS transports (see the doc comment on `closing`), which must not re-enter
      // close() a second time via the same onStateChange subscription that drives the auto-close above.
      expect(closeSpy).toHaveBeenCalledTimes(1);
    });

    it('should not auto-close when werift closes a DTLS transport during a description operation', async () => {
      type DtlsTransportState = { setState(state: string, emitEvent?: boolean): void };
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      const closeSpy = vi.spyOn(session, 'close');
      await session.createOffer();
      const [dtlsTransport] = session.peerConnection.dtlsTransports;
      if (!dtlsTransport) throw new Error('no DTLS transport negotiated');
      // Simulates werift 0.26.0 stopping a transport inside setRemoteDescription (commit / cleanupInitialProvisional).
      vi.spyOn(session.peerConnection, 'setRemoteDescription').mockImplementationOnce(async () => {
        (dtlsTransport as unknown as DtlsTransportState).setState('closed');
      });

      await session.applyAnswer('v=0 o=- answer');

      expect(closeSpy).not.toHaveBeenCalled();
      await session.close();
    });

    it('should not auto-close when a DTLS transport no longer in use reaches closed', async () => {
      type DtlsTransportState = { setState(state: string, emitEvent?: boolean): void };
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false });
      const closeSpy = vi.spyOn(session, 'close');
      await session.createOffer();
      const [dtlsTransport] = session.peerConnection.dtlsTransports;
      if (!dtlsTransport) throw new Error('no DTLS transport negotiated');
      const dtlsTransportsSpy = vi.spyOn(session.peerConnection, 'dtlsTransports', 'get').mockReturnValue([]);

      (dtlsTransport as unknown as DtlsTransportState).setState('closed');

      expect(closeSpy).not.toHaveBeenCalled();
      dtlsTransportsSpy.mockRestore();
      await session.close();
    });
  });

  describe('self-close notification and connect timeout', () => {
    type DtlsTransportState = { setState(state: string, emitEvent?: boolean): void };
    type TimerState = { iceFailureTimeout?: NodeJS.Timeout; connectTimeout?: NodeJS.Timeout; dtlsCloseNotification?: NodeJS.Timeout; armConnectTimeout(): void };
    const timer = (session: WeriftWebRtcSession): TimerState => session as unknown as TimerState;

    it('should close once when ICE fails after connecting and does not recover within the grace period', async () => {
      const onSelfClose = vi.fn();
      const session = new WeriftWebRtcSession(1, { ...options }, { onSelfClose, iceFailureGraceMs: 25 });
      const close = vi.spyOn(session, 'close');
      const pc = session.peerConnection;
      pc.iceConnectionStateChange.execute('failed');
      expect(timer(session).iceFailureTimeout).toBeUndefined();
      pc.connectionStateChange.execute('connected');
      pc.iceConnectionStateChange.execute('disconnected');
      expect(timer(session).iceFailureTimeout).toBeUndefined();

      pc.iceConnectionStateChange.execute('failed');
      const pending = timer(session).iceFailureTimeout;
      expect(pending?.hasRef()).toBe(false);
      pc.iceConnectionStateChange.execute('failed');
      expect(timer(session).iceFailureTimeout).toBe(pending);
      expect(close).not.toHaveBeenCalled();

      await vi.waitFor(() => expect(onSelfClose).toHaveBeenCalledExactlyOnceWith(session, 'iceFailed'));
      await close.mock.results[0]?.value;
      expect(close).toHaveBeenCalledTimes(1);
      expect(timer(session).iceFailureTimeout).toBeUndefined();
    });

    it('should cancel pending ICE failure on recovery or owner close', async () => {
      const onSelfClose = vi.fn();
      const session = new WeriftWebRtcSession(1, { ...options }, { onSelfClose });
      const pc = session.peerConnection;
      pc.connectionStateChange.execute('connected');
      for (const recovery of ['connected', 'completed'] as const) {
        pc.iceConnectionStateChange.execute('failed');
        expect(timer(session).iceFailureTimeout).toBeDefined();
        expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('Waiting 5000ms for ICE to recover on session 1'));
        pc.iceConnectionStateChange.execute(recovery);
        expect(timer(session).iceFailureTimeout).toBeUndefined();
      }
      pc.iceConnectionStateChange.execute('failed');
      await session.close();
      expect(timer(session).iceFailureTimeout).toBeUndefined();
      expect(onSelfClose).not.toHaveBeenCalled();
    });

    it('should notify onSelfClose with the session at once when a DTLS transport reaches failed on its own', async () => {
      const onSelfClose = vi.fn();
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false }, { onSelfClose });
      const closeSpy = vi.spyOn(session, 'close');
      await session.createOffer();
      const [dtlsTransport] = session.peerConnection.dtlsTransports;
      if (!dtlsTransport) throw new Error('no DTLS transport negotiated');

      session.peerConnection.connectionStateChange.execute('connected');
      session.peerConnection.iceConnectionStateChange.execute('failed');
      expect(timer(session).iceFailureTimeout).toBeDefined();
      (dtlsTransport as unknown as DtlsTransportState).setState('failed');
      expect(timer(session).iceFailureTimeout).toBeUndefined();

      expect(onSelfClose).toHaveBeenCalledExactlyOnceWith(session, 'dtlsFailed');
      // The session is already closing when the owner is notified.
      expect((session as unknown as { closing: boolean }).closing).toBe(true);
      expect((session as unknown as TimerState).dtlsCloseNotification).toBeUndefined();
      await closeSpy.mock.results[0]?.value;
      expect((session as unknown as TimerState).connectTimeout).toBeUndefined();
    });

    it('should close at once but notify onSelfClose only after the grace period when a DTLS transport reaches closed on its own', async () => {
      const onSelfClose = vi.fn();
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false }, { onSelfClose, dtlsCloseGraceMs: 25 });
      const closeSpy = vi.spyOn(session, 'close');
      await session.createOffer();
      const [dtlsTransport] = session.peerConnection.dtlsTransports;
      if (!dtlsTransport) throw new Error('no DTLS transport negotiated');

      (dtlsTransport as unknown as DtlsTransportState).setState('closed');

      expect(closeSpy).toHaveBeenCalledTimes(1);
      expect((session as unknown as { closing: boolean }).closing).toBe(true);
      expect(onSelfClose).not.toHaveBeenCalled();
      expect((session as unknown as TimerState).dtlsCloseNotification?.hasRef()).toBe(false);
      expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('Waiting 25ms for the controller to end session 1 before releasing it'));
      await vi.waitFor(() => expect(onSelfClose).toHaveBeenCalledExactlyOnceWith(session, 'dtlsClosed'));
      expect((session as unknown as TimerState).dtlsCloseNotification).toBeUndefined();
    });

    it('should not notify onSelfClose when the owner closes the session within the DTLS close grace period', async () => {
      const onSelfClose = vi.fn();
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false }, { onSelfClose });
      await session.createOffer();
      const [dtlsTransport] = session.peerConnection.dtlsTransports;
      if (!dtlsTransport) throw new Error('no DTLS transport negotiated');

      (dtlsTransport as unknown as DtlsTransportState).setState('closed');
      expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining(`Waiting ${WeriftWebRtcSession.DEFAULT_DTLS_CLOSE_GRACE_MS}ms for the controller to end session 1`));
      expect((session as unknown as TimerState).dtlsCloseNotification).toBeDefined();

      // The controller's EndSession, right after it closed its connection.
      await session.close();

      expect((session as unknown as TimerState).dtlsCloseNotification).toBeUndefined();
      expect(onSelfClose).not.toHaveBeenCalled();
    });

    it('should not notify onSelfClose for a close() made by the owner', async () => {
      const onSelfClose = vi.fn();
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false }, { onSelfClose });
      await session.createOffer();
      expect((session as unknown as TimerState).connectTimeout?.hasRef()).toBe(false);

      await session.close();

      expect((session as unknown as TimerState).connectTimeout).toBeUndefined();
      expect(onSelfClose).not.toHaveBeenCalled();
    });

    it('should close with answerTimeout when a local offer is not answered within the connect timeout', async () => {
      const onSelfClose = vi.fn();
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false }, { onSelfClose, connectTimeoutMs: 25 });
      const closeSpy = vi.spyOn(session, 'close');
      await session.createOffer();

      await vi.waitFor(() => expect(onSelfClose).toHaveBeenCalledExactlyOnceWith(session, 'answerTimeout'));
      await closeSpy.mock.results[0]?.value;
      expect(closeSpy).toHaveBeenCalledTimes(1);
    });

    it('should close with connectTimeout when the offer/answer exchange completed but the peer connection never connected', async () => {
      const onSelfClose = vi.fn();
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false }, { onSelfClose, connectTimeoutMs: 100 });
      const closeSpy = vi.spyOn(session, 'close');
      const offerSdp = await session.createOffer();
      const remote = new RTCPeerConnection();
      try {
        await remote.setRemoteDescription({ type: 'offer', sdp: offerSdp });
        await session.applyAnswer((await remote.createAnswer()).sdp);
      } finally {
        await remote.close();
      }

      await vi.waitFor(() => expect(onSelfClose).toHaveBeenCalledExactlyOnceWith(session, 'connectTimeout'), { timeout: 5_000 });
      await closeSpy.mock.results[0]?.value;
    });

    it('should close with connectTimeout when a remote offer was answered but the peer connection never connected', async () => {
      const onSelfClose = vi.fn();
      const session = new WeriftWebRtcSession(1, { ...options }, { onSelfClose, connectTimeoutMs: 25 });
      const closeSpy = vi.spyOn(session, 'close');
      await session.createAnswer(await createRemoteOfferSdp());

      await vi.waitFor(() => expect(onSelfClose).toHaveBeenCalledExactlyOnceWith(session, 'connectTimeout'), { timeout: 5_000 });
      await closeSpy.mock.results[0]?.value;
    });

    it('should stop the connect timer once the peer connection connects and not arm it again on a renegotiation', async () => {
      const onSelfClose = vi.fn();
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false }, { onSelfClose, connectTimeoutMs: 25 });
      await session.createOffer();
      expect((session as unknown as TimerState).connectTimeout).toBeDefined();

      session.peerConnection.connectionStateChange.execute('connected');
      expect((session as unknown as TimerState).connectTimeout).toBeUndefined();
      await session.createOffer();
      expect((session as unknown as TimerState).connectTimeout).toBeUndefined();

      await new Promise((resolve) => setTimeout(resolve, 75));
      expect(onSelfClose).not.toHaveBeenCalled();
      await session.close();
    });

    it('should not arm the connect timer on a closing session', async () => {
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: false, offerAudio: false });
      await session.close();

      (session as unknown as TimerState).armConnectTimeout();

      expect((session as unknown as TimerState).connectTimeout).toBeUndefined();
    });

    it('should log an error thrown by onSelfClose and still close the session', async () => {
      const onSelfClose = vi.fn(() => {
        throw new Error('hook failed');
      });
      const session = new WeriftWebRtcSession(1, { ...options, offerVideo: true, offerAudio: false }, { onSelfClose });
      const closeSpy = vi.spyOn(session, 'close');
      await session.createOffer();
      const [dtlsTransport] = session.peerConnection.dtlsTransports;
      if (!dtlsTransport) throw new Error('no DTLS transport negotiated');

      (dtlsTransport as unknown as DtlsTransportState).setState('failed');

      expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Self-close hook failed for session 1 (dtlsFailed): hook failed'));
      await closeSpy.mock.results[0]?.value;
      expect(closeSpy).toHaveBeenCalledTimes(1);
      loggerErrorSpy.mockClear();
    });
  });
});
