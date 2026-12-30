/**
 * @file packages/core/src/devices/camera.ts
 * @description This file contains the Camera class.
 * @author Luca Liguori
 * @contributor Ludovic BOUÉ
 * @created 2026-07-13
 * @version 1.1.0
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

// @matter
import type { CameraAvSettingsUserLevelManagement } from '@matter/types/clusters/camera-av-settings-user-level-management';
import { CameraAvStreamManagement } from '@matter/types/clusters/camera-av-stream-management';
import { Identify } from '@matter/types/clusters/identify';
import { StreamUsage, ThreeLevelAuto, type Viewport } from '@matter/types/globals';

// Matterbridge
import { createDefaultCameraAvSettingsUserLevelManagementClusterServer } from '../behaviors/cameraAvSettingsUserLevelManagementServer.js';
import { createDefaultCameraAvStreamManagementClusterServer } from '../behaviors/cameraAvStreamManagementServer.js';
import { addWebRtcTransportRequestorClient } from '../behaviors/clients.js';
import { createDefaultWebRtcTransportProviderClusterServer } from '../behaviors/webRtcTransportProviderServer.js';
import type { WeriftOfferOptions } from '../behaviors/weriftSession.js';
import { camera, powerSource } from '../matterbridgeDeviceTypes.js';
import { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import type { MatterbridgeEndpointOptions } from '../matterbridgeEndpointTypes.js';

/**
 * Options for configuring a {@link Camera} instance.
 *
 * The CameraAvStreamManagement Video, Audio, Snapshot and optional Privacy, Watermark, OnScreenDisplay, NightVision, LocalStorage and ImageControl features, the optional mechanical PTZ
 * CameraAvSettingsUserLevelManagement cluster and the WebRtcTransportProvider cluster are implemented, together with
 * the WebRtcTransportRequestor client used to invoke Offer, Answer, ICECandidates and End on the peer.
 */
export interface CameraOptions extends MatterbridgeEndpointOptions {
  /** Identify time in seconds. Default: 0 */
  identifyTime?: number;
  /** Identify type. Default: Identify.IdentifyType.None (the Identify cluster will not be created) */
  identifyType?: Identify.IdentifyType;

  /** Power source type. Default: Wired (with None, the Power Source cluster will not be created) */
  powerSourceType?: 'Rechargeable' | 'Replaceable' | 'Battery' | 'Wired' | 'None';

  /** Indicates whether the camera has a mechanical pan-tilt-zoom (PTZ) mechanism */
  ptz?: boolean;

  /** Expose the writable recording and livestream privacy controls (PRIV). Default: true, both controls initially off. */
  privacy?: boolean;
  /** Expose watermark control on video and snapshot streams. Matterbridge does not draw the watermark. Default: false. */
  watermark?: boolean;
  /** Expose on-screen display control on video and snapshot streams. Matterbridge does not draw the overlay. Default: false. */
  osd?: boolean;
  /** Expose night vision controls (NV). Default: false. */
  nightVision?: boolean;
  /** Expose local storage recording controls (STOR). Default: false. */
  storage?: boolean;
  /** Expose image rotation and horizontal and vertical flip controls (ICTL, Matter 1.6.1 Application Cluster § 11.2.5.6). Default: false. */
  imageControl?: boolean;
  /** Initial physical privacy switch state. Omit to leave out the read-only attribute, independent of PRIV. */
  hardPrivacyModeOn?: boolean;
  /** Indicates whether the status light is enabled. Default: true */
  statusLightEnabled?: boolean;
  /** Indicates the brightness level of the status light. Default: ThreeLevelAuto.Auto */
  statusLightBrightness?: ThreeLevelAuto;

  /** Indicates the maximum size, in bytes, of the content buffer used for pre-roll, queued transmissions and metadata */
  maxContentBufferSize?: number;
  /** Indicates the maximum network bandwidth, in bits per second, that the device would consume for the transmission of its media streams */
  maxNetworkBandwidth?: number;
  /** Indicates the list of stream usages that are supported by the camera */
  supportedStreamUsages?: StreamUsage[];
  /** Indicates the ranked stream usage priorities; only usages found in supportedStreamUsages can be included */
  streamUsagePriorities?: StreamUsage[];
  /** Indicates the maximum number of concurrent encoders supported by the camera */
  maxConcurrentEncoders?: number;
  /** Indicates the maximum data rate, in encoded pixels per second, that the camera can produce */
  maxEncodedPixelRate?: number;
  /** Indicates the video sensor parameters for the camera */
  videoSensorParams?: CameraAvStreamManagement.VideoSensorParams;
  /** Indicates the minimum resolution, in pixels, that the camera allows for its viewport */
  minViewportResolution?: CameraAvStreamManagement.VideoResolution;
  /** Indicates the rate distortion trade-off points between resolution, frame rate and bitrate for each supported hardware encoder */
  rateDistortionTradeOffPoints?: CameraAvStreamManagement.RateDistortionTradeOffPoints[];
  /** Indicates the current logical frame rate of the sensor in frames per second */
  currentFrameRate?: number;
  /** Indicates the viewport to apply to all streams */
  viewport?: Viewport;
  /** Indicates the audio capabilities of the microphone in terms of the codec used, supported sample rates and the number of channels */
  microphoneCapabilities?: CameraAvStreamManagement.AudioCapabilities;
  /** Indicates the list of supported snapshot capabilities */
  snapshotCapabilities?: CameraAvStreamManagement.SnapshotCapabilities[];

  /** Indicates the minimum value for the mechanical pan, in angular degrees */
  panMin?: number;
  /** Indicates the maximum value for the mechanical pan, in angular degrees */
  panMax?: number;
  /** Indicates the minimum value for the mechanical tilt, in angular degrees */
  tiltMin?: number;
  /** Indicates the maximum value for the mechanical tilt, in angular degrees */
  tiltMax?: number;
  /** Indicates the maximum value for the mechanical zoom */
  zoomMax?: number;
  /** Initial mechanical position. Omitted axes default to 0° pan, 0° tilt and 1× zoom. */
  mptzPosition?: CameraAvSettingsUserLevelManagement.Mptz;
  /** Indicates the maximum number of presets for the mechanical pan, tilt and zoom */
  maxPresets?: number;

  /** Options for the werift WebRTC peer connection used by the WebRtcTransportProvider cluster. Default: both media kinds enabled with source injection disabled */
  weriftOfferOptions?: WeriftOfferOptions;
}

/**
 * Matterbridge endpoint representing a camera device.
 */
export class Camera extends MatterbridgeEndpoint {
  /**
   * Creates an instance of the Camera class.
   *
   * A Camera device implements CameraAvStreamManagement with Video, Audio and Snapshot, and uses
   * WebRtcTransportProvider to transport captured media. See {@link CameraOptions} for optional features.
   *
   * @param {string} name - The name of the camera.
   * @param {string} serial - The serial number of the camera.
   * @param {CameraOptions} [options] - Optional configuration values. Missing fields use defaults.
   *
   * Options defaults:
   *  - identifyTime: 0
   *  - identifyType: Identify.IdentifyType.None (the Identify cluster will not be created)
   *
   *  - privacy: true
   *  - watermark: false
   *  - osd: false
   *  - nightVision: false
   *  - storage: false
   *  - imageControl: false (when enabled, imageRotation starts at 0 and both image flips start at false)
   *  - hardPrivacyModeOn: undefined
   *  - statusLightEnabled: true
   *  - statusLightBrightness: ThreeLevelAuto.Auto
   *  - maxContentBufferSize: 4194304 (4 MB)
   *  - maxNetworkBandwidth: 10000000 (10 Mbps)
   *  - supportedStreamUsages: [StreamUsage.LiveView, StreamUsage.Recording]
   *  - streamUsagePriorities: same as supportedStreamUsages
   *  - maxConcurrentEncoders: 1
   *  - maxEncodedPixelRate: 124416000 (1920x1080 @ 60 fps — must cover videoSensorParams' sensor resolution × maxFps, Matter 1.6.1 Application Cluster § 11.2.7.2; verified by TC_AVSM_2_13)
   *  - videoSensorParams: { sensorWidth: 1920, sensorHeight: 1080, maxFps: 60 } (the sensor's overall peak frame rate — Matter 1.6.1 Application Cluster § 11.2.6.6.3 — not tied to any one resolution; only achievable at lower resolutions in practice)
   *  - minViewportResolution: { width: 320, height: 240 }
   *  - rateDistortionTradeOffPoints: [{ resolution: 1920x1080, minBitRate: 1000000 }, { resolution: 1280x960, minBitRate: 700000 }, { resolution: 1280x720, minBitRate: 500000 }, { resolution: 640x480, minBitRate: 250000 }, { resolution: 640x360, minBitRate: 200000 }, { resolution: 320x240, minBitRate: 150000 }], each with codec: VideoCodec.H264, largest first (the CHIP AVSM tests allocate over MinViewportResolution..sensor size with the first entry's minBitRate, so the first entry must lie in that range)
   *  - currentFrameRate: 30
   *  - viewport: { x1: 0, y1: 0, x2: sensorWidth, y2: sensorHeight }
   *  - microphoneCapabilities: { maxNumberOfChannels: 1, supportedCodecs: [AudioCodec.Opus], supportedSampleRates: [48000], supportedBitDepths: [16] }
   *  - snapshotCapabilities: [{ resolution: 320x240 }, { resolution: 640x360 }, { resolution: 640x480 }, { resolution: 1280x720 }, { resolution: 1280x960 }, { resolution: 1920x1080 }], each with maxFrameRate: 10, imageCodec: ImageCodec.Jpeg, requiresEncodedPixels: false
   *
   *  - ptz: false (the CameraAvSettingsUserLevelManagement cluster will not be created)
   *  - panMin: -170, panMax: 170 (angular degrees)
   *  - tiltMin: -20, tiltMax: 90 (angular degrees)
   *  - zoomMax: 10
   *  - mptzPosition: { pan: 0, tilt: 0, zoom: 1 }
   *  - maxPresets: 5
   *  - weriftOfferOptions: { offerVideo: true, offerAudio: true, videoSource: 'none', audioSource: 'none' }
   *
   * @returns {Camera} The Camera instance.
   */
  constructor(name: string, serial: string, options: CameraOptions = {}) {
    const {
      identifyTime = 0,
      identifyType = Identify.IdentifyType.None,
      powerSourceType = 'Wired',
      ptz = false,
      privacy = true,
      watermark = false,
      osd = false,
      nightVision = false,
      storage = false,
      imageControl = false,
      hardPrivacyModeOn,
      statusLightEnabled = true,
      statusLightBrightness = ThreeLevelAuto.Auto,
      maxContentBufferSize = 4_194_304,
      maxNetworkBandwidth = 10_000_000,
      supportedStreamUsages = [StreamUsage.LiveView, StreamUsage.Recording],
      streamUsagePriorities = supportedStreamUsages,
      maxConcurrentEncoders = 1,
      maxEncodedPixelRate = 1920 * 1080 * 60,
      videoSensorParams = { sensorWidth: 1920, sensorHeight: 1080, maxFps: 60 },
      minViewportResolution = { width: 320, height: 240 },
      rateDistortionTradeOffPoints = [
        { codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 1920, height: 1080 }, minBitRate: 1_000_000 },
        { codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 1280, height: 960 }, minBitRate: 700_000 },
        { codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 1280, height: 720 }, minBitRate: 500_000 },
        { codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 640, height: 480 }, minBitRate: 250_000 },
        { codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 640, height: 360 }, minBitRate: 200_000 },
        { codec: CameraAvStreamManagement.VideoCodec.H264, resolution: { width: 320, height: 240 }, minBitRate: 150_000 },
      ],
      currentFrameRate = 30,
      viewport = { x1: 0, y1: 0, x2: videoSensorParams.sensorWidth, y2: videoSensorParams.sensorHeight },
      microphoneCapabilities = { maxNumberOfChannels: 1, supportedCodecs: [CameraAvStreamManagement.AudioCodec.Opus], supportedSampleRates: [48000], supportedBitDepths: [16] },
      snapshotCapabilities = [
        { resolution: { width: 320, height: 240 }, maxFrameRate: 10, imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg, requiresEncodedPixels: false },
        { resolution: { width: 640, height: 360 }, maxFrameRate: 10, imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg, requiresEncodedPixels: false },
        { resolution: { width: 640, height: 480 }, maxFrameRate: 10, imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg, requiresEncodedPixels: false },
        { resolution: { width: 1280, height: 720 }, maxFrameRate: 10, imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg, requiresEncodedPixels: false },
        { resolution: { width: 1280, height: 960 }, maxFrameRate: 10, imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg, requiresEncodedPixels: false },
        { resolution: { width: 1920, height: 1080 }, maxFrameRate: 10, imageCodec: CameraAvStreamManagement.ImageCodec.Jpeg, requiresEncodedPixels: false },
      ],
      panMin = -170,
      panMax = 170,
      tiltMin = -20,
      tiltMax = 90,
      zoomMax = 10,
      mptzPosition = {},
      maxPresets = 5,
      weriftOfferOptions,
      id,
      number,
      tagList,
      mode,
    } = options;
    super(powerSourceType === 'None' ? [camera] : [camera, powerSource], { id: id ?? `${name.replaceAll(' ', '')}-${serial.replaceAll(' ', '')}`, number, tagList, mode });
    if (identifyType !== Identify.IdentifyType.None) {
      this.createDefaultIdentifyClusterServer(identifyTime, identifyType);
    }
    switch (powerSourceType) {
      case 'Rechargeable':
        this.createDefaultPowerSourceRechargeableBatteryClusterServer();
        break;
      case 'Replaceable':
        this.createDefaultPowerSourceReplaceableBatteryClusterServer();
        break;
      case 'Battery':
        this.createDefaultPowerSourceBatteryClusterServer();
        break;
      case 'Wired':
        this.createDefaultPowerSourceWiredClusterServer();
        break;
      case 'None':
        break;
      // No default
    }
    this.createDefaultBasicInformationClusterServer(name, serial, 0xfff1, 'Matterbridge', 0x8000, 'Matterbridge Camera');
    createDefaultCameraAvStreamManagementClusterServer(this, {
      privacy,
      watermark,
      osd,
      nightVision,
      storage,
      imageControl,
      hardPrivacyModeOn,
      statusLightEnabled,
      statusLightBrightness,
      maxContentBufferSize,
      maxNetworkBandwidth,
      supportedStreamUsages,
      streamUsagePriorities,
      maxConcurrentEncoders,
      maxEncodedPixelRate,
      videoSensorParams,
      minViewportResolution,
      rateDistortionTradeOffPoints,
      currentFrameRate,
      viewport,
      microphoneCapabilities,
      snapshotCapabilities,
    });
    if (ptz) createDefaultCameraAvSettingsUserLevelManagementClusterServer(this, { panMin, panMax, tiltMin, tiltMax, zoomMax, mptzPosition, maxPresets });
    createDefaultWebRtcTransportProviderClusterServer(this, weriftOfferOptions);
    addWebRtcTransportRequestorClient(this);
    this.addRequiredClusters();
  }
}
