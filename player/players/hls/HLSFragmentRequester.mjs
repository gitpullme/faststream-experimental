import {DefaultPlayerEvents} from '../../enums/DefaultPlayerEvents.mjs';
import {DownloadStatus} from '../../enums/DownloadStatus.mjs';
import {HLSDecrypter} from './HLSDecrypter.mjs';
export class HLSFragmentRequester {
  constructor(player) {
    this.player = player;
    this.decrypter = new HLSDecrypter();
  }
  destroy() {
    this.decrypter.destroy();
  }
  requestFragment(fragment, callbacks, config, priority) {
    const context = fragment.getContext();
    config = config || {};
    if (fragment.status === DownloadStatus.WAITING) {
      fragment.status = DownloadStatus.DOWNLOAD_INITIATED;
      this.player.emit(DefaultPlayerEvents.FRAGMENT_UPDATE, fragment);
    }
    const frag = fragment.getFrag();
    if (frag.decryptdata) {
      throw new Error('unexpected decryptdata');
    }
    let keyPromise;
    if (frag.fs_oldcryptdata) {
      console.log('[FS-DIAG] Fetching decryption key from:', frag.fs_oldcryptdata.uri);
      console.log('[FS-DIAG] Key method:', frag.fs_oldcryptdata.method, 'IV:', frag.fs_oldcryptdata.iv ? 'present' : 'missing');
      const toGet = {
        url: frag.fs_oldcryptdata.uri,
        rangeStart: 0,
        rangeEnd: 0,
        responseType: 'arraybuffer',
        storeRaw: true,
        headers: {
          ...config.headers,
          ...this.player.source.headers,
        },
      };
      console.log('[FS-DIAG] Key request headers:', JSON.stringify(toGet.headers));
      keyPromise = new Promise((resolve, reject) => {
        this.player.getClient().downloadManager.getFile(toGet, {
          onSuccess: async (entry) => {
            const data = await entry.getData();
            console.log('[FS-DIAG] Key fetched successfully! Size:', data?.byteLength || 0, 'bytes');
            resolve(data);
          },
          onFail: (err) => {
            console.error('[FS-DIAG] FAILED to fetch decryption key!', err);
            console.error('[FS-DIAG] Key URL was:', frag.fs_oldcryptdata.uri);
            reject(err);
          },
          onAbort: (err) => {
            console.warn('[FS-DIAG] Key fetch aborted', err);
            reject(err);
          },
        });
      });
    }
    const loader = this.player.getClient().downloadManager.getFile({
      ...context,
      config,
      headers: {
        ...config.headers,
        ...this.player.source.headers,
      },
      postProcessor: async (entry, response) => {
        if (!frag.fs_oldcryptdata) {
          return response;
        }
        console.log('[FS-DIAG] Fragment downloaded, attempting decryption...');
        const key = await keyPromise;
        const decryptdata = frag.fs_oldcryptdata;
        if (!decryptdata.iv || !key) {
          console.error('[FS-DIAG] DECRYPTION FAILED - missing data!', {
            hasIV: !!decryptdata.iv,
            hasKey: !!key,
            method: decryptdata.method,
            uri: decryptdata.uri,
          });
          this.player.emit(DefaultPlayerEvents.NEED_KEY);
          return response;
        }
        console.log('[FS-DIAG] Decrypting fragment with AES. Key size:', key.byteLength, 'IV size:', decryptdata.iv.buffer.byteLength);
        response.data = await this.decrypter.decryptAES(response.data, decryptdata.iv.buffer, key);
        console.log('[FS-DIAG] Fragment decrypted successfully!');
        return response;
      },
    }, {
      onSuccess: async (entry, xhr) => {
        let data;
        try {
          if (!callbacks.skipProcess) {
            data = await entry.getDataFromBlob();
          }
          fragment.dataSize = entry.dataSize;
        } catch (e) {
          console.error(e);
          fragment.status = DownloadStatus.DOWNLOAD_FAILED;
          fragment.failureLog = entry.failureLog; // Store failure details
          this.player.emit(DefaultPlayerEvents.FRAGMENT_UPDATE, fragment);
          callbacks.onFail(entry);
          return;
        }
        if (fragment.status !== DownloadStatus.DOWNLOAD_COMPLETE) {
          fragment.status = DownloadStatus.DOWNLOAD_COMPLETE;
          fragment.failureLog = null; // Clear failure log on success
          this.player.emit(DefaultPlayerEvents.FRAGMENT_UPDATE, fragment);
        }
        callbacks.onSuccess({
          url: entry.url,
          data: data,
        }, entry.stats, context, null);
      },
      onProgress: (stats, context2, data, xhr) => {
        if (callbacks.onProgress) callbacks.onProgress(stats, context, data, xhr);
      },
      onFail: (entry) => {
        fragment.status = DownloadStatus.DOWNLOAD_FAILED;
        fragment.failureLog = entry.failureLog; // Store failure details
        this.player.emit(DefaultPlayerEvents.FRAGMENT_UPDATE, fragment);
        callbacks.onFail(entry);
      },
      onAbort: (entry) => {
        fragment.status = DownloadStatus.WAITING;
        this.player.emit(DefaultPlayerEvents.FRAGMENT_UPDATE, fragment);
        if (callbacks.onAbort) callbacks.onAbort(entry);
      },
    }, priority);
    return loader;
  }
}
