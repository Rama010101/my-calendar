const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const webpush = require('web-push');

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET_KEY = 'super_secret_key_12345';

// --- ВСТАВЬ СВОИ КЛЮЧИ ИЗ БЛОКНОТА ---
const VAPID_PUBLIC_KEY = 'BJb1pDI6jTuJrblReHrXUWCpDwPUQ045C1GJHIJMGp-6KOHEIE7vu_VuaOJk0K7QYeAqMmsFL9B-BB-xgnfxOn8';
const VAPID_PRIVATE_KEY = '9z0ue5r39kixUoyw_ZUpv8KebbEPUQPMjS45GA-rWlI';
const VAPID_EMAIL = 'mailto:test@example.com';

webpush.setVapidDetails(VAPID_EMAIL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

// ПОДКЛЮЧЕНИЕ К POSTGRESQL
const connectionString = process.env.DATABASE_URL || 'postgres://user:password@host:5432/dbname';
const pool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false }
});

app.use(cors());
app.use(express.json());

app.use(express.static(__dirname, {
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-store');
  }
}));

// Инициализация таблиц
async function initDB() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS events (
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        event_data JSONB,
        PRIMARY KEY (user_id)
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        subscription JSONB NOT NULL,
        UNIQUE(user_id, subscription)
      );
    `);
    console.log('Успешно подключено к PostgreSQL');
  } catch (e) {
    console.error('Ошибка подключения к PostgreSQL:', e);
  }
}
initDB();

// --- РЕГИСТРАЦИЯ ---
app.post('/api/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Введите логин и пароль' });
  try {
    const existingUser = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
    if (existingUser.rows.length > 0) return res.status(400).json({ error: 'Пользователь уже существует' });
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await pool.query('INSERT INTO users (username, password) VALUES ($1, $2) RETURNING id, username', [username, hashedPassword]);
    const user = result.rows[0];
    const token = jwt.sign({ userId: user.id }, SECRET_KEY, { expiresIn: '7d' });
    res.json({ token, username: user.username });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// --- ВХОД ---
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Введите логин и пароль' });
  try {
    const result = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
    if (result.rows.length === 0) return res.status(400).json({ error: 'Неверный логин или пароль' });
    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ error: 'Неверный логин или пароль' });
    const token = jwt.sign({ userId: user.id }, SECRET_KEY, { expiresIn: '7d' });
    res.json({ token, username: user.username });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// --- МИДДЛВАР ---
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Нет доступа' });
  jwt.verify(token, SECRET_KEY, (err, user) => {
    if (err) return res.status(403).json({ error: 'Неверный токен' });
    req.user = user;
    next();
  });
}

// --- СОБЫТИЯ ---
app.get('/api/events', authenticateToken, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const result = await pool.query('SELECT event_data FROM events WHERE user_id = $1', [req.user.userId]);
    if (result.rows.length === 0) return res.json({});
    res.json(result.rows[0].event_data);
  } catch (e) { res.status(500).json({ error: 'Ошибка чтения' }); }
});

app.post('/api/events', authenticateToken, async (req, res) => {
  try {
    const newData = req.body;
    await pool.query(
      `INSERT INTO events (user_id, event_data) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET event_data = $2`,
      [req.user.userId, newData]
    );
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'Ошибка сохранения' }); }
});

// --- ПОДПИСКА НА PUSH ---
app.post('/api/subscribe', authenticateToken, async (req, res) => {
  const subscription = req.body;
  try {
    await pool.query(
      'INSERT INTO push_subscriptions (user_id, subscription) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [req.user.userId, subscription]
    );
    res.status(201).json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Ошибка сохранения подписки' });
  }
});

// --- ОТПРАВКА PUSH ---
app.post('/api/send-push', authenticateToken, async (req, res) => {
  const { title, body } = req.body;
  const payload = JSON.stringify({ title, body });
  
  try {
    const result = await pool.query('SELECT subscription FROM push_subscriptions WHERE user_id = $1', [req.user.userId]);
    const subscriptions = result.rows;
    
    if (subscriptions.length === 0) return res.status(404).json({ error: 'Нет подписок' });
    
    const promises = subscriptions.map(row => 
      webpush.sendNotification(row.subscription, payload).catch(err => {
        console.error('Ошибка отправки:', err);
        if (err.statusCode === 410) {
          return pool.query('DELETE FROM push_subscriptions WHERE subscription = $1', [row.subscription]);
        }
      })
    );
    
    await Promise.all(promises);
    res.json({ success: true, count: subscriptions.length });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Ошибка отправки' });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});