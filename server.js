const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Отдаем статические файлы (index.html, style.css, app.js) с запретом на кэширование
app.use(express.static(__dirname, {
  setHeaders: (res, filePath) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
}));

// Храним данные в памяти сервера
let eventsData = {};

// Чтение данных (с запретом кэширования для API)
app.get('/api/events', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(eventsData);
});

// Сохранение данных
app.post('/api/events', (req, res) => {
  eventsData = req.body;
  res.json({ success: true });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});
