# MELIO Remaining Tasks and External Blockers

**Updated:** 2026-12-20

## Required engineering work

1. **Harden and integration-test the server timer lifecycle.** The Pomodoro UI now uses server-owned start/pause/resume/complete/skip endpoints and the API calculates credited duration. Add SQL Server integration tests for timer ownership, concurrent state transitions, abandoned active timers, and retry behavior. The system cannot prove user attention, only server-recorded elapsed time.
2. **Expand Library controller coverage.** Tests now cover private file storage, file signatures, per-user paths, and deletion. Add controller/service tests for upload/download authorization, metadata, collections, reader annotations, and cross-user isolation.
3. **Add SQL Server integration tests.** Current API tests use EF Core InMemory. Run migrations and ownership/CRUD scenarios against SQL Server.
4. **Add full-stack browser E2E.** The new Playwright test uses a real Chromium browser but mocks API responses. Add a second suite that starts Docker Compose/SQL Server and exercises registration/login, tasks, Pomodoro, notes, Library files, pet progression, and Settings against the real API.
5. **Verify Windows desktop delivery.** The Electron wrapper and x64 NSIS workflow exist, and CI has produced an unsigned installer artifact. Install it on Windows 10/11, smoke-test navigation/API connectivity, and consider code signing for distribution.
6. **Implement password reset** only after a real email provider and secure token lifecycle are configured.
7. **Implement reminder delivery** only after email/push provider and opt-in handling are configured.
8. **Production readiness.** Configure production domain, HTTPS, licensed SQL Server, managed secrets, monitoring, rate-limit/proxy behavior, file retention, and off-host backups.
9. **Cross-module quality.** Review accessibility, account switching, localStorage legacy data, responsive layouts, and performance across all screens.

## External dependencies

- Docker-capable runtime and SQL Server for integration/migration tests.
- Full-stack browser test environment with a running API and database.
- Windows 10/11 x64 environment for installer installation/runtime smoke testing.
- Production email provider credentials/domain verification for password reset and notification delivery.
- Production domain, TLS termination, managed secrets, and licensed SQL Server.

## Acceptance status

The acceptance criteria are **not yet met**. The planner, preference cache, pet calculation, test coverage, browser test scaffolding, and desktop wrapper have been implemented on this branch, but CI must pass and the remaining security/runtime checks must be completed. Do not describe the project as fully tested or production-ready.
