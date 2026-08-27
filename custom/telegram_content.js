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

  const MAX_BLOB_SIZE = 500 * 1024 * 1024; // 500MB limit
  const pendingData = new Map(); // blobId -> { totalSize, chunkSize, numChunks, mimeType, chunks, chunkWaiters }
  const urlToBlobId = new Map();
  let blobIdCounter = 0;

  // Listen for blob data requests from the player (via background script)
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.type === 'TELEGRAM_GET_BLOB' && request.blobId) {
      const data = pendingData.get(request.blobId);
      if (data) {
        console.log('[FastStream] Blob metadata requested:', request.blobId, 'size:', data.totalSize, 'chunks:', data.numChunks);
        sendResponse({
          found: true,
          totalSize: data.totalSize,
          numChunks: data.numChunks,
          chunkSize: data.chunkSize,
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
      const chunkIndex = request.chunkIndex;

      // Check if chunk is already downloaded in memory
      if (data.chunks && data.chunks.has(chunkIndex)) {
        const chunkObj = data.chunks.get(chunkIndex);
        sendResponse(chunkObj);
        return true;
      }

      // If data is a full buffer (from standard Blob/MediaSource path), slice it
      if (data.buffer && data.buffer instanceof ArrayBuffer) {
        const CHUNK_SIZE = request.chunkSize || data.chunkSize || (2 * 1024 * 1024);
        const offset = chunkIndex * CHUNK_SIZE;
        const end = Math.min(offset + CHUNK_SIZE, data.buffer.byteLength);
        const slice = new Uint8Array(data.buffer, offset, end - offset);
        let binary = '';
        const ENCODE_CHUNK = 0x8000;
        for (let i = 0; i < slice.length; i += ENCODE_CHUNK) {
          binary += String.fromCharCode.apply(null, slice.subarray(i, Math.min(i + ENCODE_CHUNK, slice.length)));
        }
        sendResponse({
          base64: btoa(binary),
          offset: offset,
          byteLength: slice.length,
          isLast: end >= data.buffer.byteLength,
        });
        return true;
      }

      // Wait for the chunk to be streamed by the inject script
      if (data.chunkWaiters) {
        if (!data.chunkWaiters.has(chunkIndex)) {
          data.chunkWaiters.set(chunkIndex, []);
        }
        data.chunkWaiters.get(chunkIndex).push(sendResponse);
        return true; // Keep channel open for async response
      }

      sendResponse(null);
      return true;
    }
  });

  // Listen for messages from the MAIN world inject script
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (typeof event.data !== 'object' || !event.data) return;

    // Instant stream detection (0ms latency!)
    if (event.data.type === 'fs_telegram_stream_detected') {
      const { url, totalSize, chunkSize, numChunks, mimeType } = event.data;
      let blobId = urlToBlobId.get(url);
      if (!blobId) {
        blobId = 'tg_' + (blobIdCounter++);
        urlToBlobId.set(url, blobId);
      }

      let entry = pendingData.get(blobId);
      if (!entry) {
        const actualChunkSize = chunkSize || (1024 * 1024);
        entry = {
          url: url,
          totalSize: totalSize,
          chunkSize: actualChunkSize,
          numChunks: numChunks || Math.ceil(totalSize / actualChunkSize),
          mimeType: mimeType || 'video/mp4',
          chunks: new Map(),
          chunkWaiters: new Map(),
        };
        pendingData.set(blobId, entry);

        // Notify FastStream immediately
        chrome.runtime.sendMessage({
          type: 'DETECTED_SOURCE',
          url: 'telegram-blob:' + blobId,
          ext: 'webm',
          headers: {},
        });
        console.log('[FastStream] Instant stream queued:', blobId, 'size:', totalSize, 'chunks:', entry.numChunks);
      }
      return;
    }

    // Stream chunk received from MAIN world
    if (event.data.type === 'fs_telegram_stream_chunk') {
      const { url, chunkIndex, offset, byteLength, base64, isLast } = event.data;
      const blobId = urlToBlobId.get(url);
      if (!blobId) return;

      const entry = pendingData.get(blobId);
      if (!entry) return;

      const chunkObj = {
        base64: base64,
        offset: offset,
        byteLength: byteLength,
        isLast: isLast,
      };

      entry.chunks.set(chunkIndex, chunkObj);

      // Fulfill any player waiters
      const waiters = entry.chunkWaiters.get(chunkIndex);
      if (waiters && waiters.length > 0) {
        waiters.forEach((cb) => {
          try { cb(chunkObj); } catch (e) {}
        });
        entry.chunkWaiters.delete(chunkIndex);
      }
      return;
    }

    // Handle raw video data from the inject script (legacy/MediaSource)
    if (event.data.type === 'fs_telegram_video_data') {
      handleVideoData(event.data);
      return;
    }

    // Handle direct HTTP URLs (non-blob sources)
    if (event.data.type === 'fs_telegram_video') {
      const src = event.data.src;
      if (!src) return;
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

    if (!buffer || !(buffer instanceof ArrayBuffer)) return;
    if (buffer.byteLength < 1024) return;

    const blobId = 'tg_' + (blobIdCounter++);
    const CHUNK_SIZE = 2 * 1024 * 1024;

    pendingData.set(blobId, {
      buffer: buffer,
      totalSize: buffer.byteLength,
      chunkSize: CHUNK_SIZE,
      numChunks: Math.ceil(buffer.byteLength / CHUNK_SIZE),
      mimeType: mimeType,
      chunks: new Map(),
      chunkWaiters: new Map(),
    });

    chrome.runtime.sendMessage({
      type: 'DETECTED_SOURCE',
      url: 'telegram-blob:' + blobId,
      ext: 'webm',
      headers: {},
    });

    console.log('[FastStream] Video data queued:', blobId, 'size:', buffer.byteLength);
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
      let src = video.src || video.currentSrc;
      if (!src) {
        const sourceEl = video.querySelector('source');
        if (sourceEl) src = sourceEl.src || sourceEl.getAttribute('src');
      }
      if (!src || !src.includes('/stream/') || reportedStreamUrls.has(src)) continue;

      // Skip small rendered elements (stickers, thumbnails), allow unrendered (0x0)
      const rect = video.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && rect.width < 80 && rect.height < 80) continue;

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

