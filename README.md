# VSE Sport Centre

An online shop and service-booking website for **VSE Sport Centre**, a badminton and tennis equipment store with a racket stringing and repair service in Parit Raja, Johor. This is a degree project.

Customers can browse and buy equipment, book stringing or repair services, and take a quiz that recommends a badminton racket. Shop staff and the owner manage products, stock, orders and prices in an admin portal.

## Features

**Customers**
- Browse the shop with filters for sport, category, brand, price and availability (a row of dropdown buttons above the products, e.g. “Brand: All brands”; each opens a small menu of options, and there is no side panel, so the products use the full width; the default sort, Featured, lists all rackets first) and search, and view product details with options (size, grip, colour), specifications, live stock and a photo gallery: click a photo to see it full screen and zoom in. Open shop pages update by themselves (within about 10 seconds) when staff add, restock, re-price, hide or remove products.
- Each product page has a **Back** button (top right) to return to the page you came from before looking at products: after browsing from product to product it skips them all and goes straight back to the shop list, search or page you started from (or the shop, when the product was opened from a link). On phones the product page is compacted (smaller photo, one swipeable row of thumbnails, smaller text and cards, two related products per row) so more of it fits on the screen, like the laptop view. On phones the whole site follows a shopping-app layout: a bottom tab bar (Home, Shop, Book, Finder, Me), a search box in the top bar and a compact two-column product grid.
- Add to cart and check out on a full **checkout page** (Delivery → Payment → Done, with the order summary alongside): delivery to a saved address or in-store pickup, then pay online with **Stripe** (card, or FPX online banking when the Stripe account offers it). Card details go straight to Stripe and never reach the shop's server. Cancelled orders are refunded through Stripe.
- **Homepage** in a sports-brand style: a full-width slider of featured rackets (with the shop slide first), Browse by sport, Shop by category, "New badminton" / "New tennis" feature blocks, Best sellers and New arrivals, and a Racket finder banner. It fills itself from the shop's products and only uses product photos with a plain white background. The **top bar** (a dark info strip with the opening hours, then uppercase links), the **footer** (dark, with a *Book stringing* call to action; not shown in the boss / staff admin) and the **sign-in page** (a dark panel with a racket from the shop next to the form) use the same style.
- Follow each order: when the shop ships it, the customer gets the **courier and tracking number** (bell + email). Press **Order received** when it arrives (or after collecting a pickup order), then **review each product** with stars, text, photos and a video. Reviews show on the product page; **See my review** on the order opens the product page with your review in a popup, where you can **edit** it (stars, text, photos, video; points are worked out again) or **delete** it (its points are taken back).
- **Points** (1 point = RM 0.10 off a shop order): +1 for the first visit each day (a pop-up on the homepage), and per product review text +1, at least 2 photos +3, a video +5 (up to 9). The balance shows on the homepage; at checkout **Use my points** lowers the total, or pays for the whole order with no card. Cancelled orders give the points back.
- Create an account (with a show/hide button on every password box, and an eye button on **My account → Password** that shows your saved password; signing out asks "Sign out?" first, and warns that the cart will be emptied), give a preferred name ("What should we call you?", used in every greeting), add a profile photo and a background picture behind it (moved, zoomed and made darker or lighter in an editor before it is saved), track orders, edit account details and keep up to 5 delivery addresses (entered step by step: street, area, postcode, city, state, country), then pick one at checkout.
- **Changing your password** (customers in My account, staff in the admin) needs your current password and a **6-digit code emailed to you** (works once, for 10 minutes, 5 tries), and you get a "password changed" email afterwards.
- **My account** shows each detail (photo, name, email, phone, password) with an **Edit** button. **Changing your email** needs permission from your current email: a 6-digit code is sent there (works once, for 10 minutes, only for the new address you typed); afterwards both the old and the new address get a notice.
- **Wallet** (My account → Account details): money the shop returns for a cancelled booking (the boss or staff choose **the card** or **the customer's wallet** when they cancel a booking paid online). Spend it at checkout (**Use my wallet**, shop orders) or **withdraw** it (from RM 10: bank details, then the boss pays it by bank transfer or cash and marks it paid, or rejects it and the money goes back). **My account → Orders & bookings** shows shop orders and service bookings together, or one kind at a time.
- **Light and dark mode** for the whole site: the sun / moon button in the top bar, or **My account → Appearance**. The choice is remembered on that device.
- Every update about an order or booking appears in the website's notification bell **and** is emailed: order placed (receipt), packed, shipped (courier + tracking number), ready for pickup, received (with a review invite), points earned from a review, cancelled/refunded, and every booking step.
- **Continue with Google** on the sign-in page (customers; the button sits under the email form and the Sign Up link): one click with a Google account, no password. The first time it creates the customer account (or links an existing one with the same email). Shown once `GOOGLE_CLIENT_ID` is set in `server/.env` (see `database/SETUP.md`); staff keep signing in with their password.
- **Forgot password?** on the sign-in page emails a 6-digit code (valid 10 minutes); the customer types it on the same page with a new password, no link to open. It works for customers, staff and the boss.
- Take the racket recommendation quiz: a 3-step questionnaire with weighted scoring that suggests matching badminton rackets. Name a result ("Who is this for?") to keep results for family or friends. The result shows **the racket you need** (balance, weight, shaft, level, budget) and the shop's matching rackets with live stock: tap one in stock to open it and buy, or see **Stock finished** for sold-out ones (a sold-out best match points you to the closest racket in stock). Past results are listed under **My account → Recommendations** with the racket's photo and today's price; open any of them again (older ones as a summary), rename or delete them.
- **Racket stringing** (badminton or tennis): **RM 10 labour per racket + the string you choose**. The strings are the shop's own string products (**Products & stock**, category *Strings*), picked from a **dropdown button** ("Choose a string"; the list shows each string's brand, shop price and how many colours are in stock, and the button then shows your pick), then a **colour** dropdown (out-of-stock colours can't be picked), an optional **new grip** (1 per racket: tick *Add grip*, then brand and colour from the shop's grips for that sport, at the shop price), and a tension from a **tension guide** by playing level (badminton: Beginner 20–22 lbs, Beginner – Intermediate 23–24, Intermediate 25–26 (recommended), Advanced 27–28, Professional / Advanced 29–30; tennis: 40–45 power & comfort, 46–50 balanced (recommended), 51–55 control, 56–60 firm; 48–52 suggested for beginner to intermediate), **1 or 2 rackets** (labour + string each; with 2, *Racket 1 / Racket 2* tabs let each racket have its own optional model name, string, tension and notes (shown under each racket in the booking summary); racket 2 starts empty and the payment button stays disabled until both rackets have a string and tension; *Same as racket 1* copies it), a **drop-off** (calendar + time) and an **optional pick-up**: *When it's ready* (we notify you, free), *Same day* (ready 1 hour after drop-off, shown to staff as a **priority** job, **+RM 5**) or *Choose a day & time* (**+RM 3**). The pick-up fee is charged once per booking, for repairs too. Then pay online with Stripe.
- **One customer per drop-off hour, up to 2 rackets.** Another customer's hour shows as *Taken*; 3 or more rackets need another hour (3–4 rackets = 2 hours). Pick-up times can be shared.
- **One stock for strings and grips:** the stringing form, the stringing grips, the racket-repair *Add string / Add grip* choices and the product pages all use the same Products & stock numbers. A paid booking (stringing, or an accepted repair price) takes its string(s) / grip out of stock (shown in the stock history as *Booking VSE-…*); cancelling, or a no-show, puts them back.
- **Missed drop-off (stringing):** if you don't bring your racket(s) in at the drop-off time you booked, the **RM 10 labour per racket is kept** (the hour was held for you). Staff then cancel the booking as a **no-show** and Stripe refunds the rest (the string price and any pick-up fee). The booking page warns about this under the *max 2 rackets* notice and again on the payment step (with your amounts). Once the drop-off time has passed you can't cancel the booking online for a full refund.
- **Booking ticket:** every booked job has a ticket (code, drop-off, pick-up, string or repair, payment). Open it with the **Ticket** button on the booking in My Profile → History (or right after booking) and **download** it as an image (`VSE-XXXXXX-ticket.png`) to keep on your phone or computer.
- **Repairs** (badminton racket from RM 40, shoes from RM 20): send up to 5 photos of the damage first, with no date. **Racket repairs are for cracked frames only, with 1 or 2 cracks** (more can't be repaired safely); you can also tick **Add string** and / or **Add grip** and pick the **brand and colour** from dropdowns (the shop's strings and grips in stock); their shop prices are added to the repair price. Shoes: pick what's wrong (sole, stitching, insole…). The shop replies with a price; accept it, pick your drop-off and pay online, or decline it. **Badminton rackets take 2–3 weeks and shoes 1–3 days**: there is no pick-up date to choose, the shop notifies you (bell + email) when it's ready to collect. Extra work found during the job is paid at the counter; cancelling a paid booking refunds it.
- Follow each booking in **My Profile → History** (repairs: Photos sent → Price → Booked → Dropped off → Being worked on → Ready → Collected) and get a notification in the top-bar bell, plus an email, whenever the shop updates it. When a job is **Ready** and already paid, press **I've collected it** after picking it up to mark it **Collected** yourself (if something is still due at the counter, the shop marks it collected when you pay).

**Admin portal**, with one sign-in for everyone; the account's role decides what it can see:

| Role | Shown as | Can do |
|---|---|---|
| Boss | Boss section | Business overview per **day, month or year** (total income from shop sales and services, each compared with the period before, income chart, best sellers, where the money came from, what needs attention), sales report for a day, month, year or all time (revenue, profit, best sellers), **Complaints** from customers (only the boss sees who sent them; share one with the staff section, without the customer's name, so staff can give their side; reply to the customer to close it), activity log (including every price change and who made it), pay or reject customers' wallet **withdrawals**, control the staff account (set its password, change its email, lock or unlock it), change their own email (a confirmation pop-up first). **Do staff work** switches to the staff menu without signing out. |
| Staff | Staff section | Daily tasks, pack and ship orders, a **Service bookings** page (price repairs from their photos or mark them not repairable, a compact **Workshop** job list (one short row per job so 20+ jobs a day fit on one screen; tabs To receive / In workshop / Ready / Needs attention with counts, Today / Tomorrow filter, same-day and late jobs first, one-click next step, tick several jobs to move them together), change the pick-up day and time, add a note or extra charge, mark collected and paid, and a **Strings & grips** tab showing the string / grip stock per colour that customers choose from), and one **Products & stock** page (also where strings and grips are added and restocked, categories *Strings* and *Grips*, one option per colour): stock per option, restock, stock and price history, add (quick-add form; pick a brand or type a new one; up to 8 photos per product), duplicate, edit (including prices and photos) and remove products. A **Reviews** page (every customer review by day, month, year or all time; reply to each one there or on the product page, where the reply shows under the review) and **Complaints** the boss shared (write their side for the boss). Alerts with shortcut buttons for new reviews and shared complaints. Staff **cannot** see sales figures. |

The shop logo is `public/logo.png` (black on a transparent background) and the browser tab icon is `public/favicon.png`; replace those two files to change the branding. Buttons and accents are black to match; the colours are tokens in `src/theme.js`.

## Tech stack

| Part | Technology |
|---|---|
| Frontend | React 19, Vite 8, React Router 7, plain JavaScript (JSX) and inline styles |
| Backend | Node.js and Express 5 REST API (`server/`) |
| Database | MySQL 8, running in Docker |
| Auth | One `users` table with roles, scrypt password hashing, HMAC-signed tokens, emailed 6-digit codes (only a hash is stored) |
| Email | Nodemailer over SMTP (optional, e.g. Gmail with an app password) |

## Getting started

### What you need
- [Node.js](https://nodejs.org/) 20 or newer
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (it runs the MySQL database)

### Setup (first time)

```bash
npm install            # install dependencies
npm run setup:env      # create server/.env with random passwords (kept out of git)
npm run db:up          # start MySQL 8 in Docker on port 3307 and build the tables
npm run create:boss    # create the owner (Boss section) account; you choose the email and password
npm run create:staff   # create the shared staff (Staff section) account
npm run dev:all        # start the website and the API together
```

Open **http://localhost:5173**.

The shop starts **empty**: only the brands, categories and suppliers are loaded. Sign in as staff (or as the boss, with **Do staff work**) to add the products. Customers register on the website.

For a step-by-step guide, including MySQL Workbench, see [database/SETUP.md](database/SETUP.md).

### Email
Order and booking updates are always shown in the customer's notification bell. To also send them by email, and to send the **forgot-password, password-change and email-change codes**, fill in the `SMTP_*` lines in `server/.env` (Gmail: create an [app password](https://myaccount.google.com/apppasswords) and use `smtp.gmail.com`, port `465`), then restart the API. Leave them empty to turn email off; while developing, forgot-password links and password- and email-change codes are then printed in the API terminal instead. `APP_URL` (default `http://localhost:5173`) is the website address used in those links.

### Online payments (Stripe)
Shop orders, stringing bookings and accepted repair prices are paid with Stripe. Create a free Stripe account, switch on **Test mode**, open **Developers → API keys**, and paste the publishable key (`pk_test_…`) and secret key (`sk_test_…`) into `STRIPE_PUBLISHABLE_KEY` / `STRIPE_SECRET_KEY` in `server/.env`, then restart the API. Use **test keys only**. Without keys the website says online payment isn't set up.

To test, pay with card **4242 4242 4242 4242**, any future expiry date and any CVC (no real money is taken; [more test cards](https://docs.stripe.com/testing), e.g. `4000 0000 0000 0002` is declined). Payments appear in the Stripe dashboard, and refunds from cancelled orders and bookings too.

Optional: with the [Stripe CLI](https://docs.stripe.com/stripe-cli), `stripe listen --forward-to localhost:4000/api/payments/webhook` prints a `whsec_…` secret for `STRIPE_WEBHOOK_SECRET`, so a payment still completes if the customer closes the tab right after paying.

### Customer on a phone, admin on the laptop
Each browser keeps its own sign-in, so you can be a customer on your phone and staff on your laptop at the same time, both using the same live data. Start with `npm run dev:lan` instead of `dev:all`, put both devices on the same Wi-Fi, and on the phone open `http://<laptop-ip>:5173` (the "Network" address Vite prints, or the Wi-Fi IPv4 address from `ipconfig`). If Windows asks, allow Node.js through the firewall. Only do this on your own Wi-Fi: anyone on the same network can open the site while it runs. Stripe test payments work on the phone too.

## Commands

| Command | What it does |
|---|---|
| `npm run dev:all` | Website and API together (needs MySQL running) |
| `npm run dev:lan` | Same, but phones and other devices on your Wi-Fi can open it too (see below) |
| `npm run dev` | Website only |
| `npm run server` | API only, restarts on file changes (port 4000) |
| `npm run build` | Production build into `dist/` |
| `npm run lint` | Check the code with ESLint |
| `npm run setup:env` | Create `server/.env` (does nothing if it already exists) |
| `npm run db:up` / `db:down` | Start or stop the database (data is kept) |
| `npm run db:status` / `db:logs` | Database status and recent log lines |
| `npm run db:reset` | **Deletes all data** and rebuilds an empty shop |
| `npm run create:boss` | Create an owner (Boss section) account |
| `npm run create:staff` | Create the shared staff (Staff section) account |
| `npm run export:catalog` | Regenerate `database/schema.sql` and `seed.sql` |

## Project structure

```
src/
  pages/         one file per page (Home, Products, Product detail, Checkout, Payment complete, Booking, Recommendation, Account, Reset password, Profile, Admin)
  payments/      Stripe payment form, Stripe.js loader and payment wording
  points/        points balance card, daily pop-up and "points earned" pop-up
  reviews/       product review form, star rating and the reviews list
  admin/         admin portal sections, data store and analytics
  shop/          cart, checkout and shared product components
  auth/          sign-in state (AuthProvider, useAuth)
  data/          live catalogue from the API, plus brands and categories
  components/    navigation bar, footer, icons and the shared UI kit
  recommendation.js   racket quiz and scoring engine
  theme.js       colours and shared styles (dark panels are black)
server/
  index.js       Express app
  routes/        catalog, auth, addresses, orders, payments (Stripe), points, reviews, bookings, complaints, notifications, admin
  lib/           passwords, tokens, validation, email, product / order / booking loaders
  uploads/       product, booking, profile and background photos (not in git)
database/
  schema.sql     all tables (generated, don't edit by hand)
  seed.sql       brands, categories and suppliers
  migrations/    SQL to bring an older database up to date (002-bookings.sql … 024-password-reveal.sql)
  SETUP.md       database setup guide
scripts/         create-env, create-boss (also creates the staff account), export-catalog
docker-compose.yml   the MySQL 8 container
```

## Database

There are 26 tables in five groups:

- **Users:** `users`, for customers, staff and the boss, with a `role` column (and the customer's points balance); `point_transactions` (every point earned or spent, never twice for the same thing); `wallet_transactions` + `wallet_withdrawals` (the customer's wallet in RM and the withdraw requests); `email_codes` (the 6-digit codes for changing a password: only a hash, when it expires, tries); `user_addresses` (each customer's saved delivery addresses, up to 5, one of them the default); `password_resets` (forgot-password links: only a hash of each link, when it expires and whether it was used).
- **Catalogue:** `products`, `product_variants` (stock per option), `product_specs`, `product_images` (extra photos for the gallery), `brands`, `categories`, `suppliers`, `racket_fit` (quiz data).
- **Sales:** `orders` (with the Stripe payment reference, courier and tracking number, and points used), `product_reviews` + `review_media` (one review per product per order, with photos and a video, and the shop's reply), `order_items` (price and cost copied at the time of sale), `stock_movements` (every stock change), `payments` (each Stripe payment in progress and what it is for; the order or booking is created once it succeeds).
- **Services:** `bookings` (stringing and repairs: drop-off slot, rackets, optional pick-up day and time, the repair price and its status), `booking_photos`, `booking_status_history` (every step, who and when), `notifications` (the customer's bell), `complaints` (customer complaints, whether the boss shared them with staff, staff's answer and the boss's reply).
- **Admin:** `price_history` (every price change and who made it), `activity_log`.

## Deployment

Every push or merged PR to `main` runs `.github/workflows/deploy.yml`: it lints and builds, then SSHes into the server, runs `git reset --hard origin/main` and `docker compose up -d --build --wait` (website + API in one container, MySQL in another; Caddy serves it). It needs the repository secrets `SSH_PRIVATE_KEY`, `SSH_HOST`, `SSH_USER` (optional `SSH_PORT`) and `APP_DIR` (`/srv/apps/aiman`). `server/.env` and the Docker volumes stay on the server. New files in `database/migrations/` are applied by hand.

On the server:
- After editing `server/.env` (Stripe keys, `APP_URL`, `TOKEN_SECRET`…) recreate the app so it reads it: `cd /srv/apps/aiman && docker compose --env-file server/.env up -d --force-recreate app` (a plain restart keeps the old values).
- Uploaded photos live in the `vse-uploads` volume, not in git. To copy photos from another machine: upload `uploads.tar.gz`, then `docker cp` the unpacked `uploads/` folder into the container (`docker cp uploads/. vse-app:/app/server/uploads/`) and run `docker exec -u root vse-app chown -R node:node /app/server/uploads`.
- Check the site from the server itself: `curl -I http://127.0.0.1:8101/admin` should answer 200 `text/html`, and `curl http://127.0.0.1:8101/api/payments/config` should say `"enabled":true`.
- Emails (verification codes, order and booking updates, forgot password) need `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` in the server's `server/.env` (for Gmail: a 16-letter app password, see `server/.env.example`); then recreate the app. Without them no email is sent, and the code pages say email isn't set up.
- A page that is blank in one browser but fine in a private window is usually an extension. Don't name classes `ad-…`, `banner-…` or `promo-…`: ad blockers hide them.

## Security notes

- Passwords are hashed with scrypt and never stored in plain text.
- Changing a password needs the current password plus a 6-digit code sent to the account's email. Only a SHA-256 hash of the code is stored; it works once, for 10 minutes, with 5 tries, at most 3 codes per 15 minutes.
- Forgot-password codes work once, for 10 minutes, with 5 tries, and only a SHA-256 hash of each code is stored. Asking again cancels the older code, each account can ask at most 3 times every 15 minutes, and the page gives the same answer whether or not an email has an account. After a reset the account gets a "password changed" email, and staff resets are written to the activity log.
- All SQL queries are parameterised.
- Role rules are checked on the server, not only hidden in the interface.
- The website connects to MySQL as `vse_app`, which can read and write data but cannot change or drop tables.
- Checkout re-reads prices from the database. The order is only saved after the server has asked Stripe itself that the payment succeeded (a "paid" message from the browser is never trusted); it then locks the stock rows and saves the order, its items and the stock changes in one transaction. If an item sold out while the customer was paying, the payment is refunded at once.
- Card numbers never touch the shop's server: Stripe's form sends them straight to Stripe, and only the last 4 digits are stored. The Stripe secret key stays in `server/.env`.
- Bookings lock their time slot while saving, so a slot never takes more than 2 stringing jobs and 2 repair drop-offs. The service fee comes from the server, and booking photos are stored under random file names.
- Staff accounts are re-checked on every admin request, so locking the staff account signs it out at once. Staff never receive sales totals from the API.
- Secrets live in `server/.env`, which is excluded from git. Create your own with `npm run setup:env`.

## Project status

Done:
- Shop and catalogue
- Customer accounts (email + password, or Continue with Google), with profile photos and forgot password by email (customers, staff and the boss)
- Orders and a full checkout page with Stripe payments and refunds (orders, stringing bookings and repair prices)
- Racket recommendation quiz
- Shipping with courier tracking numbers, "Order received", product reviews with photos and video, and points (daily visit + reviews) to spend at checkout
- Service bookings: stringing for 1–2 rackets with a drop-off hour of your own and an optional pick-up (same day = priority), a downloadable booking ticket, repair requests priced from photos (accept / decline), slot limits, a staff workshop job list (bulk moves), customer History tracker, notifications and email
- Admin portal: products & stock, orders, bookings, sales report, activity log, staff account controls
- Customer complaints (profile → Complaints → the boss, who can share them with staff and replies to the customer) and shop replies under product reviews

Next:
- Recommendation history saved per account
