/**
 * @file apps/frontend/src/utils/theme.ts
 * @description Applies and resolves frontend theme preferences.
 * @author Luca Liguori
 * @created 2026-10-23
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

// The theme applied on the body frontend-theme attribute
export type FrontendTheme = 'classic' | 'light' | 'dark';

const DARK_QUERY = '(prefers-color-scheme: dark)';

// The media query followed by the 'auto' preference, null when not following it
let autoQuery: MediaQueryList | null = null;

// Re-apply the theme when the OS or browser color scheme changes
function handleColorSchemeChange(event: MediaQueryListEvent): void {
  document.body.setAttribute('frontend-theme', event.matches ? 'dark' : 'light');
}

/**
 * Resolve a stored theme preference to the theme applied on the body.
 * The 'auto' preference follows the OS or browser color scheme (dark or light).
 *
 * @param {string} preference The stored preference: 'classic', 'light', 'dark' or 'auto'.
 * @returns {FrontendTheme} The theme to apply. Unknown preferences resolve to 'dark'.
 */
export function resolveTheme(preference: string): FrontendTheme {
  if (preference === 'auto') return typeof window.matchMedia === 'function' && !window.matchMedia(DARK_QUERY).matches ? 'light' : 'dark';
  return preference === 'classic' || preference === 'light' ? preference : 'dark';
}

/**
 * Apply a theme preference to the body and, for 'auto', follow the OS or browser color scheme changes.
 * It is idempotent: calling it again replaces the previous color scheme listener.
 *
 * @param {string} preference The stored preference: 'classic', 'light', 'dark' or 'auto'.
 * @returns {FrontendTheme} The theme applied.
 */
export function applyThemePreference(preference: string): FrontendTheme {
  autoQuery?.removeEventListener('change', handleColorSchemeChange);
  autoQuery = null;
  if (preference === 'auto' && typeof window.matchMedia === 'function') {
    autoQuery = window.matchMedia(DARK_QUERY);
    autoQuery.addEventListener('change', handleColorSchemeChange);
  }
  const theme = resolveTheme(preference);
  document.body.setAttribute('frontend-theme', theme);
  return theme;
}
