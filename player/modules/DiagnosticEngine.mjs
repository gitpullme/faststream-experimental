import {PlayerModes} from '../enums/PlayerModes.mjs';
import {DownloadStatus} from '../enums/DownloadStatus.mjs';
import {EnvUtils} from '../utils/EnvUtils.mjs';
import {MessageTypes} from '../enums/MessageTypes.mjs';

/**
 * Advanced diagnostic engine that analyzes playback failures and provides detailed insights
 */
export class DiagnosticEngine {
  constructor(client) {
    this.client = client;
    this.diagnosticHistory = [];
    this.networkCaptures = [];
    this.playerLogs = [];
    this.mediaErrors = [];
    this.maxHistorySize = 100;
    this.startTime = Date.now();
    this.enabled = client?.options?.diagnosticsEnabled !== false;
    
    // Save original functions
    this.originalLog = console.log;
    this.originalWarn = console.warn;
    this.originalError = console.error;
    this.originalFetch = window.fetch;
    this.originalOpen = XMLHttpRequest.prototype.open;
    this.originalSend = XMLHttpRequest.prototype.send;
    
    // Start buffering player tab console logs
    this.startPlayerConsoleLogging();
    
    // Start monitoring
    this.setupMonitoring();
  }

  setEnabled(enabled) {
    this.enabled = !!enabled;
    if (!this.enabled) {
      this.clearData();
    }
  }

  clearData() {
    this.diagnosticHistory = [];
    this.networkCaptures = [];
    this.playerLogs = [];
    this.mediaErrors = [];
  }

  startPlayerConsoleLogging() {
    const self = this;
    const originalLog = console.log;
    const originalWarn = console.warn;
    const originalError = console.error;
    
    const formatLog = (level, args) => {
      return `[${new Date().toISOString()}] [${level}] ${args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')}`;
    };

    console.log = function(...args) {
      if (self.enabled) {
        self.playerLogs.push(formatLog('LOG', args));
        if (self.playerLogs.length > 100) self.playerLogs.shift();
      }
      originalLog.apply(console, args);
    };

    console.warn = function(...args) {
      if (self.enabled) {
        self.playerLogs.push(formatLog('WARN', args));
        if (self.playerLogs.length > 100) self.playerLogs.shift();
      }
      originalWarn.apply(console, args);
    };

    console.error = function(...args) {
      if (self.enabled) {
        self.playerLogs.push(formatLog('ERROR', args));
        if (self.playerLogs.length > 100) self.playerLogs.shift();
      }
      originalError.apply(console, args);
    };
  }

  setupMonitoring() {
    // Monitor network errors
    this.monitorNetwork();
    
    // Monitor media errors
    this.monitorMediaElements();
    
    // Monitor performance
    this.monitorPerformance();
  }

  monitorNetwork() {
    const self = this;
    const trimCaptures = () => {
      if (self.networkCaptures.length > 50) {
        self.networkCaptures.shift();
      }
    };

    // 1. Capture Fetch errors
    const originalFetch = window.fetch;
    window.fetch = async function(...args) {
      if (!self.enabled) {
        return originalFetch.apply(window, args);
      }

      const startTime = performance.now();
      
      // Robust extraction of URL and method
      const requestArg = args[0];
      const initArg = args[1];
      let url = '';
      let method = 'GET';
      
      if (typeof requestArg === 'string') {
        url = requestArg;
        method = initArg?.method || 'GET';
      } else if (requestArg && typeof requestArg === 'object') {
        url = requestArg.url || '';
        method = initArg?.method || requestArg.method || 'GET';
      } else {
        url = String(requestArg || '');
      }

      try {
        const response = await originalFetch.apply(window, args);
        const endTime = performance.now();
        
        self.networkCaptures.push({
          url: url,
          method: method,
          status: response.status,
          ok: response.ok,
          duration: endTime - startTime,
          timestamp: Date.now(),
          type: 'fetch'
        });
        
        trimCaptures();
        return response;
      } catch (error) {
        const endTime = performance.now();
        self.networkCaptures.push({
          url: url,
          method: method,
          status: 0,
          ok: false,
          error: error.message,
          duration: endTime - startTime,
          timestamp: Date.now(),
          type: 'fetch'
        });
        
        trimCaptures();
        throw error;
      }
    };

    // 2. Capture XHR errors
    try {
      const originalOpen = XMLHttpRequest.prototype.open;
      const originalSend = XMLHttpRequest.prototype.send;
      
      XMLHttpRequest.prototype.open = function(method, url, ...rest) {
        this._url = url;
        this._method = method;
        this._startTime = performance.now();
        return originalOpen.apply(this, [method, url, ...rest]);
      };
      
      XMLHttpRequest.prototype.send = function(...args) {
        const xhrInstance = this;
        
        const logRequest = (status, ok, errorText) => {
          if (!self.enabled) return;
          const endTime = performance.now();
          const duration = xhrInstance._startTime ? (endTime - xhrInstance._startTime) : 0;
          
          self.networkCaptures.push({
            url: xhrInstance._url || 'unknown',
            method: xhrInstance._method || 'GET',
            status: status,
            ok: ok,
            error: errorText,
            duration: duration,
            timestamp: Date.now(),
            type: 'xhr'
          });
          
          trimCaptures();
        };

        xhrInstance.addEventListener('load', function() {
          const ok = xhrInstance.status >= 200 && xhrInstance.status < 300;
          logRequest(xhrInstance.status, ok, ok ? undefined : `HTTP Status ${xhrInstance.status}`);
        });
        
        xhrInstance.addEventListener('error', function() {
          logRequest(xhrInstance.status || 0, false, 'Network Error');
        });
        
        xhrInstance.addEventListener('timeout', function() {
          logRequest(0, false, 'Timeout');
        });
        
        xhrInstance.addEventListener('abort', function() {
          logRequest(0, false, 'Aborted');
        });
        
        return originalSend.apply(this, args);
      };
    } catch (xhrErr) {
      console.error('[DiagnosticEngine] Failed to intercept XMLHttpRequest:', xhrErr);
    }
  }

  monitorMediaElements() {
    // Will be attached to video elements dynamically
    this.mediaErrors = [];
  }

  monitorPerformance() {
    // Monitor key performance metrics
    this.performanceData = {
      memoryUsage: null,
      cpuThrottling: false,
      networkSpeed: null
    };
  }

  attachToMediaElement(videoElement) {
    if (!videoElement || videoElement.diagnosticAttached || !this.enabled) return;
    
    const errorHandler = (e) => {
      if (!this.enabled) return;
      const error = videoElement.error;
      if (error) {
        this.mediaErrors.push({
          code: error.code,
          message: error.message,
          timestamp: Date.now(),
          readyState: videoElement.readyState,
          networkState: videoElement.networkState,
          currentSrc: videoElement.currentSrc
        });
      }
    };
    
    videoElement.addEventListener('error', errorHandler);
    videoElement.diagnosticAttached = true;
  }

  /**
   * Runs comprehensive diagnostics
   */
  async runDiagnostics() {
    if (!this.enabled) {
      return {
        timestamp: Date.now(),
        sessionDuration: Date.now() - this.startTime,
        disabled: true,
        errors: [{ section: 'general', error: 'Diagnostics are disabled in settings.' }],
        environment: { error: 'Diagnostics disabled' },
        capabilities: { error: 'Diagnostics disabled' },
        playerState: { error: 'Diagnostics disabled' },
        network: { captures: [] },
        fragments: null,
        mediaErrors: [],
        performance: null,
        codecs: null,
        backgroundDiagnostics: null,
        playerLogs: []
      };
    }
    const diagnostics = {
      timestamp: Date.now(),
      sessionDuration: Date.now() - this.startTime,
      errors: [], // Track any errors during diagnosis
      
      // Browser & Environment
      environment: null,
      
      // Media Capabilities
      capabilities: null,
      
      // Current State
      playerState: null,
      
      // Network Analysis
      network: null,
      
      // Fragment Analysis
      fragments: null,
      
      // Media Errors
      mediaErrors: null,
      
      // Performance
      performance: null,
      
      // Codec Support
      codecs: null,
      
      // Playback block observations
      observations: [],

      // Service worker and page logs
      backgroundDiagnostics: null,
      playerLogs: [],
      
      // Recommendations
      recommendations: []
    };
    
    // Run each diagnostic section with error handling
    try {
      diagnostics.environment = this.diagnoseEnvironment();
    } catch (error) {
      console.error('[DiagnosticEngine] Environment error:', error);
      diagnostics.errors.push({ section: 'environment', error: error.message });
      diagnostics.environment = { error: error.message };
    }
    
    try {
      diagnostics.capabilities = await this.diagnoseCapabilities();
    } catch (error) {
      console.error('[DiagnosticEngine] Capabilities error:', error);
      diagnostics.errors.push({ section: 'capabilities', error: error.message });
      diagnostics.capabilities = { error: error.message };
    }
    
    try {
      diagnostics.playerState = this.diagnosePlayerState();
    } catch (error) {
      console.error('[DiagnosticEngine] Player state error:', error);
      diagnostics.errors.push({ section: 'playerState', error: error.message });
      diagnostics.playerState = { error: error.message };
    }
    
    try {
      diagnostics.network = this.diagnoseNetwork();
    } catch (error) {
      console.error('[DiagnosticEngine] Network error:', error);
      diagnostics.errors.push({ section: 'network', error: error.message });
      diagnostics.network = { error: error.message };
    }
    
    try {
      diagnostics.fragments = this.diagnoseFragments();
    } catch (error) {
      console.error('[DiagnosticEngine] Fragments error:', error);
      diagnostics.errors.push({ section: 'fragments', error: error.message });
      diagnostics.fragments = { error: error.message };
    }
    
    try {
      diagnostics.mediaErrors = this.diagnoseMediaErrors();
    } catch (error) {
      console.error('[DiagnosticEngine] Media errors error:', error);
      diagnostics.errors.push({ section: 'mediaErrors', error: error.message });
      diagnostics.mediaErrors = { error: error.message };
    }
    
    try {
      diagnostics.performance = await this.diagnosePerformance();
    } catch (error) {
      console.error('[DiagnosticEngine] Performance error:', error);
      diagnostics.errors.push({ section: 'performance', error: error.message });
      diagnostics.performance = { error: error.message };
    }
    
    try {
      diagnostics.codecs = this.diagnoseCodecs();
    } catch (error) {
      console.error('[DiagnosticEngine] Codecs error:', error);
      diagnostics.errors.push({ section: 'codecs', error: error.message });
      diagnostics.codecs = { error: error.message };
    }
    
    // Generate intelligent recommendations
    try {
      diagnostics.recommendations = this.generateRecommendations(diagnostics);
    } catch (error) {
      console.error('[DiagnosticEngine] Recommendations error:', error);
      diagnostics.errors.push({ section: 'recommendations', error: error.message });
      diagnostics.recommendations = [{
        severity: 'critical',
        category: 'Diagnostic Error',
        issue: 'Failed to generate recommendations',
        impact: error.message,
        solution: 'Check browser console for details'
      }];
    }

    // Fetch Background Service Worker Diagnostics (Rules & service worker logs)
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      try {
        diagnostics.backgroundDiagnostics = await new Promise((resolve) => {
          chrome.runtime.sendMessage({ type: MessageTypes.GET_BACKGROUND_DIAGNOSTICS }, (res) => {
            const err = chrome.runtime.lastError;
            if (err) {
              resolve({ error: err.message });
            } else {
              resolve(res);
            }
          });
        });
      } catch (e) {
        diagnostics.backgroundDiagnostics = { error: e.message };
      }
    } else {
      diagnostics.backgroundDiagnostics = { error: 'chrome.runtime messaging not available' };
    }
    
    // Save buffered player logs
    diagnostics.playerLogs = [...this.playerLogs];

    // Generate observations (deep playback block analysis)
    try {
      diagnostics.observations = this.generateObservations(diagnostics);
    } catch (error) {
      console.error('[DiagnosticEngine] Observations error:', error);
      diagnostics.errors.push({ section: 'observations', error: error.message });
      diagnostics.observations = [];
    }
    
    return diagnostics;
  }

  diagnoseEnvironment() {
    const nav = navigator;
    const safeGet = (fn, fallback = 'unknown') => {
      try {
        const result = fn();
        return result !== undefined && result !== null ? result : fallback;
      } catch (e) {
        console.warn('DiagnosticEngine: Error in diagnoseEnvironment', e);
        return fallback;
      }
    };
    
    return {
      userAgent: safeGet(() => nav.userAgent, 'unknown'),
      platform: safeGet(() => nav.platform, 'unknown'),
      browser: safeGet(() => EnvUtils.getBrowserName?.(), 'unknown'),
      browserVersion: safeGet(() => EnvUtils.getBrowserVersion?.(), 'unknown'),
      isExtension: safeGet(() => EnvUtils.isExtension?.(), false),
      isIncognito: safeGet(() => EnvUtils.isIncognito?.(), false),
      isChrome: safeGet(() => EnvUtils.isChrome?.(), false),
      isFirefox: safeGet(() => EnvUtils.isFirefox?.(), false),
      isSafari: safeGet(() => EnvUtils.isSafari?.(), false),
      isMobile: safeGet(() => EnvUtils.isMobile?.(), false),
      language: safeGet(() => nav.language, 'unknown'),
      languages: safeGet(() => Array.from(nav.languages || []), []),
      cookiesEnabled: safeGet(() => nav.cookieEnabled, false),
      doNotTrack: safeGet(() => nav.doNotTrack, 'unknown'),
      hardwareConcurrency: safeGet(() => nav.hardwareConcurrency, 0),
      deviceMemory: safeGet(() => nav.deviceMemory, 'unknown'),
      connection: nav.connection ? {
        effectiveType: safeGet(() => nav.connection.effectiveType, 'unknown'),
        downlink: safeGet(() => nav.connection.downlink, 0),
        rtt: safeGet(() => nav.connection.rtt, 0),
        saveData: safeGet(() => nav.connection.saveData, false)
      } : null
    };
  }

  async diagnoseCapabilities() {
    const caps = {
      mse: 'MediaSource' in window,
      eme: 'requestMediaKeySystemAccess' in navigator,
      webAudio: 'AudioContext' in window || 'webkitAudioContext' in window,
      webWorkers: 'Worker' in window,
      serviceWorkers: 'serviceWorker' in navigator,
      webGL: this.checkWebGL(),
      webGL2: this.checkWebGL2(),
      indexedDB: 'indexedDB' in window,
      localStorage: this.checkLocalStorage(),
      sessionStorage: this.checkSessionStorage(),
      streams: 'ReadableStream' in window,
      autoplayAllowed: await this.checkAutoplaySupport()
    };
    
    return caps;
  }

  checkWebGL() {
    try {
      const canvas = document.createElement('canvas');
      return !!(canvas.getContext('webgl') || canvas.getContext('experimental-webgl'));
    } catch (e) {
      return false;
    }
  }

  checkWebGL2() {
    try {
      const canvas = document.createElement('canvas');
      return !!canvas.getContext('webgl2');
    } catch (e) {
      return false;
    }
  }

  checkLocalStorage() {
    try {
      localStorage.setItem('__test__', 'test');
      localStorage.removeItem('__test__');
      return true;
    } catch (e) {
      return false;
    }
  }

  checkSessionStorage() {
    try {
      sessionStorage.setItem('__test__', 'test');
      sessionStorage.removeItem('__test__');
      return true;
    } catch (e) {
      return false;
    }
  }

  async checkAutoplaySupport() {
    try {
      const video = document.createElement('video');
      video.muted = true;
      video.src = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAAIZnJlZQAAAu1tZGF0AAACrQYF//+p3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE1NSByMjkwMSA3ZDBlYzAyIC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAxOCAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTEgcmVmPTMgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MzoweDExMyBtZT1oZXggc3VibWU9NyBwc3k9MSBwc3lfcmQ9MS4wMDowLjAwIG1peGVkX3JlZj0xIG1lX3JhbmdlPTE2IGNocm9tYV9tZT0xIHRyZWxsaXM9MSA4eDhkY3Q9MSBjcW09MCBkZWFkem9uZT0yMSwxMSBmYXN0X3Bza2lwPTEgY2hyb21hX3FwX29mZnNldD0tMiB0aHJlYWRzPTEgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0zIGJfcHlyYW1pZD0yIGJfYWRhcHQ9MSBiX2JpYXM9MCBkaXJlY3Q9MSB3ZWlnaHRiPTEgb3Blbl9nb3A9MCB3ZWlnaHRwPTIga2V5aW50PTI1MCBrZXlpbnRfbWluPTI1IHNjZW5lY3V0PTQwIGludHJhX3JlZnJlc2g9MCByY19sb29rYWhlYWQ9NDAgcmM9Y3JmIG1idHJlZT0xIGNyZj0yMy4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz0xLjQwIGFxPTE6MS4wMACAAAAA';
      const playPromise = video.play();
      if (playPromise) {
        await playPromise;
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }

  diagnosePlayerState() {
    try {
      const player = this.client?.player;
      const state = this.client?.state;
      
      if (!player) {
        return {
          hasPlayer: false,
          error: 'No player instance found'
        };
      }
      
      const video = player.getVideo ? player.getVideo() : null;
      const source = this.client?.source;
      let videoElementData = null;

      if (video) {
        try {
          videoElementData = {
            readyState: video.readyState || 0,
            readyStateString: this.getReadyStateString(video.readyState || 0),
            networkState: video.networkState || 0,
            networkStateString: this.getNetworkStateString(video.networkState || 0),
            currentTime: video.currentTime || 0,
            duration: video.duration || 0,
            paused: video.paused !== false,
            ended: video.ended === true,
            seeking: video.seeking === true,
            buffered: this.getBufferedRanges(video.buffered),
            played: this.getBufferedRanges(video.played),
            seekable: this.getBufferedRanges(video.seekable),
            videoWidth: video.videoWidth || 0,
            videoHeight: video.videoHeight || 0,
            playbackRate: video.playbackRate || 1,
            volume: video.volume !== undefined ? video.volume : 1,
            muted: video.muted === true,
            error: video.error ? {
              code: video.error.code,
              message: video.error.message
            } : null
          };
        } catch (videoError) {
          console.warn('[DiagnosticEngine] Error getting video element state:', videoError);
          videoElementData = {
            error: `Failed to read video properties: ${videoError.message}`
          };
        }
      }
      
      return {
        hasPlayer: true,
        sourceInfo: source ? {
          url: source.url || 'unknown',
          mode: source.mode || 'unknown',
          modeString: this.getPlayerModeString(source.mode),
          headers: source.headers ? Object.keys(source.headers).length : 0
        } : null,
        videoElement: videoElementData,
        clientState: state ? {
          playing: state.playing === true,
          buffering: state.buffering === true,
          currentTime: state.currentTime || 0,
          volume: state.volume !== undefined ? state.volume : 1,
          muted: state.muted === true,
          playbackRate: state.playbackRate || 1,
          hasUserInteracted: state.hasUserInteracted === true,
          fullscreen: state.fullscreen === true,
          miniplayer: state.miniplayer === true
        } : null,
        levels: this.diagnoseLevels(),
        downloadManager: this.client?.downloadManager ? {
          activeDownloads: this.client.downloadManager.activeDownloaders?.length || 0,
          maxDownloaders: this.client.options?.maximumDownloaders || 0,
          queueSize: this.client.downloadManager.queue?.length || 0
        } : null
      };
    } catch (error) {
      console.error('[DiagnosticEngine] Error in diagnosePlayerState:', error);
      return {
        hasPlayer: false,
        error: `Failed to diagnose player state: ${error.message}`
      };
    }
  }

  getPlayerModeString(mode) {
    const modes = {
      [PlayerModes.DIRECT]: 'Direct',
      [PlayerModes.ACCELERATED_MP4]: 'Accelerated MP4',
      [PlayerModes.ACCELERATED_HLS]: 'Accelerated HLS',
      [PlayerModes.ACCELERATED_DASH]: 'Accelerated DASH',
      [PlayerModes.ACCELERATED_YT]: 'Accelerated YouTube'
    };
    return modes[mode] || `Unknown (${mode})`;
  }

  getReadyStateString(state) {
    const states = ['HAVE_NOTHING', 'HAVE_METADATA', 'HAVE_CURRENT_DATA', 'HAVE_FUTURE_DATA', 'HAVE_ENOUGH_DATA'];
    return states[state] || `Unknown (${state})`;
  }

  getNetworkStateString(state) {
    const states = ['NETWORK_EMPTY', 'NETWORK_IDLE', 'NETWORK_LOADING', 'NETWORK_NO_SOURCE'];
    return states[state] || `Unknown (${state})`;
  }

  getBufferedRanges(ranges) {
    const result = [];
    if (ranges) {
      try {
        for (let i = 0; i < ranges.length; i++) {
          result.push({
            start: ranges.start(i),
            end: ranges.end(i)
          });
        }
      } catch (e) {
        console.warn('[DiagnosticEngine] Error reading ranges:', e);
      }
    }
    return result;
  }

  diagnoseLevels() {
    try {
      const videoLevels = this.client.getVideoLevels();
      const audioLevels = this.client.getAudioLevels();
      const currentVideoID = this.client.getCurrentVideoLevelID();
      const currentAudioID = this.client.getCurrentAudioLevelID();
      
      return {
        video: videoLevels instanceof Map ? {
          count: videoLevels.size,
          currentID: currentVideoID,
          levels: Array.from(videoLevels.values()).map(l => ({
            id: l?.id,
            width: l?.width,
            height: l?.height,
            bitrate: l?.bitrate,
            fps: l?.fps,
            codec: l?.videoCodec,
            language: l?.language
          }))
        } : null,
        audio: audioLevels instanceof Map ? {
          count: audioLevels.size,
          currentID: currentAudioID,
          levels: Array.from(audioLevels.values()).map(l => ({
            id: l?.id,
            bitrate: l?.bitrate,
            codec: l?.audioCodec,
            language: l?.language,
            channels: l?.audioChannels
          }))
        } : null
      };
    } catch (e) {
      console.warn('[DiagnosticEngine] Error in diagnoseLevels:', e);
      return { video: null, audio: null };
    }
  }

  diagnoseNetwork() {
    const recent = this.networkCaptures.slice(-20);
    const failed = recent.filter(r => !r.ok || r.error);
    const timeouts = failed.filter(r => typeof r.error === 'string' && r.error.toLowerCase().includes('timeout'));
    
    const isCrossOrigin = (url) => {
      try {
        const target = new URL(url, window.location.href);
        return target.origin !== window.location.origin;
      } catch (e) {
        return false;
      }
    };

    const cors = failed.filter(r => {
      const isCorsMsg = typeof r.error === 'string' && r.error.toLowerCase().includes('cors');
      // If a cross-origin request has status 0 or generic network error, it's highly likely a CORS or connection issue
      const isPotentialCors = (r.status === 0 || (typeof r.error === 'string' && r.error.toLowerCase().includes('error'))) && isCrossOrigin(r.url);
      return isCorsMsg || isPotentialCors;
    });
    
    const avgDuration = recent.length > 0 ? 
      recent.reduce((sum, r) => sum + r.duration, 0) / recent.length : 0;
    
    return {
      recentRequests: recent.length,
      failedRequests: failed.length,
      timeoutErrors: timeouts.length,
      corsErrors: cors.length,
      avgRequestDuration: avgDuration,
      requests: recent.map(r => ({
        url: this.truncateUrl(r.url),
        method: r.method,
        status: r.status,
        duration: Math.round(r.duration),
        timestamp: r.timestamp,
        error: r.error
      }))
    };
  }

  truncateUrl(url, maxLength = 80) {
    if (typeof url !== 'string') return String(url);
    if (url.length <= maxLength) return url;
    return url.substring(0, maxLength - 3) + '...';
  }

  diagnoseFragments() {
    try {
      const fragmentsStore = this.client.fragmentsStore;
      const mode = this.client?.source?.mode;
      const isFragmented = mode === PlayerModes.ACCELERATED_HLS || mode === PlayerModes.ACCELERATED_DASH;
      
      if (!fragmentsStore || !isFragmented) {
        return { available: false };
      }
      
      const stats = {
        available: true,
        levels: {},
        totals: {
          total: 0,
          complete: 0,
          failed: 0,
          downloading: 0,
          waiting: 0,
          aborted: 0
        }
      };
      
      for (const levelID in fragmentsStore) {
        if (Object.hasOwn(fragmentsStore, levelID)) {
          const fragments = fragmentsStore[levelID];
          if (!Array.isArray(fragments)) continue;
          
          const levelStats = {
            total: 0,
            complete: 0,
            failed: 0,
            downloading: 0,
            waiting: 0,
            aborted: 0,
            totalSize: 0,
            failedFragments: []
          };
          
          fragments.forEach((frag, index) => {
            if (!frag) return;
            
            stats.totals.total++;
            levelStats.total++;
            
            switch (frag.status) {
              case DownloadStatus.DOWNLOAD_COMPLETE:
                stats.totals.complete++;
                levelStats.complete++;
                if (frag.dataSize) levelStats.totalSize += frag.dataSize;
                break;
              case DownloadStatus.DOWNLOAD_FAILED:
                stats.totals.failed++;
                levelStats.failed++;
                levelStats.failedFragments.push({
                  index: index,
                  sn: frag.sn,
                  start: frag.start,
                  end: frag.end,
                  url: this.truncateUrl(frag.url),
                  failureLog: frag.failureLog || []
                });
                break;
              case DownloadStatus.DOWNLOADING:
                stats.totals.downloading++;
                levelStats.downloading++;
                break;
              case DownloadStatus.WAITING:
                stats.totals.waiting++;
                levelStats.waiting++;
                break;
              case DownloadStatus.DOWNLOAD_ABORTED:
                stats.totals.aborted++;
                levelStats.aborted++;
                break;
            }
          });
          
          stats.levels[levelID] = levelStats;
        }
      }
      
      return stats;
    } catch (e) {
      console.warn('[DiagnosticEngine] Error in diagnoseFragments:', e);
      return { available: false, error: e.message };
    }
  }

  diagnoseMediaErrors() {
    return {
      count: this.mediaErrors.length,
      errors: this.mediaErrors.slice(-10).map(err => ({
        code: err.code,
        codeString: this.getMediaErrorString(err.code),
        message: err.message,
        timestamp: err.timestamp,
        readyState: err.readyState,
        networkState: err.networkState,
        src: this.truncateUrl(err.currentSrc)
      }))
    };
  }

  getMediaErrorString(code) {
    const errors = {
      1: 'MEDIA_ERR_ABORTED',
      2: 'MEDIA_ERR_NETWORK',
      3: 'MEDIA_ERR_DECODE',
      4: 'MEDIA_ERR_SRC_NOT_SUPPORTED'
    };
    return errors[code] || `Unknown (${code})`;
  }

  async diagnosePerformance() {
    const perf = performance;
    const memory = performance.memory;
    
    return {
      memory: memory ? {
        usedJSHeapSize: memory.usedJSHeapSize,
        totalJSHeapSize: memory.totalJSHeapSize,
        jsHeapSizeLimit: memory.jsHeapSizeLimit,
        usagePercentage: ((memory.usedJSHeapSize / memory.jsHeapSizeLimit) * 100).toFixed(2)
      } : null,
      timing: perf.timing ? {
        domContentLoaded: perf.timing.domContentLoadedEventEnd - perf.timing.navigationStart,
        loadComplete: perf.timing.loadEventEnd - perf.timing.navigationStart
      } : null,
      entries: perf.getEntries ? {
        resources: perf.getEntriesByType('resource').length,
        marks: perf.getEntriesByType('mark').length,
        measures: perf.getEntriesByType('measure').length
      } : null
    };
  }

  diagnoseCodecs() {
    const video = document.createElement('video');
    const audio = document.createElement('audio');
    
    const videoCodecs = [
      'video/mp4; codecs="avc1.42E01E"', // H.264 Baseline
      'video/mp4; codecs="avc1.4D401E"', // H.264 Main
      'video/mp4; codecs="avc1.64001E"', // H.264 High
      'video/webm; codecs="vp8"',
      'video/webm; codecs="vp9"',
      'video/webm; codecs="av01.0.05M.08"', // AV1
      'video/mp4; codecs="hev1.1.6.L93.B0"', // HEVC/H.265
    ];
    
    const audioCodecs = [
      'audio/mpeg', // MP3
      'audio/mp4; codecs="mp4a.40.2"', // AAC
      'audio/webm; codecs="opus"',
      'audio/webm; codecs="vorbis"',
      'audio/ogg; codecs="vorbis"',
      'audio/wav; codecs="1"',
      'audio/flac',
    ];
    
    const results = {
      video: {},
      audio: {}
    };
    
    videoCodecs.forEach(codec => {
      const support = video.canPlayType(codec);
      results.video[codec] = support || 'no';
    });
    
    audioCodecs.forEach(codec => {
      const support = audio.canPlayType(codec);
      results.audio[codec] = support || 'no';
    });
    
    return results;
  }

  generateRecommendations(diagnostics) {
    const recommendations = [];
    
    // Check incognito mode
    if (diagnostics.environment && !diagnostics.environment.error && diagnostics.environment.isIncognito) {
      recommendations.push({
        severity: 'warning',
        category: 'Environment',
        issue: 'Running in Incognito/Private mode',
        impact: 'Limited storage space may cause buffering issues',
        solution: 'Use normal browsing mode for better performance and storage capacity'
      });
    }
    
    // Check MSE support
    if (diagnostics.capabilities && !diagnostics.capabilities.error && !diagnostics.capabilities.mse) {
      recommendations.push({
        severity: 'critical',
        category: 'Capabilities',
        issue: 'Media Source Extensions not supported',
        impact: 'Cannot play HLS/DASH streams',
        solution: 'Update your browser to the latest version'
      });
    }
    
    // Check failed fragments
    if (diagnostics.fragments && !diagnostics.fragments.error && diagnostics.fragments.available && diagnostics.fragments.totals.failed > 0) {
      const failureRate = (diagnostics.fragments.totals.failed / diagnostics.fragments.totals.total * 100).toFixed(1);
      recommendations.push({
        severity: failureRate > 10 ? 'critical' : 'warning',
        category: 'Network',
        issue: `${diagnostics.fragments.totals.failed} fragments failed to download (${failureRate}% failure rate)`,
        impact: 'Playback will stall or fail at these positions',
        solution: 'Check network connection, try refreshing the page, or contact site administrator'
      });
    }
    
    // Check network errors
    if (diagnostics.network && !diagnostics.network.error && diagnostics.network.failedRequests > 5) {
      recommendations.push({
        severity: 'critical',
        category: 'Network',
        issue: `${diagnostics.network.failedRequests} recent network requests failed`,
        impact: 'Unable to load video data',
        solution: 'Check internet connection and firewall settings'
      });
    }
    
    // Check CORS errors
    if (diagnostics.network && !diagnostics.network.error && diagnostics.network.corsErrors > 0) {
      recommendations.push({
        severity: 'critical',
        category: 'Network',
        issue: `${diagnostics.network.corsErrors} CORS errors detected`,
        impact: 'Browser security blocks cross-origin requests',
        solution: 'Video server needs to send proper CORS headers'
      });
    }
    
    // Check memory usage
    if (diagnostics.performance && !diagnostics.performance.error && diagnostics.performance.memory && diagnostics.performance.memory.usagePercentage > 80) {
      recommendations.push({
        severity: 'warning',
        category: 'Performance',
        issue: `High memory usage: ${diagnostics.performance.memory.usagePercentage}%`,
        impact: 'May cause browser slowdown or crashes',
        solution: 'Close other tabs, reduce buffer settings, or restart browser'
      });
    }
    
    // Check video element errors
    if (diagnostics.playerState && !diagnostics.playerState.error && diagnostics.playerState.videoElement?.error) {
      const error = diagnostics.playerState.videoElement.error;
      recommendations.push({
        severity: 'critical',
        category: 'Media',
        issue: `Video element error: ${this.getMediaErrorString(error.code)}`,
        impact: 'Video cannot play',
        solution: this.getSolutionForMediaError(error.code)
      });
    }
    
    // Check media errors history
    if (diagnostics.mediaErrors && !diagnostics.mediaErrors.error && diagnostics.mediaErrors.count > 0) {
      recommendations.push({
        severity: 'warning',
        category: 'Media',
        issue: `${diagnostics.mediaErrors.count} media errors recorded`,
        impact: 'Playback instability',
        solution: 'Check console for detailed error messages'
      });
    }
    
    // Check readyState
    if (diagnostics.playerState && !diagnostics.playerState.error && diagnostics.playerState.videoElement && diagnostics.playerState.videoElement.readyState === 0) {
      recommendations.push({
        severity: 'critical',
        category: 'Media',
        issue: 'Video element has no data (HAVE_NOTHING)',
        impact: 'No video loaded',
        solution: 'Source URL may be invalid or blocked'
      });
    }
    
    // Check autoplay support
    if (diagnostics.capabilities && !diagnostics.capabilities.error && diagnostics.capabilities.autoplayAllowed === false) {
      recommendations.push({
        severity: 'info',
        category: 'Browser Policy',
        issue: 'Autoplay blocked by browser',
        impact: 'Video requires user interaction to play',
        solution: 'Click play button to start video'
      });
    }
    
    // Check connection speed
    if (diagnostics.environment && !diagnostics.environment.error && diagnostics.environment.connection && diagnostics.environment.connection.effectiveType === 'slow-2g') {
      recommendations.push({
        severity: 'warning',
        category: 'Network',
        issue: 'Very slow network detected',
        impact: 'Video may buffer frequently',
        solution: 'Consider switching to lower quality or waiting for better connection'
      });
    }
    
    // Check no player
    if (diagnostics.playerState && !diagnostics.playerState.error && !diagnostics.playerState.hasPlayer) {
      recommendations.push({
        severity: 'critical',
        category: 'Player',
        issue: 'No player instance found',
        impact: 'Cannot play video',
        solution: 'Refresh the page or check console for initialization errors'
      });
    }
    
    // Check no source
    if (diagnostics.playerState && !diagnostics.playerState.error && diagnostics.playerState.hasPlayer && !diagnostics.playerState.sourceInfo) {
      recommendations.push({
        severity: 'critical',
        category: 'Player',
        issue: 'No video source loaded',
        impact: 'Nothing to play',
        solution: 'Add a video source or refresh the page'
      });
    }
    
    // Check codec support
    if (diagnostics.codecs && !diagnostics.codecs.error && diagnostics.codecs.video) {
      const h264Support = diagnostics.codecs.video['video/mp4; codecs="avc1.42E01E"'];
      if (h264Support === 'no' || h264Support === '') {
        recommendations.push({
          severity: 'critical',
          category: 'Codecs',
          issue: 'H.264 codec not supported',
          impact: 'Most common video format cannot play',
          solution: 'Update browser or install codec pack (if on desktop)'
        });
      }
    }
    
    return recommendations;
  }

  generateObservations(diagnostics) {
    const observations = [];
    if (!diagnostics) return observations;

    const env = diagnostics.environment;
    const caps = diagnostics.capabilities;
    const ps = diagnostics.playerState;
    const net = diagnostics.network;
    
    // Check if offline first to prevent false-positive CORS/network alerts
    const isOffline = navigator.onLine === false;
    if (isOffline) {
      observations.push({
        type: 'offline',
        severity: 'critical',
        message: 'Offline: The browser reports no internet connection. Please check your network adapter or Wi-Fi connection.',
        details: 'navigator.onLine is false'
      });
    }
    
    // 1. Mixed Content Check
    if (window.location.protocol === 'https:' && ps && ps.sourceInfo && ps.sourceInfo.url) {
      if (ps.sourceInfo.url.startsWith('http://')) {
        observations.push({
          type: 'mixed_content',
          severity: 'critical',
          message: 'Mixed Content Blockage: The page is loaded over HTTPS, but the video source URL uses insecure HTTP. The browser blocks this request by default to prevent eavesdropping.',
          details: `Source URL: ${ps.sourceInfo.url}`
        });
      }
    }
    
    // 2. CORS or Blocked Requests (Status 0) - Only if online
    if (!isOffline && net && Array.isArray(net.requests)) {
      const failedCors = net.requests.filter(r => r.status === 0 && r.error);
      failedCors.forEach(r => {
        const isUrlSegmentOrManifest = r.url.includes('.m3u8') || r.url.includes('.mpd') || r.url.includes('.ts') || r.url.includes('.m4s') || r.url.includes('/segment') || r.url.includes('.mp4');
        if (isUrlSegmentOrManifest) {
          observations.push({
            type: 'cors_or_blocked',
            severity: 'critical',
            message: `CORS or Network Blockage: A request to a streaming resource failed with status 0. This typically means the server lacks CORS headers ('Access-Control-Allow-Origin'), the domain is blocked by an ad-blocker/privacy extension, or local security policies block the request.`,
            details: `Resource: [${r.method}] ${r.url} - Error: ${r.error || 'Connection Aborted'}`
          });
        }
      });
    }

    // 3. HTTP 403 / 404 Manifest or Segment Errors - Only if online
    if (!isOffline && net && Array.isArray(net.requests)) {
      net.requests.forEach(r => {
        if (r.status === 403) {
          const hasTokenParams = r.url.includes('token') || r.url.includes('expires') || r.url.includes('sign') || r.url.includes('hash') || r.url.includes('key');
          const tokenDetails = hasTokenParams ? ' (The URL query parameters contain signature/expiry keys which may have expired)' : ' (This might be due to geo-blocking, invalid cookies, or missing Referer headers)';
          observations.push({
            type: 'http_forbidden',
            severity: 'critical',
            message: `HTTP 403 Forbidden: The video server rejected the request${tokenDetails}.`,
            details: `Forbidden Resource: [${r.method}] ${r.url}`
          });
        } else if (r.status === 404) {
          observations.push({
            type: 'http_not_found',
            severity: 'critical',
            message: 'HTTP 404 Not Found: The video playlist or segment does not exist on the server. The stream file might have been deleted, moved, or the live session expired.',
            details: `Missing Resource: [${r.method}] ${r.url}`
          });
        }
      });
    }

    // 4. Autoplay Policy Restricting Playback (High accuracy: played range is empty and time is 0)
    if (caps && caps.autoplayAllowed === false && ps && ps.videoElement) {
      const ve = ps.videoElement;
      const cs = ps.clientState;
      const hasNeverPlayed = !ve.played || ve.played.length === 0;
      if (ve.paused && cs && cs.playing && hasNeverPlayed && ve.currentTime === 0) {
        observations.push({
          type: 'autoplay_blocked',
          severity: 'warning',
          message: "Autoplay Blocked: The player attempted to start playback automatically, but the browser's autoplay policy restricted it. A user gesture (manual click on play button) is required to start playback.",
          details: `readyState: ${ve.readyStateString}`
        });
      }
    }

    // 5. Codec / Decoder mismatch
    if (ps && ps.levels && ps.levels.video && Array.isArray(ps.levels.video.levels)) {
      const hasHEVC = ps.levels.video.levels.some(l => typeof l.codec === 'string' && (l.codec.includes('hev') || l.codec.includes('hvc')));
      const hasAV1 = ps.levels.video.levels.some(l => typeof l.codec === 'string' && (l.codec.includes('av01') || l.codec.includes('av1')));
      
      if (hasHEVC && diagnostics.codecs && diagnostics.codecs.video && diagnostics.codecs.video['video/mp4; codecs="hev1.1.6.L93.B0"'] === 'no') {
        observations.push({
          type: 'codec_unsupported_hevc',
          severity: 'critical',
          message: 'Unsupported Stream Codec (HEVC/H.265): The stream levels require HEVC/H.265 video decoding, but your browser reports that HEVC is not supported. Try enabling hardware acceleration or using a browser that supports HEVC (like Safari or Edge).',
          details: 'Levels contain HEVC codecs but browser support is "no".'
        });
      }
      if (hasAV1 && diagnostics.codecs && diagnostics.codecs.video && diagnostics.codecs.video['video/webm; codecs="av01.0.05M.08"'] === 'no') {
        observations.push({
          type: 'codec_unsupported_av1',
          severity: 'critical',
          message: 'Unsupported Stream Codec (AV1): The stream levels require AV1 video decoding, but your browser does not support AV1 decoding.',
          details: 'Levels contain AV1 codecs but browser support is "no".'
        });
      }
    }

    // 6. Buffer Starvation / Stalled Playback (Exclude ended, paused, or manual seeking)
    if (ps && ps.videoElement && ps.clientState) {
      const ve = ps.videoElement;
      const cs = ps.clientState;
      if (cs.playing && !ve.paused && ve.readyState < 3 && !ve.seeking && !ve.ended) {
        let isBuffered = false;
        if (ve.buffered && ve.buffered.length > 0) {
          const ct = ve.currentTime || 0;
          isBuffered = ve.buffered.some(r => ct >= r.start && ct <= r.end + 0.5);
        }
        if (!isBuffered) {
          observations.push({
            type: 'buffer_starvation',
            severity: 'warning',
            message: `Buffer Starvation: The video element is trying to play at ${ve.currentTime.toFixed(1)}s, but this time range is not loaded in the buffer. Playback is stalled waiting for new fragments to download.`,
            details: `ReadyState: ${ve.readyStateString} - Buffered Ranges: ${JSON.stringify(ve.buffered)}`
          });
        }
      }
    }

    // 7. Video Error Code registered on Element
    if (ps && ps.videoElement && ps.videoElement.error) {
      const err = ps.videoElement.error;
      observations.push({
        type: 'video_element_error',
        severity: 'critical',
        message: `Video Element Error (Code ${err.code}): The browser's native HTML5 media element encountered an error while playing.`,
        details: `Error Message: ${err.message || 'None'}`
      });
    }

    // 8. Player Mode Mismatch (HLS URL played natively)
    if (ps && ps.sourceInfo && ps.sourceInfo.url) {
      const isHlsUrl = ps.sourceInfo.url.includes('.m3u8');
      const isNativeMode = ps.sourceInfo.mode === 'native' || ps.sourceInfo.mode === 'progressive';
      if (isHlsUrl && isNativeMode && env && !env.isSafari && !env.isMobile) {
        observations.push({
          type: 'mode_mismatch',
          severity: 'warning',
          message: 'Player Mode Mismatch: The video source is an HLS (.m3u8) stream, but the player is using native/progressive MP4 mode. Most desktop browsers (Chrome/Firefox) do not support HLS natively. Try changing the playback engine mode to Accelerated HLS.',
          details: `Mode: ${ps.sourceInfo.modeString}`
        });
      }
    }

    // 9. DRM / License Request Failures
    if (!isOffline && net && Array.isArray(net.requests)) {
      const failedDrm = net.requests.filter(r => !r.ok && (r.url.includes('/license') || r.url.includes('/drm') || r.url.includes('/widevine') || r.url.includes('/playready') || r.url.includes('/fairplay')));
      failedDrm.forEach(r => {
        observations.push({
          type: 'drm_license_failure',
          severity: 'critical',
          message: 'DRM / License Request Failure: The request to the license server failed. The browser cannot decrypt the encrypted video streams without keys.',
          details: `Failed License Server URL: [${r.method}] ${r.url}`
        });
      });
    }

    return observations;
  }

  getSolutionForMediaError(code) {
    switch (code) {
      case 1: // MEDIA_ERR_ABORTED
        return 'Video loading was aborted. Try refreshing or clicking play again.';
      case 2: // MEDIA_ERR_NETWORK
        return 'Network error while loading video. Check your internet connection.';
      case 3: // MEDIA_ERR_DECODE
        return 'Video decoding failed. File may be corrupted or codec unsupported.';
      case 4: // MEDIA_ERR_SRC_NOT_SUPPORTED
        return 'Video format not supported by browser. Try a different browser or format.';
      default:
        return 'Unknown error. Check console for details.';
    }
  }

  /**
   * Export diagnostics as JSON
   */
  exportJSON(diagnostics) {
    return JSON.stringify(diagnostics, null, 2);
  }
  /**
   * Export diagnostics as text report
   */
  exportText(diagnostics) {
    if (!diagnostics) return 'No diagnostics data available.';

    let report = '=== FastStream Diagnostic Report ===\n\n';
    report += `Generated: ${new Date(diagnostics.timestamp).toLocaleString()}\n`;
    report += `Session Duration: ${Math.round(diagnostics.sessionDuration / 1000)}s\n\n`;
    
    // Environment
    report += '--- Environment ---\n';
    if (diagnostics.environment && !diagnostics.environment.error) {
      const env = diagnostics.environment;
      report += `Browser: ${env.browser} ${env.browserVersion}\n`;
      report += `Platform: ${env.platform}\n`;
      report += `Mobile: ${env.isMobile}\n`;
      report += `Incognito: ${env.isIncognito}\n`;
      report += `Language: ${env.language}\n`;
      report += `Languages: ${JSON.stringify(env.languages)}\n`;
      report += `Cookies Enabled: ${env.cookiesEnabled}\n`;
      report += `Do Not Track: ${env.doNotTrack}\n`;
      report += `CPU Cores: ${env.hardwareConcurrency}\n`;
      report += `Device Memory: ${env.deviceMemory} GB\n`;
      report += `User Agent: ${env.userAgent}\n`;
      if (env.connection) {
        report += `Connection Type: ${env.connection.effectiveType}\n`;
        report += `Downlink: ${env.connection.downlink} Mbps\n`;
        report += `RTT: ${env.connection.rtt}ms\n`;
        report += `Save Data: ${env.connection.saveData}\n`;
      }
    } else if (diagnostics.environment && diagnostics.environment.error) {
      report += `Error getting environment: ${diagnostics.environment.error}\n`;
    }
    report += '\n';
    
    // Capabilities
    report += '--- Capabilities ---\n';
    if (diagnostics.capabilities && !diagnostics.capabilities.error) {
      const caps = diagnostics.capabilities;
      report += `MSE: ${caps.mse}\n`;
      report += `EME: ${caps.eme}\n`;
      report += `Web Audio: ${caps.webAudio}\n`;
      report += `Web Workers: ${caps.webWorkers}\n`;
      report += `Service Workers: ${caps.serviceWorkers}\n`;
      report += `WebGL: ${caps.webGL}\n`;
      report += `WebGL 2: ${caps.webGL2}\n`;
      report += `IndexedDB: ${caps.indexedDB}\n`;
      report += `LocalStorage: ${caps.localStorage}\n`;
      report += `SessionStorage: ${caps.sessionStorage}\n`;
      report += `Streams API: ${caps.streams}\n`;
      report += `Autoplay Allowed: ${caps.autoplayAllowed}\n`;
    } else if (diagnostics.capabilities && diagnostics.capabilities.error) {
      report += `Error getting capabilities: ${diagnostics.capabilities.error}\n`;
    }
    report += '\n';
    
    // Codecs
    report += '--- Codecs ---\n';
    if (diagnostics.codecs && !diagnostics.codecs.error) {
      const cods = diagnostics.codecs;
      if (cods.video) {
        report += 'Video Codecs:\n';
        for (const c in cods.video) {
          report += `  ${c}: ${cods.video[c]}\n`;
        }
      }
      if (cods.audio) {
        report += 'Audio Codecs:\n';
        for (const c in cods.audio) {
          report += `  ${c}: ${cods.audio[c]}\n`;
        }
      }
    } else if (diagnostics.codecs && diagnostics.codecs.error) {
      report += `Error getting codecs: ${diagnostics.codecs.error}\n`;
    }
    report += '\n';
    
    // Player State
    report += '--- Player State ---\n';
    if (diagnostics.playerState && !diagnostics.playerState.error) {
      const ps = diagnostics.playerState;
      report += `Has Player Instance: ${ps.hasPlayer}\n`;
      if (ps.sourceInfo) {
        report += `Source URL: ${ps.sourceInfo.url}\n`;
        report += `Playback Mode: ${ps.sourceInfo.modeString}\n`;
        report += `Custom Headers: ${ps.sourceInfo.headers}\n`;
      }
      if (ps.videoElement) {
        const ve = ps.videoElement;
        if (ve.error && typeof ve.error === 'string') {
          report += `Video Element Error: ${ve.error}\n`;
        } else {
          report += `Ready State: ${ve.readyStateString}\n`;
          report += `Network State: ${ve.networkStateString}\n`;
          report += `Current Time: ${(ve.currentTime || 0).toFixed(2)}s / ${(ve.duration || 0).toFixed(2)}s\n`;
          report += `Resolution: ${ve.videoWidth || 0}x${ve.videoHeight || 0}\n`;
          report += `Playback Rate: ${ve.playbackRate || 1}x\n`;
          report += `Volume: ${((ve.volume || 0) * 100).toFixed(0)}%\n`;
          report += `Muted: ${ve.muted}\n`;
          report += `Paused: ${ve.paused}\n`;
          report += `Ended: ${ve.ended}\n`;
          report += `Seeking: ${ve.seeking}\n`;
          if (ve.buffered && ve.buffered.length > 0) {
            report += 'Buffered Ranges: ';
            ve.buffered.forEach(range => {
              report += `[${range.start.toFixed(1)}s - ${range.end.toFixed(1)}s] `;
            });
            report += '\n';
          }
          if (ve.error && typeof ve.error === 'object') {
            report += `Video Element Error Details: Code ${ve.error.code} - ${ve.error.message}\n`;
          }
        }
      }
      if (ps.clientState) {
        const cs = ps.clientState;
        report += `Client State: playing=${cs.playing}, buffering=${cs.buffering}, userInteracted=${cs.hasUserInteracted}, fullscreen=${cs.fullscreen}\n`;
      }
      if (ps.levels && ps.levels.video && Array.isArray(ps.levels.video.levels)) {
        report += `Video Levels (Current: ${ps.levels.video.currentID}):\n`;
        ps.levels.video.levels.forEach(l => {
          report += `  - ID ${l.id}: ${l.width}x${l.height}, ${((l.bitrate || 0) / 1000000).toFixed(2)} Mbps, codec=${l.codec || 'N/A'}\n`;
        });
      }
      if (ps.downloadManager) {
        report += `Download Manager: active=${ps.downloadManager.activeDownloads}, max=${ps.downloadManager.maxDownloaders}, queue=${ps.downloadManager.queueSize}\n`;
      }
    } else if (diagnostics.playerState && diagnostics.playerState.error) {
      report += `Error getting player state: ${diagnostics.playerState.error}\n`;
    }
    report += '\n';
    
    // Network
    report += '--- Network ---\n';
    if (diagnostics.network && !diagnostics.network.error) {
      const net = diagnostics.network;
      report += `Recent Requests: ${net.recentRequests}\n`;
      report += `Failed Requests: ${net.failedRequests}\n`;
      report += `Timeout Errors: ${net.timeoutErrors}\n`;
      report += `CORS Errors: ${net.corsErrors}\n`;
      report += `Avg Request Duration: ${(net.avgRequestDuration || 0).toFixed(0)}ms\n`;
      if (Array.isArray(net.requests) && net.requests.length > 0) {
        report += 'Request Log:\n';
        net.requests.forEach((req, idx) => {
          report += `  ${idx + 1}. [${req.method}] ${req.status} (${req.duration}ms) - ${req.url}\n`;
          if (req.error) {
            report += `     Error: ${req.error}\n`;
          }
        });
      }
    } else if (diagnostics.network && diagnostics.network.error) {
      report += `Error getting network diagnostics: ${diagnostics.network.error}\n`;
    }
    report += '\n';
    
    // Fragments
    report += '--- Fragments ---\n';
    if (diagnostics.fragments && !diagnostics.fragments.error) {
      const frags = diagnostics.fragments;
      report += `Available: ${frags.available}\n`;
      if (frags.available && frags.totals) {
        report += `Total: ${frags.totals.total}\n`;
        report += `Complete: ${frags.totals.complete}\n`;
        report += `Failed: ${frags.totals.failed}\n`;
        report += `Downloading: ${frags.totals.downloading}\n`;
        report += `Waiting: ${frags.totals.waiting}\n`;
        report += `Aborted: ${frags.totals.aborted}\n`;
        if (frags.levels) {
          for (const lvlID in frags.levels) {
            const level = frags.levels[lvlID];
            report += `Level ${lvlID}: total=${level.total}, complete=${level.complete}, failed=${level.failed}, size=${((level.totalSize || 0) / 1024 / 1024).toFixed(2)} MB\n`;
            if (Array.isArray(level.failedFragments) && level.failedFragments.length > 0) {
              report += '  Failed Fragments Details:\n';
              level.failedFragments.forEach(frag => {
                report += `    - SN ${frag.sn} (${frag.start.toFixed(1)}s - ${frag.end.toFixed(1)}s), attempts=${frag.failureLog ? frag.failureLog.length : 0}\n`;
              });
            }
          }
        }
      }
    } else if (diagnostics.fragments && diagnostics.fragments.error) {
      report += `Error getting fragments: ${diagnostics.fragments.error}\n`;
    }
    report += '\n';
    
    // Media Errors
    report += '--- Media Errors ---\n';
    if (diagnostics.mediaErrors && !diagnostics.mediaErrors.error) {
      report += `Recorded Errors Count: ${diagnostics.mediaErrors.count}\n`;
      if (Array.isArray(diagnostics.mediaErrors.errors) && diagnostics.mediaErrors.errors.length > 0) {
        diagnostics.mediaErrors.errors.forEach((err, idx) => {
          report += `  ${idx + 1}. [Code ${err.code}] ${err.codeString} - ${err.message} (readyState=${err.readyState}, networkState=${err.networkState}) - ${err.src}\n`;
        });
      }
    } else if (diagnostics.mediaErrors && diagnostics.mediaErrors.error) {
      report += `Error getting media errors: ${diagnostics.mediaErrors.error}\n`;
    }
    report += '\n';
    
    // Performance
    report += '--- Performance ---\n';
    if (diagnostics.performance && !diagnostics.performance.error) {
      const perf = diagnostics.performance;
      if (perf.memory) {
        report += `Memory: used=${((perf.memory.usedJSHeapSize || 0) / 1024 / 1024).toFixed(2)} MB, total=${((perf.memory.totalJSHeapSize || 0) / 1024 / 1024).toFixed(2)} MB, limit=${((perf.memory.jsHeapSizeLimit || 0) / 1024 / 1024).toFixed(2)} MB, usage=${perf.memory.usagePercentage || 0}%\n`;
      }
      if (perf.timing) {
        report += `Load Timings: DOMContentLoaded=${perf.timing.domContentLoaded || 0}ms, LoadComplete=${perf.timing.loadComplete || 0}ms\n`;
      }
      if (perf.entries) {
        report += `Performance Entries: resources=${perf.entries.resources || 0}, marks=${perf.entries.marks || 0}, measures=${perf.entries.measures || 0}\n`;
      }
    } else if (diagnostics.performance && diagnostics.performance.error) {
      report += `Error getting performance stats: ${diagnostics.performance.error}\n`;
    }
    report += '\n';
    
    // Recommendations
    report += '--- Recommendations ---\n';
    if (Array.isArray(diagnostics.recommendations) && diagnostics.recommendations.length > 0) {
      diagnostics.recommendations.forEach((rec, i) => {
        report += `${i + 1}. [${rec.severity.toUpperCase()}] ${rec.issue}\n`;
        report += `   Impact: ${rec.impact}\n`;
        report += `   Solution: ${rec.solution}\n\n`;
      });
    } else {
      report += 'No issues detected.\n';
    }
    report += '\n';

    // Playback Observations
    report += '--- Playback Observations ---\n';
    if (Array.isArray(diagnostics.observations) && diagnostics.observations.length > 0) {
      diagnostics.observations.forEach((obs, idx) => {
        report += `  ${idx + 1}. [${obs.severity.toUpperCase()}] ${obs.message}\n`;
        if (obs.details) {
          report += `     Details: ${obs.details}\n`;
        }
      });
    } else {
      report += 'No specific playback blockages observed.\n';
    }
    report += '\n';

    // Background Rules & Service Worker Logs
    report += '--- Background Service Worker Diagnostics ---\n';
    if (diagnostics.backgroundDiagnostics) {
      const bg = diagnostics.backgroundDiagnostics;
      if (bg.error) {
        report += `Error: ${bg.error}\n`;
      } else {
        if (Array.isArray(bg.dnrRules) && bg.dnrRules.length > 0) {
          report += `Active DeclarativeNetRequest Rules (${bg.dnrRules.length}):\n`;
          bg.dnrRules.forEach(rule => {
            report += `  - Rule ID ${rule.id}: filter=${rule.condition?.urlFilter}, priority=${rule.priority}, headers=${JSON.stringify(rule.action?.requestHeaders)}\n`;
          });
        }
        if (Array.isArray(bg.ruleManagerRules) && bg.ruleManagerRules.length > 0) {
          report += `Active RuleManager Rules (${bg.ruleManagerRules.length}):\n`;
          bg.ruleManagerRules.forEach(rule => {
            report += `  - Host ${rule.host}: expires in ${rule.expiresIn}s, headers=${JSON.stringify(rule.commands)}\n`;
          });
        }
        if (Array.isArray(bg.backgroundLogs) && bg.backgroundLogs.length > 0) {
          report += 'Service Worker Log:\n';
          bg.backgroundLogs.forEach(log => {
            report += `  ${log}\n`;
          });
        } else {
          report += 'No Service Worker logs recorded.\n';
        }
      }
    } else {
      report += 'No background diagnostics data available.\n';
    }
    report += '\n';

    // Player Tab Console Logs
    report += '--- Player Tab Console Logs ---\n';
    if (Array.isArray(diagnostics.playerLogs) && diagnostics.playerLogs.length > 0) {
      diagnostics.playerLogs.forEach(log => {
        report += `  ${log}\n`;
      });
    } else {
      report += 'No player tab console logs recorded.\n';
    }

    return report;
  }
  destroy() {
    this.enabled = false;
    this.clearData();
    if (this.originalLog) console.log = this.originalLog;
    if (this.originalWarn) console.warn = this.originalWarn;
    if (this.originalError) console.error = this.originalError;
    if (this.originalFetch) window.fetch = this.originalFetch;
    if (this.originalOpen) XMLHttpRequest.prototype.open = this.originalOpen;
    if (this.originalSend) XMLHttpRequest.prototype.send = this.originalSend;
  }
}
