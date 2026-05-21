// fuel.js — Fuel Management Module (Complete Rewrite)
// Enhanced with physics-based FuelEngine for ultra-precise calculations
import Storage from './storage.js';
import { BarChart } from './charts.js';
import FuelEngine, { createEngineFromStorage } from './fuelEngine.js';

// ── Formatters ──────────────────────────────────────────
const currencyFmt = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
const dateFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const fmt = (n) => currencyFmt.format(isNaN(n) ? 0 : n);
const fmtDate = (d) => dateFmt.format(new Date(d));
const num = (v, fb = 0) => { const n = parseFloat(v); return isNaN(n) ? fb : n; };

function timeAgo(ts) {
    if (!ts) return '';
    const mins = Math.floor((Date.now() - ts) / 60000);
    if (mins < 1) return 'Az önce';
    if (mins < 60) return `${mins} dakika önce`;
    const hrs = Math.floor(mins / 60);
    return `${hrs} saat önce`;
}

// ── City Price Offsets (İstanbul baz) ───────────────────
export const CITY_PRICE_OFFSETS = {
  'İstanbul':  { benzin:  0.00, dizel:  0.00, lpg:  0.00 },
  'Ankara':    { benzin:  0.51, dizel:  0.67, lpg:  0.20 },
  'İzmir':     { benzin:  0.88, dizel:  1.05, lpg:  0.25 },
  'Bursa':     { benzin:  0.30, dizel:  0.40, lpg:  0.15 },
  'Antalya':   { benzin:  0.60, dizel:  0.75, lpg:  0.30 },
  'Adana':     { benzin:  0.45, dizel:  0.55, lpg:  0.20 },
  'Konya':     { benzin:  0.70, dizel:  0.85, lpg:  0.35 },
  'Gaziantep': { benzin:  0.55, dizel:  0.65, lpg:  0.25 },
  'Mersin':    { benzin:  0.50, dizel:  0.60, lpg:  0.22 },
  'Kayseri':   { benzin:  0.80, dizel:  0.95, lpg:  0.40 },
  'Eskişehir': { benzin:  0.65, dizel:  0.78, lpg:  0.30 },
  'Diyarbakır':{ benzin:  1.20, dizel:  1.40, lpg:  0.60 },
  'Samsun':    { benzin:  0.75, dizel:  0.90, lpg:  0.38 },
  'Trabzon':   { benzin:  0.90, dizel:  1.10, lpg:  0.45 },
  'Sakarya':   { benzin:  0.25, dizel:  0.35, lpg:  0.12 },
  'Kocaeli':   { benzin: -0.10, dizel: -0.05, lpg: -0.05 },
  'Tekirdağ':  { benzin: -0.15, dizel: -0.10, lpg: -0.08 },
  'Hatay':     { benzin:  0.80, dizel:  0.95, lpg:  0.40 },
  'Manisa':    { benzin:  0.70, dizel:  0.85, lpg:  0.35 },
  'Balıkesir': { benzin:  0.55, dizel:  0.68, lpg:  0.28 },
  'Denizli':   { benzin:  0.75, dizel:  0.90, lpg:  0.38 },
  'Muğla':     { benzin:  0.85, dizel:  1.00, lpg:  0.42 },
  'Van':       { benzin:  1.50, dizel:  1.70, lpg:  0.75 },
  'Şanlıurfa': { benzin:  1.10, dizel:  1.30, lpg:  0.55 },
  'Malatya':   { benzin:  1.00, dizel:  1.20, lpg:  0.50 },
  'Erzurum':   { benzin:  1.30, dizel:  1.55, lpg:  0.65 },
  'Elazığ':    { benzin:  1.05, dizel:  1.25, lpg:  0.52 },
  'Kahramanmaraş':{ benzin: 0.90, dizel: 1.08, lpg: 0.45 },
  'Ordu':      { benzin:  0.85, dizel:  1.02, lpg:  0.42 },
  'Zonguldak': { benzin:  0.60, dizel:  0.72, lpg:  0.30 },
  'Diğer':     { benzin:  0.80, dizel:  0.95, lpg:  0.40 }
};

// ── Constants ───────────────────────────────────────────
const DEFAULTS = { benzin: 46.50, dizel: 46.80, lpg: 33.50 };
const TYPE_EMOJI = { Benzin: '⛽', Dizel: '🛢️', LPG: '🔵' };

// ── Module state ────────────────────────────────────────
let _root = null;
let _prices = null;
let _split = 1;
let _engine = null; // FuelEngine instance

export function getFuelPrices() {
  const cached = (() => {
    try { return JSON.parse(localStorage.getItem('amp_fuel_v3') || 'null') } catch(e) { return null }
  })()
  if (cached) return applyOffset(cached)
  const base = { benzin: 46.50, dizel: 46.80, lpg: 33.50, source: 'manuel', ts: Date.now() }
  localStorage.setItem('amp_fuel_v3', JSON.stringify(base))
  return applyOffset(base)
}

function applyOffset(base) {
  const data = Storage.get()
  const city = data.settings?.city || 'İstanbul'
  const offset = CITY_PRICE_OFFSETS[city] || CITY_PRICE_OFFSETS['Diğer']
  return {
    benzin: +(base.benzin + offset.benzin).toFixed(2),
    dizel:  +(base.dizel  + offset.dizel).toFixed(2),
    lpg:    +(base.lpg    + offset.lpg).toFixed(2),
    source: base.source,
    city:   city,
    ts:     base.ts
  }
}

// ── Exported calc functions ─────────────────────────────
export function calcTripCost(distanceKm, consumptionL100, pricePerL) {
    const d = num(distanceKm), c = num(consumptionL100), p = num(pricePerL);
    const litresNeeded = d * c / 100;
    const totalCost = litresNeeded * p;
    const costPerKm = d > 0 ? totalCost / d : 0;
    return { litresNeeded, totalCost, costPerKm };
}

// ── Physics-based trip estimate ─────────────────────────
export function calcTripPhysics(distanceKm, avgSpeedKmh, opts = {}) {
    if (!_engine) _engine = createEngineFromStorage();
    const est = _engine.estimateTrip(distanceKm, avgSpeedKmh, opts);
    const p = _prices || { benzin: 46.50, dizel: 46.80, lpg: 33.50 };
    const settings = Storage.get('settings') || {};
    const price = settings.fuelPrice || 43.5;
    return {
        ...est,
        totalCost: +(est.totalLiters * price).toFixed(2),
        costPerKm: distanceKm > 0 ? +((est.totalLiters * price) / distanceKm).toFixed(2) : 0,
        price,
    };
}

export function calcFillCost(litres, pricePerL) {
    const total = num(litres) * num(pricePerL);
    return { total, formatted: fmt(total) };
}

export function saveFuelUp(litres, pricePerL, odometer, fuelType) {
    const l = num(litres), p = num(pricePerL);
    if (l <= 0 || p <= 0) { window.showToast?.('Litre ve fiyat giriniz', 'error'); return null; }
    const entry = {
        id: Date.now(),
        date: new Date().toISOString(),
        litres: l,
        pricePerL: p,
        total: +(l * p).toFixed(2),
        odometer: num(odometer) || (Storage.get('vehicle')?.currentKm || 0),
        fuelType: fuelType || Storage.get('settings')?.fuelType || 'Benzin'
    };
    Storage.addFuelUp(entry);
    window.showToast?.('Dolum kaydedildi ✓', 'success');
    renderHistory();
    renderChart();
    return entry;
}

export function getMonthlyStats() {
    const ups = Storage.get('fuelUps') || [];
    const now = new Date();
    const out = [];
    for (let i = 5; i >= 0; i--) {
        const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const m = dt.getMonth(), y = dt.getFullYear();
        const lbl = dt.toLocaleDateString('tr-TR', { month: 'short' }).replace('.', '') + ' ' + String(y).slice(2);
        let total = 0, litres = 0;
        ups.forEach(f => {
            const fd = new Date(f.date);
            if (fd.getMonth() === m && fd.getFullYear() === y) { total += f.total || 0; litres += f.litres || 0; }
        });
        out.push({ month: lbl, total: +total.toFixed(2), litres: +litres.toFixed(1) });
    }
    return out;
}

export function deleteFuelUp(id) {
    if (!confirm('Bu dolum kaydını silmek istiyor musunuz?')) return false;
    Storage.removeFuelUp(id);
    window.showToast?.('Kayıt silindi', 'info');
    renderHistory();
    renderChart();
    return true;
}

// ── Helpers ─────────────────────────────────────────────
function priceOf(type) {
    if (!_prices) return DEFAULTS.benzin;
    return ({ Benzin: _prices.benzin, Dizel: _prices.dizel, LPG: _prices.lpg })[type] || DEFAULTS.benzin;
}
function srcBadge(s) {
    if (s === 'manuel') return '<span class="badge" style="background:rgba(255,159,10,.12);color:#ff9f0a">✏️ Manuel · Düzenlenebilir</span>';
    if (s === 'kullanici') return '<span class="badge" style="background:rgba(48,209,88,.12);color:#30d158">✓ Kullanıcı tarafından girildi</span>';
    return '<span class="badge" style="background:rgba(255,159,10,.12);color:#ff9f0a">⚠ Tahmini Fiyat</span>';
}

// ── renderFuelPage ──────────────────────────────────────
function renderFuelPage() {
    if (!_root) return;
    const s = Storage.get('settings') || {};
    const activeType = s.fuelType || 'Benzin';
    const activePrice = num(s.fuelPrice, 43.5);
    const cons = num(s.consumption, 7.5);
    const p = _prices || { ...DEFAULTS, source: 'default', ts: Date.now() };

    _root.innerHTML = `
    <div class="tab-header" style="margin-bottom:20px">
      <h2 style="font-size:22px;font-weight:800;letter-spacing:-.5px;color:var(--text-1);display:flex;align-items:center;gap:8px;margin:0">
        ⛽ Yakıt Yönetimi
      </h2>
      <p style="font-size:13px;color:var(--text-3);margin:4px 0 0 0">
        Yakıt giderlerini takip et ve analiz et
      </p>
    </div>
    <div class="fuel-grid">

      <!-- A — Fiyat Kartı -->
      <div class="card fuel-price-card slide-in">
        <div class="card-header"><span class="card-icon">💰</span><h3>Güncel Yakıt Fiyatları — ${p.city || Storage.get('settings')?.city || 'İstanbul'}</h3></div>
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
          ${srcBadge(p.source)}
          <span style="font-size:11px;color:var(--text3)">${timeAgo(p.ts || p.fetchedAt)}</span>
        </div>
        <div style="margin-bottom:10px"><span style="font-size:11px;color:var(--text3)">Araç Profilim'den şehrini değiştirebilirsin</span>
        </div>
        <div class="fuel-type-chips" id="ftChips">
          ${['Benzin','Dizel','LPG'].map(t => `<button class="chip ${activeType===t?'active':''}" data-type="${t}">${TYPE_EMOJI[t]} ${t}<span style="display:block;font-size:11px;opacity:.7;margin-top:2px">₺${priceOf(t).toFixed(2)} / L</span></button>`).join('')}
        </div>
        <div class="price-input-group">
          <label class="input-label">Fiyat (₺/L)</label>
          <input type="number" id="fpInput" class="input-field price-input" value="${activePrice}" step="0.01" min="0" max="200">
        </div>
        <div class="fuel-price-display">
          <span class="price-big" id="fpDisp">₺${activePrice.toFixed(2)}</span>
          <span class="price-unit">/litre</span>
        </div>
      </div>

      <!-- B — Dolum Hesaplayıcı -->
      <div class="card fill-calc-card slide-in" style="--delay:.05s">
        <div class="card-header"><span class="card-icon">🧮</span><h3>Dolum Hesaplayıcı</h3></div>
        <div class="calc-inputs">
          <div class="input-group"><label class="input-label">Kaç litre aldınız?</label><input type="number" id="fLitre" class="input-field" placeholder="40" step="0.1" min="0" max="200"></div>
          <div class="input-group"><label class="input-label">Güncel KM (opsiyonel)</label><input type="number" id="fOdo" class="input-field" placeholder="${Storage.get('vehicle')?.currentKm||''}"></div>
        </div>
        <div class="calc-result">
          <div style="font-size:18px;font-weight:600;color:var(--text2);margin:4px 0">
            <span id="fLD">0</span> × ₺<span id="fPD">${activePrice.toFixed(2)}</span> =
            <span id="fTot" style="font-size:28px;font-weight:800;color:var(--blue)">₺0,00</span>
          </div>
        </div>
        <button class="btn btn-primary" id="fSaveBtn" style="width:100%">💾 Dolumu Kaydet</button>
      </div>

      <!-- C — Ultra Hassas Sefer Hesaplayıcı -->
      <div class="card trip-calc-card slide-in" style="--delay:.1s">
        <div class="card-header"><span class="card-icon">🎯</span><h3>Ultra Hassas Sefer Hesaplayıcı</h3></div>
        <div style="display:flex;align-items:center;gap:6px;margin-bottom:12px">
          <span class="badge" style="background:rgba(48,209,88,.12);color:#30d158;font-size:11px">⚡ Fizik Tabanlı Motor</span>
          <span style="font-size:11px;color:var(--text3)">Aerodinamik sürükleme · Yuvarlanma direnci · Soğuk çalıştırma</span>
        </div>
        <div class="calc-inputs" style="grid-template-columns:repeat(2,1fr)">
          <div class="input-group"><label class="input-label">Mesafe (km)</label><input type="number" id="tDist" class="input-field" placeholder="100" step="1" min="0"></div>
          <div class="input-group"><label class="input-label">Ortalama Hız (km/h)</label><input type="number" id="tSpeed" class="input-field" placeholder="80" value="80" step="5" min="10" max="200"></div>
        </div>
        <div class="calc-inputs" style="grid-template-columns:repeat(3,1fr);margin-top:8px">
          <div class="input-group"><label class="input-label">Şehir İçi %</label><input type="number" id="tCity" class="input-field" placeholder="0" value="0" min="0" max="100"></div>
          <div class="input-group"><label class="input-label">Bekleme (dk)</label><input type="number" id="tIdle" class="input-field" placeholder="0" value="0" min="0"></div>
          <div class="input-group"><label class="input-label">Fiyat (₺/L)</label><input type="number" id="tPrice" class="input-field" value="${activePrice}" step="0.01" min="0"></div>
        </div>

        <!-- Results -->
        <div class="calc-result" id="tRes" style="display:none">
          <div class="result-row result-total"><span>Toplam Maliyet</span><span id="tCost" style="font-size:24px;font-weight:800;color:var(--blue)">₺0,00</span></div>
          <div class="result-row"><span>Gerekli Yakıt</span><span id="tLit" style="font-size:16px;font-weight:700">0 L</span></div>
          <div class="result-row"><span>Ort. Tüketim</span><span id="tConsResult" style="font-weight:600">0 L/100km</span></div>
          <div class="result-row"><span>KM Maliyeti</span><span id="tKm" style="color:var(--text2)">₺0,00 / km</span></div>
          <div style="border-top:1px solid var(--border);padding-top:10px;margin-top:10px">
            <div style="font-size:11px;font-weight:700;color:var(--text3);margin-bottom:6px;text-transform:uppercase;letter-spacing:.5px">Yakıt Dağılımı</div>
            <div id="tBreakdown" class="fuel-breakdown-grid"></div>
          </div>
        </div>
        <div class="split-section">
          <span class="split-label">Kişi Başı Bölüştür</span>
          <div class="split-buttons" id="splitBtns">
            ${[1,2,3,4,5].map(n=>`<button class="chip ${n===1?'active':''}" data-split="${n}">${n}</button>`).join('')}
          </div>
          <div class="per-person" id="ppCost">Kişi başı: ₺0,00</div>
        </div>
      </div>

      <!-- C2 — Tüketim Eğrisi Analizi -->
      <div class="card consumption-curve-card slide-in" style="--delay:.12s">
        <div class="card-header"><span class="card-icon">📈</span><h3>Hız–Tüketim Eğrisi</h3></div>
        <div style="display:flex;align-items:center;gap:6px;margin-bottom:10px">
          <span style="font-size:12px;color:var(--text3)">Aracınızın fizik tabanlı tüketim profili</span>
        </div>
        <div id="curveOptimal" style="margin-bottom:10px"></div>
        <canvas id="consumptionCurveCanvas" style="width:100%;height:200px;border-radius:12px;background:rgba(0,0,0,.15)"></canvas>
        <div id="curveSpeedCompare" style="margin-top:12px"></div>
        <div id="curveEngineInfo" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);font-size:11px;color:var(--text3)"></div>
      </div>

      <!-- D — Aylık Özet -->
      <div class="card monthly-chart-card slide-in" style="--delay:.15s">
        <div class="card-header"><span class="card-icon">📊</span><h3>Aylık Yakıt Gideri</h3></div>
        <div id="fChart" class="chart-area"></div>
        <div id="fTotals" style="display:flex;justify-content:space-around;padding-top:12px;border-top:1px solid var(--border);margin-top:12px;font-size:12px;color:var(--text2);font-weight:600"></div>
      </div>

      <!-- E — Dolum Geçmişi -->
      <div class="card fill-history-card slide-in" style="--delay:.2s">
        <div class="card-header"><span class="card-icon">📋</span><h3>Dolum Geçmişi</h3></div>
        <div id="fHist" class="history-list"></div>
      </div>
    </div>`;

    wireEvents();
    renderChart();
    renderHistory();
}

// ── Wire all event listeners ────────────────────────────
function wireEvents() {
    if (!_root) return;
    const q = (s) => _root.querySelector(s);
    const fpInput = q('#fpInput'), fpDisp = q('#fpDisp');
    const fLitre = q('#fLitre'), fPD = q('#fPD'), fLD = q('#fLD'), fTot = q('#fTot');
    const fOdo = q('#fOdo'), fSave = q('#fSaveBtn');
    const tDist = q('#tDist'), tCons = q('#tCons'), tPrice = q('#tPrice');
    const tLit = q('#tLit'), tCost = q('#tCost'), tKm = q('#tKm'), tRes = q('#tRes'), ppCost = q('#ppCost');

    // ─ Fuel type chips
    _root.querySelectorAll('#ftChips .chip').forEach(chip => chip.addEventListener('click', () => {
        _root.querySelectorAll('#ftChips .chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const type = chip.dataset.type;
        const price = priceOf(type);
        Storage.update('settings', s => ({ ...s, fuelType: type, fuelPrice: price }));
        if (fpInput) fpInput.value = price;
        if (fpDisp) fpDisp.textContent = '₺' + price.toFixed(2);
        if (tPrice) tPrice.value = price;
        if (fPD) fPD.textContent = price.toFixed(2);
        updFill();
        updTrip();
    }));

    // ─ Price input
    if (fpInput) fpInput.addEventListener('input', () => {
        const v = num(fpInput.value);
        if (v > 0) {
            if (fpDisp) fpDisp.textContent = '₺' + v.toFixed(2);
            Storage.update('settings', s => ({ ...s, fuelPrice: v }));
            if (tPrice) tPrice.value = v;
            if (fPD) fPD.textContent = v.toFixed(2);
            updFill();
            updTrip();
        }
    });

    // ─ Fill calculator (live on keyup)
    function updFill() {
        const l = num(fLitre?.value), p = num(fpInput?.value);
        if (fLD) fLD.textContent = l > 0 ? l : '0';
        if (fTot) fTot.textContent = fmt(l * p);
    }
    if (fLitre) fLitre.addEventListener('input', updFill);

    // ─ Save fill
    if (fSave) fSave.addEventListener('click', () => {
        const type = Storage.get('settings')?.fuelType || 'Benzin';
        const result = saveFuelUp(num(fLitre?.value), num(fpInput?.value), num(fOdo?.value), type);
        if (result) {
            if (fLitre) fLitre.value = '';
            if (fOdo) fOdo.value = '';
            updFill();
        }
    });

    // ─ Physics-based trip calculator
    const tSpeed = q('#tSpeed'), tCity = q('#tCity'), tIdle = q('#tIdle');
    const tConsResult = q('#tConsResult'), tBreakdown = q('#tBreakdown');

    function updTrip() {
        const d = num(tDist?.value), spd = num(tSpeed?.value, 80), p = num(tPrice?.value);
        if (d > 0 && spd > 0 && p > 0) {
            if (!_engine) _engine = createEngineFromStorage();
            const cityPct = num(tCity?.value, 0);
            const idleMin = num(tIdle?.value, 0);
            const est = _engine.estimateTrip(d, spd, {
                cityPercent: cityPct, coldStart: true, idleMinutes: idleMin, passengers: _split
            });
            const totalCost = est.totalLiters * p;
            if (tRes) tRes.style.display = '';
            if (tLit) tLit.textContent = est.totalLiters.toFixed(2) + ' L';
            if (tCost) tCost.textContent = fmt(totalCost);
            if (tConsResult) tConsResult.textContent = est.consumptionL100 + ' L/100km';
            if (tKm) tKm.textContent = fmt(d > 0 ? totalCost / d : 0) + ' / km';
            if (ppCost) ppCost.textContent = 'Kişi başı: ' + fmt(totalCost / _split);

            // Fuel breakdown
            if (tBreakdown) {
                const items = [
                    { label: 'Seyir', value: est.cruiseLiters, color: '#0a84ff', icon: '🚗' },
                    { label: 'İvmelenme', value: est.accelExtra, color: '#ff9f0a', icon: '⚡' },
                    { label: 'Soğuk Çalıştırma', value: est.coldStartLiters, color: '#5e5ce6', icon: '❄️' },
                    { label: 'Rölanti', value: est.idleLiters, color: '#ff375f', icon: '⏸️' },
                ];
                const total = est.totalLiters || 1;
                tBreakdown.innerHTML = items.map(it => {
                    const pct = ((it.value / total) * 100).toFixed(1);
                    return `<div class="fb-item">
                        <div class="fb-bar" style="--fb-pct:${pct}%;--fb-color:${it.color}"></div>
                        <div class="fb-info">
                            <span class="fb-label">${it.icon} ${it.label}</span>
                            <span class="fb-val">${it.value.toFixed(3)} L <span style="opacity:.6">(${pct}%)</span></span>
                        </div>
                    </div>`;
                }).join('');
            }
        } else {
            if (tRes) tRes.style.display = 'none';
            if (ppCost) ppCost.textContent = 'Kişi başı: ₺0,00';
        }
    }
    [tDist, tSpeed, tPrice, tCity, tIdle].forEach(el => { if (el) el.addEventListener('input', updTrip); });

    // ─ Split buttons
    _root.querySelectorAll('#splitBtns .chip').forEach(btn => btn.addEventListener('click', () => {
        _root.querySelectorAll('#splitBtns .chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        _split = num(btn.dataset.split, 1);
        updTrip();
    }));

    // ─ Render consumption curve
    renderConsumptionCurve();
}

// ── Render monthly chart ────────────────────────────────
function renderChart() {
    if (!_root) return;
    const el = _root.querySelector('#fChart');
    const totEl = _root.querySelector('#fTotals');
    if (!el) return;
    const stats = getMonthlyStats();
    BarChart(el, stats.map(m => ({ label: m.month, value: m.total })), { height: 160, formatValue: v => fmt(v) });
    if (totEl) {
        const cur = stats[stats.length - 1] || { total: 0, litres: 0 };
        const avg = stats.length ? stats.reduce((s, m) => s + m.total, 0) / stats.length : 0;
        totEl.innerHTML = `<span>Bu ay: <b>${fmt(cur.total)}</b></span><span>Bu ay: <b>${cur.litres} L</b></span><span>Ortalama: <b>${fmt(avg)}</b>/ay</span>`;
    }
}

// ── Render fill history ─────────────────────────────────
function renderHistory() {
    if (!_root) return;
    const el = _root.querySelector('#fHist');
    if (!el) return;
    const fills = Storage.get('fuelUps') || [];
    if (!fills.length) {
        el.innerHTML = '<div class="empty-state"><div class="empty-icon">⛽</div><div class="empty-title">Henüz dolum kaydı yok</div><div class="empty-sub">İlk dolumunu kaydettiğinde burada görünecek</div></div>';
        return;
    }
    const sorted = [...fills].sort((a, b) => new Date(b.date) - new Date(a.date));
    el.innerHTML = sorted.map(f => `
      <div class="history-row" data-id="${f.id}">
        <div class="history-info">
          <span class="history-date">${fmtDate(f.date)}</span>
          <span class="history-detail">${TYPE_EMOJI[f.fuelType]||'⛽'} ${f.fuelType||'Benzin'} · ${f.litres} L × ₺${Number(f.pricePerL).toFixed(2)}</span>
        </div>
        <div class="history-right">
          <span class="history-amount">${fmt(f.total)}</span>
          <button class="btn-icon btn-delete" data-del="${f.id}" title="Sil">✕</button>
        </div>
      </div>`).join('');

    el.querySelectorAll('[data-del]').forEach(btn => {
        btn.addEventListener('click', () => deleteFuelUp(btn.dataset.del));
    });
}

// ── Consumption Curve Visualization ─────────────────────
function renderConsumptionCurve() {
    if (!_root) return;
    const canvas = _root.querySelector('#consumptionCurveCanvas');
    const optEl = _root.querySelector('#curveOptimal');
    const compEl = _root.querySelector('#curveSpeedCompare');
    const infoEl = _root.querySelector('#curveEngineInfo');
    if (!canvas) return;

    if (!_engine) _engine = createEngineFromStorage();
    const params = _engine.getParams();
    const curve = _engine.getConsumptionCurve(2);
    const optimal = _engine.getOptimalSpeed();

    // Optimal speed badge
    if (optEl) {
        optEl.innerHTML = `<div style="display:flex;align-items:center;gap:10px;padding:10px 14px;background:rgba(48,209,88,.08);border-radius:12px;border:1px solid rgba(48,209,88,.15)">
            <span style="font-size:24px">🎯</span>
            <div>
                <div style="font-size:13px;font-weight:700;color:#30d158">Optimal Hız: ${optimal.speed} km/h</div>
                <div style="font-size:11px;color:var(--text3)">En düşük tüketim: ${optimal.consumption} L/100km</div>
            </div>
        </div>`;
    }

    // Draw canvas
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement;
    const w = canvas.offsetWidth || 400;
    const h = 200;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // Padding
    const pad = { top: 20, right: 20, bottom: 35, left: 45 };
    const cw = w - pad.left - pad.right;
    const ch = h - pad.top - pad.bottom;

    // Data range
    const maxCons = Math.max(...curve.map(d => d.consumption)) * 1.1;
    const minSpeed = 10, maxSpeed = 180;

    const xScale = s => pad.left + ((s - minSpeed) / (maxSpeed - minSpeed)) * cw;
    const yScale = c => pad.top + (1 - c / maxCons) * ch;

    // Background
    ctx.fillStyle = 'rgba(0,0,0,0.02)';
    ctx.fillRect(0, 0, w, h);

    // Grid lines
    ctx.strokeStyle = 'rgba(128,128,128,.12)';
    ctx.lineWidth = 1;
    for (let c = 0; c <= maxCons; c += 2) {
        const y = yScale(c);
        ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y); ctx.stroke();
        ctx.fillStyle = 'rgba(128,128,128,.5)';
        ctx.font = '10px Outfit';
        ctx.textAlign = 'right';
        ctx.fillText(c.toFixed(0), pad.left - 6, y + 3);
    }
    for (let s = 20; s <= 180; s += 20) {
        const x = xScale(s);
        ctx.beginPath(); ctx.moveTo(x, pad.top); ctx.lineTo(x, h - pad.bottom); ctx.stroke();
        ctx.fillStyle = 'rgba(128,128,128,.5)';
        ctx.font = '10px Outfit';
        ctx.textAlign = 'center';
        ctx.fillText(s, x, h - pad.bottom + 14);
    }

    // Axis labels
    ctx.fillStyle = 'rgba(128,128,128,.6)';
    ctx.font = '11px Outfit';
    ctx.textAlign = 'center';
    ctx.fillText('km/h', w / 2, h - 2);
    ctx.save();
    ctx.translate(12, h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('L/100km', 0, 0);
    ctx.restore();

    // Optimal zone fill (60-90 km/h)
    ctx.fillStyle = 'rgba(48,209,88,.06)';
    ctx.fillRect(xScale(60), pad.top, xScale(90) - xScale(60), ch);

    // Draw curve with gradient
    ctx.beginPath();
    curve.forEach((d, i) => {
        const x = xScale(d.speed), y = yScale(d.consumption);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#0a84ff';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Fill under curve
    const gradient = ctx.createLinearGradient(0, pad.top, 0, h - pad.bottom);
    gradient.addColorStop(0, 'rgba(10,132,255,.15)');
    gradient.addColorStop(1, 'rgba(10,132,255,.01)');
    ctx.lineTo(xScale(curve[curve.length - 1].speed), h - pad.bottom);
    ctx.lineTo(xScale(curve[0].speed), h - pad.bottom);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    // Optimal point dot
    const optX = xScale(optimal.speed), optY = yScale(optimal.consumption);
    ctx.beginPath();
    ctx.arc(optX, optY, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#30d158';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Speed comparison table
    if (compEl) {
        const speeds = [30, 50, 70, 90, 110, 130, 160];
        compEl.innerHTML = `<div style="font-size:11px;font-weight:700;color:var(--text3);margin-bottom:6px;text-transform:uppercase;letter-spacing:.5px">Hız Karşılaştırması (100 km mesafe)</div>
        <div class="speed-compare-grid">
            ${speeds.map(s => {
                const c = _engine.consumptionAtSpeed(s);
                const l = (c / 100) * 100; // liters for 100km
                const settings = Storage.get('settings') || {};
                const price = settings.fuelPrice || 43.5;
                const cost = l * price;
                const isOpt = s === optimal.speed || Math.abs(s - optimal.speed) < 5;
                return `<div class="sc-row ${isOpt ? 'sc-optimal' : ''}">
                    <span class="sc-speed">${s} km/h</span>
                    <span class="sc-cons">${c.toFixed(1)} L/100km</span>
                    <span class="sc-cost">${fmt(cost)}</span>
                </div>`;
            }).join('')}
        </div>`;
    }

    // Engine info
    if (infoEl) {
        infoEl.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:8px 16px">
            <span>🏋️ Kütle: ${params.mass} kg</span>
            <span>🔧 Motor: ${params.engineCC} cc / ${params.hp} HP</span>
            <span>💨 Cd: ${params.Cd} · A: ${params.A} m²</span>
            <span>🔄 Cr: ${params.Cr}</span>
            <span>⛽ Rölanti: ${params.idleLph} L/sa</span>
            <span>🔬 Kalibrasyon: ×${params.calibration}</span>
        </div>`;
    }
}

// ── initFuel (main entry, called by app.js) ─────────────
export function initFuel(container) {
    _root = container;
    _split = 1;
    _prices = getFuelPrices();
    _engine = createEngineFromStorage();

    // Sync prices into settings
    const type = Storage.get('settings')?.fuelType || 'Benzin';
    Storage.update('settings', s => ({ ...s, fuelPrice: priceOf(type) }));

    renderFuelPage();
}
