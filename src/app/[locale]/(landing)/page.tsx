import { getTranslations, setRequestLocale } from 'next-intl/server';

import { getThemePage } from '@/core/theme';
import { envConfigs } from '@/config';
import { getMetadata } from '@/shared/lib/seo';
import { getCurrentSubscription } from '@/shared/models/subscription';
import { getUserInfo } from '@/shared/models/user';
import { DynamicPage, FAQ } from '@/shared/types/blocks/landing';

export const revalidate = 3600;

export const generateMetadata = getMetadata({
  metadataKey: 'pages.index.metadata',
  canonicalUrl: '/',
});

// JSON-LD structured data for homepage
const baseUrl = envConfigs.app_url;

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
  ],
};

const organizationJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'RemoveGeminiWatermark',
  url: baseUrl,
  logo: `${baseUrl}/logo.png`,
  description:
    'Free browser-based tool to remove AI watermarks from Gemini-generated images.',
  sameAs: ['https://x.com/RemoveGeminiWM'],
};

function getSectionIsVisible(page: DynamicPage, sectionId: string) {
  return !page.show_sections || page.show_sections.includes(sectionId);
}

export default async function LandingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  // Parallelize static page dependencies first. User/subscription lookups are
  // only needed when the current page actually renders pricing.
  const [t, Page] = await Promise.all([
    getTranslations('pages.index'),
    getThemePage('dynamic-page'),
  ]);

  // get page data
  const page: DynamicPage = t.raw('page');
  const toolSection = page.sections?.tool;
  const faqSection =
    getSectionIsVisible(page, 'faq') && page.sections?.faq
      ? (page.sections.faq as FAQ)
      : undefined;

  const webApplicationJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: toolSection?.title || 'Remove Gemini Watermark',
    url: `${baseUrl}${locale === 'en' ? '/' : `/${locale}`}`,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript and a modern web browser',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    description:
      toolSection?.description ||
      'Remove Gemini watermarks from images in your browser.',
    image: `${baseUrl}/images/examples/after.jpg`,
  };

  const faqJsonLd = faqSection?.items?.length
    ? {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: faqSection.items
          .filter((item) => item.question && item.answer)
          .map((item) => ({
            '@type': 'Question',
            name: item.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: item.answer,
            },
          })),
      }
    : undefined;

  // inject pricing section only when it is shown
  if (page.show_sections?.includes('pricing') && page.sections) {
    const [user, tp] = await Promise.all([
      getUserInfo(),
      getTranslations('pages.pricing'),
    ]);

    let currentSubscription;
    if (user) {
      try {
        currentSubscription = await getCurrentSubscription(user.id);
      } catch {
        // subscription lookup failed, continue without it
      }
    }

    page.sections.pricing = {
      ...tp.raw('page.sections.pricing'),
      data: {
        currentSubscription,
      },
    };
  }

  return (
    <>
      {/* Structured Data: BreadcrumbList */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {/* Structured Data: Organization */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(organizationJsonLd),
        }}
      />
      {/* Structured Data: WebApplication */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(webApplicationJsonLd),
        }}
      />
      {faqJsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(faqJsonLd),
          }}
        />
      ) : null}
      <Page locale={locale} page={page} />
    </>
  );
}
