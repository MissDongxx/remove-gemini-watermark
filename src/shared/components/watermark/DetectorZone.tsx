'use client';

import { useState, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { useDropzone } from 'react-dropzone';
import {
  AlertTriangle,
  AlertCircle,
  Search,
  ShieldCheck,
  ShieldAlert,
  ShieldQuestion,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import {
  analyzeInvisibleWatermarkHeuristics,
  analyzeLsbSteganography,
  detectWatermark,
} from '@/shared/lib/watermark/detector';
import { analyzeMetadata } from '@/shared/lib/watermark/metadata';
import type {
  DetectionResult,
  InvisibleWatermarkHeuristicResult,
  LsbSteganographyResult,
  MetadataInfo,
} from '@/shared/lib/watermark/types';
import { Link } from '@/core/i18n/navigation';
import { Button } from '@/shared/components/ui/button';

type DetectorState = 'idle' | 'analyzing' | 'done' | 'error';

export function DetectorZone() {
  const t = useTranslations('pages.tools-detector.tool');
  const [state, setState] = useState<DetectorState>('idle');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [detectionResult, setDetectionResult] =
    useState<DetectionResult | null>(null);
  const [metadataResult, setMetadataResult] = useState<MetadataInfo | null>(
    null
  );
  const [invisibleResult, setInvisibleResult] =
    useState<InvisibleWatermarkHeuristicResult | null>(null);
  const [lsbResult, setLsbResult] = useState<LsbSteganographyResult | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  const processImage = useCallback(async (file: File) => {
    setState('analyzing');
    setError(null);

    try {
      const origUrl = URL.createObjectURL(file);
      setImageUrl(origUrl);

      // Load image into canvas
      const bitmap = await createImageBitmap(file);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();

      // Run detection and metadata analysis in parallel
      const [detection, metadata, invisible, lsb] = await Promise.all([
        detectWatermark(canvas),
        analyzeMetadata(file),
        Promise.resolve(analyzeInvisibleWatermarkHeuristics(canvas)),
        Promise.resolve(analyzeLsbSteganography(canvas)),
      ]);

      setDetectionResult(detection);
      setMetadataResult(metadata);
      setInvisibleResult(invisible);
      setLsbResult(lsb);
      setState('done');
    } catch (err) {
      console.error('Detection failed:', err);
      setError(err instanceof Error ? err.message : t('error.fallback'));
      setState('error');
    }
  }, [t]);

  const onDrop = useCallback(
    (acceptedFiles: File[]) => {
      if (acceptedFiles.length > 0) {
        processImage(acceptedFiles[0]);
      }
    },
    [processImage]
  );

  // Hook called unconditionally at top level
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/png': ['.png'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/webp': ['.webp'],
    },
    maxSize: 20 * 1024 * 1024,
    multiple: false,
    disabled: state === 'analyzing',
  });

  const handleReset = useCallback(() => {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    setImageUrl(null);
    setDetectionResult(null);
    setMetadataResult(null);
    setInvisibleResult(null);
    setLsbResult(null);
    setError(null);
    setState('idle');
  }, [imageUrl]);

  // ============ Render: Analyzing ============
  if (state === 'analyzing') {
    return (
      <div className="mx-auto w-full max-w-2xl">
        <div className="border-border bg-card/50 flex flex-col items-center justify-center rounded-2xl border border-dashed p-12 backdrop-blur-sm">
          <div className="relative mb-6">
            <div className="from-primary/20 via-primary/5 to-primary/20 absolute -inset-4 animate-pulse rounded-full bg-gradient-to-r blur-xl" />
            <Search className="text-primary relative h-12 w-12 animate-pulse" />
          </div>
          <h3 className="text-foreground mb-2 text-lg font-semibold">
            {t('analyzing.title')}
          </h3>
          <p className="text-muted-foreground text-sm">
            {t('analyzing.description')}
          </p>
        </div>
      </div>
    );
  }

  // ============ Render: Error ============
  if (state === 'error') {
    return (
      <div className="mx-auto w-full max-w-2xl">
        <div className="border-destructive/30 bg-destructive/5 flex flex-col items-center justify-center rounded-2xl border border-dashed p-12">
          <AlertCircle className="text-destructive mb-4 h-10 w-10" />
          <h3 className="text-foreground mb-2 text-lg font-semibold">
            {t('error.title')}
          </h3>
          <p className="text-muted-foreground mb-6 text-center text-sm">
            {error || 'An unexpected error occurred'}
          </p>
          <Button variant="outline" onClick={handleReset}>
            <RefreshCw className="mr-2 h-4 w-4" />
            {t('error.button')}
          </Button>
        </div>
      </div>
    );
  }

  // ============ Render: Done ============
  if (state === 'done' && detectionResult) {
    const confidencePercent = Math.round(detectionResult.confidence * 100);
    const isDetected = detectionResult.confidenceLevel === 'detected';
    const isPossible = detectionResult.confidenceLevel === 'possible';
    const hasMetadataMarkers =
      Boolean(metadataResult?.hasC2PA) ||
      Boolean(metadataResult?.hasExif) ||
      Boolean(metadataResult?.hasXMP) ||
      Boolean(metadataResult?.hasIPTC);
    const resultState = isDetected
      ? 'detected'
      : isPossible
        ? 'possible'
        : hasMetadataMarkers
          ? 'metadata'
          : 'clean';

    return (
      <div className="mx-auto w-full max-w-3xl space-y-6">
        {/* Image Preview */}
        {imageUrl && (
          <div className="overflow-hidden rounded-xl border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt={t('image_alt')}
              className="mx-auto max-h-64 w-auto"
            />
          </div>
        )}

        {/* Detection Result Card */}
        <div
          className={`rounded-xl border p-6 ${
            isDetected
              ? 'border-amber-500/30 bg-amber-500/5'
              : isPossible || hasMetadataMarkers
                ? 'border-yellow-500/30 bg-yellow-500/5'
                : 'border-green-500/30 bg-green-500/5'
          }`}
        >
          <div className="flex items-start gap-4">
            <div
              className={`rounded-full p-3 ${
                isDetected
                  ? 'bg-amber-500/10'
                  : isPossible || hasMetadataMarkers
                    ? 'bg-yellow-500/10'
                    : 'bg-green-500/10'
              }`}
            >
              {isDetected && (
                <ShieldAlert className="h-6 w-6 text-amber-500" />
              )}
              {(isPossible || (!isDetected && hasMetadataMarkers)) && (
                <ShieldQuestion className="h-6 w-6 text-yellow-500" />
              )}
              {!isDetected && !isPossible && !hasMetadataMarkers && (
                <ShieldCheck className="h-6 w-6 text-green-500" />
              )}
            </div>

            <div className="flex-1">
              <h3 className="text-foreground text-lg font-semibold">
                {t(`result.${resultState}.title`)}
              </h3>
              <p className="text-muted-foreground mt-1 text-sm">
                {getResultSummary(t, detectionResult, metadataResult)}
              </p>

              {/* Confidence bar */}
              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    {t('result.confidence')}
                  </span>
                  <span className="text-foreground font-medium">
                    {confidencePercent}%
                  </span>
                </div>
                <div className="bg-muted h-2 overflow-hidden rounded-full">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isDetected
                        ? 'bg-amber-500'
                        : isPossible || hasMetadataMarkers
                          ? 'bg-yellow-500'
                          : 'bg-green-500'
                    }`}
                    style={{ width: `${confidencePercent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Metadata Analysis */}
        {metadataResult && (
          <div className="rounded-xl border p-6">
            <h4 className="text-foreground mb-3 font-semibold">
              {t('metadata.title')}
            </h4>
            <div className="grid gap-2">
              <MetadataRow
                label={t('metadata.exif')}
                found={metadataResult.hasExif}
                foundText={t('metadata.found')}
                notFoundText={t('metadata.not_found')}
              />
              <MetadataRow
                label={t('metadata.c2pa')}
                found={metadataResult.hasC2PA}
                foundText={t('metadata.found')}
                notFoundText={t('metadata.not_found')}
              />
              <MetadataRow
                label={t('metadata.xmp')}
                found={metadataResult.hasXMP}
                foundText={t('metadata.found')}
                notFoundText={t('metadata.not_found')}
              />
              <MetadataRow
                label={t('metadata.iptc')}
                found={metadataResult.hasIPTC}
                foundText={t('metadata.found')}
                notFoundText={t('metadata.not_found')}
              />
            </div>
            {metadataResult.details.length > 0 && (
              <div className="mt-3 border-t pt-3">
                <p className="text-muted-foreground text-xs">
                  {metadataResult.details.join(' · ')}
                </p>
              </div>
            )}
          </div>
        )}

        {/* LSB Steganography Analysis */}
        {lsbResult && (
          <div className="rounded-xl border border-dashed p-6">
            <div className="mb-4 flex items-start gap-3">
              <div className="bg-muted rounded-full p-2">
                <Search className="text-muted-foreground h-5 w-5" />
              </div>
              <div>
                <h4 className="text-foreground font-semibold">
                  {t('lsb.title')}
                </h4>
                <p className="text-muted-foreground mt-1 text-sm">
                  {t('lsb.description')}
                </p>
              </div>
            </div>

            <div className="mb-3 flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{t('lsb.score')}</span>
              <span className="text-foreground font-medium">
                {Math.round(lsbResult.score * 100)}% ·{' '}
                {t(`lsb.risk.${lsbResult.risk}`)}
              </span>
            </div>
            <div className="bg-muted h-2 overflow-hidden rounded-full">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  lsbResult.risk === 'elevated'
                    ? 'bg-amber-500'
                    : lsbResult.risk === 'medium'
                      ? 'bg-yellow-500'
                      : 'bg-green-500'
                }`}
                style={{ width: `${Math.round(lsbResult.score * 100)}%` }}
              />
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {lsbResult.channelStats.map((stat) => (
                <div key={stat.channel} className="rounded-lg border p-3">
                  <div className="text-foreground text-sm font-medium">
                    {t(`lsb.channels.${stat.channel}`)}
                  </div>
                  <div className="text-muted-foreground mt-1 text-xs">
                    {t('lsb.channel_stats', {
                      entropy: stat.entropy.toFixed(2),
                      ratio: Math.round(stat.oneRatio * 100),
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-2">
              {lsbResult.signals.map((signal) => (
                <p key={signal} className="text-muted-foreground text-xs">
                  {t(`lsb.signals.${signal}`)}
                </p>
              ))}
            </div>

            {lsbResult.candidates.length > 0 && (
              <div className="mt-4 border-t pt-3">
                <p className="text-foreground mb-2 text-sm font-medium">
                  {t('lsb.candidates')}
                </p>
                <div className="space-y-2">
                  {lsbResult.candidates.map((candidate) => (
                    <p
                      key={`${candidate.channelSet}-${candidate.bitOrder}-${candidate.magic}-${candidate.offsetBytes}`}
                      className="text-muted-foreground text-xs"
                    >
                      {t('lsb.candidate_detail', {
                        magic: candidate.magic,
                        channelSet: candidate.channelSet,
                        bitOrder: candidate.bitOrder,
                        offset: candidate.offsetBytes,
                        preview: candidate.preview,
                      })}
                    </p>
                  ))}
                </div>
              </div>
            )}

            <p className="text-muted-foreground mt-4 border-t pt-3 text-xs">
              {t('lsb.disclaimer')}
            </p>
          </div>
        )}

        {/* Experimental Invisible Watermark Analysis */}
        {invisibleResult && (
          <div className="rounded-xl border border-dashed p-6">
            <div className="mb-4 flex items-start gap-3">
              <div className="bg-muted rounded-full p-2">
                <AlertTriangle className="text-muted-foreground h-5 w-5" />
              </div>
              <div>
                <h4 className="text-foreground font-semibold">
                  {t('invisible.title')}
                </h4>
                <p className="text-muted-foreground mt-1 text-sm">
                  {t('invisible.description')}
                </p>
              </div>
            </div>

            <div className="mb-3 flex items-center justify-between text-sm">
              <span className="text-muted-foreground">
                {t('invisible.score')}
              </span>
              <span className="text-foreground font-medium">
                {Math.round(invisibleResult.score * 100)}% ·{' '}
                {t(`invisible.risk.${invisibleResult.risk}`)}
              </span>
            </div>
            <div className="bg-muted h-2 overflow-hidden rounded-full">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  invisibleResult.risk === 'elevated'
                    ? 'bg-amber-500'
                    : invisibleResult.risk === 'medium'
                      ? 'bg-yellow-500'
                      : 'bg-green-500'
                }`}
                style={{ width: `${Math.round(invisibleResult.score * 100)}%` }}
              />
            </div>

            <div className="mt-4 space-y-2">
              {invisibleResult.signals.map((signal) => (
                <p key={signal} className="text-muted-foreground text-xs">
                  {t(`invisible.signals.${signal}`)}
                </p>
              ))}
            </div>

            <p className="text-muted-foreground mt-4 border-t pt-3 text-xs">
              {t('invisible.disclaimer')}
            </p>
          </div>
        )}

        {/* CTA */}
        {isDetected && (
          <div className="text-center">
            <Button asChild size="lg">
              <Link href="/tools/gemini">
                {t('cta.remove')}
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        )}

        {/* Reset */}
        <div className="text-center">
          <Button variant="outline" onClick={handleReset}>
            <RefreshCw className="mr-2 h-4 w-4" />
            {t('reset')}
          </Button>
        </div>
      </div>
    );
  }

  // ============ Render: Idle (Upload Zone) ============
  return (
    <div className="mx-auto w-full max-w-2xl">
      <div
        {...getRootProps()}
        className={`group relative cursor-pointer rounded-2xl border-2 border-dashed p-12 text-center transition-all duration-300 ${
          isDragActive
            ? 'border-primary bg-primary/5 scale-[1.02]'
            : 'border-border hover:border-primary/50 hover:bg-muted/30'
        }`}
      >
        <input {...getInputProps()} />

        <div className="flex flex-col items-center gap-4">
          <div
            className={`rounded-2xl p-4 transition-colors duration-300 ${
              isDragActive
                ? 'bg-primary/10 text-primary'
                : 'bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary'
            }`}
          >
            <Search className="h-10 w-10" />
          </div>

          <div>
            <h3 className="text-foreground mb-1 text-lg font-semibold">
              {isDragActive
                ? t('upload.drop')
                : t('upload.title')}
            </h3>
            <p className="text-muted-foreground text-sm">
              {t('upload.description')}
            </p>
          </div>

          <div className="flex items-center gap-6 text-xs">
            <span className="text-muted-foreground">
              {t('upload.formats')}
            </span>
            <span className="text-muted-foreground">
              {t('upload.local')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetadataRow({
  label,
  found,
  foundText,
  notFoundText,
}: {
  label: string;
  found: boolean;
  foundText: string;
  notFoundText: string;
}) {
  return (
    <div className="flex items-center justify-between py-1">
      <span className="text-muted-foreground text-sm">{label}</span>
      <span
        className={`text-sm font-medium ${
          found ? 'text-amber-500' : 'text-muted-foreground'
        }`}
      >
        {found ? foundText : notFoundText}
      </span>
    </div>
  );
}

function getResultSummary(
  t: ReturnType<typeof useTranslations>,
  detectionResult: DetectionResult,
  metadataResult: MetadataInfo | null
): string {
  const confidencePercent = Math.round(detectionResult.confidence * 100);
  const metadataCount = metadataResult
    ? [
        metadataResult.hasC2PA,
        metadataResult.hasExif,
        metadataResult.hasXMP,
        metadataResult.hasIPTC,
      ].filter(Boolean).length
    : 0;

  if (detectionResult.confidenceLevel === 'detected') {
    return t('result.detected.description', {
      confidence: confidencePercent,
      size: detectionResult.location?.size ?? 0,
    });
  }

  if (detectionResult.confidenceLevel === 'possible') {
    return t('result.possible.description', {
      confidence: confidencePercent,
    });
  }

  if (metadataCount > 0) {
    return t('result.metadata.description', {
      count: metadataCount,
    });
  }

  return t('result.clean.description');
}
