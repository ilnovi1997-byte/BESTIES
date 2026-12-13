let state = {
  user: localStorage.getItem('besties_user') || null,
  pin: localStorage.getItem('besties_pin') || null,
  selectedCategory: 'Tutte',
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
  setTimeout(() => toast.classList.add('hidden'), 2600);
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

async function loadState() {
  state.db = await api('/api/state');
  render();
}

function render() {
  if (!state.db || !state.user) return;
  const { coupons, usageState, pending, history } = state.db;

  document.getElementById('greeting-title').textContent = `Ciao, ${state.user}`;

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
        : `<div class="pending-meta">Nessuna scadenza</div>`;

      return `
        <div class="pending-item">
          <div class="pending-top">
            <div>
              <strong>${item.emoji} ${item.title}</strong>
              <div class="pending-meta">
                ${isOwedByMe
                  ? `Attivato da <strong>${item.redeemedBy}</strong> • Tocca a te onorarlo!`
                  : `Hai attivato questo coupon verso <strong>${item.owedBy}</strong>`}
                (${formatDate(item.redeemedAt)})
              </div>
              ${expiryHtml}
            </div>
          </div>
          <div class="pending-actions">
            ${isOwedByMe
              ? `<button class="confirm-btn" onclick="completePending('${item.id}')">Segna come fatto ✓</button><span></span>`
              : `<span class="status-badge status-pending">In attesa di ${item.owedBy}</span>
                 <button class="cancel-link-btn" onclick="cancelPending('${item.id}')">Annulla attivazione</button>`}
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
  let readyCount = 0;

  myCoupons.forEach(c => {
    const isPending = pending.some(p => p.couponId === c.id && p.redeemedBy === state.user);
    const lastUsed = usageState[state.user]?.[c.id] || 0;
    const remainingMs = lastUsed ? (lastUsed + c.cooldownDays * 86400000 - now) : 0;
    if (!isPending && remainingMs <= 0) readyCount++;
  });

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
      statusHtml = `<span class="status-badge status-ready">Disponibile</span>`;
      btnHtml = `<button class="redeem-btn" onclick="redeemCoupon('${c.id}')">Riscatta</button>`;
    }

    const expireLabel = Number(c.expireHours) > 0 ? `Scade in ${c.expireHours}h` : 'Nessuna scadenza';

    return `
      <div class="coupon-card ${isCooldown ? 'cooldown' : ''}">
        <div class="coupon-head">
          <div class="coupon-emoji">${c.emoji}</div>
          <div class="coupon-info">
            <span class="category-tag">${c.category || 'Generale'}</span>
            <div class="coupon-title">${c.title}</div>
            <div class="coupon-desc">${c.description || 'Nessuna descrizione aggiuntiva.'}</div>
            <div class="coupon-rules">Ricarica: ${c.cooldownDays}g • ${expireLabel}</div>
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
      return `
        <div class="history-item">
          <div>
            <div class="history-title">${h.emoji} ${h.title}</div>
            <div class="history-sub">
              ${isExpired
                ? `Attivato da <strong>${h.redeemedBy}</strong> • Non utilizzato entro la scadenza`
                : `Usato da <strong>${h.redeemedBy}</strong> (onorato da ${h.owedBy})`}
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
}

window.setCategory = function(cat) {
  state.selectedCategory = cat;
  render();
};

window.redeemCoupon = async function(couponId) {
  try {
    await api('/api/redeem', {
      method: 'POST',
      body: JSON.stringify({ user: state.user, couponId })
    });
    showToast('Coupon attivato! Avvisa l’altro 🎉');
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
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
  document.getElementById('e-emoji').value = c.emoji;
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
    document.getElementById('c-days').value = '14';
    document.getElementById('c-expire').value = '48';
    showToast('Nuovo coupon creato!');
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
  await loadState();
}

if (state.user && state.pin) {
  initApp().catch(() => logout());
}
