import type { Id } from "../convex/_generated/dataModel";

export type CollectionChoice = {
  id: string;
  name: string;
  kind: "private" | "shared";
  ownerId: Id<"users">;
  ownerEmail: string | null;
  isOwner: boolean;
};

export function collectionLabel(
  collection: CollectionChoice,
  choices: readonly CollectionChoice[],
) {
  const owner = ownerLabelForDuplicateCollection(collection, choices);
  return owner ? `${collection.name} (${owner})` : collection.name;
}

type NameGroup = {
  emailsById: Map<string, string | null>;
  emailCounts: Map<string, number>;
};

// Convex query snapshots are immutable. Share the index across selectors and
// release it when the corresponding choices are no longer referenced.
const groupsBySnapshot = new WeakMap<readonly CollectionChoice[], Map<string, NameGroup>>();

function nameGroups(choices: readonly CollectionChoice[]) {
  const cached = groupsBySnapshot.get(choices);
  if (cached) return cached;

  const groups = new Map<string, NameGroup>();
  for (const { name, id, ownerEmail } of choices) {
    let group = groups.get(name);
    if (!group) {
      group = { emailsById: new Map(), emailCounts: new Map() };
      groups.set(name, group);
    }
    group.emailsById.set(id, ownerEmail);
    if (ownerEmail) {
      group.emailCounts.set(ownerEmail, (group.emailCounts.get(ownerEmail) ?? 0) + 1);
    }
  }
  groupsBySnapshot.set(choices, groups);
  return groups;
}

export function ownerLabelForDuplicateCollection(
  { name, id, ownerEmail, ownerId }: CollectionChoice,
  choices: readonly CollectionChoice[],
) {
  const group = nameGroups(choices).get(name);
  if (!group || (group.emailsById.size === 1 && group.emailsById.has(id))) return undefined;
  if (!ownerEmail) return ownerId;
  const matches = group.emailCounts.get(ownerEmail) ?? 0;
  return matches > (group.emailsById.get(id) === ownerEmail ? 1 : 0) ? ownerId : ownerEmail;
}

type DeletionPreview = { name: string; taskCount: number; version: string };

export type CollectionControls = {
  choices: CollectionChoice[];
  ownerInfoError?: string;
  retryOwnerInfo: () => void;
  create: (name: string) => Promise<void>;
  rename: (id: string, name: string) => Promise<void>;
  addMember: (id: string, email: string) => Promise<"added" | "already-member">;
  removeMember: (id: string, memberId: string) => Promise<null>;
  transfer: (id: string, memberId: string) => Promise<null>;
  leave: (id: string) => Promise<null>;
  previewDeletion: (id: string) => Promise<DeletionPreview>;
  deleteCollection: (id: string, confirmed: DeletionPreview) => Promise<null>;
};
