const configuredApiBaseUrl = window.MELIO_API_BASE_URL?.trim();
const apiBaseUrl = configuredApiBaseUrl || window.location.origin;

let parsedApiUrl;
try {
  parsedApiUrl = new URL(apiBaseUrl);
} catch {
  throw new Error("MELIO_API_BASE_URL must be an absolute URL.");
}

const isLocalHttp = parsedApiUrl.protocol === "http:" &&
  ["localhost", "127.0.0.1"].includes(parsedApiUrl.hostname);
if ((parsedApiUrl.protocol !== "https:" && !isLocalHttp) ||
    parsedApiUrl.username || parsedApiUrl.password) {
  throw new Error("MELIO_API_BASE_URL must use HTTPS outside local development and must not contain credentials.");
}

export const APP_CONFIG = Object.freeze({
  apiBaseUrl: parsedApiUrl.href.replace(/\/+$/, "")
});
