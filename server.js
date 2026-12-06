const express = require('express');
const multer = require('multer');
const path = require('path');
const os = require('os');
const store = require('./storage');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const DEFAULTS = { interval: 5000, kenburns: true, keepAwake: true, portrait: false, aspect: 'auto' };
const ASPECTS = ['auto', '16:9', '9:16', '4:3', '1:1'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024, files: 20 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) return cb(null, true);
    cb(new Error('Apenas imagens são permitidas'));
  },
});

app.use(express.json());
app.use(express.static(PUBLIC_DIR));
if (!store.useBlob) app.use('/uploads', express.static(store.UPLOAD_DIR));

async function getConfig() {
  const saved = await store.readConfig();
  return Object.assign({}, DEFAULTS, saved);
}

app.get('/display', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'display.html')));

app.get('/api/photos', async (req, res, next) => {
  try {
    const [photos, config] = await Promise.all([store.listPhotos(), getConfig()]);
    res.json({
      photos,
      interval: config.interval,
      kenburns: config.kenburns,
      keepAwake: config.keepAwake,
      portrait: config.portrait,
      aspect: config.aspect,
    });
  } catch (e) {
    next(e);
  }
});

app.post('/api/upload', upload.array('photos', 20), async (req, res, next) => {
  try {
    for (const file of req.files || []) await store.savePhoto(file);
    res.json({ ok: true, uploaded: (req.files || []).length, photos: await store.listPhotos() });
  } catch (e) {
    next(e);
  }
});

app.delete('/api/photos/:name', async (req, res, next) => {
  try {
    await store.deletePhoto(req.params.name);
    res.json({ ok: true, photos: await store.listPhotos() });
  } catch (e) {
    next(e);
  }
});

app.get('/api/config', async (req, res, next) => {
  try {
    res.json(await getConfig());
  } catch (e) {
    next(e);
  }
});

app.put('/api/config', async (req, res, next) => {
  try {
    const config = await getConfig();
    const { interval, kenburns, keepAwake, portrait, aspect } = req.body || {};
    const secs = Number(interval);
    if (Number.isFinite(secs) && secs >= 1000 && secs <= 120000) {
      config.interval = Math.round(secs);
    }
    if (typeof kenburns === 'boolean') config.kenburns = kenburns;
    if (typeof keepAwake === 'boolean') config.keepAwake = keepAwake;
    if (typeof portrait === 'boolean') config.portrait = portrait;
    if (ASPECTS.includes(aspect)) config.aspect = aspect;
    await store.writeConfig(config);
    res.json(config);
  } catch (e) {
    next(e);
  }
});

app.use((err, req, res, next) => {
  res.status(400).json({ error: err.message || 'Erro' });
});

module.exports = app;

if (require.main === module) {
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
    console.log(`\n  Armazenamento: ${store.useBlob ? 'Vercel Blob' : 'disco local (uploads/)'}\n`);
  });
}
