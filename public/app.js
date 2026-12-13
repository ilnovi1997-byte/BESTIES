const BUILTIN_ICONS = [
  {
    group: 'Cibo & Drink',
    icons: ['☕', '🥐', '🍕', '🍔', '🍣', '🍝', '🌮', '🍦', '🍰', '🍷', '🍹', '🍺', '🥂', '🍿']
  },
  {
    group: 'Tempo Libero & Uscite',
    icons: ['🎬', '🎟️', '🎮', '🎲', '🎵', '🎤', '🎧', '🎨', '📸', '🎳', '🏖️', '✈️', '🏕️', '🛍️']
  },
  {
    group: 'Jolly & Salvavita',
    icons: ['⏰', '🛡️', '🃏', '🆘', '🤫', '💤', '🔋', '🍀', '🎯', '⚡', '👑', '🏆', '🔥', '✨']
  },
  {
    group: 'Favori, Relax & Regali',
    icons: ['🎁', '🚗', '💆', '🧖', '🧹', '🍳', '🐕', '💐', '🧸', '💌', '🤝', '🫶', '🌟', '🎉']
  }
];

function renderIconPicker(prefix) {
  const container = document.getElementById(`${prefix}-icon-picker`);
  const hiddenInput = document.getElementById(`${prefix}-emoji`);
  const preview = document.getElementById(`${prefix}-emoji-preview`);
  const trigger = document.getElementById(`${prefix}-emoji-trigger`);

  if (!container || !hiddenInput || !preview || !trigger) return;

  const currentVal = hiddenInput.value || '🎁';
  preview.textContent = currentVal;

  container.innerHTML = BUILTIN_ICONS.map(section => `
    <div class="icon-group-label">${section.group}</div>
    <div class="icon-grid">
      ${section.icons.map(ic => `
        <button type="button" class="icon-choice-btn ${ic === currentVal ? 'selected' : ''}" data-icon="${ic}">
          ${ic}
        </button>
      `).join('')}
    </div>
  `).join('');

  container.querySelectorAll('.icon-choice-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const chosen = btn.dataset.icon;
      hiddenInput.value = chosen;
      preview.textContent = chosen;
      container.querySelectorAll('.icon-choice-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      container.classList.add('hidden');
    });
  });

  if (!trigger.dataset.bound) {
    trigger.dataset.bound = '1';
    trigger.addEventListener('click', () => {
      container.classList.toggle('hidden');
    });
  }
}

function toISODate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatReadableDate(isoStr, timeStr) {
  if (!isoStr) return '';
  const [y, m, d] = isoStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const formatted = dt.toLocaleDateString('it-IT', {
    weekday: 'short',
    day: '2-digit',
    month: 'short'
  });
  return timeStr ? `${formatted} alle ${timeStr}` : formatted;
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const todayObj = new Date();

let state = {
  user: localStorage.getItem('besties_user') || null,
  pin: localStorage.getItem('besties_pin') || null,
  selectedCategory: 'Tutte',
  calYear: todayObj.getFullYear(),
  calMonth: todayObj.getMonth(),
  calSelectedDate: toISODate(todayObj),
  db: null
};

const loginScreen = document.getElementById('login-screen');
const appScreen = document.getElementById('app-screen');
const pinInput = document.getElementById('pin-input');
const loginError = document.getElementById('login-error');

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 3000);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-app-pin': state.pin || '',
      ...(options.headers || {})
    }
  });
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401) {
      logout();
    }
    throw new Error(data.error || 'Errore di rete');
  }
  return data;
}

function logout() {
  localStorage.removeItem('besties_user');
  localStorage.removeItem('besties_pin');
  state.user = null;
  state.pin = null;
  appScreen.classList.add('hidden');
  loginScreen.classList.remove('hidden');
}

// ================= PWA & WEB PUSH =================
let swRegistration = null;

async function setupServiceWorker() {
  if ('serviceWorker' in navigator) {
    try {
      swRegistration = await navigator.serviceWorker.register('/sw.js');
    } catch (err) {
      console.warn('SW non registrato:', err);
    }
  }
}

async function updatePushUI() {
  const btn = document.getElementById('push-toggle-btn');
  const hintBox = document.getElementById('push-hint-box');
  const hintText = document.getElementById('push-hint-text');

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    if (isIOS && !isStandalone) {
      btn.textContent = '📲 Installa';
      hintText.innerHTML = 'Su iPhone: premi <strong>Condividi</strong> in basso e poi <strong>“Aggiungi alla schermata Home”</strong> per attivare le notifiche push.';
      hintBox.classList.remove('hidden');
    } else {
      btn.classList.add('hidden');
    }
    return;
  }

  if (Notification.permission === 'granted') {
    btn.textContent = '🔔 ON';
    btn.classList.add('push-active');
    hintBox.classList.add('hidden');
    subscribeDevicePush(true).catch(() => {});
  } else if (Notification.permission === 'denied') {
    btn.textContent = '🔕 OFF';
    btn.classList.remove('push-active');
  } else {
    btn.textContent = '🔔 Notifiche';
    btn.classList.remove('push-active');
  }
}

async function subscribeDevicePush(silent = false) {
  if (!swRegistration) await setupServiceWorker();
  if (!swRegistration || !('PushManager' in window)) {
    if (!silent) showToast('Notifiche push non supportate su questo browser. Su iPhone aggiungi prima alla schermata Home.');
    return;
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    if (!silent) showToast('Permesso notifiche non concesso.');
    updatePushUI();
    return;
  }

  const { publicKey } = await api('/api/vapid-public-key');
  let sub = await swRegistration.pushManager.getSubscription();
  if (!sub) {
    sub = await swRegistration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey)
    });
  }

  await api('/api/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({
      user: state.user,
      subscription: sub.toJSON()
    })
  });

  if (!silent) {
    await api('/api/push/test', {
      method: 'POST',
      body: JSON.stringify({ user: state.user })
    });
    showToast('Notifiche push attivate su questo dispositivo! 🔔');
  }
  updatePushUI();
}

document.getElementById('push-toggle-btn').addEventListener('click', () => {
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isIOS && !isStandalone) {
    showToast('Su iPhone tocca Condividi → Aggiungi alla schermata Home, poi apri l’app da lì.');
    return;
  }
  subscribeDevicePush(false).catch(err => showToast(err.message));
});

document.getElementById('close-hint-btn').addEventListener('click', () => {
  document.getElementById('push-hint-box').classList.add('hidden');
});

// ================= AUTH & NAV =================
document.querySelectorAll('.user-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    const selectedUser = btn.dataset.user;
    const enteredPin = pinInput.value.trim();
    if (!enteredPin) {
      loginError.textContent = 'Inserisci il PIN condiviso.';
      loginError.classList.remove('hidden');
      return;
    }

    try {
      loginError.classList.add('hidden');
      await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: enteredPin, user: selectedUser })
      }).then(async r => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
      });

      state.user = selectedUser;
      state.pin = enteredPin;
      localStorage.setItem('besties_user', selectedUser);
      localStorage.setItem('besties_pin', enteredPin);
      initApp();
    } catch (err) {
      loginError.textContent = err.message;
      loginError.classList.remove('hidden');
    }
  });
});

document.getElementById('switch-user-btn').addEventListener('click', logout);

document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const target = btn.dataset.tab;
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
    document.getElementById(`tab-${target}`).classList.remove('hidden');
    if (target === 'calendar') renderCalendar();
    if (target === 'create') renderIconPicker('c');
  });
});

function formatRemaining(ms) {
  if (ms <= 0) return '0s';
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}g ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
  return `${mins}m ${secs}s`;
}

function formatDate(ts) {
  return new Date(ts).toLocaleDateString('it-IT', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function buildWhatsAppUrl(item) {
  const appUrl = window.location.origin;
  const datePart = item.proposedDate
    ? ` per ${formatReadableDate(item.proposedDate, item.proposedTime)}`
    : '';
  const notePart = item.note ? ` ("${item.note}")` : '';
  const text = `${item.emoji} Ho appena attivato il coupon "${item.title}"${datePart}${notePart}! Apri l'app per confermare: ${appUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

async function loadState() {
  state.db = await api('/api/state');
  render();
}

function getReadyCouponsForUser() {
  if (!state.db || !state.user) return [];
  const { coupons, usageState, pending } = state.db;
  const now = Date.now();
  return coupons.filter(c => {
    if (c.assignedTo !== 'both' && c.assignedTo !== state.user) return false;
    const isPending = pending.some(p => p.couponId === c.id && p.redeemedBy === state.user);
    const lastUsed = usageState[state.user]?.[c.id] || 0;
    const remainingMs = lastUsed ? (lastUsed + c.cooldownDays * 86400000 - now) : 0;
    return !isPending && remainingMs <= 0;
  });
}

function render() {
  if (!state.db || !state.user) return;
  const { coupons, usageState, pending, history } = state.db;

  document.getElementById('greeting-title').textContent = `Ciao, ${state.user}`;
  const avatarEl = document.getElementById('active-avatar');
  avatarEl.textContent = state.user.charAt(0).toUpperCase();
  avatarEl.classList.toggle('is-federica', state.user === 'Federica');

  // Render Pending
  const pendingSection = document.getElementById('pending-section');
  const pendingList = document.getElementById('pending-list');
  document.getElementById('pending-count').textContent = pending.length;

  if (pending.length === 0) {
    pendingSection.classList.add('hidden');
  } else {
    pendingSection.classList.remove('hidden');
    pendingList.innerHTML = pending.map(item => {
      const isOwedByMe = item.owedBy === state.user;
      const expiryHtml = item.expiresAt
        ? `<div class="pending-expiry" data-pending-expires="${item.expiresAt}">Scade tra ${formatRemaining(item.expiresAt - Date.now())}</div>`
        : '';

      let scheduleHtml = '';
      if (item.proposedDate) {
        const isAccepted = item.dateStatus === 'accepted';
        const dateLabel = formatReadableDate(item.proposedDate, item.proposedTime);
        scheduleHtml = `
          <div class="proposed-date-box ${isAccepted ? 'accepted' : ''}">
            <span>📅 ${isAccepted ? 'Confermata:' : 'Proposta:'} ${dateLabel}</span>
            <div style="display:flex; gap:6px;">
              ${!isAccepted && isOwedByMe
                ? `<button type="button" class="small-action-btn" onclick="acceptProposedDate('${item.id}')">Accetta</button>`
                : ''}
              <button type="button" class="small-action-btn" onclick="openRescheduleModal('${item.id}')">Cambia data</button>
            </div>
          </div>
        `;
      } else {
        scheduleHtml = `
          <div class="proposed-date-box">
            <span>📅 Nessuna data fissata</span>
            <button type="button" class="small-action-btn" onclick="openRescheduleModal('${item.id}')">Fissa data</button>
          </div>
        `;
      }

      const noteHtml = item.note ? `<div class="pending-note">💬 “${item.note}”</div>` : '';
      const waHref = buildWhatsAppUrl(item);

      return `
        <div class="pending-item">
          <div>
            <strong>${item.emoji} ${item.title}</strong>
            <div class="pending-meta">
              ${isOwedByMe
                ? `Riscattato da <strong>${item.redeemedBy}</strong> • Tocca a te onorarlo!`
                : `Hai attivato questo coupon verso <strong>${item.owedBy}</strong>`}
            </div>
            ${scheduleHtml}
            ${noteHtml}
            ${expiryHtml}
          </div>
          <div class="pending-actions">
            ${isOwedByMe
              ? `<button class="confirm-btn" onclick="completePending('${item.id}')">Segna come fatto ✓</button><span></span>`
              : `<div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                   <a href="${waHref}" target="_blank" rel="noopener" class="wa-btn">💬 WhatsApp</a>
                   <span class="status-badge status-pending">In attesa</span>
                 </div>
                 <button class="cancel-link-btn" onclick="cancelPending('${item.id}')">Annulla</button>`}
          </div>
        </div>
      `;
    }).join('');
  }

  // Filter My Coupons & Categories
  const myCoupons = coupons.filter(c => c.assignedTo === 'both' || c.assignedTo === state.user);
  const categories = ['Tutte', ...new Set(myCoupons.map(c => c.category || 'Generale'))];
  if (!categories.includes(state.selectedCategory)) {
    state.selectedCategory = 'Tutte';
  }

  const filterBar = document.getElementById('category-filters');
  filterBar.innerHTML = categories.map(cat => `
    <button type="button" class="filter-pill ${state.selectedCategory === cat ? 'active' : ''}" onclick="setCategory('${cat.replace(/'/g, "\'")}')">
      ${cat}
    </button>
  `).join('');

  const filteredCoupons = state.selectedCategory === 'Tutte'
    ? myCoupons
    : myCoupons.filter(c => (c.category || 'Generale') === state.selectedCategory);

  const now = Date.now();
  const readyCount = getReadyCouponsForUser().length;

  const grid = document.getElementById('coupons-grid');
  grid.innerHTML = filteredCoupons.map(c => {
    const isPending = pending.some(p => p.couponId === c.id && p.redeemedBy === state.user);
    const lastUsed = usageState[state.user]?.[c.id] || 0;
    const cooldownMs = c.cooldownDays * 24 * 60 * 60 * 1000;
    const remainingMs = lastUsed ? (lastUsed + cooldownMs - now) : 0;
    const isCooldown = !isPending && remainingMs > 0;

    let statusHtml = '';
    let btnHtml = '';

    if (isPending) {
      statusHtml = `<span class="status-badge status-pending">Attivo • Da onorare</span>`;
      btnHtml = `<button class="redeem-btn" disabled>In corso</button>`;
    } else if (isCooldown) {
      statusHtml = `<span class="status-badge status-cool" data-expires="${lastUsed + cooldownMs}">⏳ ${formatRemaining(remainingMs)}</span>`;
      btnHtml = `<button class="redeem-btn" disabled>In ricarica</button>`;
    } else {
      statusHtml = `<span class="status-badge status-ready">Pronto all'uso</span>`;
      btnHtml = `<button class="redeem-btn" onclick="openRedeemModal('${c.id}')">Usa Jolly</button>`;
    }

    const expireLabel = Number(c.expireHours) > 0 ? `Valido ${c.expireHours}h` : 'Senza scadenza';

    return `
      <div class="coupon-card ${isCooldown ? 'cooldown' : ''}" data-cat="${c.category || 'Generale'}">
        <div class="coupon-head">
          <div class="coupon-emoji">${c.emoji}</div>
          <div class="coupon-info">
            <span class="category-tag">${c.category || 'Generale'}</span>
            <div class="coupon-title">${c.title}</div>
            <div class="coupon-desc">${c.description || 'Nessuna descrizione aggiuntiva.'}</div>
            <div class="coupon-rules">Ricarica ogni ${c.cooldownDays}g • ${expireLabel}</div>
          </div>
          <div class="card-actions-top">
            <button class="icon-btn" title="Modifica coupon" onclick="openEditModal('${c.id}')">✎</button>
            <button class="icon-btn" title="Elimina coupon" onclick="deleteCoupon('${c.id}')">×</button>
          </div>
        </div>
        <div class="coupon-footer">
          ${statusHtml}
          ${btnHtml}
        </div>
      </div>
    `;
  }).join('');

  document.getElementById('available-summary').textContent = `${readyCount}/${myCoupons.length} pronti`;

  // Render History & Stats
  const completedHistory = history.filter(h => h.status !== 'expired');
  const alessioCount = completedHistory.filter(h => h.redeemedBy === 'Alessio').length;
  const federicaCount = completedHistory.filter(h => h.redeemedBy === 'Federica').length;
  document.getElementById('stat-alessio').textContent = alessioCount;
  document.getElementById('stat-federica').textContent = federicaCount;

  const historyList = document.getElementById('history-list');
  if (history.length === 0) {
    historyList.innerHTML = `<p class="muted-small">Nessun coupon ancora completato o scaduto.</p>`;
  } else {
    historyList.innerHTML = history.map(h => {
      const isExpired = h.status === 'expired';
      const propInfo = h.proposedDate ? ` • Data: ${formatReadableDate(h.proposedDate, h.proposedTime)}` : '';
      return `
        <div class="history-item">
          <div>
            <div class="history-title">${h.emoji} ${h.title}</div>
            <div class="history-sub">
              ${isExpired
                ? `Attivato da <strong>${h.redeemedBy}</strong> • Scaduto${propInfo}`
                : `Usato da <strong>${h.redeemedBy}</strong> (onorato da ${h.owedBy})${propInfo}`}
            </div>
          </div>
          <div style="text-align:right;">
            ${isExpired ? `<span class="status-badge status-expired">Scaduto</span>` : ''}
            <div class="muted-small" style="margin-top:3px;">${formatDate(h.completedAt)}</div>
          </div>
        </div>
      `;
    }).join('');
  }

  renderCalendar();
}

// ================= CALENDAR LOGIC =================
function getAllCalendarEvents() {
  if (!state.db) return [];
  const events = [];

  for (const p of state.db.pending) {
    if (p.proposedDate) {
      events.push({
        date: p.proposedDate,
        time: p.proposedTime,
        type: p.dateStatus === 'accepted' ? 'accepted' : 'proposed',
        emoji: p.emoji,
        title: p.title,
        redeemedBy: p.redeemedBy,
        owedBy: p.owedBy,
        note: p.note,
        pendingId: p.id
      });
    }
  }

  for (const h of state.db.history) {
    if (h.status !== 'expired') {
      const dateStr = h.proposedDate || toISODate(new Date(h.completedAt));
      events.push({
        date: dateStr,
        time: h.proposedTime || null,
        type: 'done',
        emoji: h.emoji,
        title: h.title,
        redeemedBy: h.redeemedBy,
        owedBy: h.owedBy
      });
    }
  }

  return events;
}

function renderCalendar() {
  if (!state.db) return;
  const year = state.calYear;
  const month = state.calMonth;

  const monthTitle = new Date(year, month, 1).toLocaleDateString('it-IT', {
    month: 'long',
    year: 'numeric'
  });
  document.getElementById('cal-month-title').textContent = monthTitle;

  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayISO = toISODate(new Date());

  const events = getAllCalendarEvents();
  const eventsByDate = {};
  events.forEach(ev => {
    if (!eventsByDate[ev.date]) eventsByDate[ev.date] = [];
    eventsByDate[ev.date].push(ev);
  });

  const grid = document.getElementById('cal-days-grid');
  let cellsHtml = '';

  for (let i = 0; i < startOffset; i++) {
    cellsHtml += `<div class="cal-day empty"></div>`;
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dayEvents = eventsByDate[iso] || [];
    const isToday = iso === todayISO;
    const isSelected = iso === state.calSelectedDate;

    const dotsHtml = dayEvents.slice(0, 3).map(ev => `<i class="dot dot-${ev.type}"></i>`).join('');

    cellsHtml += `
      <button type="button" class="cal-day ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" onclick="selectCalendarDay('${iso}')">
        <span>${d}</span>
        <div class="cal-dots">${dotsHtml}</div>
      </button>
    `;
  }

  grid.innerHTML = cellsHtml;

  const selectedLabel = formatReadableDate(state.calSelectedDate, null);
  document.getElementById('cal-selected-title').textContent = `${selectedLabel}`;

  const selectedEvents = eventsByDate[state.calSelectedDate] || [];
  const listEl = document.getElementById('cal-day-events');

  if (selectedEvents.length === 0) {
    listEl.innerHTML = `<p class="muted-small">Nessun coupon programmato per questa data.</p>`;
  } else {
    listEl.innerHTML = selectedEvents.map(ev => {
      let badgeHtml = '';
      if (ev.type === 'proposed') {
        badgeHtml = `<span class="status-badge status-pending">Proposto</span>`;
      } else if (ev.type === 'accepted') {
        badgeHtml = `<span class="status-badge status-ready">Confermato ✓</span>`;
      } else {
        badgeHtml = `<span class="status-badge status-cool">Completato</span>`;
      }

      const canAccept = ev.type === 'proposed' && ev.owedBy === state.user && ev.pendingId;

      return `
        <div class="history-item">
          <div>
            <div class="history-title">${ev.emoji} ${ev.title} ${ev.time ? `• ${ev.time}` : ''}</div>
            <div class="history-sub">
              Di <strong>${ev.redeemedBy}</strong> (verso ${ev.owedBy})
              ${ev.note ? `<br/><em>“${ev.note}”</em>` : ''}
            </div>
          </div>
          <div style="display:flex; flex-direction:column; align-items:flex-end; gap:6px;">
            ${badgeHtml}
            ${canAccept
              ? `<button type="button" class="confirm-btn" style="padding:5px 10px; font-size:12px;" onclick="acceptProposedDate('${ev.pendingId}')">Conferma</button>`
              : ''}
          </div>
        </div>
      `;
    }).join('');
  }
}

window.selectCalendarDay = function(iso) {
  state.calSelectedDate = iso;
  renderCalendar();
};

document.getElementById('cal-prev-btn').addEventListener('click', () => {
  state.calMonth--;
  if (state.calMonth < 0) {
    state.calMonth = 11;
    state.calYear--;
  }
  renderCalendar();
});

document.getElementById('cal-next-btn').addEventListener('click', () => {
  state.calMonth++;
  if (state.calMonth > 11) {
    state.calMonth = 0;
    state.calYear++;
  }
  renderCalendar();
});

document.getElementById('cal-propose-day-btn').addEventListener('click', () => {
  openRedeemFromCalendar(state.calSelectedDate);
});

// ================= REDEEM / SCHEDULE MODAL =================
const redeemModal = document.getElementById('redeem-modal');

window.openRedeemModal = function(couponId) {
  const c = state.db.coupons.find(item => item.id === couponId);
  if (!c) return;

  document.getElementById('redeem-modal-heading').textContent = 'Usa Jolly & Proponi Data';
  document.getElementById('redeem-coupon-preview').textContent = `${c.emoji} ${c.title}`;
  document.getElementById('redeem-coupon-preview').classList.remove('hidden');
  document.getElementById('r-coupon-select-group').classList.add('hidden');

  document.getElementById('r-coupon-id').value = c.id;
  document.getElementById('r-pending-id').value = '';
  document.getElementById('r-date').value = toISODate(new Date());
  document.getElementById('r-time').value = '';
  document.getElementById('r-note').value = '';
  document.getElementById('submit-redeem-btn').textContent = 'Attiva Coupon 🎟️';

  redeemModal.classList.remove('hidden');
};

function openRedeemFromCalendar(preselectedISO) {
  const ready = getReadyCouponsForUser();
  if (ready.length === 0) {
    showToast('Non hai coupon disponibili al momento (tutti in ricarica o attivi).');
    return;
  }

  document.getElementById('redeem-modal-heading').textContent = 'Proponi in Agenda';
  document.getElementById('redeem-coupon-preview').classList.add('hidden');
  document.getElementById('r-coupon-select-group').classList.remove('hidden');

  const select = document.getElementById('r-coupon-select');
  select.innerHTML = ready.map(c => `<option value="${c.id}">${c.emoji} ${c.title}</option>`).join('');

  document.getElementById('r-coupon-id').value = '';
  document.getElementById('r-pending-id').value = '';
  document.getElementById('r-date').value = preselectedISO || toISODate(new Date());
  document.getElementById('r-time').value = '';
  document.getElementById('r-note').value = '';
  document.getElementById('submit-redeem-btn').textContent = 'Proponi & Attiva';

  redeemModal.classList.remove('hidden');
}

window.openRescheduleModal = function(pendingId) {
  const item = state.db.pending.find(p => p.id === pendingId);
  if (!item) return;

  document.getElementById('redeem-modal-heading').textContent = 'Fissa o Controproponi Data';
  document.getElementById('redeem-coupon-preview').textContent = `${item.emoji} ${item.title}`;
  document.getElementById('redeem-coupon-preview').classList.remove('hidden');
  document.getElementById('r-coupon-select-group').classList.add('hidden');

  document.getElementById('r-coupon-id').value = item.couponId;
  document.getElementById('r-pending-id').value = item.id;
  document.getElementById('r-date').value = item.proposedDate || toISODate(new Date());
  document.getElementById('r-time').value = item.proposedTime || '';
  document.getElementById('r-note').value = item.note || '';
  document.getElementById('submit-redeem-btn').textContent = 'Invia proposta';

  redeemModal.classList.remove('hidden');
};

function closeRedeemModal() {
  redeemModal.classList.add('hidden');
}

document.getElementById('close-redeem-btn').addEventListener('click', closeRedeemModal);
document.getElementById('cancel-redeem-btn').addEventListener('click', closeRedeemModal);

document.querySelectorAll('.chip-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const offset = btn.dataset.offset;
    const dateInput = document.getElementById('r-date');
    if (offset === 'clear') {
      dateInput.value = '';
      document.getElementById('r-time').value = '';
      return;
    }
    const d = new Date();
    if (offset === '1') {
      d.setDate(d.getDate() + 1);
    } else if (offset === 'weekend') {
      const day = d.getDay();
      const diff = day === 6 ? 0 : (6 - day);
      d.setDate(d.getDate() + diff);
    }
    dateInput.value = toISODate(d);
  });
});

document.getElementById('redeem-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pendingId = document.getElementById('r-pending-id').value;
  const directCouponId = document.getElementById('r-coupon-id').value;
  const selectCouponId = document.getElementById('r-coupon-select').value;
  const couponId = directCouponId || selectCouponId;

  const proposedDate = document.getElementById('r-date').value;
  const proposedTime = document.getElementById('r-time').value;
  const note = document.getElementById('r-note').value;

  try {
    if (pendingId) {
      if (!proposedDate) {
        showToast('Seleziona una data valida.');
        return;
      }
      await api(`/api/pending/${pendingId}/schedule`, {
        method: 'POST',
        body: JSON.stringify({ proposedDate, proposedTime, note, byUser: state.user })
      });
      showToast('Nuova data inviata 📅');
    } else {
      await api('/api/redeem', {
        method: 'POST',
        body: JSON.stringify({
          user: state.user,
          couponId,
          proposedDate,
          proposedTime,
          note
        })
      });
      showToast(proposedDate ? 'Coupon attivato con data proposta 📅' : 'Coupon attivato! 🎉');
    }

    if (proposedDate) {
      state.calSelectedDate = proposedDate;
      const [y, m] = proposedDate.split('-').map(Number);
      state.calYear = y;
      state.calMonth = m - 1;
    }

    closeRedeemModal();
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
});

window.acceptProposedDate = async function(pendingId) {
  try {
    await api(`/api/pending/${pendingId}/schedule`, {
      method: 'POST',
      body: JSON.stringify({ action: 'accept', byUser: state.user })
    });
    showToast('Data confermata! ✓');
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
};

window.setCategory = function(cat) {
  state.selectedCategory = cat;
  render();
};

window.completePending = async function(pendingId) {
  try {
    await api('/api/complete', {
      method: 'POST',
      body: JSON.stringify({ user: state.user, pendingId })
    });
    showToast('Coupon segnato come onorato! Timer avviato.');
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
};

window.cancelPending = async function(pendingId) {
  if (!confirm('Vuoi annullare questa attivazione? Il coupon tornerà subito disponibile.')) return;
  try {
    await api('/api/cancel-pending', {
      method: 'POST',
      body: JSON.stringify({ pendingId })
    });
    showToast('Attivazione annullata');
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
};

window.deleteCoupon = async function(couponId) {
  if (!confirm('Vuoi eliminare definitivamente questo coupon?')) return;
  try {
    await api(`/api/coupons/${couponId}`, { method: 'DELETE' });
    showToast('Coupon eliminato');
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
};

// EDIT MODAL LOGIC
const editModal = document.getElementById('edit-modal');

window.openEditModal = function(couponId) {
  const c = state.db.coupons.find(item => item.id === couponId);
  if (!c) return;
  document.getElementById('e-id').value = c.id;
  document.getElementById('e-emoji').value = c.emoji || '🎁';
  document.getElementById('e-icon-picker').classList.add('hidden');
  renderIconPicker('e');

  document.getElementById('e-title').value = c.title;
  document.getElementById('e-category').value = c.category || 'Generale';
  document.getElementById('e-desc').value = c.description || '';
  document.getElementById('e-days').value = c.cooldownDays;
  document.getElementById('e-expire').value = c.expireHours !== undefined ? c.expireHours : 48;
  document.getElementById('e-assigned').value = c.assignedTo || 'both';
  document.getElementById('e-reset').checked = false;
  editModal.classList.remove('hidden');
};

function closeEditModal() {
  editModal.classList.add('hidden');
  document.getElementById('e-icon-picker').classList.add('hidden');
}

document.getElementById('close-edit-btn').addEventListener('click', closeEditModal);
document.getElementById('cancel-edit-btn').addEventListener('click', closeEditModal);

document.getElementById('edit-coupon-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('e-id').value;
  const payload = {
    emoji: document.getElementById('e-emoji').value,
    title: document.getElementById('e-title').value,
    category: document.getElementById('e-category').value,
    description: document.getElementById('e-desc').value,
    cooldownDays: document.getElementById('e-days').value,
    expireHours: document.getElementById('e-expire').value,
    assignedTo: document.getElementById('e-assigned').value,
    resetCooldown: document.getElementById('e-reset').checked
  };

  try {
    await api(`/api/coupons/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    closeEditModal();
    showToast('Coupon aggiornato!');
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
});

// CREATE FORM
document.getElementById('create-coupon-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    emoji: document.getElementById('c-emoji').value,
    title: document.getElementById('c-title').value,
    category: document.getElementById('c-category').value,
    description: document.getElementById('c-desc').value,
    cooldownDays: document.getElementById('c-days').value,
    expireHours: document.getElementById('c-expire').value,
    assignedTo: document.getElementById('c-assigned').value
  };

  try {
    await api('/api/coupons', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    e.target.reset();
    document.getElementById('c-emoji').value = '🎁';
    renderIconPicker('c');
    document.getElementById('c-icon-picker').classList.add('hidden');
    document.getElementById('c-days').value = '14';
    document.getElementById('c-expire').value = '48';
    showToast('Nuovo coupon stampato! 🎟️');
    document.querySelector('.nav-btn[data-tab="coupons"]').click();
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
});

// Live countdown updater every second
setInterval(() => {
  const now = Date.now();
  let needsReload = false;

  document.querySelectorAll('[data-expires]').forEach(el => {
    const expires = Number(el.dataset.expires);
    const rem = expires - now;
    if (rem <= 0) {
      needsReload = true;
    } else {
      el.textContent = `⏳ ${formatRemaining(rem)}`;
    }
  });

  document.querySelectorAll('[data-pending-expires]').forEach(el => {
    const expires = Number(el.dataset.pendingExpires);
    const rem = expires - now;
    if (rem <= 0) {
      needsReload = true;
    } else {
      el.textContent = `Scade tra ${formatRemaining(rem)}`;
    }
  });

  if (needsReload) {
    loadState().catch(() => {});
  }
}, 1000);

// Auto-refresh state every 15s for sync between devices
setInterval(() => {
  if (state.user && state.pin) loadState().catch(() => {});
}, 15000);

async function initApp() {
  loginScreen.classList.add('hidden');
  appScreen.classList.remove('hidden');
  renderIconPicker('c');
  await setupServiceWorker();
  await updatePushUI();
  await loadState();
}

if (state.user && state.pin) {
  initApp().catch(() => logout());
} else {
  setupServiceWorker();
}
