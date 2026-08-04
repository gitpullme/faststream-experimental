# Testing the Diagnostics Feature

## How to Test

### 1. Load the Extension
1. Open Chrome/Edge browser
2. Go to `chrome://extensions/` or `edge://extensions/`
3. Enable "Developer mode"
4. Click "Load unpacked"
5. Select the `d:\Projects\faststream` folder

### 2. Find the Diagnostic Button
The button should appear in the player controls:
- **Icon**: 🔍 (magnifying glass emoji)
- **Location**: Right side of controls, before the "More" button
- **Tooltip**: "Open Playback Diagnostics - Analyze why videos are not playing"

### 3. Where to Look
The diagnostic button appears on the **bottom control bar** of the video player:
```
[Play] [Volume] [Time]                    [🔗] [🔊] [CC] [⚙️] [🔍] [⋮] [📥] [⛶]
```
Position: Between Settings (⚙️) and More (⋮) buttons

### 4. Test Scenarios

#### A. With No Video
1. Open the FastStream player without any video
2. The 🔍 button should be **visible**
3. Click it to see diagnostics
4. Should show: "No player instance" or "No video source loaded"

#### B. With Working Video
1. Load a video that plays successfully
2. Click the 🔍 button
3. Should show:
   - ✅ Green status cards for Player, Network, Fragments
   - Browser capabilities
   - No critical issues
   - "No Issues Detected" in Recommendations tab

#### C. With Failed Video
1. Try to load a broken video URL or blocked source
2. Click the 🔍 button
3. Should show:
   - ❌ Red status indicators
   - Failed network requests
   - Critical recommendations
   - Specific error codes and solutions

### 5. Test Each Tab

1. **Overview**: Quick health check with status cards
2. **Recommendations**: List of issues and solutions
3. **Player State**: Video source, element state, quality levels
4. **Network**: HTTP requests, CORS errors, timeouts
5. **Fragments**: HLS/DASH segment download status
6. **Environment**: Browser, platform, incognito detection
7. **Capabilities**: MSE, Web Audio, codec support
8. **Codecs**: H.264, VP9, AV1 support matrix
9. **Performance**: Memory usage, page load times

### 6. Test Export Features

1. Click "JSON" button - should copy JSON to clipboard
2. Click "Text" button - should copy text report to clipboard
3. Paste into text editor to verify content
4. Click "Refresh" to re-run diagnostics

### 7. Keyboard & Accessibility

- Press `Tab` to navigate to the 🔍 button
- Press `Enter` or `Space` to open diagnostics
- Press `Esc` to close the modal
- Check that screen readers announce the button

## Troubleshooting

### Button Not Visible

**Check 1: HTML is correct**
```javascript
// Open browser DevTools (F12) and run:
document.querySelector('.fluid_button_diagnostics');
// Should return the button element, not null
```

**Check 2: CSS is loaded**
```javascript
// Check if DiagnosticModal.css is loaded:
Array.from(document.styleSheets).find(s => s.href?.includes('DiagnosticModal.css'));
```

**Check 3: Button is in DOM**
```javascript
// Count all fluid_button elements:
document.querySelectorAll('.fluid_button').length;
// Should include diagnostics button
```

**Check 4: Classes applied**
```javascript
const btn = document.querySelector('.fluid_button_diagnostics');
console.log('Has hidden class:', btn?.classList.contains('hidden'));
// Should be FALSE
```

### Modal Doesn't Open

**Check 1: Event listener attached**
```javascript
// The button should have a click listener
const btn = document.querySelector('.fluid_button_diagnostics');
console.log('Has listeners:', getEventListeners(btn));
```

**Check 2: DiagnosticModal exists**
```javascript
// Check if modal is instantiated:
console.log('Client exists:', !!window.fastStream);
console.log('Interface exists:', !!window.fastStream?.interfaceController);
console.log('Modal exists:', !!window.fastStream?.interfaceController?.diagnosticModal);
```

**Check 3: DiagnosticEngine exists**
```javascript
console.log('Engine exists:', !!window.fastStream?.diagnosticEngine);
```

**Check 4: Manual trigger**
```javascript
// Try showing diagnostics manually:
window.fastStream.showDiagnostics();
// Or directly:
window.fastStream.interfaceController.diagnosticModal.show();
```

### Errors in Console

**Common errors:**

1. **"Cannot read property 'show' of undefined"**
   - DiagnosticModal not instantiated
   - Check InterfaceController constructor

2. **"diagnosticEngine.runDiagnostics is not a function"**
   - DiagnosticEngine not imported or instantiated
   - Check FastStreamClient constructor

3. **"DOMElements.diagnosticsButton is null"**
   - Button not in HTML
   - Check index.html for the button element

4. **CSS not applied**
   - Check that DiagnosticModal.css is linked in index.html
   - Verify the file path is correct

## Expected Console Output

When everything works correctly:
```
FastStream v1.3.76
[FastStream] Player loaded
[FastStream] Diagnostic engine initialized
[Diagnostic] Button attached to: <div class="fluid_button fluid_button_diagnostics">
```

## Manual Console Test

Run this in browser DevTools Console:
```javascript
// Step 1: Verify button exists
const btn = document.querySelector('.fluid_button_diagnostics');
console.log('Button found:', !!btn);
console.log('Button visible:', !btn?.classList.contains('hidden'));

// Step 2: Verify client exists
console.log('Client exists:', !!window.fastStream);

// Step 3: Try to show diagnostics
if (window.fastStream) {
  window.fastStream.showDiagnostics();
} else {
  console.error('FastStream client not loaded!');
}

// Step 4: Check diagnostic data
if (window.fastStream?.diagnosticEngine) {
  window.fastStream.diagnosticEngine.runDiagnostics().then(d => {
    console.log('Diagnostics:', d);
    console.log('Recommendations:', d.recommendations);
  });
}
```

## Success Criteria

✅ The feature is working correctly if:
1. 🔍 button is visible in player controls
2. Clicking the button opens a modal
3. Modal shows 9 tabs (Overview, Recommendations, Player State, etc.)
4. Tabs can be switched by clicking
5. Data is populated in each tab
6. Export buttons copy to clipboard
7. Refresh button re-runs diagnostics
8. Close (X) button or Esc key closes modal
9. No JavaScript errors in console
10. Button remains visible even when no video is loaded

## Quick Access Methods

For developers/power users:

**Method 1: Console Command**
```javascript
window.fastStream.showDiagnostics()
```

**Method 2: Keyboard Shortcut** (if implemented)
- Currently none, but could add `Ctrl+Shift+D`

**Method 3: Right-click Context Menu** (future enhancement)
- Could add "Show Diagnostics" to video right-click menu

**Method 4: On Error Auto-show** (future enhancement)
- Could automatically show diagnostics when video fails

## Report Issues

If the button doesn't appear or doesn't work:
1. Open browser DevTools (F12)
2. Go to Console tab
3. Run the "Manual Console Test" above
4. Take screenshots of:
   - The player controls (to show missing button)
   - Console output (to show any errors)
   - Network tab (to verify files loaded)
5. Check browser version and OS
