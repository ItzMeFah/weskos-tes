import test from "node:test";
import assert from "node:assert/strict";
import { changedPaths, valueAtPath } from "../lib/cms-diff.ts";

test("finds changed nested fields and array entries", () => {
  const before = { title: "A", photos: ["one", "two"], contact: { phone: "1" } };
  const after = { title: "B", photos: ["one", "three"], contact: { phone: "2" } };
  assert.deepEqual(changedPaths(before, after).sort(), ["contact.phone", "photos.1", "title"]);
  assert.equal(valueAtPath(after, "photos.1"), "three");
});
test("handles equal values, added fields and limits", () => {
  assert.deepEqual(changedPaths({ a: 1 }, { a: 1 }), []);
  assert.deepEqual(changedPaths({}, { a: 1, b: 2 }, 1), ["a"]);
  assert.equal(valueAtPath({}, "missing.field"), undefined);
});
