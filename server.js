const express = require('express');
const fs = require('fs');
const path = require('path');
const webpush = require('web-push');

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
    category: 'Cibo & Drink',
    cooldownDays: 7,
    expireHours: 48,
    assignedTo: 'both'
  },
  {
    id: 'c2',
    emoji: '🎬',
    title: 'Diritto di Veto sul Film/Serie',
    description: 'Permette di bocciare istantaneamente la proposta dell’altro e scegliere cosa guardare.',
    category: 'Tempo Libero',
    cooldownDays: 14,
    expireHours: 24,
    assignedTo: 'both'
  },
  {
    id: 'c3',
    emoji: '⏰',
    title: 'Jolly Anti-Ritardo (15 min)',
    description: 'Annulla qualsiasi lamentela o rimprovero per un ritardo fino a 15 minuti.',
    category: 'Jolly & Salvavita',
    cooldownDays: 15,
    expireHours: 12,
    assignedTo: 'both'
  },
  {
    id: 'c4',
    emoji: '🍕',
    title: 'Scelta Assoluta del Ristorante',
    description: 'Oggi si mangia esattamente dove dico io, zero obiezioni.',
    category: 'Cibo & Drink',
    cooldownDays: 21,
    expireHours: 72,
    assignedTo: 'both'
  },
  {
    id: 'c5',
    emoji: '🚗',
    title: 'Passaggio Chauffeur',
    description: 'Guida l’altro, inclusa la gestione della playlist in auto.',
    category: 'Favori & Passaggi',
    cooldownDays: 30,
    expireHours: 48,
    assignedTo: 'both'
  },
  {
    id: 'c6',
    emoji: '🎟️',
    title: 'Uscita "No-Brain"',
    description: 'L’altro organizza interamente una serata o un’uscita (posto, orario, programma).',
    category: 'Tempo Libero',
    cooldownDays: 45,
    expireHours: 168,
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
    history: [],
    pushSubscriptions: {
      Alessio: [],
      Federica: []
    },
    vapidKeys: null
  };
}

function normalizeDB(db) {
  db.coupons = (db.coupons || []).map(c => ({
    ...c,
    category: c.category || 'Generale',
    expireHours: c.expireHours !== undefined ? Number(c.expireHours) : 48
  }));
  db.usageState = db.usageState || { Alessio: {}, Federica: {} };
  db.pending = db.pending || [];
  db.history = db.history || [];
  db.pushSubscriptions = db.pushSubscriptions || { Alessio: [], Federica: [] };
  if (!Array.isArray(db.pushSubscriptions.Alessio)) db.pushSubscriptions.Alessio = [];
  if (!Array.isArray(db.pushSubscriptions.Federica)) db.pushSubscriptions.Federica = [];
  return db;
}

function purgeExpiredPending(db) {
  const now = Date.now();
  let changed = false;
  const activePending = [];

  for (const item of db.pending) {
    if (item.expiresAt && now >= item.expiresAt) {
      changed = true;
      db.history.unshift({
        id: 'h_exp_' + now + '_' + Math.random().toString(36).slice(2, 6),
        couponId: item.couponId,
        emoji: item.emoji,
        title: item.title,
        redeemedBy: item.redeemedBy,
        owedBy: item.owedBy,
        redeemedAt: item.redeemedAt,
        proposedDate: item.proposedDate || null,
        proposedTime: item.proposedTime || null,
        completedAt: now,
        status: 'expired'
      });
    } else {
      activePending.push(item);
    }
  }

  if (changed) {
    db.pending = activePending;
  }
  return changed;
}

async function readDB() {
  let db;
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
    db = normalizeDB(JSON.parse(json.result));
  } else {
    if (!fs.existsSync(path.dirname(DATA_FILE))) {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    }
    if (!fs.existsSync(DATA_FILE)) {
      const initial = getInitialData();
      fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2));
      return initial;
    }
    db = normalizeDB(JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')));
  }

  if (purgeExpiredPending(db)) {
    await writeDB(db);
  }
  return db;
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

async function ensureVapidKeys(db) {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return {
      publicKey: process.env.VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY
    };
  }
  if (!db.vapidKeys || !db.vapidKeys.publicKey || !db.vapidKeys.privateKey) {
    db.vapidKeys = webpush.generateVAPIDKeys();
    await writeDB(db);
  }
  return db.vapidKeys;
}

async function sendWebPushToUser(db, targetUser, payloadObj) {
  try {
    const subs = db.pushSubscriptions?.[targetUser] || [];
    if (subs.length === 0) return;

    const vapid = await ensureVapidKeys(db);
    webpush.setVapidDetails(
      'mailto:besties@example.com',
      vapid.publicKey,
      vapid.privateKey
    );

    const payload = JSON.stringify(payloadObj);
    const validSubs = [];
    let removedAny = false;

    for (const sub of subs) {
      try {
        await webpush.sendNotification(sub, payload);
        validSubs.push(sub);
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          removedAny = true;
        } else {
          validSubs.push(sub);
        }
      }
    }

    if (removedAny) {
      db.pushSubscriptions[targetUser] = validSubs;
      await writeDB(db);
    }
  } catch (err) {
    console.error('Errore invio Web Push:', err.message);
  }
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

app.get('/api/vapid-public-key', authMiddleware, async (req, res) => {
  try {
    const db = await readDB();
    const vapid = await ensureVapidKeys(db);
    res.json({ publicKey: vapid.publicKey });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/push/subscribe', authMiddleware, async (req, res) => {
  try {
    const { user, subscription } = req.body;
    if (!['Alessio', 'Federica'].includes(user) || !subscription || !subscription.endpoint) {
      return res.status(400).json({ error: 'Dati sottoscrizione push non validi' });
    }
    const db = await readDB();
    await ensureVapidKeys(db);
    const list = db.pushSubscriptions[user] || [];
    const idx = list.findIndex(s => s.endpoint === subscription.endpoint);
    if (idx === -1) {
      list.push(subscription);
    } else {
      list[idx] = subscription;
    }
    db.pushSubscriptions[user] = list;
    await writeDB(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/push/test', authMiddleware, async (req, res) => {
  try {
    const { user } = req.body;
    const db = await readDB();
    await sendWebPushToUser(db, user, {
      title: '🔔 Notifiche attive!',
      body: `Ciao ${user}, riceverai qui gli avvisi sui coupon.`,
      url: '/'
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/state', authMiddleware, async (req, res) => {
  try {
    const db = await readDB();
    // Non esponiamo la chiave privata VAPID al client
    const { vapidKeys, ...safeDb } = db;
    res.json(safeDb);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/redeem', authMiddleware, async (req, res) => {
  try {
    const { user, couponId, proposedDate, proposedTime, note } = req.body;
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
    const expireHours = Number(coupon.expireHours) || 0;

    let baseTimeForExpiry = now;
    if (proposedDate) {
      const timeStr = proposedTime && /^\d{2}:\d{2}$/.test(proposedTime) ? proposedTime : '23:59';
      const parsedTs = new Date(`${proposedDate}T${timeStr}:00`).getTime();
      if (!Number.isNaN(parsedTs) && parsedTs > now) {
        baseTimeForExpiry = parsedTs;
      }
    }
    const expiresAt = expireHours > 0 ? baseTimeForExpiry + (expireHours * 60 * 60 * 1000) : null;

    const pendingItem = {
      id: 'p_' + now,
      couponId: coupon.id,
      emoji: coupon.emoji,
      title: coupon.title,
      description: coupon.description,
      category: coupon.category,
      redeemedBy: user,
      owedBy: targetUser,
      redeemedAt: now,
      proposedDate: proposedDate || null,
      proposedTime: proposedTime || null,
      note: (note || '').trim(),
      dateStatus: proposedDate ? 'proposed' : 'unscheduled',
      expiresAt
    };

    db.pending.unshift(pendingItem);
    await writeDB(db);

    const dateSnippet = proposedDate
      ? ` per il ${proposedDate}${proposedTime ? ' alle ' + proposedTime : ''}`
      : '';
    await sendWebPushToUser(db, targetUser, {
      title: `${coupon.emoji} ${user} ha riscattato un coupon!`,
      body: `${coupon.title}${dateSnippet}${pendingItem.note ? ' — "' + pendingItem.note + '"' : ''}`,
      url: '/'
    });

    res.json({ ok: true, pendingItem });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/pending/:id/schedule', authMiddleware, async (req, res) => {
  try {
    const { proposedDate, proposedTime, note, action, byUser } = req.body;
    const db = await readDB();
    const item = db.pending.find(p => p.id === req.params.id);

    if (!item) {
      return res.status(404).json({ error: 'Coupon in sospeso non trovato' });
    }

    const sender = byUser || 'L’altro';
    const recipient = sender === 'Alessio' ? 'Federica' : (sender === 'Federica' ? 'Alessio' : item.redeemedBy);

    if (action === 'accept') {
      item.dateStatus = 'accepted';
      await writeDB(db);
      await sendWebPushToUser(db, item.redeemedBy, {
        title: `✅ Data confermata da ${sender}!`,
        body: `${item.emoji} ${item.title} (${item.proposedDate}${item.proposedTime ? ' alle ' + item.proposedTime : ''})`,
        url: '/'
      });
    } else if (proposedDate) {
      item.proposedDate = proposedDate;
      item.proposedTime = proposedTime || null;
      if (note !== undefined) item.note = note.trim();
      item.dateStatus = 'proposed';

      const coupon = db.coupons.find(c => c.id === item.couponId);
      const expireHours = coupon ? Number(coupon.expireHours) || 0 : 0;
      const now = Date.now();
      const timeStr = proposedTime && /^\d{2}:\d{2}$/.test(proposedTime) ? proposedTime : '23:59';
      const parsedTs = new Date(`${proposedDate}T${timeStr}:00`).getTime();
      const baseTs = (!Number.isNaN(parsedTs) && parsedTs > now) ? parsedTs : now;
      item.expiresAt = expireHours > 0 ? baseTs + (expireHours * 60 * 60 * 1000) : null;

      await writeDB(db);
      await sendWebPushToUser(db, recipient, {
        title: `📅 Nuova data proposta da ${sender}`,
        body: `${item.emoji} ${item.title}: ${proposedDate}${proposedTime ? ' alle ' + proposedTime : ''}`,
        url: '/'
      });
    }

    res.json({ ok: true, pendingItem: item });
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
      return res.status(404).json({ error: 'Richiesta non trovata o già scaduta' });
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
      proposedDate: item.proposedDate || null,
      proposedTime: item.proposedTime || null,
      completedAt: now,
      confirmedBy: user,
      status: 'completed'
    });

    db.pending.splice(idx, 1);
    await writeDB(db);

    await sendWebPushToUser(db, item.redeemedBy, {
      title: `🎉 Coupon onorato da ${user || item.owedBy}!`,
      body: `${item.emoji} ${item.title} è stato completato. Il timer di ricarica è partito.`,
      url: '/'
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/cancel-pending', authMiddleware, async (req, res) => {
  try {
    const { pendingId } = req.body;
    const db = await readDB();
    const idx = db.pending.findIndex(p => p.id === pendingId);
    if (idx === -1) {
      return res.status(404).json({ error: 'Richiesta non trovata' });
    }
    db.pending.splice(idx, 1);
    await writeDB(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/coupons', authMiddleware, async (req, res) => {
  try {
    const { emoji, title, description, category, cooldownDays, expireHours, assignedTo } = req.body;
    if (!title || !cooldownDays || cooldownDays < 1) {
      return res.status(400).json({ error: 'Compila titolo e giorni di ricarica validi' });
    }

    const db = await readDB();
    const newCoupon = {
      id: 'c_' + Date.now(),
      emoji: (emoji || '🎁').trim(),
      title: title.trim(),
      description: (description || '').trim(),
      category: (category || 'Generale').trim(),
      cooldownDays: Number(cooldownDays),
      expireHours: expireHours !== '' && expireHours !== undefined ? Math.max(0, Number(expireHours)) : 48,
      assignedTo: ['Alessio', 'Federica', 'both'].includes(assignedTo) ? assignedTo : 'both'
    };

    db.coupons.push(newCoupon);
    await writeDB(db);
    res.json({ ok: true, coupon: newCoupon });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/coupons/:id', authMiddleware, async (req, res) => {
  try {
    const { emoji, title, description, category, cooldownDays, expireHours, assignedTo, resetCooldown } = req.body;
    const db = await readDB();
    const coupon = db.coupons.find(c => c.id === req.params.id);

    if (!coupon) {
      return res.status(404).json({ error: 'Coupon non trovato' });
    }
    if (!title || !cooldownDays || cooldownDays < 1) {
      return res.status(400).json({ error: 'Titolo e giorni di ricarica obbligatori' });
    }

    coupon.emoji = (emoji || coupon.emoji).trim();
    coupon.title = title.trim();
    coupon.description = (description !== undefined ? description : coupon.description).trim();
    coupon.category = (category || coupon.category || 'Generale').trim();
    coupon.cooldownDays = Number(cooldownDays);
    coupon.expireHours = expireHours !== '' && expireHours !== undefined ? Math.max(0, Number(expireHours)) : 0;
    if (['Alessio', 'Federica', 'both'].includes(assignedTo)) {
      coupon.assignedTo = assignedTo;
    }

    if (resetCooldown) {
      if (db.usageState.Alessio) delete db.usageState.Alessio[coupon.id];
      if (db.usageState.Federica) delete db.usageState.Federica[coupon.id];
    }

    await writeDB(db);
    res.json({ ok: true, coupon });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/coupons/:id', authMiddleware, async (req, res) => {
  try {
    const db = await readDB();
    db.coupons = db.coupons.filter(c => c.id !== req.params.id);
    db.pending = db.pending.filter(p => p.couponId !== req.params.id);
    await writeDB(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server avviato sulla porta ${PORT} (${UPSTASH_URL ? 'Upstash Redis' : 'Locale JSON'})`);
});
