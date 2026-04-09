// Background service worker – handles screenshot capture only
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'CAPTURE_SCREENSHOT') {
    chrome.tabs.captureVisibleTab(null, { format: 'jpeg', quality: 60 }, (dataUrl) => {
      if (chrome.runtime.lastError) {
        sendResponse(null);
      } else {
        // Strip the "data:image/jpeg;base64," prefix to save space
        const b64 = dataUrl ? dataUrl.split(',')[1] : null;
        sendResponse(b64);
      }
    });
    return true; // keep message channel open for async response
  }
});
