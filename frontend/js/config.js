const isLocalDevelopment = ["localhost", "127.0.0.1"].includes(window.location.hostname);
const configuredApiBaseUrl = window.MELIO_API_BASE_URL?.trim();
const sameOriginCompose = isLocalDevelopment && window.location.port === "5500";
const apiBaseUrl = configuredApiBaseUrl ||
  (sameOriginCompose ? window.location.origin : isLocalDevelopment ? "https://localhost:7259" : window.location.origin);

if (!apiBaseUrl) {
  throw new Error("Production deployment must provide window.MELIO_API_BASE_URL.");
}

let parsedApiUrl;
try {
  parsedApiUrl = new URL(apiBaseUrl);
} catch {
  throw new Error("MELIO_API_BASE_URL must be an absolute HTTPS URL.");
}

const allowedLocalHttp = isLocalDevelopment && parsedApiUrl.origin === window.location.origin;
if ((parsedApiUrl.protocol !== "https:" && !allowedLocalHttp) ||
    parsedApiUrl.username || parsedApiUrl.password) {
  throw new Error("MELIO_API_BASE_URL must use HTTPS, except for the same-origin local Docker development server, and must not contain credentials.");
}

export const APP_CONFIG = Object.freeze({
  apiBaseUrl: parsedApiUrl.href.replace(/\/+$/, "")
});
