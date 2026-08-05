/**
 * Obtiene los productos financieros de un usuario con su saldo o deuda actual.
 * Los importes se mantienen en centavos para conservar precisión monetaria.
 */
function getFinancialProducts(db, userId) {
  const sql = `
    SELECT
      bc.id, bc.bank_name, bc.last_4_digits, bc.card_type, bc.initial_balance,
      bc.product_name, bc.currency, bc.credit_limit, bc.brand, bc.created_at,
      CASE WHEN bc.card_type = 'credit' THEN
        bc.initial_balance
        + COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0)
        - COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0)
      ELSE
        bc.initial_balance
        + COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0)
        - COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0)
      END AS balance
    FROM bank_cards bc
    LEFT JOIN transactions t ON t.card_id = bc.id AND t.user_id = bc.user_id
    WHERE bc.user_id = ?
    GROUP BY bc.id
    ORDER BY bc.created_at DESC
  `;

  return new Promise((resolve, reject) => {
    db.all(sql, [userId], (error, rows) => (error ? reject(error) : resolve(rows || [])));
  });
}

/**
 * Verifica que la tarjeta indicada pertenece al usuario antes de asociarla a una transacción.
 */
function cardBelongsToUser(db, cardId, userId) {
  return new Promise((resolve, reject) => {
    db.get(
      'SELECT 1 FROM bank_cards WHERE id = ? AND user_id = ?',
      [cardId, userId],
      (error, row) => (error ? reject(error) : resolve(Boolean(row)))
    );
  });
}

module.exports = { getFinancialProducts, cardBelongsToUser };
