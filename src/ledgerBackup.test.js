import assert from "node:assert/strict";
import test from "node:test";
import { createLedgerBackup } from "./ledgerBackup.js";

test("creates a full backup with box details, order, and transactions", () => {
  const boxes = [
    { id: "box-1", title: "Personal", currency: "JPY", position: 0 }
  ];
  const transactionsByBox = new Map([
    ["box-1", [{ id: "transaction-1", name: "Lunch", amount: 900 }]]
  ]);

  assert.deepEqual(
    createLedgerBackup(boxes, transactionsByBox, "2026-12-20T00:00:00.000Z"),
    {
      format: "ledger-by-rain-backup",
      version: 1,
      exportedAt: "2026-12-20T00:00:00.000Z",
      boxes: [
        {
          id: "box-1",
          title: "Personal",
          currency: "JPY",
          position: 0,
          transactions: [{ id: "transaction-1", name: "Lunch", amount: 900 }]
        }
      ]
    }
  );
});
