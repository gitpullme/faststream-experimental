// Player detection content script (ISOLATED world)
// Injects the MAIN world script to detect JW Player, Video.js, etc.
// and bridges detected sources to the background script.
// Activates when Always On or Aggressive mode is enabled.
(async () => {
  const getOptions = () => new Promise((resolve) => {
    chrome.storage.local.get('options', (result) => {
      resolve(result.options || null);
    });
  });

  const parseOptions = (raw) => {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try {
      return JSON.parse(raw);
    } catch (e) {
      return {};
    }
  };

  const optionsRaw = await getOptions();
  let opts = parseOptions(optionsRaw);
  let enabled = !!opts.alwaysOn || !!opts.aggressiveMode;

  let scanIntervalId = null;
  const startScanning = () => {
    injectDetectionScript();
    scanMediaElements();
    if (!scanIntervalId) {
      scanIntervalId = setInterval(scanMediaElements, 2000);
    }
  };

  // Listen for options changes (in case user enables Always On or aggressive mode later)
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes.options) return;
    try {
      const newOpts = parseOptions(changes.options.newValue);
      const nowEnabled = !!newOpts.alwaysOn || !!newOpts.aggressiveMode;
      if (nowEnabled && !enabled) {
        enabled = true;
        startScanning();
      } else {
        enabled = nowEnabled;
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
      if (target) {
        target.appendChild(sc);
        sc.onload = () => sc.remove();
      }
    } catch (e) {
      console.error('[FastStream] Failed to inject player detection script:', e);
    }
  }

  // Fallback: Scan HTML5 media elements directly (vital for mobile/Android browsers)
  const reportedMediaSources = new Set();
  function scanMediaElements() {
    const mediaElements = document.querySelectorAll('video, audio');
    mediaElements.forEach((el) => {
      const sources = [];
      if (el.currentSrc) sources.push(el.currentSrc);
      if (el.src) sources.push(el.src);
      el.querySelectorAll('source').forEach((s) => {
        if (s.src) sources.push(s.src);
      });
      sources.forEach((src) => {
        if (src && typeof src === 'string' && !src.startsWith('blob:') && !src.startsWith('data:')) {
          let resolvedUrl = src;
          try {
            resolvedUrl = new URL(src, location.href).href;
          } catch (e) {}
          if (reportedMediaSources.has(resolvedUrl)) return;
          reportedMediaSources.add(resolvedUrl);

          chrome.runtime.sendMessage({
            type: 'DETECTED_SOURCE',
            url: resolvedUrl,
            ext: '',
            headers: {
              'Referer': location.href,
              'Origin': location.origin,
            },
          });
          console.log('[FastStream Mobile] Media element source detected:', resolvedUrl);
        }
      });
    });
  }

  // Listen for media playback events on the document capturing phase
  document.addEventListener('play', (e) => {
    if (e.target && (e.target.tagName === 'VIDEO' || e.target.tagName === 'AUDIO')) {
      scanMediaElements();
    }
  }, true);
  document.addEventListener('playing', (e) => {
    if (e.target && (e.target.tagName === 'VIDEO' || e.target.tagName === 'AUDIO')) {
      scanMediaElements();
    }
  }, true);
  document.addEventListener('loadedmetadata', (e) => {
    if (e.target && (e.target.tagName === 'VIDEO' || e.target.tagName === 'AUDIO')) {
      scanMediaElements();
    }
  }, true);

  // Always scan media elements on mobile contexts
  scanMediaElements();
  if (enabled) {
    startScanning();
  }
})();
