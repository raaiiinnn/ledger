import assert from "node:assert/strict";
import test from "node:test";
import { moveBox, sortBoxes } from "./boxOrder.js";

test("sorts boxes by saved position and falls back to newest first", () => {
  assert.deepEqual(
    sortBoxes([
      { id: "older", createdAt: "2025-01-01" },
      { id: "last", position: 2, createdAt: "2025-03-01" },
      { id: "first", position: 0, createdAt: "2025-02-01" }
    ]).map((box) => box.id),
    ["first", "last", "older"]
  );

  assert.deepEqual(
    sortBoxes([
      { id: "older", createdAt: "2025-01-01" },
      { id: "newer", createdAt: "2025-03-01" }
    ]).map((box) => box.id),
    ["newer", "older"]
  );
});

test("moves a box to its requested position", () => {
  const boxes = [{ id: "a" }, { id: "b" }, { id: "c" }];

  assert.deepEqual(
    moveBox(boxes, "a", 2).map((box) => box.id),
    ["b", "c", "a"]
  );
  assert.deepEqual(boxes.map((box) => box.id), ["a", "b", "c"]);
  assert.equal(moveBox(boxes, "missing", 0), null);
  assert.equal(moveBox(boxes, "a", 0), null);
});
