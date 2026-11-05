export interface WatermarkParams {
  size: number;
  margin: number;
}

export type ProcessingState = 'idle' | 'processing' | 'done' | 'error';

export interface ProcessingResult {
  cleanUrl: string;
  originalUrl: string;
  processingTimeMs: number;
  watermarkDetected: boolean;
  metadataStripped?: boolean;
  metadataInfo?: MetadataInfo;
}

// ============ Metadata ============

export interface MetadataInfo {
  hasExif: boolean;
  hasC2PA: boolean;
  hasIPTC: boolean;
  hasXMP: boolean;
  details: string[];
}

// ============ Detection ============

export type WatermarkType = 'gemini' | 'none';
export type DetectionConfidence = 'detected' | 'possible' | 'not_detected';

export interface DetectionResult {
  detected: boolean;
  confidence: number; // 0-1
  confidenceLevel: DetectionConfidence;
  watermarkType: WatermarkType;
  location: {
    x: number;
    y: number;
    size: number;
  } | null;
  details: string;
}

export type InvisibleWatermarkRisk = 'low' | 'medium' | 'elevated';
export type InvisibleWatermarkSignal =
  | 'low_bit_balance'
  | 'uniform_residual'
  | 'high_frequency_noise'
  | 'no_strong_signal';

export interface InvisibleWatermarkHeuristicResult {
  score: number; // 0-1, experimental and not a detection confidence
  risk: InvisibleWatermarkRisk;
  signals: InvisibleWatermarkSignal[];
  sampleCount: number;
}

export type LsbSteganographyRisk = 'low' | 'medium' | 'elevated';
export type LsbSteganographySignal =
  | 'possible_payload_header'
  | 'high_lsb_entropy'
  | 'balanced_lsb_distribution'
  | 'alpha_channel_variation'
  | 'no_lsb_signal';

export interface LsbChannelStats {
  channel: 'red' | 'green' | 'blue' | 'alpha';
  bitCount: number;
  oneRatio: number;
  entropy: number;
}

export interface LsbPayloadCandidate {
  channelSet: string;
  bitOrder: 'lsb-first' | 'msb-first';
  magic: string;
  offsetBytes: number;
  preview: string;
}

export interface LsbSteganographyResult {
  score: number; // 0-1, experimental risk score
  risk: LsbSteganographyRisk;
  signals: LsbSteganographySignal[];
  channelStats: LsbChannelStats[];
  candidates: LsbPayloadCandidate[];
}

// ============ Batch ============

export type BatchJobStatus = 'pending' | 'processing' | 'done' | 'error';

export interface BatchJob {
  id: string;
  file: File;
  status: BatchJobStatus;
  progress: number; // 0-100
  cleanUrl?: string;
  cleanBlob?: Blob;
  error?: string;
}
