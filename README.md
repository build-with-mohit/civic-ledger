# The Ledger

Personal, offline-first mobile Progressive Web App (PWA) for expense management and personal transaction tracking (`Spend`, `Give`, `Take`), stored 100% locally in your browser's IndexedDB (`TheLedgerDB`).

## Features
- **Only 3 Transaction Types**: `Spend` (monthly spending & categories), `Give` (money owed to you / To receive), `Take` (money you owe / To pay).
- **100% Local Storage**: Stored on-device in IndexedDB (`TheLedgerDB`) with zero cloud databases, zero analytics, and zero external requests.
- **Full Payment Tracking**: Record partial, full, or multiple payments against `Give` and `Take` entries, edit or delete payments, and automatically track `Pending`, `Partly Paid`, `Settled`, and `Overdue` status.
- **People Ledger**: Automatic person balance calculation (`Owes you` / `You owe` / `Settled up`), search, and per-person transaction history.
- **History & Filters**: Date-grouped transaction history with live search plus filters by Type, Person, Category, Status, and Date Range.
- **Categories & Settings**: Custom categories with color swatches, currency symbol preference, and local **JSON Backup & Restore** (`backupVersion: 1`).
- **Offline PWA**: Installable via Android Chrome over HTTPS and works offline after the first load.

## Deploying for Free on GitHub Pages

> **Privacy Note**: On the free GitHub plan, GitHub Pages repositories are usually **public**, meaning anyone can view the source code (`index.html`, `style.css`, `js/`, `manifest.json`, `service-worker.js`). **Never** upload your `.json` backup files or personal financial records to the repository—all your financial data stays strictly on your phone inside IndexedDB.

1. Create a new repository on GitHub (e.g., `the-ledger`).
2. Upload all files from this project folder (`index.html`, `style.css`, `manifest.json`, `service-worker.js`, `.nojekyll`, `js/`, `icons/`).
3. In your GitHub repository, go to **Settings → Pages**.
4. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, then click **Save**.
5. Wait 1–2 minutes for GitHub Pages to publish your HTTPS URL (e.g., `https://<your-username>.github.io/the-ledger/`).
6. Open that HTTPS URL in **Chrome on Android**, tap the **⋮ menu → Add to Home screen / Install app** to install **The Ledger**.
7. Open the installed app once while online, then turn on Airplane Mode / disable Wi-Fi & mobile data to verify it opens and works completely offline.
