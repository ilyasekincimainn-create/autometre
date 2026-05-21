// app.js — Main App Controller + Dashboard
import Storage from './storage.js';
import GPSTracker, { GPS_STATUS } from './gps.js';
import { initFuel, getMonthlyStats } from './fuel.js';
import { initMaintenance, getUpcomingMaintenance } from './maintenance.js';
import { initVehicle } from './vehicle.js';

const stored = localStorage.getItem('automate_pro_v2');
if (stored) {
  try {
    const d = JSON.parse(stored);
    if (d.trips && d.trips.length > 0 && !d.trips[0].isReal) {
      d.trips = [];
      d.fuelUps = [];
      if(d.maintenance) d.maintenance.forEach(m => { m.history = []; });
      localStorage.setItem('automate_pro_v2', JSON.stringify(d));
      Storage._load();
    }
  } catch(e) {}
}

const cfmt=new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'});
const dfmt=new Intl.DateTimeFormat('tr-TR',{day:'numeric',month:'long',year:'numeric'});
const TAB_TITLES={dashboard:'Dashboard',trip:'Sürüş Takibi',fuel:'Yakıt',maintenance:'Bakım',vehicle:'Araç Profilim'};
const CAT_E={work:'💼',personal:'👤',market:'🛒',other:'📍'};
const CAT_L={work:'İş',personal:'Kişisel',market:'Market',other:'Diğer'};
let currentTab='dashboard',gps=new GPSTracker(),gpsOn=false;
let tripStartTimestamp = null, animFrameId = null;

function updateTripUI() {
  if (!gpsOn) return;
  const now = Date.now();
  const elapsed = Math.floor((now - tripStartTimestamp) / 1000);
  const h = Math.floor(elapsed / 3600);
  const m = Math.floor((elapsed % 3600) / 60);
  const s = elapsed % 60;
  const timeStr = String(h).padStart(2,'0') + ':' + String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');
  const timerEl = document.getElementById('tripTimer');
  if (timerEl) timerEl.textContent = timeStr;
  animFrameId = requestAnimationFrame(updateTripUI);
}

const num=(v,f=0)=>{const n=parseFloat(v);return isNaN(n)?f:n;};
const sameM=d=>{const n=new Date(),t=new Date(d);return t.getMonth()===n.getMonth()&&t.getFullYear()===n.getFullYear();};
const lastM=d=>{const n=new Date(),pm=n.getMonth()===0?11:n.getMonth()-1,py=n.getMonth()===0?n.getFullYear()-1:n.getFullYear(),t=new Date(d);return t.getMonth()===pm&&t.getFullYear()===py;};
const fmtD=s=>{if(!s)return'0 dk';const h=Math.floor(s/3600),m=Math.floor((s%3600)/60);return h>0?`${h}sa ${m}dk`:`${m} dk`;};
const easeOut=t=>1-Math.pow(1-t,3);

// Toast
window.showToast=function(msg,type='info'){
  let c=document.getElementById('toast-container');
  if(!c){c=document.createElement('div');c.id='toast-container';c.className='toast-container';document.body.appendChild(c);}
  const t=document.createElement('div');t.className=`toast toast-${type}`;
  t.innerHTML=`<span>${{success:'✓',error:'✕',info:'ℹ'}[type]||'ℹ'}</span> ${msg}`;
  c.appendChild(t);requestAnimationFrame(()=>t.classList.add('show'));
  setTimeout(()=>{t.classList.remove('show');setTimeout(()=>t.remove(),300);},3000);
};



// Navigation
function setupNav(){
  document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',e=>{e.preventDefault();showTab(b.dataset.tab);}));
}

async function showTab(tab){
  currentTab=tab;

  // Önce tüm sayfaları gizle
  document.querySelectorAll('.tab-page').forEach(p => {
    p.classList.remove('active');
    p.style.display = 'none';
    p.style.opacity = '0';
  });

  // Nav active güncelle
  document.querySelectorAll('[data-tab]').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });

  // Hedef sayfayı göster
  const page = document.getElementById(tab + '-page');
  if (!page) return;

  page.style.display = 'block';
  page.style.opacity = '0';

  // Önce init et, sonra göster — drop'u bu önler
  switch(tab) {
    case 'dashboard':   renderDashboard(page); break;
    case 'trip':        renderTrips(page); break;
    case 'fuel':        if (page) initFuel(page); break;
    case 'maintenance': if (page) initMaintenance(page); break;
    case 'vehicle':     if (page) initVehicle(page); break;
  }

  // Render tamamlandıktan sonra smooth göster
  requestAnimationFrame(() => {
    page.classList.add('active');
    page.style.opacity = '1';
    page.style.transition = 'opacity .2s ease';
    window.scrollTo({ top: 0, behavior: 'instant' });
  });

  // Page title güncelle (desktop)
  const pt = document.getElementById('page-title');
  if (pt) pt.textContent = TAB_TITLES[tab] || 'Dashboard';
}
window.showTab=showTab;

// Sidebar vehicle info
function updateSidebar(){
  const v=Storage.get('vehicle')||{};
  const n=document.getElementById('sidebar-vehicle-name');
  const p=document.getElementById('sidebar-vehicle-plate');
  if(n)n.textContent=((v.brand||'')+(v.model?' '+v.model:'')).trim()||'—';
  if(p){ (p.querySelector('.tr-plate-text') || p).textContent = v.plate || '—'; }

  // Mobil header araç ve yakıt durumunu güncelle
  const mvn = document.getElementById('mobile-header-vehicle');
  const mvf = document.getElementById('mobile-header-fuel');
  if (mvn) mvn.textContent = ((v.brand || '') + ' ' + (v.model || '')).trim() || 'Aracım';
  if (mvf) mvf.textContent = v.fuelType || 'Benzin';
}

// Count-up animation
function countUp(el,target,opts={}){
  if(!el)return;const dur=700,start=performance.now();
  const isCur=opts.currency;const dec=opts.decimals??0;
  (function frame(now){
    const t=Math.min((now-start)/dur,1),v=easeOut(t)*target;
    el.textContent=isCur?cfmt.format(v):v.toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g,'.')+(opts.suffix||'');
    if(t<1)requestAnimationFrame(frame);
  })(start);
}

// Dashboard
function renderDashboard(container){
  if(!container)return;
  const d=Storage.get(),trips=d.trips||[],fuelUps=d.fuelUps||[];
  const tmT=trips.filter(t=>sameM(t.date)),lmT=trips.filter(t=>lastM(t.date));
  const tmF=fuelUps.filter(f=>sameM(f.date)),lmF=fuelUps.filter(f=>lastM(f.date));
  const spTM=tmT.reduce((s,t)=>s+(t.cost||0),0)+tmF.reduce((s,f)=>s+(f.total||0),0);
  const spLM=lmT.reduce((s,t)=>s+(t.cost||0),0)+lmF.reduce((s,f)=>s+(f.total||0),0);
  const chg=spLM>0?((spTM-spLM)/spLM*100).toFixed(1):null;
  const totalKm=tmT.reduce((s,t)=>s+(t.km||0),0);
  const cons=num(d.settings?.consumption,7.5);
  const tripCnt=tmT.length,fuelCost=tmF.reduce((s,f)=>s+(f.total||0),0);
  const longest=tmT.length?Math.max(...tmT.map(t=>t.km||0)):0;
  // Last 7 days
  const now=new Date(),dayN=['Paz','Pzt','Sal','Çar','Per','Cum','Cmt'],days=[];
  for(let i=6;i>=0;i--){const dd=new Date(now);dd.setDate(dd.getDate()-i);let v=0;const dy=dd.getDate(),mo=dd.getMonth(),yr=dd.getFullYear();
    trips.forEach(t=>{const x=new Date(t.date);if(x.getDate()===dy&&x.getMonth()===mo&&x.getFullYear()===yr)v+=t.cost||0;});
    fuelUps.forEach(f=>{const x=new Date(f.date);if(x.getDate()===dy&&x.getMonth()===mo&&x.getFullYear()===yr)v+=f.total||0;});
    days.push({v,l:dayN[dd.getDay()]});}
  const mx=Math.max(...days.map(x=>x.v),1);
  // Activities
  const acts=[...trips.map(t=>({icon:CAT_E[t.category]||'🚗',title:(CAT_L[t.category]||'Sürüş'),sub:`${num(t.km).toFixed(1)} km • ${fmtD(t.seconds)}`,amount:t.cost||0,date:t.date})),
    ...fuelUps.map(f=>({icon:'⛽',title:'Yakıt Dolumu',sub:`${f.litres}L ${f.fuelType||''}`,amount:f.total||0,date:f.date}))].sort((a,b)=>new Date(b.date)-new Date(a.date)).slice(0,6);
  // Upcoming maintenance
  const upcoming=getUpcomingMaintenance(2);
  const chgHTML=chg!==null?`<span class="change-badge ${parseFloat(chg)>=0?'red':'green'}">${parseFloat(chg)>=0?'↑':'↓'} %${Math.abs(parseFloat(chg))}</span>`:'';

  container.innerHTML=`
  <div class="tab-header" style="margin-bottom:20px">
    <h2 style="font-size:22px;font-weight:800;letter-spacing:-.5px;color:var(--text-1);display:flex;align-items:center;gap:8px;margin:0">
      📊 Dashboard
    </h2>
    <p style="font-size:13px;color:var(--text-3);margin:4px 0 0 0">
      Genel durum ve aktivite özeti
    </p>
  </div>
  <div class="bento-grid">
    <div class="card hero-card bento-span-2 slide-in">
      <div style="display:flex;justify-content:space-between;align-items:center"><span class="metric-label">Bu Ay Toplam Harcama</span>${chgHTML}</div>
      <div class="metric-value xl" id="heroVal">₺0</div>
      <div style="display:flex;align-items:flex-end;gap:4px;height:50px;margin-top:12px">${days.map(x=>`<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px"><div style="width:100%;background:var(--blue,#0a84ff);opacity:.5;border-radius:4px 4px 0 0;min-height:2px;height:${Math.max((x.v/mx)*100,4)}%"></div><span style="font-size:10px;color:var(--text3);font-weight:600">${x.l}</span></div>`).join('')}</div>
    </div>
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="card stat-card slide-in" style="flex:1;--delay:.05s"><div class="metric-label">🛣️ Bu Ay KM</div><div class="metric-value" id="statKm">0</div><div class="metric-sub">km gidildi</div></div>
      <div class="card stat-card slide-in" style="flex:1;--delay:.1s"><div class="metric-label">⛽ Ort. Tüketim</div><div class="metric-value">${cons}</div><div class="metric-sub">L / 100km</div></div>
    </div>
  </div>
  <div class="bento-grid" style="margin-top:14px">
    <div class="card interactive slide-in" style="cursor:pointer;--delay:.15s" data-tab="trip"><div class="metric-label">🚗 Sürüş Sayısı</div><div class="metric-value" id="statTrips">0</div><div class="metric-sub">bu ay</div></div>
    <div class="card interactive slide-in" style="cursor:pointer;--delay:.2s" data-tab="fuel"><div class="metric-label">💰 Yakıt Gideri</div><div class="metric-value" id="statFuel">₺0</div><div class="metric-sub">bu ay</div></div>
    <div class="card interactive slide-in" style="cursor:pointer;--delay:.25s" data-tab="trip"><div class="metric-label">📍 En Uzun Sürüş</div><div class="metric-value" id="statLong">0</div><div class="metric-sub">km</div></div>
  </div>
  ${upcoming.length?`<div class="card slide-in" style="margin-top:14px;--delay:.3s"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><h3 class="card-title" style="margin:0">⚠️ Yaklaşan Bakımlar</h3><button class="btn btn-sm btn-secondary" data-tab="maintenance">Tümü</button></div>${upcoming.map(u=>`<div class="list-item"><span>${u.emoji} ${u.title}</span><span class="badge ${u.status==='critical'?'badge-red':'badge-amber'}">${u.display}</span></div>`).join('')}</div>`:''}
  <div class="card slide-in" style="margin-top:14px;--delay:.35s"><h3 class="card-title">Son Aktiviteler</h3><div id="actFeed">${acts.length?acts.map(a=>`<div class="activity-row"><span class="activity-icon">${a.icon}</span><div class="activity-info"><span class="activity-title">${a.title}</span><span class="activity-date">${a.sub} · ${dfmt.format(new Date(a.date))}</span></div><span class="activity-amount">${cfmt.format(a.amount)}</span></div>`).join(''):'<div class="empty-state"><div class="empty-icon">📋</div><div class="empty-title">Henüz aktivite yok</div><div class="empty-sub">Sürüş veya yakıt kaydı eklediğinde burada görünecek</div></div>'}</div></div>`;

  countUp(container.querySelector('#heroVal'),spTM,{currency:true});
  countUp(container.querySelector('#statKm'),totalKm,{decimals:1,suffix:' km'});
  countUp(container.querySelector('#statTrips'),tripCnt,{});
  countUp(container.querySelector('#statFuel'),fuelCost,{currency:true});
  countUp(container.querySelector('#statLong'),longest,{decimals:1,suffix:' km'});
  container.querySelectorAll('[data-tab]').forEach(el=>el.addEventListener('click',()=>showTab(el.dataset.tab)));
}

// Speed UI updater — called on every GPS tick
function updateSpeedUI(kmh) {
  const val = document.getElementById('speedValue');
  const bar = document.getElementById('speedBarFill');
  if (!val || !bar) return;

  val.textContent = Math.round(kmh);

  // Color classes
  val.className = 'speed-value';
  bar.className = 'speed-bar-fill';
  if (kmh > 100) {
    val.classList.add('very-fast');
    bar.style.background = '#ff3b30';
  } else if (kmh > 60) {
    val.classList.add('fast');
    bar.style.background = '#f5a623';
  } else if (kmh > 5) {
    val.classList.add('moving');
    bar.style.background = '#1db954';
    bar.classList.add('moving');
  } else {
    bar.style.background = '#1db954';
  }

  // Bar width (max 180 km/h = 100%)
  const pct = Math.min((kmh / 180) * 100, 100);
  bar.style.width = pct + '%';
}

function calcDrivingScore(avgSpeed, maxSpeed, movingTime, totalTime) {
  let score = 100;
  // Çok hızlıysa puan düş
  if (maxSpeed > 130) score -= 20;
  else if (maxSpeed > 110) score -= 10;
  // Ortalama hız makul mü?
  if (avgSpeed > 90) score -= 15;
  else if (avgSpeed < 20 && movingTime > 300) score -= 5;
  // Dur-kalk oranı (hareket/toplam)
  const ratio = movingTime / Math.max(totalTime, 1);
  if (ratio < 0.5) score -= 10;  // çok beklemiş
  score = Math.max(0, Math.min(100, score));
  
  let tip = '';
  if (score >= 90) tip = '🌟 Mükemmel sürüş!';
  else if (score >= 75) tip = '👍 İyi sürüş, küçük iyileştirmeler mümkün';
  else if (score >= 60) tip = '⚠️ Hız kontrolüne dikkat';
  else tip = '🔴 Daha sakin bir sürüş tüketimi azaltır';
  
  return { score, tip };
}

// Trips page
function renderTrips(c){
  if(!c)return;const vi=gps.getVehicleInfo();
  c.innerHTML=`
  <div class="tab-header" style="margin-bottom:20px">
    <h2 style="font-size:22px;font-weight:800;letter-spacing:-.5px;color:var(--text-1);display:flex;align-items:center;gap:8px;margin:0">
      🛣️ Sürüş Takibi
    </h2>
    <p style="font-size:13px;color:var(--text-3);margin:4px 0 0 0">
      Gerçek zamanlı sürüş ve maliyet analizi
    </p>
  </div>
  <!-- Araç bilgi barı — tek satır, kompakt -->
  <div class="trip-vehicle-bar">
    <span id="trip-vehicle-name">${vi.name}</span>
    <span class="tvb-dot">·</span>
    <span id="trip-fuel-info">⛽${vi.fuelType} (${vi.consumption}L)</span>
    <span class="tvb-dot">·</span>
    <span id="trip-price-info">₺${Number(vi.fuelPrice).toFixed(2)}/L</span>
  </div>

  <!-- GPS + Wake Lock durumu -->
  <div class="trip-status-bar">
    <div class="gps-status-banner" id="gpsStatus" style="display:none; flex:1; margin-bottom:0; padding:6px 12px;">
      <div class="gps-status-dot" id="gpsDot"></div>
      <span id="gpsText">GPS bekleniyor...</span>
      <span class="gps-accuracy" id="gpsAccuracy"></span>
    </div>
    <div class="wake-lock-badge" id="wakeLockBadge" style="display:none">
      ☀️ Ekran açık
    </div>
  </div>

  <!-- ANA SÜRÜŞ KARTI -->
  <div class="trip-hero-card" id="tripHeroCard">

    <!-- HIZ — büyük odak noktası -->
    <div class="speed-display">
      <div class="speed-value" id="speedValue">0</div>
      <div class="speed-unit">km/h</div>
      <div class="speed-bar-wrap">
        <div class="speed-bar-track">
          <div class="speed-bar-fill" id="speedBarFill"></div>
        </div>
        <div class="speed-bar-labels">
          <span>0</span><span>60</span><span>120</span><span>180</span>
        </div>
      </div>
    </div>

    <!-- BAŞLAT/DURDUR BUTONU -->
    <div class="trip-btn-wrap">
      <div style="position: relative; display: flex; justify-content: center; align-items: center;">
        <div class="trip-btn-rings" id="trip-rings">
          <div class="ring ring-1"></div>
          <div class="ring ring-2"></div>
          <div class="ring ring-3"></div>
        </div>
        <button class="trip-main-btn" id="tripStartBtn">
          <div class="trip-btn-icon" id="tripBtnIcon">▶</div>
        </button>
      </div>
      <div class="trip-btn-label" id="tripBtnLabel">Sürüşe Başla</div>
    </div>

    <!-- 6 SAYAÇ — 3x2 grid -->
    <div class="counters-grid-6">
      <div class="counter-card">
        <div class="counter-value mono" id="tripTimer">00:00:00</div>
        <div class="counter-label">TOPLAM SÜRE</div>
      </div>
      <div class="counter-card">
        <div class="counter-value mono" id="tripMovingTime">00:00:00</div>
        <div class="counter-label">HAREKET SÜRESİ</div>
      </div>
      <div class="counter-card">
        <div class="counter-value" id="tripKm">0.00</div>
        <div class="counter-label">KİLOMETRE</div>
      </div>
      <div class="counter-card">
        <div class="counter-value" id="tripMaxSpeed">0</div>
        <div class="counter-label">MAKS HIZ</div>
      </div>
      <div class="counter-card accent">
        <div class="counter-value" id="tripCost">₺0,00</div>
        <div class="counter-label">MALİYET</div>
      </div>
      <div class="counter-card">
        <div class="counter-value" id="tripAvgSpeed">0</div>
        <div class="counter-label">ORT. HIZ</div>
      </div>
    </div>

  </div>

  <!-- SÜRÜŞ GEÇMİŞİ -->
  <div class="section-header" style="margin-top:20px; margin-bottom:12px;">
    <div class="section-title">Sürüş Geçmişi</div>
    <div id="trip-history-stats" style="font-size:12px;color:var(--text3)"></div>
  </div>
  <div id="trip-history-list"></div>`;

  // Restore state if already tracking
  const tripBtn=c.querySelector('#tripStartBtn'),tripIcon=c.querySelector('#tripBtnIcon'),tripRings=c.querySelector('#trip-rings'),tripLabel=c.querySelector('#tripBtnLabel');
  if(gpsOn){
    tripBtn.classList.add('active');tripIcon.textContent='■';tripRings.classList.add('active');
    tripLabel.textContent='Durdurmak için dokun';tripLabel.classList.add('active');
    c.querySelector('#wakeLockBadge').style.display='block';
    if (!animFrameId) {
      // Sayfa değişip geri gelince animasyonu yeniden başlat
      tripStartTimestamp = gps.startTime || Date.now();
      updateTripUI();
    }
  }
  
  tripBtn.addEventListener('click', async ()=>{
    if(!gpsOn){
      gpsOn=true;
      tripStartTimestamp = Date.now();
      updateTripUI();
      // Button animation
      tripIcon.classList.add('switching');
      setTimeout(()=>{tripIcon.textContent='■';tripIcon.classList.remove('switching');},125);
      tripBtn.classList.add('active');
      tripRings.classList.add('active');
      tripLabel.textContent='Durdurmak için dokun';
      tripLabel.classList.add('active');
      c.querySelector('#wakeLockBadge').style.display='block';
      
      await gps.start(d=>{const q=id=>c.querySelector('#'+id);
        // tripTimer is now updated by requestAnimationFrame
        if(q('tripMovingTime'))q('tripMovingTime').textContent=d.formattedMovingTime;
        if(q('tripKm'))q('tripKm').textContent=d.km.toFixed(2);
        if(q('tripMaxSpeed'))q('tripMaxSpeed').textContent=d.maxSpeed.toFixed(0);
        if(q('tripAvgSpeed') && d.movingTime > 0) q('tripAvgSpeed').textContent=(d.km / (d.movingTime/3600)).toFixed(1);
        if(q('tripCost'))q('tripCost').textContent=cfmt.format(d.cost);
        updateSpeedUI(d.speed);
      },(st,msg)=>{
        const b=c.querySelector('#gpsStatus'),t=c.querySelector('#gpsText'),dot=c.querySelector('#gpsDot');
        if(b)b.style.display='flex';if(t)t.textContent=msg;
        if(dot)dot.className='gps-status-dot '+(st===GPS_STATUS.TRACKING?'status-green':st===GPS_STATUS.WAITING?'status-amber':'status-red');
      });
    }else{
      const confirmModal = document.createElement('div');
      confirmModal.className = 'modal-overlay';
      confirmModal.innerHTML = `<div class="modal-card" style="max-width:320px; text-align:center; padding: 32px 24px;">
        <div style="font-size:48px; margin-bottom:16px;">🛑</div>
        <h3 style="margin:0 0 8px; font-size:20px; font-weight:700; color:var(--text-1);">Sürüşü Bitir</h3>
        <p style="margin:0 0 24px; font-size:14px; color:var(--text-3); line-height:1.5;">Sürüşü sonlandırmak istediğinize emin misiniz?</p>
        <div style="display:flex; gap:12px;">
          <button class="btn btn-secondary" style="flex:1;" id="cancelStopBtn">Vazgeç</button>
          <button class="btn btn-primary" style="flex:1; background:var(--red); border-color:var(--red);" id="confirmStopBtn">Evet, Bitir</button>
        </div>
      </div>`;
      document.body.appendChild(confirmModal);
      requestAnimationFrame(()=>confirmModal.classList.add('active'));

      const closeConfirm = () => {
        confirmModal.classList.remove('active');
        setTimeout(() => confirmModal.remove(), 300);
      };

      confirmModal.querySelector('#cancelStopBtn').addEventListener('click', closeConfirm);
      confirmModal.querySelector('#confirmStopBtn').addEventListener('click', async () => {
        closeConfirm();
        gpsOn=false;
        if (animFrameId) {
            cancelAnimationFrame(animFrameId);
            animFrameId = null;
        }
        const r=await gps.stop();
        // Button animation
        tripIcon.classList.add('switching');
        setTimeout(()=>{tripIcon.textContent='▶';tripIcon.classList.remove('switching');},125);
        tripBtn.classList.remove('active');
        tripRings.classList.remove('active');
        tripLabel.textContent='Sürüşe Başla';
        tripLabel.classList.remove('active');
        c.querySelector('#wakeLockBadge').style.display='none';
        
        // Reset speed display
        updateSpeedUI(0);
        if(r&&r.totalKm>0){
          let cat='work';
          const { score, tip } = calcDrivingScore(r.avgSpeed, r.maxSpeed, r.movingSeconds, r.totalSeconds);
          const scoreColor = score>=90?'#1db954':score>=75?'#0a84ff':score>=60?'#ff9f0a':'#ff3b30';
          const dateStr = new Intl.DateTimeFormat('tr-TR',{day:'numeric',month:'long',year:'numeric'}).format(new Date());
          const timeStr = new Intl.DateTimeFormat('tr-TR',{hour:'2-digit',minute:'2-digit'}).format(new Date());

          const m=document.createElement('div');m.className='strava-card-overlay';
          m.innerHTML=`<div class="strava-card">
            <!-- ROUTE CANVAS AREA -->
            <div class="strava-route-area">
              <canvas class="strava-route-canvas" id="stravaRouteCanvas"></canvas>
              ${(!r.coords || r.coords.length < 2) ? '<div class="strava-route-pattern"></div><div class="strava-route-empty"><div class="strava-route-empty-icon">📍</div><div class="strava-route-empty-text">Rota verisi yok</div></div>' : ''}
              <div class="strava-route-gradient"></div>
              
              <!-- Stats overlaid on canvas bottom -->
              <div class="strava-stats-overlay">
                <div class="strava-brand">
                  <span class="strava-brand-logo">AutoMate</span>
                  <span class="strava-brand-dot"></span>
                  <span class="strava-brand-date">${dateStr} · ${timeStr}</span>
                </div>
                <div class="strava-hero-stat">
                  <span class="strava-hero-value">${r.totalKm.toFixed(2)}</span>
                  <span class="strava-hero-unit">km</span>
                </div>
                <div class="strava-mini-stats">
                  <div class="strava-mini-stat">
                    <div class="strava-mini-value">${gps.formatTime(r.totalSeconds)}</div>
                    <div class="strava-mini-label">Süre</div>
                  </div>
                  <div class="strava-mini-stat">
                    <div class="strava-mini-value">${cfmt.format(r.cost)}</div>
                    <div class="strava-mini-label">Maliyet</div>
                  </div>
                  <div class="strava-mini-stat">
                    <div class="strava-mini-value">${r.avgSpeed.toFixed(0)} <small style="font-size:12px;opacity:.5">km/h</small></div>
                    <div class="strava-mini-label">Ort. Hız</div>
                  </div>
                </div>
              </div>
            </div>
            
            <!-- BOTTOM SECTION -->
            <div class="strava-bottom">
              <!-- Score badge -->
              <div class="strava-score-badge">
                <div class="strava-score-ring" style="--score-color:${scoreColor}">${Math.round(score)}</div>
                <div class="strava-score-info">
                  <div class="strava-score-title">Sürüş Skoru</div>
                  <div class="strava-score-tip">${tip}</div>
                </div>
              </div>
              
              <!-- Detail grid -->
              <div class="strava-detail-grid">
                <div class="strava-detail-item">
                  <div class="strava-detail-value">${gps.formatTime(r.movingSeconds)}</div>
                  <div class="strava-detail-label">Hareket</div>
                </div>
                <div class="strava-detail-item">
                  <div class="strava-detail-value">${r.maxSpeed.toFixed(0)}</div>
                  <div class="strava-detail-label">Maks Hız</div>
                </div>
                <div class="strava-detail-item">
                  <div class="strava-detail-value">${r.avgConsumption}</div>
                  <div class="strava-detail-label">L/100km</div>
                </div>
                <div class="strava-detail-item">
                  <div class="strava-detail-value">${r.fuelUsed.toFixed(2)}L</div>
                  <div class="strava-detail-label">Yakıt</div>
                </div>
              </div>
              
              <!-- Category -->
              <div class="strava-section-label">Kategori</div>
              <div class="strava-chips">
                <button class="strava-chip active" data-cat="work">💼 İş</button>
                <button class="strava-chip" data-cat="personal">👤 Kişisel</button>
                <button class="strava-chip" data-cat="market">🛒 Market</button>
                <button class="strava-chip" data-cat="other">📍 Diğer</button>
              </div>
              
              <!-- Note -->
              <input type="text" class="strava-note-input" id="tripNote" placeholder="Sürüş hakkında not ekle...">
              
              <!-- Save -->
              <button class="strava-save-btn" id="saveTripBtn">Sürüşü Kaydet</button>
            </div>
          </div>`;

          document.body.appendChild(m);
          requestAnimationFrame(()=>m.classList.add('active'));

          // Draw route on canvas
          if (r.coords && r.coords.length >= 2) {
            setTimeout(() => {
              const canvas = document.getElementById('stravaRouteCanvas');
              if (canvas) {
                const area = canvas.parentElement;
                const dpr = window.devicePixelRatio || 1;
                canvas.width = area.offsetWidth * dpr;
                canvas.height = area.offsetHeight * dpr;
                canvas.style.width = area.offsetWidth + 'px';
                canvas.style.height = area.offsetHeight + 'px';
                const ctx = canvas.getContext('2d');
                ctx.scale(dpr, dpr);
                
                // Dark background
                ctx.fillStyle = '#0d0d14';
                ctx.fillRect(0, 0, area.offsetWidth, area.offsetHeight);
                
                // Draw grid pattern
                ctx.strokeStyle = 'rgba(255,255,255,.03)';
                ctx.lineWidth = 1;
                for (let i = 0; i < area.offsetWidth; i += 30) {
                  ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, area.offsetHeight); ctx.stroke();
                }
                for (let i = 0; i < area.offsetHeight; i += 30) {
                  ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(area.offsetWidth, i); ctx.stroke();
                }
                
                // Draw route
                drawRouteOnCanvas(ctx, r.coords, 0, 0, area.offsetWidth, area.offsetHeight);
              }
            }, 100);
          }

          // Category selection
          m.querySelectorAll('[data-cat]').forEach(b=>b.addEventListener('click',()=>{m.querySelectorAll('[data-cat]').forEach(x=>x.classList.remove('active'));b.classList.add('active');cat=b.dataset.cat;}));
          
          const close=()=>{m.classList.remove('active');setTimeout(()=>m.remove(),300);};
          
          // Close on backdrop click
          m.addEventListener('click',(e)=>{if(e.target===m)close();});
          
          m.querySelector('#saveTripBtn').addEventListener('click',()=>{
            const noteStr = m.querySelector('#tripNote').value;
            Storage.addTrip({date:new Date().toISOString(),km:r.totalKm,seconds:r.totalSeconds,movingSeconds:r.movingSeconds,cost:r.cost,fuelUsed:r.fuelUsed,avgConsumption:r.avgConsumption,avgSpeed:r.avgSpeed,maxSpeed:r.maxSpeed,category:cat,score:score,note:noteStr,coords:r.coords,positionCount:r.positionCount,isReal:true});
            close();window.showToast('Sürüş kaydedildi','success');renderTripHist(c);});
        }else if(r){window.showToast('Hareket algılanmadı','info');}
      });
    }
  });
  renderTripHist(c);
}

window.deleteTrip = function(id) {
  const confirmed = confirm('Bu sürüş kaydı silinecek. Emin misiniz?');
  if (!confirmed) return;
  const data = Storage.get();
  data.trips = data.trips.filter(t => t.id !== id);
  Storage.save('trips', data.trips);
  showToast('Sürüş silindi', 'error');
  const page = document.getElementById('trip-page');
  if (page) renderTripHist(page);
};

function renderTripHist(c){
  const el=c.querySelector('#trip-history-list');if(!el)return;
  const statEl=c.querySelector('#trip-history-stats');
  const trips=Storage.get('trips')||[];
  
  if(!trips.length){
    el.innerHTML='<div class="empty-state"><div class="empty-icon">🛣️</div><div class="empty-title">Henüz sürüş yok</div><div class="empty-sub">İlk sürüşünü tamamladığında burada görünecek</div></div>';
    if(statEl) statEl.textContent='';
    return;
  }
  
  const totalKm = trips.reduce((s, t) => s + (t.km || 0), 0);
  const totalCost = trips.reduce((s, t) => s + (t.cost || 0), 0);
  if(statEl) statEl.textContent = `${trips.length} sürüş · ${totalKm.toFixed(1)} km · ${cfmt.format(totalCost)}`;

  el.innerHTML=[...trips].sort((a,b)=>new Date(b.date)-new Date(a.date)).map(t=>`
<div class="trip-history-item">
  <div class="thi-left">
    <div class="thi-cat-icon">${CAT_E[t.category]||'📍'}</div>
  </div>
  <div class="thi-main">
    <div class="thi-title">${CAT_L[t.category]||'Sürüş'} · ${dfmt.format(new Date(t.date))}</div>
    <div class="thi-stats">
      <span>🛣️ ${t.km.toFixed(2)} km</span>
      <span>⏱️ ${fmtD(t.seconds)}</span>
      <span>⚡ ${Math.round(t.maxSpeed||0)} km/h</span>
    </div>
    <div class="thi-score">Sürüş skoru: ${t.score !== undefined ? Math.round(t.score) : '--'}/100${t.note ? ' · ' + t.note : ''}</div>
  </div>
  <div class="thi-right">
    <div class="thi-cost">${cfmt.format(t.cost)}</div>
    <div style="display:flex;gap:4px;margin-top:4px;">
      <button class="btn btn-sm btn-secondary" onclick="showTripDetail('${t.id}')" style="flex:1;padding:0;font-size:11px;">🗺️ Detay</button>
      <button class="thi-delete" onclick="deleteTrip('${t.id}')" style="position:static;width:24px;height:24px;border-radius:4px;background:rgba(255,59,48,0.1);color:#ff3b30;display:flex;align-items:center;justify-content:center;padding:0;">✕</button>
    </div>
  </div>
</div>`).join('');
}

// Trip Detail & Map & Share Logic
window.showTripDetail = function(id) {
  const trip = Storage.get('trips').find(t => t.id === id);
  if (!trip) return;
  renderTripDetailModal(trip);
};

window.closeTripDetail = function() {
  const modal = document.querySelector('.trip-detail-overlay');
  if (modal) modal.remove();
};

function renderTripDetailModal(trip) {
  const date = new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  }).format(new Date(trip.date));

  const modal = document.createElement('div');
  modal.className = 'trip-detail-overlay';
  modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.6);z-index:9999;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px);';
  
  modal.innerHTML = `
    <div class="modal-box trip-detail-modal" style="background:var(--bg-card);width:100%;max-width:560px;border-radius:24px;overflow:hidden;position:relative;animation:slideUp 0.3s ease;">
      
      <!-- Header -->
      <div class="tdm-header" style="display:flex;align-items:center;justify-content:space-between;padding:20px 20px 0;">
        <div class="tdm-title" style="font-size:18px;font-weight:700;letter-spacing:-.3px;">Sürüş Detayı</div>
        <button class="modal-close" onclick="closeTripDetail()" style="background:transparent;border:none;color:var(--text-3);font-size:20px;cursor:pointer;">✕</button>
      </div>
      <div style="padding:0 20px 10px;font-size:12px;color:var(--text-3);">${date}</div>

      <!-- Harita -->
      <div id="trip-map" class="trip-map-container">
        <div class="trip-map-loading">🗺️ Harita yükleniyor...</div>
      </div>

      <!-- Stats grid -->
      <div class="tdm-stats">
        <div class="tdm-stat">
          <div class="tdm-stat-val">${trip.km?.toFixed(1) || 0} km</div>
          <div class="tdm-stat-lbl">Mesafe</div>
        </div>
        <div class="tdm-stat">
          <div class="tdm-stat-val">${fmtD(trip.seconds)}</div>
          <div class="tdm-stat-lbl">Süre</div>
        </div>
        <div class="tdm-stat">
          <div class="tdm-stat-val">${trip.avgSpeed || 0} km/h</div>
          <div class="tdm-stat-lbl">Ort. Hız</div>
        </div>
        <div class="tdm-stat">
          <div class="tdm-stat-val">${trip.maxSpeed || 0} km/h</div>
          <div class="tdm-stat-lbl">Maks Hız</div>
        </div>
        <div class="tdm-stat accent">
          <div class="tdm-stat-val">${cfmt.format(trip.cost)}</div>
          <div class="tdm-stat-lbl">Maliyet</div>
        </div>
        <div class="tdm-stat">
          <div class="tdm-stat-val">${trip.score !== undefined ? Math.round(trip.score) : '—'}/100</div>
          <div class="tdm-stat-lbl">Sürüş Skoru</div>
        </div>
      </div>

      <!-- Paylaş butonu -->
      <div style="padding:20px; display:flex; gap:8px;">
        <button class="btn btn-primary btn-full" style="width:100%;" onclick="generateShareCard('${trip.id}')">
          📤 Paylaşım Kartı Oluştur
        </button>
      </div>

      <!-- Paylaşım kartı (gizli) -->
      <div id="share-card-wrap" style="display:none; padding:0 20px 20px;">
        <canvas id="share-canvas" style="width:100%; border-radius:16px; box-shadow:0 4px 20px rgba(0,0,0,.15);"></canvas>
        <button class="btn btn-secondary btn-full" style="margin-top:10px; width:100%;" onclick="downloadShareCard()">
          ⬇️ Görseli İndir
        </button>
      </div>

    </div>
  `;
  document.body.appendChild(modal);

  // Close on backdrop click
  modal.addEventListener('click', (e) => {
    if (e.target === modal) window.closeTripDetail();
  });

  if (trip.coords && trip.coords.length > 1) {
    setTimeout(() => initTripMap(trip), 300);
  } else {
    document.getElementById('trip-map').innerHTML = 
      '<div class="trip-map-empty">📍 Bu sürüş için konum verisi yok</div>';
  }
}

function initTripMap(trip) {
  const mapEl = document.getElementById('trip-map');
  if (!mapEl || !trip.coords?.length) return;

  if (typeof L === 'undefined') {
    mapEl.innerHTML = '<div class="trip-map-empty">Harita yüklenemedi</div>';
    return;
  }

  mapEl.innerHTML = '';
  mapEl._leaflet_id = null;

  const coords = trip.coords.map(c => [c.lat, c.lng]);
  const map = L.map(mapEl, { 
    zoomControl: true, 
    scrollWheelZoom: false,
    dragging: true
  });

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap',
    maxZoom: 18
  }).addTo(map);

  const polyline = L.polyline(coords, {
    color: '#1d1d1f',
    weight: 5,
    opacity: 0.85,
    lineJoin: 'round',
    lineCap: 'round'
  }).addTo(map);

  const startIcon = L.divIcon({
    html: '<div style="background:#1db954;width:14px;height:14px;border-radius:50%;border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,.3)"></div>',
    iconSize: [14, 14], iconAnchor: [7, 7], className: ''
  });
  L.marker(coords[0], { icon: startIcon }).bindTooltip('Başlangıç', { permanent: false }).addTo(map);

  const endIcon = L.divIcon({
    html: '<div style="background:#ff3b30;width:14px;height:14px;border-radius:50%;border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,.3)"></div>',
    iconSize: [14, 14], iconAnchor: [7, 7], className: ''
  });
  L.marker(coords[coords.length - 1], { icon: endIcon }).bindTooltip('Bitiş', { permanent: false }).addTo(map);

  map.fitBounds(polyline.getBounds(), { padding: [24, 24] });
}

window.generateShareCard = function(tripId) {
  const trip = Storage.get('trips').find(t => t.id === tripId);
  if (!trip) return;

  const wrap = document.getElementById('share-card-wrap');
  const canvas = document.getElementById('share-canvas');
  const ctx = canvas.getContext('2d');

  if (!ctx.roundRect) {
    ctx.roundRect = function(x, y, w, h, r) {
      this.beginPath();
      this.moveTo(x + r, y);
      this.lineTo(x + w - r, y);
      this.arcTo(x + w, y, x + w, y + r, r);
      this.lineTo(x + w, y + h - r);
      this.arcTo(x + w, y + h, x + w - r, y + h, r);
      this.lineTo(x + r, y + h);
      this.arcTo(x, y + h, x, y + h - r, r);
      this.lineTo(x, y + r);
      this.arcTo(x, y, x + r, y, r);
      this.closePath();
      return this;
    }
  }

  canvas.width = 800;
  canvas.height = 480;

  const grad = ctx.createLinearGradient(0, 0, 800, 480);
  grad.addColorStop(0, '#0f0f14');
  grad.addColorStop(1, '#1a1a24');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 800, 480);

  if (trip.coords && trip.coords.length > 1) {
    drawRouteOnCanvas(ctx, trip.coords, 0, 0, 460, 480);
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,.1)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 10; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * 50);
      ctx.lineTo(460, i * 50 + 100);
      ctx.stroke();
    }
  }

  ctx.fillStyle = 'rgba(255,255,255,.04)';
  ctx.roundRect(480, 20, 300, 440, 16);
  ctx.fill();

  ctx.font = 'bold 16px system-ui';
  ctx.fillStyle = 'rgba(255,255,255,.5)';
  ctx.fillText('🚗 AutoMate Pro', 24, 36);

  const dateStr = new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric', month: 'long', year: 'numeric'
  }).format(new Date(trip.date));
  ctx.font = '13px system-ui';
  ctx.fillStyle = 'rgba(255,255,255,.4)';
  ctx.fillText(dateStr, 496, 56);

  ctx.font = 'bold 72px system-ui';
  ctx.fillStyle = '#ffffff';
  ctx.fillText((trip.km || 0).toFixed(1), 496, 140);
  ctx.font = 'bold 20px system-ui';
  ctx.fillStyle = 'rgba(255,255,255,.6)';
  ctx.fillText('kilometre', 496, 168);

  ctx.fillStyle = 'rgba(255,255,255,.1)';
  ctx.fillRect(496, 185, 260, 1);

  const stats = [
    { label: 'Süre', value: fmtD(trip.seconds || 0) },
    { label: 'Ort. Hız', value: (trip.avgSpeed || 0) + ' km/h' },
    { label: 'Maks Hız', value: (trip.maxSpeed || 0) + ' km/h' },
    { label: 'Maliyet', value: cfmt.format(trip.cost || 0) },
    { label: 'Sürüş Skoru', value: (trip.score !== undefined ? Math.round(trip.score) : '—') + '/100' }
  ];

  stats.forEach((s, i) => {
    const y = 215 + i * 44;
    ctx.font = '11px system-ui';
    ctx.fillStyle = 'rgba(255,255,255,.4)';
    ctx.fillText(s.label.toUpperCase(), 496, y);
    ctx.font = 'bold 20px system-ui';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(s.value, 496, y + 20);
  });

  ctx.font = 'bold 13px system-ui';
  ctx.fillStyle = 'rgba(255,255,255,.25)';
  ctx.fillText('automate-pro.netlify.app', 496, 445);

  wrap.style.display = 'block';
};

function drawRouteOnCanvas(ctx, coords, x, y, w, h) {
  if (!coords || coords.length < 2) return;

  const lats = coords.map(c => c.lat);
  const lngs = coords.map(c => c.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const padding = 40;

  const scaleX = (lng) => x + padding + (lng - minLng) / (maxLng - minLng || 1) * (w - padding * 2);
  const scaleY = (lat) => y + h - padding - (lat - minLat) / (maxLat - minLat || 1) * (h - padding * 2);

  ctx.shadowColor = 'rgba(255,255,255,.3)';
  ctx.shadowBlur = 12;
  ctx.strokeStyle = 'rgba(255,255,255,.85)';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(scaleX(coords[0].lng), scaleY(coords[0].lat));
  for (let i = 1; i < coords.length; i++) {
    ctx.lineTo(scaleX(coords[i].lng), scaleY(coords[i].lat));
  }
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#1db954';
  ctx.beginPath();
  ctx.arc(scaleX(coords[0].lng), scaleY(coords[0].lat), 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ff3b30';
  ctx.beginPath();
  ctx.arc(scaleX(coords[coords.length-1].lng), scaleY(coords[coords.length-1].lat), 7, 0, Math.PI * 2);
  ctx.fill();
}

window.downloadShareCard = function() {
  const canvas = document.getElementById('share-canvas');
  const a = document.createElement('a');
  a.download = 'surusum-' + Date.now() + '.png';
  a.href = canvas.toDataURL('image/png');
  a.click();
};

// Sync vehicle fuelType → settings on startup
function syncFuelSettings(){
  const vehicle = Storage.get('vehicle') || {};
  const settings = Storage.get('settings') || {};
  // If vehicle has a fuelType set and it differs from settings, sync it
  if(vehicle.fuelType && vehicle.fuelType !== settings.fuelType){
    const FUEL_DEFAULTS = { Benzin: 46.50, Dizel: 46.80, LPG: 33.50 };
    let price = FUEL_DEFAULTS[vehicle.fuelType] || 43.50;
    // Try to get accurate price from cached fuel data
    try {
      const cached = JSON.parse(localStorage.getItem('amp_fuel_v3') || 'null');
      if(cached){
        const typeMap = { Benzin: 'benzin', Dizel: 'dizel', LPG: 'lpg' };
        const key = typeMap[vehicle.fuelType] || 'benzin';
        if(cached[key]) price = cached[key];
      }
    } catch(e){}
    Storage.update('settings', s => ({ ...s, fuelType: vehicle.fuelType, fuelPrice: price }));
  }
}

// Theme management
window.toggleTheme = function() {
  const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
  applyTheme(newTheme);
};

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('automate_pro_theme', theme);
  
  // Update desktop toggle button
  const desktopBtn = document.getElementById('theme-toggle-btn');
  if (desktopBtn) {
    const icon = desktopBtn.querySelector('.theme-toggle-icon');
    const text = desktopBtn.querySelector('.theme-toggle-text');
    if (icon) icon.textContent = theme === 'dark' ? '🌙' : '☀️';
    if (text) text.textContent = theme === 'dark' ? 'Karanlık Mod' : 'Aydınlık Mod';
  }
  
  // Update mobile toggle button
  const mobileBtn = document.getElementById('mobile-theme-toggle');
  if (mobileBtn) {
    const icon = mobileBtn.querySelector('.mtt-icon');
    if (icon) icon.textContent = theme === 'dark' ? '🌙' : '☀️';
  }
  
  // Update premium toggle switch in vehicle tab
  const themeSwitch = document.getElementById('theme-toggle-switch');
  if (themeSwitch) {
    themeSwitch.checked = (theme === 'dark');
  }
}

function initTheme() {
  const savedTheme = localStorage.getItem('automate_pro_theme') || 'dark';
  applyTheme(savedTheme);
}

// Init
document.addEventListener('DOMContentLoaded',async()=>{
  initTheme();
  
  // Service Worker Registration
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js')
      .then(reg => {
        console.log('Service Worker Registered!', reg);
      })
      .catch(err => {
        console.error('Service Worker registration failed:', err);
      });
  }

  syncFuelSettings();
  setupNav();
  updateSidebar();
  await showTab('dashboard');
});
