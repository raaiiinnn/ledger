export function getExpenseCategoryBreakdown(transactions) {
  const totals = transactions
    .filter((transaction) => transaction.type === "expense")
    .reduce((categoryTotals, transaction) => {
      const category = transaction.category || "Uncategorized";
      categoryTotals.set(
        category,
        (categoryTotals.get(category) ?? 0) + transaction.amount
      );
      return categoryTotals;
    }, new Map());

  return [...totals]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}
