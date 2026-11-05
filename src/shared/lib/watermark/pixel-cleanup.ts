export interface PixelCleanupResult {
  lsbBitsCleared: number;
  visibleWatermarkPixelsAdjusted: number;
  visibleRegionsAdjusted: number;
}

export interface PixelCleanupOptions {
  clearLsbPayloads?: boolean;
  suppressVisibleWatermarks?: boolean;
}

interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

const DEFAULT_OPTIONS: Required<PixelCleanupOptions> = {
  clearLsbPayloads: false,
  suppressVisibleWatermarks: false,
};

/**
 * Browser/server shared cleanup for non-Gemini watermarks.
 *
 * The visible-watermark pass targets common semi-transparent website badges
 * placed near image corners. Both cleanup passes are intentionally opt-in:
 * blind corner scanning and whole-image low-bit edits can soften natural
 * texture after export when no matching watermark is confidently detected.
 */
export function cleanWatermarkPixels(
  pixels: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  options: PixelCleanupOptions = {}
): PixelCleanupResult {
  const resolved = { ...DEFAULT_OPTIONS, ...options };
  const result: PixelCleanupResult = {
    lsbBitsCleared: 0,
    visibleWatermarkPixelsAdjusted: 0,
    visibleRegionsAdjusted: 0,
  };

  if (resolved.suppressVisibleWatermarks) {
    const visibleResult = suppressVisibleEdgeWatermarks(pixels, width, height);
    result.visibleWatermarkPixelsAdjusted =
      visibleResult.visibleWatermarkPixelsAdjusted;
    result.visibleRegionsAdjusted = visibleResult.visibleRegionsAdjusted;
  }

  if (resolved.clearLsbPayloads) {
    result.lsbBitsCleared = clearRgbLsbBits(pixels);
  }

  return result;
}

function clearRgbLsbBits(pixels: Uint8Array | Uint8ClampedArray): number {
  let changed = 0;

  for (let i = 0; i < pixels.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const idx = i + c;
      if ((pixels[idx] & 1) === 1) {
        pixels[idx] = pixels[idx] & 0xfe;
        changed++;
      }
    }

    const alphaIdx = i + 3;
    const alpha = pixels[alphaIdx];
    if (alpha > 0 && alpha < 255 && (alpha & 1) === 1) {
      pixels[alphaIdx] = alpha & 0xfe;
      changed++;
    }
  }

  return changed;
}

function suppressVisibleEdgeWatermarks(
  pixels: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number
): Pick<
  PixelCleanupResult,
  'visibleWatermarkPixelsAdjusted' | 'visibleRegionsAdjusted'
> {
  let visibleWatermarkPixelsAdjusted = 0;
  let visibleRegionsAdjusted = 0;

  for (const region of getLikelyWatermarkRegions(width, height)) {
    const adjusted = suppressRegionWatermark(pixels, width, height, region);
    if (adjusted > 0) {
      visibleWatermarkPixelsAdjusted += adjusted;
      visibleRegionsAdjusted++;
    }
  }

  return { visibleWatermarkPixelsAdjusted, visibleRegionsAdjusted };
}

function getLikelyWatermarkRegions(width: number, height: number): Region[] {
  const regionWidth = clampDimension(
    Math.round(width * 0.16),
    64,
    Math.min(width, 220)
  );
  const regionHeight = clampDimension(
    Math.round(height * 0.12),
    48,
    Math.min(height, 160)
  );
  const marginX = Math.min(16, Math.floor(width * 0.02));
  const marginY = Math.min(16, Math.floor(height * 0.02));

  return [
    {
      x: Math.max(0, width - regionWidth - marginX),
      y: Math.max(0, height - regionHeight - marginY),
      width: regionWidth,
      height: regionHeight,
    },
    {
      x: marginX,
      y: Math.max(0, height - regionHeight - marginY),
      width: regionWidth,
      height: regionHeight,
    },
    {
      x: Math.max(0, width - regionWidth - marginX),
      y: marginY,
      width: regionWidth,
      height: regionHeight,
    },
    {
      x: marginX,
      y: marginY,
      width: regionWidth,
      height: regionHeight,
    },
  ];
}

function suppressRegionWatermark(
  pixels: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  region: Region
): number {
  const source = new Uint8Array(pixels);
  const mask = new Uint8Array(region.width * region.height);
  let candidateCount = 0;

  for (let ry = 0; ry < region.height; ry++) {
    const y = region.y + ry;
    if (y <= 1 || y >= height - 2) continue;

    for (let rx = 0; rx < region.width; rx++) {
      const x = region.x + rx;
      if (x <= 1 || x >= width - 2) continue;

      const match = getWatermarkLikePixel(source, width, height, x, y);
      if (!match) continue;

      mask[ry * region.width + rx] = match.kind === 'bright' ? 1 : 2;
      candidateCount++;
    }
  }

  const minCandidates = Math.max(
    180,
    Math.round(region.width * region.height * 0.04)
  );
  if (candidateCount < minCandidates) return 0;

  let adjusted = 0;
  for (let ry = 0; ry < region.height; ry++) {
    const y = region.y + ry;
    for (let rx = 0; rx < region.width; rx++) {
      const mark = mask[ry * region.width + rx];
      if (mark === 0) continue;
      if (
        countNearbyMaskPixels(mask, region.width, region.height, rx, ry) < 7
      ) {
        continue;
      }

      const x = region.x + rx;
      const bg = sampleLocalBackground(source, width, height, x, y);
      const idx = (y * width + x) * 4;
      const brightness = getBrightness(
        source[idx],
        source[idx + 1],
        source[idx + 2]
      );
      const bgBrightness = getBrightness(bg.r, bg.g, bg.b);
      const alpha =
        mark === 1
          ? clamp(
              (brightness - bgBrightness) / Math.max(1, 255 - bgBrightness),
              0.08,
              0.28
            )
          : clamp(
              (bgBrightness - brightness) / Math.max(1, bgBrightness),
              0.08,
              0.28
            );

      for (let c = 0; c < 3; c++) {
        const overlay = mark === 1 ? 255 : 0;
        const recovered = (source[idx + c] - overlay * alpha) / (1 - alpha);
        const blended = recovered * 0.9 + bg.values[c] * 0.1;
        pixels[idx + c] = clampInt(Math.round(blended), 0, 255);
      }

      adjusted++;
    }
  }

  return adjusted;
}

function getWatermarkLikePixel(
  pixels: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number
): { kind: 'bright' | 'dark' } | null {
  const idx = (y * width + x) * 4;
  const bg = sampleLocalBackground(pixels, width, height, x, y);
  const delta = [
    pixels[idx] - bg.r,
    pixels[idx + 1] - bg.g,
    pixels[idx + 2] - bg.b,
  ];
  const deltaBrightness = (delta[0] + delta[1] + delta[2]) / 3;
  const spread = Math.max(...delta) - Math.min(...delta);
  const sameDirection =
    delta.filter((value) => Math.sign(value) === Math.sign(deltaBrightness))
      .length >= 2;

  if (!sameDirection || spread > 34) return null;
  if (Math.abs(deltaBrightness) < 16 || Math.abs(deltaBrightness) > 130) {
    return null;
  }

  const bgBrightness = getBrightness(bg.r, bg.g, bg.b);
  if (deltaBrightness > 0 && bgBrightness > 238) return null;
  if (deltaBrightness < 0 && bgBrightness < 18) return null;

  return { kind: deltaBrightness > 0 ? 'bright' : 'dark' };
}

function sampleLocalBackground(
  pixels: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number
): { r: number; g: number; b: number; values: [number, number, number] } {
  const offsets = [
    [-5, 0],
    [5, 0],
    [0, -5],
    [0, 5],
    [-4, -4],
    [4, -4],
    [-4, 4],
    [4, 4],
  ];
  const values: Array<[number, number, number]> = [];

  for (const [dx, dy] of offsets) {
    const sx = clampInt(x + dx, 0, width - 1);
    const sy = clampInt(y + dy, 0, height - 1);
    const idx = (sy * width + sx) * 4;
    values.push([pixels[idx], pixels[idx + 1], pixels[idx + 2]]);
  }

  values.sort(
    (a, b) => getBrightness(a[0], a[1], a[2]) - getBrightness(b[0], b[1], b[2])
  );

  const middle = values.slice(2, 6);
  const r = middle.reduce((sum, value) => sum + value[0], 0) / middle.length;
  const g = middle.reduce((sum, value) => sum + value[1], 0) / middle.length;
  const b = middle.reduce((sum, value) => sum + value[2], 0) / middle.length;

  return { r, g, b, values: [r, g, b] };
}

function countNearbyMaskPixels(
  mask: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number
): number {
  let count = 0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      if (mask[ny * width + nx] !== 0) count++;
    }
  }

  return count;
}

function getBrightness(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampDimension(
  value: number,
  preferredMin: number,
  max: number
): number {
  if (max <= preferredMin) return max;
  return clampInt(value, preferredMin, max);
}
