/**
 * @file packages/utils/src/validate.ts
 * @description This file contains the validation functions.
 * @author Luca Liguori
 * @created 2025-02-16
 * @version 1.1.0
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

import { logModuleLoaded } from './loader.js';

logModuleLoaded('Validate');

/**
 * Checks if a given string is a valid IPv4 address.
 *
 * @param {string} ipv4Address - The string to be checked.
 * @returns {boolean} - Returns true if the string is a valid IPv4 address, otherwise returns false.
 */
export function isValidIpv4Address(ipv4Address: string): boolean {
  const ipv4Regex =
    /^(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
  return ipv4Regex.test(ipv4Address);
}

/**
 * Checks if a value is a valid number within the specified range.
 *
 * @param {unknown} value - The value to be checked.
 * @param {number} min - The minimum value allowed (optional).
 * @param {number} max - The maximum value allowed (optional).
 * @returns {value is number} Returns true if the value is a valid number within the specified range, otherwise false.
 */
export function isValidNumber(value: unknown, min?: number, max?: number): value is number {
  if (value === undefined || value === null || typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) return false;
  if (min !== undefined && value < min) return false;
  if (max !== undefined && value > max) return false;
  return true;
}

/**
 * Checks if a value is a valid integer within the specified range.
 *
 * @param {unknown} value - The value to be checked.
 * @param {number} min - The minimum value allowed (optional).
 * @param {number} max - The maximum value allowed (optional).
 * @returns {value is number} Returns true if the value is a valid integer within the specified range, otherwise false.
 */
export function isValidInteger(value: unknown, min?: number, max?: number): value is number {
  return isValidNumber(value, min, max) && Number.isInteger(value);
}

/**
 * Checks if a value is a valid boolean.
 *
 * @param {unknown} value - The value to be checked.
 * @returns {value is boolean} `true` if the value is a valid boolean, `false` otherwise.
 */
export function isValidBoolean(value: unknown): value is boolean {
  return value !== undefined && value !== null && typeof value === 'boolean';
}

/**
 * Checks if a value is a valid string.
 *
 * @param {unknown} value - The value to be checked.
 * @param {number} minLength - The min string length (optional).
 * @param {number} maxLength - The max string length (optional).
 * @returns {value is string} A boolean indicating whether the value is a valid string.
 */
export function isValidString(value: unknown, minLength?: number, maxLength?: number): value is string {
  if (value === undefined || value === null || typeof value !== 'string') return false;
  if (minLength !== undefined && value.length < minLength) return false;
  if (maxLength !== undefined && value.length > maxLength) return false;
  return true;
}

/**
 * Checks if a string fits the specified UTF-8 byte limits.
 *
 * @param {unknown} value - The value to check.
 * @param {number} [minLength] - Minimum length in bytes.
 * @param {number} [maxLength] - Maximum length in bytes.
 * @returns {value is string} True if the value is a string within the inclusive limits.
 */
export function isValidStringUtf8(value: unknown, minLength?: number, maxLength?: number): value is string {
  if (typeof value !== 'string') return false;
  const length = Buffer.byteLength(value);
  if (minLength !== undefined && length < minLength) return false;
  if (maxLength !== undefined && length > maxLength) return false;
  return true;
}

/**
 * Checks if a value is a valid RegExp.
 *
 * @param {unknown} value - The value to be checked.
 * @returns {value is RegExp} A boolean indicating whether the value is a valid RegExp.
 */
export function isValidRegExp(value: unknown): value is RegExp {
  return value !== undefined && value !== null && value instanceof RegExp;
}

/**
 * Checks if a value is a valid object.
 *
 * @param {unknown} value - The value to be checked.
 * @param {number} minLength - The min number of keys (optional).
 * @param {number} maxLength - The max number of keys (optional).
 * @returns {value is object} A boolean indicating whether the value is a valid object.
 */
export function isValidObject(value: unknown, minLength?: number, maxLength?: number): value is object {
  if (value === undefined || value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  if (minLength !== undefined && keys.length < minLength) return false;
  if (maxLength !== undefined && keys.length > maxLength) return false;
  return true;
}

/**
 * Checks if a value is a valid array.
 *
 * @param {unknown} value - The value to be checked.
 * @param {number} minLength - The min number of elements (optional).
 * @param {number} maxLength - The max number of elements (optional).
 * @returns {value is unknown[]} A boolean indicating whether the value is a valid array.
 */
export function isValidArray(value: unknown, minLength?: number, maxLength?: number): value is unknown[] {
  if (value === undefined || value === null || !Array.isArray(value)) return false;
  if (minLength !== undefined && value.length < minLength) return false;
  if (maxLength !== undefined && value.length > maxLength) return false;
  return true;
}

/**
 * Checks if the given value is null.
 *
 * @param {unknown} value - The value to check.
 * @returns {value is null} `true` if the value is null, `false` otherwise.
 */
export function isValidNull(value: unknown): value is null {
  return value === null;
}

/**
 * Checks if a value is undefined.
 *
 * @param {unknown} value - The value to check.
 * @returns {value is undefined} `true` if the value is undefined, `false` otherwise.
 */
export function isValidUndefined(value: unknown): value is undefined {
  return value === undefined;
}

/**
 * Checks if a value is a valid Promise.
 *
 * @param {unknown} value - The value to check.
 * @returns {value is Promise<unknown>} `true` if the value is a Promise, `false` otherwise.
 */
export function isValidPromise(value: unknown): value is Promise<unknown> {
  return value !== undefined && value !== null && value instanceof Promise;
}

/**
 * Converts a semantic version string like "6.11.0-1011-raspi" to a numeric version code like 61100.
 * Format: major * 10000 + minor * 100 + patch
 *
 * @param {string} versionString The version string to parse
 * @returns {number | undefined} A numeric version code or undefined if parsing fails
 */
export function parseVersionString(versionString: string): number | undefined {
  if (!isValidString(versionString)) return undefined;
  // oxlint-disable-next-line no-param-reassign
  versionString = versionString.trim();
  const match = versionString.match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return undefined;

  const [, majorStr, minorStr, patchStr] = match;
  const major = Number.parseInt(majorStr, 10);
  const minor = Number.parseInt(minorStr, 10);
  const patch = Number.parseInt(patchStr, 10);

  if ([major, minor, patch].some((n) => !Number.isFinite(n)) || major > 99 || minor > 99 || patch > 99) {
    return undefined;
  }

  return major * 10000 + minor * 100 + patch;
}
