'use client';

import { useCallback, useState, type SyntheticEvent } from 'react';
import Image from 'next/image';

import { UploadZone } from '@/shared/components/watermark/UploadZone';
import { cn } from '@/shared/lib/utils';
import type { ProcessingState } from '@/shared/lib/watermark';
import { Section } from '@/shared/types/blocks/landing';

export function UploadZoneBlock({
  section,
  className,
}: {
  section: Section;
  className?: string;
}) {
  const [showAfter, setShowAfter] = useState(false);
  const [uploaded, setUploaded] = useState(false);
  const HeadingTag = section.heading_level === 'h1' ? 'h1' : 'h2';

  const handlePointerDown = useCallback(() => setShowAfter(true), []);
  const handlePointerUp = useCallback(() => setShowAfter(false), []);
  const handleContextMenu = useCallback(
    (e: SyntheticEvent) => e.preventDefault(),
    []
  );
  const handleUploadStateChange = useCallback((state: ProcessingState) => {
    if (state !== 'idle') setUploaded(true);
  }, []);

  return (
    <section
      id={section.id}
      className={cn(
        'pt-16 pb-8 md:pt-24 md:pb-12',
        section.className,
        className
      )}
    >
      <div className="container">
        {section.title && (
          <div className="mx-auto mb-8 max-w-3xl text-center">
            {section.label && (
              <div className="bg-primary/10 text-primary mb-4 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium">
                <span>✦</span>
                <span>{section.label}</span>
              </div>
            )}
            <HeadingTag className="text-foreground mb-4 text-3xl font-bold tracking-tight sm:text-4xl">
              {section.title}
            </HeadingTag>
            {section.description && (
              <p className="text-muted-foreground mx-auto max-w-2xl text-lg">
                {section.description}
              </p>
            )}
          </div>
        )}
        <div
          className={cn(
            'grid items-start gap-8 transition-all duration-300',
            uploaded ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'
          )}
        >
          <UploadZone onStateChange={handleUploadStateChange} />
          {/* Comparison toggle area — hidden after upload */}
          {!uploaded && (
            <div className="flex flex-col items-center gap-3">
              <div
                className="border-border/40 bg-muted/20 relative aspect-[3/2] w-full cursor-pointer overflow-hidden rounded-2xl border shadow-lg select-none [&_img]:pointer-events-none"
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                onContextMenu={handleContextMenu}
              >
                <Image
                  src={
                    showAfter
                      ? '/images/examples/after.jpg'
                      : '/images/examples/before.jpg'
                  }
                  alt={
                    showAfter
                      ? 'After watermark removal'
                      : 'Before watermark removal'
                  }
                  fill
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover transition-opacity duration-200 select-none"
                  quality={70}
                  priority
                />
                {/* Label badge */}
                <div
                  className={cn(
                    'absolute top-3 left-3 rounded-full px-3 py-1 text-xs font-semibold backdrop-blur-md transition-colors duration-200',
                    showAfter
                      ? 'bg-green-500/80 text-white'
                      : 'bg-red-500/80 text-white'
                  )}
                >
                  {showAfter ? 'After' : 'Before'}
                </div>
              </div>
              <p className="text-muted-foreground text-center text-sm">
                {((section as Record<string, unknown>)
                  .comparison_tip as string) ||
                  'Press & hold to see the result'}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
