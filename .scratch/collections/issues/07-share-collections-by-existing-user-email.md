# 07: Share a Collection by adding an existing User

**What to build:** An Owner types an existing User's complete verified email to grant immediate Collection membership. Both people can view and action the same Tasks and see each other's changes through live queries, without emailed invitations or a searchable user directory.

**Blocked by:** 05: Protect Task changes from conflicts and disconnection; 06: Manage owned Collections and select Task destinations.

**Status:** ready-for-agent

- [ ] Collection management shows its Members and lets the Owner submit a complete email address to add a User. There are no directory results, partial user search, invitation emails, acceptance links, or recipient acceptance step.
- [ ] Resolve the email with the Clerk Backend API on the server, require an unambiguous complete match to a verified email, and store membership against the stable Clerk User ID. Do not manufacture matches by removing plus tags or dots.
- [ ] Explain when the recipient must first register or verify that email. Handle invalid addresses, no eligible match, existing membership, and lookup failures without returning candidate lists or unrelated User data.
- [ ] Authenticate the Owner before lookup and recheck current Owner authority when committing membership. Keep Clerk secrets server-side, and make repeated additions safe without duplicate memberships.
- [ ] All Members can create, edit, complete, reactivate, archive, restore, and permanently delete the Collection's Tasks. Task fields, Task State, and conflict behavior are shared; there is no view-only role or per-User completion state.
- [ ] Reads, subscriptions, and mutations authorize current membership in each Task's actual Collection. Knowing a Collection ID or Task ID does not grant access. Private Collections cannot gain another Member.
- [ ] A newly added Member sees the Collection in management and creation choices and sees its Tasks in the combined Tasks and Archive surfaces. Live changes reach authorized connected Members.
- [ ] Different Owners can share identically named Collections with one User. Keep them distinct by ID, show the correct Owner tooltip, and disambiguate select choices by Owner identity.
- [ ] Tests cover Owner-only addition, complete verified email matching, duplicate additions, concurrent membership changes, a two-User shared Task workflow, cross-Collection isolation, and strangers attempting direct reads, subscriptions, and mutations.
