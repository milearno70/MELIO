# MELIO Implementation Report

**Date:** 2026-12-20  
**Branch:** feature/melio-complete-audit

## Implemented on this branch

### Planner / SQL Server CRUD
- Extended `TaskItem` with description, priority, and nullable due date.
- Extended create/update DTOs and the authenticated Tasks API to create, read, partially update, complete, and delete account-owned tasks.
- Added EF migration `20261220120000_ExpandPlannerTasks` and an idempotent SQL Server script at `database/migrations/20261220_ExpandPlannerTasks.sql`.
- Replaced planner localStorage/sample-task behavior with API-backed loading and persistence.
- Preserved the existing dashboard and Pomodoro task API contract.

### Pet progression
- API now derives XP, level, focus-session identifiers, reward eligibility, and treat totals from persisted completed focus-session rows.
- Validates care-state transitions and reward claims; ignores client-submitted XP, level, treats, and awarded-session IDs.
- Frontend no longer increments XP for pet care actions or reward claims and consumes the server's canonical pet response.
- Pomodoro syncs a completed session before refreshing server pet progress.
- Added authenticated server-owned start/pause/resume/complete/skip endpoints. Start/end timestamps and focused seconds are derived by the API; paused time is excluded. Legacy client-submitted historical sessions remain available for compatibility but are marked unverified and cannot grant Mochi XP.

### Account preferences
- Namespaced profile, appearance, and notification browser cache keys by authenticated user ID.
- Updated Settings and app-shell call sites to pass the current user.
- Updated profile display immediately after a successful save.

### Automated tests and browser workflow
- Added Auth tests for registration, password hashing, login, invalid credentials, and duplicate normalized email.
- Added Tasks tests for create/update/delete, deadline clearing, validation, and owner isolation.
- Added Pet State tests for server-derived XP/level/treats/session IDs and rejection of an unearned focus reward.
- Added Preferences tests for per-account isolation.
- Added Study Sessions tests for idempotency, ownership, and focused-time validation.
- Added Library file-storage tests for per-user private storage, valid reads/deletion, and invalid PDF signature rejection.
- Added Playwright Chromium coverage for mocked planner/Pomodoro UI and a full-stack suite against real Docker Compose, SQL Server, and ASP.NET Core for task CRUD/ownership, Pomodoro lifecycle, Library PDF upload/download/metadata/reading progress/annotations, and pet reward anti-spoofing. Final CI run #190 passed all four full-stack scenarios.
- Added CI browser workflow and pinned its runner to Ubuntu 24.04 because the Playwright release in use does not support the then-default Ubuntu 26.04 image.

### Windows desktop wrapper
- Added Electron main/preload files with context isolation, sandboxing, disabled Node integration, exact loopback-origin navigation, and HTTPS API URL validation.
- Added x64 NSIS packaging configuration and a Windows GitHub Actions artifact workflow.
- Windows CI successfully built, silently installed, and launched the unsigned installer; the local frontend server returned HTTP 200. The desktop app is a packaged shell around the web frontend; backend/API and SQL Server are external services.

### Documentation
- Updated README, audit, implementation, deployment, test, and remaining-task documentation.

## Earlier fixes already present in the branch base

The audit branch was created from the then-current main head, which already contained these four commits:
- `81af6a3` — replace the misleading password reset form with a clear unavailable-state page.
- `0dc2d7b` — clarify password reset availability on the login page.
- `3b5f5f3` — register an IP-based fixed-window rate-limit policy.
- `b2318d8` — apply the policy to registration and login endpoints.

These commits were made on `main` before the audit branch was created; they are not new audit-branch implementation commits.

## Not yet complete

- A server-owned Pomodoro session lifecycle to make focus rewards tamper-resistant.
- Library controller upload/download/metadata ownership tests and SQL Server integration tests.
- Full-stack browser E2E against a real API and SQL Server; current Playwright API is mocked.
- Real Windows installation/runtime smoke test and code signing.
- Password reset email/token workflow and actual reminder delivery.
- Production domain, TLS, secrets, licensed database, monitoring, backup/restore, and deployment verification.

No feature is described as complete solely because its UI exists.
