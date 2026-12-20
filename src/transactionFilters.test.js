import assert from "node:assert/strict";
import test from "node:test";
import { filterTransactionsByPeriod } from "./transactionFilters.js";

const transactions = [
  { id: 1, date: "2025-12-31" },
  { id: 2, date: "2026-01-01" },
  { id: 3, date: "2026-04-15" },
  { id: 4, date: "2026-04-30" }
];

test("filters transactions by selected year", () => {
  assert.deepEqual(
    filterTransactionsByPeriod(transactions, "year", "2026-01-01")
      .map((transaction) => transaction.id),
    [2, 3, 4]
  );
});

test("keeps month and day filters working", () => {
  assert.deepEqual(
    filterTransactionsByPeriod(transactions, "month", "2026-04-01")
      .map((transaction) => transaction.id),
    [3, 4]
  );
  assert.deepEqual(
    filterTransactionsByPeriod(transactions, "day", "2026-04-15")
      .map((transaction) => transaction.id),
    [3]
  );
});
