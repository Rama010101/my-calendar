const express = require('express');
const cors = require('cors');
const { MongoClient } = require('mongodb');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET_KEY = 'super_secret_key_12345'; 

const uri = "mongodb://usmanov13101985_db_user:0pFC1MTwBa9Lv6JF@ac-lcrxmw-shard-00-00.deshfb1l.mongodb.net:27017,ac-lcrxmw-shard-00-01.deshfb1l.mongodb.net:27017,ac-lcrxmw-shard-00-02.deshfb1l.mongodb.net:27017/?ssl=true&replicaSet=atlas-u1wp1-shard-0&authSource=admin&retryWrites=true&w=majority&directConnection=true";
const client = new MongoClient(uri);

app.use(cors());
app.use(express.json());

app.use(express.static(__dirname, {
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-store');
  }
}));

let usersCollection;
let eventsCollection;

async function connectDB() {
  try {
    await client.connect();
    const db = client.db('calendarDB');
    usersCollection = db.collection('users');
    eventsCollection = db.collection('events');
    console.log('Успешно подключено к MongoDB');
  } catch (e) {
    console.error('Ошибка подключения к MongoDB:', e);
  }
}
connectDB();

// --- РЕГИСТРАЦИЯ ---
app.post('/api/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Введите логин и пароль' });

  try {
    const existingUser = await usersCollection.findOne({ username });
    if (existingUser) return res.status(400).json({ error: 'Пользователь уже существует' });

    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await usersCollection.insertOne({ username, password: hashedPassword });
    
    const token = jwt.sign({ userId: result.insertedId }, SECRET_KEY, { expiresIn: '7d' });
    res.json({ token, username });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// --- ВХОД ---
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Введите логин и пароль' });

  try {
    const user = await usersCollection.findOne({ username });
    if (!user) return res.status(400).json({ error: 'Неверный логин или пароль' });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ error: 'Неверный логин или пароль' });

    const token = jwt.sign({ userId: user._id }, SECRET_KEY, { expiresIn: '7d' });
    res.json({ token, username });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// --- МИДДЛВАР ДЛЯ ПРОВЕРКИ ТОКЕНА ---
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

// --- ЧТЕНИЕ СОБЫТИЙ ---
app.get('/api/events', authenticateToken, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!eventsCollection) return res.json({});
  
  try {
    const data = await eventsCollection.findOne({ userId: req.user.userId });
    res.json(data ? data.events : {});
  } catch (e) {
    res.status(500).json({ error: 'Ошибка чтения' });
  }
});

// --- СОХРАНЕНИЕ СОБЫТИЙ ---
app.post('/api/events', authenticateToken, async (req, res) => {
  if (!eventsCollection) return res.status(500).json({ error: 'База не подключена' });

  try {
    const newData = req.body;
    await eventsCollection.updateOne(
      { userId: req.user.userId },
      { $set: { events: newData } },
      { upsert: true }
    );
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка сохранения' });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});
