# 09: Filter and sort Tasks by Collection

**What to build:** Users can review Tasks across All Collections or restrict Tasks and Archive to one Collection, and can order them By Collection while preserving the existing Task Filters and Completed Section rules.

**Blocked by:** 06: Manage owned Collections and select Task destinations.

**Status:** done

- [x] Add an accessible Collection Filter select in both Tasks and Archive. Default to All Collections and offer each accessible Collection individually, identified by stable ID and disambiguated by Owner when names repeat.
- [x] In Tasks, combine the Collection Filter with the existing All, Past Due, and Due Today Task Filter. Apply both to Active Tasks and the optional Completed Section. In Archive, the Collection Filter limits Archived Tasks without adding an unrequested due-date filter.
- [x] Add By Collection to the existing Task Sort choices in both surfaces. Order Collection names A-Z, then Newest within each Collection for Active and Archived Tasks; keep identically named Collections distinct with deterministic ordering.
- [x] For Completed Tasks, By Collection orders by Collection name A-Z and then Recently Modified within each Collection. Other Task Sort choices leave the Completed Section ordered by Recently Modified.
- [x] Keep filter and sort choices personal. Changing them never changes shared Task data or another User's display settings.
- [x] Task creation still defaults to Private while another Collection is filtered. Preserve the chosen filter and clearly confirm the destination when a saved Task falls outside the current results.
- [x] Empty results, live Collection renames, and a no-longer-accessible selected Collection have understandable behavior without exposing inaccessible names or Tasks.
- [x] Preserve accessible native select behavior and progressively enhance styling using the established control pattern.
- [x] Tests cover intersecting filters, all relevant Task States, the Completed ordering exception, duplicate Collection names, creation outside the selected filter, and keyboard interaction.

## Comments

### 2026-12-11 completion

Tasks and Archive have a native Collection Filter and a By Collection sort. Tasks combines the two filters for Active and Completed Tasks. Convex filters and orders the full result before pagination. Duplicate names stay distinct, and renames keep the selected Collection ID. If access ends, the filter shows a generic unavailable option and prompts the User to choose another Collection.

Creation still defaults to Private and confirms the saved destination without resetting the filter. The unit tests cover pagination, duplicate names, the Completed ordering exception, live rename ordering, and access removal. The local Convex browser workflow covers keyboard selection, live choices, creation outside the filter, and Archive filtering. All 80 unit tests, 29 libSQL browser tests, and the Convex browser workflow passed. Both TypeScript checks, lint, the build, and the UI detector passed.
