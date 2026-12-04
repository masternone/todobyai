# 06: Manage owned Collections and select Task destinations

**What to build:** A User can create and rename their own Collections, choose where a new Task belongs, and identify its Collection and Owner from the Task display. Collection management becomes a visible part of the app without changing ordinary Task behavior.

**Blocked by:** 04: Complete the Private Task workflow on Convex.

**Status:** done

- [x] Add a Manage Collections button immediately to the left of Tasks, leading to an accessible management surface that lists the User's accessible Collections.
- [x] A User can create multiple Collections and becomes each new Collection's Owner. Collection names are nonempty, Private is reserved, and an Owner cannot own two Collections with the same name, including under concurrent creation or renaming.
- [x] Only the Owner can rename a non-Private Collection. Enforce this on the server, not only through hidden controls. Private remains unshareable and protected from renaming and deletion.
- [x] Task creation uses a required accessible single-select containing accessible Collections and defaulting to Private. Never create a Task in multiple Collections or trust a destination the User cannot access.
- [x] Tasks and Archive show Tasks across the User's accessible Collections, preserving existing Task State sections and behavior. Each Task has a badge displaying its Collection name.
- [x] Hovering a badge reveals its Owner's email, and equivalent information is available to keyboard and touch users. This does not introduce Task creator/editor attribution or activity history.
- [x] Collection renaming updates management, Task badges, and select choices through live data without changing Task identity, content, or Task State.
- [x] Use stable Collection IDs for relationships and access checks. Distinguish identically named Collections by Owner identity where needed in selectors, rather than treating names as identity.
- [x] Tests cover creation, naming restrictions, concurrent duplicates, Owner-only rename, protected Private behavior, required Task destination, badge information, and keyboard-accessible controls.

## Comments

### 2026-12-04 completion

Manage Collections is available immediately before Tasks. Users can create and rename owned Collections, with server-side name validation and transactional duplicate checks. Private remains protected. New Tasks require one accessible Collection and default to Private.

Tasks and Archive merge indexed, paginated Task streams across owned Collections. Live Collection data supplies badges and select choices, so renaming leaves Task identity, fields, Task State, and revision unchanged. Owner email comes from an authenticated server-side Clerk lookup. Native selects and details controls preserve keyboard and touch access. Escape dismisses Owner information while retaining hover or focus, and activation can reopen it.

Validation passed with 64 unit tests, the 29-test libSQL browser suite, and the two-session Convex browser flow against a disposable local deployment using temporary Clerk development Users. Browser checks cover mouse and keyboard renaming, live badges and open select choices, hover and touch Owner information, Escape dismissal, Archive behavior, isolation, SSR privacy, and existing conflict and reconnect behavior. Both TypeScript checks, lint, formatting, the production build, and the UI detector passed. Desktop and 390px layouts were visually checked. A T3 review found the tooltip dismissal issue, which was fixed and verified. Backend functions were synced to development deployment wary-sandpiper-65 in the originating run.
