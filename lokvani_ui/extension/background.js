// LokVani MV3 service worker.
// Opens the floating widget ONLY when:
//   1. The user clicks the LokVani toolbar icon on Chrome, OR
//   2. The user switches/navigates to another tab while the LokVani website is open.

const LOKVANI_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

// Tracks tabs where the user explicitly clicked Close so auto-open respects them
// until they click the toolbar icon or close the tab.
const closedTabs = new Set();

function isInjectableUrl(url) {
  return Boolean(url && (url.startsWith("http://") || url.startsWith("https://")));
}

function isLokvaniUrl(url) {
  if (!url) return false;
  return LOKVANI_ORIGINS.some((origin) => url.startsWith(origin));
}

async function isLokvaniSiteOpen() {
  const tabs = await chrome.tabs.query({});
  return tabs.some((tab) => isLokvaniUrl(tab.url));
}

async function sendToTab(tabId, message) {
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch {
    // Content script wasn't injected yet (e.g. tab existed before extension load)
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["content.js"],
      });
      await chrome.tabs.sendMessage(tabId, message);
    } catch {
      // Restricted browser pages (chrome://, Chrome Web Store, etc.)
    }
  }
}

// 1. Toolbar icon click toggles the floating widget on the active tab
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab?.id || !isInjectableUrl(tab.url)) return;
  closedTabs.delete(tab.id);
  await sendToTab(tab.id, { type: "LOKVANI_TOGGLE_WIDGET" });
});

// 2. Switching tabs while LokVani website is open opens the floating widget
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  if (closedTabs.has(tabId)) return;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!isInjectableUrl(tab.url) || isLokvaniUrl(tab.url)) return;
    if (await isLokvaniSiteOpen()) {
      await sendToTab(tabId, { type: "LOKVANI_OPEN_WIDGET" });
    }
  } catch {
    // Tab closed before lookup
  }
});

// 3. Navigating to another page in a tab while LokVani website is open
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete") return;
  if (closedTabs.has(tabId)) return;
  if (!isInjectableUrl(tab.url) || isLokvaniUrl(tab.url)) return;
  if (await isLokvaniSiteOpen()) {
    await sendToTab(tabId, { type: "LOKVANI_OPEN_WIDGET" });
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  closedTabs.delete(tabId);
});

function base64ToBlob(base64, contentType) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: contentType });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "LOKVANI_WIDGET_CLOSED") {
    if (sender.tab?.id) closedTabs.add(sender.tab.id);
    return false;
  }

  if (message?.type === "LOKVANI_API_FETCH") {
    (async () => {
      try {
        const init = {
          method: message.method || "GET",
          headers: message.headers || {},
        };

        if (message.bodyKind === "formdata" && Array.isArray(message.formEntries)) {
          const formData = new FormData();
          for (const entry of message.formEntries) {
            if (entry.kind === "file") {
              formData.append(
                entry.name,
                base64ToBlob(entry.base64, entry.contentType),
                entry.filename
              );
            } else {
              formData.append(entry.name, entry.value);
            }
          }
          init.body = formData;
        } else if (message.bodyKind === "text") {
          init.body = message.bodyText;
        }

        const res = await fetch(message.url, init);
        const bodyText = await res.text();
        sendResponse({
          ok: res.ok,
          status: res.status,
          statusText: res.statusText,
          bodyText,
          contentType: res.headers.get("content-type") || "application/json",
        });
      } catch (err) {
        sendResponse({
          ok: false,
          status: 0,
          statusText: "NETWORK_ERROR",
          bodyText: JSON.stringify({
            success: false,
            error: {
              code: "NETWORK_ERROR",
              message:
                err instanceof Error
                  ? err.message
                  : "Could not reach the LokVani backend.",
            },
          }),
          contentType: "application/json",
        });
      }
    })();
    return true; // keep message channel open for async sendResponse
  }

  return false;
});
