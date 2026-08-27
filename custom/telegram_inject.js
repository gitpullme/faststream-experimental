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
  // Telegram Web K uses a Service Worker that intercepts requests to /stream/
  // URLs, decodes MTProto file references from the path, fetches + decrypts the
  // video data, and returns it. These URLs only work within the SW scope (the
  // Telegram page) — the extension iframe can't use them. So we fetch here.

  function isTelegramStreamUrl(url) {
    try {
      const u = new URL(url);
      return u.hostname.includes('telegram.org') && u.pathname.includes('/stream/');
    } catch (e) {
      return false;
    }
  }

  const fetchingStreams = new Set();

  async function fetchStreamVideo(url) {
    if (fetchingStreams.has(url)) return;
    if (reportedDataUrls.has(url)) return;
    fetchingStreams.add(url);

    // Parse metadata from the stream URL to get mime type and size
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
    } catch (e) {
      // Ignore parse errors — defaults are fine
    }

    if (!expectedSize) {
      // Try a HEAD-like request to determine size from first chunk
      try {
        const probe = await fetch(url);
        const probeData = await probe.arrayBuffer();
        if (probeData.byteLength < 1024) {
          console.warn('[FastStream TG] Stream probe too small, skipping');
          fetchingStreams.delete(url);
          return;
        }
        // If we got a small response, this might be the full file for small videos
        // Check Content-Range header for total size
        const contentRange = probe.headers.get('Content-Range');
        if (contentRange) {
          const match = contentRange.match(/\/(\d+)/);
          if (match) expectedSize = parseInt(match[1]);
        }
        if (!expectedSize) {
          // Assume this IS the full file
          expectedSize = probeData.byteLength;
        }
      } catch (e) {
        console.error('[FastStream TG] Error probing stream:', e);
        fetchingStreams.delete(url);
        return;
      }
    }

    const sizeMB = (expectedSize / 1024 / 1024).toFixed(1);
    console.log('[FastStream TG] Downloading stream video via Range requests:', sizeMB, 'MB');

    try {
      // Telegram's Service Worker serves video in 512KB chunks.
      // We must download the full file using Range requests.
      const CHUNK_SIZE = 2 * 1024 * 1024; // 2MB per request for speed
      const chunks = [];
      let offset = 0;
      let totalDownloaded = 0;

      while (offset < expectedSize) {
        const end = Math.min(offset + CHUNK_SIZE - 1, expectedSize - 1);
        const response = await fetch(url, {
          headers: { 'Range': `bytes=${offset}-${end}` }
        });

        if (!response.ok && response.status !== 206) {
          console.warn('[FastStream TG] Chunk fetch failed:', response.status, 'at offset', offset);
          fetchingStreams.delete(url);
          return;
        }

        const chunk = await response.arrayBuffer();
        if (chunk.byteLength === 0) {
          console.warn('[FastStream TG] Empty chunk at offset', offset);
          break;
        }

        chunks.push(chunk);
        totalDownloaded += chunk.byteLength;
        offset += chunk.byteLength;

        // Log progress every ~10%
        const pct = Math.round((totalDownloaded / expectedSize) * 100);
        if (pct % 10 === 0 || totalDownloaded >= expectedSize) {
          console.log('[FastStream TG] Download progress:', pct + '%', '(' + (totalDownloaded / 1024 / 1024).toFixed(1) + '/' + sizeMB + ' MB)');
        }
      }

      if (totalDownloaded < 1024) {
        console.warn('[FastStream TG] Downloaded data too small:', totalDownloaded);
        fetchingStreams.delete(url);
        return;
      }

      // Concatenate all chunks into a single buffer
      const combined = new Uint8Array(totalDownloaded);
      let pos = 0;
      for (const chunk of chunks) {
        combined.set(new Uint8Array(chunk), pos);
        pos += chunk.byteLength;
      }

      reportedDataUrls.add(url);

      console.log('[FastStream TG] Stream video downloaded, total:', (totalDownloaded / 1024 / 1024).toFixed(1), 'MB, type:', mimeType);

      window.postMessage({
        type: 'fs_telegram_video_data',
        mimeType: mimeType,
        buffer: combined.buffer,
        source: 'stream',
        blobUrl: null,
      }, '*', [combined.buffer]);
    } catch (e) {
      console.error('[FastStream TG] Error downloading stream video:', e);
      fetchingStreams.delete(url);
    }
  }

  // ---- Video element monitoring ----
  function checkVideoElement(video) {
    const src = video.src || video.currentSrc;
    if (!src) return;

    // Skip very small elements (GIF stickers, round video thumbnails etc.)
    const rect = video.getBoundingClientRect();
    if (rect.width < 80 && rect.height < 80) return;

    if (src.startsWith('blob:')) {
      const obj = blobUrlToObject.get(src);
      if (obj instanceof MediaSource) {
        // MediaSource — data will be captured via appendBuffer hook
        // Just make sure we're tracking it
        if (!mediaSourceChunks.has(obj)) {
          mediaSourceChunks.set(obj, []);
        }
        return;
      }
      // Simple blob — read its data
      handleBlobVideo(src);
    } else if (src.startsWith('http')) {
      // Check if this is a Telegram Service Worker stream URL
      // These URLs are handled by Telegram's SW which does MTProto decryption.
      // They can't be loaded from the extension iframe (SW scope mismatch → 302).
      // Instead, we fetch the data HERE (in the page context where SW is active).
      if (isTelegramStreamUrl(src)) {
        fetchStreamVideo(src);
      } else {
        // Direct HTTP URL — report it as-is for the content script to handle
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

    // If we already processed this exact src, skip
    if (lastSrc === currentSrc && watchedVideos.has(video)) return;

    videoLastSrc.set(video, currentSrc);

    if (!watchedVideos.has(video)) {
      watchedVideos.add(video);
      // Persistent listeners (NOT once) — Telegram reuses video elements
      video.addEventListener('loadeddata', () => checkVideoElement(video));
      video.addEventListener('canplay', () => checkVideoElement(video));
      video.addEventListener('playing', () => checkVideoElement(video));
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
      if (mutation.type === 'attributes' && mutation.target.tagName === 'VIDEO') {
        checkVideoElement(mutation.target);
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
  // Catches ALL src changes on any video element, including programmatic ones
  // that the MutationObserver might miss.
  try {
    const srcDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
    if (srcDesc && srcDesc.set) {
      const originalSet = srcDesc.set;
      Object.defineProperty(HTMLMediaElement.prototype, 'src', {
        ...srcDesc,
        set(value) {
          originalSet.call(this, value);
          if (this.tagName === 'VIDEO') {
            // Delay check slightly to let the element update
            setTimeout(() => checkVideoElement(this), 50);
          }
        },
      });
    }
  } catch (e) {
    console.warn('[FastStream TG] Could not hook src setter:', e);
  }

  // ---- Hook HTMLMediaElement.prototype.play ----
  // Catches when any video starts playing — at that point, src is always set.
  const rawPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function() {
    if (this.tagName === 'VIDEO') {
      setTimeout(() => checkVideoElement(this), 100);
    }
    return rawPlay.apply(this, arguments);
  };

  // ---- Periodic scan as last-resort fallback ----
  // Telegram is an SPA — video elements can appear at any time.
  setInterval(() => {
    document.querySelectorAll('video').forEach((video) => {
      const src = video.src || video.currentSrc;
      if (src && !reportedDataUrls.has(src) && !fetchingStreams.has(src)) {
        watchVideo(video);
      }
    });
  }, 1500);

  // Listen for messages from the content script
  window.addEventListener('message', (event) => {
    if (!event.data) return;

    // Backup detection: content script found a stream URL, asks us to fetch it
    if (event.data.type === 'fs_telegram_fetch_stream' && event.data.url) {
      console.log('[FastStream TG] Received fetch request from content script for:', event.data.url);
      fetchStreamVideo(event.data.url);
    }

    // Rescan: blob data was lost (extension reload etc.), re-detect videos
    if (event.data.type === 'fs_telegram_rescan') {
      console.log('[FastStream TG] Rescan requested — clearing dedup sets and re-checking videos');
      // Clear dedup sets so we re-process videos we've already seen
      reportedDataUrls.clear();
      fetchingStreams.clear();
      videoLastSrc = new WeakMap();
      // Re-scan all video elements
      document.querySelectorAll('video').forEach((video) => {
        checkVideoElement(video);
      });
    }
  });

  // Check existing videos
  document.querySelectorAll('video').forEach(watchVideo);
})();

