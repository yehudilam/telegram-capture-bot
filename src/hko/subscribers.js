export async function subscribe(pool, chatId, username) {
  await pool.query(
    `INSERT INTO subscribers (chat_id, username) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE active = TRUE, username = VALUES(username)`,
    [chatId, username ?? null],
  );
}

export async function unsubscribe(pool, chatId) {
  await pool.query('UPDATE subscribers SET active = FALSE WHERE chat_id = ?', [chatId]);
}
