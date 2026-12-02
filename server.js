const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data.json');

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname)); // Раздаем статические файлы (index.html, style.css, app.js)

// Чтение данных
app.get('/api/events', (req, res) => {
  fs.readFile(DATA_FILE, 'utf8', (err, data) => {
    if (err) {
      // Если файла нет, возвращаем пустой объект
      return res.json({});
    }
    try {
      res.json(JSON.parse(data));
    } catch {
      res.json({});
    }
  });
});

// Сохранение данных
app.post('/api/events', (req, res) => {
  const newData = req.body;
  fs.writeFile(DATA_FILE, JSON.stringify(newData, null, 2), (err) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ error: 'Ошибка сохранения' });
    }
    res.json({ success: true });
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});