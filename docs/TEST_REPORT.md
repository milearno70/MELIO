# MELIO Test Report

**Date:** 2026-12-20  
**Branch:** feature/melio-complete-audit

## .NET API tests

The test project contains **16 passing tests** covering:
- Authentication, password hashing, login, invalid credentials, duplicate normalized email.
- Tasks CRUD, completion, deadline clearing, validation, and ownership.
- Pet-state server-derived XP/level/treats/session IDs and reward eligibility.
- Per-account preferences.
- Study-session idempotency, ownership, validation, server-derived elapsed time, pause accounting, and timer state.
- Private per-user Library file storage, valid reads/deletion, and invalid PDF signature rejection.
- Notes persistence, ownership, and invalid payloads.

The controller unit tests primarily use EF Core InMemory. SQL Server behavior is exercised separately by the Docker full-stack job.

## Browser and integration coverage

The mocked Chromium suite covers planner create/edit/complete/delete, account-scoped preferences, and Pomodoro UI behavior.

The full-stack Chromium suite runs against the Docker Compose frontend, ASP.NET Core API, and SQL Server. Four scenarios cover:
1. Authenticated Tasks CRUD and cross-account ownership.
2. Pomodoro server timer start/pause/resume/skip.
3. Library PDF upload/download, metadata, favorite state, reading progress, annotation create/read/update/delete, and cross-account isolation.
4. Mochi anti-spoofing: legacy forged historical sessions earn no XP; a server-timed focus session earns XP only after at least 60 seconds of server-recorded elapsed time.

The focus-session test waits 61 seconds and does not fake the server clock.

## Latest successful CI

**[MELIO CI run #193 — success](https://github.com/milearno70/MELIO/actions/runs/50665252737)**

| Job | Result |
|---|---|
| JavaScript syntax | Passed |
| .NET restore/build, EF model snapshot, 16 tests | Passed |
| Mocked Chromium workflows | Passed |
| Docker Compose, SQL Server/API smoke test, full-stack Chromium (4 scenarios) | Passed |

The Docker job applied migrations to a clean SQL Server database, checked API health, ran the full-stack tests, and stopped the test stack.

**[Windows desktop workflow run #19 — success](https://github.com/milearno70/MELIO/actions/runs/50663777052)**

The workflow built the unsigned x64 NSIS installer, silently installed it on a Windows runner, launched the installed executable, and verified that its local frontend server returned HTTP 200. It does not verify the user's own Windows PC or deployed API connection.

## Remaining verification

| Area | Status |
|---|---|
| Clean SQL Server migration + API smoke test | Passed in CI |
| SQL Server full-stack Chromium | Passed — 4 scenarios |
| Windows installer install/launch | Passed on Windows CI runner |
| Upgrade an existing production DB | Not tested |
| Backup/restore drill | Not run |
| Install/connect desktop on target PC and actual API | Environment-specific manual check remains |
| Library collections, custom covers, file replacement | Additional edge-case tests remain |
| Full-stack Notes, pet-care, Settings workflows | Additional scenarios remain |
| Password-reset and reminder delivery | Requires provider credentials and implementation |
| Production domain, TLS, licensed DB, monitoring, managed secrets | Deployment configuration remains |

## Security and limitations

The Pomodoro UI uses authenticated server-owned start/pause/resume/complete/skip endpoints. The server stamps timestamps and calculates focused seconds, excluding paused time. Legacy client-submitted sessions remain for compatibility but are marked unverified and excluded from pet XP. The server can verify elapsed time, not whether the user remained attentive.

## Conclusion

All automated CI jobs passed for the audited branch. The implemented and tested workflows are verified to the scope above. This does **not** mean the app has undergone a production backup/restore drill, external email-provider setup, target-PC desktop test, or production deployment.
