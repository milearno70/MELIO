# MELIO for Windows

This is a lightweight Electron desktop host for the existing MELIO web application. It packages the same frontend; the ASP.NET Core API and SQL Server remain separate services.

## Requirements

- Windows 10/11 x64
- Node.js 22+
- MELIO ASP.NET Core API running over HTTPS, or a deployed HTTPS API
- SQL Server configured for that API

## Development

From the repository root:

```powershell
npm install
$env:MELIO_API_BASE_URL = "https://localhost:7259"
npm run desktop:start
```

The desktop host serves the bundled frontend at `http://127.0.0.1:5500`. Configure the API CORS allow-list to include that exact origin:

```powershell
dotnet user-secrets set "Cors:AllowedOrigins:0" "http://127.0.0.1:5500"
```

If the API uses another HTTPS address, set `MELIO_API_BASE_URL` before launching the desktop app. If port 5500 is already occupied, set `MELIO_DESKTOP_PORT` to another free port and add the matching `http://127.0.0.1:<port>` origin to the API CORS allow-list.

## Build the Windows installer

```powershell
npm install
npm run desktop:build:win
```

The NSIS installer is written to `dist/`. GitHub Actions builds the installer on Windows, silently installs it in the Windows runner, launches the installed executable, verifies that its local frontend server returns the MELIO page, and then publishes the installer artifact. This is a Windows CI smoke test; it does not replace installation on a student's own Windows 10/11 computer.

## Security and limitations

- The renderer has context isolation enabled, Node integration disabled, sandboxing enabled, and external navigation is handed to the system browser.
- The desktop app does not bundle SQL Server, API secrets, or user data.
- The API must be reachable over HTTPS and configured to allow the local desktop origin.
- This is a desktop wrapper around the existing web application, not a separately implemented native Windows UI.
