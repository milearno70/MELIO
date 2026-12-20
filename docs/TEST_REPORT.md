# MELIO Test Report

**Date:** 2026-12-20  
**Branch:** feature/melio-complete-audit

## Automated .NET tests

The API test project contains **16 passing tests**:

- **AuthControllerTests:** registration, password hashing, login, invalid credentials, and duplicate normalized email.
- **TasksControllerTests:** create/update/delete, completion, deadline clearing, validation, and owner isolation.
- **PetStateControllerTests:** server-derived XP/level/treats/session IDs and rejection of unearned rewards.
- **PreferencesControllerTests:** per-account preference storage and default isolation.
- **StudySessionsControllerTests:** legacy import idempotency, ownership, validation, server-derived elapsed time, pause subtraction, and timer state protection.
- **LibraryFileStorageTests:** private per-user storage, valid read/delete, and forged PDF signature rejection.
- **NotesControllerTests:** persistence, user isolation, and invalid payload rejection.

The .NET unit tests use EF Core InMemory. SQL Server behavior is additionally exercised by the full-stack CI job below.

## Chromium browser tests

Two real Chromium suites run in CI:

- **Mocked UI suite — `tests/e2e/tasks.spec.js`:** planner create/edit/deadline clearing/complete/delete, account-scoped preference cache, and Pomodoro start/completion UI.
- **Full-stack suite — `tests/e2e/fullstack.spec.js`:** runs against the Docker Compose frontend, ASP.NET Core API, and SQL Server. It covers:
  1. Authenticated Tasks CRUD and cross-account ownership.
  2. Pomodoro server timer start/pause/resume/skip.
  3. Library PDF upload/download, metadata, favorites, reading progress, annotations, and cross-account file/metadata isolation.
  4. Pet reward anti-spoofing: a forged legacy historical session earns no XP; a server-timed focus session earns XP only after at least 60 seconds of server-recorded elapsed time.

The full-stack focus test intentionally waits 61 seconds so it tests actual server time rather than a mocked clock.

## Final CI evidence

<badge color="success">All automated CI jobs passed</badge>

[**MELIO CI run #190 — success**](https://github.com/milearno70/MELIO/actions/runs/50664794058)

| CI job | Result |
|---|---|
| JavaScript syntax | Passed |
| .NET 10 restore/build, EF model snapshot, 16 tests | Passed |
| Mocked Chromium browser workflows | Passed |
| Docker Compose, SQL Server/API smoke test, full-stack Chromium (4 scenarios) | Passed |

The Docker job applied migrations to a clean SQL Server database, verified API health, ran the full-stack suite, and shut down the test stack successfully.

[**Windows desktop workflow run #19 — success**](https://github.com/milearno70/MELIO/actions/runs/50663777052)

The Windows workflow built the unsigned x64 NSIS installer, silently installed it on a Windows runner, launched the installed executable, and verified that its local frontend server returned HTTP 200. This is a real Windows CI runtime smoke test, not a test on the user's own PC.

## Checks still outstanding

| Check | Status |
|---|---|
| SQL Server migrations on a clean database | Passed in Docker Compose CI |
| Full-stack Chromium against live API + SQL Server | Passed — 4 scenarios |
| Library upload/download and reader API ownership | Passed in full-stack CI |
| Windows installer install/launch | Passed on Windows CI runner |
| Upgrade an existing production database from a backup | Not tested |
| Install and connect the desktop app on the user's own Windows PC | Not tested; API/domain/CORS details depend on the target environment |
| Backup/restore drill | Not run |
| Library collections, custom covers, file replacement, and remaining reader edge cases | Additional tests remain |
| Notes, pet-care actions, and Settings full-stack browser workflows | Additional scenarios remain |
| Password-reset email and reminder delivery | Not implemented; provider credentials and token/notification lifecycle are required |
| Production domain, TLS, licensed SQL Server, monitoring, managed secrets, and off-host backups | Deployment work remains |

## Server timer security note

The Pomodoro UI uses authenticated server-owned start, pause, resume, complete, and skip endpoints. The API records start/end timestamps and paused duration, then calculates focused seconds itself. Legacy client-submitted historical sessions remain supported for compatibility but are marked unverified and excluded from pet XP.

This prevents a browser from backdating a completed focus session or directly submitting XP. It verifies elapsed time, not human attention: someone can start a timer and leave it running.

## Conclusion

The latest branch passes the automated .NET, JavaScript, mocked-browser, SQL Server, full-stack Chromium, and Windows installer smoke checks. It is materially complete for the tested workflows, but it is **not production-ready** until the remaining environment-specific, backup/restore, external-service, and release tasks above are completed.
