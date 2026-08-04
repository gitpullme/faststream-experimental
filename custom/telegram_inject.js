// Telegram page-level script (runs in MAIN world)
// Hooks URL.createObjectURL to detect video blob URLs and
// monitors video elements for src changes.
(() => {
  const rawCreateObjectURL = URL.createObjectURL.bind(URL);
  const blobUrlMeta = new Map();

  URL.createObjectURL = function(obj) {
    const url = rawCreateObjectURL(obj);
    if (obj instanceof Blob || obj instanceof MediaSource) {
      blobUrlMeta.set(url, {
        type: obj instanceof MediaSource ? 'mediasource' : (obj.type || 'unknown'),
        size: obj instanceof Blob ? obj.size : -1,
      });
    }
    return url;
  };

  const reportedUrls = new Set();

  function reportVideo(src, meta) {
    if (reportedUrls.has(src)) return;
    reportedUrls.add(src);

    window.postMessage({
      type: 'fs_telegram_video',
      src: src,
      meta: meta || blobUrlMeta.get(src) || null,
    }, '*');
  }

  function checkVideoElement(video) {
    const src = video.src || video.currentSrc;
    if (!src) return;
    if (!src.startsWith('blob:') && !src.startsWith('http')) return;

    // Skip very small elements (GIF stickers, round video thumbnails etc.)
    const rect = video.getBoundingClientRect();
    if (rect.width < 80 && rect.height < 80) return;

    const meta = blobUrlMeta.get(src) || null;

    // Skip MediaSource blobs (can't be fetched as a single blob)
    if (meta && meta.type === 'mediasource') return;

    reportVideo(src, meta);
  }

  // Watch for video elements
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

  function watchVideo(video) {
    checkVideoElement(video);
    video.addEventListener('loadeddata', () => checkVideoElement(video), {once: true});
    video.addEventListener('canplay', () => checkVideoElement(video), {once: true});
    video.addEventListener('playing', () => checkVideoElement(video), {once: true});
  }

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src'],
  });

  // Check existing videos
  document.querySelectorAll('video').forEach(watchVideo);
})();
