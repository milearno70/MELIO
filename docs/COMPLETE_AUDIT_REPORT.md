# MELIO Complete Audit Report

**Audit date:** 2026-12-20  
**Repository:** milearno70/MELIO  
**Audit branch:** feature/melio-complete-audit  
**Scope:** Static repository inspection and source-level contract review. This is not a claim of full runtime acceptance.

## Architecture confirmed
- Frontend: static HTML, CSS, Vanilla JavaScript modules.
- Backend: ASP.NET Core Web API targeting .NET 10.
- Persistence: Entity Framework Core with Microsoft SQL Server provider and SQL Server migrations.
- Authentication: JWT bearer authentication and ASP.NET Identity password hashing.
- Deployment: Docker Compose with SQL Server, migration bundle, API, and Nginx frontend.
- Desktop packaging: no Electron, Tauri, WPF, WinForms, solution, or desktop packaging project was found in the repository tree. The current deliverable is a web application.

## Confirmed findings

### High — Task planner is not backed by the task API
`frontend/js/pages/tasks.js` reads and writes a browser-storage key (`planner-tasks`) and seeds default sample tasks when no saved value exists. In contrast, `frontend/js/pages/dashboard.js` uses `/api/tasks`. The backend task model and DTOs only persist title, category, completion, and creation time; the planner UI additionally edits description, priority, and due date. Consequently, the full planner and dashboard are separate sources of truth, and the planner's edits are not account-synchronized or stored in SQL Server.

### High — Pet progression is client-authoritative
`PetStateController.Put` accepts client-submitted XP, level, treats, happiness, energy, reward claims, and awarded-session identifiers, with bounds but without deriving rewards from trusted server-side study records. Bounds prevent extreme values, not a motivated authenticated user from submitting fabricated progress. This requires a server-authoritative pet action/reward design before treating rewards as tamper-resistant.

### Medium — Profile and preference browser cache is not user-scoped
`frontend/js/core/preferences.js` stores profile, appearance, and reminder settings under fixed localStorage keys. The settings page also synchronizes values to `/api/preferences`, but the browser cache is shared by browser profile rather than namespaced by authenticated user. Switching accounts in the same browser can briefly expose stale display/preferences until the server response replaces them.

### Medium — Settings explanatory copy was stale
The settings page claimed preferences were browser-only and account sync was not connected, while `settings.js` already reads and writes `/api/preferences`. The copy was corrected to explain that settings sync to the account and reminder delivery is not implemented.

### Medium — Password reset is not implemented
No backend password-reset token or delivery endpoint was found. The reset page previously presented a form without a functional handler. It has been changed to disclose the missing email delivery dependency and direct users back to login rather than implying a reset was sent.

### Medium — Automated test coverage is narrow
Only one test source file exists, containing two Notes controller tests. The tests use EF Core InMemory, not SQL Server. There are no browser end-to-end tests in the repository. CI checks .NET build, model snapshot drift, JS syntax, Docker builds/compose and a SQL Server/API smoke test; these are useful but do not prove each interactive browser workflow.

### Medium — Desktop package is absent
No standalone Windows desktop host or installer/publish configuration was found. Current project is a browser-served web application.

## Areas inspected
Repository tree (439 files), frontend pages/modules, authentication flow, task API/model/DTO, notes, study-session API, pet-state API/client module, preferences API/client module, Library controller and file storage, SQL Server configuration, Docker Compose, CI workflow, tests, deployment guide.

## Important security observations
- API controllers for tasks, notes, study sessions, pet state, preferences, and Library use authenticated user identity for ownership-scoped access in the inspected code.
- Library file storage is configured outside the public web root, uses per-user directories, file size/type/signature checks, and authenticated controller actions.
- Authentication endpoints now have an IP fixed-window rate-limit policy (10 requests per 5 minutes) applied to login and registration. This policy is a basic abuse control, not a complete credential-stuffing defense.
- Pet progression remains client-authoritative as described above.
- Production secrets and real SQL Server credentials were not available for live verification.

## Status
The audit identified concrete architectural inconsistencies and release gaps. Do not label MELIO production-ready until the remaining tasks and runtime checks in `REMAINING_TASKS.md` are completed.
