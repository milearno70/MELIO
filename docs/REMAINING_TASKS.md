# MELIO Remaining Tasks and External Dependencies

**Updated:** 2026-12-20  
**Latest automated branch CI:** [run #193 — success](https://github.com/milearno70/MELIO/actions/runs/50665252737)  
**Windows installer smoke test:** [run #19 — success](https://github.com/milearno70/MELIO/actions/runs/50663777052)

## Automated work completed

- Planner and dashboard now use the same authenticated SQL Server Tasks API for CRUD.
- Mochi progression is server-derived. Pomodoro uses server-owned timer lifecycle endpoints; legacy imports cannot award XP.
- Preferences are account-scoped.
- 16 .NET tests pass.
- Mocked Chromium workflows pass.
- Four full-stack Chromium scenarios pass against Docker Compose, ASP.NET Core, and SQL Server.
- Windows x64 installer builds, silently installs, launches, and serves its local frontend on a Windows CI runner.

## Remaining work that requires a real environment or further scope

1. **Target Windows PC:** install the unsigned package on the actual Windows 10/11 computer and verify that the configured API is reachable and CORS/TLS are correct. CI cannot access the user's local computer.
2. **Production database lifecycle:** test upgrade from a representative existing database, take a backup, restore it to a clean SQL Server instance, and verify both relational data and Library file volume consistency. CI currently verifies clean-database migrations, not production backup/restore.
3. **Email and reminders:** password-reset token delivery and email/push reminders need a selected provider, verified sender/domain, credentials/secrets, opt-in handling, expiry/rate limits, and delivery monitoring. Do not enable fake success UI without this.
4. **Production operations:** configure a production domain, TLS termination, licensed SQL Server, managed secrets, proxy-aware rate limiting, monitoring, retention, and off-host backups.
5. **Further automated coverage:** add concurrency/race and abandoned timer recovery tests; Library collections, custom covers, and file replacement cases; and full-stack Notes, pet-care, and Settings browser scenarios.
6. **Release signing:** obtain a code-signing certificate and sign the Windows installer if distributing outside a controlled classroom environment.

## Security limitations

- Server timer validates elapsed time, not human attention.
- Legacy imported sessions remain accepted for compatibility but are unverified and cannot award pet XP.
- Login/registration rate limiting is a basic IP fixed-window control, not a complete credential-stuffing defense.

## Acceptance statement

All current automated CI jobs pass for the audited branch, including .NET, browser, SQL Server full-stack, and Windows installer smoke tests. The code is ready for the requested main-branch promotion, but MELIO should **not** be labelled production-ready until the environment-specific checks and external provider/operations work above are completed.
