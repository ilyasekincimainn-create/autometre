// vehicle.js — Vehicle Profile Module (Complete Rewrite)
import Storage from './storage.js';
import { initFuel, CITY_PRICE_OFFSETS } from './fuel.js';

const cfmt = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
const dfmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const num = (v, f = 0) => { const n = parseFloat(v); return isNaN(n) ? f : n; };

let _root = null;

const CITY_OPTIONS = ['İstanbul','Ankara','İzmir','Bursa','Antalya','Adana','Konya','Gaziantep','Mersin','Kayseri','Eskişehir','Diyarbakır','Samsun','Trabzon','Sakarya','Kocaeli','Tekirdağ','Hatay','Manisa','Balıkesir','Denizli','Muğla','Van','Şanlıurfa','Malatya','Erzurum','Elazığ','Kahramanmaraş','Ordu','Zonguldak','Diğer'];

// ── Document helpers ────────────────────────────────────
function calcDaysLeft(dateStr) {
    if (!dateStr) return null;
    return Math.ceil((new Date(dateStr) - new Date()) / 86400000);
}
function docBadgeHTML(days) {
    if (days === null) return '<span class="badge" style="background:rgba(0,0,0,.06);color:var(--text3)">Girilmedi</span>';
    if (days < 0) return '<span class="badge" style="background:rgba(255,59,48,.12);color:#ff3b30">Süresi Geçti!</span>';
    if (days < 30) return `<span class="badge" style="background:rgba(255,59,48,.12);color:#ff3b30">${days} gün</span>`;
    if (days < 90) return `<span class="badge" style="background:rgba(255,159,10,.12);color:#ff9f0a">${days} gün</span>`;
    return `<span class="badge" style="background:rgba(48,209,88,.12);color:#30d158">${days} gün</span>`;
}

// ── Sidebar update ──────────────────────────────────────
function updateSidebar(v) {
    const n = document.getElementById('sidebar-vehicle-name');
    const p = document.getElementById('sidebar-vehicle-plate');
    if (n) n.textContent = ((v?.brand || '') + ' ' + (v?.model || '')).trim() || 'Aracım';
    if (p) { (p.querySelector('.tr-plate-text') || p).textContent = v?.plate || ''; }

    // Mobile top header telemetry synchronization
    const mvn = document.getElementById('mobile-header-vehicle');
    const mvf = document.getElementById('mobile-header-fuel');
    if (mvn) mvn.textContent = ((v?.brand || '') + ' ' + (v?.model || '')).trim() || 'Aracım';
    if (mvf) mvf.textContent = v?.fuelType || 'Benzin';
}

// ── Stats ───────────────────────────────────────────────
function getStats() {
    const data = Storage.get();
    const trips = data.trips || [];
    const fuelUps = data.fuelUps || [];
    let totalKm = 0, totalSpend = 0;
    trips.forEach(t => { totalKm += num(t.km); totalSpend += num(t.cost); });
    fuelUps.forEach(f => { totalSpend += num(f.total); });
    (data.maintenance || []).forEach(m => (m.history || []).forEach(h => { totalSpend += num(h.cost); }));
    const dates = [...trips.map(t => t.date), ...fuelUps.map(f => f.date)].filter(Boolean).map(d => new Date(d));
    let months = 1;
    if (dates.length > 1) {
        const min = Math.min(...dates), max = Math.max(...dates);
        months = Math.max(1, Math.ceil((max - min) / (30 * 86400000)));
    }
    return {
        totalKm: +totalKm.toFixed(1),
        totalSpend: +totalSpend.toFixed(2),
        monthlyAvg: +(totalSpend / months).toFixed(2),
        costPerKm: totalKm > 0 ? +(totalSpend / totalKm).toFixed(2) : 0
    };
}

// ── Export ───────────────────────────────────────────────
export function initVehicle(container) {
    _root = container;
    renderVehiclePage();
}

// ── Render ──────────────────────────────────────────────
function renderVehiclePage() {
    if (!_root) return;
    const v = Storage.get('vehicle') || {};
    const docs = Storage.get('documents') || {};
    const s = getStats();
    const muayene = calcDaysLeft(docs.muayene);
    const sigorta = calcDaysLeft(docs.sigorta);
    const kasko = calcDaysLeft(docs.kasko);

    const badges = [];
    if (v.year) badges.push(v.year);
    if (v.fuelType) badges.push(v.fuelType);
    if (v.engine) badges.push(v.engine + ' cc');
    const badgesHtml = badges.map(b => '<span class="vh-badge">' + b + '</span>').join('');

    _root.innerHTML = `
    <div class="tab-header" style="margin-bottom:20px">
      <h2 style="font-size:22px;font-weight:800;letter-spacing:-.5px;color:var(--text-1);display:flex;align-items:center;gap:8px;margin:0">
        🚗 Araç Profili
      </h2>
      <p style="font-size:13px;color:var(--text-3);margin:4px 0 0 0">
        Araç bilgilerini ve belgelerini yönet
      </p>
    </div>

    <!-- 1. Hero -->
    <div class="vehicle-hero premium-car-card slide-in">
      <div class="premium-car-bg">
        <div class="premium-grid"></div>
        <div class="premium-glow-orb orb-1"></div>
        <div class="premium-glow-orb orb-2"></div>
      </div>
      <div class="premium-car-content" style="display:flex; justify-content:space-between; align-items:flex-start; gap:16px">
        
        <!-- Sol: araç bilgisi -->
        <div style="flex:1; min-width:0">
          <div class="premium-tag">PREMIUM DYNAMICS</div>
          <div class="vh-name premium-name" id="hero-car-name">${(v.brand||'') + ' ' + (v.model||'')||'Aracım'}</div>
          <div class="tr-plate size-lg" id="hero-plate"><div class="tr-plate-tr">TR</div><div class="tr-plate-text">${v.plate || '— — —'}</div></div>
          <div class="vh-badges premium-badges" id="hero-badges" style="margin-top:10px; display:flex; gap:6px; flex-wrap:wrap">${badgesHtml}</div>
        </div>

        <!-- Sağ: 2 metrik -->
        <div style="display:flex; flex-direction:column; gap:8px; flex-shrink:0; align-items:flex-end;">
          <div class="premium-metric-box">
            <div class="pm-label">MOTOR GÜCÜ</div>
            <div class="pm-value" id="hero-hp">${v.hp || '—'} HP</div>
          </div>
          <div class="premium-metric-box">
            <div class="pm-label">GÜNCEL KM</div>
            <div class="pm-value" id="hero-km">${(v.currentKm || 0).toLocaleString('tr-TR')}</div>
          </div>
        </div>

      </div>
    </div>

    <!-- 2. Stats -->
    <div class="stats-bento slide-in" style="--delay:.05s">
      <div class="card stat-card"><div class="stat-label">Toplam Sürüş</div><div class="stat-value">${s.totalKm.toLocaleString('tr-TR')} km</div></div>
      <div class="card stat-card"><div class="stat-label">Toplam Harcama</div><div class="stat-value">${cfmt.format(s.totalSpend)}</div></div>
      <div class="card stat-card"><div class="stat-label">Aylık Ortalama</div><div class="stat-value">${cfmt.format(s.monthlyAvg)}</div></div>
      <div class="card stat-card"><div class="stat-label">KM Başına</div><div class="stat-value">${cfmt.format(s.costPerKm)}/km</div></div>
    </div>

    <!-- 3. Form -->
    <div class="card slide-in" style="--delay:.1s">
      <h3 class="card-title">Araç Bilgileri</h3>
      <div class="form-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
        <div class="input-group"><label class="input-label">Marka</label><input type="text" class="input-field" data-vf="brand" value="${v.brand||''}"></div>
        <div class="input-group"><label class="input-label">Model</label><input type="text" class="input-field" data-vf="model" value="${v.model||''}"></div>
        <div class="input-group"><label class="input-label">Yıl</label><input type="number" class="input-field" data-vf="year" value="${v.year||''}"></div>
        <div class="input-group"><label class="input-label">Plaka</label><input type="text" class="input-field" data-vf="plate" value="${v.plate||''}"></div>
        <div class="input-group"><label class="input-label">Yakıt Tipi</label>
          <select class="input-field" data-vf="fuelType">
            ${['Benzin','Dizel','LPG','Elektrik','Hibrit'].map(t=>`<option value="${t}" ${v.fuelType===t?'selected':''}>${t}</option>`).join('')}
          </select>
        </div>
        <div class="input-group"><label class="input-label">Ort. Tüketim (L/100km)</label><input type="number" class="input-field" id="field-consumption" value="${Storage.get('settings')?.consumption||7.5}" step="0.1" min="0"></div>
        <div class="input-group"><label class="input-label">Motor (cc)</label><input type="number" class="input-field" data-vf="engine" value="${v.engine||''}"></div>
        <div class="input-group"><label class="input-label">Güç (HP)</label><input type="number" class="input-field" data-vf="hp" value="${v.hp||''}"></div>
        <div class="input-group"><label class="input-label">Güncel KM</label><input type="number" class="input-field" data-vf="currentKm" value="${v.currentKm||''}"></div>
        <div class="input-group"><label class="input-label">Araç Ağırlığı (kg)</label><input type="number" class="input-field" data-vf="weight" value="${v.weight||''}" placeholder="Otomatik tahmin"></div>
        <div class="input-group"><label class="input-label">Kasa Tipi</label>
          <select class="input-field" data-vf="bodyType">
            ${[['default','Seçiniz'],['sedan','Sedan'],['hatchback','Hatchback'],['suv','SUV'],['pickup','Pickup'],['coupe','Coupe'],['minivan','Minivan']].map(([val,lbl])=>`<option value="${val}" ${v.bodyType===val?'selected':''}>${lbl}</option>`).join('')}
          </select>
        </div>
        <div class="input-group"><label class="input-label">Alış Tarihi</label><input type="date" class="input-field" data-vf="purchaseDate" value="${v.purchaseDate||''}"></div>
        <div class="input-group"><label class="input-label">Alış Fiyatı (₺)</label><input type="number" class="input-field" data-vf="purchasePrice" value="${v.purchasePrice||''}"></div>
        <div class="input-group"><label class="input-label">Şehir</label>
          <select class="input-field" id="field-city">
            ${CITY_OPTIONS.map(c => `<option value="${c}" ${(Storage.get('settings')?.city||'İstanbul')===c?'selected':''}>${c}</option>`).join('')}
          </select>
        </div>
      </div>
    </div>

    <!-- 4. Documents -->
    <div class="card slide-in" style="margin-top:14px;--delay:.15s">
      <h3 class="card-title">📄 Belgeler & Son Tarihler</h3>
      <div class="docs-grid">
        <div class="doc-item"><span class="doc-label">🔍 Araç Muayenesi</span><input type="date" class="input-field doc-date" data-doc="muayene" value="${docs.muayene?new Date(docs.muayene).toISOString().split('T')[0]:''}"><span id="docBadgeMuayene">${docBadgeHTML(muayene)}</span></div>
        <div class="doc-item"><span class="doc-label">📋 Trafik Sigortası</span><input type="date" class="input-field doc-date" data-doc="sigorta" value="${docs.sigorta?new Date(docs.sigorta).toISOString().split('T')[0]:''}"><span id="docBadgeSigorta">${docBadgeHTML(sigorta)}</span></div>
        <div class="doc-item"><span class="doc-label">🛡️ Kasko</span><input type="date" class="input-field doc-date" data-doc="kasko" value="${docs.kasko?new Date(docs.kasko).toISOString().split('T')[0]:''}"><span id="docBadgeKasko">${docBadgeHTML(kasko)}</span></div>
      </div>
    </div>

    <!-- 5. Appearance Settings -->
    <div class="card slide-in" style="margin-top:14px;--delay:.18s">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div>
          <h3 class="card-title" style="margin:0">🎨 Görünüm Ayarları</h3>
          <div style="font-size:12px; color:var(--text-3); margin-top:2px;">Koyu tema ve aydınlık tema arasında geçiş yapın</div>
        </div>
        <label class="premium-switch">
          <input type="checkbox" id="theme-toggle-switch" ${(document.documentElement.getAttribute('data-theme')||'dark')==='dark'?'checked':''}>
          <span class="premium-slider"></span>
        </label>
      </div>
    </div>

    <!-- 6. Data Management -->
    <div class="card slide-in" style="margin-top:14px;--delay:.22s">
      <h3 class="card-title">⚙️ Veri Yönetimi</h3>
      <div class="data-actions">
        <button class="btn btn-primary" id="exportBtn">📥 Verileri JSON Olarak İndir</button>
        <label class="btn btn-secondary" style="cursor:pointer">📤 JSON'dan Geri Yükle<input type="file" id="importFile" accept=".json" hidden></label>
        <button class="btn btn-danger" id="resetBtn">🗑️ Tüm Verileri Sıfırla</button>
      </div>
    </div>`;

    // Bind hero HP and KM
    const heroHp = _root.querySelector('#hero-hp');
    const heroKm = _root.querySelector('#hero-km');

    wireEvents();
}

// ── Events ──────────────────────────────────────────────
function wireEvents() {
    if (!_root) return;
    const importantFields = ['brand', 'model', 'plate'];

    // Auto-save vehicle fields
    _root.querySelectorAll('[data-vf]').forEach(input => {
        input.addEventListener('change', () => {
            const field = input.dataset.vf;
            let val = input.value;
            if (input.type === 'number') val = parseFloat(val) || 0;
            Storage.update('vehicle', v => ({ ...v, [field]: val }));

            // Live update hero
            const vh = Storage.get('vehicle');
            const nameEl = _root.querySelector('#hero-car-name');
            const plateEl = _root.querySelector('#hero-plate');
            if (nameEl) nameEl.textContent = ((vh.brand || '') + ' ' + (vh.model || '')).trim() || 'Aracım';
            if (plateEl) { (plateEl.querySelector('.tr-plate-text') || plateEl).textContent = vh.plate || '— — —'; }

            // Update badges
            const badgesEl = _root.querySelector('#hero-badges');
            if (badgesEl) {
                const bgs = [];
                if (vh.year) bgs.push(vh.year);
                if (vh.fuelType) bgs.push(vh.fuelType);
                if (vh.engine) bgs.push(vh.engine + ' cc');
                badgesEl.innerHTML = bgs.map(b => '<span class="vh-badge">' + b + '</span>').join('');
            }

            // Update hero HP and KM
            const heroHp = _root.querySelector('#hero-hp');
            const heroKm = _root.querySelector('#hero-km');
            if (heroHp) heroHp.textContent = (vh.hp || '—') + ' HP';
            if (heroKm) heroKm.textContent = (vh.currentKm || 0).toLocaleString('tr-TR');

            // Sidebar
            updateSidebar(vh);

            // ── Yakıt tipi değiştiğinde settings'i senkronize et ──
            if (field === 'fuelType') {
                // Cached fiyat verisinden doğru yakıt fiyatını bul
                const FUEL_DEFAULTS = { Benzin: 46.50, Dizel: 46.80, LPG: 33.50 };
                let price = FUEL_DEFAULTS[val] || 43.50;

                try {
                    const cached = JSON.parse(localStorage.getItem('amp_fuel_v3') || 'null');
                    if (cached) {
                        const city = Storage.get('settings')?.city || 'İstanbul';
                        const offsets = CITY_PRICE_OFFSETS[city] || CITY_PRICE_OFFSETS['Diğer'] || { benzin: 0, dizel: 0, lpg: 0 };
                        const typeMap = { Benzin: 'benzin', Dizel: 'dizel', LPG: 'lpg' };
                        const key = typeMap[val] || 'benzin';
                        if (cached[key]) {
                            price = +((cached[key] + (offsets[key] || 0)).toFixed(2));
                        }
                    }
                } catch(e) {}

                Storage.update('settings', s => ({ ...s, fuelType: val, fuelPrice: price }));
                window.showToast?.(`Yakıt tipi ${val} olarak güncellendi — ₺${price.toFixed(2)}/L`, 'success');
            }

            // Toast for important fields
            if (importantFields.includes(field)) window.showToast?.('Kaydedildi', 'success');
        });
    });

    // City selector
    const citySelect = _root.querySelector('#field-city');
    if (citySelect) {
        citySelect.addEventListener('change', () => {
            Storage.update('settings', s => ({ ...s, city: citySelect.value }));
            localStorage.removeItem('amp_fuel_v3');
            window.showToast?.('Şehir güncellendi — yakıt fiyatları yenileniyor', 'info');
            const fuelPage = document.getElementById('fuel-page');
            if (fuelPage && fuelPage.classList.contains('active')) {
                initFuel(fuelPage);
            }
        });
    }

    // Consumption manual input
    const consInput = _root.querySelector('#field-consumption');
    if (consInput) {
        consInput.addEventListener('change', () => {
            const val = parseFloat(consInput.value) || 7.5;
            Storage.update('settings', s => ({ ...s, consumption: val }));
            window.showToast?.('Ortalama tüketim güncellendi', 'success');
        });
    }

    // Appearance switch toggle
    const themeSwitch = _root.querySelector('#theme-toggle-switch');
    if (themeSwitch) {
        themeSwitch.addEventListener('change', () => {
            if (window.toggleTheme) {
                window.toggleTheme();
            }
        });
    }

    // Document dates
    _root.querySelectorAll('[data-doc]').forEach(input => {
        input.addEventListener('change', () => {
            const field = input.dataset.doc;
            const iso = input.value ? new Date(input.value).toISOString() : '';
            Storage.update('documents', d => ({ ...d, [field]: iso }));
            // Update badge
            const days = calcDaysLeft(iso || null);
            const badgeEl = _root.querySelector(`#docBadge${field.charAt(0).toUpperCase() + field.slice(1)}`);
            if (badgeEl) badgeEl.innerHTML = docBadgeHTML(days);
            window.showToast?.('Belge tarihi güncellendi', 'success');
        });
    });

    // Export
    const exportBtn = _root.querySelector('#exportBtn');
    if (exportBtn) exportBtn.addEventListener('click', () => {
        const data = Storage.get();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const date = new Date().toISOString().split('T')[0];
        a.href = url;
        a.download = `automate-yedek-${date}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        window.showToast?.('Veriler indirildi', 'success');
    });

    // Import
    const importFile = _root.querySelector('#importFile');
    if (importFile) importFile.addEventListener('change', e => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = evt => {
            try {
                const data = JSON.parse(evt.target.result);
                if (!data || typeof data !== 'object') throw new Error('Geçersiz format');
                // Save each top-level key
                Object.keys(data).forEach(key => Storage.save(key, data[key]));
                window.showToast?.('Veriler geri yüklendi ✓', 'success');
                updateSidebar(data.vehicle);
                renderVehiclePage();
            } catch (err) {
                window.showToast?.('JSON hatası: ' + err.message, 'error');
            }
        };
        reader.readAsText(file);
    });

    // Reset
    const resetBtn = _root.querySelector('#resetBtn');
    if (resetBtn) resetBtn.addEventListener('click', () => {
        if (!confirm('Tüm veriler silinecek. Bu işlem geri alınamaz. Emin misiniz?')) return;
        localStorage.clear();
        window.showToast?.('Veriler sıfırlandı', 'error');
        setTimeout(() => location.reload(), 1500);
    });
}
