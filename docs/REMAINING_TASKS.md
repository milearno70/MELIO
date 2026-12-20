# MELIO Remaining Tasks and External Blockers

**Updated:** 2026-12-20

## Required engineering work

1. **Make study-session rewards tamper-resistant.** Pet XP/level/reward arithmetic is server-side, but the current study-session creation endpoint accepts client-submitted timestamps and focused duration. Add server-owned start/pause/resume/complete records or signed completion proofs before treating focus rewards as anti-cheat.
2. **Expand backend coverage.** Add AuthController tests, Library upload/download and file-validation tests, and more ownership/authorization tests. Current tests use EF Core InMemory rather than SQL Server.
3. **Add full-stack browser E2E.** The new Playwright test uses a real Chromium browser but mocks API responses. Add a second suite that starts Docker Compose/SQL Server and exercises registration/login, tasks, Pomodoro, notes, Library files, pet progression, and Settings against the real API.
4. **Verify Windows desktop delivery.** The Electron wrapper and x64 NSIS workflow exist. Confirm the Windows build artifact is produced, install it on Windows 10/11, smoke-test navigation/API connectivity, and consider code signing for distribution.
5. **Verify database migrations.** Run the new task migration on a clean SQL Server database and a copy of an existing database. Test migration bundle, SQL script, backup, and restore.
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
