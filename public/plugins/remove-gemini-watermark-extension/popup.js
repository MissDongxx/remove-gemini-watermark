const SITE_ORIGIN = 'https://removegeminiwatermark.org';
const toggle = document.getElementById('context-menu-enabled');

document.querySelectorAll('button[data-path]').forEach((button) => {
  button.addEventListener('click', () => {
    chrome.tabs.create({
      url: new URL(button.dataset.path, SITE_ORIGIN).toString(),
    });
  });
});

chrome.storage.local.get({ contextMenuEnabled: true }, (items) => {
  toggle.checked = Boolean(items.contextMenuEnabled);
});

toggle.addEventListener('change', () => {
  chrome.storage.local.set({ contextMenuEnabled: toggle.checked });
  chrome.contextMenus.update('open-remover', {
    visible: toggle.checked,
  });
});
