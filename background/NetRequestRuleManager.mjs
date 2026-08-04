export class RuleEntry {
  constructor(id, filter, tabId, commands, isSubtitle) {
    this.id = id;
    this.filter = filter;
    this.tabId = tabId;
    this.commands = commands;
    this.isSubtitle = isSubtitle || false;
    this.expiresAt = Date.now() + 1000 * 300; // 5 minutes
  }
}
export class RuleManager {
  constructor() {
    this.idStart = 10 + Math.floor(Math.random() * 1000) * 1000;
    this.currentRuleID = this.idStart;
    this.rules = [];
    this.isLoopRunning = false;
    this.dumpRules();
  }
  getInsertionIndex(id) {
    // use binary search
    let min = 0;
    let max = this.rules.length - 1;
    let mid = 0;
    while (min <= max) {
      mid = Math.floor((min + max) / 2);
      if (this.rules[mid].id < id) {
        min = mid + 1;
      } else if (this.rules[mid].id > id) {
        max = mid - 1;
      } else {
        return -1;
      }
    }
    return min;
  }
  startLoop() {
    if (this.isLoopRunning) return;
    this.isLoopRunning = true;
    this.mainLoop();
  }
  mainLoop() {
    if (this.rules.length === 0) {
      this.isLoopRunning = false;
      return;
    }
    setTimeout(() => this.mainLoop(), 1000);
    this.filterRules();
  }
  async filterRules() {
    const now = Date.now();
    const removed = [];
    this.rules = this.rules.filter((rule) => {
      if (rule.expiresAt < now) {
        removed.push(rule);
        return false;
      }
      return true;
    });
    return chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: removed.map((rule) => rule.id),
    });
  }
  areCommandsEqual(cmd1, cmd2) {
    if (cmd1.length !== cmd2.length) return false;
    for (let i = 0; i < cmd1.length; i++) {
      if (cmd1[i].header !== cmd2[i].header || cmd1[i].operation !== cmd2[i].operation || cmd1[i].value !== cmd2[i].value) {
        return false;
      }
    }
    return true;
  }
  cleanReferer(value) {
    try {
      const parsed = new URL(value);
      return parsed.origin + '/';
    } catch (e) {
      return value;
    }
  }
  async addHeaderRule(url, tabId, requestHeaderCommands, isSubtitle) {
    let filter;
    if (isSubtitle) {
      // For subtitles, use the exact URL path without query params to avoid global conflicts
      filter = url.split('?')[0].replace('https://', '').replace('http://', '');
    } else {
      // For video streams, use host-level matching to cover segments, playlists, and keys
      try {
        filter = new URL(url).hostname;
      } catch (e) {
        filter = url.replace('https://', '').replace('http://', '').split('/')[0].split('?')[0];
      }
    }

    const cleanedHeaderCommands = requestHeaderCommands.map((cmd) => {
      if (cmd.header.toLowerCase() === 'referer' && cmd.value) {
        return {
          ...cmd,
          value: this.cleanReferer(cmd.value),
        };
      }
      return cmd;
    });

    const hasOriginOrReferer = cleanedHeaderCommands.some(
      (cmd) => cmd.header.toLowerCase() === 'origin' || cmd.header.toLowerCase() === 'referer'
    );
    const hasSecFetchSite = cleanedHeaderCommands.some(
      (cmd) => cmd.header.toLowerCase() === 'sec-fetch-site'
    );
    if (hasOriginOrReferer && !hasSecFetchSite) {
      cleanedHeaderCommands.push({operation: 'set', header: 'sec-fetch-site', value: 'cross-site'});
    }

    // Check if an identical active rule already exists to avoid duplication
    const existingRule = this.rules.find((rule) => {
      return rule.filter === filter && this.areCommandsEqual(rule.commands, cleanedHeaderCommands);
    });

    if (existingRule) {
      existingRule.expiresAt = Date.now() + 1000 * 300; // Extend expiration
      return existingRule;
    }

    const rule = new RuleEntry(this.getNextID(), filter, tabId, cleanedHeaderCommands, isSubtitle);
    // insert rule in order
    const index = this.getInsertionIndex(rule.id);
    if (index === -1) throw new Error('Rule already exists');
    this.rules.splice(index, 0, rule);
    const ruleObj = {
      id: rule.id,
      priority: isSubtitle ? 2 : 1, // Prioritize subtitle rules if there's any path overlap
      action: {
        type: 'modifyHeaders',
        requestHeaders: cleanedHeaderCommands,
      },
      condition: {
        urlFilter: '||' + filter,
      },
    };
    await chrome.declarativeNetRequest.updateSessionRules({
      addRules: [ruleObj],
    });
    this.startLoop();
    return rule;
  }
  getNextID() {
    return this.currentRuleID++;
  }
  async dumpRules() {
    const rules = await chrome.declarativeNetRequest.getSessionRules();
    return chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: rules.map((rule) => rule.id),
    });
  }
}
