/**
 * The Ledger — Main Application Controller
 * Offline-first PWA powered by IndexedDB (TheLedgerDB)
 * Transaction Types: ONLY 'spend' | 'give' | 'take'
 */
import * as db from './db.js';
import {
  buildLedgerModel,
  filterTransactions,
  formatMoney,
  formatShortDate,
  getTodayISO,
  getTypeLabel,
  groupTransactionsByDate,
  roundMoney
} from './finance.js';
import {
  ICONS,
  closeDialog,
  confirmAction,
  escapeHtml,
  openDialog,
  renderTransactionRowHtml,
  setupAccessibleValidation,
  setupDialogs,
  showToast
} from './ui.js';

const CATEGORY_COLORS = [
  '#EA580C',
  '#2563EB',
  '#7C3AED',
  '#0D9488',
  '#DC2626',
  '#D97706',
  '#16A34A',
  '#DB2777',
  '#4F46E5',
  '#64748B'
];

const TYPE_NOTES = {
  spend: 'Money you spent (counts toward monthly spending)',
  give: 'Money you gave — tracked in To receive until repaid',
  take: 'Money you took — tracked in To pay until repaid'
};

const appState = {
  model: null,
  route: { screen: 'home', params: {} },
  backStack: [],
  addFormDraft: {
    type: 'spend',
    placeName: '',
    categoryId: ''
  },
  historyFilters: {
    query: '',
    type: 'all',
    personId: 'all',
    categoryId: 'all',
    status: 'all',
    dateFrom: '',
    dateTo: ''
  },
  peopleSearch: '',
  pendingRestorePayload: null
};

const headerEl = document.getElementById('app-header');
const mainEl = document.getElementById('app-main');
const bottomNavEl = document.getElementById('bottom-nav');

/* ==================== DATA LOADING & SYNC ==================== */

async function refreshModel() {
  const raw = await db.loadAllData();
  appState.model = buildLedgerModel(raw);
  updateCurrencyLabels();
  updatePeopleDatalist();
}

function updateCurrencyLabels() {
  const sym = appState.model?.currencySymbol || '₹';
  document.querySelectorAll('.currency-label').forEach((el) => {
    el.textContent = sym;
  });
}

function updatePeopleDatalist() {
  const list = document.getElementById('people-datalist');
  if (!list || !appState.model) return;
  list.innerHTML = appState.model.people
    .map((p) => `<option value="${escapeHtml(p.name)}"></option>`)
    .join('');
}

/* ==================== ROUTING & NAVIGATION ==================== */

function navigate(screen, params = {}, options = {}) {
  const { pushBack = false, replace = false } = options;
  if (pushBack && !replace) {
    appState.backStack.push({ ...appState.route });
  } else if (!pushBack && !replace) {
    // Top-level tab navigation clears sub-screen stack
    if (['home', 'history', 'people', 'add'].includes(screen)) {
      appState.backStack = [];
    }
  }
  appState.route = { screen, params };
  renderApp();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function goBack() {
  if (appState.backStack.length > 0) {
    appState.route = appState.backStack.pop();
    renderApp();
    window.scrollTo({ top: 0, behavior: 'instant' });
  } else {
    navigate('home');
  }
}

function getBackLabel(route) {
  if (!route) return 'Home';
  const map = {
    home: 'Home',
    history: 'History',
    people: 'People',
    add: 'Add',
    receivables: 'Left to receive',
    payables: 'Left to pay',
    settings: 'Settings',
    categories: 'Categories',
    'person-detail': 'Person'
  };
  return map[route.screen] || 'Back';
}

function updateBottomNav(activeTab, visible) {
  bottomNavEl.hidden = !visible;
  mainEl.classList.toggle('no-bottom-nav', !visible);

  bottomNavEl.querySelectorAll('.nav-item').forEach((btn) => {
    const tab = btn.dataset.tab;
    const isActive = tab === activeTab;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-current', isActive ? 'page' : 'false');

    const iconSlot = btn.querySelector('.nav-icon');
    if (tab === 'home') iconSlot.innerHTML = isActive ? ICONS.homeActive : ICONS.homeOutline;
    if (tab === 'history') iconSlot.innerHTML = isActive ? ICONS.historyActive : ICONS.historyOutline;
    if (tab === 'people') iconSlot.innerHTML = isActive ? ICONS.peopleActive : ICONS.peopleOutline;
    if (tab === 'add') iconSlot.innerHTML = isActive ? ICONS.addActive : ICONS.addOutline;
  });
}

/* ==================== RENDER DISPATCH ==================== */

function renderApp() {
  if (!appState.model) return;
  const { screen, params } = appState.route;

  switch (screen) {
    case 'home':
      updateBottomNav('home', true);
      renderHomeScreen();
      break;
    case 'history':
      updateBottomNav('history', true);
      renderHistoryScreen();
      break;
    case 'people':
      updateBottomNav('people', true);
      renderPeopleScreen();
      break;
    case 'add':
      updateBottomNav('add', true);
      renderAddScreen();
      break;
    case 'receivables':
      updateBottomNav('', false);
      renderBalanceListScreen('give');
      break;
    case 'payables':
      updateBottomNav('', false);
      renderBalanceListScreen('take');
      break;
    case 'tx-detail':
      updateBottomNav('', false);
      renderTxDetailScreen(params.txId);
      break;
    case 'person-detail':
      updateBottomNav('', false);
      renderPersonDetailScreen(params.personId);
      break;
    case 'categories':
      updateBottomNav('', false);
      renderCategoriesScreen();
      break;
    case 'settings':
      updateBottomNav('', false);
      renderSettingsScreen();
      break;
    default:
      updateBottomNav('home', true);
      renderHomeScreen();
  }
}

/* ==================== 1. HOME / DASHBOARD ==================== */

function renderHomeScreen() {
  const { dashboard, currencySymbol, currentMonthName } = appState.model;

  headerEl.innerHTML = `
    <div class="main-header-row">
      <h1 class="page-title">The Ledger</h1>
      <button type="button" class="header-circle-btn" data-action="open-settings" aria-label="Settings and backup">
        ${ICONS.profile}
      </button>
    </div>
  `;

  const spendCountText = `${dashboard.monthlySpendCount} ${dashboard.monthlySpendCount === 1 ? 'spend' : 'spends'} this month`;
  const recPeopleText = `from ${dashboard.receivePeopleCount} ${dashboard.receivePeopleCount === 1 ? 'person' : 'people'}`;
  const payPeopleText = `to ${dashboard.payPeopleCount} ${dashboard.payPeopleCount === 1 ? 'person' : 'people'}`;

  let overdueSectionHtml = '';
  if (dashboard.overdueTransactions.length > 0) {
    const overdueItems = dashboard.overdueTransactions
      .slice(0, 3)
      .map((tx) => renderTransactionRowHtml(tx, currencySymbol, { backOrigin: 'home' }))
      .join('');
    overdueSectionHtml = `
      <section class="section">
        <div class="section-header">
          <h2 class="section-title">Overdue</h2>
          <button type="button" class="text-link-btn" data-action="see-all-overdue">See all</button>
        </div>
        <div class="list-card">${overdueItems}</div>
      </section>
    `;
  }

  let categorySectionHtml = '';
  if (dashboard.categoryBreakdown.length === 0) {
    categorySectionHtml = `
      <section class="section">
        <div class="section-header">
          <h2 class="section-title">Spending by category</h2>
          <button type="button" class="text-link-btn" data-action="open-categories">Categories</button>
        </div>
        <p class="empty-inline">No spending recorded in ${escapeHtml(currentMonthName)}</p>
        <button type="button" class="text-link-btn" data-action="quick-add-spend" style="padding-left:0">Add a spend</button>
      </section>
    `;
  } else {
    const totalMonthSpend = Math.max(dashboard.monthlySpendTotal, 0.01);
    const catRows = dashboard.categoryBreakdown
      .map((item) => {
        const pct = Math.min(100, Math.round((item.total / totalMonthSpend) * 100));
        return `
          <button type="button" class="cat-row" data-action="filter-by-category" data-category-id="${escapeHtml(item.categoryId || '__none__')}">
            <span class="cat-row-top">
              <span class="cat-name-wrap">
                <span class="cat-dot" style="background:${escapeHtml(item.color)}"></span>
                <span class="cat-name">${escapeHtml(item.name)}</span>
                <span class="cat-count">(${item.count})</span>
              </span>
              <span class="cat-amount">${formatMoney(item.total, currencySymbol)}</span>
            </span>
            <span class="cat-bar-track">
              <span class="cat-bar-fill" style="width:${pct}%;background:${escapeHtml(item.color)}"></span>
            </span>
          </button>
        `;
      })
      .join('');

    categorySectionHtml = `
      <section class="section">
        <div class="section-header">
          <h2 class="section-title">Spending by category</h2>
          <button type="button" class="text-link-btn" data-action="open-categories">Categories</button>
        </div>
        <div class="list-card">${catRows}</div>
      </section>
    `;
  }

  let recentSectionHtml = '';
  if (dashboard.recentTransactions.length === 0) {
    recentSectionHtml = `
      <section class="section">
        <div class="section-header">
          <h2 class="section-title">Recent</h2>
          <button type="button" class="text-link-btn" data-action="open-history">History</button>
        </div>
        <div class="empty-state-box">
          <h3 class="empty-state-title">No transactions yet</h3>
          <p class="empty-state-sub">Start tracking your Spend, Give, and Take entries locally on your device.</p>
          <button type="button" class="btn btn-primary" data-action="go-add">Add first transaction</button>
        </div>
      </section>
    `;
  } else {
    const recentRows = dashboard.recentTransactions
      .map((tx) => renderTransactionRowHtml(tx, currencySymbol, { backOrigin: 'home' }))
      .join('');
    recentSectionHtml = `
      <section class="section">
        <div class="section-header">
          <h2 class="section-title">Recent</h2>
          <button type="button" class="text-link-btn" data-action="open-history">History</button>
        </div>
        <div class="list-card">${recentRows}</div>
      </section>
    `;
  }

  mainEl.innerHTML = `
    <section class="hero-card" aria-label="Monthly summary">
      <div class="hero-label">Spent in ${escapeHtml(currentMonthName)}</div>
      <div class="hero-amount">${formatMoney(dashboard.monthlySpendTotal, currencySymbol)}</div>
      <div class="hero-sub">${spendCountText}</div>
      <div class="hero-divider"></div>
      <div class="hero-grid">
        <button type="button" class="hero-stat-btn" data-action="open-receivables">
          <span class="hero-stat-label">To receive</span>
          <span class="hero-stat-value receive">${formatMoney(dashboard.totalToReceive, currencySymbol)}</span>
          <span class="hero-stat-sub">${recPeopleText}</span>
        </button>
        <button type="button" class="hero-stat-btn" data-action="open-payables">
          <span class="hero-stat-label">To pay</span>
          <span class="hero-stat-value pay">${formatMoney(dashboard.totalToPay, currencySymbol)}</span>
          <span class="hero-stat-sub">${payPeopleText}</span>
        </button>
      </div>
    </section>
    ${overdueSectionHtml}
    ${categorySectionHtml}
    ${recentSectionHtml}
  `;
}

/* ==================== 2. HISTORY SCREEN ==================== */

function hasActiveHistoryFilters() {
  const f = appState.historyFilters;
  return (
    f.type !== 'all' ||
    f.personId !== 'all' ||
    f.categoryId !== 'all' ||
    f.status !== 'all' ||
    Boolean(f.dateFrom) ||
    Boolean(f.dateTo)
  );
}

function renderHistoryScreen() {
  const activeFilterDot = hasActiveHistoryFilters() ? '<span class="filter-dot" aria-hidden="true"></span>' : '';

  headerEl.innerHTML = `
    <div class="main-header-row">
      <h1 class="page-title">History</h1>
      <button type="button" class="header-circle-btn" data-action="open-filter" aria-label="Filter transactions">
        ${ICONS.filter}
        ${activeFilterDot}
      </button>
    </div>
    <div class="header-search-wrap">
      <search>
        <label for="history-search-input" class="visually-hidden">Search name or purpose</label>
        <input
          id="history-search-input"
          type="search"
          placeholder="Search name or purpose"
          value="${escapeHtml(appState.historyFilters.query)}"
          autocomplete="off"
        >
      </search>
    </div>
  `;

  mainEl.innerHTML = `
    <div id="history-chips-container"></div>
    <div id="history-list-container"></div>
  `;

  renderHistoryListOnly();
}

function renderHistoryListOnly() {
  const chipsContainer = document.getElementById('history-chips-container');
  const listContainer = document.getElementById('history-list-container');
  if (!chipsContainer || !listContainer) return;

  const { transactions, currencySymbol, peopleById, categoriesById } = appState.model;
  const f = appState.historyFilters;

  const chips = [];
  if (f.type !== 'all') {
    chips.push({ key: 'type', label: `Type: ${getTypeLabel(f.type)}` });
  }
  if (f.personId !== 'all') {
    const p = peopleById.get(f.personId);
    chips.push({ key: 'personId', label: `Person: ${p ? p.name : 'Unknown'}` });
  }
  if (f.categoryId !== 'all') {
    const cName = f.categoryId === '__none__' ? 'Uncategorized' : (categoriesById.get(f.categoryId)?.name || 'Category');
    chips.push({ key: 'categoryId', label: `Category: ${cName}` });
  }
  if (f.status !== 'all') {
    chips.push({ key: 'status', label: `Status: ${f.status}` });
  }
  if (f.dateFrom || f.dateTo) {
    chips.push({ key: 'dateRange', label: `Dates: ${f.dateFrom || '...'} → ${f.dateTo || '...'}` });
  }

  if (chips.length > 0) {
    chipsContainer.innerHTML = `
      <div class="filter-chips-bar">
        ${chips
          .map(
            (c) => `<button type="button" class="filter-chip" data-action="clear-chip" data-chip="${c.key}">${escapeHtml(c.label)} ✕</button>`
          )
          .join('')}
        <button type="button" class="filter-chip clear-all" data-action="clear-all-filters">Clear all</button>
      </div>
    `;
  } else {
    chipsContainer.innerHTML = '';
  }

  const filtered = filterTransactions(transactions, f);

  if (filtered.length === 0) {
    listContainer.innerHTML = `
      <div class="empty-state-box">
        <h2 class="empty-state-title">No matching transactions</h2>
        <p class="empty-state-sub">${transactions.length === 0 ? 'Add a transaction to see it in your history.' : 'Try changing your search or active filters.'}</p>
        ${hasActiveHistoryFilters() || f.query ? '<button type="button" class="btn btn-secondary" data-action="clear-all-filters">Reset filters</button>' : ''}
      </div>
    `;
    return;
  }

  const groups = groupTransactionsByDate(filtered);
  listContainer.innerHTML = groups
    .map((g) => {
      const rows = g.items
        .map((tx) => renderTransactionRowHtml(tx, currencySymbol, { backOrigin: 'history' }))
        .join('');
      return `
        <section class="date-group">
          <h2 class="date-group-header">${escapeHtml(g.label)}</h2>
          <div class="list-card">${rows}</div>
        </section>
      `;
    })
    .join('');
}

/* ==================== 3. PEOPLE LIST SCREEN ==================== */

function renderPeopleScreen() {
  headerEl.innerHTML = `
    <div class="main-header-row">
      <h1 class="page-title">People</h1>
      <button type="button" class="header-text-btn" data-action="open-add-person">+ Add</button>
    </div>
    <div class="header-search-wrap">
      <search>
        <label for="people-search-input" class="visually-hidden">Search people</label>
        <input
          id="people-search-input"
          type="search"
          placeholder="Search people"
          value="${escapeHtml(appState.peopleSearch)}"
          autocomplete="off"
        >
      </search>
    </div>
  `;

  mainEl.innerHTML = `<div id="people-list-container"></div>`;
  renderPeopleListOnly();
}

function renderPeopleListOnly() {
  const container = document.getElementById('people-list-container');
  if (!container) return;

  const { people, currencySymbol } = appState.model;
  const q = appState.peopleSearch.trim().toLowerCase();
  const filtered = q ? people.filter((p) => p.name.toLowerCase().includes(q)) : people;

  const countLabel = `${filtered.length} ${filtered.length === 1 ? 'person' : 'people'}`;

  if (filtered.length === 0) {
    container.innerHTML = `
      <p class="people-count-line">${countLabel}</p>
      <div class="empty-state-box">
        <h2 class="empty-state-title">${people.length === 0 ? 'No people added yet' : 'No matching people'}</h2>
        <p class="empty-state-sub">People are added automatically when you record Give or Take, or you can add someone directly.</p>
        <button type="button" class="btn btn-primary" data-action="open-add-person">Add person</button>
      </div>
    `;
    return;
  }

  const rows = filtered
    .map((p) => {
      let balanceText = 'Settled up';
      let balanceClass = 'settled';
      if (p.netBalance > 0.001) {
        balanceText = `Owes you ${formatMoney(p.netBalance, currencySymbol)}`;
        balanceClass = 'owes-you';
      } else if (p.netBalance < -0.001) {
        balanceText = `You owe ${formatMoney(Math.abs(p.netBalance), currencySymbol)}`;
        balanceClass = 'you-owe';
      }

      return `
        <button type="button" class="person-row" data-action="open-person" data-person-id="${escapeHtml(p.id)}">
          <span class="avatar-circle" aria-hidden="true">${escapeHtml(p.initials)}</span>
          <span class="person-info">
            <span class="person-name" style="display:block">${escapeHtml(p.name)}</span>
            <span class="person-balance ${balanceClass}">${balanceText}</span>
          </span>
        </button>
      `;
    })
    .join('');

  container.innerHTML = `
    <p class="people-count-line">${countLabel}</p>
    <div class="list-card">${rows}</div>
  `;
}

/* ==================== 4. PERSON DETAILS SCREEN ==================== */

function renderPersonDetailScreen(personId) {
  const person = appState.model.peopleById.get(personId);
  if (!person) {
    navigate('people');
    return;
  }

  const { currencySymbol } = appState.model;
  const prevRoute = appState.backStack[appState.backStack.length - 1];
  const backLabel = getBackLabel(prevRoute || { screen: 'people' });

  headerEl.innerHTML = `
    <div class="sub-header-row">
      <button type="button" class="back-btn" data-action="go-back">${ICONS.chevronLeft}<span>${escapeHtml(backLabel)}</span></button>
      <h1 class="sub-header-title">${escapeHtml(person.name)}</h1>
      <button type="button" class="header-text-btn sub-header-right" data-action="open-edit-person" data-person-id="${escapeHtml(person.id)}">Edit</button>
    </div>
  `;

  let netText = 'Settled up';
  let netClass = 'settled';
  if (person.netBalance > 0.001) {
    netText = `Owes you ${formatMoney(person.netBalance, currencySymbol)}`;
    netClass = 'owes-you';
  } else if (person.netBalance < -0.001) {
    netText = `You owe ${formatMoney(Math.abs(person.netBalance), currencySymbol)}`;
    netClass = 'you-owe';
  }

  const txRows = person.transactions.length
    ? person.transactions.map((tx) => renderTransactionRowHtml(tx, currencySymbol, { backOrigin: 'person-detail' })).join('')
    : '';

  const recordPaymentBtn = person.openCount > 0
    ? `<button type="button" class="btn btn-primary" data-action="open-record-payment" data-person-id="${escapeHtml(person.id)}">+ Record payment</button>`
    : '';

  mainEl.innerHTML = `
    <section class="person-hero-card">
      <div class="person-hero-top">
        <div class="avatar-circle lg" aria-hidden="true">${escapeHtml(person.initials)}</div>
        <div class="person-info">
          <div class="person-name" style="font-size:18px">${escapeHtml(person.name)}</div>
          <div class="person-balance ${netClass}" style="font-size:14px">${netText}</div>
          ${person.notes ? `<div class="field-hint" style="margin-top:4px">${escapeHtml(person.notes)}</div>` : ''}
        </div>
      </div>
      <div class="person-hero-stats">
        <div class="person-stat-box">
          <span class="person-stat-label">To receive (Give)</span>
          <span class="person-stat-val give">${formatMoney(person.toReceive, currencySymbol)}</span>
        </div>
        <div class="person-stat-box">
          <span class="person-stat-label">To pay (Take)</span>
          <span class="person-stat-val take">${formatMoney(person.toPay, currencySymbol)}</span>
        </div>
      </div>
    </section>

    <div class="btn-row" style="margin-bottom:20px;grid-template-columns:${person.openCount > 0 ? '1fr 1fr' : '1fr'}">
      ${recordPaymentBtn}
      <button type="button" class="btn btn-secondary" data-action="add-tx-for-person" data-person-name="${escapeHtml(person.name)}">+ Add transaction</button>
    </div>

    <section class="section">
      <div class="section-header">
        <h2 class="section-title">Transactions (${person.transactions.length})</h2>
      </div>
      ${txRows ? `<div class="list-card">${txRows}</div>` : `<div class="empty-state-box"><p class="empty-state-sub" style="margin-bottom:0">No transactions recorded with ${escapeHtml(person.name)} yet.</p></div>`}
    </section>

    <div class="section">
      <button type="button" class="btn btn-danger-outline" data-action="delete-person" data-person-id="${escapeHtml(person.id)}">
        Delete person
      </button>
    </div>
  `;
}

/* ==================== 5. LEFT TO RECEIVE / LEFT TO PAY ==================== */

function renderBalanceListScreen(type) {
  const { dashboard, currencySymbol } = appState.model;
  const isGive = type === 'give';
  const title = isGive ? 'Left to receive' : 'Left to pay';
  const total = isGive ? dashboard.totalToReceive : dashboard.totalToPay;
  const entries = isGive ? dashboard.openReceivables : dashboard.openPayables;
  const entryLabel = entries.length === 1 ? 'entry' : 'entries';

  headerEl.innerHTML = `
    <div class="sub-header-row">
      <button type="button" class="back-btn" data-action="go-back">${ICONS.chevronLeft}<span>Home</span></button>
      <h1 class="sub-header-title">${title}</h1>
      <span class="sub-header-right"></span>
    </div>
  `;

  if (entries.length === 0) {
    mainEl.innerHTML = `
      <p class="summary-lead">Total ${formatMoney(0, currencySymbol)} across 0 entries</p>
      <div class="empty-state-box">
        <h2 class="empty-state-title">All settled up</h2>
        <p class="empty-state-sub" style="margin-bottom:0">You have no pending ${isGive ? 'Give' : 'Take'} entries right now.</p>
      </div>
    `;
    return;
  }

  const rows = entries
    .map((tx) => renderTransactionRowHtml(tx, currencySymbol, { backOrigin: isGive ? 'receivables' : 'payables' }))
    .join('');

  mainEl.innerHTML = `
    <p class="summary-lead">Total ${formatMoney(total, currencySymbol)} across ${entries.length} ${entryLabel}</p>
    <div class="list-card">${rows}</div>
  `;
}

/* ==================== 6. ADD TRANSACTION SCREEN ==================== */

function renderAddScreen() {
  const { categories, currencySymbol } = appState.model;
  const draft = appState.addFormDraft;
  const selectedType = draft.type || 'spend';

  headerEl.innerHTML = `
    <div class="main-header-row">
      <h1 class="page-title">New transaction</h1>
    </div>
  `;

  const catOptions = [
    `<option value="">No category</option>`,
    ...categories.map(
      (c) => `<option value="${escapeHtml(c.id)}" ${draft.categoryId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
    )
  ].join('');

  mainEl.innerHTML = `
    <form id="add-tx-form" novalidate>
      <div class="form-group">
        <span class="field-label">Type</span>
        <div class="type-pill-group" role="radiogroup" aria-label="Transaction type">
          <button type="button" class="type-pill" data-add-type="spend" aria-pressed="${selectedType === 'spend'}">Spend</button>
          <button type="button" class="type-pill" data-add-type="give" aria-pressed="${selectedType === 'give'}">Give</button>
          <button type="button" class="type-pill" data-add-type="take" aria-pressed="${selectedType === 'take'}">Take</button>
        </div>
        <input type="hidden" id="add-tx-type" name="type" value="${selectedType}">
        <p id="add-tx-type-note" class="type-helper-note">${TYPE_NOTES[selectedType]}</p>
      </div>

      <div class="form-group">
        <label for="add-tx-amount" class="field-label">Amount (${escapeHtml(currencySymbol)})</label>
        <input
          id="add-tx-amount"
          name="amount"
          type="number"
          inputmode="decimal"
          step="0.01"
          min="0.01"
          placeholder="e.g. 8000"
          required
          data-error="add-tx-amount-err"
        >
        <div id="add-tx-amount-err" class="error-msg">Please enter an amount greater than 0.</div>
      </div>

      <div class="form-group">
        <label for="add-tx-person" class="field-label">Person or place</label>
        <input
          id="add-tx-person"
          name="placeName"
          type="text"
          list="people-datalist"
          value="${escapeHtml(draft.placeName || '')}"
          placeholder="${selectedType === 'spend' ? 'e.g. Café Mocha or Harvest Bakery' : 'e.g. Priya Nair'}"
          ${selectedType !== 'spend' ? 'required' : ''}
          autocomplete="off"
          data-error="add-tx-person-err"
        >
        <div id="add-tx-person-err" class="error-msg">Please enter a person name for Give or Take.</div>
      </div>

      <div class="form-group">
        <label for="add-tx-purpose" class="field-label">Purpose</label>
        <input
          id="add-tx-purpose"
          name="purpose"
          type="text"
          placeholder="e.g. Laptop repair advance"
        >
      </div>

      <div class="form-group">
        <label for="add-tx-category" class="field-label">Category</label>
        <select id="add-tx-category" name="categoryId">${catOptions}</select>
      </div>

      <div class="form-group">
        <label for="add-tx-date" class="field-label">Date</label>
        <input id="add-tx-date" name="date" type="date" value="${getTodayISO()}" required data-error="add-tx-date-err">
        <div id="add-tx-date-err" class="error-msg">Please select a valid date.</div>
      </div>

      <div id="add-tx-due-group" class="form-group" ${selectedType === 'spend' ? 'hidden' : ''}>
        <label for="add-tx-due-date" class="field-label">Due date · optional</label>
        <input id="add-tx-due-date" name="dueDate" type="date">
      </div>

      <div id="add-tx-form-error" class="form-banner-error" hidden></div>

      <div class="btn-row">
        <button type="button" class="btn btn-secondary" data-action="cancel-add">Cancel</button>
        <button type="submit" class="btn btn-primary">Save</button>
      </div>
    </form>
  `;
}

/* ==================== 7. TRANSACTION DETAILS SCREEN ==================== */

function renderTxDetailScreen(txId) {
  const tx = appState.model.transactions.find((t) => t.id === txId);
  if (!tx) {
    goBack();
    return;
  }

  const { currencySymbol } = appState.model;
  const prevRoute = appState.backStack[appState.backStack.length - 1];
  const backLabel = getBackLabel(prevRoute);

  headerEl.innerHTML = `
    <div class="sub-header-row">
      <button type="button" class="back-btn" data-action="go-back">${ICONS.chevronLeft}<span>${escapeHtml(backLabel)}</span></button>
      <h1 class="sub-header-title">${escapeHtml(tx.displayName)}</h1>
      <button type="button" class="header-text-btn sub-header-right" data-action="open-edit-tx" data-tx-id="${escapeHtml(tx.id)}">Edit</button>
    </div>
  `;

  let pillLabel = 'Spend · Settled';
  let amountLabel = 'Amount';
  let amountDisplay = `-${formatMoney(tx.amount, currencySymbol)}`;
  if (tx.type === 'give') {
    pillLabel = tx.remainingAmount > 0 ? 'Give · To receive' : 'Give · Settled';
    amountLabel = tx.remainingAmount > 0 ? 'Left to receive' : 'Original amount';
    amountDisplay = formatMoney(tx.remainingAmount > 0 ? tx.remainingAmount : tx.amount, currencySymbol);
  } else if (tx.type === 'take') {
    pillLabel = tx.remainingAmount > 0 ? 'Take · To pay' : 'Take · Settled';
    amountLabel = tx.remainingAmount > 0 ? 'Left to pay' : 'Original amount';
    amountDisplay = formatMoney(tx.remainingAmount > 0 ? tx.remainingAmount : tx.amount, currencySymbol);
  }

  // 10-segment progress bar for Give and Take (matching Screenshot 7)
  let progressHtml = '';
  if (tx.type === 'give' || tx.type === 'take') {
    const ratio = tx.amount > 0 ? Math.min(1, tx.paidAmount / tx.amount) : 0;
    const filledCount = Math.round(ratio * 10);
    const segments = Array.from({ length: 10 }, (_, idx) => {
      const filledClass = idx < filledCount ? `filled ${tx.type}` : '';
      return `<span class="segment-item ${filledClass}"></span>`;
    }).join('');

    const progressHeading = tx.type === 'give' ? 'Received' : 'Paid back';
    const progressSub =
      tx.type === 'give'
        ? `${formatMoney(tx.paidAmount, currencySymbol)} received of ${formatMoney(tx.amount, currencySymbol)}`
        : `${formatMoney(tx.paidAmount, currencySymbol)} paid back of ${formatMoney(tx.amount, currencySymbol)}`;

    progressHtml = `
      <section class="progress-section" aria-label="Repayment progress">
        <h2 class="progress-title">${progressHeading}</h2>
        <p class="progress-sub">${progressSub}</p>
        <div class="segment-bar" aria-hidden="true">${segments}</div>
      </section>
    `;
  }

  const dueDateDisplay = tx.dueDate
    ? `${formatShortDate(tx.dueDate)}${tx.isOverdue ? ` <span class="overdue-badge" style="margin-top:0">${ICONS.warning} ${tx.overdueDays}d overdue</span>` : ''}`
    : 'Not set';

  const statusDisplay = tx.isOverdue ? `${tx.status} (Overdue)` : tx.status;

  const categoryDisplay = tx.category
    ? `<span class="cat-dot" style="background:${escapeHtml(tx.category.color)}"></span><span>${escapeHtml(tx.category.name)}</span>`
    : 'Not set';

  const personRowHtml = tx.person
    ? `
      <div class="meta-row">
        <span class="meta-key">Person</span>
        <button type="button" class="text-link-btn" style="min-height:auto;padding:0" data-action="open-person" data-person-id="${escapeHtml(tx.person.id)}">${escapeHtml(tx.person.name)}</button>
      </div>
    `
    : '';

  // Payments section for Give and Take
  let paymentsHtml = '';
  if (tx.type === 'give' || tx.type === 'take') {
    let paymentListContent = '';
    if (tx.payments.length === 0) {
      paymentListContent = `
        <div class="payments-empty-card">
          <div class="payments-empty-icon" aria-hidden="true">${ICONS.card}</div>
          <p class="payments-empty-text">No payments recorded yet</p>
        </div>
      `;
    } else {
      const items = tx.payments
        .map(
          (p) => `
          <div class="payment-item-row">
            <div>
              <div style="font-size:15px;font-weight:700;color:var(--text-primary)">${formatMoney(p.amount, currencySymbol)}</div>
              <div style="font-size:12px;color:var(--text-secondary)">${formatShortDate(p.date)}${p.notes ? ` · ${escapeHtml(p.notes)}` : ''}</div>
            </div>
            <div class="payment-item-actions">
              <button type="button" class="mini-icon-btn" data-action="edit-payment" data-payment-id="${escapeHtml(p.id)}" aria-label="Edit payment">${ICONS.edit}</button>
              <button type="button" class="mini-icon-btn danger" data-action="delete-payment" data-payment-id="${escapeHtml(p.id)}" aria-label="Delete payment">${ICONS.trash}</button>
            </div>
          </div>
        `
        )
        .join('');
      paymentListContent = `<div class="list-card" style="margin-bottom:14px">${items}</div>`;
    }

    const recordBtn =
      tx.remainingAmount > 0.001
        ? `<button type="button" class="btn btn-primary btn-full" data-action="open-record-payment" data-tx-id="${escapeHtml(tx.id)}">+ Record payment</button>`
        : '';

    paymentsHtml = `
      <section class="section">
        <div class="section-header">
          <h2 class="section-title">Payments</h2>
          <span style="font-size:13px;color:var(--text-secondary)">${tx.payments.length} recorded</span>
        </div>
        ${paymentListContent}
        ${recordBtn}
      </section>
    `;
  }

  mainEl.innerHTML = `
    <div class="detail-pill ${tx.type}">
      <span class="dot" aria-hidden="true"></span>
      <span>${pillLabel}</span>
    </div>

    <h2 class="detail-subject">${escapeHtml(tx.displayName)}</h2>
    <p class="detail-purpose">${tx.purpose ? escapeHtml(tx.purpose) : 'No purpose noted'}</p>

    <div class="detail-amount-label">${amountLabel}</div>
    <div class="detail-amount-value ${tx.type}">${amountDisplay}</div>

    ${progressHtml}

    <section class="meta-card" aria-label="Transaction information">
      <div class="meta-row">
        <span class="meta-key">Date</span>
        <span class="meta-val">${formatShortDate(tx.date)}</span>
      </div>
      ${
        tx.type !== 'spend'
          ? `<div class="meta-row"><span class="meta-key">Due date</span><span class="meta-val">${dueDateDisplay}</span></div>`
          : ''
      }
      <div class="meta-row">
        <span class="meta-key">Status</span>
        <span class="meta-val">${escapeHtml(statusDisplay)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-key">Category</span>
        <span class="meta-val">${categoryDisplay}</span>
      </div>
      ${personRowHtml}
    </section>

    ${paymentsHtml}

    <div class="section">
      <button type="button" class="btn btn-danger-outline" data-action="delete-tx" data-tx-id="${escapeHtml(tx.id)}">
        Delete transaction
      </button>
    </div>
  `;
}

/* ==================== 8. CATEGORIES SCREEN ==================== */

function renderCategoriesScreen() {
  const { categories, currencySymbol, currentMonthName } = appState.model;
  const prevRoute = appState.backStack[appState.backStack.length - 1];
  const backLabel = getBackLabel(prevRoute);

  headerEl.innerHTML = `
    <div class="sub-header-row">
      <button type="button" class="back-btn" data-action="go-back">${ICONS.chevronLeft}<span>${escapeHtml(backLabel)}</span></button>
      <h1 class="sub-header-title">Categories</h1>
      <button type="button" class="header-text-btn sub-header-right" data-action="open-add-category">+ Add</button>
    </div>
  `;

  if (categories.length === 0) {
    mainEl.innerHTML = `
      <div class="empty-state-box">
        <h2 class="empty-state-title">No categories yet</h2>
        <p class="empty-state-sub">Create categories to organize your spending.</p>
        <button type="button" class="btn btn-primary" data-action="open-add-category">Add category</button>
      </div>
    `;
    return;
  }

  const rows = categories
    .map(
      (cat) => `
      <div class="cat-manage-row">
        <div style="display:flex;align-items:center;gap:12px;min-width:0;flex:1">
          <span class="cat-dot" style="width:12px;height:12px;background:${escapeHtml(cat.color)}"></span>
          <div style="min-width:0">
            <div style="font-size:15px;font-weight:600;color:var(--text-primary)">${escapeHtml(cat.name)}</div>
            <div style="font-size:12px;color:var(--text-secondary)">
              ${formatMoney(cat.totalSpendThisMonth, currencySymbol)} in ${escapeHtml(currentMonthName)} · ${cat.txCount} ${cat.txCount === 1 ? 'entry' : 'entries'}
            </div>
          </div>
        </div>
        <div class="payment-item-actions">
          <button type="button" class="mini-icon-btn" data-action="open-edit-category" data-category-id="${escapeHtml(cat.id)}" aria-label="Edit category">${ICONS.edit}</button>
          <button type="button" class="mini-icon-btn danger" data-action="delete-category" data-category-id="${escapeHtml(cat.id)}" aria-label="Delete category">${ICONS.trash}</button>
        </div>
      </div>
    `
    )
    .join('');

  mainEl.innerHTML = `
    <p class="people-count-line">${categories.length} categories · Editing or deleting preserves your transaction history</p>
    <div class="list-card">${rows}</div>
  `;
}

/* ==================== 9. SETTINGS & BACKUP SCREEN ==================== */

function renderSettingsScreen() {
  const { currencySymbol, transactions, people, payments, categories } = appState.model;

  headerEl.innerHTML = `
    <div class="sub-header-row">
      <button type="button" class="back-btn" data-action="go-back">${ICONS.chevronLeft}<span>Home</span></button>
      <h1 class="sub-header-title">Settings</h1>
      <span class="sub-header-right"></span>
    </div>
  `;

  const currencies = [
    { symbol: '₹', label: '₹ (INR)' },
    { symbol: '$', label: '$ (USD)' },
    { symbol: '€', label: '€ (EUR)' },
    { symbol: '£', label: '£ (GBP)' }
  ];

  mainEl.innerHTML = `
    <section class="section" style="margin-top:0">
      <div class="section-header"><h2 class="section-title">Preferences</h2></div>
      <div class="settings-card">
        <div class="settings-row">
          <label for="settings-currency" class="settings-row-main" style="cursor:pointer">
            <span class="settings-row-title">Currency symbol</span>
            <span class="settings-row-sub">Displayed across balances and summaries</span>
          </label>
          <select id="settings-currency" class="settings-select">
            ${currencies
              .map((c) => `<option value="${c.symbol}" ${currencySymbol === c.symbol ? 'selected' : ''}>${c.label}</option>`)
              .join('')}
          </select>
        </div>
        <button type="button" class="settings-row" data-action="open-categories">
          <span class="settings-row-main">
            <span class="settings-row-title">Categories</span>
            <span class="settings-row-sub">${categories.length} categories configured</span>
          </span>
          <span style="color:var(--accent-indigo);font-weight:600;font-size:14px">Manage</span>
        </button>
      </div>
    </section>

    <section class="section">
      <div class="section-header"><h2 class="section-title">Local Backup &amp; Restore</h2></div>
      <div class="settings-card">
        <button type="button" class="settings-row" data-action="export-backup">
          <span class="settings-row-main">
            <span class="settings-row-title">Export JSON backup</span>
            <span class="settings-row-sub">Save ${transactions.length} transactions, ${people.length} people, ${payments.length} payments</span>
          </span>
          <span style="color:var(--accent-indigo);font-weight:600;font-size:14px">Export</span>
        </button>
        <label class="settings-row" style="cursor:pointer">
          <span class="settings-row-main">
            <span class="settings-row-title">Restore from JSON</span>
            <span class="settings-row-sub">Import a previously exported The Ledger backup</span>
          </span>
          <span style="color:var(--accent-indigo);font-weight:600;font-size:14px">Choose file</span>
          <input id="restore-file-input" type="file" accept=".json,application/json" class="visually-hidden">
        </label>
      </div>
    </section>

    <section class="section">
      <div class="section-header"><h2 class="section-title">Data Management</h2></div>
      <div class="settings-card">
        <button type="button" class="settings-row" data-action="clear-all-data">
          <span class="settings-row-main">
            <span class="settings-row-title" style="color:var(--danger-text)">Clear all data</span>
            <span class="settings-row-sub">Delete all local transactions, people, and payments</span>
          </span>
          <span style="color:var(--danger-text);font-weight:600;font-size:14px">Reset</span>
        </button>
      </div>
    </section>

    <section class="section">
      <div class="privacy-note-card">
        <strong>100% Local &amp; Offline Storage</strong><br>
        All financial data stays inside IndexedDB (<code>TheLedgerDB</code>) on this device. Nothing is uploaded or shared with external servers.
      </div>
    </section>
  `;
}

/* ==================== DIALOG CONTROLLERS ==================== */

function openEditTransactionDialog(txId) {
  const tx = appState.model.transactions.find((t) => t.id === txId);
  if (!tx) return;

  const form = document.getElementById('edit-tx-form');
  form.reset();
  form.elements.id.value = tx.id;
  form.elements.amount.value = tx.amount;
  form.elements.placeName.value = tx.displayName;
  form.elements.purpose.value = tx.purpose || '';
  form.elements.date.value = tx.date;
  form.elements.dueDate.value = tx.dueDate || '';

  const catSelect = document.getElementById('edit-tx-category');
  catSelect.innerHTML = [
    `<option value="">No category</option>`,
    ...appState.model.categories.map(
      (c) => `<option value="${escapeHtml(c.id)}" ${tx.categoryId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
    )
  ].join('');

  setEditDialogType(tx.type);
  const banner = document.getElementById('edit-tx-form-error');
  banner.hidden = true;
  banner.textContent = '';

  openDialog('edit-tx-dialog');
}

function setEditDialogType(type) {
  const form = document.getElementById('edit-tx-form');
  form.elements.type.value = type;
  form.querySelectorAll('.type-pill').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.type === type));
  });
  const dueGroup = document.getElementById('edit-tx-due-group');
  dueGroup.hidden = type === 'spend';
  form.elements.placeName.required = type !== 'spend';
}

function openRecordPaymentDialog({ txId = null, personId = null, paymentId = null } = {}) {
  const form = document.getElementById('record-payment-form');
  const titleEl = document.getElementById('payment-dialog-title');
  const personSelect = document.getElementById('pay-person-select');
  const txSelect = document.getElementById('pay-tx-select');
  const banner = document.getElementById('pay-form-error');

  form.reset();
  banner.hidden = true;
  banner.textContent = '';

  let existingPayment = null;
  let targetTx = null;

  if (paymentId) {
    existingPayment = appState.model.payments.find((p) => p.id === paymentId);
    if (!existingPayment) return;
    targetTx = appState.model.transactions.find((t) => t.id === existingPayment.transactionId);
  } else if (txId) {
    targetTx = appState.model.transactions.find((t) => t.id === txId);
  }

  titleEl.textContent = existingPayment ? 'Edit payment' : 'Record payment';
  form.elements.id.value = existingPayment ? existingPayment.id : '';

  // People who have open Give/Take transactions (plus targetTx's person when editing)
  const eligiblePeople = appState.model.people.filter((p) => {
    if (targetTx && p.id === targetTx.personId) return true;
    return p.openCount > 0;
  });

  if (eligiblePeople.length === 0 && !targetTx) {
    showToast('No open Give or Take balances to record a payment against.');
    return;
  }

  personSelect.innerHTML = eligiblePeople
    .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`)
    .join('');

  const initialPersonId = targetTx?.personId || personId || eligiblePeople[0]?.id || '';
  if (initialPersonId) {
    personSelect.value = initialPersonId;
  }

  populatePaymentTransactions(personSelect.value, targetTx?.id || null, existingPayment);

  if (existingPayment) {
    form.elements.amount.value = existingPayment.amount;
    form.elements.date.value = existingPayment.date;
    form.elements.notes.value = existingPayment.notes || '';
    personSelect.disabled = true;
    txSelect.disabled = true;
  } else {
    personSelect.disabled = Boolean(txId);
    txSelect.disabled = false;
    form.elements.date.value = getTodayISO();
  }

  openDialog('record-payment-dialog');
}

function populatePaymentTransactions(personId, selectedTxId = null, existingPayment = null) {
  const txSelect = document.getElementById('pay-tx-select');
  const summaryEl = document.getElementById('pay-tx-summary');
  const amountInput = document.getElementById('pay-amount');
  const { transactions, currencySymbol } = appState.model;

  const openTxs = transactions.filter((t) => {
    if (t.type === 'spend') return false;
    if (personId && t.personId !== personId) return false;
    if (existingPayment && t.id === existingPayment.transactionId) return true;
    return t.remainingAmount > 0.001;
  });

  txSelect.innerHTML = openTxs
    .map((t) => {
      const label = `${getTypeLabel(t.type)} · ${t.purpose || formatShortDate(t.date)} (${formatMoney(t.remainingAmount, currencySymbol)} ${t.type === 'give' ? 'left' : 'to pay'})`;
      return `<option value="${escapeHtml(t.id)}">${escapeHtml(label)}</option>`;
    })
    .join('');

  if (selectedTxId && openTxs.some((t) => t.id === selectedTxId)) {
    txSelect.value = selectedTxId;
  }

  const chosen = openTxs.find((t) => t.id === txSelect.value) || openTxs[0];
  if (chosen) {
    const maxAllowed = existingPayment
      ? roundMoney(chosen.remainingAmount + Number(existingPayment.amount))
      : chosen.remainingAmount;
    amountInput.max = String(maxAllowed);
    amountInput.dataset.maxAllowed = String(maxAllowed);
    summaryEl.textContent = `Original: ${formatMoney(chosen.amount, currencySymbol)} · Remaining: ${formatMoney(maxAllowed, currencySymbol)}`;
  } else {
    summaryEl.textContent = '';
  }
}

function openFilterDialog() {
  const f = appState.historyFilters;
  const form = document.getElementById('filter-form');

  document.querySelectorAll('#filter-type-pills .type-pill').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.filterType === f.type));
  });

  const personSel = document.getElementById('filter-person');
  personSel.innerHTML = [
    `<option value="all">All people</option>`,
    ...appState.model.people.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`)
  ].join('');
  personSel.value = f.personId;

  const catSel = document.getElementById('filter-category');
  catSel.innerHTML = [
    `<option value="all">All categories</option>`,
    `<option value="__none__">Uncategorized</option>`,
    ...appState.model.categories.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
  ].join('');
  catSel.value = f.categoryId;

  form.elements.status.value = f.status;
  form.elements.dateFrom.value = f.dateFrom;
  form.elements.dateTo.value = f.dateTo;

  openDialog('filter-dialog');
}

function openPersonDialog(personId = null) {
  const form = document.getElementById('person-form');
  const titleEl = document.getElementById('person-dialog-title');
  const banner = document.getElementById('person-form-error');
  form.reset();
  banner.hidden = true;

  if (personId) {
    const person = appState.model.peopleById.get(personId);
    if (!person) return;
    titleEl.textContent = 'Edit person';
    form.elements.id.value = person.id;
    form.elements.name.value = person.name;
    form.elements.notes.value = person.notes || '';
  } else {
    titleEl.textContent = 'Add person';
    form.elements.id.value = '';
  }
  openDialog('person-dialog');
}

function openCategoryDialog(categoryId = null) {
  const form = document.getElementById('category-form');
  const titleEl = document.getElementById('category-dialog-title');
  const grid = document.getElementById('category-color-grid');
  const banner = document.getElementById('category-form-error');
  form.reset();
  banner.hidden = true;

  let activeColor = CATEGORY_COLORS[0];
  if (categoryId) {
    const cat = appState.model.categoriesById.get(categoryId);
    if (!cat) return;
    titleEl.textContent = 'Edit category';
    form.elements.id.value = cat.id;
    form.elements.name.value = cat.name;
    activeColor = cat.color || CATEGORY_COLORS[0];
  } else {
    titleEl.textContent = 'Add category';
    form.elements.id.value = '';
  }

  form.elements.color.value = activeColor;
  grid.innerHTML = CATEGORY_COLORS.map(
    (col) =>
      `<button type="button" class="color-swatch" data-color="${col}" role="radio" aria-checked="${col === activeColor}" aria-label="Color ${col}" style="background:${col}"></button>`
  ).join('');

  openDialog('category-dialog');
}

/* ==================== GLOBAL EVENT WIRING ==================== */

function attachEventListeners() {
  // Bottom navigation tabs
  bottomNavEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-item');
    if (!btn) return;
    const tab = btn.dataset.tab;
    if (tab === 'add') {
      appState.addFormDraft = { type: 'spend', placeName: '', categoryId: '' };
    }
    navigate(tab);
  });

  // Delegated click handler on header + main
  document.addEventListener('click', async (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    switch (action) {
      case 'go-back':
        goBack();
        break;
      case 'open-settings':
        navigate('settings', {}, { pushBack: true });
        break;
      case 'open-categories':
        navigate('categories', {}, { pushBack: true });
        break;
      case 'open-history':
        navigate('history');
        break;
      case 'open-receivables':
        navigate('receivables', {}, { pushBack: true });
        break;
      case 'open-payables':
        navigate('payables', {}, { pushBack: true });
        break;
      case 'see-all-overdue':
        appState.historyFilters = {
          query: '',
          type: 'all',
          personId: 'all',
          categoryId: 'all',
          status: 'Overdue',
          dateFrom: '',
          dateTo: ''
        };
        navigate('history');
        break;
      case 'filter-by-category':
        appState.historyFilters = {
          query: '',
          type: 'spend',
          personId: 'all',
          categoryId: target.dataset.categoryId || 'all',
          status: 'all',
          dateFrom: '',
          dateTo: ''
        };
        navigate('history');
        break;
      case 'quick-add-spend':
      case 'go-add':
        appState.addFormDraft = { type: 'spend', placeName: '', categoryId: '' };
        navigate('add');
        break;
      case 'add-tx-for-person':
        appState.addFormDraft = {
          type: 'give',
          placeName: target.dataset.personName || '',
          categoryId: ''
        };
        navigate('add');
        break;
      case 'cancel-add':
        navigate('home');
        break;
      case 'open-tx':
        navigate('tx-detail', { txId: target.dataset.txId }, { pushBack: true });
        break;
      case 'open-person':
        navigate('person-detail', { personId: target.dataset.personId }, { pushBack: true });
        break;
      case 'open-filter':
        openFilterDialog();
        break;
      case 'clear-chip': {
        const key = target.dataset.chip;
        if (key === 'dateRange') {
          appState.historyFilters.dateFrom = '';
          appState.historyFilters.dateTo = '';
        } else {
          appState.historyFilters[key] = 'all';
        }
        renderHistoryScreen();
        break;
      }
      case 'clear-all-filters':
        appState.historyFilters = {
          query: '',
          type: 'all',
          personId: 'all',
          categoryId: 'all',
          status: 'all',
          dateFrom: '',
          dateTo: ''
        };
        renderHistoryScreen();
        break;
      case 'open-edit-tx':
        openEditTransactionDialog(target.dataset.txId);
        break;
      case 'delete-tx': {
        const txId = target.dataset.txId;
        const ok = await confirmAction({
          title: 'Delete transaction?',
          message: 'This will permanently delete this transaction and any payments recorded against it.'
        });
        if (!ok) return;
        await db.deleteTransactionWithPayments(txId);
        await refreshModel();
        showToast('Transaction deleted');
        goBack();
        break;
      }
      case 'open-record-payment':
        openRecordPaymentDialog({
          txId: target.dataset.txId || null,
          personId: target.dataset.personId || null
        });
        break;
      case 'edit-payment':
        openRecordPaymentDialog({ paymentId: target.dataset.paymentId });
        break;
      case 'delete-payment': {
        const paymentId = target.dataset.paymentId;
        const ok = await confirmAction({
          title: 'Delete payment?',
          message: 'Deleting this payment will recalculate the remaining transaction and person balance.'
        });
        if (!ok) return;
        await db.deletePayment(paymentId);
        await refreshModel();
        showToast('Payment deleted');
        renderApp();
        break;
      }
      case 'open-add-person':
        openPersonDialog(null);
        break;
      case 'open-edit-person':
        openPersonDialog(target.dataset.personId);
        break;
      case 'delete-person': {
        const personId = target.dataset.personId;
        const person = appState.model.peopleById.get(personId);
        if (!person) return;
        if (person.transactions.length > 0) {
          showToast(`Cannot delete ${person.name} while ${person.transactions.length} transaction(s) are linked.`, true);
          return;
        }
        const ok = await confirmAction({
          title: `Delete ${person.name}?`,
          message: 'This person has no linked transactions and will be removed.'
        });
        if (!ok) return;
        await db.deletePersonSafely(personId);
        await refreshModel();
        showToast('Person deleted');
        navigate('people');
        break;
      }
      case 'open-add-category':
        openCategoryDialog(null);
        break;
      case 'open-edit-category':
        openCategoryDialog(target.dataset.categoryId);
        break;
      case 'delete-category': {
        const catId = target.dataset.categoryId;
        const cat = appState.model.categoriesById.get(catId);
        if (!cat) return;
        const ok = await confirmAction({
          title: `Delete "${cat.name}"?`,
          message:
            cat.txCount > 0
              ? `${cat.txCount} transaction(s) use this category. Their category will become "Not set" while preserving all amounts and dates.`
              : 'This category will be removed.'
        });
        if (!ok) return;
        await db.deleteCategorySafely(catId);
        await refreshModel();
        showToast('Category deleted');
        renderApp();
        break;
      }
      case 'export-backup':
        await handleExportBackup();
        break;
      case 'clear-all-data': {
        const ok = await confirmAction({
          title: 'Clear all data?',
          message: 'This erases every transaction, person, payment, and custom category stored on this device. Export a backup first if needed.',
          confirmLabel: 'Erase everything'
        });
        if (!ok) return;
        await db.clearAllData();
        await refreshModel();
        showToast('All data cleared');
        navigate('home');
        break;
      }
    }
  });

  // Search inputs (live filter without re-rendering input itself)
  document.addEventListener('input', (e) => {
    if (e.target.id === 'history-search-input') {
      appState.historyFilters.query = e.target.value;
      renderHistoryListOnly();
    } else if (e.target.id === 'people-search-input') {
      appState.peopleSearch = e.target.value;
      renderPeopleListOnly();
    }
  });

  // Currency change in Settings
  document.addEventListener('change', async (e) => {
    if (e.target.id === 'settings-currency') {
      await db.saveSetting('currencySymbol', e.target.value);
      await refreshModel();
      showToast(`Currency updated to ${e.target.value}`);
      renderApp();
    } else if (e.target.id === 'restore-file-input') {
      await handleBackupFileSelected(e.target);
    }
  });

  // Add Transaction Type Pill Switcher
  mainEl.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-add-type]');
    if (!pill) return;
    const type = pill.dataset.addType;
    appState.addFormDraft.type = type;

    mainEl.querySelectorAll('[data-add-type]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.addType === type));
    });
    document.getElementById('add-tx-type').value = type;
    document.getElementById('add-tx-type-note').textContent = TYPE_NOTES[type];
    const personInput = document.getElementById('add-tx-person');
    personInput.required = type !== 'spend';
    personInput.placeholder = type === 'spend' ? 'e.g. Café Mocha or Harvest Bakery' : 'e.g. Priya Nair';
    document.getElementById('add-tx-due-group').hidden = type === 'spend';
  });

  // Add Transaction Form Submit
  mainEl.addEventListener('submit', async (e) => {
    if (e.target.id !== 'add-tx-form') return;
    e.preventDefault();
    const form = e.target;
    const banner = document.getElementById('add-tx-form-error');
    banner.hidden = true;

    if (!form.checkValidity()) {
      form.reportValidity();
      const firstInvalid = form.querySelector(':invalid');
      firstInvalid?.focus();
      return;
    }

    try {
      const type = form.elements.type.value;
      await db.saveTransaction({
        type,
        amount: form.elements.amount.value,
        placeName: form.elements.placeName.value,
        purpose: form.elements.purpose.value,
        categoryId: form.elements.categoryId.value || null,
        date: form.elements.date.value,
        dueDate: type === 'spend' ? null : form.elements.dueDate.value || null
      });
      await refreshModel();
      appState.addFormDraft = { type: 'spend', placeName: '', categoryId: '' };
      showToast('Transaction saved');
      navigate('home');
    } catch (err) {
      banner.textContent = err.message;
      banner.hidden = false;
    }
  });

  // Edit Transaction Dialog Interactions
  const editTxForm = document.getElementById('edit-tx-form');
  editTxForm.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-type]');
    if (!pill) return;
    setEditDialogType(pill.dataset.type);
  });

  editTxForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const banner = document.getElementById('edit-tx-form-error');
    banner.hidden = true;

    if (!editTxForm.checkValidity()) {
      const firstInvalid = editTxForm.querySelector(':invalid');
      firstInvalid?.focus();
      return;
    }

    try {
      const type = editTxForm.elements.type.value;
      const saved = await db.saveTransaction({
        id: editTxForm.elements.id.value,
        type,
        amount: editTxForm.elements.amount.value,
        placeName: editTxForm.elements.placeName.value,
        purpose: editTxForm.elements.purpose.value,
        categoryId: editTxForm.elements.categoryId.value || null,
        date: editTxForm.elements.date.value,
        dueDate: type === 'spend' ? null : editTxForm.elements.dueDate.value || null
      });
      await refreshModel();
      closeDialog('edit-tx-dialog');
      showToast('Transaction updated');
      if (appState.route.screen === 'tx-detail') {
        appState.route.params.txId = saved.id;
      }
      renderApp();
    } catch (err) {
      banner.textContent = err.message;
      banner.hidden = false;
    }
  });

  // Record Payment Dialog Interactions
  const payForm = document.getElementById('record-payment-form');
  document.getElementById('pay-person-select').addEventListener('change', (e) => {
    populatePaymentTransactions(e.target.value);
  });
  document.getElementById('pay-tx-select').addEventListener('change', () => {
    const personId = document.getElementById('pay-person-select').value;
    const txId = document.getElementById('pay-tx-select').value;
    const editingId = payForm.elements.id.value;
    const existingPay = editingId ? appState.model.payments.find((p) => p.id === editingId) : null;
    populatePaymentTransactions(personId, txId, existingPay);
  });
  document.getElementById('pay-full-btn').addEventListener('click', () => {
    const maxVal = document.getElementById('pay-amount').dataset.maxAllowed;
    if (maxVal) {
      payForm.elements.amount.value = maxVal;
    }
  });

  payForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const banner = document.getElementById('pay-form-error');
    banner.hidden = true;

    if (!payForm.checkValidity()) {
      const firstInvalid = payForm.querySelector(':invalid');
      firstInvalid?.focus();
      return;
    }

    try {
      await db.savePayment({
        id: payForm.elements.id.value || null,
        transactionId: payForm.elements.transactionId.value,
        amount: payForm.elements.amount.value,
        date: payForm.elements.date.value,
        notes: payForm.elements.notes.value
      });
      await refreshModel();
      closeDialog('record-payment-dialog');
      showToast('Payment saved');
      renderApp();
    } catch (err) {
      banner.textContent = err.message;
      banner.hidden = false;
    }
  });

  // Filter Dialog Interactions
  const filterForm = document.getElementById('filter-form');
  document.getElementById('filter-type-pills').addEventListener('click', (e) => {
    const pill = e.target.closest('[data-filter-type]');
    if (!pill) return;
    const selected = pill.dataset.filterType;
    document.querySelectorAll('#filter-type-pills .type-pill').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.filterType === selected));
    });
  });

  document.getElementById('filter-reset-btn').addEventListener('click', () => {
    appState.historyFilters = {
      query: appState.historyFilters.query,
      type: 'all',
      personId: 'all',
      categoryId: 'all',
      status: 'all',
      dateFrom: '',
      dateTo: ''
    };
    closeDialog('filter-dialog');
    renderHistoryScreen();
  });

  filterForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const activeTypeBtn = document.querySelector('#filter-type-pills .type-pill[aria-pressed="true"]');
    appState.historyFilters.type = activeTypeBtn ? activeTypeBtn.dataset.filterType : 'all';
    appState.historyFilters.personId = filterForm.elements.personId.value;
    appState.historyFilters.categoryId = filterForm.elements.categoryId.value;
    appState.historyFilters.status = filterForm.elements.status.value;
    appState.historyFilters.dateFrom = filterForm.elements.dateFrom.value;
    appState.historyFilters.dateTo = filterForm.elements.dateTo.value;
    closeDialog('filter-dialog');
    renderHistoryScreen();
  });

  // Person Form Submit
  const personForm = document.getElementById('person-form');
  personForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const banner = document.getElementById('person-form-error');
    banner.hidden = true;

    if (!personForm.checkValidity()) {
      personForm.elements.name.focus();
      return;
    }
    try {
      await db.savePerson({
        id: personForm.elements.id.value || null,
        name: personForm.elements.name.value,
        notes: personForm.elements.notes.value
      });
      await refreshModel();
      closeDialog('person-dialog');
      showToast('Person saved');
      renderApp();
    } catch (err) {
      banner.textContent = err.message;
      banner.hidden = false;
    }
  });

  // Category Dialog Swatches + Submit
  const catForm = document.getElementById('category-form');
  document.getElementById('category-color-grid').addEventListener('click', (e) => {
    const swatch = e.target.closest('[data-color]');
    if (!swatch) return;
    const color = swatch.dataset.color;
    catForm.elements.color.value = color;
    document.querySelectorAll('#category-color-grid .color-swatch').forEach((s) => {
      s.setAttribute('aria-checked', String(s.dataset.color === color));
    });
  });

  catForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const banner = document.getElementById('category-form-error');
    banner.hidden = true;
    if (!catForm.checkValidity()) {
      catForm.elements.name.focus();
      return;
    }
    try {
      await db.saveCategory({
        id: catForm.elements.id.value || null,
        name: catForm.elements.name.value,
        color: catForm.elements.color.value
      });
      await refreshModel();
      closeDialog('category-dialog');
      showToast('Category saved');
      renderApp();
    } catch (err) {
      banner.textContent = err.message;
      banner.hidden = false;
    }
  });

  // Restore Dialog Buttons
  document.getElementById('restore-cancel-btn').addEventListener('click', () => {
    appState.pendingRestorePayload = null;
    closeDialog('restore-dialog');
  });

  document.getElementById('restore-confirm-btn').addEventListener('click', async () => {
    if (!appState.pendingRestorePayload) return;
    try {
      await db.restoreBackupPayload(appState.pendingRestorePayload);
      appState.pendingRestorePayload = null;
      closeDialog('restore-dialog');
      await refreshModel();
      showToast('Backup restored successfully');
      navigate('home');
    } catch (err) {
      closeDialog('restore-dialog');
      showToast(err.message || 'Restore failed', true);
    }
  });
}

/* ==================== BACKUP & RESTORE HANDLERS ==================== */

async function handleExportBackup() {
  try {
    const payload = await db.exportBackup();
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `the-ledger-backup-${getTodayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup exported');
  } catch (err) {
    showToast(err.message || 'Failed to export backup', true);
  }
}

async function handleBackupFileSelected(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const info = db.validateBackupPayload(parsed);
    appState.pendingRestorePayload = parsed;

    const summary = document.getElementById('restore-summary');
    const datePart = info.exportedAt ? ` exported on ${new Date(info.exportedAt).toLocaleDateString()}` : '';
    summary.textContent =
      `Backup v${info.backupVersion}${datePart}: ${info.counts.transactions} transactions, ` +
      `${info.counts.people} people, ${info.counts.payments} payments, and ${info.counts.categories} categories. ` +
      `Restoring will replace all current data on this device.`;

    openDialog('restore-dialog');
  } catch (err) {
    appState.pendingRestorePayload = null;
    showToast(err.message || 'Invalid backup JSON file', true);
  }
}

/* ==================== SERVICE WORKER REGISTRATION ==================== */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./service-worker.js', { scope: './' });
      reg.addEventListener('updatefound', () => {
        const nextWorker = reg.installing;
        if (!nextWorker) return;
        nextWorker.addEventListener('statechange', () => {
          if (nextWorker.state === 'installed' && navigator.serviceWorker.controller) {
            showToast('App updated — reload for the latest version');
          }
        });
      });
    } catch {
      // Service worker registration requires HTTPS or localhost; ignore silently on file://
    }
  });
}

/* ==================== BOOTSTRAP ==================== */

async function init() {
  setupDialogs();
  setupAccessibleValidation();
  attachEventListeners();
  registerServiceWorker();

  try {
    await refreshModel();
    renderApp();
  } catch (err) {
    mainEl.innerHTML = `
      <div class="empty-state-box">
        <h2 class="empty-state-title">Storage unavailable</h2>
        <p class="empty-state-sub">${escapeHtml(err.message || 'Could not initialize IndexedDB.')}</p>
      </div>
    `;
  }
}

init();
