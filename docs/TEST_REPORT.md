# MELIO Test Report

**Date:** 2026-12-20  
**Branch:** feature/melio-complete-audit

## Automated tests added

The .NET test project now contains 16 controller/service tests across:
- **AuthControllerTests** — registration, password hashing, login, invalid credentials, and duplicate normalized email.
- **TasksControllerTests** — create, update, deadline clearing, completion, delete, invalid priority, empty patch, and owner isolation.
- **PetStateControllerTests** — server-derived XP/level/treats/session IDs and rejection of an unearned focus reward.
- **PreferencesControllerTests** — per-account preference storage and default isolation for another user.
- **StudySessionsControllerTests** — idempotent legacy imports, ownership isolation, focused-time validation, server-derived elapsed time with pause subtraction, rejection of forged legacy verification, and paused/foreign-account completion protection.
- **LibraryFileStorageTests** — private per-user storage, valid read/delete, and rejection/removal of a file with a forged PDF signature.
- Existing **NotesControllerTests** — persistence/user isolation and invalid payload rejection.

The .NET tests use EF Core InMemory. They do not replace SQL Server integration tests or Library controller upload/download tests.

## Browser tests

- `tests/e2e/tasks.spec.js` uses real Chromium to verify planner create/edit/deadline clearing/complete/delete, account-scoped preference cache behavior, and Pomodoro start/completion UI with API mocks.
- `tests/e2e/fullstack.spec.js` runs Chromium and authenticated API requests against the real Docker Compose frontend, API, and SQL Server. It covers task CRUD and account isolation, Pomodoro start/pause/resume/skip, Library upload/download/metadata/favorites/annotations and file ownership, rejection of forged legacy session XP, and server-derived XP after a real elapsed focus session.

The mocked suite provides fast UI feedback. The full-stack suite is the end-to-end evidence for real API/database integration; its verified focus test waits at least 60 seconds for the server timer.

## CI evidence

- **Docker/SQL Server/API smoke test:** passed in [CI run #133](https://github.com/milearno70/MELIO/actions/runs/50661377328). Compose validation, SQL Server/API smoke test, and cleanup completed successfully.
- **.NET build and EF model snapshot:** passed in [CI run #150](https://github.com/milearno70/MELIO/actions/runs/50662116436). The same run's expanded test suite had 12 passing tests and one Library storage assertion failure: the missing per-user directory correctly raised `DirectoryNotFoundException`, while the test expected exactly `FileNotFoundException`. The assertion now accepts the common `IOException` base type; the rerun is required to confirm the fix.
- **JavaScript syntax:** run #150 found a duplicate `sessionSyncPromise` declaration in the Pomodoro page. The duplicate was removed; the rerun is required to confirm the syntax fix.
- **Playwright:** Chromium installation succeeded on Ubuntu 24.04. Earlier browser attempts exposed ambiguous category/priority selectors; they were made explicit. The latest attempt was superseded before the full browser suite completed; the rerun is required.
- **Windows installer:** [Windows workflow run #12](https://github.com/milearno70/MELIO/actions/runs/50662230337) successfully built and uploaded the unsigned `MELIO-Windows-x64` installer artifact. A Windows installation/launch smoke test has not been performed.

The latest source fixes are pushed to this branch and a fresh CI run is queued/in progress. Check the [MELIO GitHub Actions page](https://github.com/milearno70/MELIO/actions) for the current run; queued or in-progress jobs are not treated as passing.

## CI evidence

**Latest final verification:** [MELIO CI run #190](https://github.com/milearno70/MELIO/actions/runs/50664794058) completed successfully. All four jobs passed: JavaScript syntax, .NET build/EF snapshot/16 tests, mocked Chromium workflows, and Docker Compose + SQL Server + full-stack Chromium. The full-stack job's four scenarios all passed: Tasks CRUD/ownership, Pomodoro lifecycle, Library upload/download/metadata/reading progress/annotations/ownership, and pet XP anti-spoofing with a real server-timed focus session.

## Manual/runtime checks not yet established

| Check | Status |
|---|---|
| Local .NET build/tests | Not run in this execution environment |
| SQL Server migrations on a clean database | CI Compose smoke test passed; separate manual migration review still required |
| SQL Server migration on an existing user database/backup | Not run |
| Full-stack browser flows against live API + SQL Server | Not run; Playwright currently mocks API |
| Library controller upload/download against live API | Not run |
| Windows installer installation/runtime smoke test | Passed in [Windows workflow run #19](https://github.com/milearno70/MELIO/actions/runs/50663777052): installer silently installed, app launched, and local frontend returned HTTP 200 on a Windows runner. The user's own Windows PC/API connection is not yet checked |
| Backup/restore drill | Not run |

## Server timer security

The Pomodoro UI now uses authenticated server-owned start, pause, resume, complete, and skip endpoints. The API timestamps session starts and completions, tracks paused duration, and calculates focused seconds itself. Legacy client-submitted historical session records are marked unverified and are excluded from pet XP. Unit tests cover server-derived elapsed time, pause subtraction, legacy unverified sessions, and owner isolation. A full-stack browser-to-SQL Server test of these timer endpoints remains part of the Docker smoke/integration work.

## Conclusion

The latest CI run passes all automated checks, including SQL Server-backed full-stack Chromium flows. Remaining acceptance work is manual target-PC verification, upgrade/backup-restore checks, additional Library edge-case coverage, and production/external-service setup. The server timer verifies elapsed time, not human attention.
