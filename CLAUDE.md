# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**VSE Sport Centre**, a badminton and tennis equipment shop with a racket-stringing/repair service in Parit Raja. It is a degree project. It covers product sales, service booking, racket recommendations, customer accounts and an admin portal.
- **Frontend:** React 19 + Vite 8 + react-router-dom 7, plain JavaScript (JSX), no TypeScript.
- **Backend:** a small Node/Express API in `server/` that talks to MySQL 8, which runs in Docker by default. Setup steps are in `database/SETUP.md`.
- **No demo data or demo accounts.** The database starts empty except for brands, categories and suppliers. The first boss is created with `npm run create:boss`; products, staff and customers are created through the website.

## Commands

```bash
npm install             # install dependencies
npm run dev:all         # Vite + the Express API together (needs MySQL running + server/.env)
npm run dev:lan         # same, but Vite listens on the network (--host): a phone on the same Wi-Fi opens http://<laptop-ip>:5173
npm run dev             # Vite only (the shop shows "can't load products" without the API)
npm run setup:env       # create server/.env with random passwords (no-op if it exists)
npm run db:up           # start MySQL 8 in Docker (docker-compose.yml, port 3307); db:down / db:status / db:logs
npm run db:reset        # DELETE the Docker database volume and reload schema.sql + seed.sql (empty shop)
npm run create:boss     # create a boss account (asks for name/email/password in the terminal)
npm run create:staff    # same, for the shared staff (worker) account
npm run server          # API only, auto-restarts on change (node --watch server/index.js), port 4000
npm run build           # production build to dist/
npm run lint            # ESLint (browser globals for src/, Node globals for server/, scripts/, vite.config.js)
npm run export:catalog  # regenerate database/schema.sql + seed.sql
```

There is no test framework configured.

## Backend (server/)

- `server/index.js` is the Express app. It serves `/api/*` and `/uploads/*` (uploaded product photos in `server/uploads/products/`).
- In dev, Vite proxies `/api` and `/uploads` to `VITE_API_TARGET` (default `http://localhost:4000`; see `vite.config.js`).
- Config comes from `server/.env` (template: `server/.env.example`), loaded by `server/env.js`, which must be the first import.
- `server/db.js` holds the mysql2 pool (`decimalNumbers`, DATE columns as strings), plus `withTransaction()` and `logActivity()`. Use parameterised queries only.
- **Routes:**

  | File | Endpoints |
  |---|---|
  | `routes/catalog.js` | `GET /api/catalog` (active products + brands + `version`, public), `GET /api/catalog/version` (change fingerprint) |
  | `routes/auth.js` | `POST /api/auth/register` (customers), `POST /api/auth/login` (any role), `GET/PUT /api/auth/me` (name, phone), `POST /api/auth/password/code` (needs `currentPassword`; emails a 6-digit code, table `email_codes`, hash `sha256(userId:code)`, 10 min, 5 tries, 3 per 15 min, printed in the API terminal without SMTP in development → `{ sentTo (masked), minutes }`), `POST /api/auth/password` (`currentPassword`, `newPassword`, `code`; emails "password changed"), `POST/DELETE /api/auth/me/photo` (profile photo, 2 MB, saved to `server/uploads/avatars/` under a random name; the old file is deleted), `POST /api/auth/forgot`, `GET/POST /api/auth/reset` (forgot password, any role) |
  | `routes/orders.js` | `GET /api/orders/mine` (orders are placed through `routes/payments.js`; items carry the customer's `review` { rating, points }), `POST /api/orders/:orderNo/received` (customer: Shipped / Ready for pickup → Completed, `received_at`) |
  | `routes/points.js` | Customers: `GET /api/points` (`{ points, value, history }`), `POST /api/points/daily` (+`DAILY_LOGIN_POINTS` once per server day, ref `daily:YYYY-MM-DD` → `{ awarded, earned, points }`) |
  | `routes/reviews.js` | `GET /api/reviews/product/:sku` (public: `{ average, count, reviews }`, names as "Nurul A."), `POST /api/reviews` (customers, multipart: `orderNo`, `sku`, `rating` 1–5, `body`?, `photos` 0–5 (5 MB), `video` 0–1 (MP4/WebM/MOV, 30 MB); only for a Completed order, one per product per order; files in `server/uploads/reviews/`; awards `reviewPoints()` → `{ review, earned, points, value }`) |
  | `routes/payments.js` | Stripe. `GET /api/payments/config` (`{ enabled, publishableKey }`, public), `POST /api/payments/intent` (customers; `purpose` `order` / `stringing` / `repair`: checks the request, fixes the price, saves it in `payments` and creates a PaymentIntent in MYR → `{ clientSecret, paymentId, amount }`), `POST /api/payments/complete` (`{ paymentIntentId }`: checks the PaymentIntent with Stripe and writes the order / booking → `{ status, purpose, order \| booking }`), `POST /api/payments/webhook` (raw body, mounted in `index.js` before `express.json`; only with `STRIPE_WEBHOOK_SECRET`) |
  | `routes/bookings.js` | `GET /api/bookings/slots?date=&rackets=1\|2` (public; optional token → `full: [{ time, reason: "Taken" \| "Full" }]`), `GET /api/bookings/strings` (public), `POST /api/bookings` (customers; stringing with drop-off + `pickupDate`, or a repair as multipart with 1–5 `photos` and no date), `GET /api/bookings/mine`, `POST /api/bookings/:code/accept` (accept a repair price + book drop-off/pick-up), `POST /api/bookings/:code/decline`, `POST /api/bookings/:code/cancel` (Awaiting review / Quoted / Booked) |
  | `routes/addresses.js` | Customers only: the address book in `user_addresses`. `GET/POST /api/addresses`, `PUT/DELETE /api/addresses/:id`, `POST /api/addresses/:id/default`. Up to `MAX_ADDRESSES` (5); fields `label`, `line1`, `line2` (optional), `postcode` (5 digits in Malaysia, `postcodeOk()`), `city`, `state`, `country`. The first one is the default; removing the default promotes the oldest other one. Every change copies the default, joined by `formatAddress()`, into `users.address` (what checkout pre-fills) and answers `{ addresses, address }` |
  | `routes/notifications.js` | `GET /api/notifications` (latest 30 + unread), `POST /api/notifications/read` (`{ ids }` or `{ all: true }`) |
  | `routes/admin.js` | Every route needs a worker or boss token: staff, orders, bookings (`GET /bookings`, `POST /bookings/:code/quote` (price or not repairable), `POST /bookings/:code/status`, `POST /bookings/:code/pickup`), strings (`GET/POST /strings`, `PUT/DELETE /strings/:id`), products (add / edit / `DELETE`), product photos (`POST /products/:sku/image` replaces the main photo, `POST /products/:sku/images` adds several, `POST /products/:sku/images/:id/main`, `DELETE /products/:sku/images/:id`, `DELETE /products/:sku/image`), restock, history, activity |

- **Auth:**
  - One `users` table for everyone, with `role` customer / worker / boss. One sign-in; the role decides access.
  - `lib/token.js`: HMAC-signed tokens (JWT-like), keyed by `TOKEN_SECRET`. Valid 7 days for customers, 8 h for staff.
  - **Forgot password** (`routes/auth.js`, table `password_resets`): `/forgot` emails a link `APP_URL/reset-password?token=…` (32 random bytes; only the SHA-256 is stored), valid 30 min, once; a new request voids older links; max 3 per account per 15 min; same answer whether the email exists; locked accounts get nothing. Without SMTP (and not in production) the link is printed in the API terminal. `/reset` sets the password, voids the account's links, emails a "password changed" notice and logs staff resets (type `Staff`). Existing sign-in tokens stay valid until they expire.
  - `lib/password.js`: scrypt password hashes. `lib/http.js`: `requireAuth`, `requireRole(...)`, the `route()` async wrapper, `HttpError`, and validators (`email`, `newPassword`, `money`…).
- **Role rules are enforced server-side:**
  - Customers place orders; staff can't. Customers get 403 on `/api/admin/*`.
  - Workers (shown as "Staff"): move orders along or cancel them, manage products and stock, and change prices directly (no approval step). `GET /api/admin/orders` leaves out prices, costs and totals for workers, so they never see sales figures.
  - Boss (shown as "Admin 1"): sales, reads the activity log (every price change is logged there and in `price_history`), and controls the staff account (`PUT /api/admin/staff/:id` with `password` — staff accounts only — or `isActive`). Can't demote or lock themselves.
  - The boss can also do everything staff do (move orders along, restock, products and prices) from "Do staff work".
  - `DELETE /api/admin/products/:sku` removes a product for good (variants, specs, fit, stock and price history cascade). `order_items` keep their name/price snapshot with `product_id` set to NULL, so sales reports are unaffected.
  - Every `/api/admin/*` request re-checks in MySQL that the account is still active with the same role, so locking the staff account signs it out at once.
  - The shop uses one shared staff account (worker role). `POST /api/admin/staff` still exists but the UI no longer offers it.
  - Both staff roles may restock, add/edit products and upload images through the API, but only the worker's admin menu has those sections.
- **Orders** (`routes/orders.js`, `lib/orders.js`):
  - Checkout re-reads prices and stock from MySQL and locks the variant rows (`FOR UPDATE`).
  - In one transaction it writes `orders` + `order_items` (name, price and cost copied at sale time), decrements `product_variants.stock`, and adds `stock_movements` type `sale`.
  - Paid with Stripe first: `priceOrder()` fixes the lines and total (kept in `payments.payload`, so the customer gets the prices they paid), then `createOrder()` writes it once the payment succeeded. `payment_ref` is the PaymentIntent id (`pi_…`); `payment_method` / `card_last4` come from Stripe. Older orders have simulated `PAY-…` refs (`paymentMethod: "test"`).
  - Every order update reaches the customer in the bell **and** by email via `notifyOrderCustomer()`: placed (`orderPlacedNotice()`, the receipt, in `payments.js` for card and points-only orders), Packed, Shipped, Ready for pickup, Completed (staff, pickup) / received (customer; both invite a review), points earned from a review (`routes/reviews.js`), Cancelled.
  - Shipped (staff) picks a random courier from `COURIERS` and a tracking number in that courier's style (`randomTracking()`, demo), saves `courier`, `tracking_no`, `shipped_at`, and `notifyOrderCustomer()` sends a bell notification (link `/profile?tab=orders&order=…`) + email; the API answers `{ courier, trackingNo }` and the admin shows it (`shippedNotice()` in `format.js`). Ready for pickup and Cancelled notify too.
  - **Points** (`lib/points.js`, table `point_transactions` with unique (`user_id`, `ref`), balance in `users.points`): `awardPoints()` (INSERT IGNORE, so never twice) and `spendPoints()` (locks the user row). Rules in `src/constants.js`: `POINT_VALUE_RM` 0.10, `DAILY_LOGIN_POINTS`, `REVIEW_POINTS` (text 1, `MIN_REVIEW_PHOTOS`+ photos 3, video 5; they add up to `MAX_REVIEW_POINTS` 9), `reviewPoints()`, `pointsForOrder(subtotal, balance)` (points come off before SST; either total 0 or at least `MIN_CARD_PAYMENT` RM 2 left). Shop orders only: `usePoints` on the order intent; `priceOrder(…, balance)` stores `pointsUsed` / `pointsDiscount` in the payload and `createOrder()` spends them; total 0 → the order is placed at once with ref `PTS-…`, method `points`, no Stripe. Cancelling gives them back (ref `refund:ORD-…`).
  - Cancelling (Paid/Packed only) refunds through Stripe (`refundPayment()`, idempotency key `refund-order-<id>`, inside the transaction so a refused refund changes nothing) and returns the stock (movement type `return`).
- **Service bookings** (`routes/bookings.js`, `lib/bookings.js`, tables `bookings`, `booking_photos`, `booking_status_history`, `notifications`):
  - Flow `BOOKING_FLOW`: Booked → Received → In progress → Ready → Collected, or Cancelled (staff, with a reason; customers only while Booked). Staff can only move to the next step.
  - `BOOKING_SLOTS`, `SLOT_CAPACITY` (2 rackets per drop-off hour), `slotMinutes()`, `SAME_DAY_MINUTES` (60) and `sameDayPickupTime(dropOff)` (first opening hour ≥ drop-off + 1 h; 11 AM → 1 PM over lunch; null for 7 PM) live in `src/constants.js` and are shared with the server, as are the `SERVICES` fees (the fee is copied into the booking).
  - Two paths. **Stringing** (badminton or tennis, `sport` column) is booked at once for `rackets` (1–2, fee × rackets) with a drop-off slot and an **optional** pick-up `pickup_date` + `pickup_time` (both NULL = "we tell you when it's ready"). The pick-up costs `PICKUP_FEES` (`src/constants.js`: when ready 0, same day RM 5, a chosen day RM 3; `pickupFee(dropOffDate, pickupDate)`), once per booking: it is added to `fee` and kept in `pickup_fee` (stringing at booking; a repair's fee becomes price + pick-up fee in `acceptQuote()`, and the payment intent charges the same). A pick-up on the drop-off day is a **priority** job (`isPriority()`, returned as `priority`; admin badge, sorted first on the board). **Repairs** start as photos with no date: `REPAIR_FLOW` = Awaiting review → Quoted → then `BOOKING_FLOW`. Staff send a price (`quote_amount`, `quote_days`, `quote_note`; `fee` becomes the price) or answer "Not repairable"; the customer accepts (picks drop-off + pick-up at least `quote_days` later → Booked) or declines ("Declined"; staff may send a new price). A price is valid `QUOTE_VALID_DAYS` (7); `quoteExpired()` is computed, not stored. Ended statuses: `BOOKING_ENDED`.
  - Strings are staff-managed in table `string_options` (sport, `brand`, name, `price` (RM per set), `is_available`; seeded from `DEFAULT_STRINGS` `{ brand, name, price }`). Stringing costs `SERVICES` stringing `fee` (RM 10 labour) + the string price per racket, + the pick-up fee once; the booking keeps `string_price`. With 2 rackets, racket 2 may have its own string and tension (`stringType2` / `tension2` / `notes2` / `item2` in the request; columns `string_type_2`, `string_price_2`, `tension_2`, `notes_2`, `item_2`; both required for 2 rackets: the API answers 400 "Choose a string for racket 2."; the page starts racket 2 empty and lists what is missing in a "Before you can pay" callout, `missing`); `loadBookings()` returns `stringSets` [{ item, stringType, stringPrice, tension, notes }] per racket, shown via `src/stringingText.js` (`racketSets()`, `stringingSummary()`) in the History card, ticket and admin. The booking page has Racket 1 / Racket 2 tabs (`racketTab`) over the same string cards and tension guide. Staff (`POST/PUT /api/admin/strings` with `brand`, `name`, `price`) add any brand and edit prices (logged); new prices only affect new bookings. Stringing bookings must use a listed, available string for their sport (else 400 / 409); bookings keep the name as text, so renaming or removing a string doesn't touch them.
  - A drop-off hour belongs to **one customer** (stringing and repairs together): `checkSlot(db, date, time, userId, rackets)` locks the hour's rows (`FOR UPDATE`) and refuses it when another customer holds it ("Taken") or the customer's own rackets there would pass `SLOT_CAPACITY` ("Full"; a repair counts as 1). Cancelled / Declined / Not repairable bookings free the hour. Sundays, past times and dates more than 60 days ahead are refused; pick-up (optional) is a day + time from `BOOKING_SLOTS` (no Sunday, within 30 days of drop-off; same day only from `sameDayPickupTime()`; no capacity limit, customers may share it). `checkSchedule()` returns `pickup: null` when no pick-up is sent. Staff can move it (`/pickup` with `pickupDate` and optional `pickupTime`, history status "Pick-up changed").
  - Paid online with Stripe: stringing when booked, a repair when its price is accepted (both go through `routes/payments.js`; `POST /api/bookings` only takes repair requests, and `/accept` is gone). `paidColumns()` sets `payment_status = 'Paid'`, `paid_online`, `payment_ref`, `payment_method`, `card_last4`, `paid_at`. `extra_charge` (added when marking Ready/Collected) is paid at the counter: `amountDue()` = fee + extra − paid online. Cancelling a paid booking (customer or staff) calls `refundBooking()`: Stripe refund, `payment_status = 'Refunded'`, `refunded_at`.
  - **Stripe** (`lib/stripe.js`): keys `STRIPE_SECRET_KEY` / `STRIPE_PUBLISHABLE_KEY` (test keys) in `server/.env`; without them `/api/payments/intent` answers 503 and the site says online payment isn't set up. Nothing is written to `orders` / `bookings` until Stripe says the money was taken; `completePayment()` locks the `payments` row (browser and webhook may both call it), re-checks stock / slot / quote under lock, and refunds at once (status `refunded`, reason in `error`) if it can no longer be fulfilled.
  - Photos go to `server/uploads/bookings/` with random names.
  - Every change writes `booking_status_history` (who, when, note), an `activity_log` row (type `Booking`, staff changes) and, via `notifyCustomer()`, a `notifications` row plus an email.
  - Email: `lib/mail.js` (nodemailer) uses `SMTP_HOST/PORT/USER/PASS` and `MAIL_FROM` from `server/.env`. Without them emails are skipped; failures are only logged and never break the request.
- `lib/products.js` → `loadProducts()` returns products in the shape the frontend uses: `variants`, `specs` as `[label, value]`, and `fit` for the racket quiz. `admin: true` adds `id`, `costPrice`, `isActive`, variant ids, and `lastRestocked`.
- **Database:** `database/schema.sql` + `seed.sql` are generated by `scripts/export-catalog.mjs`. Never hand-edit them.
  - The seed is reference data only: `BRANDS` / `CATEGORIES` from `src/data/catalog.js` and `SUPPLIERS` from `src/admin/adminData.js`.
  - Stock lives in `product_variants.stock`. Every change also inserts a `stock_movements` row in the same transaction.
  - Re-running `schema.sql` drops all tables.
  - Changes for an existing database go in `database/migrations/` (e.g. `002-bookings.sql`, `003-profile-photo.sql`, `004-repair-quotes.sql`, `005-string-options.sql`, `006-password-resets.sql`, `007-product-images.sql`, `008-user-addresses.sql`, `009-stripe-payments.sql`, `010-reviews-points.sql`, `011-email-codes.sql`, `012-pickup-time.sql`, `013-rackets-per-booking.sql`, `014-pickup-fee.sql`, `015-string-prices.sql`, `016-second-racket.sql`, `017-racket-notes.sql`, `018-racket-names.sql`), run once as root; `schema.sql` already includes them for fresh installs.
- **Docker (default database setup):**
  - `docker-compose.yml` runs `mysql:8.0` as container `vse-mysql` on `127.0.0.1:3307`, with data in the `vse-mysql-data` volume. The npm scripts pass `--env-file server/.env`.
  - On first start, the init scripts run in order: `schema.sql`, `seed.sql`, then `database/docker/03-app-user.sql` (cuts `vse_app` back to SELECT/INSERT/UPDATE/DELETE).
  - Init scripts only run when the volume is empty, so use `db:reset` after regenerating SQL.
  - The non-Docker path uses `create-app-user.sql` instead.

## Architecture

- **Entry:** `index.html` → `src/main.jsx` → `src/App.jsx`.
  - `App.jsx` holds the `BrowserRouter`, all routes, and the shell: `NavBar`, `OfflineBanner`, `Footer` and `GlobalStyles`.
  - Providers, from outside in: `AuthProvider` → `CatalogProvider` → `ShopProvider`. `ShopProvider` is keyed by the signed-in user id, so each account gets a fresh cart.
  - `NavBar`'s `NAV_ITEMS` list must be updated alongside new routes.
- **Sign-in** (`src/auth/`):
  - `AuthProvider` keeps `{ token, user }` in `localStorage` (`vse_session`) and re-checks it with `/api/auth/me` on load.
  - `useAuth()` returns `{ user, token, status, login, register, logout, setUser }`. `user.avatar` is the profile photo URL or null; `<Avatar user size />` (ui.jsx) shows it or the first letter of the name, and `ProfilePhoto.jsx` changes/removes it (customer profile header, staff My account). Helpers `isStaff(user)` and `destinationFor(user, next)` live in `AuthContext.js`.
  - `/account` is the only sign-in page. After signing in or registering, boss and staff always go to `/admin`; customers go back to `?next=` (any page except `/admin` or `/account`), otherwise the homepage.
  - `/admin` sends signed-out visitors to sign in and customers to the homepage. `/profile` sends staff to `/admin`.
  - Role badges: boss = "Admin 1", worker = "Admin 2 · Staff".
  - Changing your own password: `components/ChangePasswordForm.jsx` (current + new + repeat → "Email me a code" → 6-digit code → "Change password"; "Send a new code" after 60 s), used in the profile's Account details and the admin's My account (`StaffSection.jsx`). The boss setting the staff account's password (`PUT /api/admin/staff/:id`) needs no code.
  - Signing out always asks first: `components/SignOutDialog.jsx` ("Sign out, Aina?", says the cart will be emptied when it has items) from the top bar, the phone menu and the admin sidebar. Only "Sign in again" after an admin loading error signs out straight away.
- **Live catalogue:**
  - `src/data/CatalogProvider.jsx` fetches `/api/catalog`, and pages read it with `useCatalog()`: `{ products, status: loading|live|error, reload }`.
  - There is no offline fallback; `OfflineBanner` shows an error when it fails.
  - It stays live: while the tab is visible it checks `/api/catalog/version` every 10 s (and on focus / tab shown) and reloads only when the fingerprint changes. `catalogVersion()` in `lib/products.js` covers products (count, ids, `updated_at`), stock per option, brands and gallery photos, so any add / edit / hide / remove / restock / sale / price change reaches every open shop page. Product edits always set `updated_at = NOW()` so spec-only edits count too.
  - Brands: `BRANDS` in `src/data/catalog.js` is only the seed list (incl. Venson, SKU code `VSE`). Staff can type a new brand in the product form (a text box with suggestions); `POST/PUT /api/admin/products` matches it by slug or name (any case) and otherwise inserts it into `brands` (multi-brand supplier) and logs it. `GET /api/catalog` returns `brands`, `useCatalog().brands` is the live list, and `registerBrands()` lets `brandName(slug)` know new names. `brandSlug(name)` is shared with the server.
  - `src/data/catalog.js` only holds `BRANDS`, `CATEGORIES`, `SPORTS` and helpers. Helpers take the list as a parameter: `getProduct(sku, list)`, `relatedProducts(p, n, list)`, `getRecommendation(answers, products)` (returns null when no rackets have `fit`).
  - `src/api.js` is the fetch wrapper. It throws `ApiError` with `status` 0 when the server is unreachable.
- **Routes → pages** (`src/pages/`):

  | Route | Page |
  |---|---|
  | `/` | Home (best sellers / new arrivals from `badge`, else latest products) |
  | `/products` | Shop grid with filters |
  | `/products/:sku` | `ProductDetailPage` |
  | `/booking` | Two paths: racket stringing (1–2 rackets, a drop-off day + time and an optional pick-up, booked at once; a one-line `bk-hour-note` on top: max 2 rackets per drop-off hour) or a repair request (photos only, priced by staff first). Pay at collection |
  | `/recommendation` | Racket quiz |
  | `/account` | Sign in / register (everyone); "Forgot password?" view (also `?mode=forgot`) |
  | `/checkout` | `CheckoutPage`: steps Delivery → Payment → Done. Left: delivery (pick-up, a saved address or one typed for this order) → "Continue to payment" → `<StripePayment>`; right: sticky order summary (on top on phones). Signed out → `/account?next=/checkout` |
  | `/payment-complete` | Stripe's return page after a bank redirect (`?payment_intent=…`, cleaned from the address bar): completes the payment and shows the order or booking |
  | `/reset-password` | Opened from the reset email (`?token=`, removed from the address bar at once): choose a new password, then back to `/account` |
  | `/profile` | Customer account. Tabs: Account details (first and default: details, password, and the address book: cards with Default badge / Edit / Make default / remove, and a step-by-step add/edit modal), Orders (`?tab=orders`), booking History (`?tab=history&booking=CODE`; repair prices to accept with a date or decline), Recommendations |
  | `/admin` | Staff dashboard |

- **Product images:**
  - New products default to `public/products/<SKU>.webp`. Admin uploads go to `server/uploads/products/` and are served at `/uploads/products/…`.
  - Up to `MAX_PRODUCT_PHOTOS` (8, `src/constants.js`) per product. The main photo stays in `products.image_url` (cards, cart, admin table); the others are rows in `product_images` (`sort_order`). `loadProducts()` returns `images` (main first) and, for admin, `photos` `[{ id, url }]` (the extras). Adding photos makes the first one the main photo when the product has no uploaded one yet. "Make main" swaps the two. Removing a photo deletes its file only when no other product uses it (duplicates share files). Every photo change sets `updated_at = NOW()`.
  - `ProductDetailPage` shows thumbnails when there is more than one photo, leaves out photos that fail to load, and opens `<Lightbox>` when the photo is clicked: a site-style white card (brand + name, "2 / 5" badge, close button), the photo on a light grey panel with white round arrows, zoom by clicking or − / 100% / + (`ZOOM_STEPS`), ← → keys and thumbnails; Esc or the backdrop closes it. Thumbnails on the page and in the viewer use `thumbStyle(selected)` from `theme.js` (teal border + `brandRing` when selected). The "Click to enlarge" hint is a light badge ("Tap to enlarge" on touch screens).
  - `ProductImage` in `src/shop/ShopUI.jsx` shows a branded placeholder when the file is missing.
- **Shop state** (`src/shop/`):
  - `ShopProvider.jsx` owns the cart, the order being checked out and the toast. It renders the cart drawer, sign-in modal and toast once for the whole app. `startCheckout(items, source)` (Buy now / the cart) stores `{ id, items, source }` (also in sessionStorage `vse_checkout`, `saveCheckout` / `loadCheckout` in `ShopContext.js`, so a refresh keeps it) and opens `/checkout`; `finishCheckout(order)` empties the cart (when it came from the cart), adds `placedOrder` and reloads the catalogue. `totalsFor()` / `SST_RATE` live in `ShopContext.js`.
  - Only customer accounts can shop: staff get a toast.
  - The sign-in modal calls `login()`. The action that was interrupted (add to cart, buy, open cart) is stored in `sessionStorage` (`vse_pending_action`) and resumed after the account switch remounts the provider.
  - Checkout loads `/api/addresses` and shows a "Deliver to" list (default picked first, or "Another address" typed for this order only); orders keep the address as text.
  - The checkout page follows cart edits ("Edit cart") until the payment step, then keeps the lines the payment is for. Without Stripe keys (`usePaymentsEnabled()` in `src/payments/usePayments.js`) checkout, stringing and repair acceptance show "Payments are offline" up front with the pay buttons disabled, and the admin shows a warning.
- **Payments in the browser** (`src/payments/`): `stripeClient.js` (`paymentConfig()`, `getStripe()` loads Stripe.js once with the key from the API, `startPayment()`, `completePayment()`, `STRIPE_APPEARANCE` in the site colours, `RETURN_PATH`), `StripePayment.jsx` (Payment Element + "Pay RM …"; `confirmPayment` with `redirect: "if_required"`, then `completePayment`; shows the test-card hint for `pk_test_` keys), `paymentText.js` (`paidWith()`: "card ending 4242", "FPX online banking"…). Used by `/checkout`, `BookingPage` (stage `"pay"` for stringing: payment on the left, booking summary on the right) and the History tab's `QuoteOffer` (accept → pick dates → pay). Payments that need a bank page come back to `/payment-complete` (`PaymentCompletePage`).
- **Shared shop components** (`src/shop/ShopUI.jsx`): `ProductCard`, `ProductImage`, `PriceTag`, `StockBadge`, `VariantPicker`, `QtyStepper`.
- **Admin area** (`/admin` → `src/pages/AdminPage.jsx`, modules in `src/admin/`):
  - `NAV` in `AdminPage` decides each role's sections:
    - Boss: Overview, Sales report, Complaints, Activity log, My account (with the staff account's password and lock). No Products or Orders: those are staff work.
    - Boss "Do staff work" button: switches the sidebar to `NAV.bossAsStaff` (the worker menu without My account) in the same session; "Back to Admin 1" returns. `go(id)` switches menus when a link points at the other one. Workers have no way up.
    - Worker: Today, Orders, Products & stock, Service bookings, My account. (No supplier purchase orders: deliveries are recorded with Restock.)
  - `useAdminStore(user, { token, onCatalogChange })` loads everything from the API (`fetchAdminData`). Actions are async API calls followed by a refresh, plus `onCatalogChange` (the shop's `reload`) when stock or prices change.
  - Notifications are derived from the data: new orders (boss), orders to pack (staff), plus a low-stock alert.
  - `adminData.js` holds constants only: order flows/statuses, `isRevenue`, `SUPPLIERS`, `costPrice()` (null when unknown), and a staff-name registry (`rememberUser` / `userName`). `TODAY` is fixed at load; use it, not `Date.now()`, for relative dates in render.
  - `analytics.js`: revenue **excludes SST** and points discounts (`subtotal − pointsDiscount`). Profit uses each order line's `unit_cost` at sale time, and `missingCost` flags lines without one.
  - `AdminUI.jsx` holds the stat tiles, `ColumnChart` / `BarList` (single series, `T.chart` colour), status badges, table cells and `NotConnectedYet`.
  - `ProductsSection.jsx` is the **Products & stock** page: the table (stock per option, price, last restocked, history), `RestockModal`, `StockHistoryDrawer`, `RemoveProductModal`, and the add / duplicate / edit form (options, specs, prices, photo, show/hide, racket-quiz `fit`).
    - The quick-add helpers live in `productHelpers.js`: `makeSku` (brand code + model, unique), `sportForCategory`, `optionPresets`, `specTemplate`, `specsWithFit`, `suggestedPrice` and the remembered markup (`vse_markup_percent` in localStorage).
    - The form's Photos section is a grid (Main label, Make main, Remove, "Add photos" with several files). A new product's photos are uploaded right after it is created; an existing product's changes are saved at once (`uploadImages` / `makeMainImage` / `removeImage` in the store). A duplicate can reuse the original's photos: `POST /api/admin/products` accepts an `image` path and an `images` list, but only paths under `/uploads/products/` or `/products/`. `StaffSection.jsx` holds `MyAccountSection` (own password; for the boss also the staff-account card).
- **Bookings in the admin:** `BookingsSection.jsx` has tabs Photo review (To review / Waiting for customer), Workshop board (one column per status, one-click "next step"), Finished and Strings (`StringsPanel.jsx`: add, rename, available / out-of-stock switch, remove, per sport; store actions `addString` / `updateString` / `removeString`). The drawer shows photos, timeline, the price form (`QuotePanel`), the pick-up date (`PickupPanel`), note, extra charge and collection. `store.bookings` comes from `GET /api/admin/bookings`; `useAdminStore` adds `slot` (a Date, null before a repair is booked) and `pickup`.
- **`src/components/SchedulePicker.jsx`** (props `rackets`, `minDays`) is the shared drop-off + pick-up picker: a drop-off `DayTimePicker` (calendar + Morning / Afternoon / Evening slots; "Taken" / "Full" / "Passed" from `/bookings/slots` with the sign-in token), then **Pick-up (Optional)** as three cards: When it's ready (default), Same day (Priority, only when `minDays` is 0) and Choose a day & time (a second `DayTimePicker` from the next open day, or `minDays` later). Value and helpers (`EMPTY_SCHEDULE`, `scheduleReady()`, `scheduleFields()`, `scheduleFee()`, `pickupSummary()`) in `src/bookingSchedule.js`: `{ date, time, pickupMode, pickup, pickupTime }`. Used by `BookingPage` (stringing) and the History tab (accepting a repair price).
- **Booking ticket:** `src/bookingTicket.js` (`hasTicket(b)` (a dated booking that isn't Cancelled / Declined / Not repairable), `ticketRows()`, `drawTicket()` draws a PNG on a canvas, no library; `downloadTicket()` saves `<CODE>-ticket.png`) and `components/BookingTicket.jsx` (`<BookingTicket>` on screen, `<TicketModal>` with "Download ticket"). Opened from the **Ticket** button on each History booking card, the booking page's confirmation and `/payment-complete`.
- **Points & reviews in the browser:** `src/points/` (`pointsApi.js`: `loadPoints`, `claimDailyPoint` (one shared request for 5 s so StrictMode's double effect doesn't lose the "awarded" answer), `pointsValue`; `PointsUI.jsx`: `HomePoints` (homepage card under the hero + daily pop-up) and `PointsEarnedPopup`). `src/reviews/ReviewUI.jsx`: `Stars`, `ReviewForm` (stars, text, photos, video, live "+n / 9" points guide) and `ProductReviews` (product page). The Orders tab shows tracking (copy button), "Order received", a review button per product once Completed, and the points pop-up after a review; `?order=ORD-…` scrolls to that order. Checkout has "Use my points" in the summary.
- **Customer notifications:** `NavBar` shows a bell for customers (`NotificationBell.jsx`, data from `useNotifications.js`, refreshed every minute and on focus). Links open `/profile?tab=history&booking=CODE`.
- **Not yet in MySQL:**
  - Complaints: the admin section shows `NotConnectedYet`.
  - Racket recommendation history is in `localStorage` (`vse_recommendations`, last 10). Each entry keeps `id`, every answer and the racket `sku`; the profile's Recommendations cards (with the racket's photo and today's price) open `/recommendation?saved=ID`, which `savedQuiz(id)` turns back into answers and re-matches against the live shop without saving again ("Your match has changed" when the racket differs; Edit answers / Retake leave the saved view). Entries saved before answers were kept can't be reopened.
- **Pages are large and self-contained.** They own their state with `useState` and define helper components at the bottom of the file. Multi-step flows use a stage/step variable, e.g. `BookingPage`'s `stage`: `"form" → "login" → "pay" (stringing) → "confirmed"`. Before sending a signed-out customer to sign in, `src/bookingDraft.js` keeps everything they entered: the choices (incl. the stringing drop-off time) in sessionStorage `vse_booking_draft`, and repair photos as files in IndexedDB (`vse_booking`). It is read without removing (StrictMode runs initialisers twice), kept for 3 hours, and cleared when the booking is sent or the form reset; the page then shows a "Welcome back" callout; the stringing / repair path follows the chosen service.
- **Recommendation engine** (`src/recommendation.js`, no React):
  - 3-step quiz (`QUIZ_STEPS`). Questions can be conditional via `showIf`.
  - Candidate rackets are badminton rackets with `fit` (the `racket_fit` table).
  - Weighted scoring in `scoreRacket()`: each criterion awards up to `max` points, and the match % is the share of all points.
  - To add a question, add it to `QUIZ_STEPS` and give it a criterion in `scoreRacket()`.
- **Cross-page URL params:**
  - `/booking?service=stringing&string=…&tension=…` pre-fills the booking form (`service` can be any `SERVICES` id; repairs open the repair path). The string must be an available one in `string_options` (otherwise the page shows a warning); the tension must match `TENSIONS` in `BookingPage` (built from `TENSION_GUIDE`: the levels, their tensions, benefit and tip per sport, shown by `<TensionGuide>`; strings are `<StringCard>`s). The booking page loads `/bookings/strings` on open and again on focus / tab shown.
  - `/products?search=…&sport=…&category=…&brand=…` pre-fills the shop filters.
  - `/account?mode=register&next=/path` opens registration and returns afterwards (only same-site paths, never `/admin` for customers).
- **Use-case references:** comments such as `UC-1 Normal Flow` / `Exception E.1` tie code to the project's use-case specification. Keep them when editing those flows.
- **Domain values:** prices are in RM, and checkout adds 6% SST. The server computes it in `routes/orders.js`; the display uses `SST_RATE` in `ShopProvider`.

## Styling conventions

- **Inline styles only.** There are no CSS files or CSS framework.
- **Theme:** `src/theme.js` holds the design system:
  - `T` colour tokens and `TONES` (neutral, brand, success, warning, danger, info) for badges, callouts and stat tiles.
  - `cardStyle`, `eyebrowStyle`, `primaryButton()` and `secondaryButton`.
  - Use these tokens instead of new hex values.
- **Icons:** `src/components/Icon.jsx` is an SVG icon component. Add new icons to `ICON_PATHS`; don't use emoji.
- **Shared UI kit:** `src/components/ui.jsx` provides `Button` (renders a router `Link` when given `to`), `Stepper`, `Field`, `Chip`, `Tabs`, `Logo`, `PageHeader`, `Card`, `IconBadge`, `Badge`, `Callout`, `EmptyState`, `Modal`, `Drawer` and `Lightbox` (full-screen photo viewer). Build pages from these rather than re-styling primitives.
- All pages use the new theme. The old `COLORS` tokens in `src/constants.js` are unused legacy.
- `SERVICES` (booking services; stringing's fixed fee, repairs' "from" price), `BOOKING_SLOTS`, `SLOT_CAPACITY`, `BOOKING_FLOW`, `REPAIR_FLOW`, `BOOKING_ENDED`, `QUOTE_VALID_DAYS`, `MAX_REPAIR_PHOTOS`, `isRepairService()`, `STRING_SPORTS`, `DEFAULT_STRINGS` (seed only) the points rules (`POINT_VALUE_RM`, `REVIEW_POINTS`, `reviewPoints()`, `pointsForOrder()`, `COURIERS`…) and the address helpers (`MAX_ADDRESSES`, `ADDRESS_LABELS`, `MALAYSIA_STATES`, `DEFAULT_COUNTRY`, `formatAddress()`, `postcodeOk()`) live in `src/constants.js` and are shared by the homepage, the booking page, the admin and the API.
- **CSS that can't be inline** (hover/focus states, animations, `prefers-reduced-motion`, `@media`):
  - Site-wide `ui-*` rules live in `src/components/GlobalStyles.jsx`. `shop-*` rules live in `ShopUI.jsx` / `ShopProvider.jsx`.
  - Page-specific rules live in a `<style>` block at the bottom of the page (`BOOKING_CSS`, `HOME_CSS`, `ACCOUNT_CSS`, `RECOMMENDATION_CSS`, `PRODUCTS_CSS`, `DETAIL_CSS`, `ADMIN_CSS`) with page-prefixed classes (`bk-*`, `hm-*`, `acc-*`, `rc-*`, `pr-*`, `pd-*`, `ad-*`, `pf-*`).
  - Rules need `!important` to override inline styles.
- Non-component helpers must live in `.js` files (e.g. `money`/`cartKey` in `ShopContext.js`, `isStaff` in `AuthContext.js`, `optionLabel` in `catalog.js`), because the `react-refresh` lint rule expects `.jsx` files to export only components.
- Layout uses a centred container: `maxWidth: 1100, margin: "0 auto", padding: "0 1.5rem"` (the shop grid uses 1200).
