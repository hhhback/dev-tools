import test from "node:test";
import assert from "node:assert/strict";
import { intentKey, confirmIntent } from "../lib/run-intent";
test("unacknowledged enqueue intent survives lost response or refresh, confirmed intent can be new", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (k: string) => values.get(k) || null,
    setItem: (k: string, v: string) => {
      values.set(k, v);
    },
    removeItem: (k: string) => {
      values.delete(k);
    },
  };
  let calls = 0;
  const next = () => String(++calls);
  assert.equal(intentKey(storage, "same selection", next), "1");
  assert.equal(intentKey(storage, "same selection", next), "1");
  assert.equal(intentKey(storage, "other selection", next), "2");
  assert.equal(intentKey(storage, "same selection", next), "1");
  confirmIntent(storage, "same selection");
  assert.equal(intentKey(storage, "same selection", next), "3");
});
