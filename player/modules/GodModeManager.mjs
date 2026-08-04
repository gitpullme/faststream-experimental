import {DOMElements} from '../ui/DOMElements.mjs';
import {Localize} from './Localize.mjs';

export class GodModeManager {
  constructor(client) {
    this.client = client;
    this.active = false;
    this.targetLatency = 3; // default 3s, range 1-5s
    this.video = null;

    // Real-time Metrics
    this.metrics = {
      bufferLevel: 0,
      droppedFrames: 0,
      latency: 0,
      jitter: 0,
      sourceFrozen: false,
      currentPlaybackRate: 1.0,
      decoderFPS: 0,
      totalFrames: 0,
      lastFrameTime: 0,
      stabilityScore: 100
    };

    // Internals for tracking
    this.lastPlaybackQuality = null;
    this.lastPlaybackQualityTime = 0;
    this.frameArrivalTimes = [];
    this.lastMediaTime = -1;
    this.lastMediaTimeUpdate = 0;
    
    // Adaptation thresholds
    this.safetyBuffer = 0.8; 
    this.historyLength = 50; 
    this.loopInterval = null;
    this.bufferHistory = [];
    
    // Freeze Canvas & Transition
    this.freezeOverlayCanvas = null;
    this.lastFrameCaptured = false;
    this.isTemporarilyPaused = false;
    
    // UI HUD elements
    this.toggleBtn = null;
    this.hudElement = null;
    this.vfcId = null;
  }

  /**
   * Initializes or updates God Mode settings.
   */
  updateSettings(enabled, targetLatency) {
    this.targetLatency = targetLatency || 3;
    
    if (enabled) {
      if (!this.active) {
        this.active = true;
        this.setupUI();
        this.startMonitoring();
      } else {
        // Target latency updated dynamically
        const targetLatEl = this.hudElement?.querySelector('#hud-target-latency');
        if (targetLatEl) targetLatEl.textContent = `${this.targetLatency.toFixed(2)}s`;
      }
    } else {
      if (this.active) {
        this.active = false;
        this.stopMonitoring();
        this.removeUI();
        this.restorePlaybackRate();
      }
    }
  }

  /**
   * Fired when the player loads a new video source.
   */
  onSourceChanged() {
    if (!this.active) return;
    
    // Re-bind to the new video element and reset state
    this.stopMonitoring();
    this.setupUI();
    this.startMonitoring();
  }

  /**
   * Sets up the interactive HUD elements and canvas overlay.
   */
  setupUI() {
    this.removeUI();
    
    // 1. Create smart Brain Toggle button in player control bar extra tools
    this.toggleBtn = document.createElement('div');
    this.toggleBtn.className = 'fluid_button fluid_button_godmode tooltip';
    this.toggleBtn.role = 'button';
    this.toggleBtn.setAttribute('data-i18n-label', 'player_godmode_toggle');
    this.toggleBtn.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width: 20px; height: 20px; display: block;">
        <path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96-.44 2.5 2.5 0 0 1 0-4.12 2.5 2.5 0 0 1 0-4.88A2.5 2.5 0 0 1 9.5 2zM14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96-.44 2.5 2.5 0 0 0 0-4.12 2.5 2.5 0 0 0 0-4.88A2.5 2.5 0 0 0 14.5 2z"/>
      </svg>
      <span class="tooltiptext">God Mode Stats</span>
    `;
    
    if (DOMElements.extraTools) {
      DOMElements.extraTools.appendChild(this.toggleBtn);
    }
    
    // 2. Create the floating Glassmorphic HUD overlay
    this.hudElement = document.createElement('div');
    this.hudElement.className = 'faststream-godmode-hud minimized';
    this.hudElement.style.display = 'none';
    this.hudElement.innerHTML = `
      <div class="hud-header">
        <div class="hud-title">⚡ FastStream GOD MODE</div>
        <div class="hud-close">&times;</div>
      </div>
      <div class="hud-body">
        <div class="hud-row">
          <span class="hud-label">Mode Status:</span>
          <span class="hud-value status-active">ACTIVE & MONITORING</span>
        </div>
        <div class="hud-row">
          <span class="hud-label">Target Latency:</span>
          <span class="hud-value" id="hud-target-latency">${this.targetLatency.toFixed(2)}s</span>
        </div>
        <div class="hud-row">
          <span class="hud-label">Actual Latency:</span>
          <span class="hud-value" id="hud-actual-latency">0.00s</span>
        </div>
        <div class="hud-row">
          <span class="hud-label">Buffer Level:</span>
          <span class="hud-value" id="hud-buffer-level">0.00s</span>
        </div>
        <div class="hud-row">
          <span class="hud-label">Safety Buffer:</span>
          <span class="hud-value" id="hud-safety-buffer">0.80s</span>
        </div>
        <div class="hud-row">
          <span class="hud-label">Network Jitter:</span>
          <span class="hud-value" id="hud-jitter">0.0ms</span>
        </div>
        <div class="hud-row">
          <span class="hud-label">Playback Speed:</span>
          <span class="hud-value" id="hud-speed">1.00x</span>
        </div>
        <div class="hud-row">
          <span class="hud-label">Frame Drop Rate:</span>
          <span class="hud-value" id="hud-frame-drops">0% (0/0)</span>
        </div>
        <div class="hud-row">
          <span class="hud-label">Source Status:</span>
          <span class="hud-value" id="hud-source-status">Stable</span>
        </div>
        <div class="hud-chart-container">
          <div class="hud-chart-label">Buffer Occupancy History</div>
          <div class="hud-chart" id="hud-buffer-chart"></div>
        </div>
      </div>
    `;
    
    if (DOMElements.playerContainer) {
      DOMElements.playerContainer.appendChild(this.hudElement);
    }
    
    // Wire HUD event listeners
    const closeBtn = this.hudElement.querySelector('.hud-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleHUD(false);
      });
    }
    
    if (this.toggleBtn) {
      this.toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isMinimized = this.hudElement.classList.contains('minimized');
        this.toggleHUD(isMinimized);
      });
    }
    
    // 3. Create Video Freeze Canvas overlay
    this.freezeOverlayCanvas = document.createElement('canvas');
    this.freezeOverlayCanvas.className = 'faststream-freeze-overlay';
    
    // Absolute position over the video
    this.freezeOverlayCanvas.style.position = 'absolute';
    this.freezeOverlayCanvas.style.top = '0';
    this.freezeOverlayCanvas.style.left = '0';
    this.freezeOverlayCanvas.style.width = '100%';
    this.freezeOverlayCanvas.style.height = '100%';
    this.freezeOverlayCanvas.style.objectFit = 'contain';
    this.freezeOverlayCanvas.style.pointerEvents = 'none';
    this.freezeOverlayCanvas.style.zIndex = '5';
    this.freezeOverlayCanvas.style.display = 'none';
    
    if (DOMElements.videoContainer) {
      DOMElements.videoContainer.appendChild(this.freezeOverlayCanvas);
    }
  }

  toggleHUD(show) {
    if (!this.hudElement) return;
    if (show) {
      this.hudElement.classList.remove('minimized');
      this.hudElement.style.display = 'block';
      this.toggleBtn?.classList.add('active');
    } else {
      this.hudElement.classList.add('minimized');
      setTimeout(() => {
        if (this.hudElement && this.hudElement.classList.contains('minimized')) {
          this.hudElement.style.display = 'none';
        }
      }, 250);
      this.toggleBtn?.classList.remove('active');
    }
  }

  removeUI() {
    if (this.toggleBtn) {
      this.toggleBtn.remove();
      this.toggleBtn = null;
    }
    if (this.hudElement) {
      this.hudElement.remove();
      this.hudElement = null;
    }
    if (this.freezeOverlayCanvas) {
      this.freezeOverlayCanvas.remove();
      this.freezeOverlayCanvas = null;
    }
  }

  /**
   * Starts monitoring frame callbacks, buffer states, and network jitter.
   */
  startMonitoring() {
    this.video = this.client.player?.getVideo() || null;
    if (!this.video) return;
    
    this.bufferHistory = [];
    this.frameArrivalTimes = [];
    this.lastMediaTime = -1;
    this.lastMediaTimeUpdate = performance.now();
    this.lastPlaybackQuality = null;
    this.lastFrameTime = 0;
    this.lastFrameCaptured = false;
    
    // Start requestVideoFrameCallback monitoring
    this.startVfcLoop();
    
    // Main periodic adaptation loop (runs every 100ms)
    this.loopInterval = setInterval(() => {
      this.tick();
    }, 100);
  }

  stopMonitoring() {
    if (this.loopInterval) {
      clearInterval(this.loopInterval);
      this.loopInterval = null;
    }
    if (this.vfcId !== null) {
      if (this.video && this.video.cancelVideoFrameCallback) {
        this.video.cancelVideoFrameCallback(this.vfcId);
      } else {
        cancelAnimationFrame(this.vfcId);
      }
      this.vfcId = null;
    }
  }

  /**
   * Launches frame-accurate playback quality loop
   */
  startVfcLoop() {
    if (!this.video) return;
    
    if (this.video.requestVideoFrameCallback) {
      const callback = (now, metadata) => {
        if (!this.active) return;
        this.onFramePresented(now, metadata);
        this.vfcId = this.video.requestVideoFrameCallback(callback);
      };
      this.vfcId = this.video.requestVideoFrameCallback(callback);
    } else {
      const poll = () => {
        if (!this.active) return;
        this.onFramePresentedFallback();
        this.vfcId = requestAnimationFrame(poll);
      };
      this.vfcId = requestAnimationFrame(poll);
    }
  }

  /**
   * Monitors exact display frames and timestamps via requestVideoFrameCallback.
   */
  onFramePresented(now, metadata) {
    if (!this.active || !this.video) return;

    // 1. Calculate rendering jitter from arrival intervals
    if (this.lastFrameTime > 0) {
      const delta = now - this.lastFrameTime;
      this.frameArrivalTimes.push(delta);
      if (this.frameArrivalTimes.length > this.historyLength) {
        this.frameArrivalTimes.shift();
      }
      
      const avg = this.frameArrivalTimes.reduce((a, b) => a + b, 0) / this.frameArrivalTimes.length;
      const variance = this.frameArrivalTimes.reduce((a, b) => a + Math.pow(b - avg, 2), 0) / this.frameArrivalTimes.length;
      this.metrics.jitter = Math.sqrt(variance);
    }
    this.lastFrameTime = now;

    // 2. Decoder performance and dropped frames
    if (this.video.getVideoPlaybackQuality) {
      const quality = this.video.getVideoPlaybackQuality();
      this.metrics.totalFrames = quality.totalVideoFrames;
      this.metrics.droppedFrames = quality.droppedVideoFrames;
      
      if (this.lastPlaybackQuality && this.lastPlaybackQualityTime > 0) {
        const timeDelta = (now - this.lastPlaybackQualityTime) / 1000;
        const frameDelta = quality.totalVideoFrames - this.lastPlaybackQuality.totalVideoFrames;
        if (timeDelta > 0 && frameDelta > 0) {
          this.metrics.decoderFPS = Math.round(frameDelta / timeDelta);
        }
      }
      this.lastPlaybackQuality = quality;
      this.lastPlaybackQualityTime = now;
    }

    // 3. Source freeze detection
    const mediaTime = metadata.mediaTime;
    const isPlaying = !this.video.paused && !this.video.seeking && this.video.readyState >= 3;
    
    if (mediaTime !== this.lastMediaTime) {
      // Source just advanced! If we were frozen, fade the overlay canvas out smoothly.
      if (this.metrics.sourceFrozen && this.lastFrameCaptured) {
        this.fadeOverlayOut();
      }
      this.lastMediaTime = mediaTime;
      this.lastMediaTimeUpdate = now;
      this.metrics.sourceFrozen = false;
    } else if (isPlaying) {
      const freezeDuration = now - this.lastMediaTimeUpdate;
      if (freezeDuration > 500) { // 500ms freeze detection threshold
        this.metrics.sourceFrozen = true;
        if (!this.lastFrameCaptured) {
          this.captureLastFrame();
        }
      }
    }
  }

  /**
   * Fallback frame monitoring using requestAnimationFrame.
   */
  onFramePresentedFallback() {
    if (!this.active || !this.video) return;

    const now = performance.now();
    const isPlaying = !this.video.paused && !this.video.seeking && this.video.readyState >= 3;
    const mediaTime = this.video.currentTime;
    
    if (mediaTime !== this.lastMediaTime) {
      if (this.lastFrameTime > 0) {
        const delta = now - this.lastFrameTime;
        this.frameArrivalTimes.push(delta);
        if (this.frameArrivalTimes.length > this.historyLength) {
          this.frameArrivalTimes.shift();
        }
        
        const avg = this.frameArrivalTimes.reduce((a, b) => a + b, 0) / this.frameArrivalTimes.length;
        const variance = this.frameArrivalTimes.reduce((a, b) => a + Math.pow(b - avg, 2), 0) / this.frameArrivalTimes.length;
        this.metrics.jitter = Math.sqrt(variance);
      }
      this.lastFrameTime = now;
      
      if (this.metrics.sourceFrozen && this.lastFrameCaptured) {
        this.fadeOverlayOut();
      }
      this.lastMediaTime = mediaTime;
      this.lastMediaTimeUpdate = now;
      this.metrics.sourceFrozen = false;
    } else if (isPlaying) {
      const freezeDuration = now - this.lastMediaTimeUpdate;
      if (freezeDuration > 500) {
        this.metrics.sourceFrozen = true;
        if (!this.lastFrameCaptured) {
          this.captureLastFrame();
        }
      }
    }
  }

  /**
   * Captures the last valid frame onto the overlay canvas during freeze events.
   */
  captureLastFrame() {
    if (!this.video || !this.freezeOverlayCanvas) return;
    const canvas = this.freezeOverlayCanvas;
    const video = this.video;
    
    canvas.width = video.videoWidth || video.clientWidth || 640;
    canvas.height = video.videoHeight || video.clientHeight || 360;
    
    const ctx = canvas.getContext('2d');
    try {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      this.lastFrameCaptured = true;
      canvas.style.opacity = '1.0';
      canvas.style.display = 'block';
    } catch (e) {
      console.warn('GodMode: Frame capture failed', e);
    }
  }

  /**
   * Performs a smooth cross-dissolve/blend from the frozen canvas to the active video.
   */
  fadeOverlayOut() {
    if (!this.freezeOverlayCanvas) return;
    const canvas = this.freezeOverlayCanvas;
    
    let opacity = 1.0;
    const fade = () => {
      if (!this.active || !this.lastFrameCaptured) {
        canvas.style.display = 'none';
        return;
      }
      opacity -= 0.08; // blend out over ~12 frames
      if (opacity <= 0) {
        canvas.style.display = 'none';
        this.lastFrameCaptured = false;
      } else {
        canvas.style.opacity = String(opacity);
        requestAnimationFrame(fade);
      }
    };
    requestAnimationFrame(fade);
  }

  /**
   * Core dynamic controller loop ticking every 100ms.
   */
  tick() {
    if (!this.active || !this.client.player || !this.client.isLive) {
      // Revert if God Mode active but not playing a live stream
      if (this.metrics.currentPlaybackRate !== 1.0) {
        this.restorePlaybackRate();
      }
      return;
    }
    
    this.video = this.client.player.getVideo();
    if (!this.video) return;
    
    // 1. Calculate buffer ahead level
    const bufferAhead = this.getLiveBufferAhead();
    this.metrics.bufferLevel = bufferAhead;
    
    // Save history data point for the rolling chart
    this.bufferHistory.push(bufferAhead);
    if (this.bufferHistory.length > 20) {
      this.bufferHistory.shift();
    }
    
    // 2. Calculate current delay/latency relative to live edge
    const latency = this.calculateLatency();
    this.metrics.latency = latency;
    
    // 3. Adapt safety buffer size based on stream stability
    // If jitter or frame drops increase, we widen the safety margin to avoid stalls
    const dropRate = this.metrics.totalFrames > 0 ? (this.metrics.droppedFrames / this.metrics.totalFrames) : 0;
    this.safetyBuffer = Math.max(0.6, Math.min(this.targetLatency * 0.5, 0.6 + (this.metrics.jitter / 30) + dropRate * 2.5));
    this.metrics.safetyBuffer = this.safetyBuffer;
    
    // Calculate composite Stability Score (0-100)
    const jitterCost = Math.min(30, this.metrics.jitter * 0.4);
    const bufferCost = bufferAhead >= this.safetyBuffer ? 0 : Math.min(50, (this.safetyBuffer - bufferAhead) * 70);
    const dropCost = Math.min(20, dropRate * 180);
    this.metrics.stabilityScore = Math.max(0, Math.round(100 - (jitterCost + bufferCost + dropCost)));
    
    // 4. Adaptation playback rate controller
    if (this.isTemporarilyPaused) {
      // Actively rebuilding buffer
      return;
    }
    
    let rate = 1.0;
    
    if (bufferAhead < this.safetyBuffer) {
      // Buffer level is critically low
      if (bufferAhead < 0.2) {
        // Pause briefly (250ms) to rebuild the jitter buffer
        this.triggerTemporaryPause(250);
        return;
      } else {
        // Slow down playback speed slightly (0.90x to 0.99x) to rebuild buffer smoothly
        const slowFactor = 0.90 + 0.09 * ((bufferAhead - 0.2) / (this.safetyBuffer - 0.2));
        rate = Math.max(0.90, Math.min(0.99, slowFactor));
      }
    } else {
      // Buffer is healthy, check if we need to catch up to target latency
      const latencyError = latency - this.targetLatency;
      
      // If we are way too far behind (e.g. after a major network gap or jitter event),
      // seek directly to the desired latency position to lock onto target buffer size immediately!
      if (latencyError > Math.max(5.0, this.targetLatency + 2.0) && !this.video.seeking) {
        const liveEdge = this.calculateLiveEdge();
        const targetPos = liveEdge - this.targetLatency;
        if (isFinite(targetPos) && targetPos > 0 && Math.abs(this.video.currentTime - targetPos) > 1.5) {
          if (this.client.interfaceController) {
            this.client.interfaceController.suppressControlBar = true;
            this.client.interfaceController.hideControlBar();
          }
          this.video.currentTime = targetPos;
          setTimeout(() => {
            if (this.client.interfaceController) {
              this.client.interfaceController.suppressControlBar = false;
            }
          }, 800);
          return;
        }
      }

      if (latencyError > 0.2) {
        // We are behind the target delay. Speed up playback rate dynamically (1.01x - 1.05x).
        const catchupRate = 1.0 + Math.min(0.05, latencyError * 0.02);
        rate = catchupRate;
      } else {
        // Latency is at or near target
        rate = 1.0;
      }
    }
    
    // Apply the dynamically adapted playback rate
    this.setPlaybackRate(rate);
    
    // Update the live metrics UI
    this.updateHUD();
  }

  /**
   * Temporarily pauses playback to allow jitter buffer to rebuild.
   */
  triggerTemporaryPause(durationMs) {
    if (this.isTemporarilyPaused || !this.video) return;
    this.isTemporarilyPaused = true;
    
    if (this.client.interfaceController) {
      this.client.interfaceController.suppressControlBar = true;
      this.client.interfaceController.hideControlBar();
    }
    
    try {
      this.video.pause();
    } catch (e) {}
    
    this.metrics.currentPlaybackRate = 0;
    this.updateHUD();
    
    setTimeout(() => {
      if (this.client.interfaceController) {
        this.client.interfaceController.suppressControlBar = false;
      }
      if (!this.active || !this.video) {
        this.isTemporarilyPaused = false;
        return;
      }
      this.video.play().catch(() => {});
      this.isTemporarilyPaused = false;
    }, durationMs);
  }

  /**
   * Applies the calculated playback rate, smoothed over time to prevent audio crackles.
   */
  setPlaybackRate(rate) {
    if (!this.video) return;
    
    const currentRate = this.metrics.currentPlaybackRate;
    // Slow down speed changes quickly on low buffer, change slowly on catch up
    const alpha = rate < currentRate ? 0.35 : 0.06;
    let smoothedRate = currentRate * (1 - alpha) + rate * alpha;
    
    if (Math.abs(smoothedRate - 1.0) < 0.005) {
      smoothedRate = 1.0;
    }
    if (Math.abs(smoothedRate - rate) < 0.005) {
      smoothedRate = rate;
    }
    
    smoothedRate = Math.max(0.90, Math.min(1.05, smoothedRate));
    
    if (Math.abs(this.video.playbackRate - smoothedRate) > 0.001) {
      // Speed adjustments are made relative to user manual baseline playback speed
      const userBaseline = this.client.state.playbackRate || 1.0;
      const finalRate = userBaseline * smoothedRate;
      
      this.video.playbackRate = finalRate;
      if (this.client.syncedAudioPlayer) {
        this.client.syncedAudioPlayer.setPlaybackRate(finalRate);
      }
      this.metrics.currentPlaybackRate = smoothedRate;
    }
  }

  restorePlaybackRate() {
    if (!this.video) return;
    const userBaseline = this.client.state.playbackRate || 1.0;
    this.video.playbackRate = userBaseline;
    if (this.client.syncedAudioPlayer) {
      this.client.syncedAudioPlayer.setPlaybackRate(userBaseline);
    }
    this.metrics.currentPlaybackRate = 1.0;
  }

  getLiveBufferAhead() {
    if (!this.video) return 0;
    try {
      const ct = this.video.currentTime;
      const buffered = this.video.buffered;
      for (let i = 0; i < buffered.length; i++) {
        if (buffered.start(i) <= ct && buffered.end(i) > ct) {
          return buffered.end(i) - ct;
        }
      }
      return 0;
    } catch (e) {
      return 0;
    }
  }

  calculateLatency() {
    if (!this.video) return 0;
    
    // 1. Try HLS live sync position
    if (this.client.player?.hls?.liveSyncPosition) {
      const liveSyncPos = this.client.player.hls.liveSyncPosition;
      return Math.max(0, liveSyncPos - this.video.currentTime);
    }
    
    // 2. Try Dash live delay
    if (this.client.player?.dash?.getLiveDelay) {
      try {
        const liveDelay = this.client.player.dash.getLiveDelay();
        if (typeof liveDelay === 'number' && isFinite(liveDelay) && liveDelay > 0) {
          return liveDelay;
        }
      } catch (e) {}
    }
    
    // 3. Fallback to duration (standard live streaming edge)
    const duration = this.video.duration;
    if (isFinite(duration) && duration > 0) {
      return Math.max(0, duration - this.video.currentTime);
    }
    
    return 0;
  }

  /**
   * Refreshes stats HUD display values and graphs.
   */
  updateHUD() {
    if (!this.hudElement || this.hudElement.style.display === 'none') return;
    
    const targetLatEl = this.hudElement.querySelector('#hud-target-latency');
    const actualLatEl = this.hudElement.querySelector('#hud-actual-latency');
    const bufferLevelEl = this.hudElement.querySelector('#hud-buffer-level');
    const safetyBufferEl = this.hudElement.querySelector('#hud-safety-buffer');
    const jitterEl = this.hudElement.querySelector('#hud-jitter');
    const speedEl = this.hudElement.querySelector('#hud-speed');
    const frameDropsEl = this.hudElement.querySelector('#hud-frame-drops');
    const sourceStatusEl = this.hudElement.querySelector('#hud-source-status');
    const chartEl = this.hudElement.querySelector('#hud-buffer-chart');
    
    if (targetLatEl) targetLatEl.textContent = `${this.targetLatency.toFixed(2)}s`;
    if (actualLatEl) actualLatEl.textContent = `${this.metrics.latency.toFixed(2)}s`;
    if (bufferLevelEl) bufferLevelEl.textContent = `${this.metrics.bufferLevel.toFixed(2)}s`;
    if (safetyBufferEl) safetyBufferEl.textContent = `${this.metrics.safetyBuffer.toFixed(2)}s`;
    if (jitterEl) jitterEl.textContent = `${this.metrics.jitter.toFixed(1)}ms`;
    
    if (speedEl) {
      const activeSpeed = this.metrics.currentPlaybackRate;
      if (activeSpeed === 0) {
        speedEl.textContent = 'Paused (Rebuilding)';
        speedEl.style.color = '#ef4444';
      } else if (activeSpeed === 1.0) {
        speedEl.textContent = '1.00x';
        speedEl.style.color = '#f8fafc';
      } else if (activeSpeed > 1.0) {
        speedEl.textContent = `${activeSpeed.toFixed(2)}x (Catching Up)`;
        speedEl.style.color = '#38bdf8';
      } else {
        speedEl.textContent = `${activeSpeed.toFixed(2)}x (Adapting)`;
        speedEl.style.color = '#f59e0b';
      }
    }
    
    if (frameDropsEl) {
      const dropRate = this.metrics.totalFrames > 0 ? (this.metrics.droppedFrames / this.metrics.totalFrames) * 100 : 0;
      frameDropsEl.textContent = `${dropRate.toFixed(1)}% (${this.metrics.droppedFrames}/${this.metrics.totalFrames})`;
      if (dropRate > 4) frameDropsEl.style.color = '#f87171';
      else if (dropRate > 1) frameDropsEl.style.color = '#f59e0b';
      else frameDropsEl.style.color = '#4ade80';
    }
    
    if (sourceStatusEl) {
      if (this.metrics.sourceFrozen) {
        sourceStatusEl.textContent = 'FROZEN';
        sourceStatusEl.className = 'hud-value status-frozen';
      } else {
        sourceStatusEl.textContent = `Stable (Score: ${this.metrics.stabilityScore}%)`;
        sourceStatusEl.className = 'hud-value status-active';
      }
    }
    
    // Draw the mini graph
    if (chartEl && this.bufferHistory) {
      chartEl.innerHTML = '';
      this.bufferHistory.forEach(val => {
        const bar = document.createElement('div');
        bar.className = 'hud-chart-bar';
        
        // Scale height relative to a max of 5 seconds
        const heightPct = Math.min(100, Math.max(4, (val / 5.0) * 100));
        bar.style.height = `${heightPct}%`;
        
        if (val < 0.2) {
          bar.className = 'hud-chart-bar danger';
        } else if (val < this.safetyBuffer) {
          bar.className = 'hud-chart-bar warning';
        }
        
        chartEl.appendChild(bar);
      });
    }
  }

  destroy() {
    this.updateSettings(false);
  }
}
