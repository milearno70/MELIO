const { contextBridge } = require("electron");

const apiArgument = process.argv.find((argument) =>
  argument.startsWith("--melio-api-base-url=")
);
const apiBaseUrl = apiArgument
  ? apiArgument.slice("--melio-api-base-url=".length)
  : "https://localhost:7259";

contextBridge.exposeInMainWorld("MELIO_API_BASE_URL", apiBaseUrl);
