
import { useEffect, useState, useRef } from "react";
import Papa from "papaparse";
import {
  Plus,
  Pencil,
  Trash2,
  Wallet,
  X,
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  Moon,
  Sun,
  LogOut,
  ChevronUp,
  ChevronDown,
  Download
} from "lucide-react";
import brandLogo from "./assets/ledger-by-rain.png";

import {
  createAccount,
  observeAuth,
  sendPasswordReset,
  signIn,
  signOutAccount
} from "./auth";
import { firebaseConfigured } from "./firebase";
import {
  getBoxes,
  addBox,
  updateBox,
  deleteBox,
  getTransactions,
  addTransaction,
  updateTransaction,
  deleteTransaction,
  getLocalMigrationOffer,
  migrateLocalLedger,
  saveBoxOrder,
  subscribeLedger
} from "./db";
import { getExpenseCategoryBreakdown } from "./expenseCategories";
import { moveBox as moveBoxInList } from "./boxOrder";
import { createLedgerBackup } from "./ledgerBackup";
import { filterTransactionsByPeriod } from "./transactionFilters";

import "./App.css";

const currencies = ["JPY", "PHP", "USD", "EUR", "GBP"];
const defaultCategories = [
  "Food",
  "Outing",
  "Bills",
  "Transportation",
  "Shopping",
  "Health",
  "Uncategorized"
];
const customCategoryOption = "__add_category__";
const categoryColors = [
  "#111",
  "#477a68",
  "#d4a84e",
  "#6f7fa8",
  "#bd725e",
  "#8d6e9f",
  "#9a9a9a"
];
const darkCategoryColors = [
  "#f5f5f5",
  "#76c6a9",
  "#f0ca6c",
  "#91a8e8",
  "#e88c78",
  "#c5a1dd",
  "#bcbcbc"
];

function App() {
  const [darkMode, setDarkMode] = useState(
    () => window.localStorage.getItem("ledger-theme") === "dark"
  );
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [appError, setAppError] = useState("");
  const [migrationOffer, setMigrationOffer] = useState(null);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const [reorderingBoxes, setReorderingBoxes] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [boxes, setBoxes] = useState([]);
  const [boxBalances, setBoxBalances] = useState({});
  const [selectedBox, setSelectedBox] = useState(null);
  const selectedBoxRef = useRef(null);
  const [transactions, setTransactions] = useState([]);
  const transactionsByBoxRef = useRef(new Map());

  const [showBoxForm, setShowBoxForm] = useState(false);
  const [showTransactionForm, setShowTransactionForm] = useState(false);

  const [editingBox, setEditingBox] = useState(null);
  const [editingTransaction, setEditingTransaction] = useState(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [currency, setCurrency] = useState("JPY");

  const [type, setType] = useState("expense");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [category, setCategory] = useState("Food");
  const [newCategory, setNewCategory] = useState("");

  const [filter, setFilter] = useState("year");
  const [filterDate, setFilterDate] = useState(today());

  const csvInputRef = useRef(null);

  function today() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  async function moveBoxToPosition(boxId, targetIndex) {
    const reordered = moveBoxInList(boxes, boxId, targetIndex);
    if (!reordered) return;

    setReorderingBoxes(true);
    await runSafely(async () => {
      await saveBoxOrder(reordered.map((box) => box.id));
      setBoxes(reordered.map((box, position) => ({ ...box, position })));
    });
    setReorderingBoxes(false);
  }

  function handleBoxDrop(event, targetBoxId) {
    event.preventDefault();
    const draggedBoxId = event.dataTransfer.getData("text/plain");
    const targetIndex = boxes.findIndex((box) => String(box.id) === String(targetBoxId));

    if (draggedBoxId && targetIndex >= 0) {
      void moveBoxToPosition(draggedBoxId, targetIndex);
    }
  }

  function errorMessage(error) {
    const messages = {
      "auth/email-already-in-use": "An account already exists for this email.",
      "auth/invalid-credential": "Email or password is incorrect.",
      "auth/invalid-email": "Enter a valid email address.",
      "auth/network-request-failed": "Network error. Check your connection and try again.",
      "auth/operation-not-allowed": "Email and password sign-in is not enabled for this Firebase project.",
      "auth/too-many-requests": "Too many attempts. Please wait and try again.",
      "auth/weak-password": "Choose a password with at least 6 characters."
    };

    return messages[error?.code] ?? error?.message ?? "Something went wrong.";
  }

  async function runSafely(action) {
    setAppError("");

    try {
      await action();
    } catch (error) {
      console.error(error);
      setAppError(errorMessage(error));
    }
  }

  useEffect(() => {
    if (!firebaseConfigured) return undefined;

    let stopLedger = () => {};
    const stopAuth = observeAuth(async (nextUser) => {
      stopLedger();
      stopLedger = () => {};
      setUser(nextUser);
      setAuthReady(true);
      selectedBoxRef.current = null;
      setSelectedBox(null);
      setTransactions([]);
      transactionsByBoxRef.current = new Map();
      setAppError("");

      if (!nextUser) {
        setBoxes([]);
        setBoxBalances({});
        setMigrationOffer(null);
        setLoadingData(false);
        return;
      }

      setLoadingData(true);
      stopLedger = subscribeLedger(
        ({ boxes: nextBoxes, transactionsByBox, ready }) => {
          transactionsByBoxRef.current = transactionsByBox;
          setBoxes(nextBoxes);
          setBoxBalances(Object.fromEntries(nextBoxes.map((box) => [
            box.id,
            (transactionsByBox.get(box.id) ?? []).reduce(
              (sum, transaction) =>
                sum + (transaction.type === "income" ? transaction.amount : -transaction.amount),
              0
            )
          ])));
          const currentBox = selectedBoxRef.current;
          if (currentBox) {
            const latestBox = nextBoxes.find((box) => box.id === currentBox.id);
            selectedBoxRef.current = latestBox ?? null;
            setSelectedBox(latestBox ?? null);
            setTransactions(
              latestBox ? transactionsByBox.get(latestBox.id) ?? [] : []
            );
          }
          if (ready) setLoadingData(false);
        },
        (error) => {
          console.error(error);
          setAppError(errorMessage(error));
          setLoadingData(false);
        }
      );

      try {
        setMigrationOffer(await getLocalMigrationOffer());
      } catch (error) {
        console.error(error);
        setAppError(errorMessage(error));
      }
    });

    return () => {
      stopLedger();
      stopAuth();
    };
  }, []);

  useEffect(() => {
    window.localStorage.setItem("ledger-theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  function money(value, code) {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 2
    }).format(value);
  }

  function openBox(box) {
    selectedBoxRef.current = box;
    setSelectedBox(box);
    setTransactions(transactionsByBoxRef.current.get(box.id) ?? []);
    setFilter("year");
    setFilterDate(today());
  }

  function openBoxForm(box = null) {
    setEditingBox(box);
    setTitle(box?.title ?? "");
    setDescription(box?.description ?? "");
    setCurrency(box?.currency ?? "JPY");
    setShowBoxForm(true);
  }

  async function saveBox(e) {
    e.preventDefault();

    const data = {
      title: title.trim(),
      description: description.trim(),
      currency
    };

    if (!data.title) return;

    await runSafely(async () => {
      if (editingBox) {
        await updateBox(editingBox.id, data);

        if (selectedBox?.id === editingBox.id) {
          const updatedBox = { ...editingBox, ...data };
          selectedBoxRef.current = updatedBox;
          setSelectedBox(updatedBox);
        }
      } else {
        await addBox(data);
      }

      setShowBoxForm(false);
    });
  }

  async function removeBox(id) {
    if (!window.confirm("Delete this box and all its transactions?")) {
      return;
    }

    await runSafely(async () => {
      await deleteBox(id);
      if (selectedBoxRef.current?.id === id) {
        selectedBoxRef.current = null;
      }
      setSelectedBox(null);
    });
  }

  function openTransactionForm(transaction = null) {
    setEditingTransaction(transaction);
    setType(transaction?.type ?? "expense");
    setName(transaction?.name ?? "");
    setAmount(transaction?.amount?.toString() ?? "");
    setDate(transaction?.date ?? today());
    setCategory(transaction?.category || (transaction ? "Uncategorized" : "Food"));
    setNewCategory("");
    setShowTransactionForm(true);
  }

  async function saveTransaction(e) {
    e.preventDefault();

    const value = Number(amount);

    if (!name.trim() || !Number.isFinite(value) || value <= 0 || !date) {
      return;
    }

    const savedCategory = category === customCategoryOption
      ? newCategory.trim()
      : category;

    if (type === "expense" && !savedCategory) {
      return;
    }

    const data = {
      boxId: selectedBox.id,
      type,
      name: name.trim(),
      amount: value,
      date,
      category: type === "expense" ? savedCategory : ""
    };

    await runSafely(async () => {
      if (editingTransaction) {
        await updateTransaction(editingTransaction.id, data);
      } else {
        await addTransaction(data);
      }

      setShowTransactionForm(false);
    });
  }

  async function removeTransaction(id) {
    if (!window.confirm("Delete this transaction?")) return;

    await runSafely(async () => {
      await deleteTransaction(id, selectedBox.id);
    });
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();
    setAuthError("");
    setAuthNotice("");
    setAuthBusy(true);

    try {
      if (authMode === "sign-up") {
        await createAccount(email.trim(), password);
      } else {
        await signIn(email.trim(), password);
      }
    } catch (error) {
      setAuthError(errorMessage(error));
    } finally {
      setAuthBusy(false);
    }
  }

  async function handlePasswordReset() {
    setAuthError("");
    setAuthNotice("");

    if (!email.trim()) {
      setAuthError("Enter your email address first.");
      return;
    }

    setResetBusy(true);
    try {
      await sendPasswordReset(email.trim());
      setAuthNotice("If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.");
    } catch (error) {
      if (error?.code === "auth/user-not-found") {
        setAuthNotice("If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.");
      } else {
        setAuthError(errorMessage(error));
      }
    } finally {
      setResetBusy(false);
    }
  }

  async function uploadLocalLedger() {
    setMigrationBusy(true);
    await runSafely(async () => {
      await migrateLocalLedger();
      setMigrationOffer(null);
    });
    setMigrationBusy(false);
  }

  async function exportFullBackup() {
    setBackupBusy(true);
    await runSafely(async () => {
      const allBoxes = await getBoxes();
      const transactionLists = await Promise.all(
        allBoxes.map((box) => getTransactions(box.id))
      );
      const transactionsByBox = new Map(
        allBoxes.map((box, index) => [box.id, transactionLists[index]])
      );
      const backup = createLedgerBackup(
        allBoxes,
        transactionsByBox,
        new Date().toISOString()
      );
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: "application/json"
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = `ledger-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    setBackupBusy(false);
  }

  // ===== CSV EXPORT =====

  function exportCSV() {
    // Export ALL transactions in the selected box.
    // This does not depend on the current filter.

    const rows = transactions.map((t) => ({
      name: t.name,
      type: t.type,
      amount: t.amount,
      date: t.date,
      ...(t.type === "expense" ? { category: t.category || "Uncategorized" } : {})
    }));

    const csv = Papa.unparse(rows);

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `${selectedBox.title.replace(
      /[^a-z0-9_-]/gi,
      "_"
    )}-transactions.csv`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
  }

  // ===== CSV IMPORT =====

async function importCSV(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  Papa.parse(file, {
    header: true,
    skipEmptyLines: true,
    complete: async (result) => {
      try {
        const rows = result.data;
        const required = ["name", "type", "amount", "date"];

        if (
          !rows.length ||
          !required.every((key) =>
            Object.keys(rows[0]).map((k) => k.trim().toLowerCase()).includes(key)
          )
        ) {
          alert("Invalid CSV. Required columns: name, type, amount, date.");
          return;
        }

        const existing = await getTransactions(selectedBox.id);

        const makeKey = (t) =>
          JSON.stringify([
            String(t.name).trim().toLowerCase(),
            String(t.type).trim().toLowerCase(),
            Number(t.amount),
            String(t.date).trim()
          ]);

        const known = new Set(existing.map(makeKey));
        const validEntries = [];
        const skippedDuplicates = [];
        const skippedInvalid = [];

        for (const originalRow of rows) {
          const row = {};

          Object.entries(originalRow).forEach(([key, value]) => {
            row[key.trim().toLowerCase()] = value;
          });

          const name = String(row.name ?? "").trim();
          const type = String(row.type ?? "").trim().toLowerCase();
          const amount = Number(String(row.amount ?? "").replace(/,/g, "").trim());

          const date = String(row.date ?? "")
          .replace(/^\uFEFF/, "")
          .trim()
          .replace(/^["']|["']$/g, "");
          
          console.log("CSV ROW:", originalRow);
          console.log("PARSED DATE:", JSON.stringify(date));
          console.log("PARSED TYPE:", JSON.stringify(type));
          console.log("PARSED AMOUNT:", amount);

          const validDate = (() => {
            const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
            if (!match) return false;

            const year = Number(match[1]);
            const month = Number(match[2]);
            const day = Number(match[3]);

            const parsed = new Date(Date.UTC(year, month - 1, day));

            return (
              parsed.getUTCFullYear() === year &&
              parsed.getUTCMonth() === month - 1 &&
              parsed.getUTCDate() === day
            );
          })();

          const problems = [];

          if (!name) problems.push("missing name");
          if (!["income", "expense"].includes(type)) problems.push("invalid type: " + type);
          if (!Number.isFinite(amount)) problems.push("invalid amount: " + row.amount);
          if (amount <= 0) problems.push("amount must be positive");
          if (!validDate) problems.push("invalid date: " + date);

          if (problems.length > 0) {
            skippedInvalid.push(`${name}: ${problems.join(", ")}`);
            continue;
          }

          const entry = {
            boxId: selectedBox.id,
            name,
            type,
            amount,
            date,
            ...(type === "expense"
              ? { category: String(row.category ?? "").trim() || "Uncategorized" }
              : {})
          };

          const key = makeKey(entry);

          if (known.has(key)) {
            skippedDuplicates.push(name);
            continue;
          }

          known.add(key);
          validEntries.push(entry);
        }

        for (const entry of validEntries) {
          await addTransaction(entry);
        }

        alert(
          `Import complete!\n\n` +
          `Added: ${validEntries.length}\n` +
          `Duplicates skipped: ${skippedDuplicates.length}\n` +
          `Invalid rows skipped: ${skippedInvalid.length}\n\n` +
          (skippedDuplicates.length
            ? `Duplicates: ${skippedDuplicates.join(", ")}\n\n`
            : "") +
          (skippedInvalid.length
            ? `Invalid: ${skippedInvalid.join(", ")}`
            : "")
        );
      } catch (error) {
        console.error(error);
        alert("Something went wrong while importing the CSV.");
      } finally {
        event.target.value = "";
      }
    },
    error: () => {
      alert("Could not read this CSV file.");
      event.target.value = "";
    }
  });
}

  // ===== FILTERS AND TOTALS =====

  const visibleTransactions = filterTransactionsByPeriod(transactions, filter, filterDate)
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")) ||
        String(b.id).localeCompare(String(a.id))
    );

  const totalIncome = visibleTransactions
    .filter((t) => t.type === "income")
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpense = visibleTransactions
    .filter((t) => t.type === "expense")
    .reduce((sum, t) => sum + t.amount, 0);

  const allTimeBalance = transactions.reduce(
    (sum, t) =>
      sum + (t.type === "income" ? t.amount : -t.amount),
    0
  );

  const categoryOptions = [
    ...defaultCategories,
    ...transactions
      .filter((transaction) => transaction.type === "expense")
      .map((transaction) => transaction.category)
      .filter(Boolean)
  ].filter((item, index, list) =>
    list.findIndex((value) => value.toLowerCase() === item.toLowerCase()) === index
  );

  const categoryBreakdown = getExpenseCategoryBreakdown(visibleTransactions);
  const categoryTotal = categoryBreakdown.reduce((sum, item) => sum + item.value, 0);
  const chartColors = darkMode ? darkCategoryColors : categoryColors;
  const chartGradient = categoryBreakdown
    .reduce(
      (chart, item, index) => {
        const nextPosition = chart.position + (item.value / categoryTotal) * 100;
        return {
          position: nextPosition,
          segments: [
            ...chart.segments,
            `${chartColors[index % chartColors.length]} ${chart.position}% ${nextPosition}%`
          ]
        };
      },
      { position: 0, segments: [] }
    )
    .segments.join(", ");

  // ===== INTERFACE =====

  if (!firebaseConfigured || !authReady || !user || loadingData) {
    return (
      <main className={`app${darkMode ? " dark" : ""}`}>
        <header className="topbar">
          <a className="logo" href="#" aria-label="Ledger by Rain home">
            <img src={brandLogo} alt="" />
          </a>
          <div className="topbar-actions">
            <button
              className="theme-toggle"
              type="button"
              aria-label={`Switch to ${darkMode ? "light" : "dark"} mode`}
              onClick={() => setDarkMode((enabled) => !enabled)}
            >
              {darkMode ? <Sun size={16} /> : <Moon size={16} />}
              <span>{darkMode ? "Light mode" : "Dark mode"}</span>
            </button>
          </div>
        </header>

        <section className="auth-page">
          {!firebaseConfigured ? (
            <div className="auth-card">
              <p className="eyebrow">ONE-TIME SETUP</p>
              <h1>Connect Firebase</h1>
              <p>
                Add your Firebase web app settings to <code>.env.local</code>.
                Setup steps are in the README.
              </p>
            </div>
          ) : !authReady || (user && loadingData) ? (
            <div className="auth-card" role="status">Loading your ledger…</div>
          ) : (
            <form className="auth-card" onSubmit={handleAuthSubmit}>
              <p className="eyebrow">LEDGER BY RAIN</p>
              <h1>{authMode === "sign-up" ? "Create your account" : "Welcome back"}</h1>
              <p className="auth-description">
                Sign in to securely access your ledger across devices.
              </p>

              {authError && <p className="error-banner" role="alert">{authError}</p>}
              {authNotice && <p className="success-banner" role="status">{authNotice}</p>}

              <label>
                Email
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setAuthError("");
                    setAuthNotice("");
                  }}
                  required
                />
              </label>

              <label>
                Password
                <input
                  type="password"
                  autoComplete={authMode === "sign-up" ? "new-password" : "current-password"}
                  minLength="6"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </label>

              {authMode === "sign-in" && (
                <button
                  className="auth-switch reset-password"
                  type="button"
                  disabled={resetBusy || authBusy}
                  onClick={() => void handlePasswordReset()}
                >
                  {resetBusy ? "Sending reset email…" : "Forgot password?"}
                </button>
              )}

              <button className="save-button" type="submit" disabled={authBusy || resetBusy}>
                {authBusy
                  ? "Please wait…"
                  : authMode === "sign-up"
                  ? "Create account"
                  : "Sign in"}
              </button>

              <button
                className="auth-switch"
                type="button"
                disabled={authBusy || resetBusy}
                onClick={() => {
                  setAuthError("");
                  setAuthNotice("");
                  setAuthMode(authMode === "sign-up" ? "sign-in" : "sign-up");
                }}
              >
                {authMode === "sign-up"
                  ? "Already have an account? Sign in"
                  : "New here? Create an account"}
              </button>
            </form>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className={`app${darkMode ? " dark" : ""}`}>

      <header className="topbar">
        <a
          className="logo"
          href="#"
          aria-label="Ledger by Rain home"
          onClick={(e) => {
            e.preventDefault();
            selectedBoxRef.current = null;
            setSelectedBox(null);
          }}
        >
          <img src={brandLogo} alt="" />
        </a>

        <div className="topbar-actions">
          <button
            className="theme-toggle"
            type="button"
            aria-label={`Switch to ${darkMode ? "light" : "dark"} mode`}
            aria-pressed={darkMode}
            onClick={() => setDarkMode((enabled) => !enabled)}
          >
            {darkMode ? <Sun size={16} /> : <Moon size={16} />}
            <span>{darkMode ? "Light mode" : "Dark mode"}</span>
          </button>
          <span className="account-email">{user.email}</span>
          <button
            className="theme-toggle"
            type="button"
            aria-label="Sign out"
            onClick={() => void runSafely(signOutAccount)}
          >
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
          <span className="workspace-label">MY WORKSPACE</span>
        </div>
      </header>

      {appError && <div className="error-banner app-error" role="alert">{appError}</div>}

      {migrationOffer ? (
        <section className="content">
          <div className="migration-card">
            <p className="eyebrow">EXISTING BROWSER DATA</p>
            <h1>Upload your ledger to the cloud?</h1>
            <p>
              This browser has {migrationOffer.boxCount}{" "}
              {migrationOffer.boxCount === 1 ? "box" : "boxes"} and{" "}
              {migrationOffer.transactionCount}{" "}
              {migrationOffer.transactionCount === 1 ? "transaction" : "transactions"}.
              Upload these records to this account to access them on your other
              devices. The browser copy will not be deleted. You can continue
              without uploading; this offer may appear again the next time you
              sign in if the cloud account is still empty.
            </p>
            <div className="migration-actions">
              <button
                className="add-button"
                type="button"
                disabled={migrationBusy}
                onClick={() => void uploadLocalLedger()}
              >
                {migrationBusy
                  ? "Uploading…"
                  : migrationOffer.status === "pending"
                  ? "Retry upload"
                  : "Upload existing data"}
              </button>
              <button
                className="outline-button"
                type="button"
                disabled={migrationBusy}
                onClick={() => setMigrationOffer(null)}
              >
                Continue without uploading
              </button>
            </div>
          </div>
        </section>
      ) : !selectedBox ? (

        // ===== BOX DASHBOARD =====

        <section className="content">

          <div className="heading">
            <div>
              <p className="eyebrow">YOUR FINANCES</p>
              <h1>My boxes</h1>
              <p className="subtitle">
                Drag to reorder. Changes sync live while you’re online.
              </p>
            </div>

            <div className="dashboard-actions">
              <button
                className="outline-button"
                type="button"
                disabled={backupBusy || boxes.length === 0}
                title="Download an unencrypted JSON backup of all boxes and transactions."
                onClick={() => void exportFullBackup()}
              >
                <Download size={16} />
                {backupBusy ? "Preparing backup…" : "Backup all data"}
              </button>
              <button
                className="add-button"
                disabled={reorderingBoxes}
                onClick={() => openBoxForm()}
              >
                <Plus size={18} />
                New box
              </button>
            </div>
          </div>

          {boxes.length === 0 ? (

            <div className="empty">
              <Wallet size={32} />
              <h2>No boxes yet</h2>
              <p>
                Create your first box to start tracking your finances.
              </p>

              <button
                className="outline-button"
                onClick={() => openBoxForm()}
              >
                <Plus size={17} />
                Create your first box
              </button>
            </div>

          ) : (

            <div className="box-grid">
              {boxes.map((box, index) => {
                const boxBalance = boxBalances[box.id] ?? 0;

                return (
                  <article
                    className="finance-box"
                    key={box.id}
                    draggable={!reorderingBoxes}
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/plain", String(box.id));
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => handleBoxDrop(event, box.id)}
                  >

                    <div className="box-top">
                      <span className="currency-tag">
                        {box.currency}
                      </span>

                      <div className="actions">
                        <button
                          type="button"
                          aria-label={`Move ${box.title} up`}
                          disabled={reorderingBoxes || index === 0}
                          onClick={() => void moveBoxToPosition(box.id, index - 1)}
                        >
                          <ChevronUp size={16} />
                        </button>

                        <button
                          type="button"
                          aria-label={`Move ${box.title} down`}
                          disabled={reorderingBoxes || index === boxes.length - 1}
                          onClick={() => void moveBoxToPosition(box.id, index + 1)}
                        >
                          <ChevronDown size={16} />
                        </button>

                        <button
                          type="button"
                          aria-label="Edit box"
                          disabled={reorderingBoxes}
                          onClick={() => openBoxForm(box)}
                        >
                          <Pencil size={16} />
                        </button>

                        <button
                          type="button"
                          aria-label="Delete box"
                          disabled={reorderingBoxes}
                          onClick={() => removeBox(box.id)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>

                    <h2>{box.title}</h2>

                    <p className="box-description">
                      {box.description || "No description"}
                    </p>

                    <div className="balance">
                      {money(boxBalance, box.currency)}
                    </div>

                    <p className="balance-label">
                      OPEN BOX TO VIEW BALANCE
                    </p>

                    <button
                      className="open-box"
                      disabled={reorderingBoxes}
                      onClick={() => openBox(box)}
                    >
                      Open box →
                    </button>

                  </article>
                );
              })}
            </div>

          )}

        </section>

      ) : (

        // ===== BOX DETAILS =====

        <section className="content">

          <button
            className="back-button"
            onClick={() => {
              selectedBoxRef.current = null;
              setSelectedBox(null);
            }}
          >
            <ArrowLeft size={17} />
            All boxes
          </button>

          <div className="heading box-detail-heading">
            <div>
              <p className="eyebrow">
                {selectedBox.currency} BOX
              </p>

              <h1>{selectedBox.title}</h1>

              <p className="subtitle">
                {selectedBox.description}
              </p>
            </div>

            <button
              className="add-button"
              onClick={() => openTransactionForm()}
            >
              <Plus size={18} />
              Add entry
            </button>
          </div>

          {/* Summary */}

          <div className="summary-grid">

            <div className="summary-card">
              <p>Total income</p>
              <h2>{money(totalIncome, selectedBox.currency)}</h2>
            </div>

            <div className="summary-card">
              <p>Total expenses</p>
              <h2>{money(totalExpense, selectedBox.currency)}</h2>
            </div>

            <div className="summary-card">
              <p>Current balance · All time</p>
              <h2>{money(allTimeBalance, selectedBox.currency)}</h2>
            </div>

          </div>

          <section className="category-card" aria-labelledby="category-heading">
            <div className="category-card-heading">
              <div>
                <h2 id="category-heading">Spending by category</h2>
                <p>Expenses in the selected time period</p>
              </div>
            </div>

            {categoryTotal > 0 ? (
              <div className="category-breakdown">
                <div
                  className="category-donut"
                  role="img"
                  aria-label={`Expenses by category, total ${money(categoryTotal, selectedBox.currency)}`}
                  style={{ background: `conic-gradient(${chartGradient})` }}
                >
                  <div className="category-donut-center">
                    <span>Total expenses</span>
                    <strong>{money(categoryTotal, selectedBox.currency)}</strong>
                  </div>
                </div>

                <ul className="category-legend">
                  {categoryBreakdown.map((item, index) => (
                    <li key={item.name}>
                      <span
                        className="category-swatch"
                        style={{ backgroundColor: chartColors[index % chartColors.length] }}
                      />
                      <span className="category-name">{item.name}</span>
                      <strong>{money(item.value, selectedBox.currency)}</strong>
                      <span className="category-percent">
                        {Math.round((item.value / categoryTotal) * 100)}%
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="category-empty">No expenses in this time period yet.</p>
            )}
          </section>

          {/* Transaction Toolbar */}

          <div className="transaction-toolbar">

            <div className="transaction-title-actions">
              <h2>Transactions</h2>

              <div className="csv-actions">

                <button
                  className="csv-button"
                  onClick={exportCSV}
                >
                  Export CSV
                </button>

                <button
                  className="csv-button"
                  onClick={() => csvInputRef.current?.click()}
                >
                  Import CSV
                </button>

                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  hidden
                  onChange={importCSV}
                />

              </div>
            </div>

            {/* Filters */}

            <div className="filter-controls">

              <div className="filter-tabs">
                {["year", "month", "day"].map((item) => (
                  <button
                    key={item}
                    className={filter === item ? "active" : ""}
                    onClick={() => setFilter(item)}
                  >
                    {item === "year"
                      ? "Year"
                      : item === "month"
                      ? "Month"
                      : "Day"}
                  </button>
                ))}
              </div>

              <input
                className="date-filter"
                aria-label={`Filter transactions by ${filter}`}
                type={
                  filter === "year"
                    ? "number"
                    : filter === "month"
                    ? "month"
                    : "date"
                }
                min={filter === "year" ? "1900" : undefined}
                max={filter === "year" ? "9999" : undefined}
                step={filter === "year" ? "1" : undefined}
                value={
                  filter === "year"
                    ? filterDate.slice(0, 4)
                    : filter === "month"
                    ? filterDate.slice(0, 7)
                    : filterDate
                }
                onChange={(e) => {
                  if (filter === "year") {
                    setFilterDate(
                      e.target.value ? `${e.target.value}-01-01` : ""
                    );
                  } else {
                    setFilterDate(
                      filter === "month"
                        ? e.target.value
                          ? `${e.target.value}-01`
                          : ""
                        : e.target.value
                    );
                  }
                }}
              />

            </div>

          </div>

          {/* Transaction Totals */}

          <div className="totals-row">
            <span>{visibleTransactions.length} entries</span>

            <span>
              Net: {money(totalIncome - totalExpense, selectedBox.currency)}
            </span>
          </div>

          {/* Transaction List */}

          {visibleTransactions.length === 0 ? (

            <div className="empty transaction-empty">
              <Wallet size={30} />
              <h2>No transactions</h2>
              <p>Add your first income or expense.</p>

              <button
                className="outline-button"
                onClick={() => openTransactionForm()}
              >
                <Plus size={17} />
                Add entry
              </button>
            </div>

          ) : (

            <div className="transaction-list">

              {visibleTransactions.map((item) => (
                <article className="transaction" key={item.id}>

                  <div className="transaction-icon">
                    {item.type === "income"
                      ? <ArrowDownLeft size={19} />
                      : <ArrowUpRight size={19} />}
                  </div>

                  <div className="transaction-info">
                    <strong>{item.name}</strong>
                    <span>
                      {item.date} · {item.type}
                      {item.type === "expense" && ` · ${item.category || "Uncategorized"}`}
                    </span>
                  </div>

                  <strong className="transaction-amount">
                    {item.type === "income" ? "+" : "−"}
                    {money(item.amount, selectedBox.currency)}
                  </strong>

                  <div className="actions">
                    <button
                      aria-label="Edit transaction"
                      onClick={() => openTransactionForm(item)}
                    >
                      <Pencil size={15} />
                    </button>

                    <button
                      aria-label="Delete transaction"
                      onClick={() => removeTransaction(item.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                </article>
              ))}

            </div>

          )}

        </section>

      )}

      {/* ===== NEW / EDIT BOX MODAL ===== */}

      {showBoxForm && (
        <div
          className="modal-backdrop"
          onClick={() => setShowBoxForm(false)}
        >
          <form
            className="modal"
            onSubmit={saveBox}
            onClick={(e) => e.stopPropagation()}
          >

            <div className="modal-heading">
              <h2>{editingBox ? "Edit box" : "New box"}</h2>

              <button
                type="button"
                className="close-button"
                onClick={() => setShowBoxForm(false)}
              >
                <X size={20} />
              </button>
            </div>

            <label>
              Title
              <input
                autoFocus
                placeholder="e.g. Personal"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </label>

            <label>
              Description
              <input
                placeholder="What is this box for?"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>

            <label>
              Currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {currencies.map((code) => (
                  <option key={code}>{code}</option>
                ))}
              </select>
            </label>

            <button className="save-button" type="submit">
              Save box
            </button>

          </form>
        </div>
      )}

      {/* ===== NEW / EDIT TRANSACTION MODAL ===== */}

      {showTransactionForm && (
        <div
          className="modal-backdrop"
          onClick={() => setShowTransactionForm(false)}
        >
          <form
            className="modal"
            onSubmit={saveTransaction}
            onClick={(e) => e.stopPropagation()}
          >

            <div className="modal-heading">
              <h2>
                {editingTransaction ? "Edit entry" : "New entry"}
              </h2>

              <button
                type="button"
                className="close-button"
                onClick={() => setShowTransactionForm(false)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="type-tabs">

              <button
                type="button"
                className={type === "expense" ? "active" : ""}
                onClick={() => setType("expense")}
              >
                Expense
              </button>

              <button
                type="button"
                className={type === "income" ? "active" : ""}
                onClick={() => setType("income")}
              >
                Income
              </button>

            </div>

            <label>
              Name
              <input
                autoFocus
                placeholder="e.g. Groceries"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>

            <label>
              Amount ({selectedBox.currency})
              <input
                type="number"
                min="0.01"
                step="any"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </label>

            {type === "expense" && (
              <>
                <label>
                  Category
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {categoryOptions.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                    <option value={customCategoryOption}>Add a category…</option>
                  </select>
                </label>

                {category === customCategoryOption && (
                  <label>
                    New category
                    <input
                      autoFocus
                      placeholder="e.g. Pet care"
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value)}
                      required
                    />
                  </label>
                )}
              </>
            )}

            <label>
              Date
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </label>

            <button className="save-button" type="submit">
              Save entry
            </button>

          </form>
        </div>
      )}

    </main>
  );
}

export default App;
