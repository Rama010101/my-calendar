const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

// Храним данные в памяти сервера (сбросятся при перезапуске/засыпании)
let eventsData = {};

// Чтение данных
app.get('/api/events', (req, res) => {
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
