const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const UPLOAD_DIR = path.join(ROOT, 'uploads');
const DATA_DIR = path.join(ROOT, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function writeConfig(cfg) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
}

const config = Object.assign(
  { interval: 5000, kenburns: true, keepAwake: true, portrait: false, aspect: 'auto' },
  readConfig()
);
const ASPECTS = ['auto', '16:9', '9:16', '4:3', '1:1'];

function sanitizeName(name) {
  return path
    .basename(name)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(-80);
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const base = sanitizeName(path.basename(file.originalname, ext)) || 'foto';
    const stamp = Date.now();
    const rand = crypto.randomBytes(3).toString('hex');
    cb(null, `${stamp}-${rand}-${base}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) return cb(null, true);
    cb(new Error('Apenas imagens são permitidas'));
  },
});

app.use(express.json());
app.use(express.static(PUBLIC_DIR));
app.use('/uploads', express.static(UPLOAD_DIR));

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.bmp']);

function listPhotos() {
  return fs
    .readdirSync(UPLOAD_DIR)
    .filter((f) => IMAGE_EXT.has(path.extname(f).toLowerCase()))
    .sort()
    .map((name) => ({ name, url: '/uploads/' + encodeURIComponent(name) }));
}

app.get('/display', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'display.html')));

app.get('/api/photos', (req, res) => {
  res.json({
    photos: listPhotos(),
    interval: config.interval,
    kenburns: config.kenburns,
    keepAwake: config.keepAwake,
    portrait: config.portrait,
    aspect: config.aspect,
  });
});

app.post('/api/upload', upload.array('photos', 50), (req, res) => {
  res.json({ ok: true, uploaded: (req.files || []).length, photos: listPhotos() });
});

app.delete('/api/photos/:name', (req, res) => {
  const name = path.basename(req.params.name);
  const filePath = path.join(UPLOAD_DIR, name);
  if (!filePath.startsWith(UPLOAD_DIR)) {
    return res.status(400).json({ error: 'Nome inválido' });
  }
  fs.rm(filePath, { force: true }, (err) => {
    if (err) return res.status(500).json({ error: 'Erro ao apagar' });
    res.json({ ok: true, photos: listPhotos() });
  });
});

app.get('/api/config', (req, res) => res.json(config));

app.put('/api/config', (req, res) => {
  const { interval, kenburns, keepAwake, portrait, aspect } = req.body || {};
  const secs = Number(interval);
  if (Number.isFinite(secs) && secs >= 1000 && secs <= 120000) {
    config.interval = Math.round(secs);
  }
  if (typeof kenburns === 'boolean') config.kenburns = kenburns;
  if (typeof keepAwake === 'boolean') config.keepAwake = keepAwake;
  if (typeof portrait === 'boolean') config.portrait = portrait;
  if (ASPECTS.includes(aspect)) config.aspect = aspect;
  writeConfig(config);
  res.json(config);
});

app.use((err, req, res, next) => {
  res.status(400).json({ error: err.message || 'Erro' });
});

app.listen(PORT, '0.0.0.0', () => {
  const urls = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) urls.push(`http://${net.address}:${PORT}`);
    }
  }
  console.log('\n  Tag Line rodando!\n');
  console.log(`  Celular (upload):  http://localhost:${PORT}`);
  console.log(`  TV (exibicao):     http://localhost:${PORT}/display`);
  if (urls.length) {
    console.log('\n  Na rede (mesmo Wi-Fi):');
    urls.forEach((u) => console.log(`  ${u}`));
  }
  console.log('');
});
