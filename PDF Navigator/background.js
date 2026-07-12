
const VIEWER_PAGE = "viewer.html";

function isPdfUrl(url) {
  try {
    const { pathname } = new URL(url);
    return /\.pdf$/i.test(pathname);
  } catch {
    return false;
  }
}

chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId !== 0) return;

  const { url, tabId } = details;

  if (!isPdfUrl(url)) return;
  if (url.startsWith(chrome.runtime.getURL(""))) return;

  const viewerUrl =
    chrome.runtime.getURL(VIEWER_PAGE) + "?file=" + encodeURIComponent(url);

  chrome.tabs.update(tabId, { url: viewerUrl });
});
