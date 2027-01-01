/**
 * @file apps/frontend/src/utils/backendShared.ts
 * @description Shared frontend and backend types and runtime helpers.
 * @author Luca Liguori
 * @created 2026-03-20
 * @version 1.0.0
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

import type { WsMessage, WsMessageApiResponse } from '../../../../packages/types/src/frontendTypes';

// Keep this shim type-only for shared package exports.
// Frontend runtime helpers should stay local to avoid exposing package internals.
export type {
  WsMessageApiResponse,
  WsMessageApiRequest,
  WsMessageApiStateUpdate,
  WsMessageApiClustersResponse,
  WsMessageApiDevicesRequest,
  WsMessageErrorApiResponse,
  WsMessage,
} from '../../../../packages/types/src/frontendTypes';
export type {
  ApiPlugin,
  ApiDevice,
  ApiClusters,
  ApiMatter,
  ApiSettings,
  ApiSelectDevice,
  ApiSelectDeviceEntity,
  ApiSelectEntity,
  ApiSystemUpdate,
  MatterbridgeInformation,
  SystemInformation,
  Cluster,
  BridgeMode,
  BridgeStatus,
  RestartMode,
  VirtualMode,
} from '../../../../packages/types/src/matterbridgeTypes';

// Duplicated locally on purpose: these values are used at runtime by the frontend.
export const NODE_STORAGE_DIR = 'storage';
export const MATTER_STORAGE_DIR = 'matterstorage';

// Duplicated locally on purpose: this is only a frontend type guard.
export function isApiResponse(msg: WsMessage): msg is WsMessageApiResponse {
  return msg.id !== 0 && msg.src === 'Matterbridge' && msg.dst === 'Frontend';
}
