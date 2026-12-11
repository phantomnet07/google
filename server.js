const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 10000;
const DATA_FILE = path.join(__dirname, 'workspace-data.json');

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const defaultState = {
  savedUrls: [],
  accounts: [], // { site, username, note, updatedAt }
  notes: '',
  history: [],
  updatedAt: new Date().toISOString()
};

function readState() {
  if (!fs.existsSync(DATA_FILE)) {
    return { ...defaultState };
  }
  try {
    return { ...defaultState, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) };
  } catch {
    return { ...defaultState };
  }
}

function writeState(next) {
  const payload = {
    savedUrls: Array.isArray(next.savedUrls) ? next.savedUrls : [],
    accounts: Array.isArray(next.accounts) ? next.accounts : [],
    notes: typeof next.notes === 'string' ? next.notes : '',
    history: Array.isArray(next.history) ? next.history.slice(0, 100) : [],
    updatedAt: new Date().toISOString()
  };
  fs.writeFileSync(DATA_FILE, JSON.stringify(payload, null, 2));
  return payload;
}

app.get('/api/status', (req, res) => {
  res.json({
    status: 'ok',
    searchEngine: process.env.GOOGLE_CSE_KEY && process.env.GOOGLE_CSE_CX ? 'google-cse' : 'web-fallback',
    uptimeSeconds: Math.floor(process.uptime())
  });
});

// Search endpoint: uses Google Custom Search JSON API if configured, otherwise fallback
app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    return res.status(400).json({ error: 'Missing query parameter q' });
  }

  try {
    if (process.env.GOOGLE_CSE_KEY && process.env.GOOGLE_CSE_CX) {
      const apiUrl = new URL('https://www.googleapis.com/customsearch/v1');
      apiUrl.searchParams.set('key', process.env.GOOGLE_CSE_KEY);
      apiUrl.searchParams.set('cx', process.env.GOOGLE_CSE_CX);
      apiUrl.searchParams.set('q', q);

      const r = await fetch(apiUrl.toString(), { signal: AbortSignal.timeout(8000) });
      const data = await r.json();
      const results = (data.items || []).map((item) => ({
        title: item.title,
        link: item.link,
        snippet: item.snippet || ''
      }));
      return res.json({ query: q, results });
    }

    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
    const r = await fetch(ddgUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 RenderWorkspace/1.1' },
      signal: AbortSignal.timeout(8000)
    });
    const html = await r.text();
    const matches = [...html.matchAll(/<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
    const results = matches.slice(0, 8).map((m) => ({
      link: m[1].replace(/&amp;/g, '&'),
      title: m[2].replace(/<[^>]+>/g, '').trim(),
      snippet: ''
    }));
    res.json({ query: q, results });
  } catch (err) {
    res.status(502).json({ error: err.message || 'Search failed' });
  }
});

// Get synced workspace data
app.get('/api/sync', (req, res) => {
  res.json(readState());
});

// Auto-sync / merge workspace data on server
app.post('/api/sync', (req, res) => {
  const current = readState();
  const incoming = req.body || {};
  const merged = writeState({
    savedUrls: Array.isArray(incoming.savedUrls) ? incoming.savedUrls : current.savedUrls,
    accounts: Array.isArray(incoming.accounts) ? incoming.accounts : current.accounts,
    notes: typeof incoming.notes === 'string' ? incoming.notes : current.notes,
    history: Array.isArray(incoming.history) ? incoming.history : current.history
  });
  res.json(merged);
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Workspace server listening on port ${PORT}`);
});
