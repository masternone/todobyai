import { describe, expect, it } from "vitest";
import { collectionLabel, type CollectionChoice } from "./collectionChoices";

describe("Collection choices", () => {
  it("distinguishes duplicate names by Owner while keeping stable IDs", () => {
    const first: CollectionChoice = {
      id: "first",
      name: "Groceries",
      ownerId: "alice" as CollectionChoice["ownerId"],
      ownerEmail: "alice@example.test",
      kind: "shared",
      isOwner: true,
    };
    const second = {
      ...first,
      id: "second",
      ownerId: "bob" as CollectionChoice["ownerId"],
      ownerEmail: "bob@example.test",
      isOwner: false,
    };
    const privateCollection = {
      ...first,
      id: "private",
      name: "Private",
      kind: "private" as const,
    };
    const choices = [first, second, privateCollection];
    expect(collectionLabel(first, choices)).toBe("Groceries (alice@example.test)");
    expect(collectionLabel(second, choices)).toBe("Groceries (bob@example.test)");
    expect(collectionLabel(privateCollection, choices)).toBe("Private");
    expect(collectionLabel({ ...second, ownerEmail: null }, choices)).toBe("Groceries (bob)");
  });
});
