# 🔍 Quick Start: Using the Diagnostic Tool

## Finding the Button

Look for the **🔍 magnifying glass icon** in your player controls:

```
Bottom Control Bar → Right Side → Between Settings (⚙️) and More (⋮)
```

## What Each Tab Shows

| Tab | What It Shows | When to Use |
|-----|--------------|-------------|
| **Overview** | Quick health check with status cards | First thing to check |
| **Recommendations** | AI-generated solutions for detected issues | To fix problems |
| **Player State** | Video source, quality, current state | Video not loading |
| **Network** | HTTP requests, failures, CORS errors | Network issues |
| **Fragments** | HLS/DASH segment downloads | Buffering problems |
| **Environment** | Browser, OS, incognito mode | Compatibility issues |
| **Capabilities** | Codec support, Web APIs | "Format not supported" errors |
| **Codecs** | H.264, VP9, AV1 support matrix | Codec problems |
| **Performance** | Memory usage, page load times | Slowness, crashes |

## How to Copy Diagnostic Data

### Method 1: Auto Copy (Easiest)
1. Click **"Copy JSON"** or **"Copy Text"** button
2. Wait for ✅ success notification
3. Paste (Ctrl+V) into text editor or GitHub issue

### Method 2: Manual Copy (Most Reliable)
1. Click **"Show Raw"** button (📝)
2. Choose **Text** or **JSON** format
3. Click **"Select All"** button
4. Press **Ctrl+C** (or Cmd+C on Mac)
5. Paste anywhere you need

## Common Problems & Solutions

### "Video won't play"
1. Open diagnostics (🔍 button)
2. Look at **Overview** tab for red ❌ indicators
3. Go to **Recommendations** tab
4. Follow the solutions listed

### "Constant buffering"
1. Check **Fragments** tab
2. Look for failed segments (red numbers)
3. Check **Network** tab for slow requests
4. See **Performance** tab for memory issues

### "Format not supported"
1. Check **Codecs** tab
2. Look for red ❌ marks next to video formats
3. Update your browser or try different format

### "Subtitles not working"
1. Check **Player State** tab
2. See if subtitles are loaded
3. Check **Network** tab for subtitle request failures

## Keyboard Shortcuts

- **Esc** - Close diagnostic modal
- **Tab** - Navigate to diagnostic button
- **Enter/Space** - Open diagnostics (when button focused)
- **Ctrl+C** - Copy (in Show Raw view after selecting)

## Quick Console Commands

Open Browser DevTools (F12), then paste:

```javascript
// Show diagnostics instantly
window.fastStream.showDiagnostics()

// Run diagnostic scan
window.fastStream.diagnosticEngine.runDiagnostics()

// Export as JSON
console.log(JSON.stringify(
  await window.fastStream.diagnosticEngine.runDiagnostics(), 
  null, 
  2
))

// Export as text
const diag = await window.fastStream.diagnosticEngine.runDiagnostics();
console.log(window.fastStream.diagnosticEngine.exportText(diag))
```

## Sharing Diagnostics

To share diagnostic data with support:

1. Click **"Show Raw"** button
2. Choose **JSON** format
3. Click **"Select All"**
4. Press **Ctrl+C**
5. Create a [GitHub Gist](https://gist.github.com/) and paste
6. Share the gist link

## Interpreting Status Cards

### ✅ Green (OK)
Everything working normally

### ⚠️ Yellow (Warning)
Minor issues, video might still work but degraded

### ❌ Red (Critical)
Major problem preventing playback

## Most Useful Tabs by Issue Type

| Issue | Check These Tabs (in order) |
|-------|----------------------------|
| Won't Play | Overview → Recommendations → Player State |
| Network Errors | Network → Recommendations |
| Buffering | Fragments → Network → Performance |
| Quality Issues | Player State → Capabilities → Codecs |
| Crashes | Performance → Environment |
| CORS Errors | Network → Recommendations |

## Tips

💡 **Always start with Overview tab** - gives you instant health check

💡 **Recommendations tab is your friend** - AI analyzes everything and tells you what to fix

💡 **Use Show Raw for bug reports** - gives complete technical details

💡 **Refresh diagnostics after changes** - click 🔄 to see if fixes worked

💡 **Keep diagnostics open while testing** - easier to see changes in real-time

## Need Help?

1. Check **Recommendations** tab first
2. Use **Show Raw** to get full diagnostic data
3. Share JSON output with support team
4. Include browser version and OS info (shown in Environment tab)

---

**Remember:** The diagnostic tool is ALWAYS available - you don't need a video loaded to use it!
