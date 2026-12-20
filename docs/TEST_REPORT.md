# MELIO Test Report

**Date:** 2026-12-20  
**Branch:** feature/melio-complete-audit

## Automated tests added

The .NET test project now contains 13 controller/service tests across:
- **AuthControllerTests** — registration, password hashing, login, invalid credentials, and duplicate normalized email.
- **TasksControllerTests** — create, update, deadline clearing, completion, delete, invalid priority, empty patch, and owner isolation.
- **PetStateControllerTests** — server-derived XP/level/treats/session IDs and rejection of an unearned focus reward.
- **PreferencesControllerTests** — per-account preference storage and default isolation for another user.
- **StudySessionsControllerTests** — idempotent session creation, ownership isolation, and focused-time validation.
- **LibraryFileStorageTests** — private per-user storage, valid read/delete, and rejection/removal of a file with a forged PDF signature.
- Existing **NotesControllerTests** — persistence/user isolation and invalid payload rejection.

The .NET tests use EF Core InMemory. They do not replace SQL Server integration tests or Library controller upload/download tests.

## Browser tests

`tests/e2e/tasks.spec.js` uses real Chromium to verify:
- Planner create, edit, deadline clearing, complete, and delete.
- Account-scoped browser preference cache behavior.

The frontend is served by a local test web server. API calls in the planner workflow are mocked, so this verifies actual browser UI behavior but does not prove the full backend/database stack.

## CI evidence

- **Docker/SQL Server/API smoke test:** passed in [CI run #133](https://github.com/milearno70/MELIO/actions/runs/50661377328). Compose validation, SQL Server/API smoke test, and cleanup completed successfully.
- **.NET build and EF model snapshot:** passed in [CI run #150](https://github.com/milearno70/MELIO/actions/runs/50662116436). The same run's expanded test suite had 12 passing tests and one Library storage assertion failure: the missing per-user directory correctly raised `DirectoryNotFoundException`, while the test expected exactly `FileNotFoundException`. The test now accepts the common `IOException` base type; the latest run is required to confirm the fix.
- **JavaScript syntax:** run #150 found a duplicate `sessionSyncPromise` declaration in the Pomodoro page. The duplicate was removed; the latest CI run is required to confirm the syntax fix.
- **Playwright:** earlier attempts exposed ambiguous category/priority selectors; the selectors were made explicit. The browser job successfully installed Chromium on Ubuntu 24.04 in the most recent attempted run but was cancelled before the full test finished. The latest CI run is pending.
- **Windows installer:** [Windows workflow run #8](https://github.com/milearno70/MELIO/actions/runs/50661593429) successfully built and uploaded the unsigned `MELIO-Windows-x64` installer artifact. A later packaging run is in progress for the newest frontend changes.

The current branch CI run is [run #153](https://github.com/milearno70/MELIO/actions/runs/50662266469). At the time of this report update it is queued/pending; queued or in-progress jobs are not treated as passing.

## Manual/runtime checks not yet established

| Check | Status |
|---|---|
| Local .NET build/tests | Not run in this execution environment |
| SQL Server migrations on a clean database | CI Compose smoke test passed; separate manual migration review still required |
| SQL Server migration on an existing user database/backup | Not run |
| Full-stack browser flows against live API + SQL Server | Not run; Playwright currently mocks API |
| Library controller upload/download against live API | Not run |
| Windows installer installation/runtime smoke test | CI packaging passed; install and launch on a Windows desktop not performed |
| Backup/restore drill | Not run |

## Security caveat

Pet XP and reward calculations are now performed by the API using persisted completed focus-session rows. However, the current session-recording endpoint still accepts client-supplied session timestamps and focused duration. A server-owned timer start/pause/complete lifecycle is still needed to prevent forged historical session records from contributing to rewards.

## Conclusion

The branch contains substantial implementation and expanded automated coverage, but acceptance is not complete until the current CI run passes and the outstanding SQL Server, full-stack browser, Library controller, Windows runtime, and timer-integrity checks are completed.
