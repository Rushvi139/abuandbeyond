# Progress Tracker

Update this file after every meaningful implementation change.

## Current Phase

- Phase 1 done (needs Razorpay keys on the server to take real test payments); Phase 2 kitchen/rider/CRM done; WhatsApp (units 12–13) next

## Current Goal

- Unit 12: WhatsApp sender + templates + status notifications (then 13:
  inbound auto-reply + reorder).

## Completed

- 1 Jan 2027 — Partner commission (0047). properties.commission_pct (% of the full order total, GST + delivery included) on every order from the partner — guest QR and on-account — rounded per order (lib/partners/commission.ts). Partner page: rate field, "Monthly statement & commission" table (orders, value, rate, commission, guest/account split), PDF per month (/p/<token>/m/<yyyy-mm>/pdf, also on the partner's own page), WhatsApp with the PDF link, "Mark paid" for finished months → partner_commission_payouts (locks rate + amount) + an expense under "Partner commission" so Accounts shows it; owner can Undo. Partners list shows commission to pay. Paid to partners separately, not netted off statements (owner's choice).

- 1 Jan 2027 — Pending collections, bills, WhatsApp, hotel orders (0046). Customers → "Pending collections · ₹X": guests with cash not collected + pay-later tabs, hotels on account (one definition in lib/collections.ts; cash figure = Accounts "To collect now"). Bill link /b/<signed token> per customer (everything owed) or per order, no login, no GSTIN; Download PDF (/b/<token>/pdf, pdf-lib, amounts in "Rs"); Pay now goes through PayU and is settled only by our verify_payment (dues_payments.scope all/order → marks the orders collected with a payments row, return to the bill). WhatsApp button opens WhatsApp Web with the bill summary and link. New Order (admin + kitchen): "On hotel account (B2B)" + hotel picker → payment_mode credit, property_id set, shows on the partner's page and next statement.

- 1 Jan 2027 — Stay directory outreach (0045): tick stays (or select all with a mobile number, filter by zone / not messaged this week), write one message with {name}, then a queue opens each chat in WhatsApp Web (wa.me on phones) with it typed in; staff press Send, "Sent — next" logs it in stay_outreach and the stay shows "Messaged <date> · <campaign>". Per-row WhatsApp button, "No msgs" flag for hotels that ask us to stop, Download list (CSV). No bulk auto-send: it would get the number banned.

- 17 Nov (one spend form): vendor bills and expenses merged into **Add spend**
  (`/admin/expenses/new`, also the rider's Bills screen). Category first
  (Kitchen, Disposables, Staff + name, Marketing, IT, Maintenance, Gas…,
  Rent, Delivery, Others, One-time setup), then items or a description, then
  Cash now / UPI now / On credit. Paid now is stored as an expense, on credit
  as a vendor bill; the form says which before saving. Kitchen/Disposables
  take item lines (`spend_lines`, migration 0030) that raise stock and update
  the ingredient's rate; "Repeat last list" for daily market runs. Accounts
  shows Purchases (stock) vs Running costs by category, not by form used.

- 17 Nov (back office rework, from the owner's 9-point review):
  - **Dashboard is "Today"** (`/admin`): live orders, today's sales, cash to
    collect, spend, low stock, shortcuts (+ New order, + Expense, Kitchen,
    Close the day). History moved to Orders.
  - **Offline orders**: POS-style billing at `/admin/pos` and
    `/kitchen/new-order` (`createManualOrder`, source = 'manual'), delivery
    or pickup, cash/UPI paid or collect at door. Same `createOrder` pricing.
  - **Cash book** (`/admin/accounts/cash`): every hand-taken payment order by
    order, who holds what, and what is still to collect. Riders keep seeing a
    delivered order until its payment is marked.
  - **Accounts split into tabs** (Overview, Sales, Cash book, Expenses,
    Vendor bills, Vendors) with one date-range control (`lib/date-range.ts`)
    instead of month; a day opens its orders, expenses and bills; exports
    follow the range; Sales is paged.
  - One payment badge everywhere (`lib/orders/payment-state.ts`); "Age"
    replaced by `orderClock` (waiting / due / took); staff see stage "New"
    not "Paid"; Properties removed from the menu (Stay Directory covers it).

- 12 Nov (payments): **Cashfree replaced with PayU** hosted checkout, live
  keys on the server (`PAYU_*` in `.env`, never in git). Server signs the
  `_payment` form; PayU posts back to `/api/payu/return` and
  `/api/payu/webhook`; every path goes through `settleOrder`, which asks
  PayU's `verify_payment` before `markPaid`. Each retry is a new txnid in
  `payment_attempts` (migration 0027). Refunds via `cancel_refund_transaction`.
  Checkout shows the PayU button whenever PayU is on; the manual UPI card is
  now only the fallback. Flow tested end to end against a real DB with PayU
  stubbed; PayU itself is unreachable from the build container.
- 12 Nov (task-26): **Expenses → Stock link.** An expense can name an
  ingredient and quantity; saving it inserts a `purchase` stock movement in
  the same transaction (migration 0026). Fixed the same day: the insert used
  a non-existent `qty` column, so linked expenses failed to save.
- 12 Nov (kitchen): **KOT rebuilt for the text-mode thermal printer** — it
  ignored sizes, pulled floated text to the top and garbled ×/●/·. Now plain
  block lines in reading order, ASCII only (`printable` in `lib/text.ts`),
  items grouped under their category. Kitchen display cards show the
  category too. **Forced open** now ends by itself at the next regular shift
  (max 6 h) and guest screens no longer say "closed" while it is on
  (`/api/service`).
- 12 Nov (finance): **Day Close** (`/admin/day-close`, owner): orders, net
  sales, average order, GST owed, online vs pay-on-delivery and what is
  uncollected, recipe-based food + packaging % against the 33% ceiling, top
  dishes, low stock, money out. Business day runs 5 AM–5 AM.

- 10 Nov (wait game): the catch-the-food game on the order page replaced with
  "Over the ridge" — one tap to flap, granite stacks to fly through, set on
  the Mount Abu skyline from the logo. Own art and physics, nothing borrowed.
  The ceiling is a soft stop rather than a hazard, and each gap sits within
  92px of the last, so a miss is always the player's and never the game's.
  The play button is now solid acid rather than a dashed outline — it was
  invisible against the rest of the page.

- 10 Nov (pay on delivery): Cashfree isn't activated, so the checkout dead-ended
  on "online payment isn't switched on yet". Cash or UPI to the rider at the
  door is now a full payment path: the order is confirmed and cooked at once,
  while the money is recorded separately when the rider actually has it
  (`orders.payment_mode`, `collected_at`, `collected_by`; a `payments` row with
  gateway `on_delivery` so it reconciles like an online payment). Collecting is
  limited to rider/manager/owner and to orders that have left the kitchen — a
  cook tapping it would put cash in the books that nobody is holding. The
  kitchen screen, the KOT and the guest's own page all say *not paid* until it
  is collected, and the guest's page reads "Pay ₹X at the door", never "Paid".
  Accounts grows a "To collect" tile. The `cod_enabled` setting (dead since
  0001) now switches cash off once Cashfree is live, with a toggle on /admin;
  with no gateway it stays on regardless, so the shop can never end up taking
  no orders at all.
  **A UPI deep link or QR was considered and rejected**: UPI intents have no
  callback, so nothing would confirm the money arrived and staff would verify
  every payment by eye. Revisit only with a real UPI collect API.

- 8 Nov (new logo): brand kit of 8 Nov 2026 dropped in across the app — the
  hand-drawn lopsided ridge with Guru Shikhar on the left, the smaller tilted
  Jost ampersand, the wider 1.4:1 patch and the ink footer bar. Every lockup
  refitted to the new ratio (the old one was near-square, so heights were
  wrong), the full favicon set wired up including .ico and apple-touch, and
  new `patch-acid-reverse`, `monogram-ab-ridge-ink` and `ampersand-glyph-clay`
  added. Jost is deliberately **not** in the font stack: it lives only inside
  the logo artwork, which ships as PNG. The leopard entrance was re-checked
  against the wider patch and still lands on the top edge.
- 8 Nov (deploy trap, fixed): the `migrate` service sits in a Docker profile, and
  `compose up --build` does not rebuild profiled services — so `run --rm migrate`
  kept using an image built on day one that contained only `0001_schema.sql`,
  reporting "migrations up to date" while applying nothing. The server ran nine
  migrations behind the code. `db/` and `scripts/` are now bind-mounted into the
  migrate container at run time, and the script prints how many files it found
  against how many are applied, so a mismatch is visible.
- 8 Nov (recipe book): `/admin/recipes` — every dish with its photos, method
  (one step per line), chef's notes, prep time and yield, on top of the
  ingredient lines that already drive costing and stock. Quantities are edited
  in place and the cost recalculates: ingredients + kitchen loading % +
  packaging, against the price, with the margin flagged under 60%. Dishes with
  no recipe are called out, since they cost nothing and take nothing off the
  shelf when they sell. The book closes the loop to the indent: 30 days of real
  orders run back through the recipes gives what was actually eaten by
  ingredient, against what is on the shelf, ordered by value.
- 8 Nov (logins): staff sign in with a **username** (phone and email still work).
- 8 Nov (contact): Public number **+91 8628910887** seeded into settings, so Help
  shows working WhatsApp and Call buttons and a real Contact Us block. A contact
  email can be added alongside it in the back office (Menu → Contact & social).
  Cashfree's domain whitelisting needs Contact Us, Terms and Refunds pages —
  all three are live.
- 8 Nov (entrance + policies): The entrance now plays on a real arrival or
  refresh only — tapping back to the menu from Help or Account no longer
  replays it. Logo and leopard sit in one scene that starts pulled back and
  zooms in as the leopard walks, so they can never drift apart; the film swaps
  to the still 300ms before the card slides, which was the stutter.
  The card carries Help, Terms, Privacy and Refunds links, and
  `/terms`, `/privacy` and `/refunds` now exist — Cashfree requires Contact,
  Terms and Refunds pages before they will whitelist the domain.
- 8 Nov (payments): **Razorpay replaced with Cashfree.** Server creates the order
  and hands the browser only a short-lived `payment_session_id`; Cashfree.js v3
  opens the modal; the order is marked paid only by the signature-verified
  webhook (`/api/cashfree/webhook`, base64 HMAC over timestamp + raw body) or by
  our own server-side re-check (`/api/payments/verify`) when the guest returns.
  Refunds are keyed by order with an id we generate, recorded in a new `refunds`
  table. `payments.razorpay_*` columns are now `gateway_*`. 16 tests pass,
  including money conversion and four ways a bad signature must be rejected.
  Not yet tested against Cashfree's sandbox — their hosts are blocked from the
  build container, so the first live test happens on the server.
- 8 Nov (strip): Banners can now run as a **thin strip across the very top** of
  every guest page as well as the big cards — short headline, optional button
  words and link, colour, and a festive-lights or paw-print motif. Several
  strips take turns every five seconds. Both kinds live together on `/admin/menu`.
- 8 Nov (later): Veg **and** non-veg filters on the menu; swipeable **banners**
  across the top (offers / new dishes, with optional photo and a date window,
  managed on `/admin/menu`); **catering enquiries** from the help page into
  `/admin/catering` with a new → quoted → confirmed → closed status; and
  `/rider/bills`, a market-run screen where a rider files vendor bills and cash
  expenses (with the paper photographed) without seeing sales or margins —
  every bill now records who filed it.
- 8 Nov: The bhalu on the order screen is now a rendered film too — sitting with
  one of our orange-wrapped rolls, eating and swaying, looping on transparency
  (WebM / WebP / still, same approach as the leopard).
- 8 Nov: Guest side filled out — bottom tabs (Menu / Cart / Account / Help) on
  every guest screen; **My account** (`/account`) with name, number, lifetime
  spend, order history and one-tap *Order again* (re-prices the old order at
  today's menu); finding your orders on a new phone with mobile + any past order
  number (a signed `ab_guest` cookie, set the moment you check out — to be
  replaced by a WhatsApp one-time code); **Help** (`/support`) with WhatsApp,
  call and the FAQs; **Shop** (`/merch`) teasing keychains, magnets, t-shirts and
  caps with a waiting list (`merch_interest`). Dish sheets now lead with a full
  photo when one is uploaded. Add-ons are managed on `/admin/menu` (create once,
  attach by name to any dish).
- 7 Nov (late 3): CSV exports — `/admin/export/<report>` (route handler,
  role-checked): `stock` (full ingredient list with on-hand, reorder level,
  rate, stock value), `stock-ledger` (movements for a month), and owner-only
  `ledger`, `bills`, `expenses`, `orders` (`?month=YYYY-MM`). Buttons on the
  Inventory, Accounts and Orders pages. Money in rupees (2 dp), dates
  `YYYY-MM-DD`, times IST, UTF-8 BOM so Excel opens them cleanly.
- 7 Nov (late 2): back office extended — `/admin/menu` add/edit/remove
  dishes with photo upload, choices and add-ons; `/admin/stock` inventory
  (on hand from the movement ledger, purchase/wastage/count/opening,
  add/edit ingredients, low-stock flag once a reorder level is set);
  `/admin/accounts` (owner only: daily ledger from sales/bills/expenses,
  month picker, vendor bills with attachment + payments + dues, expenses);
  kitchen "AI batching" toggle (`components/admin/batching.tsx`: groups the
  same dish across live tickets, rules-based). Uploads served from
  `/files/<folder>/…` (`UPLOAD_DIR`; menu public, bills/wall staff only).
  Migrations 0002 (vendor name unique), 0003 (low-stock rule).
- Leopard: procedural rigged silhouette (`components/store/leopard.tsx`)
  is the interim entrance; a photoreal/illustrated continuous animation
  needs a video asset (see Open Questions).

- 7 Nov (late): Phase 1 units 5–8 and Phase 2 units 9–11 + 13e–13g:
  - `/checkout` real form + `/api/checkout` (Zod, server-priced from DB,
    required options enforced, customer upsert, property attribution via
    `?src=`), Razorpay order + Checkout.js, `/api/razorpay/verify`
    (checkout-handler HMAC) and `/api/razorpay/webhook` (HMAC, idempotent
    via `webhook_events`, `payment.captured` / `order.paid` / `payment.failed`).
  - `src/lib/orders/transition.ts` state machine (+ tests), stock deduction
    on delivered; `src/lib/orders/actions.ts` server actions (accept with
    prep time, status steps by role, assign rider, cancel + Razorpay refund).
  - `/o/[code]` live status page (SSE via Postgres LISTEN/NOTIFY →
    `/api/events/order/[code]`), with `HappyBear`.
  - Staff auth (`src/lib/auth`: bcrypt, sessions table, httpOnly cookie,
    `requireRole`/`assertRole`), `/login`, `scripts/create-staff.ts`
    (`npm run staff`).
  - `/admin` live order board + today stats + history search; `/kitchen`
    dark KDS with station filter + chime; `/rider` view.
  - CRM: `/admin/customers` (search, sort by spend/orders), customer detail
    (stats, favourites, tags, notes, WhatsApp opt-in, order history);
    `/admin/properties` (add/edit, per-property QR generated locally,
    orders + revenue per property); `/admin/menu` (sold-out toggle, price
    edit, gross margin incl. packaging, social links form).
  - DB driver parses bigint as number (money bug fixed).

- 7 Nov: Supabase dropped. Own Postgres 16 container (`abuandbeyond-db`) +
  nightly `pg_dump` container; `db/migrations/0001_schema.sql` (whole
  schema, LISTEN/NOTIFY on orders, views); `scripts/migrate.ts`,
  `scripts/seed.ts`; `docker compose run --rm migrate` applies + seeds.
- 7 Nov, Phase 1 units 1–4: menu query (`src/lib/menu`), storefront menu
  screen (`components/store/menu-screen.tsx`: categories, veg filter,
  sticker tiles, options sheet, add-ons, kitchen note, qty, sticky cart bar),
  cart in localStorage (`hooks/use-cart.ts`), `/checkout` placeholder
  showing the bag + GST. Brand PNG logos, sticker-sheet cutouts in
  `public/brand/stickers/`. First-visit leopard character entrance (walk → pounce → prowl → sit,
  per the reference reel) + welcome card (`components/store/welcome.tsx`); `HappyBear` ready for the confirmed
  screen. Verified in a phone-size browser.

- Repo set up: Next.js 15 + TypeScript + Tailwind scaffold, context files,
  brand tokens, initial migration, seed CSVs (576 recipe lines,
  129 ingredient rates) from the indent workbook and launch price list.
- Live launch menu locked (7 Nov 2026): 31 items in `db/seed/menu_items.csv`
  across Pizza, Pasta, Laffa Rolls, Bowls, Burgers, Fries, Garlic Bread,
  Iced Tea, Shakes, with item options (bowl base, fries flavour) and
  `price_status`. All of it now lives in `db/migrations/0001_schema.sql`.

- Demo orders (8 Nov 2026): `createDemoOrder()` in `src/lib/orders/demo.ts`
  inserts a paid order against a real Mount Abu property so the whole
  kitchen → rider → delivered flow can be walked end to end. Demos carry
  `is_demo` and are excluded from every sales, costing and indent query,
  and skip the stock consumption insert on delivery. `clearDemoOrders()`
  removes them and any customer left orphaned.
- Delivery pin (8 Nov 2026): `<LocationPin>` on checkout, optional,
  captured with accuracy; `lat`/`lng` ride through to the rider card.
- Rider run map (8 Nov 2026): `runUrl()` builds one Google Maps
  directions link for the whole round — kitchen as origin, each stop a
  waypoint, two-wheeler mode. Pinned stops route by coordinates, the rest
  by "<property>, <landmark>, Mount Abu".
- Stay directory (8 Nov 2026): `stays` table plus `/rider/stays` (search
  by name, zone or landmark; distance from the kitchen; tap to call or
  navigate) and `/admin/stays` (CSV import, zone counts, import history).
  Loaded from `mount_abu_full_sweep.py`, which sweeps Google Places over
  the plateau. Keyed on `place_id`, so a re-sweep updates rather than
  duplicates, and never overwrites a hand-written note, a QR link or the
  active flag. Kept separate from `properties` on purpose — see the
  migration's header comment.

- Accounts, second pass (8 Nov 2026): expenses can carry a photo of the
  slip (`expenses.file_path`, served through `/files/` behind the staff
  session, same as bill invoices). A **Vendors** table per month — billed,
  cash spends, paid, still owed — where "still owed" is every unpaid bill
  whenever it was raised, not just this month's, and overdue is flagged red.
  A **Where it went** panel ranking vendor bills by vendor against expense
  categories, since both come out of the same till. Stat row now carries
  Paid out and Still owed as separate numbers. `/admin/accounts/vendors/[id]`
  holds one vendor's invoices, payments with UTRs, cash spends, a
  month-by-month strip, and a count of bills with no invoice attached.
  New `vendors` CSV export.
- Fixed while there: a vendor payment could exceed the bill's outstanding
  amount (now locked and checked); and `PayBill` discarded the action's
  error, so a rejection looked like nothing happening — it returns the
  message as a value, since Next masks thrown server-action messages in
  production.

- Registers (9 Nov 2026): `/admin/accounts/expenses` groups spending by
  week (Mon–Sun, last eight weeks by default) with a bar and subtotal per
  week, filtered by date range, category, vendor, mode and free text.
  `/admin/accounts/vendors` is the bill register — unpaid first, soonest
  due at the top, overdue tinted — filtered by status, vendor, dates and
  bill number. Both edit a cell at a time with optimistic rollback, and
  collapse to one tappable line per row on a phone.
  - Editable columns are matched against a fixed whitelist in
    `register-actions.ts` before any SQL, because a column name cannot be
    a bound parameter and `field` arrives from the browser.
    `register-actions.test.ts` is what holds that line — do not loosen it.
  - Migration 0014 adds `updated_at`/`updated_by` to expenses and
    vendor_bills; rows show "edited by <name>".
  - Guards: an expense can't be blanked or zeroed; a bill can't be cut
    below what's been paid against it; deleting is owner-only and refuses
    a bill with payments.
- Watch for: optional date filters must use `nullif(param, '')::date`,
  never `param = '' or col >= param::date`. Postgres does not promise to
  short-circuit OR, so the blank still reaches the cast and throws.

- Editable everywhere (9 Nov 2026): ingredient name, group, reorder level
  and rate are cells on /admin/stock; vendor name, trade, contact, phone,
  email, GSTIN, terms and notes are cells on the vendor page. Rates are
  typed per kg/L/pc and stored per g/ml/pc, matching `saveIngredient` —
  the test pins ₹240/kg -> 24 paise/g, and that arithmetic must not drift.
  A rename checks for a clash, since the ledger groups vendors by name.
- DEPLOY.md written: the commands, why `migrate` is a separate step,
  telling a stale tools image from a stale file set, rollback, restore,
  and what each volume holds.
- The nightly backup now tars the `uploads` volume alongside the pg_dump.
  Invoices and slips live there, not in Postgres.
- Dropped `NEXT_PUBLIC_RAZORPAY_KEY_ID` from Dockerfile and compose —
  unused since the Cashfree migration.
- Watch for: a grid whose fixed columns exceed the container collapses its
  `1fr` to nothing and overlaps text. Give the flexible column a
  `minmax()` floor and wrap the table in `overflow-x-auto`.

- KOT (9 Nov 2026): `/kitchen/kot/[id]` is one ticket for an 80 mm
  thermal roll — no prices, big order number, notes boxed. Per-screen
  auto-print toggle (off by default, localStorage) plus a Print KOT
  button per card. Double printing is prevented by a conditional update
  on `orders.kot_printed_at`, not by anything the browser remembers;
  two concurrent claims were tested and exactly one wins.
- Coupons (9 Nov 2026): `/admin/coupons` for percent or flat codes with
  minimum order, date window, total and per-customer limits, and
  first-order-only. Checkout has a code box; `/api/coupon` only previews.
  The rules that must not be loosened:
  - GST is charged on the DISCOUNTED value (`gstOn(subtotal - discount)`).
  - A discount is clamped to the bill, so a total can never go negative.
  - A percentage coupon must have `max_discount_paise`; the form refuses
    to save one without it.
  - The order transaction re-checks the coupon and locks the coupon row;
    the browser's discount is never read.
  - Redemptions count only orders NOT in pending_payment / payment_failed
    / cancelled, so an abandoned checkout doesn't burn someone's code.
  - Unknown and switched-off codes return the same message on purpose.
  `coupons.test.ts` pins the arithmetic.
- Remarks (9 Nov 2026): `expenses.note` and `vendor_bills.note`, editable
  in both registers; `orders.kitchen_note` for a line staff add for the
  kitchen, shown on the card and at the top of the ticket.

- SEO + indexing (10 Nov 2026): the site was not in Google at all — no
  robots.txt, no sitemap, no structured data. Added `src/app/robots.ts`
  (staff, checkout, account and order pages disallowed), `src/app/sitemap.ts`,
  `metadataBase` + Open Graph/Twitter cards with `public/brand/og-image.png`
  (the locked patch logo on bone), a keyword-led home title, Restaurant
  JSON-LD on `/` built live from the menu (`src/lib/seo.ts`), and noindex
  layouts on every staff/personal route. Seven server-rendered keyword
  landing pages at `/[landing]` from `src/lib/seo-pages.ts` (keyword map in
  its header): food delivery, late night, pizza, pasta, burgers, Lebanese,
  shakes — each lists live dishes and links back to the menu. Canonical is
  set per page, never in the layout (it would be inherited by every page).
  Fixed the pre-existing `<a>`→`<Link>` lint errors on /kitchen and /rider
  that were failing `npm run build`.

### WhatsApp order messages: fixes before go-live (30 Dec 2026)

- One refused message used to jam the whole queue (`send_after` set to null).
  Fixed; rows are also claimed before sending, so no double messages.
- Default is two messages: confirmed, and delivered with the Google review
  link. On-the-way and keep-cash-ready are built and optional.
- New owner page Admin → WhatsApp: Off / Only my test numbers / On for guests,
  which messages, a test button, the last 30 results with reasons, and the
  template wording. Off by default (settings key `whatsapp_messages`, 0044).
- Owner chose straight to Meta (30 Dec, 6 PM). Meta has no button for the last
  step, so Admin → WhatsApp has "Connect this number" (register + subscribe).
- Two connections: MSG91 (number stays in the WhatsApp Business app) or
  straight to Meta. Keys in `.env` decide. See DEPLOY.md.
- Review button goes to `/review`, which forwards to the link in Admin.
  Wording asks every guest: Google forbids asking only happy ones.
- No messages to walk-ins (0000000000); no price on free or hotel-account orders.
- `src/lib/whatsapp/flow.db.test.ts` runs the whole path against Postgres when
  TEST_DATABASE_URL is set.
- Multi-outlet: the templates name Abu & Beyond, so Pushkar stays Off until it
  has its own number, keys and templates.

### WhatsApp order notifications (outbox + Cloud API) — built, not yet live

- Guests have no login, so the order page stays the source of truth and
  WhatsApp is how they are reached when the tab is closed.
- `transition()` calls `notifyOrderStatus` after the commit. It queues, never
  sends: rows in `whatsapp_messages` (migration 0023), one per
  `(order_id, kind)` — a repeated transition cannot message twice. Demo and
  opted-out customers get nothing. Pay-on-delivery orders also get
  `collect_at_door` with the amount before the rider arrives.
- `POST /api/whatsapp/dispatch` (x-internal-secret) drains the queue; the
  `whatsapp` compose service calls it every 30s. Failures retry with backoff,
  5 attempts, then `failed`. Unconfigured, rows are written as `skipped`.
- Four UTILITY templates live in `src/lib/whatsapp/templates.ts`
  (`npm run wa:templates` prints them for WhatsApp Manager). The review
  button is `https://g.page/r/{{1}}` because Meta needs a fixed base.
- Admin order card keeps a `wa.me` click-to-chat button, which works with the
  normal WhatsApp app and needs no API.
- Bug found while verifying: payload was stored as a JSON *string*, which
  would have sent templates with no variables. Now `sql.json`.

### WhatsApp inbound (unit 13) — built, not yet live

- `GET/POST /api/whatsapp/webhook`: verify-token handshake; POST rejected
  unless `X-Hub-Signature-256` matches `WHATSAPP_APP_SECRET`. Always 200 after
  that so Meta never replays a poison message.
- Guest messages stored as `direction='in'` (migration 0024, unique provider
  id = Meta's retries are no-ops). Replies are queued through the same outbox:
  TRACK → latest order link, "same again" → last order's items + menu link,
  anything else → menu, hours, how to track. STOP / START flip
  `customers.whatsapp_opt_in`. Max 5 replies per number per 10 minutes.
- Delivery receipts move our sent rows on to delivered / read / failed, never
  backwards.
- Reorder is a text summary plus the menu link, not a pre-filled cart.

### Menu feed: Title Case, price order, arrangeable sections

- Guest menu shows Title Case names (categories, dishes, option and add-on
  names) and sentence-case descriptions, whatever case /admin holds
  (`src/lib/text.ts`, applied in `getMenu`). Category names are also
  Title-Cased on save so "pizza" and "Pizza" cannot become two sections.
- Inside a section dishes run cheapest first (then by name); admin list too.
- /admin/menu has "Order of sections on the menu" with up/down arrows
  (`moveCategory`, renumbers 1..n then swaps). The seed no longer rewrites
  category positions unless `SEED_OVERWRITE=1`, so a deploy keeps the order.
- Section headings keep the brand display type (uppercase by style).

### Focaccia sandwich illustrations

- Roundels for Rosemary Chicken Pesto, Paneer Pesto Sandwich, L&T Classic and
  Chicken L&T Classic, plus a category fallback (veg L&T art, text "Focaccia
  Sandwich"). Same pipeline and prompt as the other 31.
- Matched by slug prefix (`STICKER_BY_PREFIX`) because admin-added dishes get
  slugs we cannot know in advance. Confirm the full name of the Rosemary
  Chicken dish: the art says "Rosemary Chicken Pesto" (the screenshot was
  truncated); the text is drawn locally so a fix is a re-composite, not a re-generation.

## In Progress

- None.

## Next Up

Phase 1 — Order and pay
1. ~~DB + migrations + seed~~ done
2. ~~Brand tokens + fonts + layout~~ done
3. ~~Storefront menu page~~ done
4. ~~Cart + add-ons~~ done
5. ~~Checkout + /api/checkout~~ done
6. ~~Razorpay Checkout + verify + webhook~~ done (untested against real
   Razorpay until keys are set; webhook URL must be registered)
7. ~~Order status page~~ done
8. ~~Staff login + admin order board~~ done

Phase 2 — Kitchen and WhatsApp
9. ~~State machine + tests~~ done
10. ~~Kitchen Display~~ done
11. ~~Rider view~~ done
12. WhatsApp sender + templates + status notifications
13. ~~WhatsApp inbound webhook auto-reply (menu link, track, reorder last order)~~ built — see Completed; needs Meta setup (DEPLOY.md)
13x. Reorder in WhatsApp: delivered message's "Order again" sends a
     Razorpay `order_details` payment request in the chat; paid → same pipeline

Phase 2c — Back office CRM
13e–g. ~~CRM tables, customers, properties~~ done
13h. Manual order entry → WhatsApp payment link

Phase 2b — Reviews and wall
13a. `reviews` + `review_media` tables are in `0001_schema.sql`; add the
     `wall/` upload folder handling
13b. `/o/[code]/review` form with uploads (delivered orders only)
13c. `/admin/wall` moderation queue
13d. `/wall` public page + social links

Phase 3 — Stock and purchasing
14. Ingredients, recipes, stock on hand, low-stock alerts
15. Auto-deduct on delivered; wastage + adjustments
16. Vendors, purchase orders (indents), goods received

Phase 4 — Finance
17. Vendor bills + payments, dues
18. Expenses
19. Daily summary + monthly P&L + cost % vs 33% ceiling + CSV export

Phase 5 — Full WhatsApp ordering (deferred)
20. Catalogue + cart inside WhatsApp. Start only if, after 4–6 weeks,
    more than ~25% of orders begin in the WhatsApp chat rather than the QR.
    Needs: Meta catalogue sync, bowl/fries choices as separate SKUs or
    follow-up buttons, physical-goods fields on `order_details`.

Later (owner asked, not scheduled): replace the leopard entrance
(`leopard-intro.tsx`, `welcome.tsx`) with the bear: real logo stays still, the
bear rises from behind its top edge, sits on it and eats the roll in a loop,
using `public/brand/bear-eating.webp|webm`. Code animation, not AI video
(Canva video needs a paid plan and cannot keep the logo exact). Respect
`prefers-reduced-motion`. Confirm with the owner whether the welcome card stays.

## Open Questions

- Dish photos: 60-dish shot list + prompts are in the Master Brand Guide
  (claude.ai artifact Smk2uG4mNiceBGfEs15SBL). Generation waits on Higgsfield
  credits (balance 0; ~45–55 credits for 60 photos).

- B2B credit: anyone holding a partner's QR link can order on its account.
  Room number is required and the partner sees every order; ask the owner if
  they want a per-partner daily cap or staff approval for credit orders.

- Spend entries since 10 Nov: owner will send `spend-since-10nov.csv`
  (`scripts/one-off/export-spend.sql`); then move any purchase entered as an
  expense into stock and tag each with its account.
- Standard Recipes sheet (claude.ai artifact SkaUTwVAFw9cypZ6KW5ZTo): pack
  weights for Dharamdas noodles, ketchup, chicken & biryani masala, and
  prices for the new Indian / egg / Chinese dishes. Load into recipe_lines
  once the owner marks dishes checked.

- Accounts: the owner mentioned "details on the accounting part" that never
  reached the build session — get the list.
- Monthly P&L: count food cost by **consumption** (recipes × dishes sold,
  as Day Close does) or by **purchases** (vendor bills + ingredient
  expenses)? Using both double-counts. Also: which vendor bills are not
  food (gas, equipment) and how to mark them.
- PayU: receipts go to `PAYU_GUEST_EMAIL` (placeholder
  orders@abuandbeyond.in) — needs a real inbox. Register the webhook
  `https://abuandbeyond.in/api/payu/webhook` in the PayU dashboard.
  PayU fees (MDR) and settlements are not recorded yet.

- WhatsApp go-live (owner): number +91 94626 12045, chosen 30 Dec 2026. Connect
  it (DEPLOY.md → WhatsApp), submit the 2 needed templates, put the keys in the
  server `.env`, `./deploy.sh`, then test from Admin → WhatsApp. Turning it on
  for guests needs the owner's go-ahead.
- Not started, needs confirming: a WhatsApp one-time-code (or magic-link)
  order lookup to replace phone + order number, and a pre-filled reorder cart.

- SEO, owner-side: verify abuandbeyond.in in Google Search Console (DNS TXT
  record at the domain registrar), submit /sitemap.xml, and create the Google
  Business Profile (delivery-only = service-area business). Add the GBP
  review link to Menu → Contact & social. Optional env:
  `GOOGLE_SITE_VERIFICATION` for the HTML-tag method.

- Leopard entrance (user wants the YE Garba reel feel: character comes
  down from the top, settles on the logo with a leg hanging, realistic
  illustrated look, continuous motion). Needs an animation asset: an AI
  video on a flat green background (Canva paid plan / Higgsfield credits /
  the tool that made the user's 9-frame GIF), keyed out and played as a
  transparent overlay positioned on the logo; or a 2D puppet rig by an
  animator. Current silhouette rig is a placeholder.

- Razorpay: register the webhook at `https://abuandbeyond.in/api/razorpay/webhook`
  with events payment.captured, order.paid, payment.failed; paste the
  webhook secret into `.env`.
- Opening hours / closing label; delivery fee is `settings.delivery_fee_paise`
  (0 now).

- Does Petpooja offer an API for pushing online orders in? Ask them before
  we plan any sync.
- Photoshoot after site lock: 31 dishes, 1:1, drop style (see ui-context).

- Social links: Instagram handle, Google Business review link, WhatsApp
  business number for the `/wall` buttons.

- Prices for the 6 new dishes are provisional until their recipes are
  costed: Veggies Pizza ₹349, Pesto Pizza ₹379, Alfredo Pasta ₹269,
  Mac & Cheese ₹249, Mexican Hotpot (Chicken) ₹289, Blue Lagoon ₹99.
- 7 "matched" dishes use a close costed dish's recipe (see `costing_ref`);
  confirm the recipe is the same: Roasted Chicken / Paneer / Veggies Laffa,
  Thai Chilly Chicken Bowl, Thai Paneer Chilly Bowl, Butter Chicken +
  Biryani Rice, Falafel Hummus Platter.
- Chicken Burger sits at 60% gross margin and Paneer Laffa at 62%; recipe
  fixes or a price change?
- Pizza size: costed at 7–8"; packaging is a 12" box. Re-price if 12".
- Delivery fee and delivery radius (all of Mount Abu? minimum order?)
- Opening hours and last-order time (late night per the brand: "11 pm")
- Intro offer code (e.g. 15% off above ₹499 for 3–4 weeks)?
- WhatsApp: direct Cloud API or a BSP (Interakt / AiSensy / Gupshup)?
- Is there a KOT printer (model, Bluetooth/USB) or screen only?
- Recipe quantities: the rate card gives quantity per dish for each
  ingredient name; a few recipe lines use names that differ from the rate
  card (e.g. "BBQ sauce/seasoning"). Confirm units during seed import.

## Architecture Decisions

- Next.js + Postgres + Razorpay + WhatsApp Cloud API — one codebase,
  live KDS through Postgres LISTEN/NOTIFY, low cost at launch.
- Fully self-hosted (7 Nov 2026): app + Postgres + backup containers on
  the Hostinger VPS behind Traefik. No Supabase: fewer moving parts, data
  stays on our server, realtime via Postgres LISTEN/NOTIFY + SSE.
- Own back office is the system of record at launch; Petpooja deferred
  (setup-heavy, meant for scale) and would connect later via an adapter.
- Money stored as integer paise; prices stored before 5% GST (standalone
  restaurant rate, no input credit) — matches the margin strategy.
- Orders become live only via the Razorpay webhook — avoids ghost orders
  from closed browser tabs.
- Stock is an event ledger (`stock_movements`) — gives an audit trail and
  lets food-cost % be computed from real consumption.
- Customers are anonymous (phone number only) — tourists won't create
  accounts.

## Session Notes

### 22 Dec 2026 — customer accounts, pay later, sections, search, expenses
- **Customer accounts (0042):** names saved in Title Case; phones normalised to +91 and records with the same number merged (`merge_customer()`); "Possible duplicates" on Admin → Customers with a merge tool on each customer. Saved places (`customer_addresses`, seeded from past orders) with map pin; checkout pre-fills name, phone and last place for a returning guest (signed cookie) and offers "Your places" chips; small OpenStreetMap preview of every pin. My account shows offer, pay-later dues and saved places (label / remove).
- **Standing offer per customer:** % off (1–50) or a free item on every order. Web: only from the guest's own device (cookie). Never stacks with a coupon — the larger wins (`promo_code = 'OFFER n%'`).
- **Pay later:** owner-only switch + limit (default ₹2,500) per customer. `payment_mode = 'pay_later'`, confirmed via `transition()` like on-account orders; blocked over the limit. Dues paid online through PayU (`dues_payments`, `DUE…` txnids; `settleDues` verifies with `verify_payment` before clearing orders oldest-first with `payments` rows) or recorded as cash/UPI by staff. Pop-up at checkout when the tab is full. New Order has a Pay later chip for these guests.
- **New Order:** returning-guest suggestions by name or phone; dish search typo-tolerant with a ↑↓/Enter dropdown (`lib/search.ts`).
- **Menu → Sections tab:** rename, add, remove (empty only), reorder.
- **Expenses (0041):** item lines with qty, unit, rate and stock badge, editable; total = sum of lines; stock lines move stock through `stock_movements` adjustments.
- **Google Analytics:** owner pastes the G- ID in Menu → Settings; loaded on guest pages only.
- **Inventory reset:** `scripts/one-off/clear-inventory.sql` (preview, then `-v apply=1`).
- **Dish photos:** Lemon/Peach Iced Tea, Blue Lagoon, Oreo Shake added (Canva, 200 px previews upscaled to 400 — upload sharper copies in Admin if wanted). Nutella Shake and Salted Fries added the same way. Descriptions: `scripts/one-off/fill-descriptions-2026-12-22.sql` (fills empty ones only).


### 24 Nov 2026 (night) — live fixes
- Migration 0035 failed on live: settings saved from Admin were double-encoded JSON strings (JSON.stringify into a jsonb param). 0035/0038 unquote them; writers use sql.json. Kitchen and /admin were down until migrations ran.
- Banner Edit crashed (date column came as a Date, form called .slice): starts_on/ends_on now ::text.
- Banners auto-slide again after a touch (6 s) and still advance with reduced motion (jump, no slide).
- Recipe photos: kind 'prep' | 'final' (0039), two shelves, several files per upload; recipe cards fall back to the menu studio photo.
- scripts/menu-2026-11-22.sh: locked menu without rebuild; accepts yes/no in any case.


### 24 Nov 2026 — real dish photos (Canva)
- 60 studio photos made in Canva from the Master Brand Guide shot list (green backdrop, hard light, props, no text). Links: project doc "Dish Photos — Canva links (24 Nov 2026)"; Canva folder "Abu & Beyond — Dish Photos (Nov 2026)".
- Bundled at 400px in public/brand/photos/dishes/<slug>.webp. src/lib/menu/dish-photos.ts: photo uploaded in /admin wins, else the bundled photo, else the sticker. Nothing in the DB is touched, so a deploy never overrides the owner.
- Most are upscaled from Canva's 200px previews (Canva downloads are blocked from the build box). For sharper copies, download full size from Canva and upload in Admin, or drop a <slug>.webp at 800px into the folder.
- Drinks, shakes, breads, raita, papad, lassi keep stickers (not in the shot list).


### 23 Nov 2026 — dish art for the locked menu
- 48 new dish stickers drawn in Canva (text prompts in the house sticker style), composited with scripts/art (roundel.py). Raw drawings in scripts/art/raw/.
- Shared drawings with their own badge name: papad (roasted/fried), raita (plain/veg), lassi (sweet/salted), garlic noodles and garlic rice (veg/chicken), Amritsari tikka (murgh/mutton), butter chicken roll art also used for Ghee Chicken Bhuna Roll.
- Renamed dishes reuse old art (Margherita Bella, Indiano Garden, burgers, fries, Chinese bowls, laffa rolls); Paneer Lababdar Roll uses the paneer laffa art.
- All 83 active dishes now resolve to their own sticker (checked against the DB). Needs ./deploy.sh.


- 23 Nov: Photos: Add spend takes several photos (first → file_path, rest →
  spend_photos, migration 0037); every expense row in the register shows
  numbered photo chips and "+ photo" to attach more later. New Finance tab
  **Daily book** (/admin/accounts/daybook): photos of the handwritten book
  page per date (daybook_pages, files in uploads/daybook, staff-only);
  owner can remove a wrong one.

- 22 Nov: Order cards (board, kitchen, orders table) show the guest's number
  and the 2nd number as big selectable text with Copy / WhatsApp / Call
  (desktop has no phone to call with).
- 22 Nov: Edit order (owner/manager, statuses paid → ready, not on a partner
  statement): change qty, remove, add dishes, choices and add-ons
  (src/lib/orders/edit.ts, migration 0036). Untouched lines keep their sold
  price; new/changed lines priced from the menu; coupon discount kept but
  capped; complimentary stays free. KOT reprints marked UPDATED ORDER with
  the change list (auto-print keys tickets id#editCount). If money was
  already taken, orders.balance_paise: + "collect ₹X extra" (Got cash / Got
  UPI → a payments row, counted as door money in Day Close and Bank & cash),
  − "refund ₹X" (Refund done records it against the payment). Every edit is
  in order_edits. Guest is not messaged about an edit yet.

- 22 Nov: Personal numbers off the site. The one public number is now
  **+91 94626 12045** (LEGAL.support and LEGAL.operator in src/lib/legal.ts;
  partner statement and partner page read it from there). Migration 0035
  swaps the saved WhatsApp number in settings if it is still a personal one.
  Help and order pages fall back to it when admin has none.
- 22 Nov: "Loved it? Tell the hills." card (Google review, Instagram, the
  wall) at the bottom of the menu, on Help, and on the order page once
  delivered (src/components/store/review-links.tsx). Links come from
  Admin → Menu → Contact & social.

- 22 Nov: Add-ons are tap-to-select chips on each dish in Admin → Menu (was a
  comma-separated text box that silently dropped misspelt names). Non-veg
  add-ons are refused on a veg dish. The "Choice at order" box now only
  rewrites a dish's choices when it was changed: before, saving any pizza
  wiped its priced half & half group.
- 22 Nov: `scripts/one-off/menu-locked-2026-11-22.sql` adds the locked menu
  (83 dishes). Preview by default; `-v apply=1` applies; `-v retire=1` also
  hides live dishes not on the locked menu. Existing dishes are left as the
  owner typed them; new dishes without a price go in hidden with a 1-paisa
  placeholder, and Admin → Off the menu shows a price box ("Price & put on
  menu"); restoring refuses a dish under ₹1.

- 22 Nov: Menu rows are Zomato style: words left, 124 px photo right with the
  ADD / − n + control over its bottom edge, "customisable" under it. Sticker or
  cuisine tile shows in the same spot until a dish has a photo. Upload photos
  per dish in Admin → Menu (1:1, 1200 px, WebP).
- 22 Nov: Printed KOT recipe cards (80 mm, English + Hindi, 33 bases with
  "one batch covers" portions, 85 dish cards) generated outside the app from
  the Standard Recipes sheet; Master Brand Guide doc written.
- 22 Nov: Owner decided burger bun (brioche) and Malabar parotta are EGGLESS
  (curd replaces egg), so Golden Aloo Crunch, Paneer Lababdar Roll and Malabar
  Parantha stay veg. Sheet + recipe cards updated.

- 20 Nov: New pizza & burger menu via `scripts/one-off/menu-pizza-burger-2026-11-20.sql`
  (preview / `-v apply=1`); half & half inside each pizza (optional choice,
  half each rounded up + ₹99), add-ons (chicken on non-veg only), category
  blurbs (0032), three offer banners in an auto-sliding carousel.
  Free iced tea when food total ≥ settings.free_drink_min_paise (₹699): guest
  picks the drink at checkout, server adds it at ₹0 (web orders only).
- 20 Nov: Big "orders for now are paused, schedule one" banner when closed.
- 20 Nov: Complimentary orders on New Order (owner/manager, reason required;
  0033). Bill zeroed, menu value kept as discount; Day Close shows them.
- 20 Nov: B2B partners (0034): properties.billing guest|credit, credit_days,
  view_token. Credit partner's QR → every order payment_mode 'credit', room no.
  required, decided server-side from the partner row. /admin/partners (list,
  detail, statements ST-0001…, mark paid into HDFC/Saraspur/Cash → Bank & cash),
  partner's read-only page /p/<token>. The QR `?src=` is now kept in a 2-day
  cookie (it used to be lost between menu and checkout).
- 20 Nov: bills-to-expenses script keeps Khandelwal/Dharamdas/Ganesh/Bahuchar bills.

- 18 Nov: "Paid from" on every spend and bill payment — Cash from orders,
  Saraspur (UPI / QR lands here), HDFC (migration 0031, `src/lib/admin/paid-from.ts`).
  New Finance tab Bank & cash (`/admin/accounts/money`): in/out/net per
  account, plus untagged spends with one-tap tagging. Door UPI and PayU
  (settles to Saraspur, owner confirmed) count as money into Saraspur, door
  cash as cash in hand. Prices for the new Indian/egg/Chinese dishes: owner
  yet to decide.

- Server: Hostinger VPS 93.127.166.70 (Traefik, `root_default` network);
  domain abuandbeyond.in; repo github.com/Rushvi139/abuandbeyond; app in
  `/opt/abuandbeyond`. Deploy steps in `docs/deploy.md`.
- Local testing: a throwaway Postgres 16 on port 5433 works with
  `DATABASE_URL=postgres://postgres@localhost:5433/abuandbeyond`.
- Open: closing-time label on the menu header (`closingLabel` prop) is
  null until opening hours are decided.
- Screens approved for build are on the "Abu & Beyond — Order App Screens"
  canvas: ordering = 3 screens (/, /checkout, /o/[code]); item options are
  a bottom sheet on /.
- Live menu = 31 items (user list, 7 Nov 2026). Cuisine sticker per item is
  in the CSV; Laffa rolls are tagged ABU & LEBANON.
- Seed sources: `Abu_and_Beyond_Indent_List 2.xlsx` (recipes, rate card,
  ingredient groups) and `Launch price list.pdf` (prices, packaging per
  category).
- The `migrate` service is in the `tools` Docker profile, and
  `compose up --build` skips profiled services. A stale tools image once
  kept reporting "migrations up to date" while running a day-one file set.
  `db/` and `scripts/` are now bind-mounted so the files are read from the
  checkout at run time; after pulling new migrations, run
  `docker compose --profile tools build migrate` if the image looks old.
- `places.googleapis.com` is not on the egress allowlist, from either the
  cloud container or the desktop bridge, so the Mount Abu sweep has to be
  run on the owner's own machine and the CSV imported at /admin/stays.
