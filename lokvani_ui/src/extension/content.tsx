import { createRoot, type Root } from "react-dom/client";
import baseCss from "../index.css?inline";
import appCss from "../App.css?inline";
import widgetCss from "./widget.css?inline";
import { setApiFetch } from "../services/api.ts";
import FloatingWidget from "./FloatingWidget.tsx";

const HOST_ID = "lokvani-floating-widget-host";

interface ExtensionMessage {
  type: "LOKVANI_OPEN_WIDGET" | "LOKVANI_TOGGLE_WIDGET" | "LOKVANI_CLOSE_WIDGET";
}

interface BgFetchResponse {
  ok: boolean;
  status: number;
  statusText: string;
  bodyText: string;
  contentType: string;
}

declare global {
  interface Window {
    __LOKVANI_WIDGET_BOOTSTRAPPED__?: boolean;
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Proxies API calls through the MV3 background worker so HTTPS government sites
 * don't block local HTTP FastAPI calls as mixed content or via page CSP.
 */
async function backgroundFetch(url: string, init?: RequestInit): Promise<Response> {
  if (!chrome?.runtime?.sendMessage) {
    return fetch(url, init);
  }

  let bodyKind: "none" | "text" | "formdata" = "none";
  let bodyText: string | undefined;
  const formEntries: Array<
    | { name: string; kind: "text"; value: string }
    | { name: string; kind: "file"; filename: string; contentType: string; base64: string }
  > = [];

  if (init?.body instanceof FormData) {
    bodyKind = "formdata";
    for (const [name, value] of init.body.entries()) {
      if (value instanceof Blob) {
        formEntries.push({
          name,
          kind: "file",
          filename: value instanceof File ? value.name : "upload",
          contentType: value.type || "application/octet-stream",
          base64: await blobToBase64(value),
        });
      } else {
        formEntries.push({ name, kind: "text", value });
      }
    }
  } else if (typeof init?.body === "string") {
    bodyKind = "text";
    bodyText = init.body;
  }

  const headers: Record<string, string> = {};
  if (init?.headers) {
    new Headers(init.headers).forEach((val, key) => {
      headers[key] = val;
    });
  }

  const reply = (await chrome.runtime.sendMessage({
    type: "LOKVANI_API_FETCH",
    url,
    method: init?.method || "GET",
    headers,
    bodyKind,
    bodyText,
    formEntries,
  })) as BgFetchResponse | undefined;

  if (!reply) {
    throw new TypeError("Extension background worker did not respond.");
  }

  return new Response(reply.bodyText, {
    status: reply.status,
    statusText: reply.statusText,
    headers: { "Content-Type": reply.contentType || "application/json" },
  });
}

if (!window.__LOKVANI_WIDGET_BOOTSTRAPPED__) {
  window.__LOKVANI_WIDGET_BOOTSTRAPPED__ = true;
  setApiFetch(backgroundFetch);

  let host: HTMLDivElement | null = null;
  let root: Root | null = null;

  function isMounted(): boolean {
    return Boolean(host && document.documentElement.contains(host));
  }

  function unmountWidget(notifyBackground: boolean) {
    if (root) {
      root.unmount();
      root = null;
    }
    if (host) {
      host.remove();
      host = null;
    }
    if (notifyBackground && chrome?.runtime?.sendMessage) {
      chrome.runtime.sendMessage({ type: "LOKVANI_WIDGET_CLOSED" }).catch(() => {});
    }
  }

  function mountWidget() {
    if (isMounted()) return;
    host = document.createElement("div");
    host.id = HOST_ID;
    host.style.all = "initial";
    const shadow = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `${baseCss}\n${appCss}\n${widgetCss}`;
    shadow.appendChild(style);

    const mountPoint = document.createElement("div");
    mountPoint.className = "lv-shadow-root";
    shadow.appendChild(mountPoint);

    document.documentElement.appendChild(host);
    root = createRoot(mountPoint);
    root.render(<FloatingWidget onClose={() => unmountWidget(true)} />);
  }

  chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
    if (!message?.type) return;
    if (message.type === "LOKVANI_OPEN_WIDGET") {
      mountWidget();
    } else if (message.type === "LOKVANI_CLOSE_WIDGET") {
      unmountWidget(false);
    } else if (message.type === "LOKVANI_TOGGLE_WIDGET") {
      if (isMounted()) {
        unmountWidget(true);
      } else {
        mountWidget();
      }
    }
  });
}
