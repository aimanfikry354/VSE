// Loads server/.env before anything reads process.env (imported first by index.js)
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

dotenv.config({ path: fileURLToPath(new URL("./.env", import.meta.url)), quiet: true });
