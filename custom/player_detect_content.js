// Player detection content script (ISOLATED world)
// Injects the MAIN world script to detect JW Player, Video.js, etc.
// and bridges detected sources to the background script.
// Only activates when aggressive mode is enabled.
(async () => {
  // Check if aggressive mode is enabled
  const optionsRaw = await new Promise((resolve) => {
    chrome.storage.local.get('options', (result) => {
      resolve(result.options || null);
    });
  });

  let enabled = false;
  try {
    const opts = optionsRaw ? JSON.parse(optionsRaw) : {};
    enabled = !!opts.aggressiveMode;
  } catch (e) {
    enabled = false;
  }

  if (!enabled) return;

  // Listen for options changes (in case user enables aggressive mode later)
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes.options) return;
    try {
      const opts = JSON.parse(changes.options.newValue);
      if (!!opts.aggressiveMode && !enabled) {
        enabled = true;
        injectDetectionScript();
      }
    } catch (e) {}
  });

  // Listen for messages from the MAIN world inject script
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (typeof event.data !== 'object' || !event.data) return;
    if (event.data.type !== 'fs_jwplayer_source') return;

    const url = event.data.url;
    const ext = event.data.ext || '';

    if (!url || typeof url !== 'string') return;

    let resolvedUrl = url;
    try {
      resolvedUrl = new URL(url, location.href).href;
    } catch (e) {}

    chrome.runtime.sendMessage({
      type: 'DETECTED_SOURCE',
      url: resolvedUrl,
      ext: ext,
      headers: {
        'Referer': location.href,
        'Origin': location.origin,
      },
    });

    console.log('[FastStream] Detected player source:', url);
  });

  function injectDetectionScript() {
    try {
      const sc = document.createElement('script');
      sc.src = chrome.runtime.getURL('custom/player_detect_inject.js');
      const target = document.head || document.documentElement;
      target.appendChild(sc);
      sc.onload = () => sc.remove();
    } catch (e) {
      console.error('[FastStream] Failed to inject player detection script:', e);
    }
  }

  // Inject the detection script
  injectDetectionScript();
})();
