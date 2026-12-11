export type CollectionChoice = {
  id: string;
  name: string;
  kind: "private" | "shared";
  ownerId: string;
  ownerEmail: string | null;
  isOwner: boolean;
};

export function collectionLabel(collection: CollectionChoice, choices: CollectionChoice[]) {
  const duplicate = choices.some(
    (other) => other.id !== collection.id && other.name === collection.name,
  );
  return duplicate
    ? `${collection.name} (${collection.ownerEmail ?? collection.ownerId})`
    : collection.name;
}

export type CollectionControls = {
  choices: CollectionChoice[];
  ownerInfoError?: string;
  retryOwnerInfo: () => void;
  create: (name: string) => Promise<void>;
  rename: (id: string, name: string) => Promise<void>;
};
