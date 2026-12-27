// Customer wallet (money the shop returned, e.g. for a cancelled booking). Rules and bookkeeping: lib/wallet.js.
//   GET  /api/wallet             { balance, history: latest 30 changes, withdrawals: latest 20 requests }
//   POST /api/wallet/withdraw    { amount, bankName, accountName, accountNo } — the amount leaves the wallet now and
//                                waits for the boss to pay it out (admin: Withdrawals) → { withdrawal, balance }
import { Router } from "express";
import { MIN_WITHDRAWAL } from "../../src/constants.js";
import { pool, withTransaction } from "../db.js";
import { HttpError, money, requireAuth, requireRole, route, text } from "../lib/http.js";
import { code } from "../lib/orders.js";
import { debitWallet, walletBalance } from "../lib/wallet.js";

const router = Router();
router.use(requireAuth, requireRole("customer"));

const COLUMNS = "code, amount, bank_name AS bankName, account_name AS accountName, account_no AS accountNo, status, note, created_at AS createdAt, processed_at AS processedAt";

router.get(
  "/",
  route(async (req, res) => {
    const [history] = await pool.query("SELECT amount, reason, note, created_at AS at FROM wallet_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 30", [req.user.id]);
    const [withdrawals] = await pool.query(`SELECT ${COLUMNS} FROM wallet_withdrawals WHERE user_id = ? ORDER BY id DESC LIMIT 20`, [req.user.id]);
    res.json({ balance: await walletBalance(pool, req.user.id), history, withdrawals });
  })
);

router.post(
  "/withdraw",
  route(async (req, res) => {
    const amount = money(req.body.amount, "Amount");
    if (amount < MIN_WITHDRAWAL) throw new HttpError(400, `The smallest withdrawal is RM ${MIN_WITHDRAWAL.toFixed(2)}.`);
    const bankName = text(req.body.bankName, "Bank", { max: 60 });
    const accountName = text(req.body.accountName, "Account name", { max: 100 });
    const accountNo = text(req.body.accountNo, "Account number", { max: 30 }).replace(/[\s-]/g, "");
    if (!/^\d{6,20}$/.test(accountNo)) throw new HttpError(400, "Enter the account number with digits only (6 to 20).");
    let wd;
    await withTransaction(async (db) => {
      const [[pending]] = await db.query("SELECT COUNT(*) AS n FROM wallet_withdrawals WHERE user_id = ? AND status = 'Pending'", [req.user.id]);
      if (pending.n >= 3) throw new HttpError(409, "You already have 3 withdrawals waiting. Wait for the shop to pay one first.");
      wd = code("WD-");
      await debitWallet(db, req.user.id, amount, "withdraw", `withdraw:${wd}`, `Withdraw request ${wd}`);
      await db.query("INSERT INTO wallet_withdrawals (code, user_id, amount, bank_name, account_name, account_no) VALUES (?, ?, ?, ?, ?, ?)", [wd, req.user.id, amount, bankName, accountName, accountNo]);
    });
    const [[withdrawal]] = await pool.query(`SELECT ${COLUMNS} FROM wallet_withdrawals WHERE code = ?`, [wd]);
    res.status(201).json({ withdrawal, balance: await walletBalance(pool, req.user.id) });
  })
);

export default router;
