/**
 * Reusable UI Helpers, SVG Icons, Dialog Management & Accessible Form Sync
 */
import { formatMoney, getTypeLabel } from './finance.js';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const ICONS = {
  homeOutline: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z"/></svg>`,
  homeActive: `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5L2.5 10.4A1 1 0 0 0 3 12h1v8.5A1.5 1.5 0 0 0 5.5 22H9.5v-6h5v6h4a1.5 1.5 0 0 0 1.5-1.5V12h1a1 1 0 0 0 .5-1.6L12 2.5z"/></svg>`,

  historyOutline: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>`,
  historyActive: `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 8.5h10M7 12h10M7 15.5h7" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/></svg>`,

  peopleOutline: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  peopleActive: `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="7.5" r="3.5"/><path d="M2 20a6.5 6.5 0 0 1 13 0v1H2v-1z"/><circle cx="16.8" cy="8.5" r="2.7"/><path d="M16 14.2c3.2.5 5.5 2.7 5.5 5.8v1H16.5v-1.2c0-2.1-.6-4-1.5-5.4.3-.1.6-.2 1-.2z"/></svg>`,

  addOutline: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`,
  addActive: `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="10"/><path d="M12 8v8M8 12h8" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/></svg>`,

  profile: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="9.5" r="3"/><path d="M6.8 18.7a6.5 6.5 0 0 1 10.4 0"/></svg>`,
  filter: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 4 21 4 14 12.5 14 19 10 21 10 12.5 3 4"/></svg>`,
  chevronLeft: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>`,
  warning: `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2L1 21h22L12 2zm1 15h-2v-2h2v2zm0-4h-2V9h2v4z"/></svg>`,
  card: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>`,
  edit: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  trash: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`
};

export function renderTransactionRowHtml(tx, currencySymbol, options = {}) {
  const typeClass = tx.type; // 'spend' | 'give' | 'take'
  const typeLabel = getTypeLabel(tx.type);

  const metaParts = [];
  if (tx.type === 'spend' && tx.category) {
    metaParts.push(tx.category.name);
  }
  metaParts.push(tx.status);
  if (tx.purpose) {
    metaParts.push(tx.purpose);
  }
  const metaText = metaParts.map((p) => `· ${escapeHtml(p)}`).join(' ');

  let amountText = '';
  let subLabel = '';
  if (tx.type === 'spend') {
    amountText = `-${formatMoney(tx.amount, currencySymbol)}`;
  } else if (tx.type === 'give') {
    amountText = formatMoney(tx.remainingAmount, currencySymbol);
    subLabel = 'left';
  } else {
    amountText = formatMoney(tx.remainingAmount, currencySymbol);
    subLabel = 'to pay';
  }

  const overdueHtml = tx.isOverdue
    ? `<div class="overdue-badge">${ICONS.warning}<span>Overdue · ${tx.overdueDays} ${tx.overdueDays === 1 ? 'day' : 'days'}</span></div>`
    : '';

  const backOrigin = options.backOrigin || '';

  return `
    <button type="button" class="tx-row" data-action="open-tx" data-tx-id="${escapeHtml(tx.id)}" data-back="${escapeHtml(backOrigin)}">
      <span class="tx-bar ${typeClass}" aria-hidden="true"></span>
      <span class="tx-mid">
        <span class="tx-name" style="display:block">${escapeHtml(tx.displayName)}</span>
        <span class="tx-meta-line">
          <span class="type-badge ${typeClass}">${typeLabel}</span>
          <span class="tx-meta-text">${metaText}</span>
        </span>
        ${overdueHtml}
      </span>
      <span class="tx-right">
        <span class="tx-amount ${typeClass}">${amountText}</span>
        ${subLabel ? `<span class="tx-amount-sub">${subLabel}</span>` : ''}
      </span>
    </button>
  `;
}

export function showToast(message, isError = false) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  container.innerHTML = '';
  const el = document.createElement('div');
  el.className = `toast${isError ? ' error' : ''}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 2400);
}

export function openDialog(id) {
  const dialog = document.getElementById(id);
  if (!dialog) return;
  if (!dialog.open) {
    dialog.showModal();
  }
}

export function closeDialog(id) {
  const dialog = document.getElementById(id);
  if (dialog && dialog.open) {
    dialog.close();
  }
}

export function setupDialogs() {
  // Close buttons inside dialogs
  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeDialog(btn.getAttribute('data-close-dialog'));
    });
  });

  // Reset returnValue on close per modern-web-guidance
  document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.addEventListener('close', () => {
      dialog.returnValue = '';
    });
  });

  // Fallback light-dismiss when browser lacks HTMLDialogElement.prototype.closedBy
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, dialog)) dialog.close();
      });
    });
  }
}

/**
 * Syncs aria-invalid and aria-describedby error references with :user-invalid
 * (plus JS fallback for browsers without :user-invalid).
 */
export function setupAccessibleValidation() {
  const supportsUserInvalid = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('selector(:user-invalid)');
  const dirtyState = new WeakMap();

  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const syncControl = (el) => {
    if (!el || !el.matches || !el.matches('input, select')) return;
    let invalid = false;
    if (supportsUserInvalid) {
      invalid = el.matches(':user-invalid');
    } else {
      const state = dirtyState.get(el);
      invalid = Boolean(state && state.hasBlurred && !el.validity.valid);
      el.classList.toggle('user-invalid-fallback', invalid);
    }
    el.setAttribute('aria-invalid', invalid ? 'true' : 'false');
    linkError(el, invalid);
  };

  document.addEventListener('blur', (e) => {
    const el = e.target;
    if (!el.matches?.('input, select')) return;
    const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
    state.hasBlurred = true;
    dirtyState.set(el, state);
    syncControl(el);
  }, true);

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.matches?.('input, select')) return;
    const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
    state.hasInteracted = true;
    dirtyState.set(el, state);
    syncControl(el);
  });

  document.addEventListener('invalid', (e) => {
    const el = e.target;
    dirtyState.set(el, { hasInteracted: true, hasBlurred: true });
    syncControl(el);
  }, true);

  document.addEventListener('reset', (e) => {
    const form = e.target;
    if (!form?.elements) return;
    setTimeout(() => {
      for (const el of form.elements) {
        dirtyState.delete(el);
        el.classList?.remove('user-invalid-fallback');
        if (el.matches?.('input, select')) {
          el.setAttribute('aria-invalid', 'false');
          linkError(el, false);
        }
      }
    });
  }, true);
}

export function confirmAction({ title, message, confirmLabel = 'Delete', danger = true }) {
  return new Promise((resolve) => {
    const dialog = document.getElementById('confirm-dialog');
    const titleEl = document.getElementById('confirm-title');
    const msgEl = document.getElementById('confirm-message');
    const okBtn = document.getElementById('confirm-ok-btn');
    const cancelBtn = document.getElementById('confirm-cancel-btn');

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = confirmLabel;
    okBtn.className = danger ? 'btn btn-danger-solid' : 'btn btn-primary';

    const cleanup = (result) => {
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      dialog.removeEventListener('cancel', onCancel);
      if (dialog.open) dialog.close();
      resolve(result);
    };

    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    dialog.addEventListener('cancel', onCancel);
    dialog.showModal();
  });
}
