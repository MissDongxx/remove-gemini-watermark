export { removePlatformWatermarks, removeWatermark } from './remover';
export { getAlphaMap } from './alpha-map';
export { analyzeMetadata } from './metadata';
export {
  analyzeInvisibleWatermarkHeuristics,
  analyzeLsbSteganography,
  detectWatermark,
} from './detector';
export { checkPermission, reportUsage } from './gating';
export type {
  ProcessingState,
  ProcessingResult,
  WatermarkParams,
  MetadataInfo,
  DetectionResult,
  InvisibleWatermarkHeuristicResult,
  InvisibleWatermarkRisk,
  InvisibleWatermarkSignal,
  LsbChannelStats,
  LsbPayloadCandidate,
  LsbSteganographyResult,
  LsbSteganographyRisk,
  LsbSteganographySignal,
  BatchJob,
  BatchJobStatus,
} from './types';
