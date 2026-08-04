// JW Player page-level detection script (runs in MAIN world)
// Hooks into JW Player's API to extract video source URLs
// and monitors for new player instances.
(() => {
  const reportedUrls = new Set();

  // Setup URL change detection for SPAs
  let lastUrl = window.location.href;
  function checkForURLChange() {
    const currentUrl = window.location.href;
    if (currentUrl !== lastUrl) {
      console.log('FastStream Player Detect: URL changed, clearing reported URLs cache');
      reportedUrls.clear();
      lastUrl = currentUrl;
      // Rescan for players after navigation
      setTimeout(() => findAndWatchPlayers(), 100);
      setTimeout(() => findAndWatchPlayers(), 500);
    }
  }

  // Listen for navigation events
  window.addEventListener('popstate', checkForURLChange);
  window.addEventListener('hashchange', checkForURLChange);
  
  // Intercept pushState and replaceState
  const originalPushState = history.pushState;
  const originalReplaceState = history.replaceState;
  history.pushState = function(...args) {
    originalPushState.apply(this, args);
    checkForURLChange();
  };
  history.replaceState = function(...args) {
    originalReplaceState.apply(this, args);
    checkForURLChange();
  };

  function reportSource(url, ext) {
    if (!url || reportedUrls.has(url)) return;
    reportedUrls.add(url);
    window.postMessage({
      type: 'fs_jwplayer_source',
      url: url,
      ext: ext || '',
    }, '*');
  }

  /**
   * Extracts the extension from a URL.
   */
  function getExt(url) {
    try {
      const pathname = new URL(url).pathname;
      return pathname.split('.').pop().trim().toLowerCase();
    } catch (e) {
      return '';
    }
  }

  /**
   * Determines if a URL is a video/streaming source.
   */
  function isVideoURL(url) {
    if (!url || typeof url !== 'string') return false;
    if (url.startsWith('blob:') || url.startsWith('data:')) return false;
    const ext = getExt(url);
    const videoExts = ['mp4', 'm3u8', 'mpd', 'webm', 'ogg', 'm3u', 'ts', 'm4s'];
    if (videoExts.includes(ext)) return true;
    // Check URL patterns
    if (/\.(m3u8|mpd|mp4)(\?|#|$)/i.test(url)) return true;
    if (/\/(hls|dash|manifest|playlist)\//i.test(url)) return true;
    return false;
  }

  /**
   * Extracts source URLs from a JW Player instance.
   */
  function extractSourcesFromPlayer(player) {
    try {
      // Get playlist item
      const item = player.getPlaylistItem ? player.getPlaylistItem() : null;
      if (item) {
        // Direct file URL
        if (item.file && isVideoURL(item.file)) {
          reportSource(item.file, getExt(item.file));
        }
        // Sources array
        if (item.sources && Array.isArray(item.sources)) {
          for (const source of item.sources) {
            if (source.file && isVideoURL(source.file)) {
              reportSource(source.file, getExt(source.file));
            }
          }
        }
        // All sources (some JW Player versions)
        if (item.allSources && Array.isArray(item.allSources)) {
          for (const source of item.allSources) {
            if (source.file && isVideoURL(source.file)) {
              reportSource(source.file, getExt(source.file));
            }
          }
        }
      }

      // Try getPlaylist for full playlist
      const playlist = player.getPlaylist ? player.getPlaylist() : null;
      if (playlist && Array.isArray(playlist)) {
        for (const plItem of playlist) {
          if (plItem.file && isVideoURL(plItem.file)) {
            reportSource(plItem.file, getExt(plItem.file));
          }
          if (plItem.sources && Array.isArray(plItem.sources)) {
            for (const source of plItem.sources) {
              if (source.file && isVideoURL(source.file)) {
                reportSource(source.file, getExt(source.file));
              }
            }
          }
        }
      }

      // Try getConfig
      const config = player.getConfig ? player.getConfig() : null;
      if (config) {
        if (config.file && isVideoURL(config.file)) {
          reportSource(config.file, getExt(config.file));
        }
        if (config.sources && Array.isArray(config.sources)) {
          for (const source of config.sources) {
            if (source.file && isVideoURL(source.file)) {
              reportSource(source.file, getExt(source.file));
            }
          }
        }
        // Some configs have playlist
        if (config.playlist && Array.isArray(config.playlist)) {
          for (const plItem of config.playlist) {
            if (plItem.file && isVideoURL(plItem.file)) {
              reportSource(plItem.file, getExt(plItem.file));
            }
          }
        }
      }
    } catch (e) {
      // Silently handle errors — player API might not be fully loaded
    }
  }

  /**
   * Sets up event listeners on a JW Player instance.
   */
  function watchPlayer(player) {
    try {
      // Extract sources immediately
      extractSourcesFromPlayer(player);

      // Listen for relevant events
      const events = ['ready', 'playlistItem', 'play', 'firstFrame', 'meta', 'levels'];
      for (const event of events) {
        try {
          player.on(event, () => {
            extractSourcesFromPlayer(player);
          });
        } catch (e) {
          // Event might not exist in this JW Player version
        }
      }
    } catch (e) {
      // Player might not be ready yet
    }
  }

  /**
   * Finds and watches all JW Player instances on the page.
   */
  function findAndWatchPlayers() {
    // Method 1: Global jwplayer function
    if (typeof window.jwplayer === 'function') {
      // Try common player element IDs
      const commonIds = [
        'player', 'video-player', 'jwplayer', 'media-player',
        'videoPlayer', 'jw-player', 'content-player', 'main-player',
      ];

      for (const id of commonIds) {
        try {
          const p = window.jwplayer(id);
          if (p && typeof p.getState === 'function') {
            watchPlayer(p);
          }
        } catch (e) {}
      }

      // Try all elements with jw-related classes/IDs
      const jwElements = document.querySelectorAll(
          '[id*="jwplayer"], [id*="jw-"], [class*="jwplayer"], [class*="jw-video"], .jw-wrapper',
      );
      for (const el of jwElements) {
        try {
          const p = window.jwplayer(el.id || el);
          if (p && typeof p.getState === 'function') {
            watchPlayer(p);
          }
        } catch (e) {}
      }

      // Try with no arguments (default player)
      try {
        const p = window.jwplayer();
        if (p && typeof p.getState === 'function') {
          watchPlayer(p);
        }
      } catch (e) {}
    }

    // Method 2: Check for JW Player instances via DOM
    const jwContainers = document.querySelectorAll('.jwplayer, [id^="jwplayer_"]');
    for (const container of jwContainers) {
      if (typeof window.jwplayer === 'function') {
        try {
          const p = window.jwplayer(container.id || container);
          if (p && typeof p.getState === 'function') {
            watchPlayer(p);
          }
        } catch (e) {}
      }
    }

    // Method 3: Look for Video.js players
    if (typeof window.videojs === 'function') {
      try {
        const vjsPlayers = window.videojs.getAllPlayers ? window.videojs.getAllPlayers() : [];
        for (const vjsPlayer of vjsPlayers) {
          try {
            const src = vjsPlayer.currentSrc ? vjsPlayer.currentSrc() : null;
            if (src && isVideoURL(src)) {
              reportSource(src, getExt(src));
            }
            // Check tech sources
            const techSrc = vjsPlayer.currentSource ? vjsPlayer.currentSource() : null;
            if (techSrc && techSrc.src && isVideoURL(techSrc.src)) {
              reportSource(techSrc.src, getExt(techSrc.src));
            }
          } catch (e) {}
        }
      } catch (e) {}
    }

    // Method 4: Look for Flowplayer
    if (typeof window.flowplayer === 'function') {
      try {
        const fpInstances = document.querySelectorAll('.flowplayer, .is-flowplayer');
        for (const el of fpInstances) {
          try {
            const fp = window.flowplayer(el);
            if (fp && fp.video && fp.video.src && isVideoURL(fp.video.src)) {
              reportSource(fp.video.src, getExt(fp.video.src));
            }
          } catch (e) {}
        }
      } catch (e) {}
    }

    // Method 5: Look for Clappr player
    if (window.Clappr && window.Clappr.instances) {
      try {
        for (const instance of window.Clappr.instances) {
          const src = instance.options ? instance.options.source : null;
          if (src && isVideoURL(src)) {
            reportSource(src, getExt(src));
          }
        }
      } catch (e) {}
    }

    // Method 6: Look for Plyr
    const plyrElements = document.querySelectorAll('.plyr, [data-plyr-provider]');
    for (const el of plyrElements) {
      try {
        if (el.plyr && el.plyr.source) {
          const src = typeof el.plyr.source === 'string' ? el.plyr.source : null;
          if (src && isVideoURL(src)) {
            reportSource(src, getExt(src));
          }
        }
      } catch (e) {}
    }
  }

  // Hook jwplayer.setup to catch players being initialized
  function hookJWPlayerSetup() {
    if (typeof window.jwplayer !== 'function') return false;

    const originalJWPlayer = window.jwplayer;
    window.jwplayer = function(...args) {
      const instance = originalJWPlayer.apply(this, args);
      if (instance && typeof instance.setup === 'function') {
        const originalSetup = instance.setup.bind(instance);
        instance.setup = function(config) {
          const result = originalSetup(config);
          // Extract from config directly
          if (config) {
            if (config.file && isVideoURL(config.file)) {
              reportSource(config.file, getExt(config.file));
            }
            if (config.sources && Array.isArray(config.sources)) {
              for (const s of config.sources) {
                if (s.file && isVideoURL(s.file)) {
                  reportSource(s.file, getExt(s.file));
                }
              }
            }
            if (config.playlist && Array.isArray(config.playlist)) {
              for (const item of config.playlist) {
                if (item.file && isVideoURL(item.file)) {
                  reportSource(item.file, getExt(item.file));
                }
                if (item.sources && Array.isArray(item.sources)) {
                  for (const s of item.sources) {
                    if (s.file && isVideoURL(s.file)) {
                      reportSource(s.file, getExt(s.file));
                    }
                  }
                }
              }
            }
          }
          // Also watch the player for events
          setTimeout(() => watchPlayer(instance), 500);
          return result;
        };
      }
      return instance;
    };
    // Copy properties from original
    for (const key of Object.keys(originalJWPlayer)) {
      try {
        window.jwplayer[key] = originalJWPlayer[key];
      } catch (e) {}
    }
    window.jwplayer.prototype = originalJWPlayer.prototype;
    return true;
  }

  // Try hooking immediately and also poll for late-loading players
  hookJWPlayerSetup();

  // Scan on DOMContentLoaded
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      hookJWPlayerSetup();
      findAndWatchPlayers();
    });
  } else {
    findAndWatchPlayers();
  }

  // Re-scan after page load (players may init late)
  window.addEventListener('load', () => {
    setTimeout(() => {
      hookJWPlayerSetup();
      findAndWatchPlayers();
    }, 1000);
    setTimeout(() => findAndWatchPlayers(), 3000);
    setTimeout(() => findAndWatchPlayers(), 6000);
  });

  // Watch for new script tags loading JW Player
  const scriptObserver = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.tagName === 'SCRIPT') {
          const src = node.src || '';
          if (/jwplayer|jw-player|jwpsrv|jwplatform|videojs|video\.js|flowplayer|clappr|plyr/i.test(src)) {
            // Player script just loaded, re-scan after a delay
            setTimeout(() => {
              hookJWPlayerSetup();
              findAndWatchPlayers();
            }, 1500);
          }
        }
      }
    }
  });
  scriptObserver.observe(document.documentElement, {childList: true, subtree: true});
})();
