# MELIO Remaining Tasks and External Blockers

**Updated:** 2026-12-20

## Required engineering work
1. Replace the separate localStorage task planner with a single SQL Server-backed task workflow. Extend entity, DTOs, API validation, migration, dashboard integration, and UI to support description, priority, due date, edit, completion, deletion, filtering, and sorting.
2. Move pet XP, levels, treats, reward eligibility, and claims to server-authoritative calculations based on persisted completed focus sessions. The API must not trust client-submitted progress counters or reward identifiers.
3. Namespace/clear preference caches by authenticated user and make the account API the source of truth across account switches.
4. Add API tests for authentication, authorization, tasks, sessions, Library ownership and file validation, notes, pet rewards, preferences, and SQL Server persistence.
5. Add browser end-to-end tests for registration/login/logout, navigation, task workflows, timer persistence, notes, Library real-file operations, pet progression, and settings.
6. Add a supported desktop host and Windows packaging only if a standalone Windows application remains a product requirement; none exists in the repository now.
7. Implement password reset only after a real email delivery provider and secure token lifecycle are configured.
8. Run clean-database and existing-database SQL Server migration tests, plus a complete Compose deployment and browser verification.
9. Review account-switch behavior, localStorage migration, accessibility, responsive layouts, and performance across all screens.

## External dependencies
- Live SQL Server environment or Docker-capable runtime for database integration tests.
- Browser automation runtime (e.g. Playwright with installed browsers) for E2E checks.
- Production email provider credentials/domain verification for password reset.
- Windows build/packaging environment if desktop distribution is required.
- Production domain, TLS termination, managed secrets, and licensed SQL Server for production launch.

## Acceptance status
The acceptance criteria are **not yet met**. Static inspection found the issues above; live runtime tests were not available during this audit. Do not describe the project as fully tested or production-ready.
