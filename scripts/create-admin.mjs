// Creates the first admin account from the command line (so nobody else can claim the
// first-run setup screen on a public URL). Prints a temporary password; the app asks
// for a new one on first login.
// Usage: node scripts/create-admin.mjs <username> "<Display Name>"
//   Docker: docker compose exec app node scripts/create-admin.mjs samuil "Самуил"
import { one, run, now } from '../server/db.js';
import { hashPassword, friendlyCode, randomToken } from '../server/auth.js';

const [username, displayName] = process.argv.slice(2);
if (!username || !/^[a-z0-9._-]{2,32}$/.test(username.toLowerCase())) {
  console.error('Usage: node scripts/create-admin.mjs <username> "<Display Name>"');
  process.exit(1);
}
if (one('SELECT id FROM users WHERE username = ?', username.toLowerCase())) {
  console.error(`User "${username}" already exists.`);
  process.exit(1);
}
const temp = friendlyCode(10);
run(`INSERT INTO users (username, display_name, password_hash, role, emoji, color, lang, cal_token, must_change_password, created_at)
     VALUES (?, ?, ?, 'admin', '😎', '#ff5a3d', 'bg', ?, 1, ?)`,
username.toLowerCase(), displayName || username, hashPassword(temp), randomToken(18), now());
console.log(`Admin "${username.toLowerCase()}" created. Temporary password: ${temp}`);
