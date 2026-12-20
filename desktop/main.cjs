const { app, BrowserWindow, dialog, shell } = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const FRONTEND_ROOT = path.resolve(app.getAppPath(), "frontend");
const PORT = Number.parseInt(process.env.MELIO_DESKTOP_PORT || "5500", 10);
const API_BASE_URL = process.env.MELIO_API_BASE_URL || "https://localhost:7259";
const LOCAL_ORIGIN = `http://127.0.0.1:${PORT}`;

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf"
};

let staticServer;
let mainWindow;

function resolveFrontendFile(requestUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestUrl, LOCAL_ORIGIN).pathname);
  } catch {
    return null;
  }

  const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const filePath = path.resolve(FRONTEND_ROOT, relativePath);
  if (filePath !== FRONTEND_ROOT && !filePath.startsWith(FRONTEND_ROOT + path.sep)) {
    return null;
  }
  return filePath;
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      if (!["GET", "HEAD"].includes(request.method || "GET")) {
        response.writeHead(405, { Allow: "GET, HEAD" }).end();
        return;
      }

      const filePath = resolveFrontendFile(request.url || "/");
      if (!filePath) {
        response.writeHead(400).end("Invalid path");
        return;
      }

      fs.stat(filePath, (statError, stats) => {
        if (statError || !stats.isFile()) {
          response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
          return;
        }

        const contentType = CONTENT_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
        response.writeHead(200, {
          "Content-Type": contentType,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store"
        });
        if (request.method === "HEAD") {
          response.end();
          return;
        }
        fs.createReadStream(filePath).pipe(response);
      });
    });

    server.once("error", reject);
    server.listen(PORT, "127.0.0.1", () => {
      staticServer = server;
      resolve();
    });
  });
}

function isLocalAppUrl(value) {
  try {
    return new URL(value).origin === LOCAL_ORIGIN;
  } catch {
    return false;
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 980,
    minHeight: 680,
    show: false,
    backgroundColor: "#fffbed",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      additionalArguments: [`--melio-api-base-url=${API_BASE_URL}`]
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!isLocalAppUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isLocalAppUrl(url)) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("closed", () => { mainWindow = null; });
  void mainWindow.loadURL(LOCAL_ORIGIN);
}

app.whenReady().then(async () => {
  app.setAppUserModelId("com.melio.study");
  if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) {
    dialog.showErrorBox("MELIO could not start", "MELIO_DESKTOP_PORT must be between 1024 and 65535.");
    app.quit();
    return;
  }

  try {
    const apiUrl = new URL(API_BASE_URL);
    if (apiUrl.protocol !== "https:" || apiUrl.username || apiUrl.password)
      throw new Error("The API URL must use HTTPS and must not contain credentials.");
    await startStaticServer();
    createWindow();
  } catch (error) {
    dialog.showErrorBox(
      "MELIO could not start",
      `Could not start the local app server on port ${PORT}. Check that the port is free and the API URL is valid.\n\n${error.message}`
    );
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && staticServer) createWindow();
});

app.on("before-quit", () => {
  if (staticServer) staticServer.close();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
