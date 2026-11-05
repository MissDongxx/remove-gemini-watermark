import {
  ArrowRight,
  CheckCircle2,
  Chrome,
  Download,
  ExternalLink,
  FileArchive,
  MousePointerClick,
  Puzzle,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { Link } from '@/core/i18n/navigation';
import { envConfigs } from '@/config';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent } from '@/shared/components/ui/card';
import { getMetadata } from '@/shared/lib/seo';

const baseUrl = envConfigs.app_url;
const downloadUrl = '/plugins/remove-gemini-watermark-extension.zip';

export const generateMetadata = getMetadata({
  metadataKey: 'pages.plugins.metadata',
  canonicalUrl: '/plugins',
});

export default async function PluginsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations('pages.plugins');
  const installSteps: { title: string; description: string }[] =
    t.raw('install.steps');
  const features: { title: string; description: string }[] = t.raw('features');
  const privacyItems: string[] = t.raw('privacy.items');

  const webApplicationJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'RemoveGeminiWatermark Chrome Extension',
    applicationCategory: 'BrowserApplication',
    operatingSystem: 'Chrome',
    url: `${baseUrl}/plugins`,
    downloadUrl: `${baseUrl}${downloadUrl}`,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    description: t('metadata.description'),
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: baseUrl,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: t('breadcrumb'),
        item: `${baseUrl}/plugins`,
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(webApplicationJsonLd),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      <main className="pt-24 pb-16 md:pt-32">
        <section className="container mx-auto max-w-5xl px-4">
          <div className="mx-auto max-w-3xl text-center">
            <div className="bg-primary/10 text-primary mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl">
              <Puzzle className="h-8 w-8" />
            </div>
            <p className="text-primary mb-3 text-sm font-semibold">
              {t('eyebrow')}
            </p>
            <h1 className="text-foreground text-4xl font-bold tracking-tight text-balance sm:text-5xl">
              {t('h1')}
            </h1>
            <p className="text-muted-foreground mx-auto mt-5 max-w-2xl text-lg leading-relaxed">
              {t('subtitle')}
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button size="lg" asChild>
                <a href={downloadUrl} download>
                  <Download className="h-5 w-5" />
                  {t('download.button')}
                </a>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/tools/gemini">
                  <ExternalLink className="h-5 w-5" />
                  {t('download.secondary')}
                </Link>
              </Button>
            </div>
          </div>
        </section>

        <section className="container mx-auto mt-14 max-w-5xl px-4">
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="border-primary/20 bg-primary/5 md:col-span-2">
              <CardContent className="p-6">
                <div className="mb-4 flex items-center gap-3">
                  <div className="bg-background rounded-xl border p-3">
                    <FileArchive className="text-primary h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold">{t('download.title')}</h2>
                    <p className="text-muted-foreground text-sm">
                      {t('download.description')}
                    </p>
                  </div>
                </div>
                <div className="bg-background flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between">
                  <code className="text-muted-foreground text-sm">
                    remove-gemini-watermark-extension.zip
                  </code>
                  <Button asChild>
                    <a href={downloadUrl} download>
                      <Download className="h-4 w-4" />
                      {t('download.file')}
                    </a>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">
                  <Chrome className="h-6 w-6" />
                </div>
                <h2 className="text-xl font-bold">{t('compat.title')}</h2>
                <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                  {t('compat.description')}
                </p>
              </CardContent>
            </Card>
          </div>
        </section>

        <section className="container mx-auto mt-14 max-w-5xl px-4">
          <div className="mb-8 text-center">
            <h2 className="text-3xl font-bold">{t('install.title')}</h2>
            <p className="text-muted-foreground mt-3">
              {t('install.description')}
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {installSteps.map((step, index) => (
              <Card key={step.title}>
                <CardContent className="p-6">
                  <div className="bg-primary text-primary-foreground mb-5 flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold">
                    {index + 1}
                  </div>
                  <h3 className="font-semibold">{step.title}</h3>
                  <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                    {step.description}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section className="container mx-auto mt-14 max-w-5xl px-4">
          <div className="grid gap-4 md:grid-cols-3">
            {features.map((feature, index) => {
              const icons = [MousePointerClick, ShieldCheck, Settings];
              const Icon = icons[index] ?? CheckCircle2;

              return (
                <Card key={feature.title}>
                  <CardContent className="p-6">
                    <Icon className="text-primary mb-4 h-6 w-6" />
                    <h3 className="font-semibold">{feature.title}</h3>
                    <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                      {feature.description}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        <section className="container mx-auto mt-14 max-w-5xl px-4">
          <div className="bg-muted/40 rounded-2xl border p-6 md:p-8">
            <div className="flex flex-col gap-6 md:flex-row md:items-start">
              <ShieldCheck className="text-primary h-8 w-8 shrink-0" />
              <div className="flex-1">
                <h2 className="text-2xl font-bold">{t('privacy.title')}</h2>
                <p className="text-muted-foreground mt-2">
                  {t('privacy.description')}
                </p>
                <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                  {privacyItems.map((item) => (
                    <li key={item} className="flex gap-2 text-sm">
                      <CheckCircle2 className="text-primary mt-0.5 h-4 w-4 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section className="container mx-auto mt-14 max-w-3xl px-4 text-center">
          <h2 className="text-3xl font-bold">{t('cta.title')}</h2>
          <p className="text-muted-foreground mt-3">{t('cta.description')}</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button size="lg" asChild>
              <a href={downloadUrl} download>
                <Download className="h-5 w-5" />
                {t('cta.download')}
              </a>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href="/privacy-policy">
                {t('cta.privacy')}
                <ArrowRight className="h-5 w-5" />
              </Link>
            </Button>
          </div>
        </section>
      </main>
    </>
  );
}
