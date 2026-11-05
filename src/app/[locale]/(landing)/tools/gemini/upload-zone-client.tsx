'use client';

import dynamic from 'next/dynamic';

const UploadZone = dynamic(
  () =>
    import('@/shared/components/watermark/UploadZone').then(
      (m) => m.UploadZone
    ),
  {
    ssr: false,
    loading: () => (
      <div className="border-border bg-card/50 mx-auto flex min-h-[360px] w-full max-w-2xl flex-col items-center justify-center rounded-2xl border border-dashed p-12 backdrop-blur-sm">
        <div className="bg-muted mb-4 h-12 w-12 animate-pulse rounded-full" />
        <div className="bg-muted mb-3 h-5 w-52 animate-pulse rounded" />
        <div className="bg-muted h-4 w-72 max-w-full animate-pulse rounded" />
      </div>
    ),
  }
);

export default function UploadZoneClient() {
  return <UploadZone />;
}
