# MELIO Test Report

**Date:** 2026-12-20  
**Branch:** feature/melio-complete-audit

## Automated tests added

- `TasksControllerTests`: create, update, clear due date, complete, delete, invalid priority, empty patch, and user ownership.
- `PetStateControllerTests`: server-derived XP/level/treats/session IDs and rejection of an unearned focus reward.
- `PreferencesControllerTests`: per-account preference storage and default isolation for another user.
- `StudySessionsControllerTests`: idempotent session creation, ownership isolation, and focused-time validation.
- Existing `NotesControllerTests`: note persistence/user isolation and invalid payload rejection.
- `tests/e2e/tasks.spec.js`: Chromium workflow for planner create/edit/complete/delete using API route mocks.

The .NET tests use EF Core InMemory. They do not replace SQL Server integration tests. The Playwright test runs a real Chromium browser against the static frontend, but the API is mocked; it does not prove end-to-end SQL Server behavior.

## CI checks

The branch CI workflow covers .NET restore/build, EF model snapshot drift, .NET tests, JavaScript syntax, Docker/Compose validation, and SQL Server/API deployment smoke testing. A separate browser job installs Chromium on Ubuntu 24.04 and runs Playwright. A separate Windows workflow builds an x64 NSIS installer.

Latest run status must be read from the branch's current GitHub Actions runs; queued or in-progress jobs are not treated as passing. Earlier browser attempt #131 failed before tests because Playwright 1.57 did not support the runner's Ubuntu 26.04 image. The CI browser job was changed to Ubuntu 24.04; the subsequent run is the relevant result.

## Manual/runtime checks not yet established

| Check | Status |
|---|---|
| Local .NET build/tests | Not run in this execution environment |
| SQL Server migration on a clean database | Awaiting CI smoke test and manual verification |
| SQL Server migration on an existing user database/backup | Not run |
| Full-stack browser flows against live API + SQL Server | Not run; current Playwright test mocks API |
| Library upload/download against live filesystem-backed API | Not run |
| Windows installer launch on a Windows desktop | Packaging workflow added; installer build and runtime smoke test must complete |
| Backup/restore drill | Not run |

## Security caveat

Pet XP and reward calculations are now performed by the API using persisted completed focus-session rows. However, the current session-recording endpoint still accepts client-supplied session timestamps and focused duration. A server-owned timer start/pause/complete lifecycle is still needed to prevent forged historical session records from contributing to rewards.

## Conclusion

The branch now contains meaningful implementation and automated coverage, but acceptance is not complete until the current CI runs pass and the outstanding SQL Server, full-stack browser, Library, Windows runtime, and security checks are completed.
