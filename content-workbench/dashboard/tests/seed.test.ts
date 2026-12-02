import test from "node:test";
import assert from "node:assert/strict";
import { documentIdentity, mergeDocuments } from "../lib/seed-documents";
import { emptyState, type Prompt } from "../lib/model";
test("seed versions changed content by relative path and preserves old immutable references", () => {
  const state = emptyState();
  const p = (text: string): Prompt => ({
    ...documentIdentity("knowledge/prompts/restaurant.md", text),
    title: "맛집",
    text,
    createdAt: "",
    createdBy: "seed",
  });
  const old = p("A"),
    next = p("B");
  mergeDocuments(state, { knowledge: [], prompts: [old] });
  mergeDocuments(state, { knowledge: [], prompts: [next] });
  mergeDocuments(state, { knowledge: [], prompts: [p("B")] });
  assert.equal(state.prompts.length, 2);
  assert.equal(state.prompts[0].text, "A");
  assert.equal(state.prompts[0].supersededBy, next.id);
  assert.equal(state.prompts[1].text, "B");
  assert.deepEqual(
    documentIdentity("knowledge/prompts/restaurant.md", "B"),
    documentIdentity("knowledge/prompts/restaurant.md", "B"),
  );
});

test("seed A-B-A reactivates immutable A without deleting B", () => {
  const state = emptyState();
  const p = (text: string): Prompt => ({
    ...documentIdentity("knowledge/p.md", text),
    title: "p",
    text,
    createdAt: "",
    createdBy: "seed",
  });
  mergeDocuments(state, { knowledge: [], prompts: [p("A")] });
  mergeDocuments(state, { knowledge: [], prompts: [p("B")] });
  mergeDocuments(state, { knowledge: [], prompts: [p("A")] });
  assert.equal(state.prompts.length, 2);
  assert.deepEqual(
    state.prompts.filter((p) => !p.supersededBy).map((p) => p.text),
    ["A"],
  );
});
