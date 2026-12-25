# Existing OCTIS functionality baseline

Read this before changing a module. It records what the screens do today. A control listed here stays unless the client approves its removal in writing.

No keyboard shortcuts were found. No CSV or file export was found. Print exists only where this file names `window.print`.

Nothing in the pending client list has been added yet. "New functionality" below is the pending request, not a change already made. "Proposed behaviour change" is empty until the client approves one.

Shared shell: original Bullion sidebar (flat dark brown, MENU list, brand + user pills). Footer: compact Settings + Sign out icons. Cream main content. Gold Shop–style icon/chip tabs stay on Settings and Reports. No light/dark theme toggle. Admin-only controls stay admin-only.

Settings page uses icon tabs for Masters, Rates Desk, Bank Accounts, and Coins & Bars (`?tab=`). Routes `/masters`, `/rates`, `/bank-accounts`, and `/denominations` stay reachable with the same labels via those tabs and direct URLs; they are not separate sidebar items.

Shared date filter (Gold Shop calendar): `PeriodFilter` / `DateRangeCalendarPicker` in `src/frontend/components/ui/` with `useUrlDateRange` (`dateFrom` / `dateTo` / `period` query params). Reuse on Dashboard, Reports, and any register that needs a date window. Pills: Today, This month, Date range (click-click calendar, Clear, 6 months).

## Dashboard

- Inventory: Gold Shop–style cream/gold metric cards, shortcuts, panels, and Get balance. Gold and silver totals, receipts, payments, outstanding, pending invoices, purity stock, recent movements, purchases, sales, payments, bookings, exchanges, and refine. Each card or panel links to its module. Shortcuts: Purchases, Sales, Payments, Outstanding, Stock Master, Bookings, Ledger.
- Workflow: open dashboard, read the figure, follow the link into the register already filtered by the dashboard date where the link carries a date.
- Preserve: every shortcut and recent-activity link. Gold uses `#8A6230` when the metal code is `GOLD`.
- Shop cash, shop bank, and their total are separate cards. They are not party outstanding.
- Proposed behaviour change: none.
- Verify: every shortcut still opens the same route, and gold/silver figures still come from stock movements.

## Customers (`/customers`) and Parties (`/parties`) — same counterparty table

- Inventory: **Customers** lists `CUSTOMER` only; **Parties** lists vendors/owners/partners (`SUPPLIER`). Combined directory remains at `/counterparties` (Active/Deleted, All / Customers / Vendors). Admin: Add Customer / Add Vendor. Customer form: name*, mobile*, email, city, address, Aadhaar, PAN, DOB, anniversary, opening debit/credit/date, notes. Party form: name*, Individual/Organisation*, **Party role** (Vendor / Owner / Partner), mobile, email, supplier code/WhatsApp/tags, tax/address/bank, opening debit/credit/date, notes. Soft delete/restore. Serial `P-00001`. Detail pages `/customers/[id]` and `/parties/[id]`: ledger, outstanding tiles, Collect due / Pay vendor → Payments, admin Fix opening balance.
- Workflow: create on the matching module; open name for ledger; Owner/Partner used on Capital In / Drawing. Purchase pickers exclude Owner/Partner.
- Preserve: `/counterparties` still works; Individual/Organisation kind chips; no loyalty/schemes.
- Verify: Add Customer → CUSTOMER; Add Vendor → SUPPLIER with role; purchase, sale, and exchange pick any customer or party from one combined search. Purchase and sale pickers still exclude Owner/Partner.

## Parties (`/counterparties`) — combined directory (kept)

- Inventory: same as before plus links into the split modules via sidebar Customers / Parties.
- Preserve: Active/Deleted, filters, add/edit/delete controls.

## Purchase (`/purchases`)

- Inventory: Gold Shop–style KPI tiles (Items, Total inward wt, Total value, Avg value/g, Cash/Bank with Pending invoices link), filter card (search, status, metal), cream/gold register table. Cash/Bank is posted money only; a pending bill does not add its total. Summary still covers amount, weight, cash count, bank count. Table: date, invoice, vendor, metal and purity, weight, rate, total, payment label, invoice flag, ledger (DRAFT/POSTED/CANCELLED), fulfillment status. Fulfillment statuses: Open; Paid · undelivered; Delivered · unpaid; Complete — editable from the register and edit modal. Row actions: edit (opens full edit), mark or clear pending (bank mode only), Fix Rate (unfixed and not cancelled; once fixed rate cannot change), Post (draft), Cancel (admin, posted). Clicking a row opens full edit. New Purchase modal: combined Customer / Party search (same picker as Exchange; name, mobile, alias; Add customer / Add party), item name list with + Add and a trash button on each saved name, metal, purity, weight, making, discount (₹), GST % + GST ₹ (auto-calc with override), fixed/unfixed rate toggle, bill breakup (metal / making / discount / taxable / GST / grand), Cash+Bank settlement, notes; outstanding cards sit below the total. Fix Rate modal. Cancel asks for a reason.
- Workflow: save a draft, post it to stock (marks delivery received), or cancel a posted invoice. Bill = metal + making − discount + GST. Payment mode on the invoice does not post money — real money is `/payments`. Mark paid requires a linked posted Payment. Cancel (admin) reverses stock only if vault still has the weight, and cancels linked Payments (with bank ledger reverse). Full edit: draft metal/purity/weight editable by staff; posted single-line metal/purity/weight editable by admin (reverses then re-posts vault stock so registers and reports match). Admin edit of a posted purchase that already has cash, bank, credit, or write-off loads those recorded amounts. Saving rewrites the payment rows, cash, bank, party ledger, and Balance due to the edited amounts. Clearing cash and bank sets Pending. A remaining amount sets Partial. Staff still add a further installment on the empty cash and bank fields. Fixed rate/g stays locked after fix.
- Preserve: draft then post, unfixed then fix (immutable after fix), pending-invoice flag, cash and bank summary cards, and the pending-invoices link.
- New, not built: none on this screen beyond keeping the current invoice.
- Proposed behaviour change: none.
- Verify: a draft still does not move stock. Post and cancel still do. Staff still cannot cancel. Admin can correct posted purity; stock and reports follow. Discount and GST change `totalAmount`.

## Sell (`/sales`)

- Inventory: Gold Shop–style register matching Purchase (KPI tiles, compact filters, cream/gold table). Plus Making column. Outward weight counts posted sales. Cash/Bank is posted money only; a pending bill does not add its total. Register columns: date, invoice, customer, metal, weight, rate/g, making, total, pay (Cash/Bank · Pending), ledger (Draft/Posted/Cancelled), fulfillment status, actions. Fulfillment statuses match Purchase: Open; Paid · undelivered; Delivered · unpaid; Complete — editable from the register and detail modal. Posting sets deliveryDone (stock out). Pending invoice flag shows on Pay (bank only). New Sale: combined Customer / Party search (same picker as Exchange; name, mobile, alias; Add customer / Add party — no buyer name/phone fields), metal/purity (defaults from metal), item name list with + Add and a trash button on each saved name, Qty, multi-line, making/premium, other charges, discount, GST % + GST ₹ (auto-calc with override), booking rate beside selling rate, fixed or unfixed, bill breakup panel, Cash+Bank settlement, notes. Line totals and invoice grand total use Metal Amount (weight × rate) + making + other − discount + GST. Booking picker can open `/sales` with party, weight, and rate filled from a rate block, then mark that block fulfilled after the sale exists. Links to Making Changes and Pending Invoices. Actions match Purchase: edit/view (pencil), Pend/Clear (bank), Fix, Post, Cancel (admin).
- Workflow: create draft or post, optionally from a booking. Bill formula: Metal = weight × rate; Subtotal = metal + making + other − discount; Grand = subtotal + GST; Outstanding = grand − payments. Making covers assay, casting, minting, or product premium when agreed. Cash+Bank on the form posts receipts; payment status follows amounts. Cancel (admin) reverses stock and cancels linked Payments (with bank ledger reverse). Full edit: draft metal/purity/weight by staff; posted single-line metal/purity/weight by admin (stock reverse→repost). Admin edit of a posted sale that already has cash, bank, credit, or write-off loads those recorded amounts. Saving rewrites the receipt rows, cash, bank, customer ledger, and Balance due to the edited amounts. Clearing cash and bank sets Pending. A remaining amount sets Partial. Staff still add a further installment on the empty cash and bank fields. Multi-item metal lines stay locked after create. Fixed rate/g stays locked after fix.
- Preserve: multi-line entry, Qty, making in the total, booking prefill, fulfill-after-save, unfixed fix, pending flag, fulfillment statuses, and the two report links.
- Print stays on the Print action. Saving a bill does not open the print dialog.
- Proposed behaviour change: none.
- Verify: posting still writes one sale movement per line. Admin purity correction on posted single-line updates vault and reports. Making, other charges, discount, and GST change `totalAmount`.

## Payment / Receipt (`/payments`)

- Inventory: totals for received, paid, and count. Tabs: All, Receipts, Payments, and All/Posted/Cancelled. Date from and to. Mode filter: cash, bank transfer, UPI, RTGS/NEFT, other. Search payment number, party, or reference. Buttons: Receive Money, Pay Money, **Shop Expense**, **Capital In**, **Drawing**, Drawer Closing. Table: number and date, type, party, mode and reference, linked invoice, amount, status. Actions: party ledger, print slip, reverse (admin). Party voucher: party, amount, mode, reference, optional linked purchase or sale, cash denominations when cash, notes. Shop Expense: GS categories, no party, `PAYMENT_MADE`, cash/bank legs. Capital In / Drawing: Owner/Partner party, received / paid out. Reverse asks for a reason.
- Workflow: post receipt/payment/expense/capital. Cash denominations must match. Bank modes write `BankLedger`. Invoice link only on party vouchers. Expense shows in cash/bank ledgers.
- Preserve: Receive/Pay, denomination match, optional invoice link on party vouchers, print, Drawer Closing.
- Verify: expense posts without counterparty; capital requires Owner/Partner; staff cannot reverse.

## Ledger openings + capital

- Cash ledger (`/reports/cash-ledger`): always shows OPENING row; admin Fix cash opening. Capital introduction / drawing / shop expense label in description when posted as cash.
- Bank ledger (`/reports/bank-ledger`): always shows OPENING row (from each bank account opening); admin Fix bank opening on the ledger. Same capital/expense labels when bank mode.
- Customer/Party detail ledgers: OPENING line + Fix opening; Capital Introduction / Drawing typed lines; Owner/Partner get Capital / Drawing shortcut.
- Outstanding / Debit-Credit: include party opening debit/credit; capital/drawing labelled on cash lines.
- Metal ledger opening remains Stock Master opening stock (grams), not rupee capital.

## Outstanding (`/outstanding`)

- Inventory: date from and to, search party or contact, Apply, View all, Print. One row per party with cash and metal figures from `listOutstandingMaster`.
- Workflow: filter by date, search, print the current list.
- Preserve: View all clears the filter. Print uses the browser print of this page. A positive party figure is Debit (party owes the business, BAKI). A negative figure is Credit (business owes the party, JAMA). Opening debit and credit are included. Shop cash and bank are separate cards.
- Proposed behaviour change: none.
- Verify: the printed list matches the rows on screen. Exchange and refine still do not change the row.

## Stock Master (`/stock`) and Stock Wise Inventory (`/stock-inventory`)

- Stock Wise Inventory is not in the sidebar; route `/stock-inventory` may still exist. Stock Master stays in the menu.
- Inventory: both use `StockClient`. Cards for gold, silver, inventory value, and bucket count. Search metal or purity. Metal filter. Formula line: Available = Opening + Purchased − Sold + Exchange in − Exchange out + Refine in − Refine out + Adjustment in − Adjustment out. Columns for each of those buckets. Row action: view the bucket ledger. Stock Master, admin only: Set Opening Stock, including from a bucket that has none; Edit and Delete on a bucket that already has opening. Inventory hides opening-stock editing and says opening is set on Stock Master.
- Workflow: find a bucket, open its movements, set, edit, or delete opening on Stock Master. Later quantity changes can also go to Adjustments.
- Preserve: both routes, the shared columns, and the inventory page's refusal to edit opening stock.
- New, not built: none.
- Proposed behaviour change: none.
- Verify: the same bucket shows the same available weight on both pages.

## Exchange (`/exchanges`)

- Inventory: Gold Shop–style register matching Purchase/Sales (KPI tiles, compact filters, cream/gold table). Register columns match Sale/Purchase: Date, Voucher, Party, Metal (+ Exchange/Purchase/Sell tag), Wt, Rate/g, Making, Total, Mode (Cash/Bank), Payment, Delivery (Pending/Delivered on post), Ledger, icon Actions (print / open / post / cancel). Transaction UI is a full-page workspace (not a scrolling modal): compact header (date, voucher), then party balance tiles above the body (Gold, Metal/silver, Cash receivable, Bank payable — filled on customer/vendor select), left ~60% metal toggle + party + incoming items (name list with + Add and a trash button on each saved name, item count beside the name, metal, gross, actual purity %, actual fine, point, purity %, fine — metal only; no item rate). Tab on Item name opens the saved item-name list.. An item can be added with gross weight while purity is still empty. Edit opens that item and the empty purity field can be typed; Update item saves the change. After Add item, the next gross weight field stays empty and editable. Posting still needs purity or fine on every item. + outgoing Ex. fine, then a separate Charges block (making / wastage / additional ₹ + GST % / GST ₹ — not part of received metal; folded into settlement due with bill breakup), right ~40% mode / exchange target / automatic settlement with Sale/Purchase-style Cash + Bank boxes (partial OK; bank account when bank &gt; 0), fixed footer Cancel · Save Draft · Post Exchange (posted: Save payment for further installments). No catalogue purity dropdown on items and no header purity beside Gold/Silver; stock still posts to the metal default purity bucket. No contact field on the form (contact still filled from party master on select). Balance tiles: Gold + Metal grams, Cash = customer receivable, Bank = supplier payable (Receivable / Payable / Settled). Settlement panel shows only the relevant Purchase or Sell fields for the gap. No stock preview panel on the form. Actual purity is entered by the user. Actual fine auto-fills as gross × actual purity ÷ 100. Purity auto-fills as Actual purity + Point (point may be negative). Fine auto-fills as gross × purity ÷ 100 and can be overridden; stock and settlement use Fine. Gap logic on Exchange: items fine &lt; Ex. Fine → Sell panel (shortfall); items fine &gt; Ex. Fine → Purchase panel (excess); equal → metal swap only. Purchase/Sell modes keep their own cash panels. Cancel and delete ask for a reason.
- Workflow: enter assayed items → set Ex. Fine Weight on Exchange → rate fills receipt for the gap (making + wastage + additional ₹ fold into due; GST % / ₹ adds onto settlement) → Cash/Bank installment (partial OK) → Save Draft / Post Exchange. Gap on Exchange mode only: items fine &lt; Ex. fine → Sell settlement; items fine &gt; Ex. fine → Purchase settlement; equal metal → Sell opens only when charges &gt; 0. Post: Purchase receives item fine; Sell issues item fine; Exchange receives item fine and issues Ex. Fine Weight; cash/bank legs post as Payment rows (reference `EX-{id}`, BankLedger when bank). Open a posted voucher to add another installment. Admin edit of a posted exchange that already has cash, bank, credit, or write-off loads those recorded amounts. Saving rewrites the payment rows, cash, bank, party ledger, and Balance due to the edited amounts. Clearing cash and bank sets Pending. A remaining amount sets Partial. Staff still add a further installment with Save payment. Party is required when due or installment &gt; 0. Cancel reverses stock and cancels those Payments (with bank ledger reverse). Posted vouchers: staff payment-only; admin can Save Changes on metal/items/Ex. fine (stock reverse→repost) so reports stay aligned.
- Preserve: draft, post, cancel, delete, item edit/remove, three modes, party Gold/Metal/Cash/Bank tiles on select, gap Sell/Purchase under Exchange, voucher-level making/wastage/additional charges (outside Incoming items), Cash+Bank partial pay like Sale/Purchase.
- New, not built: party metal dual balance updated from Exchange (dual balance still Sale/Purchase/Settlement).
- Proposed behaviour change: none.
- Verify: shortfall opens Sell; excess opens Purchase; equal with charges opens Sell for charges; post moves fine grams as above; partial cash/bank leaves Pending/Partial until paid. Equal EXCHANGE stock check nets same-bucket receipts against Ex. fine issue (vault only needs the shortfall gap).

## Refine (`/refines`)

- Inventory: date from/to, search, View all, New Refine, Open, Post (draft). Compact cream/gold form. Metal Gold/Silver autofills available **unrefined** stock from posted Exchange items (modes Purchase/Exchange) not yet reserved/consumed. Fields: Item code/name, Out Wt, Out Fine, Touch, A. Fine, A. Touch (weighted), In Fine (primary entry), Output purity (default 24K / 999), optional loss/charge. Profit/Loss = In Fine − Out Fine (green/red). Recovery Diff = In Fine − A. Fine. Status DRAFT / POSTED / CANCELLED.
- Workflow: Save Draft reserves source lots (no stock). Save & Post: `REFINE_OUT` deducts **stock-backed** fine by source purity (PURCHASE lines fully; EXCHANGE lines only net receipt after same-purity Ex.fine issue — equal swap needs no vault OUT); `REFINE_IN` adds In Fine only to refined purity. Profit grams are not posted to stock. Not a Purchase/Sale. Admin cancel reverses movements and frees lots. Optional cash P/L transfer remains a non-posting memo.
- Preserve: date filter, clear, Open, optional loss blank, non-posting cash P/L memo history.
- Verify: draft creates no stock movement; post writes REFINE_OUT/IN; consumed Exchange lines leave the unrefined pool; cancel restores availability; Exchange Report still lists all posted lines.

## Bookings (`/rate-blocks`)

- Inventory: status tabs All, Active, Fulfilled, Expired, Cancelled. Search party or block number. Book Rate. Cards for locked value and advance held, with the note that advance posts no payment. Table: block, party, metal, weight, locked rate, total, advance, expiry, status. Actions: create a sale at the locked rate, cancel the booking.
- Workflow: book a rate, later open a sale with weight and rate filled in. Fulfilment happens from the sale after that sale exists. The booking does not create the sale by itself.
- Preserve: the five status tabs, the advance note, and the sale handoff.
- New, not built: remaining quantity and a purchase booking.
- Proposed behaviour change: none.
- Verify: creating a block still does not create a sale, a payment, or a stock row.

## Dual Settlement (`/settlements`)

- Not in the sidebar (P2 / deferred from day-to-day menu). Route `/settlements` may still exist.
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

- Not in the sidebar and not as a hub directory card. Reachable from Reports Accounting icon-tab group and direct route `/reports/debit-credit`.

- Inventory: same outstanding source as Outstanding Master, with debit, credit, and balance columns. Date range and search. Print.
- Workflow: filter, read, print.
- Preserve: print and the shared balance with Outstanding.
- New, not built: none.
- Proposed behaviour change: none.
- Verify: a party balance still matches Outstanding for the same dates.

## Making Changes (`/reports/making-changes`)

- Inventory: date, metal, purity, and search filters. A row appears when a party's stored making charge differs from their previous posted sale of the same metal and purity. Draft and cancelled sales stay off this list.
- Workflow: filter the change list. It does not price making.
- Preserve: the change comparison. Do not replace it with a different report.
- New, not built: a full item-wise making history and the three client formulas. Those formulas are not to be assumed.
- Proposed behaviour change: none.
- Verify: an unchanged making charge still does not appear.

## Voucher numbers (Gold Shop style)

- Shared helper `generateVoucherNumber` / `resolveVoucherNumber` (`src/shared/voucher/`).
- Format `PREFIX-YY-NNNN` starting at **1001** for each prefix and year (same as Gold Shop).
- Prefixes: Purchase `PUR`, Sale `SALE`, Exchange `EXC`, Payment made `PAY`, Payment received `REC`.
- Used on create for purchases, sales, exchanges, and payments (including exchange cash legs). Forms prefill via `suggestVoucherNumberAction`.
- Preserve: uniqueness across purchase invoice, sale invoice, exchange voucher, and payment number fields.
- Verify: first purchase of the year is `PUR-26-1001`; next sale is `SALE-26-1001`; a receipt is `REC-26-1001`.

## Cash / Bank / Metal ledgers

- Cash Ledger (`/reports/cash-ledger`): Gold Shop Cash Flow Ledger template — date, status, fund, description, Cash In (+), Cash Out (−), running balance. Source = posted `Payment` rows with mode `CASH`. Linked receipts and payments use the sale, purchase, or exchange voucher date. Cancelled rows stay off the ledger. Description links to Payments. Date range + Generate + search + Excel/PDF.
- Bank Ledger (`/reports/bank-ledger`): Gold Shop Bank Transaction Ledger template with multi-bank switch (All | each shop bank | Not assigned). Source = `BankLedger` + bank-mode payments without a tagged account. Linked rows use the voucher date. Shows Bank In/Out, running balance, bank chip when All is selected. Linked to Payments. Uses bank accounts from Settings → Bank Accounts. Search + Excel/PDF.
- Metal Ledger (`/reports/metal-ledger`): Gold Shop Metal Weight Ledger template — date, movement status, description, Metal In (+), Metal Out (−), running grams. One live row per voucher and purity, dated on the voucher day. Refine in and refine out stay on separate rows. Cancelled and draft vouchers stay off the ledger. Adjustments use the adjustment date. Opening stock uses the effective date. Metal filter. Search + Excel/PDF. Search updates the period totals. Rows link to Purchases / Sales / Exchanges / Adjustments / Stock Ledger as applicable.
- Preserve: payment posting and bank ledger write path; stock movement signs; existing bank account master.
- Verify: one cash receipt raises Cash In and running balance. A bank receipt on SBI appears under SBI and All. A sale movement raises Metal Out and lowers running grams.

## Reports directory (`/reports`)

- Inventory: Gold Shop Financials–style chrome — breadcrumb `Reports / {report}`, desktop icon module tabs with hover/click related-report menus, mobile module chips + report chips (`ReportsChrome` + `ReportsNav`). Groups: Overview; Sales (Register, Buyer-wise, Profit, Repeat Customers); Purchases (Register, Supplier-wise, Pending Invoices, Purchase vs Sales); Inventory (Current Stock, Exchange Report, Making Changes, Making History, Transaction History, Stock Ledger); Accounting (Daybook, Cash Ledger, Bank Ledger, Metal Ledger, Debit Credit). Shared view chrome: `GsKpi` cards, cream `card` / `table-gold` panels, brown **Generate Report**, Excel/PDF export icons, gold empty-state copy. Hub directory cards list Daybook, Cash/Bank/Metal ledgers, Exchange Report, and the other registers (Debit Credit stays off the hub cards). Staff see Profit as restricted. Daybook and Stock Ledger are not separate sidebar items. Sidebar Reports stays active on `/daybook` and `/transactions`.
- Exchange Report (`/reports/exchange`): legacy Gold Shop EXCHANGE REPORT layout with OCTIS fields — Sr., Date, Party, Gross wt., Purity % (was Tounch), Fine wt., Actual purity % (was AT), Actual fine wt.; Opening Balance + Total; date/metal filters; Excel/PDF. Source = posted `Exchange` items.
- Preserve: every remaining report card and the admin lock on profit; report data columns and calculations; Settings icon tabs remain separate and unchanged.
- Proposed behaviour change: none.
- Purchase and sales registers hide cancelled and deleted rows on the default All view. The Cancelled status filter still lists cancelled bills. Deleted rows stay hidden. Posted totals use stored bill amounts and item weights. Purchase register grand total sits under Total. Weights show up to 3 decimals. Every report has search plus Excel and PDF.
- Pending invoices list posted purchase, sale, and exchange bills with the pending-invoice flag. Drafts stay off that list. An exchange amount uses the stored receipt, or fine weight times rate when the receipt was not stored.
- Current stock, transaction history, and the stock ledger date movements on the voucher day. Current stock purchase and sale values also use invoice dates, including every sale whose voucher date falls in the range.
- Verify: a staff user still cannot open profit. Every other card still opens. Icon tabs group related reports. Excel/PDF icons export from each register panel.

## Also keep, even though they were not in the pending list

- Rates Desk (`/rates`, via Settings tab): buy and sell rate entry, margin, landed-cost display, edit an existing rate. Not in the main sidebar menu.
- Settings (`/settings`): Gold Shop–style System Settings — opened from the sidebar footer Settings icon; icon tabs for Masters, Rates Desk, Bank Accounts, and Coins & Bars (`?tab=`), centered section headers, modules embedded in muted cards.
- Coins & Bars (`/denominations`, via Settings tab): Breakdown and Budget Taker, live rate board, catalogue search, metal and type filters, admin add, edit, and delete of a denomination and its premium.
- Bank Accounts (`/bank-accounts`, via Settings tab): named shop bank accounts for non-cash payment modes.
- Adjustments (`/adjustments`): not in the sidebar; route may still exist. Search, create an increase or decrease with reason, admin cancel with reason. This is the path for stock corrections after opening stock.
- Loans (`/loans`): not in the sidebar; route may still exist.
- Transactions / Stock Ledger (`/transactions`, under Reports): search reference, invoice, voucher, or user, and inspect a movement. Rows follow the voucher date, including exchange and refine parents. Dates and times use the shop timezone Asia/Kolkata so the server and browser show the same value. Excel and PDF export the filtered rows.
- Daybook (`/daybook`, under Reports): Daily Reconciliation Book for a date window. Gold / Silver metal filter. Search, Excel, and PDF. Sections: day summary, cash/bank/metal reconciliation, sales bills, vendor purchases, exchange and refine, standalone receipts/payments/expenses, and the running day book. Every posted purchase, sale, exchange, refine, and standalone receipt, payment, or expense is one row. Cash In/Out is the money actually received or paid. A pending bill stays on the book with Pending and zero or partial cash. Linked receipts and payments sit on the parent voucher so the same cash is not counted twice. Editing a voucher rewrites that one row; a date change moves the same row and the linked payment dates. Weights show up to 3 decimals. Cash opening follows prior posted cash. Bank opening follows bank account openings plus prior bank movement. Metal opening, in, and out follow the metal ledger, including exchange and refine. Search updates the day-book totals.
- Masters (`/masters`, via Settings tab): metal and purity tabs, search, admin create, edit, and sort order. Purities follow Gold Shop lists globally: gold `24K`/`22K`/`18K`… (plus Custom), silver `999`/`92.5` (plus Custom). Standard rows are ensured on metal load and via Sync GS lists. Transaction forms (Purchases, Sales, Bookings, Stock, Adjustments, Coins & Bars, Settlements, Counter, Exchanges, Refines) use the shared `MetalPurityField` — same choices and custom purity commit as Gold Shop.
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
