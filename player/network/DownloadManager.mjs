import {DownloadStatus} from '../enums/DownloadStatus.mjs';
import {PlayerModes} from '../enums/PlayerModes.mjs';
import {FSBlob} from '../modules/FSBlob.mjs';
import {DownloadEntry} from './DownloadEntry.mjs';
import {StandardDownloader} from './StandardDownloader.mjs';
export class DownloadManager {
  constructor(client) {
    this.client = client;
    this.queue = [];
    this.storage = new Map();
    this.downloaders = [];
    this.paused = false;
    this.speedTestBuffer = [];
    this.speedTestSeen = [];
    this.speedTestCount = 0;
    this.testing = true;
    this.lastSpeed = 0;
    this.lastFailed = 0;
    this.failed = 0;
    this.consecutiveFailures = 0;
    this.blobStore = new FSBlob();
  }
  getCompletedEntries() {
    const entries = [];
    this.storage.forEach((entry) => {
      if (entry.status === DownloadStatus.DOWNLOAD_COMPLETE) {
        entries.push(entry);
      }
    });
    return entries;
  }
  setEntries(entries) {
    entries.forEach((entry) => {
      this.setEntry(entry);
    });
  }
  async archiveEntryData(entry) {
    if (entry.status !== DownloadStatus.DOWNLOAD_COMPLETE || entry.storeRaw || typeof entry.data === 'function') {
      return;
    }
    const identifier = this.getIdentifier(entry);
    await this.blobStore.saveBlobAsync(entry.data, identifier);
    entry.data = () => {
      return this.blobStore.getBlob(identifier);
    };
  }
  setEntry(entry) {
    const identifier = this.getIdentifier(entry);
    if (entry.status === DownloadStatus.DOWNLOAD_COMPLETE) {
      this.archiveEntryData(entry);
    } else {
      entry.setTransferFunction(this.archiveEntryData.bind(this));
    }
    this.storage.set(identifier, entry);
  }
  canGetFile(details) {
    const key = this.getIdentifier(details);
    const storedEntry = this.storage.get(key);
    if (storedEntry?.status === DownloadStatus.DOWNLOAD_COMPLETE) {
      return true;
    }
    if (this.queue.length > 0) {
      return false;
    }
    if (this.paused) return false;
    return !this.downloaders.every((downloader) => {
      return !downloader.canHandle(details);
    });
  }
  getEntry(details) {
    const key = this.getIdentifier(details);
    return this.storage.get(key);
  }
  removeFile(details) {
    const key = this.getIdentifier(details);
    const storedEntry = this.storage.get(key);
    if (storedEntry) {
      storedEntry.destroy();
      this.storage.delete(key);
      this.blobStore.deleteBlob(key);
    }
  }
  destroy() {
    this.downloaders.forEach((downloader) => {
      downloader.destroy();
    });
    this.downloaders = null;
    this.storage = null;
    this.blobStore.close();
    this.blobStore = null;
  }
  getFile(details, callbacks, priority) {
    priority = priority || 0;
    const key = this.getIdentifier(details);
    let storedEntry = this.storage.get(key);
    //  console.log("get file", key, storedEntry)
    if (!storedEntry || storedEntry.status === DownloadStatus.DOWNLOAD_FAILED) {
      storedEntry = new DownloadEntry(details);
      if (this.client?.options?.speedAcceleration) {
        storedEntry.maxEntryRetries = 15;
      }
      this.setEntry(storedEntry);
    }
    if (storedEntry.status === DownloadStatus.DOWNLOAD_COMPLETE) {
      callbacks.onSuccess(storedEntry);
      return {
        entry: storedEntry,
        abort: () => {
          // nothing
        },
        callbacks: callbacks,
      };
    }
    storedEntry.preProcessor = details.preProcessor;
    storedEntry.postProcessor = details.postProcessor;
    const watcher = {
      entry: storedEntry,
      abort: () => {
        watcher.entry.abortWatcher(watcher);
      },
      callbacks: callbacks,
    };
    storedEntry.addWatcher(watcher);
    if (storedEntry.status === DownloadStatus.ENQUEUED && storedEntry.priority < priority) {
      // remove from queue
      storedEntry.status = DownloadStatus.WAITING;
      const ind = this.queue.indexOf(storedEntry);
      if (ind !== -1) {
        this.queue.splice(ind, 1);
      }
    }
    if (storedEntry.status === DownloadStatus.WAITING) {
      storedEntry.priority = priority;
      // append to end of priority queue
      let ind = this.queue.length;
      while (ind > 0 && this.queue[ind - 1].priority < priority) {
        ind--;
      }
      this.queue.splice(ind, 0, storedEntry);
      storedEntry.status = DownloadStatus.ENQUEUED;
      this.queueNext();
    }
    return watcher;
  }
  getSpeed() {
    let totalSpeed = 0;
    this.downloaders.forEach((downloader) => {
      totalSpeed += downloader.getSpeed();
    });
    return totalSpeed;
  }
  /**
   * Calculates an adaptive timeout based on observed download speed.
   * Slow sources (e.g. torrent streams) get longer timeouts to avoid
   * prematurely killing downloads that are making progress.
   * @return {number} Timeout in milliseconds.
   */
  getAdaptiveTimeout() {
    const baseTimeout = 60000; // 60s base
    const speed = this.getSpeed(); // bytes/sec
    if (speed <= 0) return baseTimeout;
    // For very slow sources, scale timeout based on estimated download time
    // for a typical fragment (~1MB), with 3x safety margin.
    // e.g. at 50KB/s → estimated 20s → timeout 60s (base wins)
    // e.g. at 10KB/s → estimated 100s → timeout 300s (scaled)
    const typicalFragmentSize = 1000000; // 1MB
    const estimatedTime = (typicalFragmentSize / speed) * 1000;
    const timeout = Math.max(baseTimeout, estimatedTime * 3);
    return Math.min(timeout, 300000); // Cap at 5 minutes
  }
  addDownloader() {
    this.testing = false;
    this.downloaders.push(new StandardDownloader(this));
    this.client.predownloadFragments();
    this.queueNext();
  }
  removeDownloader() {
    this.testing = false;
    const downloader = this.downloaders.pop();
    downloader.abort();
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.downloaders.forEach((downloader) => {
      downloader.abort();
    });
  }
  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.client.predownloadFragments();
    for (let i = 0; i < this.downloaders.length; i++) {
      this.queueNext();
    }
  }
  removeAllDownloaders() {
    this.testing = false;
    this.downloaders.forEach((downloader) => {
      downloader.abort();
    });
    this.downloaders.length = 0;
  }
  onDownloaderFinished(downloader, entry) {
    if (this.paused) return;
    
    // Handle entry-level retry (entry will be re-queued if it has retries left)
    if (navigator.onLine && entry.status === DownloadStatus.WAITING && entry.entryRetryCount > 0) {
      // Entry wants to retry - re-queue it with a delay
      console.log(`Re-queueing entry for retry (attempt ${entry.entryRetryCount})`);
      const retryDelay = Math.min(200 * Math.pow(1.5, entry.entryRetryCount - 1), 2000);
      setTimeout(() => {
        if (entry.status === DownloadStatus.WAITING) {
          entry.priority = Math.max(entry.priority, 100); // Increase priority for retries
          let ind = this.queue.length;
          while (ind > 0 && this.queue[ind - 1].priority < entry.priority) {
            ind--;
          }
          this.queue.splice(ind, 0, entry);
          entry.status = DownloadStatus.ENQUEUED;
          this.queueNext();
        }
      }, retryDelay);
    }
    
    // Only remove downloaders on permanent failures, and only if we have multiple
    if (navigator.onLine && entry.status === DownloadStatus.DOWNLOAD_FAILED && !entry.aborted) {
      this.lastFailed = Date.now();
      this.consecutiveFailures = (this.consecutiveFailures || 0) + 1;
      
      // Only remove downloader if we have multiple failures in a row
      if (this.downloaders.length > 1 && this.consecutiveFailures >= 3) {
        const ind = this.downloaders.indexOf(downloader);
        if (ind !== -1) {
          this.downloaders.splice(ind, 1);
          this.client.resetFailed();
          console.log('Multiple consecutive failures, removing downloader');
          this.consecutiveFailures = 0;
        }
      }
    } else if (entry.status === DownloadStatus.DOWNLOAD_COMPLETE) {
      // Reset consecutive failures on success
      this.consecutiveFailures = 0;
    }
    if (this.testing) {
      const ind = this.downloaders.indexOf(downloader);
      if (ind !== -1) {
        if (entry.status === DownloadStatus.DOWNLOAD_FAILED && !entry.aborted) {
          this.failed++;
          if (this.failed >= 4) {
            console.log('Speed test failed');
            this.testing = false;
          }
        } else {
          if (!this.speedTestSeen[ind] && downloader.getSpeed()) {
            this.speedTestCount++;
          }
          this.speedTestSeen[ind] = true;
          if (this.speedTestCount >= this.downloaders.length) {
            let speed = this.getSpeed();
            this.speedTestBuffer.push(speed);
            this.speedTestSeen = [];
            this.speedTestCount = 0;
            if (this.speedTestBuffer.length >= 3) {
              speed = this.speedTestBuffer.reduce((a, b) => a + b, 0) / this.speedTestBuffer.length;
              this.speedTestBuffer = [];
              if (speed > this.lastSpeed) {
                const maxDownloaders = (this.client?.source?.mode === PlayerModes.ACCELERATED_YT) ? 1 : (this.client?.options?.maximumDownloaders || 0);
                if (this.downloaders.length < maxDownloaders) {
                  console.log('Adding downloader, speed: ' + speed);
                  this.downloaders.push(new StandardDownloader(this));
                  this.lastSpeed = speed;
                } else {
                  this.testing = false;
                  console.log('Speed test finished (maxed out), speed: ' + this.getSpeed());
                }
              } else {
                console.log('Speed test finished, speed: ' + speed);
                this.testing = false;
              }
            }
          }
        }
      }
    }
    // Torrent Mode: After speed testing completes, check if source is slow
    // and reduce parallel downloaders to avoid splitting limited bandwidth.
    // Torrent sources typically have constrained throughput — running 6
    // parallel downloads on a 200KB/s connection makes each one ~33KB/s,
    // increasing the chance of timeouts.
    if (this.client?.options?.torrentMode && !this.testing && this.downloaders.length > 2) {
      const speed = this.getSpeed();
      if (speed > 0 && speed < 200000) { // < 200KB/s total
        console.log(`Slow source detected (${Math.round(speed / 1000)}KB/s), reducing to 2 downloaders`);
        while (this.downloaders.length > 2) {
          const d = this.downloaders.pop();
          d.abort();
        }
      }
    }
    this.client.predownloadFragments();
    this.queueNext();
  }
  queueNext() {
    if (this.paused) return;
    if (this.queue.length === 0) return;
    if (this.queue[0].status !== DownloadStatus.ENQUEUED) {
      this.queue.shift();
      this.queueNext();
      return;
    }
    
    // Reduced fail cooldown and only apply to the specific failed entry, not all downloads
    const failCooldown = 300; // Reduced from 1000ms to 300ms
    const timeSinceLastFail = Date.now() - this.lastFailed;
    
    // Only apply cooldown if we have consecutive failures and it's very recent
    if (this.consecutiveFailures >= 2 && timeSinceLastFail < failCooldown) {
      if (this.failCooldown) clearTimeout(this.failCooldown);
      this.failCooldown = setTimeout(() => {
        this.queueNext();
      }, failCooldown - timeSinceLastFail);
      return;
    }
    
    const downloader = this.downloaders.find((downloader) => {
      return downloader.canHandle(this.queue[0].details);
    });
    if (downloader) {
      const entry = this.queue.shift();
      downloader.run(entry);
    }
  }
  getIdentifier(details) {
    const url = details.url;
    const rangeStart = details.rangeStart;
    const rangeEnd = details.rangeEnd;
    const responseType = details.responseType;
    return url + '::' + rangeStart + '-' + rangeEnd + '::' + responseType;
  }
  async reset() {
    this.abortAll();
    this.testing = !this.client?.options?.speedAcceleration;
    this.downloaders = [];
    this.speedTestBuffer = [];
    this.speedTestSeen = [];
    this.speedTestCount = 0;
    this.lastSpeed = 0;
    this.failed = 0;
    if (!this.dontClearStorage) {
      await this.clearStorage();
    }
    const initialDownloaders = (this.client?.options?.speedAcceleration)
      ? Math.max(2, this.client?.options?.maximumDownloaders || 6)
      : 1;
    for (let i = 0; i < initialDownloaders; i++) {
      this.downloaders?.push(new StandardDownloader(this));
    }
  }
  async setup() {
  }
  resetOverride(value) {
    this.dontClearStorage = value;
  }
  async clearStorage() {
    this.storage.clear();
    await this.blobStore.clear();
  }
  /**
   * Flushes all queued and in-flight downloads to free up downloader slots,
   * so fragments near the new seek position get priority immediately.
   * Called when the user seeks with speedAcceleration enabled.
   */
  flushForSeek() {
    // Clear the download queue (entries go back to WAITING so they can be re-queued)
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const entry = this.queue[i];
      if (entry.status === DownloadStatus.ENQUEUED) {
        entry.status = DownloadStatus.WAITING;
      }
    }
    this.queue.length = 0;
    // Abort all in-flight downloads to free downloader slots
    this.downloaders.forEach((downloader) => {
      if (downloader.entry) {
        downloader.abort();
      }
    });
  }
  abortAll() {
    this.queue.forEach((entry) => {
      entry.abort();
    });
    this.queue.length = 0;
    this.downloaders.forEach((downloader) => {
      downloader.abort();
    });
  }
  getStorageByteCount() {
    let count = 0;
    this.storage.forEach((entry) => {
      count += entry.getDataSize();
    });
    return count;
  }
}
