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
npm run dev             # Vite only (the shop shows "can't load products" without the API)
npm run setup:env       # create server/.env with random passwords (no-op if it exists)
npm run db:up           # start MySQL 8 in Docker (docker-compose.yml, port 3307); db:down / db:status / db:logs
npm run db:reset        # DELETE the Docker database volume and reload schema.sql + seed.sql (empty shop)
npm run create:boss     # create a boss account (asks for name/email/password in the terminal)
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
  | `routes/catalog.js` | `GET /api/catalog` (active products, public) |
  | `routes/auth.js` | `POST /api/auth/register` (customers), `POST /api/auth/login` (any role), `GET/PUT /api/auth/me`, `POST /api/auth/password` |
  | `routes/orders.js` | `POST /api/orders` (customers only), `GET /api/orders/mine` |
  | `routes/admin.js` | Every route needs a worker or boss token: staff, orders, products, restock, price requests, activity |

- **Auth:**
  - One `users` table for everyone, with `role` customer / worker / boss. One sign-in; the role decides access.
  - `lib/token.js`: HMAC-signed tokens (JWT-like), keyed by `TOKEN_SECRET`. Valid 7 days for customers, 8 h for staff.
  - `lib/password.js`: scrypt password hashes. `lib/http.js`: `requireAuth`, `requireRole(...)`, the `route()` async wrapper, `HttpError`, and validators (`email`, `newPassword`, `money`…).
- **Role rules are enforced server-side:**
  - Customers place orders; staff can't. Customers get 403 on `/api/admin/*`.
  - Workers (shown as "Staff"): move orders along or cancel them, create price change requests. `GET /api/admin/orders` leaves out prices, costs and totals for workers, so they never see sales figures.
  - Boss (shown as "Admin 1"): sales, reviews price requests, reads the activity log, and controls the staff account (`PUT /api/admin/staff/:id` with `password` — staff accounts only — or `isActive`). Can't demote or lock themselves.
  - The boss can also do everything staff do (move orders along, restock, products). Price change requests stay worker-only; the boss changes prices directly.
  - Every `/api/admin/*` request re-checks in MySQL that the account is still active with the same role, so locking the staff account signs it out at once.
  - The shop uses one shared staff account (worker role). `POST /api/admin/staff` still exists but the UI no longer offers it.
  - Both staff roles may restock, add/edit products and upload images through the API, but only the worker's admin menu has those sections.
- **Orders** (`routes/orders.js`, `lib/orders.js`):
  - Checkout re-reads prices and stock from MySQL and locks the variant rows (`FOR UPDATE`).
  - In one transaction it writes `orders` + `order_items` (name, price and cost copied at sale time), decrements `product_variants.stock`, and adds `stock_movements` type `sale`.
  - Payment is simulated: card format + Luhn + expiry are checked, and only `card_last4` is stored.
  - Cancelling (Paid/Packed only) refunds and returns the stock (movement type `return`).
- `lib/products.js` → `loadProducts()` returns products in the shape the frontend uses: `variants`, `specs` as `[label, value]`, and `fit` for the racket quiz. `admin: true` adds `id`, `costPrice`, `isActive`, variant ids, `lastRestocked` and `pendingRequest`.
- **Database:** `database/schema.sql` + `seed.sql` are generated by `scripts/export-catalog.mjs`. Never hand-edit them.
  - The seed is reference data only: `BRANDS` / `CATEGORIES` from `src/data/catalog.js` and `SUPPLIERS` from `src/admin/adminData.js`.
  - Stock lives in `product_variants.stock`. Every change also inserts a `stock_movements` row in the same transaction.
  - Re-running `schema.sql` drops all tables.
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
  - `useAuth()` returns `{ user, token, status, login, register, logout, setUser }`. Helpers `isStaff(user)` and `destinationFor(user, next)` live in `AuthContext.js`.
  - `/account` is the only sign-in page. After signing in or registering, boss and staff always go to `/admin`; customers go back to `?next=` (any page except `/admin` or `/account`), otherwise the homepage.
  - `/admin` sends signed-out visitors to sign in and customers to the homepage. `/profile` sends staff to `/admin`.
  - Role badges: boss = "Admin 1", worker = "Admin 2 · Staff".
- **Live catalogue:**
  - `src/data/CatalogProvider.jsx` fetches `/api/catalog`, and pages read it with `useCatalog()`: `{ products, status: loading|live|error, reload }`.
  - There is no offline fallback; `OfflineBanner` shows an error when it fails.
  - `src/data/catalog.js` only holds `BRANDS`, `CATEGORIES`, `SPORTS` and helpers. Helpers take the list as a parameter: `getProduct(sku, list)`, `relatedProducts(p, n, list)`, `getRecommendation(answers, products)` (returns null when no rackets have `fit`).
  - `src/api.js` is the fetch wrapper. It throws `ApiError` with `status` 0 when the server is unreachable.
- **Routes → pages** (`src/pages/`):

  | Route | Page |
  |---|---|
  | `/` | Home (best sellers / new arrivals from `badge`, else latest products) |
  | `/products` | Shop grid with filters |
  | `/products/:sku` | `ProductDetailPage` |
  | `/booking` | Stringing/repair booking (not saved yet, see phase 2) |
  | `/recommendation` | Racket quiz |
  | `/account` | Sign in / register (everyone) |
  | `/profile` | Customer account: orders, details, password, saved recommendations |
  | `/admin` | Staff dashboard |

- **Product images:**
  - New products default to `public/products/<SKU>.webp`. Admin uploads go to `server/uploads/products/` and are served at `/uploads/products/…`.
  - `ProductImage` in `src/shop/ShopUI.jsx` shows a branded placeholder when the file is missing.
- **Shop state** (`src/shop/`):
  - `ShopProvider.jsx` owns the cart, checkout and toast. It renders the cart drawer, sign-in modal, checkout modal and toast once for the whole app.
  - Only customer accounts can shop: staff get a toast.
  - The sign-in modal calls `login()`. The action that was interrupted (add to cart, buy, open cart) is stored in `sessionStorage` (`vse_pending_action`) and resumed after the account switch remounts the provider.
  - Checkout posts to `/api/orders` and reloads the catalogue (stock changed).
- **Shared shop components** (`src/shop/ShopUI.jsx`): `ProductCard`, `ProductImage`, `PriceTag`, `StockBadge`, `VariantPicker`, `QtyStepper`.
- **Admin area** (`/admin` → `src/pages/AdminPage.jsx`, modules in `src/admin/`):
  - `NAV` in `AdminPage` decides each role's sections:
    - Boss: Overview, Sales report, Complaints, Price approvals, Activity log, My account (with the staff account's password and lock). No Products or Orders: those are staff work.
    - Boss "Do staff work" button: switches the sidebar to `NAV.bossAsStaff` (the worker menu without Prices) in the same session; "Back to Admin 1" returns. `go(id)` switches menus when a link points at the other one. Workers have no way up.
    - Worker: Today, Orders, Inventory, Products, Prices, Supplier purchases, Service bookings, My account.
  - `useAdminStore(user, { token, onCatalogChange })` loads everything from the API (`fetchAdminData`). Actions are async API calls followed by a refresh, plus `onCatalogChange` (the shop's `reload`) when stock or prices change.
  - Notifications are derived from the data: pending approvals, orders to pack, reviewed requests.
  - `adminData.js` holds constants only: order flows/statuses, `isRevenue`, `SUPPLIERS`, `costPrice()` (null when unknown), and a staff-name registry (`rememberUser` / `userName`). `TODAY` is fixed at load; use it, not `Date.now()`, for relative dates in render.
  - `analytics.js`: revenue **excludes SST**. Profit uses each order line's `unit_cost` at sale time, and `missingCost` flags lines without one.
  - `AdminUI.jsx` holds the stat tiles, `ColumnChart` / `BarList` (single series, `T.chart` colour), status badges, table cells and `NotConnectedYet`.
  - `ProductsSection.jsx` is the add / duplicate / edit form: options, specs, photo, show/hide, and racket-quiz `fit` for badminton rackets.
    - The quick-add helpers live in `productHelpers.js`: `makeSku` (brand code + model, unique), `sportForCategory`, `optionPresets`, `specTemplate`, `specsWithFit`, `suggestedPrice` and the remembered markup (`vse_markup_percent` in localStorage).
    - A new product's photo is uploaded right after it is created. A duplicate can reuse the original's photo: `POST /api/admin/products` accepts an `image` path, but only one under `/uploads/products/` or `/products/`. `StaffSection.jsx` holds `MyAccountSection` (own password; for the boss also the staff-account card).
- **Not yet in MySQL (phase 2: steps 2–3 of the current plan):**
  - Service bookings: `BookingPage` still has hard-coded `BOOKED` slots and a fake payment step, and doesn't save.
  - Complaints, supplier purchase orders: admin sections show `NotConnectedYet`.
  - Racket recommendation history is in `localStorage` (`vse_recommendations`).
- **Pages are large and self-contained.** They own their state with `useState` and define helper components at the bottom of the file. Multi-step flows use a stage/step variable, e.g. `BookingPage`'s `stage`: `"form" → "login" → "payment" → "confirmed"`.
- **Recommendation engine** (`src/recommendation.js`, no React):
  - 3-step quiz (`QUIZ_STEPS`). Questions can be conditional via `showIf`.
  - Candidate rackets are badminton rackets with `fit` (the `racket_fit` table).
  - Weighted scoring in `scoreRacket()`: each criterion awards up to `max` points, and the match % is the share of all points.
  - To add a question, add it to `QUIZ_STEPS` and give it a criterion in `scoreRacket()`.
- **Cross-page URL params:**
  - `/booking?service=stringing&string=…&tension=…` pre-fills the booking form. Values must match `STRING_TYPES` / `TENSIONS` in `BookingPage`.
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
- **Shared UI kit:** `src/components/ui.jsx` provides `Button` (renders a router `Link` when given `to`), `Stepper`, `Field`, `Chip`, `Tabs`, `Logo`, `PageHeader`, `Card`, `IconBadge`, `Badge`, `Callout`, `EmptyState`, `Modal` and `Drawer`. Build pages from these rather than re-styling primitives.
- All pages use the new theme. The old `COLORS` tokens in `src/constants.js` are unused legacy.
- `SERVICES` (booking services and fees) lives in `src/constants.js` and is shared by the homepage hero card and the booking page.
- **CSS that can't be inline** (hover/focus states, animations, `prefers-reduced-motion`, `@media`):
  - Site-wide `ui-*` rules live in `src/components/GlobalStyles.jsx`. `shop-*` rules live in `ShopUI.jsx` / `ShopProvider.jsx`.
  - Page-specific rules live in a `<style>` block at the bottom of the page (`BOOKING_CSS`, `HOME_CSS`, `ACCOUNT_CSS`, `RECOMMENDATION_CSS`, `PRODUCTS_CSS`, `DETAIL_CSS`, `ADMIN_CSS`) with page-prefixed classes (`bk-*`, `hm-*`, `acc-*`, `rc-*`, `pr-*`, `pd-*`, `ad-*`, `pf-*`).
  - Rules need `!important` to override inline styles.
- Non-component helpers must live in `.js` files (e.g. `money`/`cartKey` in `ShopContext.js`, `isStaff` in `AuthContext.js`, `optionLabel` in `catalog.js`), because the `react-refresh` lint rule expects `.jsx` files to export only components.
- Layout uses a centred container: `maxWidth: 1100, margin: "0 auto", padding: "0 1.5rem"` (the shop grid uses 1200).
