// Telegram Web video detection content script (ISOLATED world)
// Detects video blob URLs via the MAIN world inject script,
// sends a placeholder source to trigger FastStream player opening,
// then passes raw video data directly to the player iframe via postMessage.
(async () => {
  // Check if the option is enabled
  const optionsRaw = await new Promise((resolve) => {
    chrome.storage.local.get('options', (result) => {
      resolve(result.options || null);
    });
  });

  let enabled = false;
  try {
    const opts = optionsRaw ? JSON.parse(optionsRaw) : {};
    enabled = !!opts.telegramVideos;
  } catch (e) {
    enabled = false;
  }

  if (!enabled) return;

  const MAX_BLOB_SIZE = 200 * 1024 * 1024; // 200MB limit
  const pendingBlobs = new Map(); // id -> blobUrl
  let blobIdCounter = 0;

  // Listen for messages from the MAIN world inject script
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (typeof event.data !== 'object' || !event.data) return;
    if (event.data.type !== 'fs_telegram_video') return;

    const src = event.data.src;
    const meta = event.data.meta;

    if (!src) return;

    // Skip MediaSource blobs
    if (meta && meta.type === 'mediasource') {
      console.log('[FastStream] Skipping MediaSource blob (streaming video)');
      return;
    }

    if (src.startsWith('blob:')) {
      handleBlobSource(src, meta);
    } else if (src.startsWith('http')) {
      chrome.runtime.sendMessage({
        type: 'DETECTED_SOURCE',
        url: src,
        ext: 'mp4',
        headers: {
          'Referer': location.href,
          'Origin': location.origin,
        },
      });
    }
  });

  async function handleBlobSource(blobUrl, meta) {
    const blobId = 'tg_' + (blobIdCounter++);
    pendingBlobs.set(blobId, blobUrl);

    // Send a placeholder source to trigger FastStream to detect a video.
    // We use 'webm' ext for DIRECT mode. The actual blob data will be
    // delivered to the player iframe via postMessage after it loads.
    chrome.runtime.sendMessage({
      type: 'DETECTED_SOURCE',
      url: 'telegram-blob:' + blobId,
      ext: 'webm',
      headers: {},
    });

    console.log('[FastStream] Telegram video queued:', blobId);
  }

  // Watch for FastStream player iframes being added to the page
  const iframeObserver = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.tagName === 'IFRAME') {
          checkPlayerIframe(node);
        }
        if (node.querySelectorAll) {
          node.querySelectorAll('iframe').forEach(checkPlayerIframe);
        }
      }
    }
  });

  function checkPlayerIframe(iframe) {
    try {
      const src = iframe.src || '';
      // FastStream player iframes have chrome-extension:// URLs with player/index.html
      if (!src.includes('player/index.html')) return;

      console.log('[FastStream] Detected FastStream player iframe, preparing to send blob data');

      // Wait for the iframe to load, then send pending blob data
      iframe.addEventListener('load', () => {
        sendBlobsToPlayer(iframe);
      });

      // Also try after a short delay in case load already fired
      setTimeout(() => sendBlobsToPlayer(iframe), 1000);
      setTimeout(() => sendBlobsToPlayer(iframe), 3000);
    } catch (e) {
      // Ignore cross-origin errors
    }
  }

  const sentBlobs = new Set();

  async function sendBlobsToPlayer(iframe) {
    if (pendingBlobs.size === 0) return;

    // Snapshot the entries to avoid mutation during iteration
    const entries = Array.from(pendingBlobs.entries());

    for (const [blobId, blobUrl] of entries) {
      if (sentBlobs.has(blobId)) continue;

      try {
        // Fetch the blob data (content script shares page origin)
        const response = await fetch(blobUrl);
        if (!response.ok) {
          console.warn('[FastStream] Failed to fetch blob:', blobUrl);
          pendingBlobs.delete(blobId);
          continue;
        }

        const arrayBuffer = await response.arrayBuffer();

        if (arrayBuffer.byteLength > MAX_BLOB_SIZE) {
          console.warn('[FastStream] Telegram video too large:', arrayBuffer.byteLength);
          pendingBlobs.delete(blobId);
          continue;
        }

        if (arrayBuffer.byteLength < 1024) {
          console.warn('[FastStream] Telegram blob too small, skipping');
          pendingBlobs.delete(blobId);
          continue;
        }

        console.log('[FastStream] Sending video data to player, size:', arrayBuffer.byteLength);

        // Send the raw ArrayBuffer to the player iframe via postMessage.
        // The buffer must be in the message data AND in the transfer list.
        iframe.contentWindow.postMessage({
          type: 'fs_telegram_blob_data',
          blobId: blobId,
          mimeType: 'video/mp4',
          buffer: arrayBuffer,
        }, '*', [arrayBuffer]);

        sentBlobs.add(blobId);
        pendingBlobs.delete(blobId);
      } catch (e) {
        console.error('[FastStream] Error sending blob to player:', e);
        pendingBlobs.delete(blobId);
      }
    }
  }

  // Start observing for iframe additions
  iframeObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
})();
