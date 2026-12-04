import { config } from '../src/config';
import { migrate } from '../src/db/migrate';
import { pool } from '../src/db/pool';

// Root hooks for the whole suite. Tests run against a real Postgres, because the
// double-booking guarantee lives in the database and cannot be tested with mocks.
before(async () => {
  const dbName = new URL(config.databaseUrl).pathname.slice(1);
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to run tests against "${dbName}": the database name must end with _test`);
  }
  await migrate();
});

beforeEach(async () => {
  await pool.query('TRUNCATE bookings, courts, users RESTART IDENTITY CASCADE');
});

after(async () => {
  await pool.end();
});
