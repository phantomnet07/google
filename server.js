const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 10000;
const DATA_FILE = path.join(__dirname, 'data.json');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function readStore() {
  if (!fs.existsSync(DATA_FILE)) {
    return { savedUrls: [], notes: '' };
  }
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return { savedUrls: [], notes: '' };
  }
}

function writeStore(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// Health & API status
app.get('/api/status', (req, res) => {
  res.json({
    status: 'ok',
    mode: 'local-html-frontend + render-api-backend',
    uptimeSeconds: Math.floor(process.uptime())
  });
});

// Fetch page title & text preview via backend (helps bypass browser CORS limits)
app.post('/api/fetch', async (req, res) => {
  const { url } = req.body || {};
  if (!url || !/^https?:\/\//i.test(url)) {
    return res.status(400).json({ error: 'Provide a valid http or https URL.' });
  }

  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 RenderBrowserClient/1.0' },
      signal: AbortSignal.timeout(8000)
    });
    const html = await response.text();
    const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    const title = titleMatch ? titleMatch[1].trim() : url;

    res.json({
      url,
      status: response.status,
      title,
      previewText: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600)
    });
  } catch (err) {
    res.status(502).json({ error: err.message || 'Failed to fetch URL' });
  }
});

// Backend JSON storage endpoints
app.get('/api/items', (req, res) => {
  res.json(readStore());
});

app.post('/api/items', (req, res) => {
  const current = readStore();
  const next = {
    savedUrls: Array.isArray(req.body?.savedUrls) ? req.body.savedUrls : current.savedUrls,
    notes: typeof req.body?.notes === 'string' ? req.body.notes : current.notes
  };
  writeStore(next);
  res.json(next);
});

// Fallback to HTML frontend
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on port ${PORT}`);
});
