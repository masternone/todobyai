import type { Id } from "../convex/_generated/dataModel";

export type CollectionChoice = {
  id: string;
  name: string;
  kind: "private" | "shared";
  ownerId: Id<"users">;
  ownerEmail: string | null;
  isOwner: boolean;
};

export function collectionLabel(collection: CollectionChoice, choices: CollectionChoice[]) {
  const owner = ownerLabelForDuplicateCollection(collection, choices);
  return owner ? `${collection.name} (${owner})` : collection.name;
}

export function ownerLabelForDuplicateCollection(
  collection: CollectionChoice,
  choices: CollectionChoice[],
) {
  const duplicates = choices.filter(
    (other) => other.id !== collection.id && other.name === collection.name,
  );
  if (!duplicates.length) return undefined;
  const { ownerEmail, ownerId } = collection;
  return !ownerEmail || duplicates.some((other) => other.ownerEmail === ownerEmail)
    ? ownerId
    : ownerEmail;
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
