import { envConfigs } from '..';

export const localeNames: any = {
  en: 'English',
  zh: '简体中文',
  'pt-BR': 'Português',
  it: 'Italiano',
  de: 'Deutsch',
  fr: 'Français',
  ko: '한국어',
  th: 'ไทย',
};

export const locales = ['en', 'zh', 'pt-BR', 'it', 'de', 'fr', 'ko', 'th'];

export const defaultLocale = envConfigs.locale;

export const localePrefix = 'as-needed';

export const localeDetection = false;

export const localeMessagesRootPath = '@/config/locale/messages';

export const localeMessagesPaths = [
  'common',
  'landing',
  'showcases',
  'blog',
  'updates',
  'pricing',
  'settings/sidebar',
  'settings/profile',
  'settings/security',
  'settings/billing',
  'settings/payments',
  'settings/credits',
  'settings/apikeys',
  'admin/sidebar',
  'admin/users',
  'admin/roles',
  'admin/permissions',
  'admin/categories',
  'admin/posts',
  'admin/payments',
  'admin/subscriptions',
  'admin/credits',
  'admin/settings',
  'admin/apikeys',
  'admin/ai-tasks',
  'admin/chats',
  'ai/music',
  'ai/chat',
  'ai/image',
  'ai/video',
  'activity/sidebar',
  'activity/ai-tasks',
  'activity/chats',
  'pages/index',
  'pages/pricing',
  'pages/showcases',
  'pages/blog',
  'pages/updates',
  'pages/tools-gemini',
  'pages/tools-detector',
  'pages/plugins',
  'shortcuts',
];
