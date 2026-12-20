export function filterTransactionsByPeriod(transactions, period, filterDate) {
  return transactions.filter((transaction) => {
    if (period === "year") {
      return transaction.date.slice(0, 4) === filterDate.slice(0, 4);
    }

    if (period === "month") {
      return transaction.date.slice(0, 7) === filterDate.slice(0, 7);
    }

    return transaction.date === filterDate;
  });
}
