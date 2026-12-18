export type CollectionChoice = {
  id: string;
  name: string;
  kind: "private" | "shared";
  ownerId: string;
  ownerEmail: string | null;
  isOwner: boolean;
};

export function collectionLabel(collection: CollectionChoice, choices: CollectionChoice[]) {
  const duplicates = choices.filter(
    (other) => other.id !== collection.id && other.name === collection.name,
  );
  if (!duplicates.length) return collection.name;
  const { ownerEmail, ownerId } = collection;
  const owner =
    !ownerEmail || duplicates.some((other) => other.ownerEmail === ownerEmail)
      ? ownerId
      : ownerEmail;
  return `${collection.name} (${owner})`;
}

export type CollectionControls = {
  choices: CollectionChoice[];
  ownerInfoError?: string;
  retryOwnerInfo: () => void;
  create: (name: string) => Promise<void>;
  rename: (id: string, name: string) => Promise<void>;
  addMember: (id: string, email: string) => Promise<"added" | "already-member">;
};
