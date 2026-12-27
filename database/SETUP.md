# Database setup

The website's API needs a MySQL 8 database. The recommended way is **MySQL in Docker**: no
passwords to remember, nothing clashes with XAMPP, and one command creates and fills the database.
(Option B at the bottom uses the MySQL80 Windows service instead.)

---

## Option A: MySQL in Docker (recommended)

### Part 1: Install WSL 2 (one time, about 10 minutes + a restart)
Docker on Windows runs on WSL 2 (Windows Subsystem for Linux).

1. Click **Start**, type `PowerShell`, right-click **Windows PowerShell** → **Run as administrator** → **Yes**.
2. Run:
   ```powershell
   wsl --install --no-distribution
   ```
3. When it says the operation completed, **restart your computer**.
4. After the restart, open PowerShell (normal is fine) and check:
   ```powershell
   wsl --status
   ```
   It should mention *Default Version: 2*. If it asks you to update, run `wsl --update`.

### Part 2: Install Docker Desktop (one time, about 15 minutes)
1. Go to https://www.docker.com/products/docker-desktop/ → **Download for Windows – AMD64**.
2. Run `Docker Desktop Installer.exe` → **Yes** to the security prompt.
3. On the *Configuration* screen keep **"Use WSL 2 instead of Hyper-V"** ticked → **OK**.
4. When it says *Installation succeeded*, click **Close** (or **Close and restart** if offered).
5. Open **Docker Desktop** from the Start menu:
   - Accept the **Docker Subscription Service Agreement** (free for personal and education use).
   - Sign-in / survey screens: choose **Skip** or **Continue without signing in**.
6. Wait until the bottom-left corner shows **Engine running** (green).
7. Check it in a terminal:
   ```powershell
   docker --version
   docker run --rm hello-world
   ```
   The second command should print **"Hello from Docker!"**.

### Part 3: Start the project database (every new computer: once)
Open a terminal in the project folder (in VS Code: **Terminal → New Terminal**).

1. Create the private settings file with random passwords (skip if `server/.env` already exists):
   ```bash
   npm run setup:env
   ```
2. Start MySQL:
   ```bash
   npm run db:up
   ```
   The first time, Docker downloads MySQL (~600 MB) and loads `schema.sql` + `seed.sql`. This takes
   1–3 minutes, and the command finishes when the database is ready (`Container vse-mysql Healthy`).
3. Create the first boss account (the database starts with no accounts and no products):
   ```bash
   npm run create:boss
   ```
   Type the boss's name, email and a password (it's hidden while you type: at least 8 characters
   with a letter and a number).
4. Start the website and API:
   ```bash
   npm run dev:all
   ```
   The **api** line should say `✓ Connected to MySQL (vse_sport_centre) — 0 products`.
   Open the URL Vite prints (usually http://localhost:5173).
5. Set up the shop:
   - Create the shared staff account in the terminal: `npm run create:staff`.
   - Go to **Sign In** and sign in with the staff account (or the boss account, then **Do staff work**) → you land in the admin.
   - **Products & stock → Add product** to add products and their opening stock (for badminton rackets, fill in the racket-quiz details too).
   - Customers create their own accounts with **Sign In → Create Account**.

### Already set up before service bookings, repair quotes, strings, password resets or product photo galleries were added?
A database created before then is missing the booking tables, the profile photo column, the repair-quote columns, the strings table, the password-reset table or the product photos table. Run the ones you are missing once, in order (your data stays):
```bash
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/002-bookings.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/003-profile-photo.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/004-repair-quotes.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/005-string-options.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/006-password-resets.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/007-product-images.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/008-user-addresses.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/009-stripe-payments.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/010-reviews-points.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/011-email-codes.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/012-pickup-time.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/013-rackets-per-booking.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/014-pickup-fee.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/015-string-prices.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/016-second-racket.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/017-racket-notes.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/018-racket-names.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/019-google-sign-in.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/020-no-show.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/021-service-stock.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/022-stringing-grips.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/023-preferred-name-cover.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/024-password-reveal.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/025-complaints-review-replies.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/026-review-edits.sql
docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/027-wallet.sql
```
or open each file in Workbench (as root) and run it.

### Part 4: See the data in MySQL Workbench (optional, recommended for your report)
1. In Workbench click **⊕** next to *MySQL Connections*:
   - Connection Name: `VSE (Docker)`
   - Hostname: `127.0.0.1` · Port: `3307` · Username: `root`
   - Password → **Store in Vault…** → the `MYSQL_ROOT_PASSWORD` value from `server/.env`
2. **Test Connection** → **OK**, then open the connection. `vse_sport_centre` has 12 tables.

### Everyday use
| Task | Command |
|---|---|
| Start the database | Open Docker Desktop, then `npm run db:up` (it also restarts by itself when Docker starts) |
| Start website + API | `npm run dev:all` |
| Stop the database (data is kept) | `npm run db:down` |
| Is it running? | `npm run db:status` |
| See MySQL's log | `npm run db:logs` |
| **Wipe everything** and reload the sample catalogue | `npm run db:reset` |

Close Docker Desktop when you're not working on the project to free memory.

### Good to know
- The database files live in a Docker **volume** (`vse-mysql-data`), not in the project folder.
  `db:down` keeps them; only `db:reset` deletes them.
- `schema.sql`/`seed.sql` only run when the volume is empty. After `npm run export:catalog`, run
  `npm run db:reset` to load the new files (this deletes the admin changes you made).
- Changing `DB_PASSWORD` or `MYSQL_ROOT_PASSWORD` in `server/.env` after the first start has no
  effect on the existing database. Run `npm run db:reset` afterwards (this deletes all accounts, products and orders).
- Port **3307** is used so Docker never clashes with XAMPP or the MySQL80 service (both use 3306).
- Optional, on 8 GB laptops: limit how much memory WSL may use. Create `C:\Users\<you>\.wslconfig` with:
  ```ini
  [wsl2]
  memory=3GB
  ```
  then run `wsl --shutdown` and restart Docker Desktop.

### Troubleshooting
| You see… | Fix |
|---|---|
| `docker: command not found` / `'docker' is not recognized` | Docker Desktop isn't installed or not open. Open it and wait for **Engine running**, then reopen the terminal. |
| `error during connect` / `The system cannot find the file specified` | Docker Desktop is installed but the engine isn't running. Open Docker Desktop. |
| `Run "npm run setup:env" to create server/.env first` | Do Part 3 step 1. |
| Docker Desktop: *WSL needs updating* / *Virtualization not enabled* | Run `wsl --update` as administrator. Virtualisation is already enabled on this PC. |
| `Bind for 127.0.0.1:3307 failed: port is already allocated` | Something else uses 3307. Change `DB_PORT` in `server/.env` (e.g. 3308) and run `npm run db:up` again. |
| api: `MySQL rejected the login` | The volume was created with a different password. Run `npm run db:reset`. |
| api: `Can't reach MySQL` | The container isn't running. Run `npm run db:up`. |

---

## Option B: The MySQL80 Windows service (without Docker)
Use this if you don't want Docker. You need the MySQL80 **root password**.

1. Install **MySQL Workbench** from https://dev.mysql.com/downloads/workbench/.
2. Connect to **Local instance MySQL80** (`localhost`, port `3306`, user `root`).
3. **File → Open SQL Script…**, then run (⚡) in this order:
   1. `database/schema.sql`
   2. `database/seed.sql`
   3. `database/create-app-user.sql`, after replacing `CHOOSE-A-PASSWORD` with your own password.
4. In `server/.env` set `DB_HOST=localhost`, `DB_PORT=3306` and `DB_PASSWORD` to that password.
5. `npm run create:boss`, then `npm run dev:all`.

Don't start XAMPP's MySQL at the same time: both use port 3306.

---

## Accounts
There are no built-in accounts. Everyone signs in on the same page (**Sign In**); the role stored on the
account decides where they go:

| Role | Created by | Lands on |
|---|---|---|
| Boss (Boss section) | `npm run create:boss` | Admin: overview, sales report, complaints, activity log, staff account controls |
| Staff (Staff section) | `npm run create:staff` (one shared account) | Admin: today's tasks, orders, products & stock |
| Customer | Themselves, **Sign In → Create Account** | My account: orders, details |

Passwords are stored as scrypt hashes in the `users` table. Staff change their password under
**My account** in the admin; customers under **My account → Account details**.

Payments go through Stripe. Put your Stripe **test** keys in `server/.env` (`STRIPE_PUBLISHABLE_KEY=pk_test_…`,
`STRIPE_SECRET_KEY=sk_test_…`, from dashboard.stripe.com → Test mode → Developers → API keys) and restart the API.
Then pay with test card `4242 4242 4242 4242`, any future expiry, any CVC: no real money is taken, and only the
card's last 4 digits are stored.

**Continue with Google** (optional, customers): the sign-in page shows Google's button once `server/.env` has a
`GOOGLE_CLIENT_ID`. To get one (free):

1. Open console.cloud.google.com and create a project (e.g. "VSE Sport Centre").
2. **APIs & Services → OAuth consent screen**: choose **External**, fill in the app name and your email, save.
   While it is in "Testing", add the Google accounts you will test with under **Test users**.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**.
   Under **Authorised JavaScript origins** add `http://localhost:5173` (later also your real site address).
4. Copy the **Client ID** (ends in `.apps.googleusercontent.com`) into `server/.env` as `GOOGLE_CLIENT_ID=…`
   and restart the API (`npm run dev:all`). No client secret is needed.
