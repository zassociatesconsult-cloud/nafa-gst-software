import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

const rawUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:5432/zofo_new';

function sanitizePgUrl(url) {
  try {
    new URL(url);
    return url;
  } catch {
    const m = url.match(/^(postgres(?:ql)?:\/\/)([^:]+):(.+)@([^@]+)$/i);
    if (!m) return url;
    return `${m[1]}${m[2]}:${encodeURIComponent(m[3])}@${m[4]}`;
  }
}

const connectionString = sanitizePgUrl(rawUrl);

export const pool = new Pool({
  connectionString,
  ssl:
    process.env.PGSSL === 'true' || /supabase\.co|neon\.tech|render\.com/i.test(connectionString)
      ? { rejectUnauthorized: false }
      : false,
});

export async function query(text, params = []) {
  return pool.query(text, params);
}

export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
