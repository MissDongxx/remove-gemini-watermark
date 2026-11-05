/**
 * Client-side watermark detection engine.
 *
 * Compares image pixels against known watermark alpha maps to determine
 * if a visible Gemini watermark is present. Also provides a function to
 * run full metadata analysis on a file.
 */

import { getAlphaMap } from './alpha-map';
import type {
  DetectionConfidence,
  DetectionResult,
  InvisibleWatermarkHeuristicResult,
  InvisibleWatermarkRisk,
  InvisibleWatermarkSignal,
  LsbChannelStats,
  LsbPayloadCandidate,
  LsbSteganographyResult,
  LsbSteganographyRisk,
  LsbSteganographySignal,
  WatermarkType,
} from './types';

/** Watermark candidate sizes with their default margins (right-bottom corner) */
const SIZE_CANDIDATES = [
  { size: 128, margin: 80 },
  { size: 96, margin: 64 },
  { size: 72, margin: 48 },
  { size: 48, margin: 32 },
  { size: 32, margin: 16 },
];

/** Pixel offsets to scan around the nominal position (handles slight misalignment) */
const POSITION_OFFSETS = [0, -8, -16];

/**
 * Detect if an image contains a Gemini watermark.
 *
 * Extracts the bottom-right corner region and compares it against
 * the known alpha map pattern. Tests multiple sizes and slight position
 * offsets to handle scaling and minor cropping.
 *
 * @param canvas - OffscreenCanvas with the loaded image
 * @returns DetectionResult with confidence and location
 */
export async function detectWatermark(
  canvas: OffscreenCanvas
): Promise<DetectionResult> {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d')!;

  const candidates: Array<{
    size: number;
    margin: number;
    confidence: number;
    offsetX: number;
    offsetY: number;
  }> = [];

  for (const { size, margin } of SIZE_CANDIDATES) {
    // Only test sizes that have a corresponding alpha map asset
    const alphaMap = await tryGetAlphaMap(size);
    if (!alphaMap) continue;

    for (const dx of POSITION_OFFSETS) {
      for (const dy of POSITION_OFFSETS) {
        const x0 = width - margin - size + dx;
        const y0 = height - margin - size + dy;

        // Bounds check
        if (x0 < 0 || y0 < 0) continue;
        if (x0 + size > width || y0 + size > height) continue;

        const regionData = ctx.getImageData(x0, y0, size, size);
        // Sample surrounding background for adaptive comparison
        const bgBrightness = sampleBackgroundBrightness(
          ctx,
          x0,
          y0,
          size,
          width,
          height
        );
        const confidence = matchAlphaPattern(
          regionData,
          alphaMap,
          size,
          bgBrightness
        );

        candidates.push({ size, margin, confidence, offsetX: dx, offsetY: dy });
      }
    }
  }

  // Pick the best match
  const best = candidates.reduce(
    (prev, curr) => (curr.confidence > prev.confidence ? curr : prev),
    { size: 0, margin: 0, confidence: 0, offsetX: 0, offsetY: 0 }
  );

  const detected = best.confidence > 0.3;
  const confidenceLevel = getConfidenceLevel(best.confidence);

  return {
    detected,
    confidence: best.confidence,
    confidenceLevel,
    watermarkType: detected ? 'gemini' : 'none',
    location: detected
      ? {
          x: width - best.margin - best.size + best.offsetX,
          y: height - best.margin - best.size + best.offsetY,
          size: best.size,
        }
      : null,
    details: buildDetails(best, width, height),
  };
}

/**
 * Experimental invisible watermark signal analysis.
 *
 * This does not detect SynthID directly. Proprietary statistical watermarks
 * need the original detector/model or keys. The heuristic below only surfaces
 * weak pixel-statistical signals that can also be caused by compression,
 * sharpening, denoising, upscaling, or ordinary camera/image noise.
 */
export function analyzeInvisibleWatermarkHeuristics(
  canvas: OffscreenCanvas
): InvisibleWatermarkHeuristicResult {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d')!;
  const maxSide = 384;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const sampleWidth = Math.max(1, Math.round(width * scale));
  const sampleHeight = Math.max(1, Math.round(height * scale));

  const sampleCanvas = new OffscreenCanvas(sampleWidth, sampleHeight);
  const sampleCtx = sampleCanvas.getContext('2d')!;
  sampleCtx.drawImage(canvas, 0, 0, sampleWidth, sampleHeight);

  const pixels = sampleCtx.getImageData(0, 0, sampleWidth, sampleHeight).data;
  const luma = new Float32Array(sampleWidth * sampleHeight);

  let lsbOnes = 0;
  let lsbCount = 0;
  for (let i = 0, p = 0; i < pixels.length; i += 4, p++) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    luma[p] = 0.299 * r + 0.587 * g + 0.114 * b;
    lsbOnes += (r & 1) + (g & 1) + (b & 1);
    lsbCount += 3;
  }

  const lsbRatio = lsbCount > 0 ? lsbOnes / lsbCount : 0.5;
  const lsbBalanceScore = 1 - Math.min(1, Math.abs(lsbRatio - 0.5) / 0.08);

  let residualTotal = 0;
  let residualCount = 0;
  const blockSize = 16;
  const blockResiduals: number[] = [];

  for (let y = 1; y < sampleHeight - 1; y++) {
    let blockSum = 0;
    let blockCount = 0;

    for (let x = 1; x < sampleWidth - 1; x++) {
      const idx = y * sampleWidth + x;
      const neighborAvg =
        (luma[idx - 1] +
          luma[idx + 1] +
          luma[idx - sampleWidth] +
          luma[idx + sampleWidth]) /
        4;
      const residual = Math.abs(luma[idx] - neighborAvg);
      residualTotal += residual;
      residualCount++;
      blockSum += residual;
      blockCount++;

      if (x % blockSize === blockSize - 1 && blockCount > 0) {
        blockResiduals.push(blockSum / blockCount);
        blockSum = 0;
        blockCount = 0;
      }
    }

    if (y % blockSize !== blockSize - 1 && blockCount > 0) {
      blockResiduals.push(blockSum / blockCount);
    }
  }

  const avgResidual = residualCount > 0 ? residualTotal / residualCount : 0;
  const highFrequencyScore = Math.min(1, avgResidual / 18);
  const residualUniformityScore = getUniformityScore(blockResiduals);

  const score =
    lsbBalanceScore * 0.28 +
    residualUniformityScore * 0.42 +
    highFrequencyScore * 0.3;

  const signals: InvisibleWatermarkSignal[] = [];
  if (lsbBalanceScore > 0.82) signals.push('low_bit_balance');
  if (residualUniformityScore > 0.72) signals.push('uniform_residual');
  if (highFrequencyScore > 0.5) signals.push('high_frequency_noise');
  if (signals.length === 0) signals.push('no_strong_signal');

  return {
    score: Math.max(0, Math.min(1, score)),
    risk: getInvisibleRisk(score, signals),
    signals,
    sampleCount: sampleWidth * sampleHeight,
  };
}

function getUniformityScore(values: number[]): number {
  if (values.length < 2) return 0;

  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  if (mean <= 0) return 0;

  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  const coefficientOfVariation = Math.sqrt(variance) / mean;

  return 1 - Math.min(1, coefficientOfVariation / 1.2);
}

function getInvisibleRisk(
  score: number,
  signals: InvisibleWatermarkSignal[]
): InvisibleWatermarkRisk {
  const signalCount = signals.filter(
    (signal) => signal !== 'no_strong_signal'
  ).length;

  if (score >= 0.7 && signalCount >= 2) return 'elevated';
  if (score >= 0.45 && signalCount >= 1) return 'medium';
  return 'low';
}

/**
 * Experimental LSB steganography analysis inspired by zsteg/StegExpose-style
 * browser-friendly checks. This is useful for simple, known-format LSB payloads
 * in decoded image pixels, but it is not a universal steganalysis classifier.
 */
export function analyzeLsbSteganography(
  canvas: OffscreenCanvas
): LsbSteganographyResult {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d')!;
  const maxSide = 512;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const sampleWidth = Math.max(1, Math.round(width * scale));
  const sampleHeight = Math.max(1, Math.round(height * scale));

  const sampleCanvas = new OffscreenCanvas(sampleWidth, sampleHeight);
  const sampleCtx = sampleCanvas.getContext('2d')!;
  sampleCtx.drawImage(canvas, 0, 0, sampleWidth, sampleHeight);
  const pixels = sampleCtx.getImageData(0, 0, sampleWidth, sampleHeight).data;

  const channelStats = getLsbChannelStats(pixels);
  const candidates = findLsbPayloadCandidates(pixels);

  const maxEntropy = Math.max(...channelStats.map((stat) => stat.entropy), 0);
  const maxBalance = Math.max(
    ...channelStats.map(
      (stat) => 1 - Math.min(1, Math.abs(stat.oneRatio - 0.5) / 0.08)
    ),
    0
  );
  const alphaStat = channelStats.find((stat) => stat.channel === 'alpha');
  const alphaSignal = Boolean(
    alphaStat && alphaStat.bitCount > 0 && alphaStat.entropy > 0.65
  );

  const signals: LsbSteganographySignal[] = [];
  if (candidates.length > 0) signals.push('possible_payload_header');
  if (maxEntropy > 0.96) signals.push('high_lsb_entropy');
  if (maxBalance > 0.85) signals.push('balanced_lsb_distribution');
  if (alphaSignal) signals.push('alpha_channel_variation');
  if (signals.length === 0) signals.push('no_lsb_signal');

  const candidateScore = Math.min(1, candidates.length * 0.45);
  const statisticalScore = maxEntropy * 0.32 + maxBalance * 0.28;
  const alphaScore = alphaSignal ? 0.12 : 0;
  const score = Math.min(1, candidateScore + statisticalScore + alphaScore);

  return {
    score,
    risk: getLsbRisk(score, candidates, signals),
    signals,
    channelStats,
    candidates,
  };
}

function getLsbChannelStats(pixels: Uint8ClampedArray): LsbChannelStats[] {
  const definitions: Array<{
    channel: LsbChannelStats['channel'];
    offset: number;
  }> = [
    { channel: 'red', offset: 0 },
    { channel: 'green', offset: 1 },
    { channel: 'blue', offset: 2 },
    { channel: 'alpha', offset: 3 },
  ];

  return definitions.map(({ channel, offset }) => {
    let ones = 0;
    let bitCount = 0;
    let alphaVaries = false;

    for (let i = offset; i < pixels.length; i += 4) {
      if (channel === 'alpha' && pixels[i] === 255) continue;
      if (channel === 'alpha') alphaVaries = true;
      ones += pixels[i] & 1;
      bitCount++;
    }

    if (channel === 'alpha' && !alphaVaries) {
      return { channel, bitCount: 0, oneRatio: 0, entropy: 0 };
    }

    const oneRatio = bitCount > 0 ? ones / bitCount : 0;
    return {
      channel,
      bitCount,
      oneRatio,
      entropy: getBinaryEntropy(oneRatio),
    };
  });
}

function findLsbPayloadCandidates(
  pixels: Uint8ClampedArray
): LsbPayloadCandidate[] {
  const channelSets: Array<{ name: string; offsets: number[] }> = [
    { name: 'rgb', offsets: [0, 1, 2] },
    { name: 'rgba', offsets: [0, 1, 2, 3] },
    { name: 'bgr', offsets: [2, 1, 0] },
    { name: 'red', offsets: [0] },
    { name: 'green', offsets: [1] },
    { name: 'blue', offsets: [2] },
    { name: 'alpha', offsets: [3] },
  ];
  const candidates: LsbPayloadCandidate[] = [];

  for (const channelSet of channelSets) {
    for (const bitOrder of ['lsb-first', 'msb-first'] as const) {
      const bytes = extractLsbBytes(pixels, channelSet.offsets, bitOrder, 4096);
      const matches = findMagicMatches(bytes);
      for (const match of matches) {
        candidates.push({
          channelSet: channelSet.name,
          bitOrder,
          magic: match.magic,
          offsetBytes: match.offsetBytes,
          preview: getAsciiPreview(bytes, match.offsetBytes),
        });
      }
    }
  }

  return dedupeLsbCandidates(candidates).slice(0, 8);
}

function extractLsbBytes(
  pixels: Uint8ClampedArray,
  offsets: number[],
  bitOrder: 'lsb-first' | 'msb-first',
  maxBytes: number
): Uint8Array {
  const bytes = new Uint8Array(maxBytes);
  let byte = 0;
  let bitIndex = 0;
  let byteIndex = 0;

  for (
    let pixelIndex = 0;
    pixelIndex < pixels.length && byteIndex < maxBytes;
    pixelIndex += 4
  ) {
    for (const offset of offsets) {
      if (byteIndex >= maxBytes) break;
      const bit = pixels[pixelIndex + offset] & 1;
      if (bitOrder === 'lsb-first') {
        byte |= bit << bitIndex;
      } else {
        byte = (byte << 1) | bit;
      }

      bitIndex++;
      if (bitIndex === 8) {
        bytes[byteIndex] = byte;
        byteIndex++;
        byte = 0;
        bitIndex = 0;
      }
    }
  }

  return bytes.slice(0, byteIndex);
}

function findMagicMatches(
  bytes: Uint8Array
): Array<{ magic: string; offsetBytes: number }> {
  const signatures: Array<{ magic: string; bytes: number[] | string }> = [
    { magic: 'PNG image payload', bytes: [0x89, 0x50, 0x4e, 0x47] },
    { magic: 'JPEG image payload', bytes: [0xff, 0xd8, 0xff] },
    { magic: 'GIF image payload', bytes: 'GIF8' },
    { magic: 'ZIP/OpenXML payload', bytes: [0x50, 0x4b, 0x03, 0x04] },
    { magic: 'GZip payload', bytes: [0x1f, 0x8b] },
    { magic: 'PDF payload', bytes: '%PDF' },
    { magic: '7-Zip payload', bytes: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c] },
    { magic: 'RAR payload', bytes: 'Rar!' },
    { magic: 'OpenStego marker', bytes: 'OPENSTEGO' },
    { magic: 'OpenStego marker', bytes: 'OpenStego' },
  ];

  const matches: Array<{ magic: string; offsetBytes: number }> = [];
  const maxOffset = Math.min(bytes.length, 512);

  for (const signature of signatures) {
    const pattern =
      typeof signature.bytes === 'string'
        ? Array.from(signature.bytes).map((char) => char.charCodeAt(0))
        : signature.bytes;

    for (let offset = 0; offset <= maxOffset - pattern.length; offset++) {
      let matched = true;
      for (let i = 0; i < pattern.length; i++) {
        if (bytes[offset + i] !== pattern[i]) {
          matched = false;
          break;
        }
      }
      if (matched) {
        matches.push({ magic: signature.magic, offsetBytes: offset });
        break;
      }
    }
  }

  return matches;
}

function dedupeLsbCandidates(
  candidates: LsbPayloadCandidate[]
): LsbPayloadCandidate[] {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = `${candidate.channelSet}:${candidate.bitOrder}:${candidate.magic}:${candidate.offsetBytes}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function getAsciiPreview(bytes: Uint8Array, offset: number): string {
  const previewBytes = bytes.slice(offset, offset + 48);
  return Array.from(previewBytes)
    .map((byte) =>
      byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : '.'
    )
    .join('');
}

function getBinaryEntropy(oneRatio: number): number {
  if (oneRatio <= 0 || oneRatio >= 1) return 0;
  return (
    -oneRatio * Math.log2(oneRatio) - (1 - oneRatio) * Math.log2(1 - oneRatio)
  );
}

function getLsbRisk(
  score: number,
  candidates: LsbPayloadCandidate[],
  signals: LsbSteganographySignal[]
): LsbSteganographyRisk {
  if (candidates.length > 0) return 'elevated';
  const signalCount = signals.filter(
    (signal) => signal !== 'no_lsb_signal'
  ).length;
  if (score >= 0.72 && signalCount >= 2) return 'elevated';
  if (score >= 0.5 && signalCount >= 1) return 'medium';
  return 'low';
}

/**
 * Try to load alpha map, return null if the asset doesn't exist.
 */
async function tryGetAlphaMap(size: number): Promise<Float32Array | null> {
  try {
    return await getAlphaMap(size);
  } catch {
    return null;
  }
}

/**
 * Sample average brightness from the region surrounding the watermark area.
 * Uses pixels just outside the watermark rectangle to estimate background brightness.
 */
function sampleBackgroundBrightness(
  ctx: OffscreenCanvasRenderingContext2D,
  x0: number,
  y0: number,
  size: number,
  canvasWidth: number,
  canvasHeight: number
): number {
  // Sample a ring of pixels around the watermark region
  const band = 4; // pixels wide sample band
  let totalBrightness = 0;
  let count = 0;

  // Sample from the region above the watermark area
  const sampleY = Math.max(0, y0 - band);
  const sampleH = Math.min(band, y0);
  if (sampleH > 0) {
    const data = ctx.getImageData(x0, sampleY, size, sampleH);
    for (let i = 0; i < data.data.length; i += 4) {
      totalBrightness +=
        (data.data[i] + data.data[i + 1] + data.data[i + 2]) / 3;
      count++;
    }
  }

  // Sample from the region to the left of the watermark area
  const sampleX = Math.max(0, x0 - band);
  const sampleW = Math.min(band, x0);
  if (sampleW > 0) {
    const data = ctx.getImageData(sampleX, y0, sampleW, size);
    for (let i = 0; i < data.data.length; i += 4) {
      totalBrightness +=
        (data.data[i] + data.data[i + 1] + data.data[i + 2]) / 3;
      count++;
    }
  }

  return count > 0 ? totalBrightness / count : 128;
}

/**
 * Compare a region of pixels against the known alpha map.
 *
 * Strategy: For each pixel where the alpha map has significant opacity,
 * check if the pixel is brighter than the surrounding background, proportional
 * to the expected watermark alpha contribution.
 */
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
    // Only test pixels where the watermark has meaningful opacity
    if (expectedAlpha < 0.05) continue;

    const idx = i * 4;
    const r = pixels[idx];
    const g = pixels[idx + 1];
    const b = pixels[idx + 2];
    const brightness = (r + g + b) / 3;

    // The Gemini watermark is white/semi-transparent.
    // Watermarked pixel brightness ≈ bgBrightness * (1 - alpha) + 255 * alpha
    // Expected elevation above background: alpha * (255 - bgBrightness)
    // We require at least 40% of the expected elevation as a minimum threshold
    const expectedElevation = expectedAlpha * (255 - bgBrightness) * 0.4;
    const minBrightness = bgBrightness + expectedElevation;

    if (brightness >= minBrightness && brightness <= 255) {
      matchScore++;
    }

    testCount++;
  }

  return testCount > 0 ? matchScore / testCount : 0;
}

function getConfidenceLevel(confidence: number): DetectionConfidence {
  if (confidence > 0.7) return 'detected';
  if (confidence > 0.3) return 'possible';
  return 'not_detected';
}

function buildDetails(
  best: {
    size: number;
    margin: number;
    confidence: number;
    offsetX: number;
    offsetY: number;
  },
  width: number,
  height: number
): string {
  if (best.confidence < 0.3) {
    return 'No watermark detected. The image does not appear to contain a known AI watermark pattern.';
  }

  const size = best.size;
  const percentage = Math.round(best.confidence * 100);
  const level = best.confidence > 0.7 ? 'High' : 'Moderate';
  const offsetInfo =
    best.offsetX !== 0 || best.offsetY !== 0
      ? ` (offset: ${best.offsetX},${best.offsetY})`
      : '';

  return (
    `${level} confidence (${percentage}%) match for Gemini watermark pattern ` +
    `(${size}x${size}px at bottom-right corner, margin: ${best.margin}px${offsetInfo}). ` +
    `Image dimensions: ${width}x${height}px.`
  );
}
