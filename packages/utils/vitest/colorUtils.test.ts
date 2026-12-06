/**
 * @file packages/utils/vitest/colorUtils.test.ts
 * @description This file contains the tests for colorUtils.
 * @author Luca Liguori
 */

import { setupTest } from '@matterbridge/test-utils/vitest/setup';

import {
  hslColorToRgbColor,
  hsvColorToRgbColor,
  hsvToXy,
  kelvinToMireds,
  kelvinToRGB,
  miredsToKelvin,
  rgbColorToHslColor,
  rgbColorToHsvColor,
  rgbColorToXYColor,
  xyColorToRgbColor,
  xyToHsl,
  xyToHsv,
} from '../src/colorUtils.js';

// Setup the test environment
await setupTest('ColorUtils', false);

// Checked against color-convert 3.1.3:
// - hsl matches convert.rgb.hsl(rgb) on every row.
// - rgb matches convert.hsl.rgb(hsl) on the full saturation rows except Deep Sky Blue 210 and Blue Violet 270 (the library gives 127,
//   which is 127.5 rounded down by floating point error), and on none of the 50% rows (the library rounds 191.25 to 191): the rgb values
//   follow hslColorToRgbColor, which rounds up (Math.ceil).
// - xy does not match convert.rgb.xyz: rgbColorToXYColor treats rgb as wide gamut RGB D65 (Philips Hue), not sRGB
//   (Pure Red is x 0.7006, y 0.2993 here and x 0.64, y 0.33 in sRGB).
/* oxfmt-ignore */
const colors = [
  { name: 'Pure Red          0', hsl: { h: 0, s: 100, l: 50 }, rgb: { r: 255, g: 0, b: 0 }, xy: { x: 0.7006, y: 0.2993 } },
  { name: 'Bright Orange    30', hsl: { h: 30, s: 100, l: 50 }, rgb: { r: 255, g: 128, b: 0 }, xy: { x: 0.6112, y: 0.375 } },
  { name: 'Pure Yellow      60', hsl: { h: 60, s: 100, l: 50 }, rgb: { r: 255, g: 255, b: 0 }, xy: { x: 0.4442, y: 0.5166 } },
  { name: 'Lime Green       90', hsl: { h: 90, s: 100, l: 50 }, rgb: { r: 128, g: 255, b: 0 }, xy: { x: 0.2707, y: 0.6635 } },
  { name: 'Pure Green      120', hsl: { h: 120, s: 100, l: 50 }, rgb: { r: 0, g: 255, b: 0 }, xy: { x: 0.1724, y: 0.7468 } },
  { name: 'Light Sea Green 150', hsl: { h: 150, s: 100, l: 50 }, rgb: { r: 0, g: 255, b: 128 }, xy: { x: 0.1642, y: 0.5886 } },
  { name: 'Pure Cyan       180', hsl: { h: 180, s: 100, l: 50 }, rgb: { r: 0, g: 255, b: 255 }, xy: { x: 0.1513, y: 0.3425 } },
  { name: 'Deep Sky Blue   210', hsl: { h: 210, s: 100, l: 50 }, rgb: { r: 0, g: 128, b: 255 }, xy: { x: 0.1406, y: 0.1382 } },
  { name: 'Pure Blue       240', hsl: { h: 240, s: 100, l: 50 }, rgb: { r: 0, g: 0, b: 255 }, xy: { x: 0.1355, y: 0.0399 } },
  { name: 'Blue Violet     270', hsl: { h: 270, s: 100, l: 50 }, rgb: { r: 128, g: 0, b: 255 }, xy: { x: 0.2181, y: 0.0778 } },
  { name: 'Pure Magenta    300', hsl: { h: 300, s: 100, l: 50 }, rgb: { r: 255, g: 0, b: 255 }, xy: { x: 0.3855, y: 0.1546 } },
  { name: 'Deep Pink       330', hsl: { h: 330, s: 100, l: 50 }, rgb: { r: 255, g: 0, b: 128 }, xy: { x: 0.5797, y: 0.2438 } },

  { name: 'Pure Red        50%   0', hsl: { h: 0, s: 50, l: 50 }, rgb: { r: 192, g: 64, b: 64 }, xy: { x: 0.6036, y: 0.3069 } },
  { name: 'Bright Orange   50%  30', hsl: { h: 30, s: 50, l: 50 }, rgb: { r: 192, g: 128, b: 64 }, xy: { x: 0.5194, y: 0.3928 } },
  { name: 'Pure Yellow     50%  60', hsl: { h: 60, s: 50, l: 50 }, rgb: { r: 192, g: 192, b: 64 }, xy: { x: 0.4258, y: 0.4883 } },
  { name: 'Lime Green      50%  90', hsl: { h: 90, s: 50, l: 50 }, rgb: { r: 128, g: 192, b: 64 }, xy: { x: 0.3159, y: 0.5639 } },
  { name: 'Pure Green      50% 120', hsl: { h: 120, s: 50, l: 50 }, rgb: { r: 64, g: 192, b: 64 }, xy: { x: 0.2127, y: 0.6349 } },
  { name: 'Light Sea Green 50% 150', hsl: { h: 150, s: 50, l: 50 }, rgb: { r: 64, g: 192, b: 128 }, xy: { x: 0.1932, y: 0.4845 } },
  { name: 'Pure Cyan       50% 180', hsl: { h: 180, s: 50, l: 50 }, rgb: { r: 64, g: 192, b: 192 }, xy: { x: 0.1745, y: 0.3407 } },
  { name: 'Deep Sky Blue   50% 210', hsl: { h: 210, s: 50, l: 50 }, rgb: { r: 64, g: 128, b: 192 }, xy: { x: 0.1752, y: 0.211 } },
  { name: 'Pure Blue       50% 240', hsl: { h: 240, s: 50, l: 50 }, rgb: { r: 64, g: 64, b: 192 }, xy: { x: 0.1758, y: 0.102 } },
  { name: 'Blue Violet     50% 270', hsl: { h: 270, s: 50, l: 50 }, rgb: { r: 128, g: 64, b: 192 }, xy: { x: 0.2688, y: 0.137 } },
  { name: 'Pure Magenta    50% 300', hsl: { h: 300, s: 50, l: 50 }, rgb: { r: 192, g: 64, b: 192 }, xy: { x: 0.3772, y: 0.1777 } },
  { name: 'Deep Pink       50% 330', hsl: { h: 330, s: 50, l: 50 }, rgb: { r: 192, g: 64, b: 128 }, xy: { x: 0.489, y: 0.2416 } },
];

// Reference values generated with color-convert 3.1.3 (convert.rgb.hsv.raw, convert.rgb.hsl and convert.hsv.rgb),
// the most used color conversion package on npm. HSV values are rounded to 6 decimals.
/* oxfmt-ignore */
const colorConvertReference = [
  { name: 'Black', rgb: { r: 0, g: 0, b: 0 }, hsv: { h: 0, s: 0, v: 0 }, hsl: { h: 0, s: 0, l: 0 } },
  { name: 'White', rgb: { r: 255, g: 255, b: 255 }, hsv: { h: 0, s: 0, v: 100 }, hsl: { h: 0, s: 0, l: 100 } },
  { name: 'Gray', rgb: { r: 128, g: 128, b: 128 }, hsv: { h: 0, s: 0, v: 50.196078 }, hsl: { h: 0, s: 0, l: 50 } },
  { name: 'Dark Gray', rgb: { r: 64, g: 64, b: 64 }, hsv: { h: 0, s: 0, v: 25.098039 }, hsl: { h: 0, s: 0, l: 25 } },
  { name: 'Red', rgb: { r: 255, g: 0, b: 0 }, hsv: { h: 0, s: 100, v: 100 }, hsl: { h: 0, s: 100, l: 50 } },
  { name: 'Orange', rgb: { r: 255, g: 128, b: 0 }, hsv: { h: 30.117647, s: 100, v: 100 }, hsl: { h: 30, s: 100, l: 50 } },
  { name: 'Yellow', rgb: { r: 255, g: 255, b: 0 }, hsv: { h: 60, s: 100, v: 100 }, hsl: { h: 60, s: 100, l: 50 } },
  { name: 'Lime', rgb: { r: 128, g: 255, b: 0 }, hsv: { h: 89.882353, s: 100, v: 100 }, hsl: { h: 90, s: 100, l: 50 } },
  { name: 'Green', rgb: { r: 0, g: 255, b: 0 }, hsv: { h: 120, s: 100, v: 100 }, hsl: { h: 120, s: 100, l: 50 } },
  { name: 'Spring Green', rgb: { r: 0, g: 255, b: 128 }, hsv: { h: 150.117647, s: 100, v: 100 }, hsl: { h: 150, s: 100, l: 50 } },
  { name: 'Cyan', rgb: { r: 0, g: 255, b: 255 }, hsv: { h: 180, s: 100, v: 100 }, hsl: { h: 180, s: 100, l: 50 } },
  { name: 'Azure', rgb: { r: 0, g: 128, b: 255 }, hsv: { h: 209.882353, s: 100, v: 100 }, hsl: { h: 210, s: 100, l: 50 } },
  { name: 'Blue', rgb: { r: 0, g: 0, b: 255 }, hsv: { h: 240, s: 100, v: 100 }, hsl: { h: 240, s: 100, l: 50 } },
  { name: 'Violet', rgb: { r: 128, g: 0, b: 255 }, hsv: { h: 270.117647, s: 100, v: 100 }, hsl: { h: 270, s: 100, l: 50 } },
  { name: 'Magenta', rgb: { r: 255, g: 0, b: 255 }, hsv: { h: 300, s: 100, v: 100 }, hsl: { h: 300, s: 100, l: 50 } },
  { name: 'Rose', rgb: { r: 255, g: 0, b: 128 }, hsv: { h: 329.882353, s: 100, v: 100 }, hsl: { h: 330, s: 100, l: 50 } },
  { name: 'Pink', rgb: { r: 255, g: 128, b: 128 }, hsv: { h: 0, s: 49.803922, v: 100 }, hsl: { h: 0, s: 100, l: 75 } },
  { name: 'Almost White', rgb: { r: 242, g: 246, b: 255 }, hsv: { h: 221.538462, s: 5.098039, v: 100 }, hsl: { h: 222, s: 100, l: 97 } },
  { name: 'Muted Rose', rgb: { r: 153, g: 103, b: 109 }, hsv: { h: 352.8, s: 32.679739, v: 60 }, hsl: { h: 353, s: 20, l: 50 } },
  { name: 'Dark Red', rgb: { r: 128, g: 0, b: 0 }, hsv: { h: 0, s: 100, v: 50.196078 }, hsl: { h: 0, s: 100, l: 25 } },
  { name: 'Navy', rgb: { r: 0, g: 0, b: 128 }, hsv: { h: 240, s: 100, v: 50.196078 }, hsl: { h: 240, s: 100, l: 25 } },
  { name: 'Olive', rgb: { r: 128, g: 128, b: 0 }, hsv: { h: 60, s: 100, v: 50.196078 }, hsl: { h: 60, s: 100, l: 25 } },
  { name: 'Teal', rgb: { r: 0, g: 128, b: 128 }, hsv: { h: 180, s: 100, v: 50.196078 }, hsl: { h: 180, s: 100, l: 25 } },
  { name: 'Purple', rgb: { r: 128, g: 0, b: 128 }, hsv: { h: 300, s: 100, v: 50.196078 }, hsl: { h: 300, s: 100, l: 25 } },
  { name: 'Brown', rgb: { r: 165, g: 42, b: 42 }, hsv: { h: 0, s: 74.545455, v: 64.705882 }, hsl: { h: 0, s: 59, l: 41 } },
  { name: 'Coral', rgb: { r: 255, g: 127, b: 80 }, hsv: { h: 16.114286, s: 68.627451, v: 100 }, hsl: { h: 16, s: 100, l: 66 } },
  { name: 'Gold', rgb: { r: 255, g: 215, b: 0 }, hsv: { h: 50.588235, s: 100, v: 100 }, hsl: { h: 51, s: 100, l: 50 } },
  { name: 'Sky Blue', rgb: { r: 135, g: 206, b: 235 }, hsv: { h: 197.4, s: 42.553191, v: 92.156863 }, hsl: { h: 197, s: 71, l: 73 } },
  { name: 'Indigo', rgb: { r: 75, g: 0, b: 130 }, hsv: { h: 274.615385, s: 100, v: 50.980392 }, hsl: { h: 275, s: 100, l: 25 } },
  { name: 'Salmon', rgb: { r: 250, g: 128, b: 114 }, hsv: { h: 6.176471, s: 54.4, v: 98.039216 }, hsl: { h: 6, s: 93, l: 71 } },
  { name: 'Warm White', rgb: { r: 255, g: 214, b: 170 }, hsv: { h: 31.058824, s: 33.333333, v: 100 }, hsl: { h: 31, s: 100, l: 83 } },
  { name: 'Near Black', rgb: { r: 1, g: 2, b: 3 }, hsv: { h: 210, s: 66.666667, v: 1.176471 }, hsl: { h: 210, s: 50, l: 1 } },
];

/* oxfmt-ignore */
const colorConvertMatterReference = [
  { hue: 0, saturation: 0, rgb: { r: 255, g: 255, b: 255 } },
  { hue: 0, saturation: 64, rgb: { r: 255, g: 191, b: 191 } },
  { hue: 0, saturation: 127, rgb: { r: 255, g: 128, b: 128 } },
  { hue: 0, saturation: 191, rgb: { r: 255, g: 63, b: 63 } },
  { hue: 0, saturation: 254, rgb: { r: 255, g: 0, b: 0 } },
  { hue: 21, saturation: 0, rgb: { r: 255, g: 255, b: 255 } },
  { hue: 21, saturation: 64, rgb: { r: 255, g: 223, b: 191 } },
  { hue: 21, saturation: 127, rgb: { r: 255, g: 191, b: 128 } },
  { hue: 21, saturation: 191, rgb: { r: 255, g: 158, b: 63 } },
  { hue: 21, saturation: 254, rgb: { r: 255, g: 126, b: 0 } },
  { hue: 42, saturation: 0, rgb: { r: 255, g: 255, b: 255 } },
  { hue: 42, saturation: 64, rgb: { r: 255, g: 254, b: 191 } },
  { hue: 42, saturation: 127, rgb: { r: 255, g: 254, b: 128 } },
  { hue: 42, saturation: 191, rgb: { r: 255, g: 253, b: 63 } },
  { hue: 42, saturation: 254, rgb: { r: 255, g: 253, b: 0 } },
  { hue: 64, saturation: 0, rgb: { r: 255, g: 255, b: 255 } },
  { hue: 64, saturation: 64, rgb: { r: 222, g: 255, b: 191 } },
  { hue: 64, saturation: 127, rgb: { r: 190, g: 255, b: 128 } },
  { hue: 64, saturation: 191, rgb: { r: 157, g: 255, b: 63 } },
  { hue: 64, saturation: 254, rgb: { r: 124, g: 255, b: 0 } },
  { hue: 85, saturation: 0, rgb: { r: 255, g: 255, b: 255 } },
  { hue: 85, saturation: 64, rgb: { r: 191, g: 255, b: 191 } },
  { hue: 85, saturation: 127, rgb: { r: 128, g: 255, b: 129 } },
  { hue: 85, saturation: 191, rgb: { r: 63, g: 255, b: 65 } },
  { hue: 85, saturation: 254, rgb: { r: 0, g: 255, b: 2 } },
  { hue: 106, saturation: 0, rgb: { r: 255, g: 255, b: 255 } },
  { hue: 106, saturation: 64, rgb: { r: 191, g: 255, b: 223 } },
  { hue: 106, saturation: 127, rgb: { r: 128, g: 255, b: 192 } },
  { hue: 106, saturation: 191, rgb: { r: 63, g: 255, b: 160 } },
  { hue: 106, saturation: 254, rgb: { r: 0, g: 255, b: 129 } },
  { hue: 127, saturation: 0, rgb: { r: 255, g: 255, b: 255 } },
  { hue: 127, saturation: 64, rgb: { r: 191, g: 255, b: 255 } },
  { hue: 127, saturation: 127, rgb: { r: 128, g: 255, b: 255 } },
  { hue: 127, saturation: 191, rgb: { r: 63, g: 255, b: 255 } },
  { hue: 127, saturation: 254, rgb: { r: 0, g: 255, b: 255 } },
  { hue: 148, saturation: 0, rgb: { r: 255, g: 255, b: 255 } },
  { hue: 148, saturation: 64, rgb: { r: 191, g: 223, b: 255 } },
  { hue: 148, saturation: 127, rgb: { r: 128, g: 192, b: 255 } },
  { hue: 148, saturation: 191, rgb: { r: 63, g: 160, b: 255 } },
  { hue: 148, saturation: 254, rgb: { r: 0, g: 129, b: 255 } },
  { hue: 169, saturation: 0, rgb: { r: 255, g: 255, b: 255 } },
  { hue: 169, saturation: 64, rgb: { r: 191, g: 191, b: 255 } },
  { hue: 169, saturation: 127, rgb: { r: 128, g: 129, b: 255 } },
  { hue: 169, saturation: 191, rgb: { r: 63, g: 65, b: 255 } },
  { hue: 169, saturation: 254, rgb: { r: 0, g: 2, b: 255 } },
  { hue: 191, saturation: 0, rgb: { r: 255, g: 255, b: 255 } },
  { hue: 191, saturation: 64, rgb: { r: 224, g: 191, b: 255 } },
  { hue: 191, saturation: 127, rgb: { r: 193, g: 128, b: 255 } },
  { hue: 191, saturation: 191, rgb: { r: 161, g: 63, b: 255 } },
  { hue: 191, saturation: 254, rgb: { r: 131, g: 0, b: 255 } },
  { hue: 212, saturation: 0, rgb: { r: 255, g: 255, b: 255 } },
  { hue: 212, saturation: 64, rgb: { r: 255, g: 191, b: 254 } },
  { hue: 212, saturation: 127, rgb: { r: 255, g: 128, b: 254 } },
  { hue: 212, saturation: 191, rgb: { r: 255, g: 63, b: 253 } },
  { hue: 212, saturation: 254, rgb: { r: 255, g: 0, b: 253 } },
  { hue: 233, saturation: 0, rgb: { r: 255, g: 255, b: 255 } },
  { hue: 233, saturation: 64, rgb: { r: 255, g: 191, b: 223 } },
  { hue: 233, saturation: 127, rgb: { r: 255, g: 128, b: 191 } },
  { hue: 233, saturation: 191, rgb: { r: 255, g: 63, b: 158 } },
  { hue: 233, saturation: 254, rgb: { r: 255, g: 0, b: 126 } },
  { hue: 254, saturation: 0, rgb: { r: 255, g: 255, b: 255 } },
  { hue: 254, saturation: 64, rgb: { r: 255, g: 191, b: 191 } },
  { hue: 254, saturation: 127, rgb: { r: 255, g: 128, b: 128 } },
  { hue: 254, saturation: 191, rgb: { r: 255, g: 63, b: 63 } },
  { hue: 254, saturation: 254, rgb: { r: 255, g: 0, b: 0 } },
];

// Value below 100 (convert.hsv.rgb): the halfway rows have a channel exactly at .5 that must round up.
/* oxfmt-ignore */
const colorConvertDimReference = [
  { hsv: { h: 0, s: 100, v: 50 }, rgb: { r: 128, g: 0, b: 0 }, halfway: false },
  { hsv: { h: 30, s: 50, v: 80 }, rgb: { r: 204, g: 153, b: 102 }, halfway: false },
  { hsv: { h: 120, s: 25, v: 60 }, rgb: { r: 115, g: 153, b: 115 }, halfway: false },
  { hsv: { h: 200, s: 80, v: 30 }, rgb: { r: 15, g: 56, b: 77 }, halfway: false },
  { hsv: { h: 270, s: 60, v: 90 }, rgb: { r: 161, g: 92, b: 230 }, halfway: false },
  { hsv: { h: 330, s: 40, v: 20 }, rgb: { r: 51, g: 31, b: 41 }, halfway: false },
  { hsv: { h: 45, s: 75, v: 80 }, rgb: { r: 204, g: 166, b: 51 }, halfway: false },
  { hsv: { h: 15, s: 100, v: 1 }, rgb: { r: 3, g: 1, b: 0 }, halfway: false },
  { hsv: { h: 0, s: 75, v: 40 }, rgb: { r: 102, g: 26, b: 26 }, halfway: true },
  { hsv: { h: 0, s: 1, v: 10 }, rgb: { r: 26, g: 25, b: 25 }, halfway: true },
  { hsv: { h: 0, s: 50, v: 20 }, rgb: { r: 51, g: 26, b: 26 }, halfway: true },
  { hsv: { h: 0, s: 60, v: 25 }, rgb: { r: 64, g: 26, b: 26 }, halfway: true },
  { hsv: { h: 0, s: 1, v: 30 }, rgb: { r: 77, g: 76, b: 76 }, halfway: true },
  { hsv: { h: 0, s: 25, v: 40 }, rgb: { r: 102, g: 77, b: 77 }, halfway: true },
  { hsv: { h: 0, s: 1, v: 50 }, rgb: { r: 128, g: 126, b: 126 }, halfway: true },
];

describe('Utils test', () => {
  beforeAll(() => {
    //
  });

  afterAll(() => {
    //
  });

  describe('hslColorToRgbColor', () => {
    test('Pure Red', () => {
      const color = colors[0];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Bright Orange', () => {
      const color = colors[1];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('luminance below 50 hits lower luminance branch', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        expect(hslColorToRgbColor(0, 100, 40)).toStrictEqual({ r: 204, g: 0, b: 0 });
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    test('Pure Yellow', () => {
      const color = colors[2];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Lime Green', () => {
      const color = colors[3];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Green', () => {
      const color = colors[4];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Light Sea Green', () => {
      const color = colors[5];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Cyan', () => {
      const color = colors[6];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Deep Sky Blue', () => {
      const color = colors[7];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Blue', () => {
      const color = colors[8];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Blue Violet', () => {
      const color = colors[9];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Magenta', () => {
      const color = colors[10];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Deep Pink', () => {
      const color = colors[11];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    // 50% saturation

    test('Pure Red 50%', () => {
      const color = colors[12];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Bright Orange 50%', () => {
      const color = colors[13];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Yellow 50%', () => {
      const color = colors[14];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Lime Green 50%', () => {
      const color = colors[15];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Green 50%', () => {
      const color = colors[16];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Light Sea Green 50%', () => {
      const color = colors[17];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Cyan 50%', () => {
      const color = colors[18];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Deep Sky Blue 50%', () => {
      const color = colors[19];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Blue 50%', () => {
      const color = colors[20];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Blue Violet 50%', () => {
      const color = colors[21];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Magenta 50%', () => {
      const color = colors[22];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Deep Pink 50%', () => {
      const color = colors[23];
      expect(hslColorToRgbColor(color.hsl.h, color.hsl.s, color.hsl.l)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Red 360', () => {
      expect(hslColorToRgbColor(360, 100, 50)).toStrictEqual({ r: 255, g: 0, b: 0 });
    });

    test('Pure Red Saturation 0', () => {
      expect(hslColorToRgbColor(0, 0, 50)).toStrictEqual({ r: 128, g: 128, b: 128 });
    });
  });

  describe('rgbColorToHslColor', () => {
    test('Pure Red', () => {
      const color = colors[0];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Bright Orange', () => {
      const color = colors[1];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Pure Yellow', () => {
      const color = colors[2];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Lime Green', () => {
      const color = colors[3];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Pure Green', () => {
      const color = colors[4];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Light Sea Green', () => {
      const color = colors[5];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Pure Cyan', () => {
      const color = colors[6];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Deep Sky Blue', () => {
      const color = colors[7];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Pure Blue', () => {
      const color = colors[8];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Blue Violet', () => {
      const color = colors[9];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Pure Magenta', () => {
      const color = colors[10];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Deep Pink', () => {
      const color = colors[11];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    // 50% saturation

    test('Pure Red 50%', () => {
      const color = colors[12];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Bright Orange 50%', () => {
      const color = colors[13];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Pure Yellow 50%', () => {
      const color = colors[14];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Lime Green 50%', () => {
      const color = colors[15];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Pure Green 50%', () => {
      const color = colors[16];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Light Sea Green 50%', () => {
      const color = colors[17];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Pure Cyan 50%', () => {
      const color = colors[18];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Deep Sky Blue 50%', () => {
      const color = colors[19];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Pure Blue 50%', () => {
      const color = colors[20];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Blue Violet 50%', () => {
      const color = colors[21];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Pure Magenta 50%', () => {
      const color = colors[22];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Deep Pink 50%', () => {
      const color = colors[23];
      expect(rgbColorToHslColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });

    test('Achromatic', () => {
      expect(rgbColorToHslColor({ r: 128, g: 128, b: 128 })).toStrictEqual({ h: 0, s: 0, l: 50 });
    });
  });

  describe('rgbColorToXYColor', () => {
    test('Pure Red', () => {
      const color = colors[0];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Bright Orange', () => {
      const color = colors[1];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Pure Yellow', () => {
      const color = colors[2];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Lime Green', () => {
      const color = colors[3];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Pure Green', () => {
      const color = colors[4];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Light Sea Green', () => {
      const color = colors[5];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Pure Cyan', () => {
      const color = colors[6];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Deep Sky Blue', () => {
      const color = colors[7];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Pure Blue', () => {
      const color = colors[8];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Blue Violet', () => {
      const color = colors[9];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Pure Magenta', () => {
      const color = colors[10];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Deep Pink', () => {
      const color = colors[11];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    // 50% saturation

    test('Pure Red 50%', () => {
      const color = colors[12];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Bright Orange 50%', () => {
      const color = colors[13];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Pure Yellow 50%', () => {
      const color = colors[14];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Lime Green 50%', () => {
      const color = colors[15];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Pure Green 50%', () => {
      const color = colors[16];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Light Sea Green 50%', () => {
      const color = colors[17];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Pure Cyan 50%', () => {
      const color = colors[18];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Deep Sky Blue 50%', () => {
      const color = colors[19];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Pure Blue 50%', () => {
      const color = colors[20];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Blue Violet 50%', () => {
      const color = colors[21];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Pure Magenta 50%', () => {
      const color = colors[22];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });

    test('Deep Pink 50%', () => {
      const color = colors[23];
      expect(rgbColorToXYColor({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b })).toStrictEqual({ x: color.xy.x, y: color.xy.y });
    });
  });

  describe('xyColorToRgbColor', () => {
    test('Pure Red', () => {
      const color = colors[0];
      expect(xyColorToRgbColor(color.xy.x, color.xy.y)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Bright Orange', () => {
      const color = colors[1];
      expect(xyColorToRgbColor(color.xy.x, color.xy.y)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Yellow', () => {
      const color = colors[2];
      expect(xyColorToRgbColor(color.xy.x, color.xy.y)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Lime Green', () => {
      const color = colors[3];
      expect(xyColorToRgbColor(color.xy.x, color.xy.y)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Green', () => {
      const color = colors[4];
      expect(xyColorToRgbColor(color.xy.x, color.xy.y)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Light Sea Green', () => {
      const color = colors[5];
      expect(xyColorToRgbColor(color.xy.x, color.xy.y)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Cyan', () => {
      const color = colors[6];
      expect(xyColorToRgbColor(color.xy.x, color.xy.y)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Deep Sky Blue', () => {
      const color = colors[7];
      expect(xyColorToRgbColor(color.xy.x, color.xy.y)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Blue', () => {
      const color = colors[8];
      expect(xyColorToRgbColor(color.xy.x, color.xy.y)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Blue Violet', () => {
      const color = colors[9];
      expect(xyColorToRgbColor(color.xy.x, color.xy.y)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Pure Magenta', () => {
      const color = colors[10];
      expect(xyColorToRgbColor(color.xy.x, color.xy.y)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });

    test('Deep Pink', () => {
      const color = colors[11];
      expect(xyColorToRgbColor(color.xy.x, color.xy.y)).toStrictEqual({ r: color.rgb.r, g: color.rgb.g, b: color.rgb.b });
    });
  });

  describe('colorTemperature', () => {
    test('Mireds to kelvin', () => {
      expect(miredsToKelvin(500)).toBe(2000);
      expect(miredsToKelvin(400)).toBe(2500);
      expect(miredsToKelvin(300)).toBe(3333);
      expect(miredsToKelvin(250)).toBe(4000);
      expect(miredsToKelvin(200)).toBe(5000);
      expect(miredsToKelvin(155)).toBe(6452);
      expect(miredsToKelvin(147)).toBe(6803);
    });

    test('Kelvin to mireds', () => {
      expect(kelvinToMireds(2000)).toBe(500);
      expect(kelvinToMireds(2500)).toBe(400);
      expect(kelvinToMireds(2700)).toBe(370);
      expect(kelvinToMireds(3000)).toBe(333);
      expect(kelvinToMireds(3333)).toBe(300);
      expect(kelvinToMireds(4000)).toBe(250);
      expect(kelvinToMireds(5000)).toBe(200);
      expect(kelvinToMireds(6500)).toBe(154);
      expect(kelvinToMireds(6803)).toBe(147);
    });

    test('Kelvin to RGB', () => {
      expect(kelvinToRGB(10)).toEqual({ r: 255, g: 68, b: 0 });
      expect(kelvinToRGB(2000)).toEqual({ r: 255, g: 137, b: 14 });
      expect(kelvinToRGB(2500)).toEqual({ r: 255, g: 159, b: 70 });
      expect(kelvinToRGB(2700)).toEqual({ r: 255, g: 167, b: 87 });
      expect(kelvinToRGB(3000)).toEqual({ r: 255, g: 177, b: 110 });
      expect(kelvinToRGB(3333)).toEqual({ r: 255, g: 188, b: 131 });
      expect(kelvinToRGB(4000)).toEqual({ r: 255, g: 206, b: 166 });
      expect(kelvinToRGB(5000)).toEqual({ r: 255, g: 228, b: 206 });
      expect(kelvinToRGB(6803)).toEqual({ r: 250, g: 246, b: 255 });
    });
  });

  describe('xyToHsl', () => {
    test('Pure Red', () => {
      const color = colors[0];
      expect(xyToHsl(color.xy.x, color.xy.y)).toStrictEqual({ h: color.hsl.h, s: color.hsl.s, l: color.hsl.l });
    });
  });

  describe('xyColorToRgbColor edge cases', () => {
    test('y = 0 is clamped to the smallest Matter step', () => {
      expect(xyColorToRgbColor(20480 / 65536, 0)).toStrictEqual({ r: 184, g: 0, b: 255 });
      expect(xyColorToRgbColor(61440 / 65536, 0)).toStrictEqual({ r: 255, g: 0, b: 76 });
      expect(xyColorToRgbColor(20480 / 65536, 0)).toStrictEqual(xyColorToRgbColor(20480 / 65536, 1 / 65536));
      expect(xyColorToRgbColor(20480 / 65536, 0)).toStrictEqual(xyColorToRgbColor(20480 / 65536, 100 / 65536));
    });

    test('brightness above 254 is rescaled to a valid byte', () => {
      expect(xyColorToRgbColor(0.3127, 0.329, 508)).toStrictEqual({ r: 245, g: 254, b: 255 });
    });

    test('non-finite input is normalized to black', () => {
      for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        expect(xyColorToRgbColor(bad, 0.5)).toStrictEqual({ r: 0, g: 0, b: 0 });
        expect(xyColorToRgbColor(0.5, bad)).toStrictEqual({ r: 0, g: 0, b: 0 });
      }
      // A finite x and y with a non-finite brightness reach the final byte normalization
      expect(xyColorToRgbColor(0.3227, 0.329, Number.NaN)).toStrictEqual({ r: 0, g: 0, b: 0 });
    });

    test('red and green tied above 1.0 are rescaled, not clipped', () => {
      // Red and green are both 1.0347856677264882 before the gamma correction: rescaling gives blue 148, clipping alone 150
      expect(xyColorToRgbColor(0.394585182445295, 0.44)).toStrictEqual({ r: 255, g: 255, b: 148 });
    });

    test('black is a positive zero', () => {
      const black = xyColorToRgbColor(0.3227, 0.329, 0);
      expect(Object.is(black.r, 0) && Object.is(black.g, 0) && Object.is(black.b, 0)).toBe(true);
    });

    test('every Matter xy gives finite bytes', () => {
      for (let x = 0; x <= 65279; x += 1023) {
        for (let y = 0; y <= 65279; y += 1023) {
          const rgb = xyColorToRgbColor(x / 65536, y / 65536);
          for (const value of [rgb.r, rgb.g, rgb.b]) {
            expect(Number.isInteger(value)).toBe(true);
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(255);
          }
        }
      }
    });
  });

  describe('rgbColorToXYColor edge cases', () => {
    test('black returns the white of the wide gamut matrix', () => {
      expect(rgbColorToXYColor({ r: 0, g: 0, b: 0 })).toStrictEqual({ x: 0.3227, y: 0.329 });
      expect(rgbColorToXYColor({ r: 0, g: 0, b: 0 })).toStrictEqual(rgbColorToXYColor({ r: 255, g: 255, b: 255 }));
    });

    test('black comes back as pure white with saturation 0', () => {
      const xy = rgbColorToXYColor({ r: 0, g: 0, b: 0 });
      expect(xyColorToRgbColor(xy.x, xy.y)).toStrictEqual({ r: 255, g: 255, b: 255 });
      expect(xyToHsv(xy.x, xy.y)).toStrictEqual({ h: 0, s: 0, v: 100 });
    });
  });

  describe('hsvColorToRgbColor', () => {
    test.each(colors.slice(0, 12))('$name full saturation', (color) => {
      expect(hsvColorToRgbColor(color.hsl.h, 100, 100)).toStrictEqual(color.rgb);
      expect(hsvColorToRgbColor(color.hsl.h, 100)).toStrictEqual(color.rgb);
    });

    /* oxfmt-ignore */
    const halfSaturation = [
      { h: 0, rgb: { r: 255, g: 128, b: 128 } },
      { h: 30, rgb: { r: 255, g: 191, b: 128 } },
      { h: 60, rgb: { r: 255, g: 255, b: 128 } },
      { h: 90, rgb: { r: 191, g: 255, b: 128 } },
      { h: 120, rgb: { r: 128, g: 255, b: 128 } },
      { h: 150, rgb: { r: 128, g: 255, b: 191 } },
      { h: 180, rgb: { r: 128, g: 255, b: 255 } },
      { h: 210, rgb: { r: 128, g: 191, b: 255 } },
      { h: 240, rgb: { r: 128, g: 128, b: 255 } },
      { h: 270, rgb: { r: 191, g: 128, b: 255 } },
      { h: 300, rgb: { r: 255, g: 128, b: 255 } },
      { h: 330, rgb: { r: 255, g: 128, b: 191 } },
    ];

    test.each(halfSaturation)('hue $h half saturation is a pale color at full brightness', ({ h, rgb }) => {
      expect(hsvColorToRgbColor(h, 50)).toStrictEqual(rgb);
    });

    test('saturation 0 is white for every hue', () => {
      for (let h = 0; h <= 360; h += 15) {
        expect(hsvColorToRgbColor(h, 0)).toStrictEqual({ r: 255, g: 255, b: 255 });
      }
    });

    test('value 0 is black for every hue and saturation', () => {
      for (let h = 0; h <= 360; h += 45) {
        for (let s = 0; s <= 100; s += 25) {
          expect(hsvColorToRgbColor(h, s, 0)).toStrictEqual({ r: 0, g: 0, b: 0 });
        }
      }
    });

    test('value scales the brightness', () => {
      expect(hsvColorToRgbColor(0, 100, 50)).toStrictEqual({ r: 128, g: 0, b: 0 });
      expect(hsvColorToRgbColor(0, 0, 50)).toStrictEqual({ r: 128, g: 128, b: 128 });
      expect(hsvColorToRgbColor(45, 75, 80)).toStrictEqual({ r: 204, g: 166, b: 51 });
    });

    test('fractional hue between primaries', () => {
      expect(hsvColorToRgbColor(15, 100)).toStrictEqual({ r: 255, g: 64, b: 0 });
    });

    test('hue wraps around', () => {
      expect(hsvColorToRgbColor(360, 100)).toStrictEqual({ r: 255, g: 0, b: 0 });
      expect(hsvColorToRgbColor(720, 100)).toStrictEqual({ r: 255, g: 0, b: 0 });
      expect(hsvColorToRgbColor(480, 100)).toStrictEqual({ r: 0, g: 255, b: 0 });
      expect(hsvColorToRgbColor(-120, 100)).toStrictEqual({ r: 0, g: 0, b: 255 });
      expect(hsvColorToRgbColor(-360, 100)).toStrictEqual({ r: 255, g: 0, b: 0 });
    });

    test('exact halves round up', () => {
      // 1 - 0.9 is 0.09999999999999998 in floating point: without the epsilon 25.5 rounds down to 25
      expect(hsvColorToRgbColor(0, 90)).toStrictEqual({ r: 255, g: 26, b: 26 });
      expect(hsvColorToRgbColor(0, 75, 40)).toStrictEqual({ r: 102, g: 26, b: 26 });
    });

    test('matches exact integer arithmetic for every integer hue, saturation and value', () => {
      // Every channel is 255 * v * (6000 - s * k) / 600000 with k in 0..60: round half up on the exact integers
      const exact = (h: number, s: number, v: number): number[] => {
        const sector = Math.floor(h / 60);
        const f = h % 60;
        const round = (numerator: number): number => Math.floor((2 * numerator + 600000) / 1200000);
        const max = round(255 * v * 6000);
        const p = round(255 * v * (6000 - s * 60));
        const q = round(255 * v * (6000 - s * f));
        const t = round(255 * v * (6000 - s * (60 - f)));
        return [
          [max, t, p],
          [q, max, p],
          [p, max, t],
          [p, q, max],
          [t, p, max],
          [max, p, q],
        ][sector];
      };
      let mismatches = 0;
      for (let h = 0; h < 360; h++) {
        for (let s = 0; s <= 100; s++) {
          for (let v = 0; v <= 100; v++) {
            const [r, g, b] = exact(h, s, v);
            const rgb = hsvColorToRgbColor(h, s, v);
            if (rgb.r !== r || rgb.g !== g || rgb.b !== b) mismatches++;
          }
        }
      }
      expect(mismatches).toBe(0);
    });

    test('non-finite hue, saturation or value is black', () => {
      for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        expect(hsvColorToRgbColor(bad, 100)).toStrictEqual({ r: 0, g: 0, b: 0 });
        expect(hsvColorToRgbColor(0, bad)).toStrictEqual({ r: 0, g: 0, b: 0 });
        expect(hsvColorToRgbColor(0, 100, bad)).toStrictEqual({ r: 0, g: 0, b: 0 });
      }
    });

    test('saturation and value are clamped to 0-100', () => {
      expect(hsvColorToRgbColor(0, 150)).toStrictEqual({ r: 255, g: 0, b: 0 });
      expect(hsvColorToRgbColor(0, -50)).toStrictEqual({ r: 255, g: 255, b: 255 });
      expect(hsvColorToRgbColor(0, 100, 150)).toStrictEqual({ r: 255, g: 0, b: 0 });
      expect(hsvColorToRgbColor(0, 100, -50)).toStrictEqual({ r: 0, g: 0, b: 0 });
    });

    test('output is always integer bytes', () => {
      for (let h = 0; h < 360; h += 7) {
        for (let s = 0; s <= 100; s += 9) {
          for (let v = 0; v <= 100; v += 11) {
            const rgb = hsvColorToRgbColor(h, s, v);
            for (const value of [rgb.r, rgb.g, rgb.b]) {
              expect(Number.isInteger(value)).toBe(true);
              expect(value).toBeGreaterThanOrEqual(0);
              expect(value).toBeLessThanOrEqual(255);
            }
          }
        }
      }
    });

    test('differs from hslColorToRgbColor with luminance 50 below full saturation', () => {
      expect(hsvColorToRgbColor(0, 100)).toStrictEqual(hslColorToRgbColor(0, 100, 50));
      expect(hslColorToRgbColor(0, 50, 50)).toStrictEqual({ r: 192, g: 64, b: 64 });
      expect(hsvColorToRgbColor(0, 50)).toStrictEqual({ r: 255, g: 128, b: 128 });
      expect(hslColorToRgbColor(0, 0, 50)).toStrictEqual({ r: 128, g: 128, b: 128 });
      expect(hsvColorToRgbColor(0, 0)).toStrictEqual({ r: 255, g: 255, b: 255 });
    });
  });

  describe('rgbColorToHsvColor', () => {
    test.each(colors.slice(0, 12))('$name full saturation', (color) => {
      // The table uses 128 for the half channel, so the in-between hues are 0.118 degrees off
      const hsv = rgbColorToHsvColor(color.rgb);
      expect(Math.abs(hsv.h - color.hsl.h)).toBeLessThan(0.12);
      expect(Math.round(hsv.h)).toBe(color.hsl.h);
      expect(hsv.s).toBe(100);
      expect(hsv.v).toBe(100);
    });

    test('black, white and gray have saturation 0 and hue 0', () => {
      expect(rgbColorToHsvColor({ r: 0, g: 0, b: 0 })).toStrictEqual({ h: 0, s: 0, v: 0 });
      expect(rgbColorToHsvColor({ r: 255, g: 255, b: 255 })).toStrictEqual({ h: 0, s: 0, v: 100 });
      const gray = rgbColorToHsvColor({ r: 128, g: 128, b: 128 });
      expect(gray.h).toBe(0);
      expect(gray.s).toBe(0);
      expect(gray.v).toBeCloseTo(50.196, 3);
    });

    test('pale colors have a low saturation', () => {
      const almostWhite = rgbColorToHsvColor({ r: 242, g: 246, b: 255 });
      expect(almostWhite.h).toBeCloseTo(221.538, 3);
      expect(almostWhite.s).toBeCloseTo(5.098, 3);
      expect(almostWhite.v).toBe(100);
      expect(Math.round((almostWhite.s * 254) / 100)).toBe(13);
      expect(rgbColorToHslColor({ r: 242, g: 246, b: 255 }).s).toBe(100);

      const pink = rgbColorToHsvColor({ r: 255, g: 128, b: 128 });
      expect(pink.h).toBe(0);
      expect(pink.s).toBeCloseTo(49.804, 3);
      expect(Math.round((pink.s * 254) / 100)).toBe(127);
      expect(rgbColorToHslColor({ r: 255, g: 128, b: 128 }).s).toBe(100);
    });

    test('values are not rounded', () => {
      const hsv = rgbColorToHsvColor({ r: 153, g: 103, b: 109 });
      expect(hsv.h).toBeCloseTo(352.8, 10);
      expect(hsv.s).toBeCloseTo(32.6797, 4);
      expect(hsv.v).toBeCloseTo(60, 10);
    });

    test('hue branches: red max with blue above green, green max, blue max', () => {
      expect(rgbColorToHsvColor({ r: 255, g: 0, b: 128 }).h).toBeCloseTo(329.882, 3);
      expect(rgbColorToHsvColor({ r: 255, g: 128, b: 0 }).h).toBeCloseTo(30.118, 3);
      expect(rgbColorToHsvColor({ r: 0, g: 255, b: 128 }).h).toBeCloseTo(150.118, 3);
      expect(rgbColorToHsvColor({ r: 128, g: 0, b: 255 }).h).toBeCloseTo(270.118, 3);
    });

    test('hue is always in 0-360', () => {
      for (let r = 0; r < 256; r += 15) {
        for (let g = 0; g < 256; g += 15) {
          for (let b = 0; b < 256; b += 15) {
            const hsv = rgbColorToHsvColor({ r, g, b });
            expect(hsv.h).toBeGreaterThanOrEqual(0);
            expect(hsv.h).toBeLessThan(360);
            expect(hsv.s).toBeGreaterThanOrEqual(0);
            expect(hsv.s).toBeLessThanOrEqual(100);
            expect(hsv.v).toBeGreaterThanOrEqual(0);
            expect(hsv.v).toBeLessThanOrEqual(100);
          }
        }
      }
    });
  });

  describe('hsv round trip', () => {
    test('Matter saturation 0-254 survives hsv -> rgb -> hsv for every Matter hue', () => {
      let maxError = 0;
      for (let hue = 0; hue <= 254; hue++) {
        for (let saturation = 0; saturation <= 254; saturation++) {
          const hsv = rgbColorToHsvColor(hsvColorToRgbColor((hue * 360) / 254, (saturation * 100) / 254));
          maxError = Math.max(maxError, Math.abs(Math.round((hsv.s * 254) / 100) - saturation));
        }
      }
      expect(maxError).toBe(0);
    });

    test('Matter hue 0-254 survives hsv -> rgb -> hsv from half saturation up', () => {
      let maxError = 0;
      for (let hue = 0; hue <= 254; hue++) {
        for (let saturation = 127; saturation <= 254; saturation++) {
          const hsv = rgbColorToHsvColor(hsvColorToRgbColor((hue * 360) / 254, (saturation * 100) / 254));
          const delta = Math.abs((Math.round((hsv.h * 254) / 360) % 254) - (hue % 254));
          maxError = Math.max(maxError, Math.min(delta, 254 - delta));
        }
      }
      expect(maxError).toBe(0);
    });

    test('rgb survives rgb -> hsv -> rgb', () => {
      for (let r = 0; r < 256; r += 5) {
        for (let g = 0; g < 256; g += 5) {
          for (let b = 0; b < 256; b += 5) {
            const hsv = rgbColorToHsvColor({ r, g, b });
            expect(hsvColorToRgbColor(hsv.h, hsv.s, hsv.v)).toStrictEqual({ r, g, b });
          }
        }
      }
    });
  });

  describe('xyToHsv', () => {
    test('Pure Red', () => {
      expect(xyToHsv(colors[0].xy.x, colors[0].xy.y)).toStrictEqual({ h: 0, s: 100, v: 100 });
    });

    test('y = 0 gives a finite saturated purple', () => {
      const hsv = xyToHsv(20480 / 65536, 0);
      expect(hsv.h).toBeCloseTo(283.294, 3);
      expect(hsv.s).toBe(100);
      expect(hsv.v).toBe(100);
    });
  });

  describe('color-convert reference', () => {
    test.each(colorConvertReference)('$name rgbColorToHsvColor matches convert.rgb.hsv.raw', ({ rgb, hsv }) => {
      const result = rgbColorToHsvColor(rgb);
      expect(result.h).toBeCloseTo(hsv.h, 5);
      expect(result.s).toBeCloseTo(hsv.s, 5);
      expect(result.v).toBeCloseTo(hsv.v, 5);
    });

    test.each(colorConvertReference)('$name hsvColorToRgbColor returns the rgb of convert.rgb.hsv.raw', ({ rgb, hsv }) => {
      expect(hsvColorToRgbColor(hsv.h, hsv.s, hsv.v)).toStrictEqual(rgb);
    });

    test.each(colorConvertReference)('$name rgbColorToHslColor matches convert.rgb.hsl', ({ rgb, hsl }) => {
      expect(rgbColorToHslColor(rgb)).toStrictEqual(hsl);
    });

    test.each(colorConvertMatterReference)('Matter hue $hue saturation $saturation hsvColorToRgbColor matches convert.hsv.rgb', ({ hue, saturation, rgb }) => {
      expect(hsvColorToRgbColor((hue * 360) / 254, (saturation * 100) / 254)).toStrictEqual(rgb);
    });

    test.each(colorConvertDimReference)('hsv $hsv.h $hsv.s $hsv.v (halfway $halfway) hsvColorToRgbColor matches convert.hsv.rgb', ({ hsv, rgb }) => {
      expect(hsvColorToRgbColor(hsv.h, hsv.s, hsv.v)).toStrictEqual(rgb);
    });
  });

  describe('hsvToXy', () => {
    test.each(colors.slice(0, 12))('$name full saturation', (color) => {
      expect(hsvToXy(color.hsl.h, 100)).toStrictEqual(color.xy);
    });

    test('saturation 0 is the white of the wide gamut matrix for every hue', () => {
      for (let h = 0; h <= 360; h += 30) {
        expect(hsvToXy(h, 0)).toStrictEqual({ x: 0.3227, y: 0.329 });
      }
    });

    test('hue wraps around', () => {
      expect(hsvToXy(360, 100)).toStrictEqual(hsvToXy(0, 100));
      expect(hsvToXy(-120, 100)).toStrictEqual(hsvToXy(240, 100));
    });

    test('is rgbColorToXYColor of hsvColorToRgbColor', () => {
      for (let h = 0; h < 360; h += 15) {
        for (let s = 0; s <= 100; s += 10) {
          expect(hsvToXy(h, s)).toStrictEqual(rgbColorToXYColor(hsvColorToRgbColor(h, s)));
        }
      }
      expect(hsvToXy(0, 50)).toStrictEqual({ x: 0.5235, y: 0.3132 });
    });

    test('Matter hue and saturation survive hsvToXy -> xyToHsv', () => {
      const hueError = (a: number, b: number): number => {
        const d = Math.abs(a - b) % 254;
        return Math.min(d, 254 - d);
      };
      let maxSaturationError = 0;
      let maxHueErrorFrom16 = 0;
      let maxHueErrorFrom60 = 0;
      for (let hue = 0; hue <= 254; hue++) {
        for (let saturation = 0; saturation <= 254; saturation++) {
          const xy = hsvToXy((hue * 360) / 254, (saturation * 100) / 254);
          const hsv = xyToHsv(xy.x, xy.y);
          maxSaturationError = Math.max(maxSaturationError, Math.abs(Math.round((hsv.s * 254) / 100) - saturation));
          const error = hueError(Math.round((hsv.h * 254) / 360), hue);
          if (saturation >= 16) maxHueErrorFrom16 = Math.max(maxHueErrorFrom16, error);
          if (saturation >= 60) maxHueErrorFrom60 = Math.max(maxHueErrorFrom60, error);
        }
      }
      // xy is rounded to 4 digits and the color goes through 8-bit RGB: near white the hue has little meaning
      expect(maxSaturationError).toBeLessThanOrEqual(1);
      expect(maxHueErrorFrom16).toBeLessThanOrEqual(1);
      expect(maxHueErrorFrom60).toBe(0);
    });
  });
});
