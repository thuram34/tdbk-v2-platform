const inspectButton = document.getElementById('inspect');
const exportButton = document.getElementById('export');
const statusNode = document.getElementById('status');
const previewNode = document.getElementById('preview');

let latestSnapshot = null;

function collectPageSnapshot() {
  const clean = (value, limit = 240) => String(value || '').replace(/\\s+/g, ' ').trim().slice(0, limit);
  const visible = (element) => {
    const style = window.getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== 'none' && style.visibility !== 'hidden' &&
      Number(style.opacity) !== 0 && rect.width > 0 && rect.height > 0;
  };

  const text = clean(document.body?.innerText || '', 12000);
  const headings = Array.from(document.querySelectorAll('h1,h2,h3'))
    .filter(visible).slice(0, 40)
    .map((node) => ({ level: node.tagName.toLowerCase(), text: clean(node.innerText, 180) }))
    .filter((item) => item.text);

  const links = Array.from(document.querySelectorAll('a[href]'))
    .filter(visible).slice(0, 60)
    .map((node) => ({
      text: clean(node.innerText || node.getAttribute('aria-label'), 140),
      url: node.href
    }))
    .filter((item) => item.text || item.url);

  const controls = Array.from(document.querySelectorAll('button,input,select,textarea,[role="button"]'))
    .filter(visible).slice(0, 60)
    .map((node) => ({
      element: node.tagName.toLowerCase(),
      type: clean(node.getAttribute('type'), 40),
      label: clean(node.innerText || node.getAttribute('aria-label') || node.getAttribute('placeholder'), 140),
      disabled: Boolean(node.disabled)
    }));

  return {
    schema: 'tdbk-lab.browser-snapshot.v1',
    capturedAt: new Date().toISOString(),
    page: {
      title: clean(document.title, 300),
      url: location.href,
      origin: location.origin,
      language: document.documentElement.lang || null
    },
    content: {
      visibleText: text,
      headings,
      links,
      controls
    },
    safety: {
      mode: 'read-only',
      formValuesCollected: false,
      passwordsCollected: false,
      cookiesCollected: false,
      localStorageCollected: false,
      sessionStorageCollected: false,
      pageScriptsCollected: false
    }
  };
}

inspectButton.addEventListener('click', async () => {
  inspectButton.disabled = true;
  statusNode.textContent = 'Inspecting active tab…';
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab?.id || !/^https?:/.test(tab.url || '')) {
      throw new Error('Open a regular HTTP or HTTPS page first.');
    }
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: collectPageSnapshot
    });
    if (!result?.result) throw new Error('The page did not return an inspection result.');
    latestSnapshot = result.result;
    previewNode.textContent = JSON.stringify(latestSnapshot, null, 2);
    exportButton.disabled = false;
    statusNode.textContent = 'Inspection complete. Data remains in this popup until exported.';
  } catch (error) {
    statusNode.textContent = error instanceof Error ? error.message : 'Inspection failed.';
  } finally {
    inspectButton.disabled = false;
  }
});

exportButton.addEventListener('click', () => {
  if (!latestSnapshot) return;
  const blob = new Blob([JSON.stringify(latestSnapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'tdbk-browser-inspection.json';
  anchor.click();
  URL.revokeObjectURL(url);
  statusNode.textContent = 'Inspection JSON exported.';
});
