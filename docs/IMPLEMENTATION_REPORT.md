# MELIO Implementation Report

**Date:** 2026-12-20  
**Branch:** feature/melio-complete-audit

## Implemented

### Planner / SQL Server CRUD
- Extended TaskItem with description, priority, and nullable due date.
- Extended authenticated Tasks API and DTOs for create/read/update/complete/delete and ownership enforcement.
- Added EF migration `20261220120000_ExpandPlannerTasks` and idempotent SQL Server script.
- Replaced planner localStorage/sample task source of truth with API-backed persistence.

### Mochi and Pomodoro integrity
- API derives XP, level, reward eligibility, focus-session IDs, and treats from persisted verified sessions and validated care transitions.
- Browser no longer sends authoritative XP/level/treat totals.
- Added authenticated server-owned timer start/pause/resume/complete/skip endpoints. Server stamps times and calculates active elapsed seconds, excluding pauses.
- Legacy client-submitted session imports are retained for compatibility but unverified and excluded from XP.

### Account preferences
- Namespaced profile, appearance, and notification cache keys by authenticated user ID.
- Updated Settings and app-shell call sites to pass current account context.
- Updated profile display after successful save and clarified that saved reminder preferences do not imply email/push delivery.

### Automated coverage
- Added 16 .NET API tests across Auth, Tasks, Pet State, Preferences, Study Sessions, Library file storage, and Notes.
- Added mocked Chromium UI workflows.
- Added full-stack Playwright Chromium tests against Docker Compose, ASP.NET Core, and SQL Server: Tasks CRUD/ownership, Pomodoro timer lifecycle, Library PDF upload/download/metadata/favorites/reading progress/annotations/ownership, and Mochi anti-spoofing.
- Latest [CI run #193](https://github.com/milearno70/MELIO/actions/runs/50665252737) passed all four jobs.

### Windows desktop wrapper
- Added Electron main/preload files with context isolation, sandboxing, disabled Node integration, loopback hosting, and HTTPS API URL validation.
- Added x64 NSIS packaging and Windows CI install/launch smoke test.
- [Windows run #19](https://github.com/milearno70/MELIO/actions/runs/50663777052) passed: installer installed and launched on a Windows runner; local frontend returned HTTP 200.
- The package is a wrapper around the web frontend; API and SQL Server remain external. Installer is unsigned.

## Earlier fixes inherited from main

- `81af6a3` — replace misleading password reset form with an unavailable-state page.
- `0dc2d7b` — clarify password-reset availability on login.
- `3b5f5f3` — add fixed-window IP rate-limit policy.
- `b2318d8` — apply rate limiting to registration and login.

## Outstanding external/manual tasks

Target-PC installation/API connectivity, SQL Server upgrade and backup/restore drills, real password-reset and reminder providers, production domain/TLS/licensing/secrets/monitoring, code signing, and additional edge-case full-stack scenarios remain. See [REMAINING_TASKS.md](REMAINING_TASKS.md).
