# Existing OCTIS functionality baseline

Read this before changing a module. It records what the screens do today. A control listed here stays unless the client approves its removal in writing.

No keyboard shortcuts were found. No CSV or file export was found. Print exists only where this file names `window.print`.

Nothing in the pending client list has been added yet. "New functionality" below is the pending request, not a change already made. "Proposed behaviour change" is empty until the client approves one.

Shared shell, keep on every page: sidebar routes and labels, mobile menu, light/dark theme, profile link, role badge, sign out. Admin-only controls stay admin-only.

## Dashboard

- Inventory: gold and silver totals, receipts, payments, outstanding, pending invoices, purity stock, recent movements, purchases, sales, payments, bookings, exchanges, and refine. Each card or panel links to its module. Shortcuts: Purchases, Sales, Payments, Outstanding, Stock Master, Bookings, Debit Credit, Ledger.
- Workflow: open dashboard, read the figure, follow the link into the register already filtered by the dashboard date where the link carries a date.
- Preserve: every shortcut and recent-activity link. Gold uses `#8A6230` when the metal code is `GOLD`.
- Shop cash, shop bank, and their total are separate cards. They are not party outstanding.
- Proposed behaviour change: none.
- Verify: every shortcut still opens the same route, and gold/silver figures still come from stock movements.

## Party Master (`/counterparties`)

- Inventory: search by name, serial, or phone. Select a party from the list. Admin actions: New, Save, Update, Delete. Sections: identity (individual/organisation, customer/supplier/both, name parts, alias, serial assigned when blank), contact (two phones, reference, Verify Contact), address (state, district, taluka, village, PIN, email), personal (PAN, Aadhaar, GSTIN, occupation, dates, reference by, communication), financial (credit limit, opening date, opening debit, opening credit, bank name, IFSC, account, branch), extra (VIP, event, udhari). Ledger, Capture Photo, and Capture Thumb buttons. PAN, GSTIN, and IFSC are uppercased as typed.
- Workflow: search, select, edit, save. Verify Contact checks the number already on the form. Photo and thumb show a notice because no camera or scanner is connected. They must remain visible.
- Preserve: every field, the blank-serial default, and the three extra buttons.
- New, not built: using reference person on a report. Opening debit and credit are stored and are not posted into outstanding.
- Proposed behaviour change: none.
- Verify: a staff user still cannot save or delete. An admin still can. Photo and thumb still explain that nothing was stored.

## Purchase (`/purchases`)

- Inventory: search invoice or supplier. Filters: All/Draft/Posted/Cancelled, all metals. Summary cards: amount, weight, cash count, bank count, link to Pending Invoices. Table: date, invoice, supplier, metal and purity, weight, rate, total, payment label, invoice flag, status. Row actions: view, mark or clear pending (bank mode only), Fix Rate (unfixed and not cancelled), Post (draft), Cancel (admin, posted). New Purchase form: supplier, contact, metal, purity, weight, fixed or unfixed rate, payment mode, notes. Fix Rate modal. Cancel asks for a reason.
- Workflow: save a draft, post it to stock, or cancel a posted invoice. Payment mode on the invoice does not post money.
- Preserve: draft then post, unfixed then fix, pending-invoice flag, cash and bank summary cards, and the pending-invoices link.
- New, not built: none on this screen beyond keeping the current invoice.
- Proposed behaviour change: none.
- Verify: a draft still does not move stock. Post and cancel still do. Staff still cannot cancel.

## Sell (`/sales`)

- Inventory: same register pattern as Purchase, plus a Making column. New Sale supports more than one line, stored making charge, booking rate stored beside the selling rate, fixed or unfixed, payment mode, notes. Line table shows a discount column that is explicitly not stored. Booking picker can open `/sales` with party, weight, and rate filled from a rate block, then mark that block fulfilled after the sale exists. Links to Making Changes and Pending Invoices. Actions match Purchase: view, pending, Fix Rate, Post, Cancel.
- Workflow: create draft or post, optionally from a booking. Making is stored and is not part of the invoice total (`weight × rate` in `prepareLines`).
- Preserve: multi-line entry, making display, booking prefill, fulfill-after-save, unfixed fix, pending flag, and the two report links. Keep the discount placeholder until a real discount is approved. Do not remove it and do not start calculating it without approval.
- New, not built: origin, discount that changes the total, previous/current/resulting outstanding, and a receipt posted from the sale.
- Proposed behaviour change: none.
- Verify: posting still writes one sale movement. Making still does not change `totalAmount` until the client approves a formula.

## Payment / Receipt (`/payments`)

- Inventory: totals for received, paid, and count. Tabs: All, Receipts, Payments, and All/Posted/Cancelled. Date from and to. Mode filter: cash, bank transfer, UPI, cheque, RTGS/NEFT, other. Search payment number, party, or reference. Buttons: Receive Money, Pay Money, Drawer Closing. Table: number and date, type, party, mode and reference, linked invoice, amount, status. Actions: party ledger, print slip, reverse (admin). Create form: party, amount, mode, reference, optional linked purchase or sale, cash denomination count when mode is cash, notes. Reverse asks for a reason.
- Workflow: post a receipt or a payment for any amount. Cash mode requires the denomination sheet to match. Reverse marks the row cancelled.
- Preserve: both create buttons, denomination match, optional invoice link, print, and the jump to Drawer Closing.
- New, not built: separate bank-account balances.
- Proposed behaviour change: none.
- Verify: a receipt smaller than an invoice still posts. Cash still refuses a denomination total that does not match. Staff still cannot reverse.

## Outstanding (`/outstanding`)

- Inventory: date from and to, search party or contact, Apply, View all, Print. One row per party with cash and metal figures from `listOutstandingMaster`.
- Workflow: filter by date, search, print the current list.
- Preserve: View all clears the filter. Print uses the browser print of this page. A positive party figure is Debit (party owes the business, BAKI). A negative figure is Credit (business owes the party, JAMA). Opening debit and credit are included. Shop cash and bank are separate cards.
- Proposed behaviour change: none.
- Verify: the printed list matches the rows on screen. Exchange and refine still do not change the row.

## Stock Master (`/stock`) and Stock Wise Inventory (`/stock-inventory`)

- Inventory: both use `StockClient`. Cards for gold, silver, inventory value, and bucket count. Search metal or purity. Metal filter. Formula line: Available = Opening + Purchased − Sold + Exchange in − Exchange out + Adjustment in − Adjustment out. Columns for each of those buckets. Row action: view the bucket ledger. Stock Master, admin only: Set Opening Stock, including from a bucket that has none. Inventory hides opening-stock editing and says opening is set on Stock Master.
- Workflow: find a bucket, open its movements, set opening once on Stock Master. Later quantity changes go to Adjustments.
- Preserve: both routes, the shared columns, and the inventory page's refusal to edit opening stock.
- New, not built: none.
- Proposed behaviour change: none.
- Verify: the same bucket shows the same available weight on both pages.

## Exchange (`/exchanges`)

- Inventory: list with Open, post, cancel, and delete. Form: party, dates, mode, ledger action stored as typed, item gross weight, touch, point, actual touch, fine weight, rates, discounts, charges, making type stored as typed. Item Edit and Remove. Buttons: Save, Save & Post. Purchase and Sell modes are labelled on the form. Cancel and delete ask for a reason.
- Workflow: enter items, save a draft, or save and post. Post moves gross grams only for purchase and sell modes. Exchange mode posts no stock. Figures are stored as entered and are not calculated.
- Preserve: draft, post, cancel, delete, item edit and remove, and the "stored as entered" fields.
- New, not built: derived fine weight, metal value, and party outstanding from the voucher.
- Proposed behaviour change: none.
- Verify: exchange mode still writes no stock movement. Purchase and sell modes still move gross grams.

## Refine (`/refines`)

- Inventory: date from and to, search party, item, or voucher, clear filters, new entry, Open, Close, Save. Fields for input and output weight and fine, touch, actual touch, actual fine, and optional loss. Loss placeholder: enter only if known.
- Workflow: record the voucher. Saving does not move stock.
- Preserve: optional loss left blank, date filter, and clear.
- New, not built: refining charge, stock movement, and a profit-and-loss transfer with history.
- Proposed behaviour change: none.
- Verify: save still creates no stock movement and no payment.

## Bookings (`/rate-blocks`)

- Inventory: status tabs All, Active, Fulfilled, Expired, Cancelled. Search party or block number. Book Rate. Cards for locked value and advance held, with the note that advance posts no payment. Table: block, party, metal, weight, locked rate, total, advance, expiry, status. Actions: create a sale at the locked rate, cancel the booking.
- Workflow: book a rate, later open a sale with weight and rate filled in. Fulfilment happens from the sale after that sale exists. The booking does not create the sale by itself.
- Preserve: the five status tabs, the advance note, and the sale handoff.
- New, not built: remaining quantity and a purchase booking.
- Proposed behaviour change: none.
- Verify: creating a block still does not create a sale, a payment, or a stock row.

## Dual Settlement (`/settlements`)

- Inventory: search by settlement number, party, or reference. Status All, Posted, Cancelled. Party filter. New settlement: metal grams and direction, cash amount, reference, notes. Cancel with a reason. History list.
- Workflow: one save posts a payment when cash is above zero and an adjustment movement when metal is above zero. Cancel reverses both.
- Preserve: combined metal and cash on one form, and the history row.
- New, not built: a separate Square Off screen. Do not add one unless the client says Dual Settlement is not enough.
- Proposed behaviour change: none.
- Verify: cancel still cancels the linked payment and reverses the stock movement.

## Drawer Closing (`/cash-closing`)

- Inventory: expected cash from the previous physical balance plus posted cash receipts minus posted cash payments. Denomination sheet for notes and coins. Variance status. Note. History of closings.
- Workflow: count the drawer, save the closing. The next opening reads the last physical balance.
- Preserve: the denomination sheet and the variance label.
- New, not built: a bank closing.
- Proposed behaviour change: none.
- Verify: a bank-mode payment still does not change the expected cash.

## Debit Credit (`/reports/debit-credit`)

- Inventory: same outstanding source as Outstanding Master, with debit, credit, and balance columns. Date range and search. Print.
- Workflow: filter, read, print.
- Preserve: print and the shared balance with Outstanding.
- New, not built: none.
- Proposed behaviour change: none.
- Verify: a party balance still matches Outstanding for the same dates.

## Making Changes (`/reports/making-changes`)

- Inventory: date, metal, purity, and search filters. A row appears when a party's stored making charge differs from their previous sale of the same metal and purity.
- Workflow: filter the change list. It does not price making.
- Preserve: the change comparison. Do not replace it with a different report.
- New, not built: a full item-wise making history and the three client formulas. Those formulas are not to be assumed.
- Proposed behaviour change: none.
- Verify: an unchanged making charge still does not appear.

## Reports directory (`/reports`)

- Inventory: summary cards and these reports: Purchase Register, Pending Invoices, Sales Register, Making Changes, Current Stock, Supplier-wise Purchase, Buyer-wise Sales, Purchase vs Sales, Bullion Profit (admin only), Debit Credit, Transaction History. Staff see Profit as restricted.
- Preserve: every report card and the admin lock on profit.
- New, not built: Repeat Customer Report.
- Proposed behaviour change: none.
- Verify: a staff user still cannot open profit. Every other card still opens.

## Also keep, even though they were not in the pending list

- Rates Desk (`/rates`): buy and sell rate entry, margin, landed-cost display, edit an existing rate.
- Coins & Bars (`/denominations`): Breakdown and Budget Taker, live rate board, catalogue search, metal and type filters, admin add and edit of a denomination and its premium.
- Adjustments (`/adjustments`): search, create an increase or decrease with reason, admin cancel with reason. This is the path for stock corrections after opening stock.
- Transactions (`/transactions`): search reference, invoice, or user, and inspect a movement.
- Masters (`/masters`): metal and purity tabs, search, admin create, edit, and sort order.
- Profile (`/profile`): the signed-in user.

## Permissions that stay

| Action | Who |
| --- | --- |
| Purchase and sale create, post, fix rate, pending flag | Signed-in user |
| Purchase and sale cancel | Admin |
| Payment create | Signed-in user |
| Payment reverse | Admin |
| Party create, update, delete | Admin |
| Opening stock and stock adjustment writes | Admin |
| Settlement cancel | Admin |
| Metal, purity, and denomination writes | Admin |
| Profit report | Admin |

## Acceptance

A module is not complete while any row above is missing, hidden, or reached by a longer path than it is today. Compare this list with the updated screen before finishing.
