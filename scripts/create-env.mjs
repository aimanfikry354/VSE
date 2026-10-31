// Creates server/.env with random, strong passwords for the Docker MySQL and the API.
// Run with: npm run setup:env   (does nothing if server/.env already exists)
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const target = fileURLToPath(new URL("../server/.env", import.meta.url));

if (existsSync(target)) {
  console.log("server/.env already exists — leaving it unchanged.");
  console.log("(Delete it first if you really want new passwords. With Docker you'd then also need `npm run db:reset`.)");
  process.exit(0);
}

// Letters and numbers only, so the passwords are safe in any shell or config file
const secret = (bytes) => randomBytes(bytes).toString("base64url").replace(/[-_]/g, "x");

const content = `# Created by "npm run setup:env" on ${new Date().toISOString().slice(0, 10)}.
# PRIVATE: don't share, screenshot or commit this file (it's listed in .gitignore).

# --- MySQL running in Docker (docker-compose.yml) ---
DB_HOST=127.0.0.1
DB_PORT=3307
DB_NAME=vse_sport_centre
DB_USER=vse_app
DB_PASSWORD=${secret(18)}

# Root (administrator) password for the Docker MySQL. Use it to connect MySQL Workbench.
MYSQL_ROOT_PASSWORD=${secret(18)}

# --- API ---
# Signs staff login tokens. Changing it signs everyone out.
TOKEN_SECRET=${secret(36)}
PORT=4000
APP_URL=http://localhost:5173

# --- Email: booking updates and forgot-password links. See server/.env.example for Gmail steps. ---
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=
SMTP_PASS=
MAIL_FROM=
`;

writeFileSync(target, content);
console.log("✓ Created server/.env with new random passwords.");
console.log("  Open it to see the MYSQL_ROOT_PASSWORD you'll use in MySQL Workbench.");
