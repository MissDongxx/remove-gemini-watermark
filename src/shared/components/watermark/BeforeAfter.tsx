'use client';

import Image from 'next/image';
import React, { useRef, useState } from 'react';

interface BeforeAfterProps {
  beforeImage: string;
  afterImage: string;
  beforeLabel?: string;
  afterLabel?: string;
  beforeAlt?: string;
  afterAlt?: string;
  layout?: 'slider' | 'side-by-side';
  priority?: boolean;
}

export const BeforeAfter: React.FC<BeforeAfterProps> = ({
  beforeImage,
  afterImage,
  beforeLabel = 'Before',
  afterLabel = 'After',
  beforeAlt = 'Before',
  afterAlt = 'After',
  layout = 'slider',
  priority = false,
}) => {
  const [sliderPosition, setSliderPosition] = useState(50);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleMove = (event: React.MouseEvent | React.TouchEvent) => {
    if (!containerRef.current || layout !== 'slider') return;

    const rect = containerRef.current.getBoundingClientRect();
    const x =
      'touches' in event
        ? event.touches[0].clientX
        : (event as React.MouseEvent).clientX;
    const position = ((x - rect.left) / rect.width) * 100;

    setSliderPosition(Math.max(0, Math.min(100, position)));
  };

  if (layout === 'side-by-side') {
    return (
      <div className="grid w-full grid-cols-1 gap-8 px-4 md:grid-cols-2">
        <div className="flex flex-col gap-5">
          <div className="flex justify-center">
            <span className="inline-flex items-center rounded-full bg-red-100 px-6 py-2 text-lg font-black text-red-700 ring-1 ring-inset ring-red-700/20 shadow-sm transition-all hover:scale-105">
              {beforeLabel}
            </span>
          </div>
          <div className="bg-muted/20 relative aspect-[3/2] overflow-hidden rounded-3xl border-[6px] border-white/10 shadow-2xl transition-transform hover:scale-[1.01]">
            <Image
              src={beforeImage}
              alt={beforeAlt}
              fill
              className="object-cover"
              sizes="(max-width: 768px) 100vw, 50vw"
              quality={70}
              priority={priority}
            />
          </div>
        </div>
        <div className="flex flex-col gap-5">
          <div className="flex justify-center">
            <span className="inline-flex items-center rounded-full bg-green-100 px-6 py-2 text-lg font-black text-green-700 ring-1 ring-inset ring-green-700/20 shadow-sm transition-all hover:scale-105">
              {afterLabel}
            </span>
          </div>
          <div className="bg-muted/20 relative aspect-[3/2] overflow-hidden rounded-3xl border-[6px] border-white/10 shadow-2xl transition-transform hover:scale-[1.01]">
            <Image
              src={afterImage}
              alt={afterAlt}
              fill
              className="object-cover"
              sizes="(max-width: 768px) 100vw, 50vw"
              quality={70}
              priority={priority}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="group relative aspect-[3/2] w-full cursor-col-resize select-none overflow-hidden rounded-xl border-4 border-white/10 shadow-2xl"
      onMouseMove={(e) => handleMove(e)}
      onTouchMove={(e) => handleMove(e)}
    >
      {/* After Image (Background) */}
      <div className="absolute inset-0">
        <Image
          src={afterImage}
          alt={afterAlt}
          fill
          className="object-cover"
          sizes="(max-width: 1024px) 100vw, 896px"
          quality={70}
          priority={priority}
        />
        <div className="absolute right-12 bottom-4 rounded-full bg-black/50 px-3 py-1 text-xs font-medium text-white opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100">
          {afterLabel}
        </div>
      </div>

      {/* Before Image (Foreground with Clip) */}
      <div
        className="absolute inset-0 z-10"
        style={{ clipPath: `inset(0 ${100 - sliderPosition}% 0 0)` }}
      >
        <Image
          src={beforeImage}
          alt={beforeAlt}
          fill
          className="object-cover"
          sizes="(max-width: 1024px) 100vw, 896px"
          quality={70}
          priority={priority}
        />
        <div className="absolute bottom-4 left-12 rounded-full bg-black/50 px-3 py-1 text-xs font-medium whitespace-nowrap text-white opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100">
          {beforeLabel}
        </div>
      </div>

      {/* Slider Handle */}
      <div
        className="absolute top-0 bottom-0 z-20 w-1 cursor-col-resize bg-white"
        style={{ left: `${sliderPosition}%` }}
      >
        <div className="absolute top-1/2 left-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white shadow-xl">
          <div className="flex gap-0.5">
            <div className="h-3 w-0.5 rounded-full bg-gray-400" />
            <div className="h-3 w-0.5 rounded-full bg-gray-400" />
          </div>
        </div>
      </div>
    </div>
  );
};
