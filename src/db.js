
import Dexie from "dexie";

export const db = new Dexie("ledgerDatabase");

db.version(1).stores({
  boxes: "++id, title, currency, createdAt"
});

db.version(2).stores({
  boxes: "++id, title, currency, createdAt",
  transactions: "++id, boxId, date, type"
});

export async function getBoxes() {
  return db.boxes.orderBy("createdAt").reverse().toArray();
}

export async function addBox(box) {
  return db.boxes.add({
    ...box,
    createdAt: new Date().toISOString()
  });
}

export async function updateBox(id, changes) {
  return db.boxes.update(id, changes);
}

export async function deleteBox(id) {
  return db.transaction("rw", db.boxes, db.transactions, async () => {
    await db.transactions.where("boxId").equals(id).delete();
    await db.boxes.delete(id);
  });
}

export async function getTransactions(boxId) {
  return db.transactions.where("boxId").equals(boxId).toArray();
}

export async function addTransaction(transaction) {
  return db.transactions.add(transaction);
}

export async function updateTransaction(id, changes) {
  return db.transactions.update(id, changes);
}

export async function deleteTransaction(id) {
  return db.transactions.delete(id);
}
