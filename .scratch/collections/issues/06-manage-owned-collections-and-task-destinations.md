# 06: Manage owned Collections and select Task destinations

**What to build:** A User can create and rename their own Collections, choose where a new Task belongs, and identify its Collection and Owner from the Task display. Collection management becomes a visible part of the app without changing ordinary Task behavior.

**Blocked by:** 04: Complete the Private Task workflow on Convex.

**Status:** ready-for-agent

- [ ] Add a Manage Collections button immediately to the left of Tasks, leading to an accessible management surface that lists the User's accessible Collections.
- [ ] A User can create multiple Collections and becomes each new Collection's Owner. Collection names are nonempty, Private is reserved, and an Owner cannot own two Collections with the same name, including under concurrent creation or renaming.
- [ ] Only the Owner can rename a non-Private Collection. Enforce this on the server, not only through hidden controls. Private remains unshareable and protected from renaming and deletion.
- [ ] Task creation uses a required accessible single-select containing accessible Collections and defaulting to Private. Never create a Task in multiple Collections or trust a destination the User cannot access.
- [ ] Tasks and Archive show Tasks across the User's accessible Collections, preserving existing Task State sections and behavior. Each Task has a badge displaying its Collection name.
- [ ] Hovering a badge reveals its Owner's email, and equivalent information is available to keyboard and touch users. This does not introduce Task creator/editor attribution or activity history.
- [ ] Collection renaming updates management, Task badges, and select choices through live data without changing Task identity, content, or Task State.
- [ ] Use stable Collection IDs for relationships and access checks. Distinguish identically named Collections by Owner identity where needed in selectors, rather than treating names as identity.
- [ ] Tests cover creation, naming restrictions, concurrent duplicates, Owner-only rename, protected Private behavior, required Task destination, badge information, and keyboard-accessible controls.
