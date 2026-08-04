import {DOMElements} from './DOMElements.mjs';

export class FailureLogModal {
  constructor() {
    this.modal = null;
    this.isVisible = false;
  }

  createModal() {
    if (this.modal) return;

    const modal = document.createElement('div');
    modal.className = 'failure-log-modal';
    modal.innerHTML = `
      <div class="failure-log-overlay"></div>
      <div class="failure-log-container">
        <div class="failure-log-header">
          <h2>📊 Fragment Failure Report</h2>
          <div class="failure-log-actions">
            <button class="failure-log-copy" title="Copy all logs to clipboard">
              <span class="copy-icon">📋</span>
              <span class="copy-text">Copy All</span>
            </button>
            <button class="failure-log-close" title="Close (ESC)">✕</button>
          </div>
        </div>
        <div class="failure-log-content">
          <div class="failure-log-loading">Loading failure data...</div>
        </div>
      </div>
    `;

    DOMElements.playerContainer.appendChild(modal);
    this.modal = modal;

    // Event listeners
    modal.querySelector('.failure-log-close').addEventListener('click', () => this.hide());
    modal.querySelector('.failure-log-copy').addEventListener('click', () => this.copyAllLogs());
    modal.querySelector('.failure-log-overlay').addEventListener('click', () => this.hide());
    
    // ESC key to close
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isVisible) {
        this.hide();
      }
    });
  }

  show(failedFragments) {
    this.createModal();
    this.isVisible = true;
    this.failedFragments = failedFragments; // Store for copying
    this.modal.style.display = 'block';
    
    // Populate content
    const content = this.modal.querySelector('.failure-log-content');
    
    if (failedFragments.length === 0) {
      content.innerHTML = this.renderNoFailures();
      // Hide copy button when no failures
      this.modal.querySelector('.failure-log-copy').style.display = 'none';
    } else {
      content.innerHTML = this.renderFailures(failedFragments);
      // Show copy button when there are failures
      this.modal.querySelector('.failure-log-copy').style.display = 'flex';
    }

    // Prevent video controls from receiving events
    this.modal.addEventListener('click', (e) => e.stopPropagation());
    this.modal.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  hide() {
    if (this.modal) {
      this.modal.style.display = 'none';
      this.isVisible = false;
    }
  }

  renderNoFailures() {
    return `
      <div class="failure-log-empty">
        <div class="failure-log-icon">✅</div>
        <h3>No Failed Fragments</h3>
        <p>All fragments loaded successfully or were retried successfully.</p>
        <ul class="failure-log-info-list">
          <li>All fragments loaded successfully</li>
          <li>Failed fragments were retried and succeeded</li>
          <li>No fragments have been attempted yet</li>
        </ul>
      </div>
    `;
  }

  renderFailures(failedFragments) {
    const totalAttempts = failedFragments.reduce((sum, frag) => sum + frag.failureLog.length, 0);
    const timeouts = failedFragments.reduce((sum, frag) => 
      sum + frag.failureLog.filter(a => a.timedout).length, 0);
    const httpErrors = failedFragments.reduce((sum, frag) => 
      sum + frag.failureLog.filter(a => a.httpStatus >= 400 && a.httpStatus < 600).length, 0);

    let html = `
      <div class="failure-log-summary">
        <div class="failure-stat">
          <div class="stat-value">${failedFragments.length}</div>
          <div class="stat-label">Failed Fragments</div>
        </div>
        <div class="failure-stat">
          <div class="stat-value">${totalAttempts}</div>
          <div class="stat-label">Total Attempts</div>
        </div>
        <div class="failure-stat">
          <div class="stat-value">${timeouts}</div>
          <div class="stat-label">Timeouts</div>
        </div>
        <div class="failure-stat">
          <div class="stat-value">${httpErrors}</div>
          <div class="stat-label">HTTP Errors</div>
        </div>
      </div>
      <div class="failure-log-fragments">
    `;

    failedFragments.forEach((frag, index) => {
      html += this.renderFragment(frag, index + 1);
    });

    html += '</div>';
    return html;
  }

  renderFragment(frag, index) {
    let html = `
      <div class="failure-fragment">
        <div class="fragment-header">
          <span class="fragment-number">Fragment #${index}</span>
          <span class="fragment-info">Level: ${frag.levelID} | Segment: ${frag.sn} | ${frag.start.toFixed(2)}s - ${frag.end.toFixed(2)}s</span>
        </div>
        <div class="fragment-attempts">
    `;

    frag.failureLog.forEach((attempt, attemptIndex) => {
      html += this.renderAttempt(attempt, attemptIndex + 1, frag.failureLog.length);
    });

    html += '</div></div>';
    return html;
  }

  renderAttempt(attempt, attemptNum, totalAttempts) {
    const isTimeout = attempt.timedout;
    const isAborted = attempt.aborted;
    const httpError = attempt.httpStatus !== 'N/A' && attempt.httpStatus >= 400;
    
    let statusIcon = '🔴';
    let statusClass = 'failure';
    let statusText = 'Failed';
    
    if (isTimeout) {
      statusIcon = '⏱️';
      statusClass = 'timeout';
      statusText = 'Timeout';
    } else if (isAborted) {
      statusIcon = '🚫';
      statusClass = 'aborted';
      statusText = 'Aborted';
    } else if (httpError) {
      statusIcon = '🌐';
      statusClass = 'http-error';
      statusText = `HTTP ${attempt.httpStatus}`;
    }

    const progress = attempt.total > 0 ? ((attempt.loaded / attempt.total) * 100).toFixed(1) : 0;
    const recommendation = this.getRecommendation(attempt);

    return `
      <div class="attempt ${statusClass}">
        <div class="attempt-header">
          <span class="attempt-icon">${statusIcon}</span>
          <span class="attempt-title">Attempt ${attemptNum}/${totalAttempts}</span>
          <span class="attempt-status">${statusText}</span>
        </div>
        <div class="attempt-details">
          <div class="detail-row">
            <span class="detail-label">Time:</span>
            <span class="detail-value">${new Date(attempt.timestamp).toLocaleString()}</span>
          </div>
          <div class="detail-row">
            <span class="detail-label">URL:</span>
            <span class="detail-value detail-url" title="${attempt.url}">${this.truncateUrl(attempt.url)}</span>
          </div>
          ${attempt.rangeStart !== undefined ? `
          <div class="detail-row">
            <span class="detail-label">Range:</span>
            <span class="detail-value">${attempt.rangeStart}-${attempt.rangeEnd} (${((attempt.rangeEnd - attempt.rangeStart) / 1024).toFixed(2)} KB)</span>
          </div>
          ` : ''}
          <div class="detail-row">
            <span class="detail-label">HTTP Status:</span>
            <span class="detail-value">${attempt.httpStatus} ${attempt.httpStatusText}</span>
          </div>
          ${attempt.errorText !== 'N/A' ? `
          <div class="detail-row">
            <span class="detail-label">Error:</span>
            <span class="detail-value">${attempt.errorText}</span>
          </div>
          ` : ''}
          <div class="detail-row">
            <span class="detail-label">Progress:</span>
            <span class="detail-value">
              ${(attempt.loaded / 1024).toFixed(2)} KB / ${attempt.total > 0 ? (attempt.total / 1024).toFixed(2) + ' KB' : 'Unknown'}
              ${attempt.total > 0 ? `(${progress}%)` : ''}
            </span>
          </div>
          <div class="detail-row">
            <span class="detail-label">Loading Time:</span>
            <span class="detail-value">${attempt.loadingTime.toFixed(0)}ms</span>
          </div>
          <div class="detail-row">
            <span class="detail-label">XHR Retries:</span>
            <span class="detail-value">${attempt.retryCount}</span>
          </div>
        </div>
        ${recommendation ? `
        <div class="attempt-recommendation">
          <span class="recommendation-icon">💡</span>
          <span class="recommendation-text">${recommendation}</span>
        </div>
        ` : ''}
      </div>
    `;
  }

  getRecommendation(attempt) {
    if (attempt.timedout) {
      return 'Network timeout - check connection speed or try lower quality';
    } else if (attempt.httpStatus === 403) {
      return 'Access forbidden - check authentication or CORS headers';
    } else if (attempt.httpStatus === 404) {
      return 'Resource not found - URL may be invalid or expired';
    } else if (attempt.httpStatus === 429) {
      return 'Rate limited - server is throttling requests, wait before retrying';
    } else if (attempt.httpStatus >= 500) {
      return 'Server error - temporary server issue, retry may help';
    }
    return null;
  }

  truncateUrl(url) {
    if (url.length <= 60) return url;
    const parts = url.split('/');
    const filename = parts[parts.length - 1];
    const domain = parts[2];
    return `${domain}/.../${filename}`;
  }

  copyAllLogs() {
    if (!this.failedFragments || this.failedFragments.length === 0) {
      this.showCopyFeedback('No logs to copy', false);
      return;
    }

    try {
      const logText = this.generateLogText(this.failedFragments);
      
      // Try to copy to clipboard
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(logText).then(() => {
          this.showCopyFeedback('Copied to clipboard!', true);
        }).catch((err) => {
          console.error('Failed to copy:', err);
          this.fallbackCopy(logText);
        });
      } else {
        this.fallbackCopy(logText);
      }
    } catch (error) {
      console.error('Error copying logs:', error);
      this.showCopyFeedback('Failed to copy', false);
    }
  }

  fallbackCopy(text) {
    // Fallback method for older browsers
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    
    try {
      const successful = document.execCommand('copy');
      if (successful) {
        this.showCopyFeedback('Copied to clipboard!', true);
      } else {
        this.showCopyFeedback('Failed to copy', false);
      }
    } catch (err) {
      console.error('Fallback copy failed:', err);
      this.showCopyFeedback('Failed to copy', false);
    }
    
    document.body.removeChild(textarea);
  }

  showCopyFeedback(message, success) {
    const copyButton = this.modal.querySelector('.failure-log-copy');
    const originalHTML = copyButton.innerHTML;
    
    copyButton.innerHTML = `
      <span class="copy-icon">${success ? '✓' : '✗'}</span>
      <span class="copy-text">${message}</span>
    `;
    copyButton.classList.add(success ? 'copy-success' : 'copy-error');
    
    setTimeout(() => {
      copyButton.innerHTML = originalHTML;
      copyButton.classList.remove('copy-success', 'copy-error');
    }, 2000);
  }

  generateLogText(failedFragments) {
    const totalAttempts = failedFragments.reduce((sum, frag) => sum + frag.failureLog.length, 0);
    const timeouts = failedFragments.reduce((sum, frag) => 
      sum + frag.failureLog.filter(a => a.timedout).length, 0);
    const httpErrors = failedFragments.reduce((sum, frag) => 
      sum + frag.failureLog.filter(a => a.httpStatus >= 400 && a.httpStatus < 600).length, 0);
    const aborts = failedFragments.reduce((sum, frag) => 
      sum + frag.failureLog.filter(a => a.aborted).length, 0);

    let text = '═══════════════════════════════════════════════════════════════\n';
    text += '                  FRAGMENT FAILURE REPORT\n';
    text += '═══════════════════════════════════════════════════════════════\n\n';
    
    text += 'SUMMARY STATISTICS\n';
    text += '─────────────────────────────────────────────────────────────\n';
    text += `Failed Fragments:        ${failedFragments.length}\n`;
    text += `Total Attempts:          ${totalAttempts}\n`;
    text += `Average Attempts/Frag:   ${(totalAttempts / failedFragments.length).toFixed(2)}\n`;
    text += `Timeouts:                ${timeouts}\n`;
    text += `HTTP Errors:             ${httpErrors}\n`;
    text += `Aborts:                  ${aborts}\n`;
    text += '\n';

    // Error code distribution
    const errorCodes = {};
    failedFragments.forEach(frag => {
      frag.failureLog.forEach(attempt => {
        if (attempt.httpStatus !== 'N/A') {
          errorCodes[attempt.httpStatus] = (errorCodes[attempt.httpStatus] || 0) + 1;
        }
      });
    });

    if (Object.keys(errorCodes).length > 0) {
      text += 'HTTP STATUS CODE DISTRIBUTION\n';
      text += '─────────────────────────────────────────────────────────────\n';
      Object.entries(errorCodes).forEach(([code, count]) => {
        text += `  ${code}: ${count} occurrence(s)\n`;
      });
      text += '\n';
    }

    text += '═══════════════════════════════════════════════════════════════\n';
    text += '                     DETAILED FAILURES\n';
    text += '═══════════════════════════════════════════════════════════════\n\n';

    failedFragments.forEach((frag, index) => {
      text += `\n┌─ FRAGMENT #${index + 1} ────────────────────────────────────────────────\n`;
      text += `│ Level ID:        ${frag.levelID}\n`;
      text += `│ Segment Number:  ${frag.sn}\n`;
      text += `│ Time Range:      ${frag.start.toFixed(2)}s - ${frag.end.toFixed(2)}s\n`;
      text += `│ Duration:        ${frag.duration.toFixed(2)}s\n`;
      text += `│ Total Attempts:  ${frag.failureLog.length}\n`;
      text += `└────────────────────────────────────────────────────────────────\n\n`;

      frag.failureLog.forEach((attempt, attemptIndex) => {
        const attemptNum = attemptIndex + 1;
        const isTimeout = attempt.timedout;
        const isAborted = attempt.aborted;
        const httpError = attempt.httpStatus !== 'N/A' && attempt.httpStatus >= 400;
        
        let statusIcon = '[FAIL]';
        if (isTimeout) statusIcon = '[TIMEOUT]';
        else if (isAborted) statusIcon = '[ABORT]';
        else if (httpError) statusIcon = '[HTTP]';

        text += `  ${statusIcon} Attempt ${attemptNum}/${frag.failureLog.length}\n`;
        text += `  ┌────────────────────────────────────────────────────────────\n`;
        text += `  │ Timestamp:       ${attempt.timestamp}\n`;
        text += `  │ URL:             ${attempt.url}\n`;
        if (attempt.rangeStart !== undefined) {
          text += `  │ Range:           ${attempt.rangeStart}-${attempt.rangeEnd} (${((attempt.rangeEnd - attempt.rangeStart) / 1024).toFixed(2)} KB)\n`;
        }
        text += `  │ HTTP Status:     ${attempt.httpStatus} ${attempt.httpStatusText}\n`;
        if (attempt.errorText !== 'N/A') {
          text += `  │ Error:           ${attempt.errorText}\n`;
        }
        text += `  │ Timed Out:       ${attempt.timedout ? 'Yes' : 'No'}\n`;
        text += `  │ Aborted:         ${attempt.aborted ? 'Yes' : 'No'}\n`;
        text += `  │ XHR Retries:     ${attempt.retryCount}\n`;
        text += `  │ Loaded:          ${(attempt.loaded / 1024).toFixed(2)} KB\n`;
        text += `  │ Total:           ${attempt.total > 0 ? (attempt.total / 1024).toFixed(2) + ' KB' : 'Unknown'}\n`;
        if (attempt.total > 0) {
          text += `  │ Progress:        ${((attempt.loaded / attempt.total) * 100).toFixed(1)}%\n`;
        }
        text += `  │ Loading Time:    ${attempt.loadingTime.toFixed(0)}ms\n`;
        
        const recommendation = this.getRecommendation(attempt);
        if (recommendation) {
          text += `  │\n`;
          text += `  │ 💡 RECOMMENDATION:\n`;
          text += `  │    ${recommendation}\n`;
        }
        
        text += `  └────────────────────────────────────────────────────────────\n\n`;
      });
    });

    text += '═══════════════════════════════════════════════════════════════\n';
    text += `Generated: ${new Date().toLocaleString()}\n`;
    text += 'Fast Stream Player - Fragment Failure Report\n';
    text += '═══════════════════════════════════════════════════════════════\n';

    return text;
  }

  destroy() {
    if (this.modal) {
      this.modal.remove();
      this.modal = null;
    }
    this.isVisible = false;
    this.failedFragments = null;
  }
}
