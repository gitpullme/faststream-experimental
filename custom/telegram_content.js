// Telegram Web video detection content script (ISOLATED world)
// Receives raw video data (ArrayBuffer) from the MAIN world inject script,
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

  function injectDetectionScript() {
    try {
      const sc = document.createElement('script');
      sc.src = chrome.runtime.getURL('custom/telegram_inject.js');
      const target = document.head || document.documentElement;
      target.appendChild(sc);
      sc.onload = () => sc.remove();
    } catch (e) {
      console.error('[FastStream] Failed to inject telegram detection script:', e);
    }
  }
  injectDetectionScript();

  const MAX_BLOB_SIZE = 200 * 1024 * 1024; // 200MB limit
  const pendingData = new Map(); // blobId -> { buffer: ArrayBuffer, mimeType: string }
  let blobIdCounter = 0;

  // Listen for blob data requests from the player (via background script)
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.type === 'TELEGRAM_GET_BLOB' && request.blobId) {
      const data = pendingData.get(request.blobId);
      if (data) {
        // Respond with metadata — player will request individual chunks
        const totalSize = data.buffer.byteLength;
        const CHUNK_SIZE = 4 * 1024 * 1024; // 4MB chunks → ~5.3MB base64 → safe under 64MiB limit
        const numChunks = Math.ceil(totalSize / CHUNK_SIZE);
        console.log('[FastStream] Blob found:', request.blobId, 'size:', totalSize, 'chunks:', numChunks);
        sendResponse({
          found: true,
          totalSize: totalSize,
          numChunks: numChunks,
          chunkSize: CHUNK_SIZE,
          mimeType: data.mimeType,
        });
      } else {
        console.warn('[FastStream] Blob not found for:', request.blobId, 'available:', [...pendingData.keys()]);
        window.postMessage({ type: 'fs_telegram_rescan' }, '*');
        sendResponse({ found: false });
      }
      return true;
    }

    // Handle individual chunk requests
    if (request.type === 'TELEGRAM_GET_BLOB_CHUNK' && request.blobId != null) {
      const data = pendingData.get(request.blobId);
      if (!data) {
        sendResponse(null);
        return true;
      }
      const CHUNK_SIZE = request.chunkSize || (4 * 1024 * 1024);
      const offset = request.chunkIndex * CHUNK_SIZE;
      const end = Math.min(offset + CHUNK_SIZE, data.buffer.byteLength);
      const slice = new Uint8Array(data.buffer, offset, end - offset);

      // Encode chunk as base64
      let binary = '';
      const ENCODE_CHUNK = 0x8000;
      for (let i = 0; i < slice.length; i += ENCODE_CHUNK) {
        binary += String.fromCharCode.apply(null, slice.subarray(i, Math.min(i + ENCODE_CHUNK, slice.length)));
      }
      sendResponse({ base64: btoa(binary) });
      return true;
    }
  });

  // Listen for messages from the MAIN world inject script
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (typeof event.data !== 'object' || !event.data) return;

    // Handle raw video data from the inject script (Blob or MediaSource)
    if (event.data.type === 'fs_telegram_video_data') {
      handleVideoData(event.data);
      return;
    }

    // Handle direct HTTP URLs (non-blob sources)
    if (event.data.type === 'fs_telegram_video') {
      const src = event.data.src;
      if (!src) return;

      // Skip Telegram Service Worker stream URLs — these are handled via the
      // data path (inject script fetches via SW and posts ArrayBuffer).
      // Sending them as DETECTED_SOURCE would cause the player to try HTTP
      // range requests which bypass the SW and fail with 302.
      if (src.includes('/stream/')) return;

      if (src.startsWith('http')) {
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
      return;
    }
  });

  function handleVideoData(data) {
    const buffer = data.buffer;
    const mimeType = data.mimeType || 'video/mp4';

    if (!buffer || !(buffer instanceof ArrayBuffer)) {
      console.warn('[FastStream] Received telegram video data without ArrayBuffer');
      return;
    }

    if (buffer.byteLength > MAX_BLOB_SIZE) {
      console.warn('[FastStream] Telegram video too large:', buffer.byteLength);
      return;
    }

    if (buffer.byteLength < 1024) {
      console.warn('[FastStream] Telegram video data too small, skipping');
      return;
    }

    const blobId = 'tg_' + (blobIdCounter++);

    // Store the raw data for later delivery to the player iframe
    pendingData.set(blobId, {
      buffer: buffer,
      mimeType: mimeType,
    });

    // Always use 'webm' extension to force DIRECT mode. The ACCELERATED_MP4
    // mode uses HTTP range requests which don't work with local blob URLs.
    // DIRECT mode simply sets video.src which works perfectly with blob URLs.
    const ext = 'webm';

    // Send a placeholder source to trigger FastStream to detect a video.
    // The actual video data will be delivered to the player iframe via postMessage.
    chrome.runtime.sendMessage({
      type: 'DETECTED_SOURCE',
      url: 'telegram-blob:' + blobId,
      ext: ext,
      headers: {},
    });

    console.log('[FastStream] Telegram video data queued:', blobId, 'size:', buffer.byteLength, 'type:', mimeType);

    // Auto-clean old pending data after 5 minutes to prevent memory leaks
    setTimeout(() => {
      pendingData.delete(blobId);
    }, 5 * 60 * 1000);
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

      console.log('[FastStream] Detected FastStream player iframe, preparing to send video data');

      // Wait for the iframe to load, then send pending data
      iframe.addEventListener('load', () => {
        sendDataToPlayer(iframe);
      });

      // Also try after short delays in case load already fired
      setTimeout(() => sendDataToPlayer(iframe), 500);
      setTimeout(() => sendDataToPlayer(iframe), 1500);
      setTimeout(() => sendDataToPlayer(iframe), 3000);
    } catch (e) {
      // Ignore cross-origin errors
    }
  }

  const sentBlobs = new Set();

  function sendDataToPlayer(iframe) {
    if (pendingData.size === 0) return;

    // Snapshot the entries to avoid mutation during iteration
    const entries = Array.from(pendingData.entries());

    for (const [blobId, data] of entries) {
      if (sentBlobs.has(blobId)) continue;

      try {
        // We need to clone the buffer before transferring since transfer
        // neuters the original ArrayBuffer
        const bufferClone = data.buffer.slice(0);

        console.log('[FastStream] Sending video data to player, blobId:', blobId, 'size:', bufferClone.byteLength);

        // Send the raw ArrayBuffer to the player iframe via postMessage.
        // The buffer is included in the transfer list for zero-copy efficiency.
        iframe.contentWindow.postMessage({
          type: 'fs_telegram_blob_data',
          blobId: blobId,
          mimeType: data.mimeType,
          buffer: bufferClone,
        }, '*', [bufferClone]);

        sentBlobs.add(blobId);
        // Don't delete from pendingData yet — keep it in case of retry
        // The auto-cleanup timeout will handle it
      } catch (e) {
        console.error('[FastStream] Error sending video data to player:', e);
        // Don't mark as sent — allow retry on next attempt
      }
    }
  }

  // Start observing for iframe additions
  iframeObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  // ---- Backup: Direct video element observation from content script ----
  // The inject script (MAIN world) has its own MutationObserver for video
  // elements, but as a safety net, we also watch from the content script.
  // If we see a video with a Telegram stream URL, we tell the inject script
  // to fetch it via postMessage (the fetch must happen in MAIN world where
  // the Service Worker can intercept).
  const reportedStreamUrls = new Set();

  function checkForStreamVideos() {
    const videos = document.querySelectorAll('video');
    for (const video of videos) {
      const src = video.src || video.currentSrc;
      if (!src || !src.includes('/stream/') || reportedStreamUrls.has(src)) continue;

      // Skip tiny elements (stickers, thumbnails)
      const rect = video.getBoundingClientRect();
      if (rect.width < 80 && rect.height < 80) continue;

      reportedStreamUrls.add(src);
      console.log('[FastStream] Content script detected stream URL, requesting fetch from inject script');

      // Ask the MAIN world inject script to fetch this stream URL
      window.postMessage({
        type: 'fs_telegram_fetch_stream',
        url: src,
      }, '*');
    }
  }

  // Observe for video elements being added/changed
  const videoObserver = new MutationObserver(() => {
    checkForStreamVideos();
  });
  videoObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src'],
  });

  // Also poll periodically as a fallback (SPAs can be tricky)
  setInterval(checkForStreamVideos, 1000);

  // Check existing videos immediately
  checkForStreamVideos();
})();

