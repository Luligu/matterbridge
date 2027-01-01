/**
 * @file apps/frontend/src/utils/createDebouncer.ts
 * @description Creates a debounced runner with cancellation support.
 * @author Luca Liguori
 * @created 2025-10-24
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

export type DebouncedRunner = ((fn: () => void) => void) & { cancel: () => void };

export function createDebouncer(delay = 1000): DebouncedRunner {
  let handle: number | null = null;

  const run = (fn: () => void) => {
    if (handle !== null) {
      window.clearTimeout(handle);
    }
    handle = window.setTimeout(() => {
      fn();
      handle = null;
    }, delay);
  };

  const cancel = () => {
    if (handle !== null) {
      window.clearTimeout(handle);
      handle = null;
    }
  };

  return Object.assign(run, { cancel });
}
