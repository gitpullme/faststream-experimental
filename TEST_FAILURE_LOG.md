# Testing the Failure Log Feature

## Step-by-Step Testing Guide

### 1. Reload the Extension

**Important:** After making code changes, you MUST reload the extension:

1. Open Chrome/Edge and go to `chrome://extensions/`
2. Find "Fast Stream" extension
3. Click the **Reload** button (circular arrow icon)
4. Refresh any open video pages

### 2. Open Browser Console

1. Press **F12** to open Developer Tools
2. Click on the **Console** tab
3. Keep it open while testing

### 3. Test the Feature

When you see the red "Fragment Failed! Click to retry" message:

#### Test A: Shift+Click
1. Hold down the **Shift** key
2. Click on the red failure message
3. Check console for output starting with "🔍 Checking for failed fragments..."

#### Test B: Right-Click
1. Right-click on the red failure message
2. Check console for output

#### Test C: Normal Click
1. Click normally (without Shift)
2. Should retry fragments (existing behavior)

### 4. What You Should See in Console

#### If Working Correctly:

**When Shift+Click or Right-Click:**
```
🔍 Checking for failed fragments...
📊 Found X failed fragments
📊 Fragment Failure Report (X failed)
  ❌ Fragment #1: Level XXX, Segment XX
    [Detailed tables with failure information]
```

**If no failures have logs yet:**
```
🔍 Checking for failed fragments...
📊 Found 0 failed fragments
📊 No Failed Fragments
ℹ️ This could mean:
  • All fragments loaded successfully
  • Failed fragments were retried and succeeded
  • No fragments have been attempted yet
```

#### Debugging Output:

You should also see:
```
Reset failed clicked, shiftKey: true
Showing failure log...
```

### 5. Common Issues

#### Issue: Nothing happens when clicking
**Possible causes:**
- Extension not reloaded after code changes
- JavaScript error preventing execution
- Console not open to see output

**Solution:**
1. Reload extension at `chrome://extensions/`
2. Refresh the video page
3. Open console (F12) BEFORE clicking
4. Look for any red error messages in console

#### Issue: "Reset failed clicked" appears but no log
**Possible causes:**
- No failed fragments have failure logs yet
- Fragments failed before the new code was loaded

**Solution:**
1. Wait for new fragments to fail
2. The new logging only applies to fragments that fail AFTER the code update
3. Try a different video or quality level to trigger new failures

#### Issue: Console shows "No Failed Fragments"
**This is normal if:**
- All fragments loaded successfully
- Failed fragments were already retried and succeeded
- You need to wait for a fragment to fail first

**To test with actual failures:**
1. Try a video that was previously failing
2. Switch to a higher quality that might fail
3. Throttle your network in DevTools (Network tab → Throttling)

### 6. Verify Code is Loaded

To check if your changes are active, run this in the console:

```javascript
// Check if the method exists
console.log(typeof window.client?.showFailureLog);
// Should output: "function"

// Try calling it directly
window.client?.showFailureLog();
// Should show the failure log or "No Failed Fragments"
```

### 7. Force a Test

If you want to test without waiting for real failures, you can manually create a test log:

```javascript
// In browser console, run:
if (window.client) {
  // Create a fake failed fragment for testing
  const testFrag = {
    levelID: 'test-1080p',
    sn: 42,
    start: 10.5,
    end: 14.5,
    duration: 4.0,
    failureLog: [
      {
        timestamp: new Date().toISOString(),
        attempt: 1,
        url: 'https://example.com/test-segment.m4s',
        rangeStart: 0,
        rangeEnd: 524288,
        httpStatus: 429,
        httpStatusText: 'Too Many Requests',
        errorCode: 429,
        errorText: 'Rate Limited',
        timedout: false,
        aborted: false,
        retryCount: 6,
        loaded: 0,
        total: 524288,
        loadingTime: 5000
      }
    ]
  };
  
  // Temporarily inject it
  const originalMethod = window.client.getFailedFragments;
  window.client.getFailedFragments = function() {
    return [testFrag];
  };
  
  // Show the log
  window.client.showFailureLog();
  
  // Restore original method
  window.client.getFailedFragments = originalMethod;
}
```

### 8. Check Network Tab

While testing, also check the Network tab in DevTools:
1. Filter by "media" or the video domain
2. Look for failed requests (red status)
3. Click on failed requests to see details
4. Compare with what appears in the failure log

### 9. Expected Timeline

1. **Fragment fails** → Failure is logged in DownloadEntry
2. **Fragment permanently fails** → Failure log copied to Fragment
3. **You click Shift+Click** → showFailureLog() reads Fragment.failureLog
4. **Console displays** → Formatted output with all details

### 10. Troubleshooting Checklist

- [ ] Extension reloaded at chrome://extensions/
- [ ] Video page refreshed after reload
- [ ] Browser console open (F12)
- [ ] Console tab selected (not Elements or Network)
- [ ] Holding Shift key while clicking
- [ ] Clicking on the red failure message (not elsewhere)
- [ ] Fragments have actually failed (red message visible)
- [ ] No JavaScript errors in console (red text)

## Quick Test Commands

Run these in the console to verify everything is working:

```javascript
// 1. Check if client exists
console.log('Client exists:', !!window.client);

// 2. Check if method exists
console.log('showFailureLog exists:', typeof window.client?.showFailureLog);

// 3. Check if getFailedFragments exists
console.log('getFailedFragments exists:', typeof window.client?.getFailedFragments);

// 4. Try to get failed fragments
console.log('Failed fragments:', window.client?.getFailedFragments());

// 5. Try to show log
window.client?.showFailureLog();
```

## Need More Help?

If it's still not working:

1. Copy ALL console output (including errors)
2. Check if there are any red error messages
3. Verify the extension version matches your code
4. Try in an incognito window (to rule out conflicts)
5. Check if other extensions are interfering
