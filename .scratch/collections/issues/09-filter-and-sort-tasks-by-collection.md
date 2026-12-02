# 09: Filter and sort Tasks by Collection

**What to build:** Users can review Tasks across All Collections or restrict Tasks and Archive to one Collection, and can order them By Collection while preserving the existing Task Filters and Completed Section rules.

**Blocked by:** 06: Manage owned Collections and select Task destinations.

**Status:** ready-for-agent

- [ ] Add an accessible Collection Filter select in both Tasks and Archive. Default to All Collections and offer each accessible Collection individually, identified by stable ID and disambiguated by Owner when names repeat.
- [ ] In Tasks, combine the Collection Filter with the existing All, Past Due, and Due Today Task Filter. Apply both to Active Tasks and the optional Completed Section. In Archive, the Collection Filter limits Archived Tasks without adding an unrequested due-date filter.
- [ ] Add By Collection to the existing Task Sort choices in both surfaces. Order Collection names A-Z, then Newest within each Collection for Active and Archived Tasks; keep identically named Collections distinct with deterministic ordering.
- [ ] For Completed Tasks, By Collection orders by Collection name A-Z and then Recently Modified within each Collection. Other Task Sort choices leave the Completed Section ordered by Recently Modified.
- [ ] Keep filter and sort choices personal. Changing them never changes shared Task data or another User's display settings.
- [ ] Task creation still defaults to Private while another Collection is filtered. Preserve the chosen filter and clearly confirm the destination when a saved Task falls outside the current results.
- [ ] Empty results, live Collection renames, and a no-longer-accessible selected Collection have understandable behavior without exposing inaccessible names or Tasks.
- [ ] Preserve accessible native select behavior and progressively enhance styling using the established control pattern.
- [ ] Tests cover intersecting filters, all relevant Task States, the Completed ordering exception, duplicate Collection names, creation outside the selected filter, and keyboard interaction.
