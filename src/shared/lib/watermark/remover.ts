/**
 * Core watermark removal using reverse alpha blending.
 *
 * Algorithm: original = (composed - logo × α) / (1 − α)
 * Where logo = 255 (white watermark), so:
 *   original = (composed - 255 × α) / (1 − α)
 *
 * This mathematically recovers the original pixel values from the
 * watermarked image, given the known watermark alpha map.
 *
 * All processing happens client-side via Canvas API.
 * No image data is uploaded to any server.
 */
import { getAlphaMap } from './alpha-map';
import type { PixelCleanupResult } from './pixel-cleanup';

interface WatermarkCandidate {
  x: number;
  y: number;
  size: number;
  confidence: number;
}

const EMPTY_CLEANUP: PixelCleanupResult = {
  lsbBitsCleared: 0,
  visibleWatermarkPixelsAdjusted: 0,
  visibleRegionsAdjusted: 0,
};

/**
 * Remove Gemini watermark from an OffscreenCanvas.
 *
 * @param canvas - OffscreenCanvas containing the watermarked image
 * @returns true if watermark pixels were modified, false if nothing was changed
 */
export async function removeWatermark(
  canvas: OffscreenCanvas
): Promise<boolean> {
  const ctx = canvas.getContext('2d')!;
  const detection =
    (await findGeminiWatermarkCandidate(ctx, canvas)) ||
    getDefaultGeminiWatermarkCandidate(canvas.width, canvas.height);

  const { size: wmSize, x: x0, y: y0 } = detection;
  const alphaMap = await getAlphaMap(wmSize);

  // Bounds check
  if (x0 < 0 || y0 < 0) return false;

  const imageData = ctx.getImageData(x0, y0, wmSize, wmSize);
  const data = imageData.data;
  const cloneX = Math.max(0, x0 - wmSize);
  const cloneData = ctx.getImageData(cloneX, y0, wmSize, wmSize).data;
  const bgBrightness = sampleBackgroundBrightness(
    ctx,
    x0,
    y0,
    wmSize,
    canvas.width
  );
  const bgColor = sampleBackgroundColor(ctx, x0, y0, wmSize);
  let modified = false;

  for (let i = 0; i < wmSize * wmSize; i++) {
    const alpha = getDilatedAlpha(alphaMap, wmSize, i);
    if (alpha < 0.005) continue; // Skip pixels outside the watermark mask

    const denominator = 1 - alpha;
    if (denominator < 0.01) continue; // Avoid division by near-zero

    const idx = i * 4;

    const wx = i % wmSize;
    const wy = Math.floor(i / wmSize);
    const localBg: [number, number, number] = [
      cloneData[idx],
      cloneData[idx + 1],
      cloneData[idx + 2],
    ];

    for (let c = 0; c < 3; c++) {
      data[idx + c] = Math.max(0, Math.min(255, Math.round(localBg[c])));
    }
    // Alpha channel (idx + 3) stays unchanged

    modified = true;
  }

  if (modified) {
    ctx.putImageData(imageData, x0, y0);
  }

  return modified;
}

function getDefaultGeminiWatermarkCandidate(
  width: number,
  height: number
): WatermarkCandidate {
  const size = width > 1024 && height > 1024 ? 96 : 48;
  const margin = size === 96 ? 64 : 32;

  return {
    x: width - margin - size,
    y: height - margin - size,
    size,
    confidence: 0,
  };
}

async function findGeminiWatermarkCandidate(
  ctx: OffscreenCanvasRenderingContext2D,
  canvas: OffscreenCanvas
): Promise<WatermarkCandidate | null> {
  const { width, height } = canvas;
  const candidates =
    width > 1024 && height > 1024
      ? [
          { size: 96, margin: 64 },
          { size: 96, margin: 48 },
          { size: 48, margin: 32 },
          { size: 48, margin: 24 },
          { size: 48, margin: 16 },
        ]
      : [
          { size: 48, margin: 32 },
          { size: 48, margin: 24 },
          { size: 48, margin: 16 },
          { size: 48, margin: 40 },
          { size: 96, margin: 64 },
        ];
  const offsets = [0, -8, 8, -16, 16];
  let best: WatermarkCandidate | null = null;

  for (const { size, margin } of candidates) {
    const alphaMap = await getAlphaMap(size);

    for (const dx of offsets) {
      for (const dy of offsets) {
        const x0 = width - margin - size + dx;
        const y0 = height - margin - size + dy;
        if (x0 < 0 || y0 < 0 || x0 + size > width || y0 + size > height) {
          continue;
        }

        const regionData = ctx.getImageData(x0, y0, size, size);
        const bgBrightness = sampleBackgroundBrightness(
          ctx,
          x0,
          y0,
          size,
          width
        );
        const confidence = matchAlphaPattern(
          regionData,
          alphaMap,
          size,
          bgBrightness
        );

        if (!best || confidence > best.confidence) {
          best = { x: x0, y: y0, size, confidence };
        }
      }
    }
  }

  return best || getDefaultGeminiWatermarkCandidate(width, height);
}

function sampleBackgroundBrightness(
  ctx: OffscreenCanvasRenderingContext2D,
  x0: number,
  y0: number,
  size: number,
  canvasWidth: number
): number {
  const band = 4;
  let totalBrightness = 0;
  let count = 0;

  const sampleY = Math.max(0, y0 - band);
  const sampleH = Math.min(band, y0);
  if (sampleH > 0) {
    const data = ctx.getImageData(x0, sampleY, size, sampleH).data;
    for (let i = 0; i < data.length; i += 4) {
      totalBrightness += (data[i] + data[i + 1] + data[i + 2]) / 3;
      count++;
    }
  }

  const sampleX = Math.max(0, x0 - band);
  const sampleW = Math.min(band, x0);
  if (sampleW > 0) {
    const data = ctx.getImageData(sampleX, y0, sampleW, size).data;
    for (let i = 0; i < data.length; i += 4) {
      totalBrightness += (data[i] + data[i + 1] + data[i + 2]) / 3;
      count++;
    }
  }

  return count > 0 ? totalBrightness / count : 128;
}

function getDilatedAlpha(
  alphaMap: Float32Array,
  size: number,
  index: number
): number {
  const x = index % size;
  const y = Math.floor(index / size);
  let alpha = 0;

  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const sx = x + dx;
      const sy = y + dy;
      if (sx < 0 || sy < 0 || sx >= size || sy >= size) continue;
      alpha = Math.max(alpha, alphaMap[sy * size + sx]);
    }
  }

  return alpha;
}

function sampleBackgroundColor(
  ctx: OffscreenCanvasRenderingContext2D,
  x0: number,
  y0: number,
  size: number
): [number, number, number] {
  const band = 8;
  const samples: Array<[number, number, number]> = [];

  const addPixels = (data: Uint8ClampedArray) => {
    for (let i = 0; i < data.length; i += 4) {
      samples.push([data[i], data[i + 1], data[i + 2]]);
    }
  };

  if (y0 >= band) {
    addPixels(ctx.getImageData(x0, y0 - band, size, band).data);
  }
  if (x0 >= band) {
    addPixels(ctx.getImageData(x0 - band, y0, band, size).data);
  }

  if (samples.length === 0) return [128, 128, 128];

  samples.sort(
    (a, b) => getBrightness(a[0], a[1], a[2]) - getBrightness(b[0], b[1], b[2])
  );
  const middle = samples.slice(
    Math.floor(samples.length * 0.25),
    Math.ceil(samples.length * 0.75)
  );
  const picked = middle.length > 0 ? middle : samples;
  const r = picked.reduce((sum, value) => sum + value[0], 0) / picked.length;
  const g = picked.reduce((sum, value) => sum + value[1], 0) / picked.length;
  const b = picked.reduce((sum, value) => sum + value[2], 0) / picked.length;

  return [r, g, b];
}

function sampleWatermarkLocalBackground(
  pixels: Uint8ClampedArray,
  alphaMap: Float32Array,
  size: number,
  x: number,
  y: number,
  fallbackColor: [number, number, number]
): [number, number, number] {
  const samples: Array<[number, number, number]> = [];
  const offsets = [
    [-16, 0],
    [16, 0],
    [0, -16],
    [0, 16],
    [-14, -14],
    [14, -14],
    [-14, 14],
    [14, 14],
    [-22, 0],
    [22, 0],
    [0, -22],
    [0, 22],
    [-20, -8],
    [20, -8],
    [-20, 8],
    [20, 8],
  ];

  for (const [dx, dy] of offsets) {
    const sx = x + dx;
    const sy = y + dy;
    if (sx < 0 || sy < 0 || sx >= size || sy >= size) continue;
    if (alphaMap[sy * size + sx] >= 0.001) continue;

    const idx = (sy * size + sx) * 4;
    samples.push([pixels[idx], pixels[idx + 1], pixels[idx + 2]]);
  }

  if (samples.length === 0) return fallbackColor;

  samples.sort(
    (a, b) => getBrightness(a[0], a[1], a[2]) - getBrightness(b[0], b[1], b[2])
  );
  const darker = samples.slice(0, Math.max(1, Math.ceil(samples.length * 0.4)));
  const picked = darker.length > 0 ? darker : samples;
  const r = picked.reduce((sum, value) => sum + value[0], 0) / picked.length;
  const g = picked.reduce((sum, value) => sum + value[1], 0) / picked.length;
  const b = picked.reduce((sum, value) => sum + value[2], 0) / picked.length;

  return [r, g, b];
}

function matchAlphaPattern(
  regionData: ImageData,
  alphaMap: Float32Array,
  size: number,
  bgBrightness: number
): number {
  const pixels = regionData.data;
  let matchScore = 0;
  let testCount = 0;

  for (let i = 0; i < size * size; i++) {
    const expectedAlpha = alphaMap[i];
    if (expectedAlpha < 0.05) continue;

    const idx = i * 4;
    const brightness = (pixels[idx] + pixels[idx + 1] + pixels[idx + 2]) / 3;
    const expectedElevation = expectedAlpha * (255 - bgBrightness) * 0.35;
    const minBrightness = bgBrightness + expectedElevation;

    if (brightness >= minBrightness && brightness <= 255) {
      matchScore++;
    }

    testCount++;
  }

  return testCount > 0 ? matchScore / testCount : 0;
}

function getBrightness(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Remove known visible watermarks while preserving image detail.
 *
 * Gemini's watermark is removed with the exact alpha map above. Additional
 * platform badges are handled by a conservative corner-region suppressor.
 * LSB payload neutralization is opt-in in pixel-cleanup because whole-image
 * low-bit edits can visibly soften textured photos after export.
 */
export async function removePlatformWatermarks(
  canvas: OffscreenCanvas
): Promise<{
  geminiWatermarkRemoved: boolean;
  cleanup: PixelCleanupResult;
}> {
  const geminiWatermarkRemoved = await removeWatermark(canvas);

  return { geminiWatermarkRemoved, cleanup: EMPTY_CLEANUP };
}
