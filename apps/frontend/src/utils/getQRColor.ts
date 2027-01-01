/**
 * @file apps/frontend/src/utils/getQRColor.ts
 * @description Determines the QR code color from Matter commissioning state.
 * @author Luca Liguori
 * @created 2025-09-20
 * @version 1.0.0
 * @license Apache-2.0
 *
 * Copyright 2025, 2026, 2027 Luca Liguori.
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

import { debug } from '../appState';
import { type ApiMatter } from './backendShared';

/**
 * Get the QR code color based on the matter's state.
 * @param {ApiMatter | undefined} matter - The matter broadcast object.
 * @returns {string} 'red' if no pairing code or not online, 'var(--primary-color)' if not commissioned but has pairing codes,
 *          'var(--secondary-color)' if commissioned but no active sessions or subscriptions,
 *          'var(--div-text-color)' otherwise.
 */
export function getQRColor(matter: ApiMatter | undefined): string {
  if (debug) console.log(`getQRColor (id: ${matter?.id}) received matter:`, matter ?? 'undefined');
  if (matter === undefined) return 'red';
  if (!matter.online) return 'red';
  if (!matter.qrPairingCode && !matter.manualPairingCode && !matter.fabricInformations && !matter.sessionInformations) return 'red';
  if (!matter.commissioned && matter.qrPairingCode && matter.manualPairingCode) return 'var(--primary-color)';

  let sessions = 0;
  let subscriptions = 0;
  for (const session of matter.sessionInformations ?? []) {
    if (session.fabric && session.isPeerActive) sessions++;
    if (session.numberOfActiveSubscriptions > 0) subscriptions += session.numberOfActiveSubscriptions;
  }
  if (matter.commissioned && matter.fabricInformations && matter.sessionInformations && (sessions === 0 || subscriptions === 0)) return 'var(--secondary-color)';
  return 'var(--div-text-color)';
}
