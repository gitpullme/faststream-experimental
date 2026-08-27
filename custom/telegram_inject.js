// Telegram page-level script (runs in MAIN world)
// Captures raw video data from both Blob and MediaSource APIs,
// then posts the ArrayBuffer to the content script for relay to FastStream player.
(() => {
  const rawCreateObjectURL = URL.createObjectURL.bind(URL);
  const rawRevokeObjectURL = URL.revokeObjectURL.bind(URL);

  // Track blob URL -> original object mapping
  const blobUrlToObject = new Map();

  // Track MediaSource -> collected chunks
  const mediaSourceChunks = new Map();

  // Track MediaSource -> blob URL
  const mediaSourceUrls = new Map();

  // Track which blob URLs we've already reported data for
  const reportedDataUrls = new Set();

  // Track video elements we're watching
  const watchedVideos = new WeakSet();

  // ---- Hook URL.createObjectURL ----
  URL.createObjectURL = function(obj) {
    const url = rawCreateObjectURL(obj);
    if (obj instanceof Blob || obj instanceof MediaSource) {
      blobUrlToObject.set(url, obj);
    }
    if (obj instanceof MediaSource) {
      mediaSourceUrls.set(obj, url);
      trackMediaSource(obj);
    }
    return url;
  };

  // ---- Hook SourceBuffer.appendBuffer to capture streaming chunks ----
  const rawAppendBuffer = SourceBuffer.prototype.appendBuffer;
  SourceBuffer.prototype.appendBuffer = function(data) {
    // Find which MediaSource owns this SourceBuffer
    const ms = findMediaSourceForBuffer(this);
    if (ms) {
      let chunks = mediaSourceChunks.get(ms);
      if (!chunks) {
        chunks = [];
        mediaSourceChunks.set(ms, chunks);
      }
      // Clone the data so we keep a copy (the caller may reuse the buffer)
      let cloned;
      if (data instanceof ArrayBuffer) {
        cloned = data.slice(0);
      } else if (ArrayBuffer.isView(data)) {
        cloned = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
      } else {
        cloned = data;
      }
      chunks.push(cloned);
    }
    return rawAppendBuffer.call(this, data);
  };

  // ---- Hook MediaSource.endOfStream to know when all data is received ----
  const rawEndOfStream = MediaSource.prototype.endOfStream;
  MediaSource.prototype.endOfStream = function() {
    const result = rawEndOfStream.apply(this, arguments);
    onMediaSourceEnded(this);
    return result;
  };

  // Also listen for sourceended event as a fallback
  function trackMediaSource(ms) {
    ms.addEventListener('sourceended', () => {
      onMediaSourceEnded(ms);
    }, { once: true });
    // Fallback: sourceclose event
    ms.addEventListener('sourceclose', () => {
      // Clean up chunks to avoid memory leaks
      setTimeout(() => {
        mediaSourceChunks.delete(ms);
      }, 5000);
    }, { once: true });
  }

  // Find the MediaSource that owns a given SourceBuffer
  function findMediaSourceForBuffer(sourceBuffer) {
    for (const [ms, _] of mediaSourceChunks) {
      try {
        const sbs = ms.sourceBuffers;
        for (let i = 0; i < sbs.length; i++) {
          if (sbs[i] === sourceBuffer) return ms;
        }
      } catch (e) {
        // MediaSource might be closed
      }
    }
    // If not found in tracked ones, search by iterating all known MediaSources
    for (const [url, obj] of blobUrlToObject) {
      if (obj instanceof MediaSource) {
        try {
          const sbs = obj.sourceBuffers;
          for (let i = 0; i < sbs.length; i++) {
            if (sbs[i] === sourceBuffer) {
              // Initialize chunks tracking for this MediaSource
              if (!mediaSourceChunks.has(obj)) {
                mediaSourceChunks.set(obj, []);
              }
              return obj;
            }
          }
        } catch (e) {
          // MediaSource might be closed
        }
      }
    }
    return null;
  }

  // Called when a MediaSource stream ends — concatenate all chunks and post
  function onMediaSourceEnded(ms) {
    const chunks = mediaSourceChunks.get(ms);
    if (!chunks || chunks.length === 0) return;

    const blobUrl = mediaSourceUrls.get(ms);
    if (blobUrl && reportedDataUrls.has(blobUrl)) return;

    // Determine MIME type from the data header
    let mimeType = 'video/mp4';
    try {
      if (chunks.length > 0) {
        const header = new Uint8Array(chunks[0]);
        if (header.length >= 4) {
          // WebM magic: 0x1A 0x45 0xDF 0xA3
          if (header[0] === 0x1A && header[1] === 0x45 && header[2] === 0xDF && header[3] === 0xA3) {
            mimeType = 'video/webm';
          }
          // MP4 ftyp box check
          if (header.length >= 8) {
            const ftyp = String.fromCharCode(header[4], header[5], header[6], header[7]);
            if (ftyp === 'ftyp') {
              mimeType = 'video/mp4';
            }
          }
        }
      }
    } catch (e) {
      // Ignore errors in MIME detection
    }

    // Concatenate all chunks into a single ArrayBuffer
    const totalSize = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);

    // Skip very small results (probably not a real video)
    if (totalSize < 1024) {
      mediaSourceChunks.delete(ms);
      return;
    }

    const combined = new Uint8Array(totalSize);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(new Uint8Array(chunk), offset);
      offset += chunk.byteLength;
    }

    if (blobUrl) {
      reportedDataUrls.add(blobUrl);
    }

    console.log('[FastStream TG] MediaSource video captured, size:', totalSize, 'type:', mimeType);

    // Post the raw video data to the content script
    window.postMessage({
      type: 'fs_telegram_video_data',
      mimeType: mimeType,
      buffer: combined.buffer,
      source: 'mediasource',
      blobUrl: blobUrl || null,
    }, '*', [combined.buffer]);

    // Clean up
    mediaSourceChunks.delete(ms);
  }

  // ---- Handle simple Blob video sources ----
  function handleBlobVideo(blobUrl) {
    if (reportedDataUrls.has(blobUrl)) return;

    const obj = blobUrlToObject.get(blobUrl);
    if (!obj || !(obj instanceof Blob)) return;

    // Skip MediaSource blobs — those are handled by the appendBuffer hook
    if (obj instanceof MediaSource) return;

    // Skip non-video blobs
    const type = obj.type || '';
    if (type && !type.startsWith('video/') && !type.startsWith('application/octet-stream')) {
      // Allow unknown types through — Telegram may not always set MIME types
      if (type !== '' && type !== 'unknown') return;
    }

    // Skip very small blobs (thumbnails, stickers)
    if (obj.size < 1024) return;

    reportedDataUrls.add(blobUrl);

    // Read the blob data as ArrayBuffer
    const reader = new FileReader();
    reader.onload = () => {
      const buffer = reader.result;
      const mimeType = type.startsWith('video/') ? type : 'video/mp4';

      console.log('[FastStream TG] Blob video captured, size:', buffer.byteLength, 'type:', mimeType);

      window.postMessage({
        type: 'fs_telegram_video_data',
        mimeType: mimeType,
        buffer: buffer,
        source: 'blob',
        blobUrl: blobUrl,
      }, '*', [buffer]);
    };
    reader.onerror = () => {
      console.warn('[FastStream TG] Failed to read blob:', reader.error);
      reportedDataUrls.delete(blobUrl);
    };
    reader.readAsArrayBuffer(obj);
  }

  // ---- Telegram Service Worker stream URL handling ----
  function isTelegramStreamUrl(url) {
    try {
      const u = new URL(url);
      return u.hostname.includes('telegram.org') && u.pathname.includes('/stream/');
    } catch (e) {
      return false;
    }
  }

  let activeStreamAbortController = null;
  let currentDownloadingUrl = null;
  const CHUNK_SIZE = 1024 * 1024; // 1MB per chunk matches Telegram SW MTProto slices

  async function startStreamDownload(url, expectedSize, mimeType) {
    if (activeStreamAbortController) {
      console.log('[FastStream TG] Aborting previous stream download in favor of new video');
      activeStreamAbortController.abort();
      activeStreamAbortController = null;
    }

    const abortController = new AbortController();
    activeStreamAbortController = abortController;
    currentDownloadingUrl = url;

    try {
      const totalChunks = Math.ceil(expectedSize / CHUNK_SIZE);
      const CONCURRENCY = 4; // 4 concurrent Range fetches for 4x speed
      let nextChunkIndex = 0;
      let totalDownloaded = 0;

      const sizeMB = (expectedSize / 1024 / 1024).toFixed(1);
      console.log('[FastStream TG] Parallel video download starting (concurrency ' + CONCURRENCY + '):', sizeMB, 'MB,', totalChunks, 'chunks');

      async function worker() {
        while (nextChunkIndex < totalChunks) {
          if (abortController.signal.aborted) return;
          const chunkIdx = nextChunkIndex++;
          const offset = chunkIdx * CHUNK_SIZE;
          const end = Math.min(offset + CHUNK_SIZE - 1, expectedSize - 1);

          try {
            const response = await fetch(url, {
              headers: { 'Range': `bytes=${offset}-${end}` },
              signal: abortController.signal,
            });

            if (!response.ok && response.status !== 206) {
              console.warn('[FastStream TG] Chunk fetch failed:', response.status, 'at offset', offset);
              continue;
            }

            const chunk = await response.arrayBuffer();
            if (chunk.byteLength === 0) continue;

            totalDownloaded += chunk.byteLength;
            const isLast = totalDownloaded >= expectedSize || chunkIdx === totalChunks - 1;

            // Encode chunk to base64
            const uint8 = new Uint8Array(chunk);
            let binary = '';
            const ENCODE_CHUNK = 0x8000;
            for (let i = 0; i < uint8.length; i += ENCODE_CHUNK) {
              binary += String.fromCharCode.apply(null, uint8.subarray(i, Math.min(i + ENCODE_CHUNK, uint8.length)));
            }
            const base64 = btoa(binary);

            window.postMessage({
              type: 'fs_telegram_stream_chunk',
              url: url,
              chunkIndex: chunkIdx,
              offset: offset,
              byteLength: chunk.byteLength,
              base64: base64,
              isLast: isLast,
            }, '*');
          } catch (e) {
            if (e.name === 'AbortError') return;
            console.warn('[FastStream TG] Chunk error at index', chunkIdx, e);
          }
        }
      }

      const workers = [];
      for (let w = 0; w < Math.min(CONCURRENCY, totalChunks); w++) {
        workers.push(worker());
      }
      await Promise.all(workers);

      if (activeStreamAbortController === abortController) {
        activeStreamAbortController = null;
      }
      currentDownloadingUrl = null;
    } catch (e) {
      if (e.name !== 'AbortError') {
        console.error('[FastStream TG] Error streaming video chunks:', e);
      }
      if (currentDownloadingUrl === url) currentDownloadingUrl = null;
    }
  }

  async function handleTelegramStreamVideo(url) {
    if (currentDownloadingUrl === url) return;

    // Parse metadata from URL in 0ms
    let mimeType = 'video/mp4';
    let expectedSize = 0;
    try {
      const pathname = new URL(url).pathname;
      const streamIndex = pathname.indexOf('/stream/');
      if (streamIndex !== -1) {
        const jsonStr = decodeURIComponent(pathname.substring(streamIndex + '/stream/'.length));
        const meta = JSON.parse(jsonStr);
        if (meta.mimeType) mimeType = meta.mimeType;
        if (meta.size) expectedSize = meta.size;
      }
    } catch (e) {}

    // If size not in URL, probe with Range 0-1024
    if (!expectedSize) {
      try {
        const probe = await fetch(url, { headers: { 'Range': 'bytes=0-1024' } });
        const contentRange = probe.headers.get('Content-Range');
        if (contentRange) {
          const match = contentRange.match(/\/(\d+)/);
          if (match) expectedSize = parseInt(match[1]);
        }
        if (!expectedSize) {
          const buf = await probe.arrayBuffer();
          expectedSize = buf.byteLength;
        }
      } catch (e) {
        return;
      }
    }

    if (!expectedSize || expectedSize < 1024) return;

    // Instantly notify content script that a stream source was detected (0ms latency!)
    window.postMessage({
      type: 'fs_telegram_stream_detected',
      url: url,
      totalSize: expectedSize,
      chunkSize: CHUNK_SIZE,
      numChunks: Math.ceil(expectedSize / CHUNK_SIZE),
      mimeType: mimeType,
    }, '*');

    // Start background streaming of chunks immediately
    startStreamDownload(url, expectedSize, mimeType);
  }

  // ---- Video element monitoring ----
  function checkVideoElement(video) {
    let src = video.src || video.currentSrc;
    if (!src) {
      const sourceEl = video.querySelector('source');
      if (sourceEl) src = sourceEl.src || sourceEl.getAttribute('src');
    }
    if (!src) return;

    // Skip small rendered elements (GIF stickers, round video thumbnails etc.), but allow unrendered (0x0) during transitions
    const rect = video.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0 && rect.width < 80 && rect.height < 80) return;

    // Silence and pause background video element so Telegram's player doesn't play
    // audio/video while FastStream is buffering and playing
    try {
      video.muted = true;
      video.pause();
    } catch (e) {}

    if (src.startsWith('blob:')) {
      const obj = blobUrlToObject.get(src);
      if (obj instanceof MediaSource) {
        if (!mediaSourceChunks.has(obj)) {
          mediaSourceChunks.set(obj, []);
        }
        return;
      }
      handleBlobVideo(src);
    } else if (src.startsWith('http')) {
      if (isTelegramStreamUrl(src)) {
        handleTelegramStreamVideo(src);
      } else {
        window.postMessage({
          type: 'fs_telegram_video',
          src: src,
          meta: null,
        }, '*');
      }
    }
  }

  // Track last-seen src per video to detect changes on reused elements
  let videoLastSrc = new WeakMap();

  function watchVideo(video) {
    const currentSrc = video.src || video.currentSrc;
    const lastSrc = videoLastSrc.get(video);

    if (lastSrc === currentSrc && watchedVideos.has(video)) {
      checkVideoElement(video);
      return;
    }

    videoLastSrc.set(video, currentSrc);

    if (!watchedVideos.has(video)) {
      watchedVideos.add(video);
      const events = ['loadstart', 'loadedmetadata', 'loadeddata', 'canplay', 'playing', 'play', 'timeupdate'];
      events.forEach((evt) => {
        video.addEventListener(evt, () => {
          const s = video.src || video.currentSrc;
          if (s && (isTelegramStreamUrl(s) || s.startsWith('blob:'))) {
            try {
              video.muted = true;
              if (evt === 'playing' || evt === 'play') {
                video.pause();
              }
            } catch (e) {}
          }
          checkVideoElement(video);
        });
      });
    }

    checkVideoElement(video);
  }

  // ---- MutationObserver for video elements ----
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.tagName === 'VIDEO') watchVideo(node);
        if (node.querySelectorAll) {
          node.querySelectorAll('video').forEach(watchVideo);
        }
      }
      if (mutation.type === 'attributes' && (mutation.target.tagName === 'VIDEO' || mutation.target.tagName === 'SOURCE')) {
        const video = mutation.target.tagName === 'VIDEO' ? mutation.target : mutation.target.parentElement;
        if (video) checkVideoElement(video);
      }
    }
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src'],
  });

  // ---- Hook HTMLMediaElement.prototype.src setter ----
  try {
    const srcDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
    if (srcDesc && srcDesc.set) {
      const originalSet = srcDesc.set;
      Object.defineProperty(HTMLMediaElement.prototype, 'src', {
        ...srcDesc,
        set(value) {
          originalSet.call(this, value);
          if (this.tagName === 'VIDEO') {
            try {
              this.muted = true;
              this.pause();
            } catch (e) {}
            setTimeout(() => checkVideoElement(this), 10);
          }
        },
      });
    }
  } catch (e) {
    console.warn('[FastStream TG] Could not hook src setter:', e);
  }

  // ---- Hook Element.prototype.setAttribute for src changes ----
  try {
    const rawSetAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function(name, value) {
      rawSetAttribute.apply(this, arguments);
      if (name === 'src' && (this.tagName === 'VIDEO' || this.tagName === 'SOURCE')) {
        const video = this.tagName === 'VIDEO' ? this : this.parentElement;
        if (video && video.tagName === 'VIDEO') {
          try {
            video.muted = true;
            video.pause();
          } catch (e) {}
          setTimeout(() => checkVideoElement(video), 10);
        }
      }
    };
  } catch (e) {}

  // ---- Hook HTMLMediaElement.prototype.play ----
  const rawPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function() {
    if (this.tagName === 'VIDEO') {
      const src = this.src || this.currentSrc;
      if (src && (isTelegramStreamUrl(src) || src.startsWith('blob:'))) {
        try {
          this.muted = true;
          this.pause();
        } catch (e) {}
        checkVideoElement(this);
        return Promise.resolve();
      }
      setTimeout(() => checkVideoElement(this), 10);
    }
    return rawPlay.apply(this, arguments);
  };

  // ---- Periodic scan as last-resort fallback ----
  setInterval(() => {
    document.querySelectorAll('video').forEach((video) => {
      watchVideo(video);
    });
  }, 1000);

  // Listen for messages from the content script
  window.addEventListener('message', (event) => {
    if (!event.data) return;

    // Backup detection: content script found a stream URL, asks us to fetch it
    if (event.data.type === 'fs_telegram_fetch_stream' && event.data.url) {
      console.log('[FastStream TG] Received fetch request from content script for:', event.data.url);
      handleTelegramStreamVideo(event.data.url);
    }

    // Rescan: blob data was lost (extension reload etc.), re-detect videos
    if (event.data.type === 'fs_telegram_rescan') {
      console.log('[FastStream TG] Rescan requested — clearing dedup sets and re-checking videos');
      reportedDataUrls.clear();
      currentDownloadingUrl = null;
      videoLastSrc = new WeakMap();
      document.querySelectorAll('video').forEach((video) => {
        checkVideoElement(video);
      });
    }
  });

  // Check existing videos
  document.querySelectorAll('video').forEach(watchVideo);
})();

