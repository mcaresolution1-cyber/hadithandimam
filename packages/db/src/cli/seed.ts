import { createDb } from '../client.js';
import { seedBase, seedDev } from '../seed/index.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const dev = process.argv.includes('--dev');
if (dev && process.env.NODE_ENV === 'production') {
  console.error('Refusing to load development fixtures with NODE_ENV=production');
  process.exit(1);
}

const { db, client } = createDb(url, { max: 1 });
try {
  const base = await seedBase(db, { adminEmail: process.env.ADMIN_EMAIL });
  console.log(`seed: ${base.sources} sources${base.admin ? ', admin user ready' : ''}`);
  if (dev) {
    const fx = await seedDev(db);
    console.log(`seed:dev: ${fx.book} with ${fx.hadith} fixture hadith`);
  }
} finally {
  await client.end();
}
