const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const UPLOAD_DIR = path.join(__dirname, 'uploads');
const DATA_DIR = path.join(__dirname, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

const useBlob = !!process.env.BLOB_READ_WRITE_TOKEN;
const blob = useBlob ? require('@vercel/blob') : null;

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.bmp']);

function sanitizeBase(name) {
  const clean = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(-60);
  return clean || 'foto';
}

async function savePhoto(file) {
  const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
  const base = sanitizeBase(path.basename(file.originalname || 'foto', ext));
  const name = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}-${base}${ext}`;

  if (useBlob) {
    const res = await blob.put('photos/' + name, file.buffer, {
      access: 'public',
      contentType: file.mimetype || 'application/octet-stream',
      addRandomSuffix: false,
    });
    return { name, url: res.url };
  }

  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.writeFileSync(path.join(UPLOAD_DIR, name), file.buffer);
  return { name, url: '/uploads/' + encodeURIComponent(name) };
}

async function listPhotos() {
  if (useBlob) {
    let cursor;
    const all = [];
    do {
      const page = await blob.list({ prefix: 'photos/', cursor, limit: 1000 });
      all.push(...page.blobs);
      cursor = page.cursor;
    } while (cursor);
    return all
      .filter((b) => IMAGE_EXT.has(path.extname(b.pathname).toLowerCase()))
      .map((b) => ({ name: path.basename(b.pathname), url: b.url }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  if (!fs.existsSync(UPLOAD_DIR)) return [];
  return fs
    .readdirSync(UPLOAD_DIR)
    .filter((f) => IMAGE_EXT.has(path.extname(f).toLowerCase()))
    .sort()
    .map((name) => ({ name, url: '/uploads/' + encodeURIComponent(name) }));
}

async function deletePhoto(name) {
  const safe = path.basename(name);
  if (useBlob) {
    const key = 'photos/' + safe;
    const page = await blob.list({ prefix: key, limit: 100 });
    for (const b of page.blobs) {
      if (b.pathname === key) await blob.del(b.url);
    }
    return;
  }
  fs.rmSync(path.join(UPLOAD_DIR, safe), { force: true });
}

async function readConfig() {
  if (useBlob) {
    try {
      const page = await blob.list({ prefix: 'config.json', limit: 1 });
      if (!page.blobs.length) return {};
      const r = await fetch(page.blobs[0].url + '?v=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return {};
      return await r.json();
    } catch {
      return {};
    }
  }
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return {};
  }
}

async function writeConfig(cfg) {
  if (useBlob) {
    await blob.put('config.json', JSON.stringify(cfg), {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json',
    });
    return;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
}

module.exports = { useBlob, savePhoto, listPhotos, deletePhoto, readConfig, writeConfig, UPLOAD_DIR };
