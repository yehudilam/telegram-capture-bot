import mysql from 'mysql2/promise';

export function createPool(config) {
  return mysql.createPool({
    ...config,
    charset: 'utf8mb4',
    connectionLimit: 10,
    timezone: 'Z',
  });
}

export async function transaction(pool, work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
