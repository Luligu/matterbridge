/**
 * @file apps/frontend/src/viewport.ts
 * @description Viewport thresholds and current size shared by frontend components.
 * @author Luca Liguori
 * @created 2026-06-26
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

// Viewport thresholds and current size. Leaf module (imports nothing) so components can share these without import cycles.

export const MOBILE_WIDTH_THRESHOLD = 1200;
export const MOBILE_HEIGHT_THRESHOLD = 900;

export let viewportWidth: number;
export let viewportHeight: number;

/**
 * Update the current viewport size.
 * @param {number} width - The current viewport width in pixels.
 * @param {number} height - The current viewport height in pixels.
 */
export function setViewport(width: number, height: number): void {
  viewportWidth = width;
  viewportHeight = height;
}
