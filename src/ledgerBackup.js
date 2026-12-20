export function createLedgerBackup(boxes, transactionsByBox, exportedAt) {
  return {
    format: "ledger-by-rain-backup",
    version: 1,
    exportedAt,
    boxes: boxes.map((box) => ({
      ...box,
      transactions: transactionsByBox.get(box.id) ?? []
    }))
  };
}
