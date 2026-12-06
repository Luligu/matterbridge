/**
 * @file packages/utils/src/colorUtils.ts
 * @description This file contains the color utilities.
 * @author Luca Liguori
 * @created 2023-10-05
 * @version 1.4.0
 * @license Apache-2.0
 *
 * Copyright 2023, 2024, 2025, 2026 Luca Liguori.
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

/* oxlint-disable no-param-reassign */

/**
 * A color as three 0-255 byte channels.
 *
 * The HSV and HSL conversions do not depend on the gamut. The xy conversions treat the channels as the wide gamut RGB D65
 * used by Philips Hue, not as sRGB: see {@link rgbColorToXYColor}.
 */
export interface RGB {
  /** The red channel (0-255). */
  r: number;
  /** The green channel (0-255). */
  g: number;
  /** The blue channel (0-255). */
  b: number;
}

/** A chromaticity in the CIE 1931 xy color space, as Matter ColorControl CurrentX and CurrentY divided by 65536. */
export interface XY {
  /** The x chromaticity coordinate (0-1). */
  x: number;
  /** The y chromaticity coordinate (0-1). */
  y: number;
}

/** A color in the HSL color space. Matter recommends interpreting the ColorControl hue and saturation as HSV, not HSL: see {@link HSV}. */
export interface HSL {
  /** The hue in degrees (0-360). */
  h: number;
  /** The saturation in percent (0-100). */
  s: number;
  /** The luminance in percent (0-100). */
  l: number;
}

/**
 * A color in the HSV color space, the model Matter recommends for the ColorControl hue and saturation (the value is left to LevelControl).
 * Matter also allows device specific RGB and white color points, so a device can interpret them differently.
 */
export interface HSV {
  /** The hue in degrees (0-360). */
  h: number;
  /** The saturation in percent (0-100): 0 is white, 100 is fully saturated. */
  s: number;
  /** The value (brightness) in percent (0-100). */
  v: number;
}

/**
 * Converts from HSL to RGB color space
 *
 * Matter recommends interpreting the ColorControl hue and saturation as HSV, not HSL: use {@link hsvColorToRgbColor} to convert them.
 * With luminance 50, lowering the saturation also dims the color, and saturation 0 gives gray instead of white.
 * The channels are rounded up (Math.ceil), so they can be 1 above a round-to-nearest conversion (such as color-convert).
 *
 * @param {number} hue - The hue value (0-360).
 * @param {number} saturation - The saturation value (0-100).
 * @param {number} luminance - The luminance value (0-100).
 * @returns {RGB} An object containing the RGB values.
 */
export function hslColorToRgbColor(hue: number, saturation: number, luminance: number): RGB {
  if (hue === 360) {
    hue = 0;
  }
  /*
  assert(hue >= 0 && hue <= 359, 'hslColorToRgbColor Hue error');
  assert(saturation >= 0 && saturation <= 100, 'hslColorToRgbColor Saturation error');
  assert(luminance === 50, 'hslColorToRgbColor Luminance error');
  */

  saturation /= 100;
  luminance /= 100;
  let r: number, g: number, b: number;

  if (saturation === 0) {
    r = g = b = luminance; // achromatic
  } else {
    const hue2rgb = (p: number, q: number, t: number): number => {
      if (t < 0) {
        t += 1;
      }
      if (t > 1) {
        t -= 1;
      }
      if (t < 1 / 6) {
        return p + (q - p) * 6 * t;
      }
      if (t < 1 / 2) {
        return q;
      }
      if (t < 2 / 3) {
        return p + (q - p) * (2 / 3 - t) * 6;
      }
      return p;
    };

    const q = luminance < 0.5 ? luminance * (1 + saturation) : luminance + saturation - luminance * saturation;
    const p = 2 * luminance - q;

    r = hue2rgb(p, q, hue / 360 + 1 / 3);
    g = hue2rgb(p, q, hue / 360);
    b = hue2rgb(p, q, hue / 360 - 1 / 3);
  }

  return {
    r: Math.ceil(r * 255),
    g: Math.ceil(g * 255),
    b: Math.ceil(b * 255),
  };
}

/**
 * Converts RGB color space to CIE 1931 XY color space
 *
 * The RGB values are treated as the wide gamut RGB D65 used by Philips Hue, not as sRGB: the xy values stretch the sRGB colors
 * to the edges of that gamut (pure green is x 0.1724, y 0.7468, not the sRGB primary x 0.3, y 0.6).
 *
 * Black has no chromaticity: it returns the white of the matrix (x 0.3227, y 0.329, the xy of RGB 255, 255, 255), so
 * {@link xyColorToRgbColor} gives back pure white. x and y are rounded to 4 digits.
 *
 * @param {RGB} rgb - The RGB color object.
 * @returns {XY} An object containing the x and y values in CIE 1931 XY color space.
 */
export function rgbColorToXYColor(rgb: RGB): XY {
  let r = rgb.r / 255;
  let g = rgb.g / 255;
  let b = rgb.b / 255;

  // Apply gamma correction
  r = r > 0.04045 ? Math.pow((r + 0.055) / 1.055, 2.4) : r / 12.92;
  g = g > 0.04045 ? Math.pow((g + 0.055) / 1.055, 2.4) : g / 12.92;
  b = b > 0.04045 ? Math.pow((b + 0.055) / 1.055, 2.4) : b / 12.92;

  // Scale the values to the D65 illuminant
  r = r * 100;
  g = g * 100;
  b = b * 100;

  // Convert RGB to XYZ
  const X = r * 0.664511 + g * 0.154324 + b * 0.162028;
  const Y = r * 0.283881 + g * 0.668433 + b * 0.047685;
  const Z = r * 0.000088 + g * 0.07231 + b * 0.986039;

  // Black has no chromaticity: return the white of this matrix (RGB 255, 255, 255), so xyColorToRgbColor gives back pure white
  // (the D65 white point x 0.3127, y 0.329 would come back as the bluish 245, 254, 255)
  const sum = X + Y + Z;
  if (sum === 0) return { x: 0.3227, y: 0.329 };

  // Normalization
  let x = X / sum;
  let y = Y / sum;

  // Round to 4 digits
  x = Math.round(x * 10000) / 10000;
  y = Math.round(y * 10000) / 10000;

  return { x, y };
}

/**
 * Converts CIE 1931 XY color space to RGB color space
 *
 * The RGB values are treated as the wide gamut RGB D65 used by Philips Hue, not as sRGB: the result is the inverse of {@link rgbColorToXYColor},
 * not the sRGB color of that chromaticity (pure green is x 0.1724, y 0.7468, not the sRGB primary x 0.3, y 0.6).
 *
 * A y of 0 (a valid Matter CurrentY) is clamped to the smallest Matter step (1 / 65536), a non-finite x or y returns black,
 * and when a channel is above the gamut all the channels are scaled down together, so the result is always 0-255.
 *
 * @param {number} x - The x value in CIE 1931 XY color space.
 * @param {number} y - The y value in CIE 1931 XY color space.
 * @param {number} [brightness] - The brightness value (0-254, as the Matter CurrentLevel). Defaults to 254. 0 gives black, and the
 *   channels of a value above 254 are scaled back to the gamut.
 * @returns {RGB} An object containing the RGB values.
 */
export function xyColorToRgbColor(x: number, y: number, brightness: number = 254): RGB {
  // Non-finite coordinates have no color: check them before the clamp below turns y = -Infinity into a valid coordinate
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { r: 0, g: 0, b: 0 };
  // y = 0 is a valid Matter CurrentY but divides by zero: use the smallest Matter step (1 / 65536)
  y = Math.max(y, 1 / 65536);
  const z = 1.0 - x - y;
  const Y = (brightness / 254).toFixed(2);
  const X = (Number(Y) / y) * x;
  const Z = (Number(Y) / y) * z;

  // Convert to RGB using Wide RGB D65 conversion
  let red = X * 1.656492 - Number(Y) * 0.354851 - Z * 0.255038;
  let green = -X * 0.707196 + Number(Y) * 1.655397 + Z * 0.036152;
  let blue = X * 0.051713 - Number(Y) * 0.121364 + Z * 1.01153;

  // If red, green or blue is larger than 1.0 scale all channels so that the largest is 1.0 (ties included)
  const max = Math.max(red, green, blue);
  if (max > 1.0) {
    red = red / max;
    green = green / max;
    blue = blue / max;
  }

  // Reverse gamma correction
  red = red <= 0.0031308 ? 12.92 * red : (1.0 + 0.055) * Math.pow(red, 1.0 / 2.4) - 0.055;
  green = green <= 0.0031308 ? 12.92 * green : (1.0 + 0.055) * Math.pow(green, 1.0 / 2.4) - 0.055;
  blue = blue <= 0.0031308 ? 12.92 * blue : (1.0 + 0.055) * Math.pow(blue, 1.0 / 2.4) - 0.055;

  // Convert normalized decimal to decimal
  red = Math.round(red * 255);
  green = Math.round(green * 255);
  blue = Math.round(blue * 255);

  // Normalize to a finite byte (NaN, Infinity, negative and above 255 values)
  const toByte = (value: number): number => (Number.isFinite(value) ? Math.min(Math.max(value, 0), 255) : 0);
  red = toByte(red);
  green = toByte(green);
  blue = toByte(blue);

  // toByte also turns a negative zero into a positive zero
  return { r: red, g: green, b: blue };
}

/**
 *  Converts RGB color space to HSL color space
 *
 * @param {RGB} rgb - The RGB color object.
 * @returns {HSL} An object containing the HSL values.
 */
export function rgbColorToHslColor(rgb: RGB): HSL {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s: number;
  const l = (max + min) / 2;

  if (max === min) {
    h = s = 0; // achromatic
  } else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    // oxlint-disable-next-line default-case
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

/**
 * Converts CIE 1931 XY color space to HSL color space
 *
 * The xy values are converted with {@link xyColorToRgbColor}, so the RGB is wide gamut RGB D65 (Philips Hue), not sRGB.
 *
 * @param {number} x - The x value in CIE 1931 XY color space.
 * @param {number} y - The y value in CIE 1931 XY color space.
 * @returns {HSL} An object containing the HSL values.
 */
export function xyToHsl(x: number, y: number): HSL {
  const rgb = xyColorToRgbColor(x, y);
  return rgbColorToHslColor(rgb);
}

/**
 * Converts from HSV to RGB color space.
 *
 * Matter recommends interpreting the ColorControl hue and saturation as HSV: use value 100 and leave the brightness to LevelControl.
 * The hue wraps around (360 and -120 are the same as 0 and 240), saturation and value are clamped to 0-100,
 * and a non-finite hue, saturation or value (NaN, Infinity) returns black.
 * The channels are rounded to nearest with exact halves rounded up (25.5 is 26), as exact arithmetic gives.
 *
 * @param {number} hue - The hue value (0-360).
 * @param {number} saturation - The saturation value (0-100).
 * @param {number} [value] - The value (0-100). Defaults to 100.
 * @returns {RGB} An object containing the RGB values (0-255).
 */
export function hsvColorToRgbColor(hue: number, saturation: number, value: number = 100): RGB {
  // Non-finite input (NaN, Infinity) has no color: return black, as xyColorToRgbColor does
  if (!Number.isFinite(hue) || !Number.isFinite(saturation) || !Number.isFinite(value)) return { r: 0, g: 0, b: 0 };
  const h = (((hue % 360) + 360) % 360) / 60;
  const s = Math.min(Math.max(saturation, 0), 100) / 100;
  const v = Math.min(Math.max(value, 0), 100) / 100;
  const sector = Math.floor(h);
  const f = h - sector;
  const max = 255 * v;
  const p = 255 * v * (1 - s);
  const q = 255 * v * (1 - s * f);
  const t = 255 * v * (1 - s * (1 - f));
  const sectors = [
    [max, t, p],
    [q, max, p],
    [p, max, t],
    [p, q, max],
    [t, p, max],
    [max, p, q],
  ];
  const [r, g, b] = sectors[sector];
  // Floating point can land an exact half just below it (1 - 0.9 is 0.09999999999999998, so 25.5 becomes 25.499999999999996):
  // add a tiny epsilon before rounding, far below the precision of any real input, so exact halves round up
  const round = (channel: number): number => Math.round(channel + 1e-9);
  return { r: round(r), g: round(g), b: round(b) };
}

/**
 * Converts from RGB to HSV color space.
 *
 * The values are not rounded, so a caller can scale them to the Matter 0-254 range without losing precision.
 *
 * @param {RGB} rgb - The RGB color object.
 * @returns {HSV} An object containing the hue (0-360), saturation (0-100) and value (0-100).
 */
export function rgbColorToHsvColor(rgb: RGB): HSV {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: h * 60, s: max === 0 ? 0 : (d / max) * 100, v: max * 100 };
}

/**
 * Converts CIE 1931 XY color space to HSV color space
 *
 * The xy values are converted with {@link xyColorToRgbColor}, so the RGB is wide gamut RGB D65 (Philips Hue), not sRGB.
 *
 * @param {number} x - The x value in CIE 1931 XY color space.
 * @param {number} y - The y value in CIE 1931 XY color space.
 * @returns {HSV} An object containing the HSV values (not rounded).
 */
export function xyToHsv(x: number, y: number): HSV {
  return rgbColorToHsvColor(xyColorToRgbColor(x, y));
}

/**
 * Converts HSV hue and saturation to CIE 1931 XY color space.
 *
 * Use it to forward the Matter ColorControl hue and saturation (interpreted as HSV, as Matter recommends) to a device
 * that only accepts xy. There is no value parameter: xy has no brightness, which stays on LevelControl.
 * The color goes through 8-bit RGB and {@link rgbColorToXYColor}, so the same wide gamut caveat applies
 * and x and y are rounded to 4 digits.
 *
 * @param {number} hue - The hue value (0-360).
 * @param {number} saturation - The saturation value (0-100).
 * @returns {XY} An object containing the x and y values in CIE 1931 XY color space.
 */
export function hsvToXy(hue: number, saturation: number): XY {
  return rgbColorToXYColor(hsvColorToRgbColor(hue, saturation));
}

/**
 * Converts mireds to kelvin.
 *
 * @param {number} mired - The mired value to convert.
 * @returns {number} The converted kelvin value.
 */
export function miredToKelvin(mired: number): number {
  return Math.round(1000000 / mired);
}
export const miredsToKelvin = miredToKelvin;

/**
 * Converts kelvin to mireds.
 *
 * @param {number} kelvin - The kelvin value to convert.
 * @returns {number} The converted mired value.
 */
export function kelvinToMired(kelvin: number): number {
  return Math.round(1000000 / kelvin);
}
export const kelvinToMireds = kelvinToMired;

/**
 * Converts kelvin to RGB color space.
 *
 * @param {number} kelvin - The kelvin value to convert (1000K to 40000K).
 * @returns {RGB} An object containing the RGB values.
 */
export function kelvinToRGB(kelvin: number): RGB {
  // Clamp the temperature to the range 1000K to 40000K
  kelvin = Math.max(1000, Math.min(40000, kelvin)) / 100;

  let r: number, g: number, b: number;

  // Calculate red
  if (kelvin <= 66) {
    r = 255;
  } else {
    r = kelvin - 60;
    r = 329.698727446 * Math.pow(r, -0.1332047592);
    r = Math.max(0, Math.min(255, r));
  }

  // Calculate green
  if (kelvin <= 66) {
    g = kelvin;
    g = 99.4708025861 * Math.log(g) - 161.1195681661;
    g = Math.max(0, Math.min(255, g));
  } else {
    g = kelvin - 60;
    g = 288.1221695283 * Math.pow(g, -0.0755148492);
    g = Math.max(0, Math.min(255, g));
  }

  // Calculate blue
  if (kelvin >= 66) {
    b = 255;
  } else if (kelvin <= 19) {
    b = 0;
  } else {
    b = kelvin - 10;
    b = 138.5177312231 * Math.log(b) - 305.0447927307;
    b = Math.max(0, Math.min(255, b));
  }

  return { r: Math.round(r), g: Math.round(g), b: Math.round(b) };
}
