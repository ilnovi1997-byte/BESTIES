const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data', 'db.json');
const APP_PIN = process.env.APP_PIN || '0000';

const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL;
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
const REDIS_KEY = 'besties_coupons_db';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const DEFAULT_COUPONS = [
  {
    id: 'c1',
    emoji: '☕',
    title: 'Caffè o Colazione Offerta',
    description: 'Valido per un caffè, cappuccino o brioche al bar senza discutere su chi paga.',
    cooldownDays: 7,
    assignedTo: 'both'
  },
  {
    id: 'c2',
    emoji: '🎬',
    title: 'Diritto di Veto sul Film/Serie',
    description: 'Permette di bocciare istantaneamente la proposta dell’altro e scegliere cosa guardare.',
    cooldownDays: 14,
    assignedTo: 'both'
  },
  {
    id: 'c3',
    emoji: '⏰',
    title: 'Jolly Anti-Ritardo (15 min)',
    description: 'Annulla qualsiasi lamentela o rimprovero per un ritardo fino a 15 minuti.',
    cooldownDays: 15,
    assignedTo: 'both'
  },
  {
    id: 'c4',
    emoji: '🍕',
    title: 'Scelta Assoluta del Ristorante',
    description: 'Oggi si mangia esattamente dove dico io, zero obiezioni.',
    cooldownDays: 21,
    assignedTo: 'both'
  },
  {
    id: 'c5',
    emoji: '🚗',
    title: 'Passaggio Chauffeur',
    description: 'Guida l’altro, inclusa la gestione della playlist in auto.',
    cooldownDays: 30,
    assignedTo: 'both'
  },
  {
    id: 'c6',
    emoji: '🎟️',
    title: 'Uscita "No-Brain"',
    description: 'L’altro organizza interamente una serata o un’uscita (posto, orario, programma).',
    cooldownDays: 45,
    assignedTo: 'both'
  }
];

function getInitialData() {
  return {
    coupons: DEFAULT_COUPONS,
    usageState: {
      Alessio: {},
      Federica: {}
    },
    pending: [],
    history: []
  };
}

async function readDB() {
  if (UPSTASH_URL && UPSTASH_TOKEN) {
    const res = await fetch(`${UPSTASH_URL}/get/${REDIS_KEY}`, {
      headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` }
    });
    if (!res.ok) throw new Error('Errore lettura Upstash Redis');
    const json = await res.json();
    if (!json.result) {
      const initial = getInitialData();
      await writeDB(initial);
      return initial;
    }
    return JSON.parse(json.result);
  }

  // Fallback locale su file JSON
  if (!fs.existsSync(path.dirname(DATA_FILE))) {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    const initial = getInitialData();
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

async function writeDB(data) {
  if (UPSTASH_URL && UPSTASH_TOKEN) {
    const res = await fetch(`${UPSTASH_URL}/set/${REDIS_KEY}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${UPSTASH_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Errore scrittura Upstash Redis');
    return;
  }

  if (!fs.existsSync(path.dirname(DATA_FILE))) {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  }
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function authMiddleware(req, res, next) {
  const pin = req.headers['x-app-pin'];
  if (pin !== APP_PIN) {
    return res.status(401).json({ error: 'PIN non valido' });
  }
  next();
}

app.get('/health', (req, res) => {
  res.json({
    ok: true,
    storage: UPSTASH_URL && UPSTASH_TOKEN ? 'upstash-redis' : 'local-json'
  });
});

app.post('/api/login', (req, res) => {
  const { pin, user } = req.body;
  if (pin !== APP_PIN) {
    return res.status(401).json({ error: 'PIN errato. Riprova!' });
  }
  if (!['Alessio', 'Federica'].includes(user)) {
    return res.status(400).json({ error: 'Utente non valido.' });
  }
  res.json({ ok: true, user });
});

app.get('/api/state', authMiddleware, async (req, res) => {
  try {
    const db = await readDB();
    res.json(db);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/redeem', authMiddleware, async (req, res) => {
  try {
    const { user, couponId } = req.body;
    if (!['Alessio', 'Federica'].includes(user)) {
      return res.status(400).json({ error: 'Utente non valido' });
    }

    const db = await readDB();
    const coupon = db.coupons.find(c => c.id === couponId);
    if (!coupon) {
      return res.status(404).json({ error: 'Coupon non trovato' });
    }

    if (coupon.assignedTo !== 'both' && coupon.assignedTo !== user) {
      return res.status(403).json({ error: 'Questo coupon non è assegnato a te' });
    }

    const alreadyPending = db.pending.find(p => p.couponId === couponId && p.redeemedBy === user);
    if (alreadyPending) {
      return res.status(400).json({ error: 'Coupon già attivato e in attesa di essere onorato' });
    }

    const lastCompletedAt = db.usageState[user]?.[couponId] || 0;
    const cooldownMs = coupon.cooldownDays * 24 * 60 * 60 * 1000;
    const now = Date.now();

    if (lastCompletedAt && (now - lastCompletedAt < cooldownMs)) {
      return res.status(400).json({ error: 'Coupon ancora in ricarica' });
    }

    const targetUser = user === 'Alessio' ? 'Federica' : 'Alessio';
    const pendingItem = {
      id: 'p_' + now,
      couponId: coupon.id,
      emoji: coupon.emoji,
      title: coupon.title,
      description: coupon.description,
      redeemedBy: user,
      owedBy: targetUser,
      redeemedAt: now
    };

    db.pending.unshift(pendingItem);
    await writeDB(db);
    res.json({ ok: true, pendingItem });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/complete', authMiddleware, async (req, res) => {
  try {
    const { pendingId, user } = req.body;
    const db = await readDB();
    const idx = db.pending.findIndex(p => p.id === pendingId);

    if (idx === -1) {
      return res.status(404).json({ error: 'Richiesta non trovata' });
    }

    const item = db.pending[idx];
    const now = Date.now();

    if (!db.usageState[item.redeemedBy]) {
      db.usageState[item.redeemedBy] = {};
    }
    db.usageState[item.redeemedBy][item.couponId] = now;

    db.history.unshift({
      id: 'h_' + now,
      couponId: item.couponId,
      emoji: item.emoji,
      title: item.title,
      redeemedBy: item.redeemedBy,
      owedBy: item.owedBy,
      redeemedAt: item.redeemedAt,
      completedAt: now,
      confirmedBy: user
    });

    db.pending.splice(idx, 1);
    await writeDB(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/coupons', authMiddleware, async (req, res) => {
  try {
    const { emoji, title, description, cooldownDays, assignedTo } = req.body;
    if (!title || !cooldownDays || cooldownDays < 1) {
      return res.status(400).json({ error: 'Compila titolo e giorni di ricarica validi' });
    }

    const db = await readDB();
    const newCoupon = {
      id: 'c_' + Date.now(),
      emoji: (emoji || '🎁').trim(),
      title: title.trim(),
      description: (description || '').trim(),
      cooldownDays: Number(cooldownDays),
      assignedTo: ['Alessio', 'Federica', 'both'].includes(assignedTo) ? assignedTo : 'both'
    };

    db.coupons.push(newCoupon);
    await writeDB(db);
    res.json({ ok: true, coupon: newCoupon });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/coupons/:id', authMiddleware, async (req, res) => {
  try {
    const db = await readDB();
    db.coupons = db.coupons.filter(c => c.id !== req.params.id);
    await writeDB(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server avviato sulla porta ${PORT} (${UPSTASH_URL ? 'Upstash Redis' : 'Locale JSON'})`);
});
