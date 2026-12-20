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
- Remaining limitation: the session creation API still accepts client-supplied timestamps and durations. A server-owned timer lifecycle is required for full anti-cheat guarantees.

### Account preferences
- Namespaced profile, appearance, and notification browser cache keys by authenticated user ID.
- Updated Settings and app-shell call sites to pass the current user.
- Updated profile display immediately after a successful save.

### Automated tests and browser workflow
- Added controller tests for Tasks, Pet State, Preferences, and Study Sessions.
- Added Playwright Chromium coverage for planner create/edit/complete/delete. The browser is real; API responses are mocked.
- Added CI browser workflow and pinned its runner to Ubuntu 24.04 because the Playwright release in use does not support the then-default Ubuntu 26.04 image.

### Windows desktop wrapper
- Added Electron main/preload files with context isolation, sandboxing, disabled Node integration, exact loopback-origin navigation, and HTTPS API URL validation.
- Added x64 NSIS packaging configuration and a Windows GitHub Actions artifact workflow.
- The desktop app is a packaged shell around the web frontend; backend/API and SQL Server are external services.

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
- Broader Auth and Library tests, plus SQL Server integration tests.
- Full-stack browser E2E against a real API and SQL Server; current Playwright API is mocked.
- Windows installer CI completion and real Windows launch smoke test.
- Password reset email/token workflow and actual reminder delivery.
- Production domain, TLS, secrets, licensed database, monitoring, backup/restore, and deployment verification.

No feature is described as complete solely because its UI exists.
