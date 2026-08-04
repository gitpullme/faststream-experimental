/**
 * ThumbnailCache - Pre-extracts and caches video frames for instant timeline preview.
 *
 * Instead of seeking a video element on every hover (slow), this class extracts
 * frames from the preview player into an in-memory canvas cache. Lookups are
 * O(log n) via binary search, giving sub-millisecond response times.
 */
export class ThumbnailCache {
  constructor() {
    /** @type {{time: number, bitmap: ImageBitmap}[]} sorted by time */
    this.frames = [];

    /** @type {Set<number>} times that have been captured or are in-flight */
    this.capturedTimes = new Set();

    /** @type {boolean} whether extraction is currently running */
    this.extracting = false;

    /** @type {boolean} whether the cache has been destroyed */
    this.destroyed = false;

    /** @type {number} the thumbnail width */
    this.thumbWidth = 160;

    /** @type {number} the thumbnail height */
    this.thumbHeight = 100;

    /** @type {HTMLCanvasElement} offscreen canvas for capturing frames */
    this.captureCanvas = document.createElement('canvas');
    this.captureCanvas.width = this.thumbWidth;
    this.captureCanvas.height = this.thumbHeight;
    this.captureCtx = this.captureCanvas.getContext('2d', {willReadFrequently: false});

    /** @type {number|null} extraction timeout handle */
    this.extractionTimeout = null;

    /** @type {number} max frames to cache */
    this.maxFrames = 200;

    /** @type {number} extraction interval in seconds (computed from duration) */
    this.interval = 1;

    /** @type {Function|null} resolve for current seek wait */
    this._seekResolve = null;

    /** @type {Function|null} bound handler for seeked event */
    this._onSeeked = null;
  }

  /**
   * Start background extraction of thumbnails from the preview player.
   * Prioritizes frames near currentPlaybackTime, then expands outward.
   *
   * @param {Object} previewPlayer - The preview player instance (has .getVideo(), .currentTime, .duration, .buffered)
   * @param {number} duration - Total video duration in seconds
   * @param {number} [currentPlaybackTime=0] - Current playback position to prioritize nearby frames
   */
  startExtraction(previewPlayer, duration, currentPlaybackTime = 0) {
    if (this.destroyed || !previewPlayer || !duration || duration <= 0) {
      return;
    }

    // Stop any ongoing extraction
    this.stopExtraction();

    // Calculate interval: aim for maxFrames frames, clamped to [0.5, 5] seconds
    this.interval = Math.max(0.5, Math.min(5, duration / this.maxFrames));

    // Build extraction schedule: prioritize near current time, expand outward
    const times = this._buildExtractionSchedule(duration, currentPlaybackTime);

    this.extracting = true;
    this._extractBatch(previewPlayer, times, 0);
  }

  /**
   * Build an extraction schedule that starts near currentTime and expands outward.
   * @param {number} duration
   * @param {number} currentTime
   * @returns {number[]}
   */
  _buildExtractionSchedule(duration, currentTime) {
    const interval = this.interval;
    const allTimes = [];

    // Generate all target times
    for (let t = 0; t < duration; t += interval) {
      allTimes.push(Math.min(t, duration - 0.1));
    }

    // Sort by distance from current playback position (nearest first)
    allTimes.sort((a, b) => Math.abs(a - currentTime) - Math.abs(b - currentTime));

    return allTimes;
  }

  /**
   * Extract frames in batches, yielding to the main thread between each.
   * @param {Object} previewPlayer
   * @param {number[]} times
   * @param {number} index
   */
  async _extractBatch(previewPlayer, times, index) {
    if (this.destroyed || !this.extracting) return;

    const batchSize = 3; // Process a few frames per batch before yielding

    for (let i = 0; i < batchSize && index < times.length; i++, index++) {
      const time = times[index];

      // Skip if already captured
      const roundedTime = this._roundTime(time);
      if (this.capturedTimes.has(roundedTime)) {
        continue;
      }

      // Check if this time is buffered in the preview player
      const video = previewPlayer.getVideo();
      if (!video || video.readyState < 2) {
        // Video not ready yet, skip and retry later
        i--; // Don't count this as a processed frame
        break;
      }

      // Try to capture this frame
      const captured = await this._captureFrame(previewPlayer, time);
      if (!captured) {
        // If capture failed (e.g., not buffered), continue to next
        continue;
      }
    }

    if (index < times.length && this.extracting && !this.destroyed) {
      // Yield to main thread, then continue
      this.extractionTimeout = setTimeout(() => {
        this._extractBatch(previewPlayer, times, index);
      }, 16); // ~1 frame at 60fps
    } else {
      this.extracting = false;
    }
  }

  /**
   * Capture a single frame at the given time from the preview player.
   * @param {Object} previewPlayer
   * @param {number} time
   * @returns {Promise<boolean>} true if captured successfully
   */
  async _captureFrame(previewPlayer, time) {
    const video = previewPlayer.getVideo();
    if (!video || this.destroyed) return false;

    const roundedTime = this._roundTime(time);
    if (this.capturedTimes.has(roundedTime)) return true;

    try {
      // Seek the preview player to the target time
      previewPlayer.currentTime = time;

      // Wait for the seek to complete (with timeout)
      const ready = await this._waitForSeek(video, 2000);
      if (!ready || this.destroyed) return false;

      // Capture the frame
      return this._captureCurrentFrame(video, time);
    } catch (e) {
      // Seek failed or was interrupted, skip this frame
      return false;
    }
  }

  /**
   * Wait for the video to be seeked and have data at the current position.
   * @param {HTMLVideoElement} video
   * @param {number} timeout - max wait time in ms
   * @returns {Promise<boolean>}
   */
  _waitForSeek(video, timeout) {
    return new Promise((resolve) => {
      if (video.readyState >= 2 && !video.seeking) {
        resolve(true);
        return;
      }

      let resolved = false;
      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          cleanup();
          resolve(false);
        }
      }, timeout);

      const onReady = () => {
        if (video.readyState >= 2 && !video.seeking && !resolved) {
          resolved = true;
          clearTimeout(timer);
          cleanup();
          resolve(true);
        }
      };

      const cleanup = () => {
        video.removeEventListener('seeked', onReady);
        video.removeEventListener('canplay', onReady);
      };

      video.addEventListener('seeked', onReady);
      video.addEventListener('canplay', onReady);

      // Check immediately in case already ready
      onReady();
    });
  }

  /**
   * Capture the current frame from the video element.
   * @param {HTMLVideoElement} video
   * @param {number} time
   * @returns {boolean}
   */
  _captureCurrentFrame(video, time) {
    if (this.destroyed) return false;
    if (video.videoWidth === 0 || video.videoHeight === 0) return false;

    const roundedTime = this._roundTime(time);
    if (this.capturedTimes.has(roundedTime)) return true;

    try {
      // Draw the video frame to the offscreen canvas
      this.captureCtx.drawImage(video, 0, 0, this.thumbWidth, this.thumbHeight);

      // Get the image data as a blob and create an ImageBitmap for efficient rendering
      // For speed, we'll store the canvas data directly as an ImageData snapshot
      const imageData = this.captureCtx.getImageData(0, 0, this.thumbWidth, this.thumbHeight);

      // Insert into sorted frames array
      this._insertFrame(roundedTime, imageData);
      this.capturedTimes.add(roundedTime);

      return true;
    } catch (e) {
      // CORS or other error
      return false;
    }
  }

  /**
   * Opportunistically capture the current frame if the preview player is ready.
   * Call this from updatePreview() when the video has seeked and is displayable.
   * This doesn't disrupt the user experience — it just grabs what's already rendered.
   *
   * @param {Object} previewPlayer
   */
  captureOpportunistic(previewPlayer) {
    if (this.destroyed || !previewPlayer) return;

    const video = previewPlayer.getVideo();
    if (!video || video.readyState < 2 || video.videoWidth === 0) return;

    const time = previewPlayer.currentTime;
    this._captureCurrentFrame(video, time);
  }

  /**
   * Insert a frame into the sorted frames array.
   * @param {number} time
   * @param {ImageData} imageData
   */
  _insertFrame(time, imageData) {
    const entry = {time, imageData};

    // Binary search for insertion point
    let low = 0;
    let high = this.frames.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (this.frames[mid].time < time) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }

    // Check for duplicate
    if (low < this.frames.length && Math.abs(this.frames[low].time - time) < 0.01) {
      return; // Already have a frame at this time
    }

    this.frames.splice(low, 0, entry);

    // Enforce max frames limit
    if (this.frames.length > this.maxFrames * 1.5) {
      this._pruneFrames();
    }
  }

  /**
   * Prune excess frames, keeping evenly distributed ones.
   */
  _pruneFrames() {
    if (this.frames.length <= this.maxFrames) return;

    const keep = this.maxFrames;
    const step = this.frames.length / keep;
    const newFrames = [];
    const newCaptured = new Set();

    for (let i = 0; i < keep; i++) {
      const idx = Math.min(Math.floor(i * step), this.frames.length - 1);
      newFrames.push(this.frames[idx]);
      newCaptured.add(this.frames[idx].time);
    }

    this.frames = newFrames;
    this.capturedTimes = newCaptured;
  }

  /**
   * Get the closest cached frame for a given time.
   * Uses binary search for O(log n) lookup.
   *
   * @param {number} time - Target time in seconds
   * @returns {{time: number, imageData: ImageData}|null}
   */
  getClosestFrame(time) {
    if (this.frames.length === 0) return null;

    // Binary search for closest time
    let low = 0;
    let high = this.frames.length - 1;

    while (low < high) {
      const mid = (low + high) >>> 1;
      if (this.frames[mid].time < time) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }

    // Check neighbors for closest match
    let best = low;
    if (best > 0) {
      const diffCurrent = Math.abs(this.frames[best].time - time);
      const diffPrev = Math.abs(this.frames[best - 1].time - time);
      if (diffPrev < diffCurrent) {
        best = best - 1;
      }
    }

    return this.frames[best];
  }

  /**
   * Render the closest cached thumbnail to a canvas element.
   *
   * @param {HTMLCanvasElement} canvas - Target canvas to render onto
   * @param {number} time - Target time in seconds
   * @returns {boolean} true if a cached frame was rendered
   */
  renderToCanvas(canvas, time) {
    const frame = this.getClosestFrame(time);
    if (!frame) return false;

    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    // Ensure canvas dimensions match
    if (canvas.width !== this.thumbWidth || canvas.height !== this.thumbHeight) {
      canvas.width = this.thumbWidth;
      canvas.height = this.thumbHeight;
    }

    ctx.putImageData(frame.imageData, 0, 0);
    return true;
  }

  /**
   * Check if we have any cached frames.
   * @returns {boolean}
   */
  hasFrames() {
    return this.frames.length > 0;
  }

  /**
   * Get the number of cached frames.
   * @returns {number}
   */
  get frameCount() {
    return this.frames.length;
  }

  /**
   * Round time to avoid duplicate captures for very close timestamps.
   * @param {number} time
   * @returns {number}
   */
  _roundTime(time) {
    return Math.round(time * 10) / 10; // Round to 0.1s precision
  }

  /**
   * Stop any ongoing extraction.
   */
  stopExtraction() {
    this.extracting = false;
    if (this.extractionTimeout !== null) {
      clearTimeout(this.extractionTimeout);
      this.extractionTimeout = null;
    }
  }

  /**
   * Clear all cached frames and free memory.
   */
  clear() {
    this.stopExtraction();
    this.frames = [];
    this.capturedTimes.clear();
  }

  /**
   * Destroy the cache and free all resources.
   */
  destroy() {
    this.destroyed = true;
    this.clear();
    this.captureCanvas = null;
    this.captureCtx = null;
  }
}
