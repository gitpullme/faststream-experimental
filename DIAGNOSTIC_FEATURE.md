# 🔍 Advanced Playback Diagnostics Feature

## Overview

A comprehensive diagnostic system that provides deep analysis of video playback issues. When a video fails to play, users can click the diagnostic button (🔍) in the player controls to get detailed insights into what's wrong and how to fix it.

## Features

### 1. **Smart Diagnostic Engine**
- **Network Monitoring**: Captures all HTTP requests, tracks failures, timeouts, and CORS errors
- **Media Element Analysis**: Monitors video element states, errors, and buffering
- **Fragment Tracking**: Analyzes HLS/DASH fragment downloads and failures
- **Performance Metrics**: Memory usage, CPU load, network speed estimation
- **Browser Capability Detection**: Checks codec support, MSE, Web Audio, etc.

### 2. **Comprehensive Diagnostic Modal**
Multi-tab interface showing:
- **Overview**: Quick status cards and critical issues
- **Recommendations**: AI-generated solutions based on detected problems
- **Player State**: Current video source, element state, quality levels
- **Network**: Request history, connection info, failed requests
- **Fragments**: Download statistics, per-level breakdown, failed fragments
- **Environment**: Browser info, platform, incognito mode detection
- **Capabilities**: MSE, EME, Web Audio, WebGL, autoplay support
- **Codecs**: Video and audio codec support matrix
- **Performance**: Memory usage, load times, resource counts

### 3. **Intelligent Recommendations**
Automatically generates actionable recommendations for:
- Incognito mode storage limitations
- Missing browser capabilities (MSE, codecs)
- Network failures and CORS issues
- High memory usage
- Media element errors
- Codec incompatibilities
- Autoplay restrictions

### 4. **Export Capabilities**
- **Copy as JSON**: Full diagnostic data for bug reports
- **Copy as Text**: Human-readable diagnostic report

## Usage

### For Users
1. Click the 🔍 icon in the player controls (next to settings)
2. View diagnostic information across multiple tabs
3. Read recommendations for fixing issues
4. Export diagnostics to share with support

### For Developers
```javascript
// Access diagnostic engine
const diagnostics = await window.fastStream.diagnosticEngine.runDiagnostics();

// Show diagnostic modal programmatically
window.fastStream.showDiagnostics();

// Export diagnostics
const jsonReport = window.fastStream.diagnosticEngine.exportJSON(diagnostics);
const textReport = window.fastStream.diagnosticEngine.exportText(diagnostics);
```

## Architecture

### Components

1. **DiagnosticEngine.mjs** (`player/modules/`)
   - Core diagnostic logic
   - Network request monitoring
   - Media element error tracking
   - Performance analysis
   - Recommendation generation

2. **DiagnosticModal.mjs** (`player/ui/`)
   - Modal UI component
   - Tab-based interface
   - Export functionality
   - Real-time diagnostics display

3. **DiagnosticModal.css** (`player/ui/`)
   - Dark theme styling
   - Responsive design
   - Status indicators
   - Progress visualizations

### Integration Points

- **FastStreamClient**: Owns DiagnosticEngine instance, attaches to video elements
- **InterfaceController**: Manages DiagnosticModal lifecycle and button
- **ToolManager**: Registers diagnostic button in toolbar
- **DOMElements**: References diagnostic button element

## Diagnostic Categories

### Network Analysis
- Recent HTTP requests with status and duration
- Failed request identification
- Timeout detection
- CORS error detection
- Average request latency
- Connection info (speed, type, RTT)

### Fragment Analysis (HLS/DASH)
- Total/complete/failed/downloading fragment counts
- Per-level breakdown
- Failed fragment details with URLs
- Download progress visualization
- Failure log integration

### Player State
- Video source URL and mode
- Video element ready state and network state
- Current time, duration, buffered ranges
- Resolution, playback rate, volume
- Active quality levels (video/audio)
- Download manager status

### Browser Environment
- Browser name and version
- Platform and device info
- Incognito mode detection
- Language and localization
- Hardware specs (CPU cores, RAM)
- Network connection type

### Capabilities
- Media Source Extensions (MSE)
- Encrypted Media Extensions (EME)
- Web Audio API
- Web Workers / Service Workers
- WebGL / WebGL2
- Storage (IndexedDB, localStorage, sessionStorage)
- Streams API
- Autoplay policy

### Codec Support
- Video: H.264, VP8, VP9, AV1, HEVC
- Audio: MP3, AAC, Opus, Vorbis, FLAC
- Support levels: "probably", "maybe", "no"

### Performance
- JavaScript heap memory usage
- Memory usage percentage
- Page load timing
- Performance entries count

## Recommendation Engine

The system analyzes all diagnostic data and generates prioritized recommendations:

**Severity Levels:**
- 🚨 **Critical**: Prevents playback entirely
- ⚠️ **Warning**: May cause degraded experience
- ℹ️ **Info**: Helpful information

**Example Recommendations:**
- "H.264 codec not supported → Update browser or install codec pack"
- "15 fragments failed to download (25% failure rate) → Check network connection"
- "Running in Incognito mode → Limited storage may cause buffering issues"
- "5 CORS errors detected → Video server needs proper CORS headers"
- "High memory usage: 85% → Close other tabs or reduce buffer settings"

## Button Visibility

The diagnostic button is:
- ✅ Always visible by default (next to settings gear icon)
- 📍 Located in right toolbar (priority 750, between settings and more)
- 🎨 Uses 🔍 emoji icon
- 💡 Tooltip: "Open Playback Diagnostics - Analyze why videos are not playing"
- ⚙️ Configurable via ToolSettings like other buttons

## Performance Impact

- **Minimal overhead**: Diagnostic monitoring uses passive observers
- **On-demand analysis**: Heavy diagnostics only run when modal is opened
- **Network capture**: Lightweight request interceptor with 50-request history limit
- **Memory footprint**: < 1MB for diagnostic data storage

## Future Enhancements

Potential improvements:
- [ ] Video decoder performance metrics
- [ ] Bandwidth estimation and adaptive bitrate recommendations
- [ ] Automatic issue detection with notifications
- [ ] Historical diagnostic data tracking
- [ ] Export to GitHub Gist for easy sharing
- [ ] Integration with remote logging services
- [ ] Automated test patterns (checkerboard, color bars)
- [ ] Network quality testing (latency, packet loss)

## Testing

To test the diagnostic system:
1. Load a video that fails to play
2. Click the 🔍 diagnostic button
3. Verify all tabs show relevant information
4. Check that recommendations are generated
5. Test JSON/Text export functionality
6. Verify cleanup on modal close

## Troubleshooting

If diagnostics don't work:
1. Check browser console for errors
2. Verify all files are loaded (DiagnosticEngine.mjs, DiagnosticModal.mjs, DiagnosticModal.css)
3. Ensure diagnostic button is visible in player controls
4. Try refreshing the page
5. Check that FastStreamClient has diagnosticEngine property

## Credits

Created for FastStream video player to provide intelligent playback failure analysis and user-friendly troubleshooting.
