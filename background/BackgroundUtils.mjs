const PlayerURL = chrome.runtime.getURL('player/index.html');
export class BackgroundUtils {
  static checkMessageError(message, suppress = false) {
    if (chrome.runtime.lastError) {
      if (!suppress) console.warn(`Unable to send message '${message}'`, chrome.runtime.lastError);
    }
  }
  static checkPermissions() {
    return new Promise((resolve, reject) => {
      try {
        const checkOrigins = ['<all_urls>'];
        const checkPerms = ['storage', 'tabs', 'webRequest'];
        chrome.permissions.contains({
          origins: checkOrigins,
          permissions: checkPerms,
        }, (result) => {
          if (chrome.runtime.lastError) {
            chrome.permissions.contains({
              permissions: checkPerms,
            }, (result2) => {
              if (chrome.runtime.lastError) {
                resolve(true);
                return;
              }
              resolve(!!result2);
            });
            return;
          }
          resolve(!!result);
        });
      } catch (e) {
        // Fallback: assume permissions are granted
        resolve(true);
      }
    });
  }
  static openWelcomePageOnInstall() {
    chrome.runtime.onInstalled.addListener((object) => {
      chrome.storage.local.get('welcome', (result) => {
        if (!result || !result.welcome) {
          chrome.tabs.create({
            url: chrome.runtime.getURL('welcome.html'),
          }, (tab) => {
            chrome.storage.local.set({
              welcome: true,
            });
          });
        }
      });
    });
  }
  static updateTabIcon(tab, skipNotify) {
    clearTimeout(tab.tabIconTimeout);
    try {
      if (tab.isOn) {
        chrome.action.setBadgeText({
          text: 'On',
          tabId: tab.tabId,
        });
        chrome.action.setIcon({
          path: '/icon2_128.png',
          tabId: tab.tabId,
        });
      } else {
        chrome.action.setIcon({
          path: '/icon128.png',
          tabId: tab.tabId,
        });
        if (skipNotify) {
          chrome.action.setBadgeText({
            text: '',
            tabId: tab.tabId,
          });
        } else {
          chrome.action.setBadgeText({
            text: 'Off',
            tabId: tab.tabId,
          });
          tab.tabIconTimeout = setTimeout(() => {
            try {
              chrome.action.setBadgeText({
                text: '',
                tabId: tab.tabId,
              });
            } catch (e) {}
          }, 1000);
        }
      }
    } catch (e) {
      console.warn('Failed to update tab icon:', e);
    }
  }
  static queryTabs() {
    return new Promise((resolve, reject) => {
      chrome.tabs.query({}, (tabs) => {
        resolve(tabs);
      });
    });
  }
  static isSubtitles(ext) {
    return ext === 'vtt' || ext === 'srt';
  }
  static isUrlPlayerUrl(url) {
    return url.substring(0, PlayerURL.length) === PlayerURL;
  }
  static getPlayerUrl() {
    return PlayerURL;
  }
  static isUserScriptsAvailable() {
    try {
      if (!chrome?.userScripts || typeof chrome.userScripts.getScripts !== 'function') {
        return false;
      }
      chrome.userScripts.getScripts();
      return true;
    } catch {
      // Not available.
      return false;
    }
  }
}
