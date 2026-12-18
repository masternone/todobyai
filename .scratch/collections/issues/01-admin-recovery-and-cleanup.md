# Add Collection recovery and cleanup when administrator actions expand

Status: needs-triage

This is deferred follow-up work, outside the initial Collections interface. The User explicitly requested this note when accepting the deleted-Owner policy.

If an Owner's Clerk identity is deleted, remaining Members keep their Task access and Owner-only actions pause. The deleted User's Private Collection and Collections with no surviving Members remain inaccessible. Do not automatically assign ownership or delete these records.

When administrator actions are expanded, include ways for an authorized operator to:

- Identify Collections whose Owner identity no longer exists, including inaccessible Private Collections and Collections with no surviving Members.
- Reassign ownership of shared Collections through an explicit recovery action.
- Review and deliberately remove inaccessible records and their Tasks through a confirmed cleanup action.
- Recover cases missed by asynchronous Clerk deletion notifications, and make repeated processing safe.

Before implementing these actions, define administrator authorization, identity verification for recovery, retention expectations, and deletion confirmation. Do not expose these capabilities through ordinary Member permissions.

See [the lifecycle ADR](../../../docs/adr/0007-preserve-collections-after-owner-identity-deletion.md) and [the Collections PRD](../PRD.md).
