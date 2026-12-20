# MELIO Complete Audit Report

**Audit date:** 2026-12-20  
**Repository:** milearno70/MELIO  
**Branch:** feature/melio-complete-audit  
**Scope:** Source inspection, fixes, automated tests, SQL Server integration, Chromium workflows, and Windows CI smoke testing.

## Architecture

- Frontend: static HTML/CSS and Vanilla JavaScript.
- Backend: ASP.NET Core 10 Web API.
- Persistence: Entity Framework Core and SQL Server.
- Authentication: JWT bearer authentication and ASP.NET Identity password hashing.
- Deployment: Docker Compose with SQL Server, migration bundle, API, and Nginx frontend.
- Desktop: Electron wrapper around the web frontend. API and SQL Server remain separate services.

## Findings and fixes

### Planner and dashboard task stores
**Resolved.** Planner tasks now use the authenticated Tasks API and SQL Server as the source of truth. Task title, description, category, priority, due date, completion, and CRUD operations are persisted. Dashboard and Pomodoro use the same task data.

### Client-trusted pet progression
**Mitigated with server-owned timer lifecycle.** XP, level, eligible rewards, awarded focus-session IDs, and treat totals are derived by the API from persisted verified sessions and validated pet-care transitions. The Pomodoro UI uses server start/pause/resume/complete/skip endpoints. The server records timestamps and calculates active elapsed seconds; legacy imported sessions are unverified and cannot grant Mochi XP. This proves elapsed timer duration, not human attention.

### Cross-account preference cache
**Resolved.** Profile, appearance, and notification cache keys are namespaced by authenticated user ID; preferences are persisted through the account API.

### Password reset and reminder delivery
**Not implemented; honestly disclosed.** The UI does not claim a reset email was sent. Real password-reset and reminder delivery require provider credentials, verified sender/domain, secure token lifecycle, opt-in handling, and operational monitoring.

### Test coverage
**Expanded and verified to the stated scope.** Added .NET tests for authentication, Tasks, pet progression, Preferences, Study Sessions, Library file storage, and Notes. Playwright has both mocked Chromium workflows and a full-stack Docker/SQL Server Chromium suite. The full-stack suite covers Tasks CRUD/ownership, Pomodoro lifecycle, Library PDF upload/download/metadata/favorites/progress/annotations/ownership, and Mochi anti-spoofing.

### Desktop packaging
**Implemented and Windows CI smoke-tested.** Electron uses context isolation, sandboxing, disabled Node integration, loopback hosting, and HTTPS API URL validation. The unsigned x64 NSIS installer built, installed, and launched on a Windows runner; its local frontend server returned HTTP 200. This is not a test on the user's own PC or against their deployed API.

## Security observations

- Inspected Tasks, Notes, Study Sessions, Pet State, Preferences, and Library controller operations scope records to the authenticated user.
- Library files are stored outside the public web root in per-user directories and validated for size/type/signature.
- Login and registration use a fixed-window IP rate limit (10 requests per five minutes). This is a basic abuse control, not a complete credential-stuffing defense.
- Legacy study-session import accepts client-supplied timestamps but marks records unverified; these records cannot grant pet XP.
- Production secrets, provider credentials, and a production SQL Server were not available for direct verification.

## Verification evidence

- **[CI run #193](https://github.com/milearno70/MELIO/actions/runs/50665252737):** all four jobs passed — JavaScript syntax, .NET build/EF snapshot/16 tests, mocked Chromium, and Docker Compose + SQL Server + four full-stack Chromium scenarios.
- **[Windows run #19](https://github.com/milearno70/MELIO/actions/runs/50663777052):** unsigned installer built, installed, launched, and served the local frontend successfully.

## Remaining external/manual release work

The automated branch checks pass, but production readiness requires: target Windows PC/API connectivity verification; SQL Server upgrade and backup/restore drills; provider setup and implementation for password reset/reminder delivery; production domain/TLS/licensed SQL Server/secrets/monitoring; and additional edge-case E2E coverage for Library collections/covers/file replacement, Notes, pet care, and Settings. See [REMAINING_TASKS.md](REMAINING_TASKS.md).
