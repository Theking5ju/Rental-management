# Rental Property Manager

A multi-page local web application for managing rental properties (**2 Houses with 7+ rooms each** and **1 Apartment**), tracking monthly rent payments in **ZAR (R)**, toggling **Occupied / Vacant** rooms so vacant months never increase outstanding balances, and syncing payment notification emails from **`zvarivadzat@gmail.com`**.

## Quick Start

1. Double-click **`start-rental-manager.bat`** (or run `node server.js` in this folder).
2. Your browser will open **`http://localhost:3000`**.

## Pages Included

- **Dashboard (`index.html`)**: Portfolio totals, monthly collection rate, property overview cards, outstanding balances, and recent payments.
- **Properties & Rooms (`properties.html`)**: Overview of House 1, House 2, and Apartment 1 (plus ability to edit or add properties).
- **Property Detail (`property.html?id=...`)**: Room list with instant **Occupied / Vacant** toggle switches, monthly rent, unique reference codes (`SD01`..`SD07` for Snell Drive, `DN01`..`DN07` for Dunn Street, `APT01` for Apartment), and quick payment recording.
- **Room Ledger (`room.html?id=...`)**: Month-by-month occupancy & billing history, running outstanding balance, payment history, and copyable **Tenant Payment Instructions**.
- **Monthly Billing Sheet (`monthly.html`)**: Full sheet across all 3 properties for any chosen month, with per-month Occupied/Vacant switches and Print view.
- **Payments & Balances (`payments.html`)**: Searchable/filterable ledger of all manual and email-synced payments with CSV export.
- **Email Payment Sync (`email-sync.html`)**: Live Gmail sync for `zvarivadzat@gmail.com`, Unmatched Email assignment queue, raw email parser, and South African bank notification simulator.
- **Settings & Backup (`settings.html`)**: Gmail App Password setup, connection test, automatic sync interval, JSON backup download, and restore.

## Connecting Live Gmail (`zvarivadzat@gmail.com`)

1. Sign in to `zvarivadzat@gmail.com` at `https://myaccount.google.com`.
2. Go to **Security** and enable **2-Step Verification**.
3. Search for **App passwords**, create one named **Rental Manager**, and copy the 16-character code.
4. Open **Settings & Backup** in the website, paste the 16-character App Password, click **Save Settings**, and click **Test Gmail Connection**.
5. Click **Sync Gmail Inbox Now** on the **Email Payment Sync** page anytime (or turn on automatic syncing in Settings).

## Data Storage

All data is saved locally in `data/rental-db.json` with automatic rolling backups in `data/backups/`.
