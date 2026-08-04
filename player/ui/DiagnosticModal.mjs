import {DOMElements} from './DOMElements.mjs';

/**
 * Diagnostic modal that displays comprehensive playback diagnostics
 */
export class DiagnosticModal {
  constructor(client) {
    this.client = client;
    this.modal = null;
    this.isVisible = false;
    this.currentTab = 'overview';
    this.diagnostics = null;
    this.tabListenersSetup = false;
    this.escHandler = null;
  }

  createModal() {
    if (this.modal) return;

    const modal = document.createElement('div');
    modal.className = 'diagnostic-modal';
    modal.innerHTML = `
      <div class="diagnostic-overlay"></div>
      <div class="diagnostic-container">
        <div class="diagnostic-header">
          <h2>🔍 Playback Diagnostics</h2>
          <div class="diagnostic-actions">
            <button class="diagnostic-refresh" title="Refresh diagnostics">
              <span>🔄</span> Refresh
            </button>
            <button class="diagnostic-export-json" title="Export as JSON">
              <span>📋</span> Copy JSON
            </button>
            <button class="diagnostic-export-text" title="Export as Text">
              <span>📄</span> Copy Text
            </button>
            <button class="diagnostic-show-raw" title="Show raw data for manual copy">
              <span>📝</span> Show Raw
            </button>
            <button class="diagnostic-close" title="Close (ESC)">✕</button>
          </div>
        </div>
        
        <div class="diagnostic-tabs">
          <button class="diagnostic-tab active" data-tab="overview">Overview</button>
          <button class="diagnostic-tab" data-tab="recommendations">Recommendations</button>
          <button class="diagnostic-tab" data-tab="player">Player State</button>
          <button class="diagnostic-tab" data-tab="network">Network</button>
          <button class="diagnostic-tab" data-tab="fragments">Fragments</button>
          <button class="diagnostic-tab" data-tab="environment">Environment</button>
          <button class="diagnostic-tab" data-tab="capabilities">Capabilities</button>
          <button class="diagnostic-tab" data-tab="codecs">Codecs</button>
          <button class="diagnostic-tab" data-tab="performance">Performance</button>
          <button class="diagnostic-tab" data-tab="logs">Logs & Rules</button>
        </div>
        
        <div class="diagnostic-content">
          <div class="diagnostic-loading">Running diagnostics...</div>
        </div>
      </div>
    `;

    DOMElements.playerContainer.appendChild(modal);
    this.modal = modal;

    // Event listeners
    modal.querySelector('.diagnostic-close').addEventListener('click', () => this.hide());
    modal.querySelector('.diagnostic-refresh').addEventListener('click', () => this.refresh());
    modal.querySelector('.diagnostic-export-json').addEventListener('click', () => this.exportJSON());
    modal.querySelector('.diagnostic-export-text').addEventListener('click', () => this.exportText());
    modal.querySelector('.diagnostic-show-raw').addEventListener('click', () => this.showRawData());
    modal.querySelector('.diagnostic-overlay').addEventListener('click', () => this.hide());
    
    // ESC key to close - use arrow function to preserve 'this'
    this.escHandler = (e) => {
      if (e.key === 'Escape' && this.isVisible) {
        this.hide();
      }
    };
    document.addEventListener('keydown', this.escHandler);
    
    // Prevent video controls from receiving events
    modal.addEventListener('click', (e) => e.stopPropagation());
    modal.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  async show() {
    this.createModal();
    this.isVisible = true;
    this.modal.style.display = 'block';
    
    // Set up tab event listeners if not already done
    this.setupTabListeners();
    
    await this.runDiagnostics();
  }

  setupTabListeners() {
    if (this.tabListenersSetup) return;
    
    const tabs = this.modal.querySelectorAll('.diagnostic-tab');
    tabs.forEach(tab => {
      tab.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const tabName = e.currentTarget.dataset.tab;
        if (tabName) {
          this.switchTab(tabName);
        }
      });
    });
    
    this.tabListenersSetup = true;
  }

  hide() {
    if (this.modal) {
      this.modal.style.display = 'none';
      this.isVisible = false;
    }
  }

  async refresh() {
    const content = this.modal.querySelector('.diagnostic-content');
    content.innerHTML = '<div class="diagnostic-loading">Running diagnostics...</div>';
    await this.runDiagnostics();
  }

  async runDiagnostics() {
    try {
      console.log('[Diagnostics] Starting diagnostic scan...');
      const diagnostics = await this.client.diagnosticEngine.runDiagnostics();
      this.diagnostics = diagnostics;
      console.log('[Diagnostics] Scan complete:', diagnostics);
      this.renderContent();
    } catch (error) {
      console.error('[Diagnostics] Error during scan:', error);
      const content = this.modal.querySelector('.diagnostic-content');
      content.innerHTML = `
        <div class="diagnostic-error">
          <h3>❌ Diagnostic Error</h3>
          <p>${this.escapeHtml(error.message)}</p>
          <pre>${this.escapeHtml(error.stack || '')}</pre>
        </div>
      `;
    }
  }

  switchTab(tabName) {
    if (!this.diagnostics) {
      console.warn('No diagnostics data available yet');
      return;
    }
    
    this.currentTab = tabName;
    
    // Update tab buttons
    const tabs = this.modal.querySelectorAll('.diagnostic-tab');
    tabs.forEach(tab => {
      const isActive = tab.dataset.tab === tabName;
      if (isActive) {
        tab.classList.add('active');
      } else {
        tab.classList.remove('active');
      }
    });
    
    // Render content for selected tab
    this.renderContent();
  }

  renderContent() {
    if (!this.diagnostics) {
      console.warn('[Diagnostics] renderContent called but no diagnostics data');
      return;
    }
    
    const content = this.modal.querySelector('.diagnostic-content');
    if (!content) {
      console.error('[Diagnostics] Content container not found');
      return;
    }
    
    console.log('[Diagnostics] Rendering tab:', this.currentTab);
    
    switch (this.currentTab) {
      case 'overview':
        content.innerHTML = this.renderOverview();
        break;
      case 'recommendations':
        content.innerHTML = this.renderRecommendations();
        break;
      case 'player':
        content.innerHTML = this.renderPlayerState();
        break;
      case 'network':
        content.innerHTML = this.renderNetwork();
        break;
      case 'fragments':
        content.innerHTML = this.renderFragments();
        break;
      case 'environment':
        content.innerHTML = this.renderEnvironment();
        break;
      case 'capabilities':
        content.innerHTML = this.renderCapabilities();
        break;
      case 'codecs':
        content.innerHTML = this.renderCodecs();
        break;
      case 'performance':
        content.innerHTML = this.renderPerformance();
        break;
      case 'logs':
        content.innerHTML = this.renderLogs();
        break;
      default:
        content.innerHTML = '<div>Tab not found</div>';
    }
  }

  renderOverview() {
    const d = this.diagnostics;
    if (!d) return '<div class="diagnostic-error"><h3>No diagnostics data available</h3></div>';

    const recommendations = Array.isArray(d.recommendations) ? d.recommendations : [];
    const criticalRecs = recommendations.filter(r => r.severity === 'critical');
    const warningRecs = recommendations.filter(r => r.severity === 'warning');
    
    let html = '<div class="diagnostic-section">';
    
    // Status summary
    html += '<div class="status-cards">';
    
    // Player status
    const playerOk = d.playerState && !d.playerState.error && d.playerState.hasPlayer && d.playerState.sourceInfo;
    html += `
      <div class="status-card ${playerOk ? 'ok' : 'error'}">
        <div class="status-icon">${playerOk ? '✅' : '❌'}</div>
        <div class="status-label">Player</div>
        <div class="status-value">${playerOk ? 'Ready' : 'Not Ready'}</div>
      </div>
    `;
    
    // Network status
    const networkOk = d.network && !d.network.error && d.network.failedRequests === 0;
    const networkFailedCount = d.network && !d.network.error ? d.network.failedRequests : 'N/A';
    html += `
      <div class="status-card ${networkOk ? 'ok' : 'warning'}">
        <div class="status-icon">${networkOk ? '✅' : '⚠️'}</div>
        <div class="status-label">Network</div>
        <div class="status-value">${networkFailedCount} Failed</div>
      </div>
    `;
    
    // Fragments status
    const fragmentsOk = !d.fragments || d.fragments.error || !d.fragments.available || d.fragments.totals.failed === 0;
    const fragmentsVal = d.fragments && !d.fragments.error && d.fragments.available ? 
      `${d.fragments.totals.complete}/${d.fragments.totals.total}` : 'N/A';
    html += `
      <div class="status-card ${fragmentsOk ? 'ok' : 'error'}">
        <div class="status-icon">${fragmentsOk ? '✅' : '❌'}</div>
        <div class="status-label">Fragments</div>
        <div class="status-value">${fragmentsVal}</div>
      </div>
    `;
    
    // Browser support
    const browserOk = d.capabilities && !d.capabilities.error && d.capabilities.mse && d.capabilities.webAudio;
    html += `
      <div class="status-card ${browserOk ? 'ok' : 'error'}">
        <div class="status-icon">${browserOk ? '✅' : '❌'}</div>
        <div class="status-label">Browser</div>
        <div class="status-value">${browserOk ? 'Supported' : 'Issues'}</div>
      </div>
    `;
    
    html += '</div>'; // status-cards
    
    // Deep Playback Observations
    const observations = Array.isArray(d.observations) ? d.observations : [];
    if (observations.length > 0) {
      html += '<div class="diagnostic-subsection observations-issues" style="background: rgba(255, 193, 7, 0.1); border-left: 4px solid #ffc107; padding: 12px; margin-bottom: 16px; border-radius: 4px;">';
      html += '<h3>🔍 Deep Playback Observations</h3>';
      html += '<ul class="issue-list" style="list-style-type: none; padding-left: 0; margin-top: 8px;">';
      observations.forEach(obs => {
        const icon = obs.severity === 'critical' ? '🔴' : '🟡';
        html += `<li style="margin-bottom: 10px; line-height: 1.4;"><strong style="font-size: 1.05em;">${icon} ${obs.message}</strong>`;
        if (obs.details) {
          html += `<br><span style="font-family: monospace; font-size: 0.9em; color: #888; background: rgba(0,0,0,0.2); padding: 2px 6px; border-radius: 3px; display: inline-block; margin-top: 4px; word-break: break-all;">${this.escapeHtml(obs.details)}</span>`;
        }
        html += `</li>`;
      });
      html += '</ul></div>';
    }
    
    // Critical issues
    if (criticalRecs.length > 0) {
      html += '<div class="diagnostic-subsection critical-issues">';
      html += '<h3>🚨 Critical Issues</h3>';
      html += '<ul class="issue-list">';
      criticalRecs.forEach(rec => {
        html += `<li><strong>${rec.issue}</strong><br>${rec.solution}</li>`;
      });
      html += '</ul></div>';
    }
    
    // Warnings
    if (warningRecs.length > 0) {
      html += '<div class="diagnostic-subsection warnings">';
      html += '<h3>⚠️ Warnings</h3>';
      html += '<ul class="issue-list">';
      warningRecs.slice(0, 5).forEach(rec => {
        html += `<li><strong>${rec.issue}</strong><br>${rec.solution}</li>`;
      });
      html += '</ul></div>';
    }
    
    // Quick stats
    html += '<div class="diagnostic-subsection">';
    html += '<h3>📊 Quick Stats</h3>';
    html += '<table class="stats-table">';
    if (d.environment && !d.environment.error) {
      html += `<tr><td>Browser:</td><td>${d.environment.browser} ${d.environment.browserVersion}</td></tr>`;
      html += `<tr><td>Platform:</td><td>${d.environment.platform}</td></tr>`;
      html += `<tr><td>Incognito:</td><td>${d.environment.isIncognito ? '⚠️ Yes' : 'No'}</td></tr>`;
    } else if (d.environment && d.environment.error) {
      html += `<tr><td>Environment Error:</td><td class="error-text">${d.environment.error}</td></tr>`;
    }
    
    if (d.playerState && !d.playerState.error) {
      if (d.playerState.sourceInfo) {
        html += `<tr><td>Mode:</td><td>${d.playerState.sourceInfo.modeString}</td></tr>`;
      }
      if (d.playerState.videoElement && !d.playerState.videoElement.error) {
        html += `<tr><td>Ready State:</td><td>${d.playerState.videoElement.readyStateString}</td></tr>`;
        html += `<tr><td>Resolution:</td><td>${d.playerState.videoElement.videoWidth}x${d.playerState.videoElement.videoHeight}</td></tr>`;
      }
    } else if (d.playerState && d.playerState.error) {
      html += `<tr><td>Player State Error:</td><td class="error-text">${d.playerState.error}</td></tr>`;
    }
    html += '</table>';
    html += '</div>'; // subsection
    
    html += '</div>'; // section
    return html;
  }

  renderRecommendations() {
    const d = this.diagnostics;
    if (!d || !Array.isArray(d.recommendations)) {
      return '<div class="diagnostic-error"><h3>No recommendations available</h3></div>';
    }
    
    if (d.recommendations.length === 0) {
      return `
        <div class="diagnostic-empty">
          <div class="empty-icon">✅</div>
          <h3>No Issues Detected</h3>
          <p>Everything looks good! The player is functioning normally.</p>
        </div>
      `;
    }
    
    let html = '<div class="diagnostic-section">';
    
    const bySeverity = {
      critical: d.recommendations.filter(r => r.severity === 'critical'),
      warning: d.recommendations.filter(r => r.severity === 'warning'),
      info: d.recommendations.filter(r => r.severity === 'info')
    };
    
    for (const severity in bySeverity) {
      if (bySeverity[severity].length === 0) continue;
      
      const icon = severity === 'critical' ? '🚨' : severity === 'warning' ? '⚠️' : 'ℹ️';
      const className = severity === 'critical' ? 'critical-issues' : 
                       severity === 'warning' ? 'warnings' : 'info-items';
      
      html += `<div class="diagnostic-subsection ${className}">`;
      html += `<h3>${icon} ${severity.charAt(0).toUpperCase() + severity.slice(1)}</h3>`;
      
      bySeverity[severity].forEach((rec, i) => {
        html += `
          <div class="recommendation-item">
            <div class="rec-header">
              <span class="rec-number">${i + 1}</span>
              <span class="rec-category">${rec.category}</span>
            </div>
            <div class="rec-issue"><strong>Issue:</strong> ${rec.issue}</div>
            <div class="rec-impact"><strong>Impact:</strong> ${rec.impact}</div>
            <div class="rec-solution"><strong>Solution:</strong> ${rec.solution}</div>
          </div>
        `;
      });
      
      html += '</div>';
    }
    
    html += '</div>';
    return html;
  }

  renderPlayerState() {
    const d = this.diagnostics;
    const ps = d ? d.playerState : null;
    
    if (!ps) {
      return `
        <div class="diagnostic-error">
          <h3>❌ No Player State Data</h3>
          <p>No player diagnostics statistics are available.</p>
        </div>
      `;
    }

    if (ps.error) {
      return `
        <div class="diagnostic-error">
          <h3>❌ Player Diagnosis Error</h3>
          <p>${this.escapeHtml(ps.error)}</p>
        </div>
      `;
    }
    
    if (!ps.hasPlayer) {
      return `
        <div class="diagnostic-error">
          <h3>❌ No Player Instance</h3>
          <p>The player has not been initialized. This is a critical error.</p>
        </div>
      `;
    }
    
    let html = '<div class="diagnostic-section">';
    
    // Source info
    if (ps.sourceInfo) {
      html += '<div class="diagnostic-subsection">';
      html += '<h3>📹 Video Source</h3>';
      html += '<table class="stats-table">';
      html += `<tr><td>URL:</td><td class="url-cell">${this.escapeHtml(ps.sourceInfo.url)}</td></tr>`;
      html += `<tr><td>Mode:</td><td>${ps.sourceInfo.modeString}</td></tr>`;
      html += `<tr><td>Custom Headers:</td><td>${ps.sourceInfo.headers}</td></tr>`;
      html += '</table>';
      html += '</div>';
    }
    
    // Video element
    if (ps.videoElement) {
      const ve = ps.videoElement;
      html += '<div class="diagnostic-subsection">';
      html += '<h3>🎬 Video Element</h3>';
      
      if (ve.error && typeof ve.error === 'string') {
        html += `<p class="error-text">${this.escapeHtml(ve.error)}</p>`;
      } else {
        html += '<table class="stats-table">';
        html += `<tr><td>Ready State:</td><td><span class="badge">${ve.readyStateString}</span></td></tr>`;
        html += `<tr><td>Network State:</td><td><span class="badge">${ve.networkStateString}</span></td></tr>`;
        html += `<tr><td>Time:</td><td>${(ve.currentTime || 0).toFixed(2)}s / ${(ve.duration || 0).toFixed(2)}s</td></tr>`;
        html += `<tr><td>Resolution:</td><td>${ve.videoWidth || 0} × ${ve.videoHeight || 0}</td></tr>`;
        html += `<tr><td>Playback Rate:</td><td>${ve.playbackRate || 1}x</td></tr>`;
        html += `<tr><td>Volume:</td><td>${((ve.volume || 0) * 100).toFixed(0)}% ${ve.muted ? '(Muted)' : ''}</td></tr>`;
        html += `<tr><td>Paused:</td><td>${ve.paused}</td></tr>`;
        html += `<tr><td>Ended:</td><td>${ve.ended}</td></tr>`;
        html += `<tr><td>Seeking:</td><td>${ve.seeking}</td></tr>`;
        html += `<tr><td>Buffered Ranges:</td><td>${ve.buffered ? ve.buffered.length : 0}</td></tr>`;
        
        if (ve.buffered && ve.buffered.length > 0) {
          html += '<tr><td></td><td>';
          ve.buffered.forEach((range, i) => {
            html += `[${range.start.toFixed(1)}s - ${range.end.toFixed(1)}s] `;
          });
          html += '</td></tr>';
        }
        
        if (ve.error) {
          html += `<tr><td>Error:</td><td class="error-text">Code ${ve.error.code}: ${ve.error.message}</td></tr>`;
        }
        
        html += '</table>';
      }
      html += '</div>';
    }
    
    // Levels
    if (ps.levels && ps.levels.video) {
      html += '<div class="diagnostic-subsection">';
      html += '<h3>🎞️ Video Levels</h3>';
      html += `<p>Current: <strong>${ps.levels.video.currentID}</strong></p>`;
      if (Array.isArray(ps.levels.video.levels) && ps.levels.video.levels.length > 0) {
        html += '<table class="levels-table">';
        html += '<tr><th>ID</th><th>Resolution</th><th>Bitrate</th><th>FPS</th><th>Codec</th></tr>';
        ps.levels.video.levels.forEach(level => {
          const isCurrent = level.id === ps.levels.video.currentID;
          html += `<tr class="${isCurrent ? 'current-level' : ''}">`;
          html += `<td>${level.id}</td>`;
          html += `<td>${level.width || 0}x${level.height || 0}</td>`;
          html += `<td>${((level.bitrate || 0) / 1000000).toFixed(2)} Mbps</td>`;
          html += `<td>${level.fps || 'N/A'}</td>`;
          html += `<td>${level.codec || 'N/A'}</td>`;
          html += '</tr>';
        });
        html += '</table>';
      } else {
        html += '<p>No video levels defined.</p>';
      }
      html += '</div>';
    }
    
    // Download Manager
    if (ps.downloadManager) {
      html += '<div class="diagnostic-subsection">';
      html += '<h3>⬇️ Download Manager</h3>';
      html += '<table class="stats-table">';
      html += `<tr><td>Active Downloads:</td><td>${ps.downloadManager.activeDownloads}</td></tr>`;
      html += `<tr><td>Max Downloaders:</td><td>${ps.downloadManager.maxDownloaders}</td></tr>`;
      html += `<tr><td>Queue Size:</td><td>${ps.downloadManager.queueSize}</td></tr>`;
      html += '</table>';
      html += '</div>';
    }
    
    html += '</div>';
    return html;
  }

  renderNetwork() {
    const d = this.diagnostics;
    const n = d ? d.network : null;
    
    if (!n) {
      return `
        <div class="diagnostic-error">
          <h3>❌ No Network Data</h3>
          <p>No network statistics are available.</p>
        </div>
      `;
    }

    if (n.error) {
      return `
        <div class="diagnostic-error">
          <h3>❌ Network Diagnostics Error</h3>
          <p>${this.escapeHtml(n.error)}</p>
        </div>
      `;
    }
    
    let html = '<div class="diagnostic-section">';
    
    // Summary
    html += '<div class="diagnostic-subsection">';
    html += '<h3>📡 Network Summary</h3>';
    html += '<table class="stats-table">';
    html += `<tr><td>Recent Requests:</td><td>${n.recentRequests || 0}</td></tr>`;
    html += `<tr><td>Failed Requests:</td><td class="${(n.failedRequests || 0) > 0 ? 'error-text' : ''}">${n.failedRequests || 0}</td></tr>`;
    html += `<tr><td>Timeout Errors:</td><td class="${(n.timeoutErrors || 0) > 0 ? 'error-text' : ''}">${n.timeoutErrors || 0}</td></tr>`;
    html += `<tr><td>CORS Errors:</td><td class="${(n.corsErrors || 0) > 0 ? 'error-text' : ''}">${n.corsErrors || 0}</td></tr>`;
    html += `<tr><td>Avg Duration:</td><td>${(n.avgRequestDuration || 0).toFixed(0)}ms</td></tr>`;
    html += '</table>';
    html += '</div>';
    
    // Connection info
    if (d.environment && d.environment.connection) {
      const conn = d.environment.connection;
      html += '<div class="diagnostic-subsection">';
      html += '<h3>🌐 Connection Info</h3>';
      html += '<table class="stats-table">';
      html += `<tr><td>Type:</td><td>${conn.effectiveType}</td></tr>`;
      html += `<tr><td>Downlink:</td><td>${conn.downlink} Mbps</td></tr>`;
      html += `<tr><td>RTT:</td><td>${conn.rtt}ms</td></tr>`;
      html += `<tr><td>Save Data:</td><td>${conn.saveData}</td></tr>`;
      html += '</table>';
      html += '</div>';
    }
    
    // Recent requests
    if (Array.isArray(n.requests) && n.requests.length > 0) {
      html += '<div class="diagnostic-subsection">';
      html += '<h3>📜 Recent Requests</h3>';
      html += '<div class="requests-list">';
      n.requests.forEach(req => {
        const statusClass = req.ok === false || req.error ? 'error' : req.status >= 400 ? 'warning' : 'ok';
        html += `
          <div class="request-item ${statusClass}">
            <div class="request-header">
              <span class="request-method">${req.method}</span>
              <span class="request-status">${req.error ? '❌ Error' : req.status}</span>
              <span class="request-duration">${req.duration}ms</span>
            </div>
            <div class="request-url">${this.escapeHtml(req.url)}</div>
            ${req.error ? `<div class="request-error">${this.escapeHtml(req.error)}</div>` : ''}
          </div>
        `;
      });
      html += '</div>';
      html += '</div>';
    }
    
    html += '</div>';
    return html;
  }

  renderFragments() {
    const d = this.diagnostics;
    const f = d ? d.fragments : null;
    
    if (!f) {
      return `
        <div class="diagnostic-error">
          <h3>❌ No Fragment Data</h3>
          <p>No fragment diagnostics are available.</p>
        </div>
      `;
    }

    if (f.error) {
      return `
        <div class="diagnostic-error">
          <h3>❌ Fragments Diagnostics Error</h3>
          <p>${this.escapeHtml(f.error)}</p>
        </div>
      `;
    }
    
    if (!f.available) {
      return `
        <div class="diagnostic-empty">
          <div class="empty-icon">ℹ️</div>
          <h3>No Fragment Data</h3>
          <p>This video source doesn't use fragmented streaming (HLS/DASH).</p>
        </div>
      `;
    }
    
    let html = '<div class="diagnostic-section">';
    
    // Totals
    html += '<div class="diagnostic-subsection">';
    html += '<h3>📊 Fragment Statistics</h3>';
    html += '<div class="fragment-stats">';
    html += `<div class="frag-stat"><span class="stat-label">Total</span><span class="stat-value">${f.totals.total}</span></div>`;
    html += `<div class="frag-stat ok"><span class="stat-label">Complete</span><span class="stat-value">${f.totals.complete}</span></div>`;
    html += `<div class="frag-stat error"><span class="stat-label">Failed</span><span class="stat-value">${f.totals.failed}</span></div>`;
    html += `<div class="frag-stat warning"><span class="stat-label">Downloading</span><span class="stat-value">${f.totals.downloading}</span></div>`;
    html += `<div class="frag-stat"><span class="stat-label">Waiting</span><span class="stat-value">${f.totals.waiting}</span></div>`;
    html += `<div class="frag-stat"><span class="stat-label">Aborted</span><span class="stat-value">${f.totals.aborted}</span></div>`;
    html += '</div>';
    
    // Progress bar
    if (f.totals.total > 0) {
      const completePercent = (f.totals.complete / f.totals.total * 100).toFixed(1);
      const failedPercent = (f.totals.failed / f.totals.total * 100).toFixed(1);
      html += `
        <div class="fragment-progress">
          <div class="progress-bar">
            <div class="progress-fill complete" style="width: ${completePercent}%"></div>
            <div class="progress-fill failed" style="width: ${failedPercent}%"></div>
          </div>
          <div class="progress-label">${completePercent}% Complete, ${failedPercent}% Failed</div>
        </div>
      `;
    }
    
    html += '</div>';
    
    // Per-level breakdown
    if (f.levels) {
      html += '<div class="diagnostic-subsection">';
      html += '<h3>📁 By Level</h3>';
      for (const levelID in f.levels) {
        const level = f.levels[levelID];
        html += `
          <div class="level-fragments">
            <h4>Level: ${levelID}</h4>
            <table class="stats-table">
              <tr><td>Total:</td><td>${level.total}</td></tr>
              <tr><td>Complete:</td><td>${level.complete}</td></tr>
              <tr><td>Failed:</td><td class="${level.failed > 0 ? 'error-text' : ''}">${level.failed}</td></tr>
              <tr><td>Total Size:</td><td>${((level.totalSize || 0) / 1024 / 1024).toFixed(2)} MB</td></tr>
            </table>
        `;
        
        // Show failed fragments
        if (Array.isArray(level.failedFragments) && level.failedFragments.length > 0) {
          html += '<div class="failed-fragments">';
          html += '<strong>Failed Fragments:</strong>';
          html += '<ul>';
          level.failedFragments.slice(0, 10).forEach(frag => {
            html += `<li>SN ${frag.sn} (${frag.start.toFixed(1)}s - ${frag.end.toFixed(1)}s) - ${frag.failureLog ? frag.failureLog.length : 0} attempts</li>`;
          });
          if (level.failedFragments.length > 10) {
            html += `<li>... and ${level.failedFragments.length - 10} more</li>`;
          }
          html += '</ul>';
          html += '</div>';
        }
        
        html += '</div>';
      }
      html += '</div>';
    }
    
    html += '</div>';
    return html;
  }

  renderEnvironment() {
    const d = this.diagnostics;
    const e = d ? d.environment : null;
    
    if (!e) {
      return `
        <div class="diagnostic-error">
          <h3>❌ No Environment Data</h3>
          <p>No environment diagnostics are available.</p>
        </div>
      `;
    }

    if (e.error) {
      return `
        <div class="diagnostic-error">
          <h3>❌ Environment Diagnostics Error</h3>
          <p>${this.escapeHtml(e.error)}</p>
        </div>
      `;
    }
    
    let html = '<div class="diagnostic-section">';
    
    html += '<div class="diagnostic-subsection">';
    html += '<h3>🌍 Browser Environment</h3>';
    html += '<table class="stats-table">';
    html += `<tr><td>Browser:</td><td>${e.browser} ${e.browserVersion}</td></tr>`;
    html += `<tr><td>Platform:</td><td>${e.platform}</td></tr>`;
    html += `<tr><td>User Agent:</td><td class="small-text">${this.escapeHtml(e.userAgent)}</td></tr>`;
    html += `<tr><td>Language:</td><td>${e.language}</td></tr>`;
    html += `<tr><td>Mobile:</td><td>${e.isMobile}</td></tr>`;
    html += `<tr><td>Chrome:</td><td>${e.isChrome}</td></tr>`;
    html += `<tr><td>Firefox:</td><td>${e.isFirefox}</td></tr>`;
    html += `<tr><td>Safari:</td><td>${e.isSafari}</td></tr>`;
    html += `<tr><td>Extension Mode:</td><td>${e.isExtension}</td></tr>`;
    html += `<tr><td>Incognito:</td><td class="${e.isIncognito ? 'warning-text' : ''}">${e.isIncognito}</td></tr>`;
    html += `<tr><td>Cookies Enabled:</td><td>${e.cookiesEnabled}</td></tr>`;
    html += `<tr><td>Do Not Track:</td><td>${e.doNotTrack}</td></tr>`;
    html += `<tr><td>Hardware Concurrency:</td><td>${e.hardwareConcurrency} cores</td></tr>`;
    html += `<tr><td>Device Memory:</td><td>${e.deviceMemory} GB</td></tr>`;
    html += '</table>';
    html += '</div>';
    
    html += '</div>';
    return html;
  }

  renderCapabilities() {
    const d = this.diagnostics;
    const c = d ? d.capabilities : null;
    
    if (!c) {
      return `
        <div class="diagnostic-error">
          <h3>❌ No Capabilities Data</h3>
          <p>No capabilities diagnostics are available.</p>
        </div>
      `;
    }

    if (c.error) {
      return `
        <div class="diagnostic-error">
          <h3>❌ Capabilities Diagnostics Error</h3>
          <p>${this.escapeHtml(c.error)}</p>
        </div>
      `;
    }
    
    let html = '<div class="diagnostic-section">';
    
    html += '<div class="diagnostic-subsection">';
    html += '<h3>⚙️ Browser Capabilities</h3>';
    html += '<table class="stats-table">';
    html += `<tr><td>Media Source Extensions (MSE):</td><td class="${c.mse ? 'ok-text' : 'error-text'}">${c.mse ? '✅ Supported' : '❌ Not Supported'}</td></tr>`;
    html += `<tr><td>Encrypted Media Extensions (EME):</td><td class="${c.eme ? 'ok-text' : 'error-text'}">${c.eme ? '✅ Supported' : '❌ Not Supported'}</td></tr>`;
    html += `<tr><td>Web Audio API:</td><td class="${c.webAudio ? 'ok-text' : 'error-text'}">${c.webAudio ? '✅ Supported' : '❌ Not Supported'}</td></tr>`;
    html += `<tr><td>Web Workers:</td><td class="${c.webWorkers ? 'ok-text' : 'error-text'}">${c.webWorkers ? '✅ Supported' : '❌ Not Supported'}</td></tr>`;
    html += `<tr><td>Service Workers:</td><td class="${c.serviceWorkers ? 'ok-text' : 'error-text'}">${c.serviceWorkers ? '✅ Supported' : '❌ Not Supported'}</td></tr>`;
    html += `<tr><td>WebGL:</td><td class="${c.webGL ? 'ok-text' : 'error-text'}">${c.webGL ? '✅ Supported' : '❌ Not Supported'}</td></tr>`;
    html += `<tr><td>WebGL 2:</td><td class="${c.webGL2 ? 'ok-text' : 'error-text'}">${c.webGL2 ? '✅ Supported' : '❌ Not Supported'}</td></tr>`;
    html += `<tr><td>IndexedDB:</td><td class="${c.indexedDB ? 'ok-text' : 'error-text'}">${c.indexedDB ? '✅ Supported' : '❌ Not Supported'}</td></tr>`;
    html += `<tr><td>LocalStorage:</td><td class="${c.localStorage ? 'ok-text' : 'error-text'}">${c.localStorage ? '✅ Supported' : '❌ Not Supported'}</td></tr>`;
    html += `<tr><td>SessionStorage:</td><td class="${c.sessionStorage ? 'ok-text' : 'error-text'}">${c.sessionStorage ? '✅ Supported' : '❌ Not Supported'}</td></tr>`;
    html += `<tr><td>Streams API:</td><td class="${c.streams ? 'ok-text' : 'error-text'}">${c.streams ? '✅ Supported' : '❌ Not Supported'}</td></tr>`;
    html += `<tr><td>Autoplay Allowed:</td><td class="${c.autoplayAllowed ? 'ok-text' : 'warning-text'}">${c.autoplayAllowed ? '✅ Allowed' : '⚠️ Blocked'}</td></tr>`;
    html += '</table>';
    html += '</div>';
    
    html += '</div>';
    return html;
  }

  renderCodecs() {
    const d = this.diagnostics;
    const c = d ? d.codecs : null;
    
    if (!c) {
      return `
        <div class="diagnostic-error">
          <h3>❌ No Codecs Data</h3>
          <p>No codec diagnostics are available.</p>
        </div>
      `;
    }

    if (c.error) {
      return `
        <div class="diagnostic-error">
          <h3>❌ Codecs Diagnostics Error</h3>
          <p>${this.escapeHtml(c.error)}</p>
        </div>
      `;
    }
    
    let html = '<div class="diagnostic-section">';
    
    if (c.video) {
      html += '<div class="diagnostic-subsection">';
      html += '<h3>🎥 Video Codec Support</h3>';
      html += '<table class="stats-table">';
      for (const codec in c.video) {
        const support = c.video[codec];
        const icon = support === 'probably' ? '✅' : support === 'maybe' ? '⚠️' : '❌';
        const className = support === 'probably' ? 'ok-text' : support === 'maybe' ? 'warning-text' : 'error-text';
        html += `<tr><td>${this.escapeHtml(codec)}:</td><td class="${className}">${icon} ${support}</td></tr>`;
      }
      html += '</table>';
      html += '</div>';
    }
    
    if (c.audio) {
      html += '<div class="diagnostic-subsection">';
      html += '<h3>🔊 Audio Codec Support</h3>';
      html += '<table class="stats-table">';
      for (const codec in c.audio) {
        const support = c.audio[codec];
        const icon = support === 'probably' ? '✅' : support === 'maybe' ? '⚠️' : '❌';
        const className = support === 'probably' ? 'ok-text' : support === 'maybe' ? 'warning-text' : 'error-text';
        html += `<tr><td>${this.escapeHtml(codec)}:</td><td class="${className}">${icon} ${support}</td></tr>`;
      }
      html += '</table>';
      html += '</div>';
    }
    
    html += '</div>';
    return html;
  }

  renderPerformance() {
    const d = this.diagnostics;
    const p = d ? d.performance : null;
    
    if (!p) {
      return `
        <div class="diagnostic-error">
          <h3>❌ No Performance Data</h3>
          <p>No performance diagnostics are available.</p>
        </div>
      `;
    }

    if (p.error) {
      return `
        <div class="diagnostic-error">
          <h3>❌ Performance Diagnostics Error</h3>
          <p>${this.escapeHtml(p.error)}</p>
        </div>
      `;
    }
    
    let html = '<div class="diagnostic-section">';
    
    if (p.memory) {
      html += '<div class="diagnostic-subsection">';
      html += '<h3>💾 Memory Usage</h3>';
      html += '<table class="stats-table">';
      html += `<tr><td>Used Heap:</td><td>${((p.memory.usedJSHeapSize || 0) / 1024 / 1024).toFixed(2)} MB</td></tr>`;
      html += `<tr><td>Total Heap:</td><td>${((p.memory.totalJSHeapSize || 0) / 1024 / 1024).toFixed(2)} MB</td></tr>`;
      html += `<tr><td>Heap Limit:</td><td>${((p.memory.jsHeapSizeLimit || 0) / 1024 / 1024).toFixed(2)} MB</td></tr>`;
      html += `<tr><td>Usage:</td><td class="${(p.memory.usagePercentage || 0) > 80 ? 'error-text' : (p.memory.usagePercentage || 0) > 60 ? 'warning-text' : 'ok-text'}">${p.memory.usagePercentage || 0}%</td></tr>`;
      html += '</table>';
      
      // Memory usage bar
      html += `
        <div class="memory-bar">
          <div class="memory-fill" style="width: ${p.memory.usagePercentage || 0}%"></div>
        </div>
      `;
      
      html += '</div>';
    }
    
    if (p.timing) {
      html += '<div class="diagnostic-subsection">';
      html += '<h3>⏱️ Page Load Performance</h3>';
      html += '<table class="stats-table">';
      html += `<tr><td>DOM Content Loaded:</td><td>${p.timing.domContentLoaded || 0}ms</td></tr>`;
      html += `<tr><td>Load Complete:</td><td>${p.timing.loadComplete || 0}ms</td></tr>`;
      html += '</table>';
      html += '</div>';
    }
    
    if (p.entries) {
      html += '<div class="diagnostic-subsection">';
      html += '<h3>📈 Performance Entries</h3>';
      html += '<table class="stats-table">';
      html += `<tr><td>Resource Entries:</td><td>${p.entries.resources || 0}</td></tr>`;
      html += `<tr><td>Performance Marks:</td><td>${p.entries.marks || 0}</td></tr>`;
      html += `<tr><td>Performance Measures:</td><td>${p.entries.measures || 0}</td></tr>`;
      html += '</table>';
      html += '</div>';
    }
    
    html += '</div>';
    return html;
  }

  async exportJSON() {
    try {
      if (!this.diagnostics) {
        this.showNotification('No diagnostics data available', true);
        return;
      }
      const json = this.client.diagnosticEngine.exportJSON(this.diagnostics);
      await this.copyToClipboard(json);
      this.showNotification('✅ Diagnostics copied to clipboard as JSON');
    } catch (error) {
      console.error('Export error:', error);
      this.showNotification('❌ Failed to export: ' + error.message, true);
    }
  }

  async exportText() {
    try {
      if (!this.diagnostics) {
        this.showNotification('No diagnostics data available', true);
        return;
      }
      const text = this.client.diagnosticEngine.exportText(this.diagnostics);
      await this.copyToClipboard(text);
      this.showNotification('✅ Diagnostics copied to clipboard as text');
    } catch (error) {
      console.error('Export error:', error);
      this.showNotification('❌ Failed to export: ' + error.message, true);
    }
  }

  showRawData() {
    if (!this.diagnostics) {
      this.showNotification('No diagnostics data available', true);
      return;
    }
    
    const json = this.client.diagnosticEngine.exportJSON(this.diagnostics);
    const text = this.client.diagnosticEngine.exportText(this.diagnostics);
    
    // Create a new tab/window with selectable text
    const content = this.modal.querySelector('.diagnostic-content');
    content.innerHTML = `
      <div class="diagnostic-section">
        <div class="diagnostic-subsection">
          <h3>📋 Raw Data (Select and Copy Manually)</h3>
          <div style="margin-bottom: 20px;">
            <button class="raw-switch-btn active" data-format="text">Text Format</button>
            <button class="raw-switch-btn" data-format="json">JSON Format</button>
          </div>
          <div class="raw-data-container">
            <textarea id="raw-text-data" class="raw-data-text" readonly style="display:block;">${this.escapeHtml(text)}</textarea>
            <textarea id="raw-json-data" class="raw-data-text" readonly style="display:none;">${this.escapeHtml(json)}</textarea>
          </div>
          <div style="margin-top: 12px; display: flex; gap: 10px;">
            <button class="select-all-btn">Select All</button>
            <button class="back-to-overview-btn">← Back to Overview</button>
          </div>
        </div>
      </div>
    `;
    
    // Add event listeners for format switching
    const switchBtns = content.querySelectorAll('.raw-switch-btn');
    const textArea = content.querySelector('#raw-text-data');
    const jsonArea = content.querySelector('#raw-json-data');
    
    switchBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        switchBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        if (btn.dataset.format === 'text') {
          textArea.style.display = 'block';
          jsonArea.style.display = 'none';
        } else {
          textArea.style.display = 'none';
          jsonArea.style.display = 'block';
        }
      });
    });
    
    // Select all button
    content.querySelector('.select-all-btn').addEventListener('click', () => {
      const activeArea = textArea.style.display === 'block' ? textArea : jsonArea;
      activeArea.select();
      activeArea.setSelectionRange(0, activeArea.value.length);
      this.showNotification('✅ Text selected - Press Ctrl+C to copy');
    });
    
    // Back button
    content.querySelector('.back-to-overview-btn').addEventListener('click', () => {
      this.switchTab('overview');
    });
  }

  async copyToClipboard(text) {
    // Try modern Clipboard API first
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch (err) {
        console.warn('Clipboard API failed, trying fallback:', err);
      }
    }
    
    // Fallback method
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.left = '-999999px';
    textarea.style.top = '-999999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    
    try {
      const successful = document.execCommand('copy');
      if (!successful) {
        throw new Error('execCommand failed');
      }
    } catch (err) {
      console.error('Fallback copy failed:', err);
      throw new Error('Failed to copy to clipboard. Please try selecting and copying manually.');
    } finally {
      document.body.removeChild(textarea);
    }
  }

  showNotification(message, isError = false) {
    const notification = document.createElement('div');
    notification.className = `diagnostic-notification ${isError ? 'error' : 'success'}`;
    notification.textContent = message;
    this.modal.appendChild(notification);
    
    setTimeout(() => {
      notification.classList.add('fade-out');
      setTimeout(() => notification.remove(), 300);
    }, 3000);
  }

  escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  renderLogs() {
    const d = this.diagnostics;
    if (!d) return '<div class="diagnostic-error"><h3>No diagnostics data available</h3></div>';

    let html = '<div class="diagnostic-section">';

    // 1. Background Rules Info
    html += '<div class="diagnostic-subsection">';
    html += '<h3>🛠️ Active Header Injection Rules</h3>';
    if (d.backgroundDiagnostics) {
      const bg = d.backgroundDiagnostics;
      if (bg.error) {
        html += `<p class="error-text">Error fetching background rules: ${this.escapeHtml(bg.error)}</p>`;
      } else {
        let hasRules = false;
        if (Array.isArray(bg.dnrRules) && bg.dnrRules.length > 0) {
          hasRules = true;
          html += '<h4>Session Rules (DeclarativeNetRequest):</h4>';
          html += '<table class="stats-table">';
          html += '<tr><th>ID</th><th>Url Filter</th><th>Priority</th><th>Header Modification Actions</th></tr>';
          bg.dnrRules.forEach(rule => {
            html += `<tr>`;
            html += `<td>${rule.id}</td>`;
            html += `<td><code>${this.escapeHtml(rule.condition?.urlFilter || '')}</code></td>`;
            html += `<td>${rule.priority}</td>`;
            html += `<td><pre style="margin: 0; font-size: 0.9em; white-space: pre-wrap; font-family: monospace;">${this.escapeHtml(JSON.stringify(rule.action?.requestHeaders || [], null, 2))}</pre></td>`;
            html += `</tr>`;
          });
          html += '</table>';
        }
        if (Array.isArray(bg.ruleManagerRules) && bg.ruleManagerRules.length > 0) {
          hasRules = true;
          html += '<h4 style="margin-top: 12px;">Rule Manager Rules:</h4>';
          html += '<table class="stats-table">';
          html += '<tr><th>Host</th><th>Expires In</th><th>Commands</th></tr>';
          bg.ruleManagerRules.forEach(rule => {
            html += `<tr>`;
            html += `<td><code>${this.escapeHtml(rule.host)}</code></td>`;
            html += `<td>${rule.expiresIn}s</td>`;
            html += `<td><pre style="margin: 0; font-size: 0.9em; white-space: pre-wrap; font-family: monospace;">${this.escapeHtml(JSON.stringify(rule.commands || [], null, 2))}</pre></td>`;
            html += `</tr>`;
          });
          html += '</table>';
        }
        if (!hasRules) {
          html += '<p>No active header injection rules found in the background page.</p>';
        }
      }
    } else {
      html += '<p>Background rules data is not available.</p>';
    }
    html += '</div>';

    // 2. Service Worker Logs
    html += '<div class="diagnostic-subsection">';
    html += '<h3>🌐 Service Worker (Background) Console Logs</h3>';
    if (d.backgroundDiagnostics && Array.isArray(d.backgroundDiagnostics.backgroundLogs) && d.backgroundDiagnostics.backgroundLogs.length > 0) {
      html += '<div style="background: #1e1e1e; color: #fff; padding: 10px; border-radius: 4px; max-height: 250px; overflow-y: auto; font-family: monospace; font-size: 0.9em; white-space: pre-wrap; line-height: 1.4; border: 1px solid #333;">';
      d.backgroundDiagnostics.backgroundLogs.forEach(log => {
        const color = log.includes('[ERROR]') ? '#ff5252' : log.includes('[WARN]') ? '#ffb300' : '#e0e0e0';
        html += `<div style="color: ${color}; margin-bottom: 4px; border-bottom: 1px solid #222; padding-bottom: 2px;">${this.escapeHtml(log)}</div>`;
      });
      html += '</div>';
    } else {
      html += '<p>No service worker logs recorded yet. Action logs will appear here during playback requests.</p>';
    }
    html += '</div>';

    // 3. Player Tab Console Logs
    html += '<div class="diagnostic-subsection">';
    html += '<h3>🎬 Player Page Console Logs</h3>';
    if (Array.isArray(d.playerLogs) && d.playerLogs.length > 0) {
      html += '<div style="background: #1e1e1e; color: #fff; padding: 10px; border-radius: 4px; max-height: 250px; overflow-y: auto; font-family: monospace; font-size: 0.9em; white-space: pre-wrap; line-height: 1.4; border: 1px solid #333;">';
      d.playerLogs.forEach(log => {
        const color = log.includes('[ERROR]') ? '#ff5252' : log.includes('[WARN]') ? '#ffb300' : '#e0e0e0';
        html += `<div style="color: ${color}; margin-bottom: 4px; border-bottom: 1px solid #222; padding-bottom: 2px;">${this.escapeHtml(log)}</div>`;
      });
      html += '</div>';
    } else {
      html += '<p>No player logs recorded in this session.</p>';
    }
    html += '</div>';

    html += '</div>';
    return html;
  }

  destroy() {
    if (this.escHandler) {
      document.removeEventListener('keydown', this.escHandler);
    }
    if (this.modal) {
      this.modal.remove();
      this.modal = null;
    }
    this.isVisible = false;
    this.diagnostics = null;
    this.tabListenersSetup = false;
  }
}
