// Creates the boss account (Boss section), or with --staff the shared staff account (Staff section). Asks for the
// details in the terminal; the password is hidden while you type it and stored as a scrypt hash plus an encrypted copy (for "show my password").
// Run with: npm run create:boss  or  npm run create:staff   (the database must be running: npm run db:up)
import "../server/env.js";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { pool } from "../server/db.js";
import { hashPassword, sealPassword } from "../server/lib/password.js";

const rl = createInterface({ input: stdin, output: stdout });
const STAFF = process.argv.includes("--staff");
const ROLE = STAFF ? { role: "worker", title: "Shop staff", label: "staff", done: "Staff" } : { role: "boss", title: "Owner", label: "boss", done: "Boss" };

// Reads a line without echoing it (shows * instead)
function askHidden(question) {
  return new Promise((resolve) => {
    stdout.write(question);
    let value = "";
    const onData = (buf) => {
      for (const ch of buf.toString("utf8")) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          stdout.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u0003") process.exit(1); // Ctrl+C
        if (ch === "\u007f" || ch === "\b") {
          if (value.length) {
            value = value.slice(0, -1);
            stdout.write("\b \b");
          }
        } else {
          value += ch;
          stdout.write("*");
        }
      }
    };
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}

async function main() {
  console.log(`\nCreate a ${ROLE.label} account for VSE Sport Centre\n`);
  const name = (await rl.question("Full name: ")).trim();
  const email = (await rl.question("Email (used to sign in): ")).trim().toLowerCase();
  rl.pause();
  const password = await askHidden("Password (min 8 characters, a letter and a number): ");
  const confirm = await askHidden("Type the password again: ");
  rl.close();

  if (!name) throw new Error("Name is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("That email address doesn't look right.");
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error("The password must be at least 8 characters and include a letter and a number.");
  }
  if (password !== confirm) throw new Error("The two passwords don't match.");

  const [[exists]] = await pool.query("SELECT id FROM users WHERE email = ?", [email]);
  if (exists) throw new Error("An account with that email already exists.");

  const [r] = await pool.query("INSERT INTO users (name, email, password_hash, password_sealed, role, title) VALUES (?, ?, ?, ?, ?, ?)", [
    name,
    email,
    hashPassword(password),
    sealPassword(password),
    ROLE.role,
    ROLE.title,
  ]);
  await pool.query("INSERT INTO activity_log (user_id, type, message) VALUES (?, 'Staff', ?)", [r.insertId, `${ROLE.done} account created for ${name} (${email})`]);
  console.log(`\n✓ ${ROLE.done} account created for ${name}. Sign in at http://localhost:5173/account with ${email}.\n`);
}

main()
  .catch((err) => {
    const hint = { ECONNREFUSED: "Can't reach MySQL — run `npm run db:up` first.", ER_NO_SUCH_TABLE: "Tables are missing — run `npm run db:reset`." }[err.code];
    console.error(`\n✗ ${hint || err.message}\n`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
