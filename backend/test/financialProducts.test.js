const test = require('node:test');
const assert = require('node:assert/strict');
const sqlite3 = require('sqlite3').verbose();
const { getFinancialProducts, cardBelongsToUser } = require('../financialProducts');

function createDatabase() {
  return new sqlite3.Database(':memory:');
}

function run(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, (error) => (error ? reject(error) : resolve()));
  });
}

test('returns account balances and credit debt with financial product metadata', async (t) => {
  const db = createDatabase();
  t.after(() => db.close());

  await run(db, `
    CREATE TABLE bank_cards (
      id INTEGER PRIMARY KEY,
      user_id TEXT NOT NULL,
      bank_name TEXT NOT NULL,
      last_4_digits TEXT NOT NULL,
      card_type TEXT NOT NULL,
      initial_balance INTEGER NOT NULL,
      product_name TEXT,
      currency TEXT,
      credit_limit INTEGER,
      brand TEXT,
      created_at TEXT NOT NULL
    )
  `);
  await run(db, `
    CREATE TABLE transactions (
      id INTEGER PRIMARY KEY,
      card_id INTEGER,
      user_id TEXT NOT NULL,
      amount INTEGER NOT NULL,
      type TEXT NOT NULL
    )
  `);
  await run(db, `
    INSERT INTO bank_cards VALUES
      (1, 'user-1', 'Banco Popular', '8821', 'credit', 10000, 'Visa Platinum', 'RD$', 15000000, 'Visa', '2026-07-01'),
      (2, 'user-1', 'Banreservas', '9012', 'savings', 500000, 'Cuenta Principal', 'RD$', NULL, 'N/A', '2026-07-02'),
      (3, 'other-user', 'Otro Banco', '0000', 'debit', 0, NULL, 'RD$', NULL, 'N/A', '2026-07-03')
  `);
  await run(db, `
    INSERT INTO transactions VALUES
      (1, 1, 'user-1', 25000, 'expense'),
      (2, 1, 'user-1', 5000, 'income'),
      (3, 2, 'user-1', 100000, 'income'),
      (4, 2, 'user-1', 20000, 'expense'),
      (5, 1, 'other-user', 999999, 'expense')
  `);

  const products = await getFinancialProducts(db, 'user-1');

  assert.equal(await cardBelongsToUser(db, 1, 'user-1'), true);
  assert.equal(await cardBelongsToUser(db, 1, 'other-user'), false);

  assert.deepEqual(products, [
    {
      id: 2,
      bank_name: 'Banreservas',
      last_4_digits: '9012',
      card_type: 'savings',
      initial_balance: 500000,
      product_name: 'Cuenta Principal',
      currency: 'RD$',
      credit_limit: null,
      brand: 'N/A',
      created_at: '2026-07-02',
      balance: 580000,
    },
    {
      id: 1,
      bank_name: 'Banco Popular',
      last_4_digits: '8821',
      card_type: 'credit',
      initial_balance: 10000,
      product_name: 'Visa Platinum',
      currency: 'RD$',
      credit_limit: 15000000,
      brand: 'Visa',
      created_at: '2026-07-01',
      balance: 30000,
    },
  ]);
});
