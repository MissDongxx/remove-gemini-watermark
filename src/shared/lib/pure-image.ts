/**
 * Pure JavaScript watermark removal — no Canvas API needed.
 * Works in Cloudflare Workers and other non-browser environments.
 *
 * Uses pngjs / jpeg-js for image decode/encode and the same
 * reverse-alpha-blending algorithm as the client-side remover.
 *
 * Alpha maps are pre-computed and embedded to avoid filesystem reads.
 *
 * IMPORTANT: pngjs's sync-inflate uses `Inflate.call(this, opts)` which
 * breaks in Cloudflare Workers where zlib classes are ES6 classes.
 * We handle this by catching the error at decode time and falling back
 * to a manual zlib.inflateSync-based PNG decode.
 */
import zlib from 'zlib';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

import { getEmbeddedAlphaMap } from './alpha-maps';
import {
  cleanWatermarkPixels,
  type PixelCleanupResult,
} from './watermark/pixel-cleanup';

// ---------------------------------------------------------------------------
// Fallback PNG read using zlib.inflateSync directly
// ---------------------------------------------------------------------------
// When pngjs's PNG.sync.read fails due to the Cloudflare Workers zlib class
// issue, we fall back to this manual implementation.

function pngReadFallback(buffer: Buffer): {
  width: number;
  height: number;
  data: Buffer;
} {
  // Minimal PNG parser — handles standard non-interlaced RGBA/RGB/grayscale PNGs
  const signature = buffer.slice(0, 8);
  if (
    signature[0] !== 0x89 ||
    signature[1] !== 0x50 ||
    signature[2] !== 0x4e ||
    signature[3] !== 0x47
  ) {
    throw new Error('Not a valid PNG file');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Buffer[] = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.slice(offset + 8, offset + 8 + length);

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }

    offset += 12 + length; // 4 (length) + 4 (type) + length + 4 (crc)
  }

  if (width === 0 || height === 0) {
    throw new Error('Invalid PNG: missing IHDR');
  }

  // Decompress IDAT data
  const compressed = Buffer.concat(idatChunks);
  const raw = zlib.inflateSync(compressed);

  // Determine bytes per pixel based on color type
  let bpp: number;
  switch (colorType) {
    case 0:
      bpp = 1;
      break; // Grayscale
    case 2:
      bpp = 3;
      break; // RGB
    case 4:
      bpp = 2;
      break; // Grayscale + Alpha
    case 6:
      bpp = 4;
      break; // RGBA
    default:
      throw new Error(`Unsupported PNG color type: ${colorType}`);
  }
  if (bitDepth !== 8) {
    throw new Error(
      `Unsupported PNG bit depth: ${bitDepth}, only 8-bit is supported`
    );
  }

  const stride = width * bpp + 1; // +1 for filter byte
  const rgba = Buffer.alloc(width * height * 4);

  // Decode each scanline (undo filtering)
  for (let y = 0; y < height; y++) {
    const filterType = raw[y * stride];
    const scanline = raw.slice(y * stride + 1, (y + 1) * stride);
    const prevLine =
      y > 0
        ? raw.slice((y - 1) * stride + 1, y * stride)
        : Buffer.alloc(width * bpp);

    // Apply PNG filter
    for (let x = 0; x < width * bpp; x++) {
      const a = x >= bpp ? scanline[x - bpp] : 0;
      const b = prevLine[x];
      const c = x >= bpp ? prevLine[x - bpp] : 0;

      switch (filterType) {
        case 0:
          break; // None
        case 1:
          scanline[x] = (scanline[x] + a) & 0xff;
          break; // Sub
        case 2:
          scanline[x] = (scanline[x] + b) & 0xff;
          break; // Up
        case 3:
          scanline[x] = (scanline[x] + ((a + b) >> 1)) & 0xff;
          break; // Average
        case 4: {
          // Paeth
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          scanline[x] =
            (scanline[x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) &
            0xff;
          break;
        }
      }
    }

    // Convert to RGBA
    for (let x = 0; x < width; x++) {
      const dstIdx = (y * width + x) * 4;
      switch (colorType) {
        case 0: // Grayscale
          rgba[dstIdx] = rgba[dstIdx + 1] = rgba[dstIdx + 2] = scanline[x];
          rgba[dstIdx + 3] = 255;
          break;
        case 2: // RGB
          rgba[dstIdx] = scanline[x * 3];
          rgba[dstIdx + 1] = scanline[x * 3 + 1];
          rgba[dstIdx + 2] = scanline[x * 3 + 2];
          rgba[dstIdx + 3] = 255;
          break;
        case 4: // Grayscale + Alpha
          rgba[dstIdx] = rgba[dstIdx + 1] = rgba[dstIdx + 2] = scanline[x * 2];
          rgba[dstIdx + 3] = scanline[x * 2 + 1];
          break;
        case 6: // RGBA
          rgba[dstIdx] = scanline[x * 4];
          rgba[dstIdx + 1] = scanline[x * 4 + 1];
          rgba[dstIdx + 2] = scanline[x * 4 + 2];
          rgba[dstIdx + 3] = scanline[x * 4 + 3];
          break;
      }
    }
  }

  return { width, height, data: rgba };
}

/**
 * Safely read a PNG buffer, falling back to manual decode if pngjs fails
 * (Cloudflare Workers zlib class issue).
 */
function safePngRead(buffer: Buffer): {
  width: number;
  height: number;
  data: Buffer;
} {
  try {
    return PNG.sync.read(buffer);
  } catch (err: any) {
    if (
      err?.message?.includes('cannot be invoked without') ||
      err?.message?.includes('is not a constructor') ||
      err?.message?.includes('zlib binding closed')
    ) {
      console.warn(
        '[pure-image] pngjs sync-inflate failed, using fallback decoder:',
        err.message
      );
      return pngReadFallback(buffer);
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Core: remove watermark from raw RGBA pixels
// ---------------------------------------------------------------------------

function removeWatermarkFromRGBA(
  pixels: Uint8Array,
  width: number,
  height: number
): boolean {
  const detection =
    detectGeminiWatermarkRegion(pixels, width, height) ||
    getDefaultGeminiWatermarkRegion(width, height);

  const { size: wmSize, x: x0, y: y0 } = detection;
  const alphaMap = getEmbeddedAlphaMap(wmSize);
  const bgBrightness = sampleRegionBackgroundBrightness(
    pixels,
    width,
    height,
    x0,
    y0,
    wmSize
  );
  const bgColor = sampleRegionBackgroundColor(pixels, width, x0, y0, wmSize);

  if (x0 < 0 || y0 < 0) return false;

  let modified = false;

  for (let wy = 0; wy < wmSize; wy++) {
    for (let wx = 0; wx < wmSize; wx++) {
      const alpha = getDilatedAlpha(alphaMap, wmSize, wy * wmSize + wx);
      if (alpha < 0.005) continue;

      const denominator = 1 - alpha;
      if (denominator < 0.01) continue;

      const idx = ((y0 + wy) * width + (x0 + wx)) * 4;
      const cloneX = Math.max(0, x0 + wx - wmSize);
      const cloneIdx = ((y0 + wy) * width + cloneX) * 4;
      const localBg: [number, number, number] = [
        pixels[cloneIdx],
        pixels[cloneIdx + 1],
        pixels[cloneIdx + 2],
      ];

      for (let c = 0; c < 3; c++) {
        pixels[idx + c] = Math.max(0, Math.min(255, Math.round(localBg[c])));
      }

      modified = true;
    }
  }

  return modified;
}

function getDefaultGeminiWatermarkRegion(
  width: number,
  height: number
): { x: number; y: number; size: number; confidence: number } {
  const size = width > 1024 && height > 1024 ? 96 : 48;
  const margin = size === 96 ? 64 : 32;

  return {
    x: width - margin - size,
    y: height - margin - size,
    size,
    confidence: 0,
  };
}

function detectGeminiWatermarkRegion(
  pixels: Uint8Array,
  width: number,
  height: number
): { x: number; y: number; size: number; confidence: number } | null {
  const candidates = [
    { size: 96, margin: 64 },
    { size: 96, margin: 48 },
    { size: 48, margin: 40 },
    { size: 48, margin: 32 },
    { size: 48, margin: 24 },
    { size: 48, margin: 16 },
  ];
  const offsets = [0, -8, 8, -16, 16];
  let best: { x: number; y: number; size: number; confidence: number } | null =
    null;

  for (const { size, margin } of candidates) {
    const alphaMap = getEmbeddedAlphaMap(size);

    for (const dx of offsets) {
      for (const dy of offsets) {
        const x0 = width - margin - size + dx;
        const y0 = height - margin - size + dy;
        if (x0 < 0 || y0 < 0 || x0 + size > width || y0 + size > height) {
          continue;
        }

        const bgBrightness = sampleRegionBackgroundBrightness(
          pixels,
          width,
          height,
          x0,
          y0,
          size
        );
        const confidence = matchEmbeddedAlphaPattern(
          pixels,
          width,
          x0,
          y0,
          size,
          alphaMap,
          bgBrightness
        );

        if (!best || confidence > best.confidence) {
          best = { x: x0, y: y0, size, confidence };
        }
      }
    }
  }

  return best || getDefaultGeminiWatermarkRegion(width, height);
}

function sampleRegionBackgroundBrightness(
  pixels: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  size: number
): number {
  const band = 4;
  let totalBrightness = 0;
  let count = 0;

  const samplePixel = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    totalBrightness += (pixels[idx] + pixels[idx + 1] + pixels[idx + 2]) / 3;
    count++;
  };

  const sampleY = Math.max(0, y0 - band);
  const sampleH = Math.min(band, y0);
  for (let y = sampleY; y < sampleY + sampleH; y++) {
    for (let x = x0; x < x0 + size; x++) samplePixel(x, y);
  }

  const sampleX = Math.max(0, x0 - band);
  const sampleW = Math.min(band, x0);
  for (let y = y0; y < y0 + size; y++) {
    for (let x = sampleX; x < sampleX + sampleW; x++) samplePixel(x, y);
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

function sampleRegionBackgroundColor(
  pixels: Uint8Array,
  width: number,
  x0: number,
  y0: number,
  size: number
): [number, number, number] {
  const band = 8;
  const samples: Array<[number, number, number]> = [];

  const samplePixel = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    samples.push([pixels[idx], pixels[idx + 1], pixels[idx + 2]]);
  };

  if (y0 >= band) {
    for (let y = y0 - band; y < y0; y++) {
      for (let x = x0; x < x0 + size; x++) samplePixel(x, y);
    }
  }

  if (x0 >= band) {
    for (let y = y0; y < y0 + size; y++) {
      for (let x = x0 - band; x < x0; x++) samplePixel(x, y);
    }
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
  pixels: Uint8Array,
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

function matchEmbeddedAlphaPattern(
  pixels: Uint8Array,
  width: number,
  x0: number,
  y0: number,
  size: number,
  alphaMap: Float32Array,
  bgBrightness: number
): number {
  let matchScore = 0;
  let testCount = 0;

  for (let wy = 0; wy < size; wy++) {
    for (let wx = 0; wx < size; wx++) {
      const expectedAlpha = alphaMap[wy * size + wx];
      if (expectedAlpha < 0.05) continue;

      const idx = ((y0 + wy) * width + (x0 + wx)) * 4;
      const brightness = (pixels[idx] + pixels[idx + 1] + pixels[idx + 2]) / 3;
      const expectedElevation = expectedAlpha * (255 - bgBrightness) * 0.35;
      const minBrightness = bgBrightness + expectedElevation;

      if (brightness >= minBrightness && brightness <= 255) {
        matchScore++;
      }

      testCount++;
    }
  }

  return testCount > 0 ? matchScore / testCount : 0;
}

function getBrightness(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

// ---------------------------------------------------------------------------
// Detect JPEG by magic bytes
// ---------------------------------------------------------------------------

function isJPEG(buffer: Buffer): boolean {
  return buffer[0] === 0xff && buffer[1] === 0xd8;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Remove Gemini watermark from an image buffer using pure JavaScript.
 *
 * @param buffer - Raw image file bytes (PNG or JPEG)
 * @returns Object with the processed buffer and a flag indicating JPEG format
 */
export function removeWatermarkPureJS(buffer: Buffer): {
  buffer: Buffer;
  isJPEG: boolean;
  stats: {
    geminiWatermarkRemoved: boolean;
    cleanup: PixelCleanupResult;
  };
} {
  const jpegInput = isJPEG(buffer);

  let width: number;
  let height: number;
  let rgba: Buffer;

  if (jpegInput) {
    const decoded = jpeg.decode(buffer, { maxMemoryUsageInMB: 1024 });
    width = decoded.width;
    height = decoded.height;
    rgba = Buffer.from(decoded.data);
  } else {
    const png = safePngRead(buffer);
    width = png.width;
    height = png.height;
    rgba = png.data;
  }

  const geminiWatermarkRemoved = removeWatermarkFromRGBA(rgba, width, height);
  const cleanup = cleanWatermarkPixels(rgba, width, height);
  const stats = { geminiWatermarkRemoved, cleanup };

  if (jpegInput) {
    const encoded = jpeg.encode({ width, height, data: rgba as Buffer }, 92);
    return { buffer: Buffer.from(encoded.data), isJPEG: true, stats };
  } else {
    const outPng = new PNG({ width, height });
    rgba.copy(outPng.data);
    const encoded = PNG.sync.write(outPng);
    return { buffer: encoded, isJPEG: false, stats };
  }
}
