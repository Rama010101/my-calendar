const express = require('express');
const cors = require('cors');
const { MongoClient } = require('mongodb');

const app = express();
const PORT = process.env.PORT || 3000;

// СТРОКА ПОДКЛЮЧЕНИЯ (формат +srv, правильный домен)
const uri = "mongodb+srv://usmanov13101985_db_user:0pFC1MTwBa9Lv6JF@cluster0.deshfb1.mongodb.net/?retryWrites=true&w=majority";
const client = new MongoClient(uri);

app.use(cors());
app.use(express.json());

// Отдаем статические файлы с запретом на кэширование
app.use(express.static(__dirname, {
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-store');
  }
}));

let collection;

// Подключение к базе при старте сервера
async function connectDB() {
  try {
    await client.connect();
    const db = client.db('calendarDB'); // Имя базы данных
    collection = db.collection('events');
    console.log('Успешно подключено к MongoDB');
  } catch (e) {
    console.error('Ошибка подключения к MongoDB:', e);
  }
}
connectDB();

// Чтение данных
app.get('/api/events', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!collection) return res.json({}); 
  
  try {
    const data = await collection.findOne({ _id: 'calendar_data' });
    res.json(data ? data.events : {});
  } catch (e) {
    res.status(500).json({ error: 'Ошибка чтения' });
  }
});

// Сохранение данных
app.post('/api/events', async (req, res) => {
  if (!collection) return res.status(500).json({ error: 'База не подключена' });

  try {
    const newData = req.body;
    await collection.updateOne(
      { _id: 'calendar_data' },
      { $set: { events: newData } },
      { upsert: true }
    );
    res.json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Ошибка сохранения' });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});
