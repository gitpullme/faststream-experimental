import {DefaultPlayerEvents} from '../../enums/DefaultPlayerEvents.mjs';
import {DownloadStatus} from '../../enums/DownloadStatus.mjs';
import {ReferenceTypes} from '../../enums/ReferenceTypes.mjs';
import {AudioLevel, VideoLevel} from '../Levels.mjs';
import {EmitterRelay, EventEmitter} from '../../modules/eventemitter.mjs';
import {Hls} from '../../modules/hls.mjs';
import {Utils} from '../../utils/Utils.mjs';
import {VideoUtils} from '../../utils/VideoUtils.mjs';
import {HLSFragment} from './HLSFragment.mjs';
import {HLSFragmentRequester} from './HLSFragmentRequester.mjs';
import {HLSLoaderFactory} from './HLSLoader.mjs';
export default class HLSPlayer extends EventEmitter {
  constructor(client, config) {
    super();
    this.client = client;
    this.isPreview = config?.isPreview || false;
    this.isAudioOnly = config?.isAudioOnly || false;
    this.defaultQuality = client.options.defaultQuality || 'Auto';
    this.source = null;
    this.activeRequests = [];
    this.fragmentRequester = new HLSFragmentRequester(this);
    this.video = document.createElement(this.isAudioOnly ? 'audio' : 'video');
    if (!Hls.isSupported()) {
      throw new Error('HLS Not supported');
    }
    const workerLocation = 'modules/hls.worker.js';
    const split = import.meta.url.split('/');
    const basePath = split.slice(0, split.length - 3).join('/');
    const workerPath = `${basePath}/${workerLocation}`;
    /**
     * @type {Hls}
     */
    this.hls = new Hls({
      autoStartLoad: false,
      startPosition: -1,
      debug: false,
      capLevelOnFPSDrop: false,
      capLevelToPlayerSize: true,
      defaultAudioCodec: undefined,
      initialLiveManifestSize: 1,
      maxBufferLength: this.isPreview ? 1 : 10,
      maxMaxBufferLength: this.isPreview ? 1 : 10,
      backBufferLength: this.isPreview ? 0 : 10,
      maxBufferSize: this.isPreview ? 0 : (1000 * 1000),
      maxBufferHole: 0.8,
      highBufferWatchdogPeriod: 1,
      nudgeOffset: 0.2,
      nudgeMaxRetry: 10,
      maxFragLookUpTolerance: 0.25,
      liveSyncDurationCount: 2,
      liveMaxLatencyDurationCount: 10,
      liveDurationInfinity: true,
      enableWorker: true,
      workerPath: workerPath,
      enableSoftwareAES: true,
      startFragPrefetch: false,
      testBandwidth: false,
      progressive: false,
      lowLatencyMode: true,
      fpsDroppedMonitoringPeriod: 5000,
      fpsDroppedMonitoringThreshold: 0.2,
      appendErrorMaxRetry: 5,
      // eslint-disable-next-line new-cap
      loader: HLSLoaderFactory(this),
      enableDateRangeMetadataCues: true,
      enableEmsgMetadataCues: true,
      enableID3MetadataCues: true,
      enableWebVTT: true,
      enableIMSC1: true,
      enableCEA708Captions: true,
      stretchShortVideoTrack: false,
      maxAudioFramesDrift: 1,
      forceKeyFrameOnDiscontinuity: true,
      abrEwmaFastLive: 3.0,
      abrEwmaSlowLive: 9.0,
      abrEwmaFastVoD: 3.0,
      abrEwmaSlowVoD: 9.0,
      abrEwmaDefaultEstimate: 5000000,
      abrBandWidthFactor: 0.95,
      abrBandWidthUpFactor: 0.7,
      abrMaxWithRealBitrate: false,
      maxStarvationDelay: 4,
      maxLoadingDelay: 4,
      minAutoBitrate: 0,
      emeEnabled: false,
      licenseXhrSetup: undefined,
      drmSystems: {},
      drmSystemOptions: {},
      // requestMediaKeySystemAccessFunc: requestMediaKeySystemAccess,
      cmcd: undefined,
    });
  }
  canSave() {
    const frags = this.client.getFragments(this.getCurrentVideoLevelID());
    if (!frags) {
      return {
        canSave: false,
        isComplete: false,
      };
    }
    let incomplete = false;
    for (let i = 0; i < frags.length; i++) {
      if (frags[i] && frags[i].status !== DownloadStatus.DOWNLOAD_COMPLETE) {
        incomplete = true;
        break;
      }
    }
    return {
      canSave: true,
      isComplete: !incomplete,
    };
  }
  async saveVideo(options) {
    const fragments = this.client.getFragments(this.getCurrentVideoLevelID()) || [];
    const audioFragments = this.client.getFragments(this.getCurrentAudioLevelID()) || [];
    let zippedFragments = Utils.zipTimedFragments([fragments, audioFragments]);
    if (options.partialSave) {
      zippedFragments = zippedFragments.filter((data) => {
        return data.fragment.status === DownloadStatus.DOWNLOAD_COMPLETE;
      });
    }
    zippedFragments.forEach((data) => {
      data.fragment.addReference(ReferenceTypes.SAVER);
      data.getEntry = async () => {
        if (data.fragment.status !== DownloadStatus.DOWNLOAD_COMPLETE) {
          while (true) {
            try {
              await this.downloadFragment(data.fragment, -1);
              break;
            } catch (e) {
              if (e.message !== 'Aborted download') {
                throw e;
              }
            }
          }
        }
        data.fragment.removeReference(ReferenceTypes.SAVER);
        return this.client.downloadManager.getEntry(data.fragment.getContext());
      };
    });
    const level = this.hls.levels[this.getIndexes(this.getCurrentVideoLevelID()).levelID];
    const audioLevel = this.hls.audioTracks[this.hls.audioTrack];
    let levelInitData = null;
    let audioLevelInitData = null;
    if (fragments[-1]) {
      levelInitData = new Uint8Array(await this.client.downloadManager.getEntry(fragments[-1].getContext()).getDataFromBlob());
    }
    if (audioFragments[-1]) {
      audioLevelInitData = new Uint8Array(await this.client.downloadManager.getEntry(audioFragments[-1].getContext()).getDataFromBlob());
    }
    try {
      if (levelInitData && audioLevelInitData) {
        const {MP4Merger} = await import('../../modules/dash2mp4/mp4merger.mjs');
        const mp4merger = new MP4Merger(options.registerCancel);
        mp4merger.on('progress', (progress) => {
          if (options?.onProgress) {
            options.onProgress(progress);
          }
        });
        const blob = await mp4merger.convert(level.details.totalduration, levelInitData.buffer, audioLevel.details.totalduration, audioLevelInitData.buffer, zippedFragments);
        return {
          extension: 'mp4',
          blob: blob,
        };
      } else {
        if (levelInitData || audioLevelInitData) {
          console.warn('Unexpected init data');
        }
        const {HLS2MP4} = await import('../../modules/hls2mp4/hls2mp4.mjs');
        const hls2mp4 = new HLS2MP4(options.registerCancel);
        hls2mp4.on('progress', (progress) => {
          if (options?.onProgress) {
            options.onProgress(progress);
          }
        });
        const blob = await hls2mp4.convert(level, levelInitData, audioLevel, audioLevelInitData, zippedFragments);
        return {
          extension: 'mp4',
          blob: blob,
        };
      }
    } catch (e) {
      zippedFragments.forEach((data) => {
        data.fragment.removeReference(ReferenceTypes.SAVER);
      });
      throw e;
    }
  }
  load() {
    this.hls.startLoad();
  }
  getClient() {
    return this.client;
  }
  async setup() {
    this.hls.attachMedia(this.video);
    await new Promise((resolve, reject) => {
      this.hls.on(Hls.Events.MEDIA_ATTACHED, function() {
        resolve();
      });
    });
    const preEvents = new EventEmitter();
    const emitterRelay = new EmitterRelay([preEvents, this]);
    VideoUtils.addPassthroughEventListenersToVideo(this.video, emitterRelay);
    this.hls.on(Hls.Events.MANIFEST_PARSED, (event, data) => {
      this.emit(DefaultPlayerEvents.MANIFEST_PARSED);
      const levels = this.getVideoLevels();
      const chosenLevel = this.client.getLevelManager().pickVideoLevel(Array.from(levels.values()));
      if (chosenLevel) {
        this.setCurrentVideoLevelID(chosenLevel.id);
      }
      const audioLevels = this.getAudioLevels();
      const chosenAudioLevel = this.client.getLevelManager().pickAudioLevel(Array.from(audioLevels.values()));
      if (chosenAudioLevel) {
        this.setCurrentAudioLevelID(chosenAudioLevel.id);
      }
      this.hls.subtitleDisplay = false;
      this.hls.subtitleTrack = -1;
      this.load();
    });
    this.hls.on(Hls.Events.LEVEL_UPDATED, (a, data) => {
      this.trackUpdated(data.details, 0);
    });
    this.hls.on(Hls.Events.AUDIO_TRACK_UPDATED, (a, data) => {
      this.trackUpdated(data.details, 1);
    });
    // Auto-recover from hls.js fatal errors
    this.hls.on(Hls.Events.ERROR, (event, data) => {
      if (data.fatal) {
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          this.hls.recoverMediaError();
        } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR && this.isLive) {
          this.hls.startLoad();
        }
      }
    });
  }
  trackUpdated(levelDetails, trackID) {
    levelDetails.trackID = trackID;
    let time = 0;
    levelDetails.fragments.forEach((fragment, i) => {
      const identifier = this.getIdentifier(levelDetails.trackID, fragment.level);
      if (fragment.initSegment && i === 0) {
        fragment.initSegment.trackID = levelDetails.trackID;
        if (!this.client.getFragment(identifier, -1)) {
          this.client.makeFragment(identifier, -1, new HLSFragment(fragment.initSegment, 0, 0));
        }
      }
      if (fragment.encrypted) {
        console.warn('[FS-DIAG] Encrypted fragment detected!', {
          sn: fragment.sn,
          hasDecryptdata: !!fragment.decryptdata,
          hasLevelkeys: !!fragment.levelkeys,
          method: fragment.decryptdata?.method || 'unknown',
          keyUri: fragment.decryptdata?.uri || 'none',
          keyFormat: fragment.decryptdata?.keyFormat || 'none',
          levelkeysEntries: fragment.levelkeys ? Object.keys(fragment.levelkeys) : [],
        });
        if (fragment.decryptdata && fragment.levelkeys) {
          fragment.fs_oldcryptdata = fragment.decryptdata;
          fragment.fs_oldlevelKeys = fragment.levelkeys;
          console.log('[FS-DIAG] AES-128 encryption saved for manual decryption. Key URI:', fragment.decryptdata.uri);
        } else {
          console.error('[FS-DIAG] Cannot handle encryption! No decryptdata/levelkeys. This is likely SAMPLE-AES or EME-based DRM.');
          this.emit(DefaultPlayerEvents.NEED_KEY);
        }
        fragment.levelkeys = null;
        fragment._decryptdata = null;
        void fragment.decryptdata;
      }
      const start = time;
      time += fragment.duration;
      const end = time;
      fragment.levelIdentifier = identifier;
      fragment.trackID = levelDetails.trackID;
      if (!this.client.getFragment(identifier, fragment.sn)) {
        this.client.makeFragment(identifier, fragment.sn, new HLSFragment(fragment, start, end));
      }
    });
  }
  getVideo() {
    return this.video;
  }
  getIdentifier(trackID, levelID) {
    return `${trackID}:${levelID}`;
  }
  getIndexes(identifier) {
    const parts = identifier.split(':');
    return {
      trackID: parseInt(parts[0]),
      levelID: parseInt(parts[1]),
    };
  }
  async setSource(source) {
    this.source = source;
    console.log('[FS-DIAG] HLS loading source URL:', source.url);
    console.log('[FS-DIAG] Source headers:', JSON.stringify(source.headers));
    console.log('[FS-DIAG] Source mode:', source.mode);
    this.hls.loadSource(source.url);
  }
  getSource() {
    return this.source;
  }
  downloadFragment(fragment, priority) {
    return new Promise((resolve, reject) => {
      this.fragmentRequester.requestFragment(fragment, {
        skipProcess: true,
        onProgress: (e) => {
        },
        onSuccess: (e) => {
          resolve();
        },
        onFail: (e) => {
          reject(new Error('Failed to download fragment'));
        },
        onAbort: (e) => {
          reject(new Error('Aborted download'));
        },
      }, null, priority);
    });
  }
  get buffered() {
    return this.video.buffered;
  }
  async play() {
    return this.video.play();
  }
  async pause() {
    return this.video.pause();
  }
  destroy() {
    this.fragmentRequester.destroy();
    this.hls.destroy();
    VideoUtils.destroyVideo(this.video);
    this.video = null;
    this.emit(DefaultPlayerEvents.DESTROYED);
  }
  set currentTime(value) {
    if (this.isPreview && this.activeRequests.length > 0 && !VideoUtils.isBuffered(this.video.buffered, value)) {
      this.activeRequests.forEach((loader) => {
        loader.abort();
      });
      this.activeRequests.length = 0;
    }
    this.video.currentTime = value;
  }
  get currentTime() {
    return this.video.currentTime;
  }
  get readyState() {
    return this.video.readyState;
  }
  get paused() {
    return this.video.paused;
  }
  getVideoLevels() {
    const result = new Map();
    this.hls.levels.forEach((level, index) => {
      const identifier = this.getIdentifier(0, index);
      result.set(identifier, new VideoLevel({
        id: identifier,
        width: level.width,
        height: level.height,
        bitrate: level.bitrate,
        mimeType: null,
        language: null,
        videoCodec: level.videoCodec || null,
        audioCodec: level.audioCodec || null,
      }));
    });
    return result;
  }
  getAudioLevels() {
    const result = new Map();
    this.hls.audioTracks.forEach((track, index) => {
      const identifier = this.getIdentifier(1, index);
      result.set(identifier, new AudioLevel({
        id: identifier,
        bitrate: track.bitrate,
        mimeType: null,
        language: track.lang,
        audioCodec: track.audioCodec ? `audio/mp4; codecs="${track.audioCodec}"` : null,
      }));
    });
    return result;
  }
  getCurrentVideoLevelID() {
    let level = this.hls.currentLevel === -1 ? this.hls.loadLevel : this.hls.currentLevel;
    if (level === -1) {
      level = null;
    }
    return this.getIdentifier(0, level);
  }
  setCurrentVideoLevelID(value) {
    if (value === null) return;
    this.hls.currentLevel = this.getIndexes(value).levelID;
  }
  get duration() {
    return this.video.duration;
  }
  get isLive() {
    try {
      const level = this.hls.levels[this.hls.currentLevel >= 0 ? this.hls.currentLevel : this.hls.loadLevel];
      return level?.details?.live === true;
    } catch (e) {
      return false;
    }
  }
  /**
   * Recovers a stalled live stream from the current position.
   * Priority: resume from where we stopped > jump buffer gap > restart load.
   * Only jumps to live edge as absolute last resort after many failures.
   * @param {number} failCount - Number of consecutive recovery attempts so far.
   * @return {boolean} True if recovery was attempted.
   */
  recoverLive(failCount) {
    if (!this.isLive) return false;
    try {
      const video = this.video;
      const currentTime = video.currentTime;
      const buffered = video.buffered;

      // Check if we have buffered data at or near current position
      let bufferEnd = 0;
      for (let i = 0; i < buffered.length; i++) {
        if (buffered.start(i) <= currentTime + 0.3 && buffered.end(i) > currentTime) {
          bufferEnd = buffered.end(i);
          break;
        }
      }

      // Strategy 1: We have buffer — just nudge and play
      if (bufferEnd > currentTime) {
        video.currentTime = currentTime + 0.05;
        video.play().catch(() => {});
        return true;
      }

      // Strategy 2: Jump over small buffer gap
      for (let i = 0; i < buffered.length; i++) {
        const start = buffered.start(i);
        if (start > currentTime && start - currentTime < 2) {
          video.currentTime = start + 0.05;
          video.play().catch(() => {});
          return true;
        }
      }

      // Strategy 3: No buffer available — restart loading from current position
      if (failCount >= 2) {
        this.hls.startLoad(Math.max(0, currentTime - 0.5));
      }

      // Strategy 4: After 3+ failures, jump to live edge
      if (failCount >= 3) {
        const liveSyncPos = this.hls.liveSyncPosition;
        if (liveSyncPos && isFinite(liveSyncPos) && liveSyncPos > currentTime + 1) {
          video.currentTime = liveSyncPos;
          this.hls.startLoad(liveSyncPos);
        }
      }
      return true;
    } catch (e) {
      return false;
    }
  }
  /**
   * Gets the amount of buffer ahead of the current playback position.
   * @return {number} Seconds of buffer ahead, or 0 if none.
   */
  getLiveBufferAhead() {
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
  get currentFragment() {
    if (!this.hls.streamController.currentFrag) return null;
    return this.client.getFragment(this.getIdentifier(0, this.hls.streamController.currentFrag.level), this.hls.streamController.currentFrag.sn);
  }
  getCurrentAudioLevelID() {
    return this.hls.audioTrack === -1 ? null : this.getIdentifier(1, this.hls.audioTrack);
  }
  setCurrentAudioLevelID(value) {
    if (value === null) return;
    this.hls.audioTrack = this.getIndexes(value).levelID;
  }
  get currentAudioFragment() {
    const frags = this.client.getFragments(this.getCurrentAudioLevelID());
    if (!frags) return null;
    const time = this.currentTime;
    return frags.find((frag) => {
      if (!frag) return false;
      return time >= frag.start && time < frag.end;
    });
  }
  get volume() {
    return this.video.volume;
  }
  set volume(value) {
    this.video.volume = value;
    if (value === 0) this.video.muted = true;
    else this.video.muted = false;
  }
  get playbackRate() {
    return this.video.playbackRate;
  }
  set playbackRate(value) {
    this.video.playbackRate = value;
  }
}
