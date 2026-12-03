/**
 * @file packages/core/vitest/behaviors/webRtcTransportRequestorServer.test.ts
 * @description This file contains the tests for the MatterbridgeWebRtcTransportRequestorServer behavior.
 * @author Luca Liguori
 */

const NAME = 'WebRtcTransportRequestorServerBehavior';
const MATTER_PORT = 6007;
const MATTER_CREATE_ONLY = true;

import { WebRtcTransportRequestorServer } from '@matter/node/behaviors/web-rtc-transport-requestor';
import { CameraAvStreamManagement } from '@matter/types/clusters/camera-av-stream-management';
import { WebRtcTransportDefinitions } from '@matter/types/clusters/web-rtc-transport-definitions';
import { WebRtcTransportRequestor } from '@matter/types/clusters/web-rtc-transport-requestor';
import { StreamUsage } from '@matter/types/globals';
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
import { loggerErrorSpy, loggerFatalSpy, loggerLogSpy, loggerWarnSpy, setupTest } from '@matterbridge/test-utils/vitest/setup';
import { LogLevel } from 'node-ansi-logger';

import { createDefaultIntercomCameraAvStreamManagementClusterServer } from '../../src/behaviors/cameraAvStreamManagementServer.js';
import { addWebRtcTransportProviderClient, addWebRtcTransportRequestorClient } from '../../src/behaviors/clients.js';
import { createDefaultWebRtcTransportProviderClusterServer } from '../../src/behaviors/webRtcTransportProviderServer.js';
import { createDefaultWebRtcTransportRequestorClusterServer, MatterbridgeWebRtcTransportRequestorServer } from '../../src/behaviors/webRtcTransportRequestorServer.js';
import { Intercom } from '../../src/devices/intercom.js';
import { genericSwitch, intercom } from '../../src/matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../../src/matterbridgeEndpoint.js';

// Setup the test environment
await setupTest(NAME, false);

/** The payload used for all the signaling commands: each command reads only the fields it needs. */
const request = {
  webRtcSessionId: 1,
  sdp: 'sdp',
  iceCandidates: [{ candidate: 'candidate', sdpMid: null, sdpmLineIndex: null }],
  reason: WebRtcTransportDefinitions.WebRtcEndReason.IceFailed,
};

describe('MatterbridgeWebRtcTransportRequestorServer', () => {
  let device: Intercom;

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

  it('should create and register an intercom device using the MatterbridgeWebRtcTransportRequestorServer behavior', async () => {
    device = new Intercom('WebRtc Requestor Behavior', 'WEBRTC-REQUESTOR-BEHAVIOR');
    expect(device.behaviors.has(MatterbridgeWebRtcTransportRequestorServer)).toBeTruthy();

    expect(await addBridgedDevice(aggregator, device)).toBeTruthy();
    expect(device.getAttribute(WebRtcTransportRequestor, 'currentSessions')).toEqual([]);
  });

  it('should create the cluster server with no tracked sessions on a plain endpoint', async () => {
    const endpoint = new MatterbridgeEndpoint(intercom, { id: 'WebRtcRequestorClusterServer' });
    expect(createDefaultWebRtcTransportRequestorClusterServer(endpoint)).toBe(endpoint);
    expect(endpoint.behaviors.has(MatterbridgeWebRtcTransportRequestorServer)).toBeTruthy();

    // The other clusters and the Generic Switch component required by the Intercom device type
    const audioCapabilities = { maxNumberOfChannels: 1, supportedCodecs: [CameraAvStreamManagement.AudioCodec.Opus], supportedSampleRates: [48000], supportedBitDepths: [16] };
    createDefaultIntercomCameraAvStreamManagementClusterServer(endpoint, {
      maxContentBufferSize: 65_536,
      maxNetworkBandwidth: 128_000,
      supportedStreamUsages: [StreamUsage.LiveView],
      streamUsagePriorities: [StreamUsage.LiveView],
      microphoneCapabilities: audioCapabilities,
      speakerCapabilities: audioCapabilities,
      twoWayTalkSupport: CameraAvStreamManagement.TwoWayTalkSupportType.FullDuplex,
    });
    createDefaultWebRtcTransportProviderClusterServer(endpoint);
    addWebRtcTransportProviderClient(endpoint);
    addWebRtcTransportRequestorClient(endpoint);
    endpoint.addChildDeviceType('Switch', genericSwitch).createDefaultIdentifyClusterServer().createDefaultMomentarySwitchClusterServer();

    expect(await addBridgedDevice(aggregator, endpoint)).toBeTruthy();
    expect(endpoint.getAttribute(WebRtcTransportRequestor, 'currentSessions')).toEqual([]);
  });

  it.each(['offer', 'answer', 'iceCandidates', 'end'] as const)('should notify the %s subscribers only after the inherited handler succeeds', async (command) => {
    const listener = vi.fn();
    device.subscribeCommand(WebRtcTransportRequestor, command, listener, device.log);

    // The inherited handler needs an authenticated remote session to resolve the session id, so it is replaced here:
    // the command observable must be emitted after it, never before.
    const handler = vi.spyOn(WebRtcTransportRequestorServer.prototype, command).mockImplementation(async () => {
      expect(listener).not.toHaveBeenCalled();
    });

    try {
      await device.invokeBehaviorCommand(WebRtcTransportRequestor, command, request);

      expect(handler).toHaveBeenCalledWith(request);
      expect(loggerLogSpy).toHaveBeenCalledWith(
        LogLevel.INFO,
        expect.stringMatching(new RegExp(`^MatterbridgeWebRtcTransportRequestorServer: .* \\(endpoint ${device.id}\\.${device.number}\\)$`)),
      );
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith({
        command,
        cluster: 'webRtcTransportRequestor',
        request,
        endpoint: device,
        attributes: expect.anything(),
        context: expect.anything(),
      });

      // A command rejected by the inherited handler does not notify the subscribers.
      listener.mockClear();
      handler.mockRejectedValueOnce(new Error('Rejected signaling'));
      await expect(device.invokeBehaviorCommand(WebRtcTransportRequestor, command, request)).rejects.toThrow('Rejected signaling');

      expect(listener).not.toHaveBeenCalled();
    } finally {
      handler.mockRestore();
    }
  });

  it.each(['offer', 'answer', 'iceCandidates', 'end'] as const)('should not notify the %s subscribers when the inherited handler has no remote session', async (command) => {
    const listener = vi.fn();
    device.subscribeCommand(WebRtcTransportRequestor, command, listener, device.log);

    await expect(device.act(async (agent) => agent.get(MatterbridgeWebRtcTransportRequestorServer)[command](request))).rejects.toThrow(
      'This operation requires an authenticated remote session',
    );

    expect(listener).not.toHaveBeenCalled();
  });
});
