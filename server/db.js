// MySQL connection pool. Settings come from server/.env (see server/.env.example).
import mysql from "mysql2/promise";

export const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || "vse_sport_centre",
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true, // DECIMAL columns come back as numbers, not strings
  dateStrings: ["DATE"], // DATE columns stay "YYYY-MM-DD" (no timezone shifting)
});

// Runs fn(conn) inside a transaction; rolls back if anything throws
export async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function logActivity(db, userId, type, message) {
  await db.query("INSERT INTO activity_log (user_id, type, message) VALUES (?, ?, ?)", [userId, type, message.slice(0, 255)]);
}
