import assert from "node:assert/strict";
import test from "node:test";
import { getExpenseCategoryBreakdown } from "./expenseCategories.js";

test("groups expense totals by category and sorts largest first", () => {
  const breakdown = getExpenseCategoryBreakdown([
    { type: "expense", category: "Food", amount: 12 },
    { type: "income", category: "Food", amount: 500 },
    { type: "expense", category: "Bills", amount: 40 },
    { type: "expense", category: "Food", amount: 8 }
  ]);

  assert.deepEqual(breakdown, [
    { name: "Bills", value: 40 },
    { name: "Food", value: 20 }
  ]);
});

test("puts uncategorized expenses in a fallback category", () => {
  const breakdown = getExpenseCategoryBreakdown([
    { type: "expense", amount: 15 },
    { type: "expense", category: "", amount: 5 }
  ]);

  assert.deepEqual(breakdown, [
    { name: "Uncategorized", value: 20 }
  ]);
});

test("returns no categories when there are no expenses", () => {
  assert.deepEqual(
    getExpenseCategoryBreakdown([{ type: "income", amount: 100 }]),
    []
  );
});
