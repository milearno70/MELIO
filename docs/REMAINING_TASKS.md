# MELIO Remaining Tasks and External Blockers

**Updated:** 2026-12-20

## Required engineering work

1. **Harden timer lifecycle edge cases.** The Pomodoro UI and API now use server-owned start/pause/resume/complete/skip endpoints. Add concurrency/race tests, abandoned active-timer recovery, server/client clock drift handling, and retry behavior. The system can verify elapsed time but cannot prove a person was attentive.
2. **Expand remaining Library coverage.** Full-stack SQL Server tests now cover upload/download, metadata, favorites, reader annotations, and cross-user isolation. Add cases for collections, custom covers, file replacement, reader progress, and annotation update/delete.
3. **Maintain SQL Server integration coverage.** CI now applies migrations to a clean SQL Server and runs full-stack authenticated CRUD, timer lifecycle, and pet anti-spoofing checks. Add upgrade-from-existing-database and backup/restore scenarios.
4. **Expand full-stack browser E2E.** CI now runs Chromium against the real Docker Compose frontend/API/SQL Server stack for tasks, Pomodoro, Library, and pet rewards. Extend it to notes, pet care, and Settings.
5. **Verify Windows desktop delivery.** The Electron wrapper and x64 NSIS workflow exist, and CI has produced an unsigned installer artifact. Windows CI now silently installs the NSIS package, launches the installed executable, and verifies the local frontend server. Still install it on the target Windows 10/11 computer, verify connectivity to the actual deployed API, and consider code signing for distribution.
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
