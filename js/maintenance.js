// maintenance.js — Maintenance Tracking Module (Complete Rewrite)
import Storage from './storage.js';

const cfmt = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
const dfmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const num = (v, f = 0) => { const n = parseFloat(v); return isNaN(n) ? f : n; };

// ── Default items ───────────────────────────────────────
const DEFAULT_IDS = ['oil','air','tire','brake','battery','inspection','insurance'];
const DEFAULT_ITEMS = [
    { id: 'oil',        emoji: '🛢️', title: 'Yağ Değişimi',    type: 'km',  interval: 10000 },
    { id: 'air',        emoji: '🌀', title: 'Hava Filtresi',    type: 'km',  interval: 15000 },
    { id: 'tire',       emoji: '🔄', title: 'Lastik Rotasyonu', type: 'km',  interval: 10000 },
    { id: 'brake',      emoji: '🛑', title: 'Fren Kontrolü',    type: 'km',  interval: 20000 },
    { id: 'battery',    emoji: '🔋', title: 'Akü Kontrolü',     type: 'day', interval: 365 },
    { id: 'inspection', emoji: '🔍', title: 'Araç Muayenesi',   type: 'day', interval: 365 },
    { id: 'insurance',  emoji: '📋', title: 'Sigorta Yenileme', type: 'day', interval: 365 },
];

let _root = null;

function ensureDefaults() {
    let items = Storage.get('maintenance');
    if (!items || !items.length) {
        const data = Storage.get();
        const km = data.vehicle?.currentKm || 0;
        items = DEFAULT_ITEMS.map(d => ({
            ...d,
            lastKm: km,
            lastDate: new Date().toISOString(),
            history: []
        }));
        Storage.save('maintenance', items);
    }
    return items;
}

// ── Status calculation ──────────────────────────────────
function calcStatus(item, currentKm) {
    let remaining, percent, remainingText;
    if (item.type === 'km') {
        remaining = item.interval - (currentKm - num(item.lastKm));
        percent = item.interval > 0 ? remaining / item.interval : 0;
        remainingText = remaining > 0 ? remaining.toLocaleString('tr-TR') + ' km kaldı' : 'Vadesi geçti!';
    } else {
        const daysSince = Math.floor((Date.now() - new Date(item.lastDate).getTime()) / 86400000);
        remaining = item.interval - daysSince;
        percent = item.interval > 0 ? remaining / item.interval : 0;
        remainingText = remaining > 0 ? remaining + ' gün kaldı' : 'Vadesi geçti!';
    }
    percent = Math.max(0, Math.min(1, percent));
    const status = percent > 0.4 ? 'ok' : percent > 0.2 ? 'warn' : 'critical';
    return { remaining, percent, remainingText, status };
}

// ── Exports ─────────────────────────────────────────────
export function initMaintenance(container) {
    _root = container;
    ensureDefaults();
    renderMaintenancePage();
}

export function getUpcomingMaintenance(count = 3) {
    const items = Storage.get('maintenance') || [];
    const km = num(Storage.get('vehicle')?.currentKm);
    return items
        .map(item => {
            const s = calcStatus(item, km);
            return { ...item, ...s, display: s.remainingText };
        })
        .filter(i => i.status === 'warn' || i.status === 'critical')
        .sort((a, b) => a.percent - b.percent)
        .slice(0, count);
}

// ── Render page ─────────────────────────────────────────
function renderMaintenancePage() {
    if (!_root) return;
    const items = Storage.get('maintenance') || [];
    const km = num(Storage.get('vehicle')?.currentKm);

    // Calculate all statuses
    const computed = items.map(item => ({ ...item, ...calcStatus(item, km) }));
    const okCount = computed.filter(c => c.status === 'ok').length;
    const warnCount = computed.filter(c => c.status === 'warn').length;
    const critCount = computed.filter(c => c.status === 'critical').length;

    // Status colors
    const statusLabel = { ok: 'İYİ', warn: 'YAKIN', critical: 'ACİL' };
    const statusBg = { ok: 'rgba(48,209,88,.12)', warn: 'rgba(255,159,10,.12)', critical: 'rgba(255,59,48,.12)' };
    const statusColor = { ok: '#30d158', warn: '#ff9f0a', critical: '#ff3b30' };

    // Build cards HTML
    const cardsHTML = computed.map(c => {
        const isDefault = DEFAULT_IDS.includes(c.id);
        const fillColor = statusColor[c.status];
        const pctWidth = Math.round(c.percent * 100);
        return `
        <div class="card maintenance-card ${c.status === 'critical' ? 'urgent' : ''} slide-in">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:12px">
            <div style="display:flex;align-items:center;gap:12px">
              <span style="font-size:32px">${c.emoji}</span>
              <div>
                <div style="font-size:16px;font-weight:700">${c.title}</div>
                <span class="badge" style="background:${statusBg[c.status]};color:${statusColor[c.status]}">${statusLabel[c.status]}</span>
              </div>
            </div>
            ${!isDefault ? `<button class="btn-icon btn-delete" data-del-maint="${c.id}" title="Sil">✕</button>` : ''}
          </div>
          <div style="font-size:18px;font-weight:700;color:${statusColor[c.status]};margin-bottom:12px">${c.remainingText}</div>
          <div class="maint-progress-bar"><div class="maint-progress-fill" style="width:0" data-width="${pctWidth}%" data-color="${fillColor}"></div></div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px">
            <span style="font-size:12px;color:var(--text3)">Son: ${dfmt.format(new Date(c.lastDate))}</span>
            <button class="btn btn-sm btn-secondary" onclick="toggleLastServiceForm('${c.id}')">
              📝 Son Bakımı Gir
            </button>
          </div>
        </div>`;
    }).join('');

    // Build history
    let allHistory = [];
    items.forEach(item => {
        (item.history || []).forEach(h => {
            allHistory.push({ ...h, title: item.title, emoji: item.emoji, type: item.type });
        });
    });
    allHistory.sort((a, b) => new Date(b.date) - new Date(a.date));

    const historyHTML = allHistory.length === 0
        ? '<div class="empty-state"><div class="empty-icon">🔧</div><div class="empty-title">Henüz bakım geçmişi yok</div><div class="empty-sub">Bakımlarını girdikçe burada listelenecek</div></div>'
        : allHistory.map(h => `
          <div class="history-row">
            <div class="history-info">
              <span class="history-icon">${h.emoji}</span>
              <div>
                <span class="history-title">${h.title}</span>
                <span class="history-date">${dfmt.format(new Date(h.date))}${h.km ? ' — ' + num(h.km).toLocaleString('tr-TR') + ' km' : ''}${h.note ? ' · ' + h.note : ''}</span>
              </div>
            </div>
            <div class="history-right">
              <span class="history-amount">${h.cost ? cfmt.format(h.cost) : '—'}</span>
            </div>
          </div>`).join('');

    _root.innerHTML = `
    <div class="tab-header" style="margin-bottom:20px">
      <h2 style="font-size:22px;font-weight:800;letter-spacing:-.5px;color:var(--text-1);display:flex;align-items:center;gap:8px;margin:0">
        🔧 Bakım Takibi
      </h2>
      <p style="font-size:13px;color:var(--text-3);margin:4px 0 0 0">
        Aracının bakım durumunu kontrol et
      </p>
    </div>

    <!-- Summary -->
    <div class="bento-grid" style="margin-bottom:14px">
      <div class="card stat-card slide-in"><div class="stat-icon" style="color:#30d158">✓</div><div class="stat-label">İyi Durumda</div><div class="stat-value" style="color:#30d158">${okCount}</div></div>
      <div class="card stat-card slide-in" style="--delay:.05s"><div class="stat-icon" style="color:#ff9f0a">⚠️</div><div class="stat-label">Yaklaşan</div><div class="stat-value" style="color:#ff9f0a">${warnCount}</div></div>
      <div class="card stat-card slide-in" style="--delay:.1s"><div class="stat-icon" style="color:#ff3b30">🚨</div><div class="stat-label">Acil</div><div class="stat-value" style="color:#ff3b30">${critCount}</div></div>
    </div>

    <!-- Cards -->
    <div class="maintenance-grid">${cardsHTML}</div>

    <!-- Add button -->
    <button class="btn btn-secondary" id="addMaintBtn" style="width:100%;margin-top:14px">+ Yeni Bakım Ekle</button>

    <!-- History -->
    <div class="card" style="margin-top:14px">
      <h3 class="card-title">📜 Bakım Geçmişi</h3>
      <div class="history-list">${historyHTML}</div>
    </div>`;

    // Animate progress bars
    setTimeout(() => {
        _root.querySelectorAll('.maint-progress-fill').forEach(el => {
            el.style.width = el.dataset.width;
            if (el.dataset.color) el.style.background = el.dataset.color;
        });
    }, 50);

    // Delete buttons (custom items only)
    _root.querySelectorAll('[data-del-maint]').forEach(btn => {
        btn.addEventListener('click', () => {
            if (!confirm('Bu bakım öğesini silmek istiyor musunuz?')) return;
            Storage.removeMaintenance
                ? Storage.removeMaintenance(btn.dataset.delMaint)
                : Storage.update('maintenance', arr => arr.filter(m => m.id !== btn.dataset.delMaint));
            window.showToast?.('Bakım öğesi silindi', 'info');
            renderMaintenancePage();
        });
    });

    // Add button
    const addBtn = _root.querySelector('#addMaintBtn');
    if (addBtn) addBtn.addEventListener('click', openAddModal);
}

// ── Toggle last service form ────────────────────────────────
window.toggleLastServiceForm = function(id) {
    const existing = document.getElementById('form-' + id);
    if (existing) { existing.remove(); return; }
    // Find the card that contains this item's button
    const btn = _root.querySelector(`[onclick*="toggleLastServiceForm('${id}')"]`);
    if (!btn) return;
    const card = btn.closest('.maintenance-card');
    if (!card) return;
    const today = new Date().toISOString().split('T')[0];
    const formDiv = document.createElement('div');
    formDiv.className = 'last-service-form';
    formDiv.id = 'form-' + id;
    formDiv.style.cssText = 'margin-top:14px;padding-top:14px;border-top:1px solid var(--border)';
    formDiv.innerHTML = `
      <div class="input-group">
        <label class="input-label">Son bakım yapılan KM</label>
        <input type="number" class="input-field" id="lsf-km-${id}" placeholder="Örn: 45000">
      </div>
      <div class="input-group">
        <label class="input-label">Tarih</label>
        <input type="date" class="input-field" id="lsf-date-${id}" value="${today}">
      </div>
      <div class="input-group">
        <label class="input-label">Not (opsiyonel)</label>
        <input type="text" class="input-field" id="lsf-note-${id}" placeholder="Opsiyonel not">
      </div>
      <div style="display:flex; gap:8px">
        <button class="btn btn-primary btn-sm" onclick="saveLastService('${id}')">Kaydet</button>
        <button class="btn btn-secondary btn-sm" onclick="toggleLastServiceForm('${id}')">İptal</button>
      </div>
    `;
    card.appendChild(formDiv);
};

// ── Save last service ────────────────────────────────
window.saveLastService = function(id) {
    const lastKm = parseInt(document.getElementById('lsf-km-' + id)?.value);
    const dateVal = document.getElementById('lsf-date-' + id)?.value;
    const noteVal = document.getElementById('lsf-note-' + id)?.value || '';
    const currentKm = Storage.get('vehicle')?.currentKm || 0;

    if (!lastKm || lastKm <= 0) { alert('Geçerli bir KM değeri giriniz!'); return; }
    if (lastKm > currentKm && currentKm > 0) { alert('Girilen KM araç güncel KM\'inden büyük olamaz!'); return; }

    const items = Storage.get('maintenance') || [];
    const item = items.find(m => m.id === id);
    if (!item) return;

    item.lastKm = lastKm;
    item.lastDate = dateVal ? new Date(dateVal).toISOString() : new Date().toISOString();
    if (!item.history) item.history = [];
    item.history.push({
        date: item.lastDate,
        km: lastKm,
        note: noteVal
    });

    Storage.save('maintenance', items);
    renderMaintenancePage();
    window.showToast?.('Bakım kaydedildi ✓', 'success');
};

// ── Add maintenance modal ───────────────────────────────
function openAddModal() {
    // Remove existing modal
    document.querySelector('.modal-overlay')?.remove();

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    let selectedType = 'km';

    modal.innerHTML = `
      <div class="modal-card">
        <div class="modal-header"><h2>Yeni Bakım Ekle</h2><button class="btn-icon modal-close">✕</button></div>
        <div class="modal-body">
          <div class="input-group"><label class="input-label">Başlık</label><input type="text" id="mTitle" class="input-field" placeholder="Bakım adı"></div>
          <div class="input-group"><label class="input-label">Emoji</label><input type="text" id="mEmoji" class="input-field" placeholder="🔧" maxlength="4" style="width:80px"></div>
          <div class="input-group">
            <label class="input-label">Tür</label>
            <div class="fuel-type-chips">
              <button class="chip active" data-mtype="km">KM Bazlı</button>
              <button class="chip" data-mtype="day">Gün Bazlı</button>
            </div>
          </div>
          <div class="input-group"><label class="input-label" id="mIntervalLabel">Her kaç km'de bir?</label><input type="number" id="mInterval" class="input-field" placeholder="10000"></div>
          <div class="input-group"><label class="input-label">Not (opsiyonel)</label><input type="text" id="mNote" class="input-field" placeholder="Opsiyonel not"></div>
        </div>
        <div class="modal-footer"><button class="btn btn-primary" id="mSaveBtn">Kaydet</button></div>
      </div>`;

    document.body.appendChild(modal);
    requestAnimationFrame(() => modal.classList.add('active'));

    const close = () => { modal.classList.remove('active'); setTimeout(() => modal.remove(), 300); };
    modal.querySelector('.modal-close').addEventListener('click', close);
    modal.addEventListener('click', e => { if (e.target === modal) close(); });

    // Type toggle
    modal.querySelectorAll('[data-mtype]').forEach(btn => btn.addEventListener('click', () => {
        modal.querySelectorAll('[data-mtype]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedType = btn.dataset.mtype;
        const lbl = modal.querySelector('#mIntervalLabel');
        if (lbl) lbl.textContent = selectedType === 'km' ? 'Her kaç km\'de bir?' : 'Her kaç günde bir?';
    }));

    // Save
    modal.querySelector('#mSaveBtn').addEventListener('click', () => {
        const title = modal.querySelector('#mTitle').value.trim();
        const emoji = modal.querySelector('#mEmoji').value.trim() || '🔧';
        const interval = parseInt(modal.querySelector('#mInterval').value);

        if (!title) { window.showToast?.('Başlık gerekli', 'error'); return; }
        if (!interval || interval <= 0) { window.showToast?.('Geçerli aralık giriniz', 'error'); return; }

        const data = Storage.get();
        const km = num(data.vehicle?.currentKm);
        const items = data.maintenance || [];

        items.push({
            id: Date.now().toString(),
            emoji,
            title,
            type: selectedType,
            interval,
            lastKm: km,
            lastDate: new Date().toISOString(),
            history: []
        });

        Storage.save('maintenance', items);
        close();
        window.showToast?.('Bakım öğesi eklendi', 'success');
        renderMaintenancePage();
    });
}
