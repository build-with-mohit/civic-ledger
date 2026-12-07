/**
 * Financial Calculation Engine & Formatters for The Ledger
 * Transaction types: 'spend' | 'give' | 'take' ONLY.
 */

export function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey() {
  return getTodayISO().slice(0, 7); // YYYY-MM
}

export function getCurrentMonthName() {
  return new Date().toLocaleDateString('en-US', { month: 'long' });
}

export function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function formatMoney(amount, currencySymbol = '₹') {
  const num = roundMoney(amount);
  const abs = Math.abs(num);
  const hasDecimals = Math.abs(abs - Math.round(abs)) > 0.001;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2
  }).format(abs);
  return `${currencySymbol}${formatted}`;
}

export function formatShortDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekday = dt.toLocaleDateString('en-US', { weekday: 'short' });
  const month = dt.toLocaleDateString('en-US', { month: 'short' });
  return `${weekday} ${d} ${month} ${y}`;
}

export function parseISODateLocal(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function diffDays(fromISO, toISO) {
  const a = parseISODateLocal(fromISO);
  const b = parseISODateLocal(toISO);
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function getInitials(name) {
  const cleaned = (name || '').trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) {
    return parts[0].slice(0, 1).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function getTypeLabel(type) {
  if (type === 'spend') return 'Spend';
  if (type === 'give') return 'Give';
  if (type === 'take') return 'Take';
  return 'Unknown';
}

/**
 * Enrich all transactions with live person names, categories, payment totals,
 * remaining balance, status ('Settled' | 'Pending' | 'Partly Paid'), and overdue days.
 */
export function buildLedgerModel(rawData, todayISO = getTodayISO()) {
  const { transactions, people, payments, categories, settings } = rawData;
  const peopleById = new Map(people.map((p) => [p.id, p]));
  const categoriesById = new Map(categories.map((c) => [c.id, c]));

  const paymentsByTxId = new Map();
  for (const pay of payments) {
    if (!paymentsByTxId.has(pay.transactionId)) {
      paymentsByTxId.set(pay.transactionId, []);
    }
    paymentsByTxId.get(pay.transactionId).push(pay);
  }

  for (const list of paymentsByTxId.values()) {
    list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  const enrichedTransactions = transactions.map((tx) => {
    const person = tx.personId ? peopleById.get(tx.personId) || null : null;
    const category = tx.categoryId ? categoriesById.get(tx.categoryId) || null : null;
    const txPayments = paymentsByTxId.get(tx.id) || [];
    const amount = roundMoney(tx.amount);
    const displayName = person ? person.name : (tx.placeName || 'Unspecified');

    if (tx.type === 'spend') {
      return {
        ...tx,
        amount,
        displayName,
        person,
        category,
        payments: [],
        paidAmount: amount,
        remainingAmount: 0,
        status: 'Settled',
        isOverdue: false,
        overdueDays: 0
      };
    }

    const paidAmount = roundMoney(txPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0));
    const remainingAmount = Math.max(0, roundMoney(amount - paidAmount));

    let status = 'Pending';
    if (remainingAmount <= 0.001) {
      status = 'Settled';
    } else if (paidAmount > 0.001) {
      status = 'Partly Paid';
    }

    let isOverdue = false;
    let overdueDays = 0;
    if (remainingAmount > 0.001 && tx.dueDate && tx.dueDate < todayISO) {
      isOverdue = true;
      overdueDays = diffDays(tx.dueDate, todayISO);
    }

    return {
      ...tx,
      amount,
      displayName,
      person,
      category,
      payments: txPayments,
      paidAmount,
      remainingAmount,
      status,
      isOverdue,
      overdueDays
    };
  });

  // Sort newest date first, then createdAt desc
  enrichedTransactions.sort(
    (a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || '')
  );

  // Compute person balances from underlying transactions & payments
  const peopleSummaries = people.map((person) => {
    const personTxs = enrichedTransactions.filter((t) => t.personId === person.id);
    const toReceive = roundMoney(
      personTxs.filter((t) => t.type === 'give').reduce((sum, t) => sum + t.remainingAmount, 0)
    );
    const toPay = roundMoney(
      personTxs.filter((t) => t.type === 'take').reduce((sum, t) => sum + t.remainingAmount, 0)
    );
    const netBalance = roundMoney(toReceive - toPay); // > 0 => owes you; < 0 => you owe
    const openCount = personTxs.filter((t) => t.type !== 'spend' && t.remainingAmount > 0).length;

    return {
      ...person,
      initials: getInitials(person.name),
      transactions: personTxs,
      toReceive,
      toPay,
      netBalance,
      openCount
    };
  });

  // Sort people: unsettled first (largest absolute balance), then alphabetically
  peopleSummaries.sort((a, b) => {
    const aOpen = Math.abs(a.netBalance) > 0 ? 1 : 0;
    const bOpen = Math.abs(b.netBalance) > 0 ? 1 : 0;
    if (aOpen !== bOpen) return bOpen - aOpen;
    if (aOpen && bOpen && Math.abs(b.netBalance) !== Math.abs(a.netBalance)) {
      return Math.abs(b.netBalance) - Math.abs(a.netBalance);
    }
    return a.name.localeCompare(b.name);
  });

  const currentMonthKey = todayISO.slice(0, 7);
  const monthSpends = enrichedTransactions.filter(
    (t) => t.type === 'spend' && (t.date || '').startsWith(currentMonthKey)
  );
  const monthlySpendTotal = roundMoney(monthSpends.reduce((sum, t) => sum + t.amount, 0));

  const openReceivables = enrichedTransactions.filter((t) => t.type === 'give' && t.remainingAmount > 0);
  const openPayables = enrichedTransactions.filter((t) => t.type === 'take' && t.remainingAmount > 0);

  const totalToReceive = roundMoney(openReceivables.reduce((sum, t) => sum + t.remainingAmount, 0));
  const totalToPay = roundMoney(openPayables.reduce((sum, t) => sum + t.remainingAmount, 0));

  const receivePeopleCount = new Set(openReceivables.map((t) => t.personId || t.displayName)).size;
  const payPeopleCount = new Set(openPayables.map((t) => t.personId || t.displayName)).size;

  const overdueTransactions = enrichedTransactions
    .filter((t) => t.isOverdue)
    .sort((a, b) => b.overdueDays - a.overdueDays);

  // Category-wise monthly spending
  const catSpendMap = new Map();
  for (const t of monthSpends) {
    const key = t.categoryId || '__uncategorized__';
    const current = catSpendMap.get(key) || {
      categoryId: t.categoryId || null,
      name: t.category ? t.category.name : 'Uncategorized',
      color: t.category ? t.category.color : '#64748B',
      total: 0,
      count: 0
    };
    current.total = roundMoney(current.total + t.amount);
    current.count += 1;
    catSpendMap.set(key, current);
  }
  const categoryBreakdown = Array.from(catSpendMap.values()).sort((a, b) => b.total - a.total);

  // Category-wise all-time stats for Categories screen
  const categoryStats = new Map();
  for (const cat of categories) {
    categoryStats.set(cat.id, {
      ...cat,
      totalSpendAllTime: 0,
      totalSpendThisMonth: 0,
      txCount: 0
    });
  }
  for (const t of enrichedTransactions) {
    if (t.categoryId && categoryStats.has(t.categoryId)) {
      const stat = categoryStats.get(t.categoryId);
      stat.txCount += 1;
      if (t.type === 'spend') {
        stat.totalSpendAllTime = roundMoney(stat.totalSpendAllTime + t.amount);
        if ((t.date || '').startsWith(currentMonthKey)) {
          stat.totalSpendThisMonth = roundMoney(stat.totalSpendThisMonth + t.amount);
        }
      }
    }
  }

  return {
    todayISO,
    currentMonthKey,
    currentMonthName: getCurrentMonthName(),
    currencySymbol: settings.currencySymbol || '₹',
    transactions: enrichedTransactions,
    people: peopleSummaries,
    peopleById: new Map(peopleSummaries.map((p) => [p.id, p])),
    categories: Array.from(categoryStats.values()).sort((a, b) => a.name.localeCompare(b.name)),
    categoriesById,
    payments,
    dashboard: {
      monthlySpendTotal,
      monthlySpendCount: monthSpends.length,
      totalToReceive,
      receivePeopleCount,
      receiveEntryCount: openReceivables.length,
      totalToPay,
      payPeopleCount,
      payEntryCount: openPayables.length,
      openReceivables,
      openPayables,
      overdueTransactions,
      categoryBreakdown,
      recentTransactions: enrichedTransactions.slice(0, 5)
    }
  };
}

export function filterTransactions(transactions, filters) {
  const query = (filters.query || '').trim().toLowerCase();
  const type = filters.type || 'all';
  const personId = filters.personId || 'all';
  const categoryId = filters.categoryId || 'all';
  const status = filters.status || 'all';
  const dateFrom = filters.dateFrom || '';
  const dateTo = filters.dateTo || '';

  return transactions.filter((tx) => {
    if (type !== 'all' && tx.type !== type) return false;
    if (personId !== 'all' && tx.personId !== personId) return false;
    if (categoryId === '__none__' && tx.categoryId) return false;
    if (categoryId !== 'all' && categoryId !== '__none__' && tx.categoryId !== categoryId) return false;

    if (status === 'Overdue') {
      if (!tx.isOverdue) return false;
    } else if (status !== 'all' && tx.status !== status) {
      return false;
    }

    if (dateFrom && tx.date < dateFrom) return false;
    if (dateTo && tx.date > dateTo) return false;

    if (query) {
      const hay = `${tx.displayName} ${tx.purpose} ${tx.category?.name || ''} ${getTypeLabel(tx.type)}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }

    return true;
  });
}

export function groupTransactionsByDate(transactions) {
  const groups = [];
  const map = new Map();
  for (const tx of transactions) {
    const key = tx.date || 'Unknown';
    if (!map.has(key)) {
      const group = { date: key, label: formatShortDate(key), items: [] };
      map.set(key, group);
      groups.push(group);
    }
    map.get(key).items.push(tx);
  }
  return groups;
}
