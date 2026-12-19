const configuredApiBaseUrl = window.MELIO_API_BASE_URL?.trim();
const apiBaseUrl = configuredApiBaseUrl || window.location.origin;

let parsedApiUrl;
try {
  parsedApiUrl = new URL(apiBaseUrl);
} catch {
  throw new Error("MELIO_API_BASE_URL must be an absolute URL.");
}

if (!["https:", "http:"].includes(parsedApiUrl.protocol) ||
    parsedApiUrl.username || parsedApiUrl.password) {
  throw new Error("MELIO_API_BASE_URL must be an HTTP(S) URL without credentials.");
}

export const APP_CONFIG = Object.freeze({
  apiBaseUrl: parsedApiUrl.href.replace(/\/+$/, "")
});
