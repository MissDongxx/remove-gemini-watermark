const SITE_ORIGIN = 'https://removegeminiwatermark.org';

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get({ contextMenuEnabled: true }, (items) => {
    chrome.contextMenus.create({
      id: 'open-remover',
      title: 'Open Gemini watermark remover',
      contexts: ['image'],
      visible: Boolean(items.contextMenuEnabled),
    });
  });
});

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId !== 'open-remover') {
    return;
  }

  const url = new URL('/tools/gemini', SITE_ORIGIN);
  if (info.srcUrl) {
    url.searchParams.set('source', info.srcUrl);
  }

  chrome.tabs.create({ url: url.toString() });
});
