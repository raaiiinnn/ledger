
import Dexie from "dexie";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch
} from "firebase/firestore";
import { auth, firestore } from "./firebase";
import { sortBoxes } from "./boxOrder";

const localDb = new Dexie("ledgerDatabase");

localDb.version(1).stores({
  boxes: "++id, title, currency, createdAt"
});

localDb.version(2).stores({
  boxes: "++id, title, currency, createdAt",
  transactions: "++id, boxId, date, type"
});

function currentUserId() {
  if (!auth?.currentUser) {
    throw new Error("Sign in before accessing your ledger.");
  }

  return auth.currentUser.uid;
}

function boxesPath(userId = currentUserId()) {
  return collection(firestore, "users", userId, "boxes");
}

function boxPath(boxId, userId = currentUserId()) {
  return doc(firestore, "users", userId, "boxes", String(boxId));
}

function transactionsPath(boxId, userId = currentUserId()) {
  return collection(firestore, "users", userId, "boxes", String(boxId), "transactions");
}

function migrationPath(userId = currentUserId()) {
  return doc(firestore, "users", userId, "migrations", "localDexie");
}

export async function getBoxes() {
  const snapshot = await getDocs(boxesPath());
  const boxes = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  const unpositioned = sortBoxes(boxes.filter((box) => !Number.isInteger(box.position)));

  if (unpositioned.length) {
    let nextPosition = boxes.reduce(
      (max, box) => Number.isInteger(box.position) ? Math.max(max, box.position) : max,
      -1
    ) + 1;

    for (let index = 0; index < unpositioned.length; index += 450) {
      const batch = writeBatch(firestore);
      unpositioned.slice(index, index + 450).forEach((box) => {
        box.position = nextPosition++;
        batch.update(boxPath(box.id), { position: box.position });
      });
      await batch.commit();
    }
  }

  return sortBoxes(boxes);
}

export function subscribeLedger(onUpdate, onError) {
  const userId = currentUserId();
  const transactionUnsubscribes = new Map();
  const transactionSnapshotsReceived = new Set();
  const transactionsByBox = new Map();
  let boxes = [];
  let receivedBoxes = false;
  let positionBackfillStarted = false;
  let stopped = false;

  function publish() {
    if (stopped) return;

    onUpdate({
      boxes: sortBoxes(boxes),
      transactionsByBox: new Map(transactionsByBox),
      ready: receivedBoxes && boxes.every(
        (box) => transactionSnapshotsReceived.has(String(box.id))
      )
    });
  }

  function listenToTransactions(boxId) {
    transactionsByBox.set(boxId, []);
    const unsubscribe = onSnapshot(
      transactionsPath(boxId, userId),
      (snapshot) => {
        transactionsByBox.set(
          boxId,
          snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
        );
        transactionSnapshotsReceived.add(String(boxId));
        publish();
      },
      onError
    );
    transactionUnsubscribes.set(String(boxId), unsubscribe);
  }

  const unsubscribeBoxes = onSnapshot(
    boxesPath(userId),
    (snapshot) => {
      boxes = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      receivedBoxes = true;
      const currentIds = new Set(boxes.map((box) => String(box.id)));

      for (const [boxId, unsubscribe] of transactionUnsubscribes) {
        if (!currentIds.has(boxId)) {
          unsubscribe();
          transactionUnsubscribes.delete(boxId);
          transactionSnapshotsReceived.delete(boxId);
          transactionsByBox.delete(boxId);
        }
      }

      for (const box of boxes) {
        if (!transactionUnsubscribes.has(String(box.id))) {
          listenToTransactions(box.id);
        }
      }

      if (!positionBackfillStarted && boxes.some((box) => !Number.isInteger(box.position))) {
        positionBackfillStarted = true;
        const unpositioned = sortBoxes(boxes.filter((box) => !Number.isInteger(box.position)));
        let nextPosition = boxes.reduce(
          (max, box) => Number.isInteger(box.position) ? Math.max(max, box.position) : max,
          -1
        ) + 1;

        unpositioned.forEach((box) => {
          box.position = nextPosition++;
        });

        for (let index = 0; index < unpositioned.length; index += 450) {
          const batch = writeBatch(firestore);
          unpositioned.slice(index, index + 450).forEach((box) => {
            batch.update(boxPath(box.id, userId), { position: box.position });
          });
          batch.commit().catch(onError);
        }
      }

      publish();
    },
    onError
  );

  return () => {
    stopped = true;
    unsubscribeBoxes();
    transactionUnsubscribes.forEach((unsubscribe) => unsubscribe());
    transactionUnsubscribes.clear();
  };
}

export async function addBox(box) {
  const existingBoxes = await getBoxes();
  const position = existingBoxes.reduce(
    (max, item) => Math.max(max, item.position ?? -1),
    -1
  ) + 1;
  const ref = await addDoc(boxesPath(), {
    ...box,
    position,
    createdAt: new Date().toISOString()
  });

  return ref.id;
}

export async function updateBox(id, changes) {
  return updateDoc(boxPath(id), changes);
}

export async function deleteBox(id) {
  const snapshot = await getDocs(transactionsPath(id));
  const transactionRefs = snapshot.docs.map((item) => item.ref);

  for (let index = 0; index < transactionRefs.length; index += 450) {
    const batch = writeBatch(firestore);
    transactionRefs
      .slice(index, index + 450)
      .forEach((ref) => batch.delete(ref));
    await batch.commit();
  }

  await deleteDoc(boxPath(id));
}

export async function saveBoxOrder(boxIds) {
  for (let index = 0; index < boxIds.length; index += 450) {
    const batch = writeBatch(firestore);
    boxIds.slice(index, index + 450).forEach((id, offset) => {
      batch.update(boxPath(id), { position: index + offset });
    });
    await batch.commit();
  }
}

export async function getTransactions(boxId) {
  const snapshot = await getDocs(transactionsPath(boxId));

  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

export async function addTransaction(transaction) {
  const data = { ...transaction };
  delete data.id;
  const ref = await addDoc(transactionsPath(data.boxId), {
    ...data,
    category: data.category || "",
    createdAt: new Date().toISOString()
  });

  return ref.id;
}

export async function updateTransaction(id, changes) {
  const data = { ...changes };
  delete data.id;
  return updateDoc(
    doc(transactionsPath(data.boxId), String(id)),
    { ...data, category: data.category || "" }
  );
}

export async function deleteTransaction(id, boxId) {
  return deleteDoc(doc(transactionsPath(boxId), String(id)));
}

async function getLocalLedger() {
  const [boxes, transactions] = await Promise.all([
    localDb.boxes.toArray(),
    localDb.transactions.toArray()
  ]);
  const transactionsByBox = new Map();

  for (const transaction of transactions) {
    const list = transactionsByBox.get(transaction.boxId) ?? [];
    list.push(transaction);
    transactionsByBox.set(transaction.boxId, list);
  }

  return {
    boxes,
    transactionsByBox,
    transactionCount: transactions.length
  };
}

export async function getLocalMigrationOffer() {
  const userId = currentUserId();
  const migrationSnapshot = await getDoc(migrationPath(userId));
  const status = migrationSnapshot.data()?.status;

  if (status === "complete") return null;

  const localLedger = await getLocalLedger();
  if (!localLedger.boxes.length) return null;

  const cloudBoxes = await getDocs(boxesPath(userId));
  if (!cloudBoxes.empty && status !== "pending") return null;

  return {
    boxCount: localLedger.boxes.length,
    transactionCount: localLedger.transactionCount,
    status: status ?? "ready"
  };
}

export async function migrateLocalLedger() {
  const userId = currentUserId();
  const markerRef = migrationPath(userId);
  const markerSnapshot = await getDoc(markerRef);
  const markerStatus = markerSnapshot.data()?.status;

  if (markerStatus === "complete") {
    throw new Error("The browser data migration has already been completed.");
  }

  const cloudBoxes = await getDocs(boxesPath(userId));
  if (!cloudBoxes.empty && markerStatus !== "pending") {
    throw new Error("Cloud data already exists. The browser data was not uploaded.");
  }

  const localLedger = await getLocalLedger();
  if (!localLedger.boxes.length) {
    throw new Error("No browser ledger data was found to upload.");
  }

  await setDoc(markerRef, {
    status: "pending",
    updatedAt: new Date().toISOString()
  });

  const orderedLocalBoxes = [...localLedger.boxes].sort(
    (a, b) =>
      String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")) ||
      Number(b.id) - Number(a.id)
  );
  const writes = [];
  for (const [position, localBox] of orderedLocalBoxes.entries()) {
    const boxId = `local-${localBox.id}`;
    const boxData = { ...localBox };
    delete boxData.id;

    writes.push({
      ref: doc(boxesPath(userId), boxId),
      data: {
        ...boxData,
        position,
        createdAt: localBox.createdAt || new Date().toISOString()
      }
    });

    for (const localTransaction of localLedger.transactionsByBox.get(localBox.id) ?? []) {
      const transactionData = { ...localTransaction };
      const transactionId = transactionData.id;
      delete transactionData.id;
      writes.push({
        ref: doc(transactionsPath(boxId, userId), `local-${transactionId}`),
        data: {
          ...transactionData,
          boxId,
          category: transactionData.category || "",
          createdAt: transactionData.createdAt || new Date().toISOString()
        }
      });
    }
  }

  for (let index = 0; index < writes.length; index += 450) {
    const batch = writeBatch(firestore);
    writes.slice(index, index + 450).forEach(({ ref, data }) => batch.set(ref, data));
    await batch.commit();
  }

  await setDoc(markerRef, {
    status: "complete",
    updatedAt: new Date().toISOString()
  });
}
