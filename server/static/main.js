// ===== Konfigurasi =====
const API_BASE = window.location.origin;
const API_STATUS = `${API_BASE}/api/status`;
const API_ACTION = `${API_BASE}/api/action`;
const TOTAL_SLOTS = 40;
const PAGE_SIZE = 20;
const REFRESH_MS = 3000;
const FETCH_TIMEOUT_MS = 3500;

// =====(NEW) API AC =====
const API_AC_STATUS = `${API_BASE}/api/ac/status`;
const API_AC_ACTION = `${API_BASE}/api/ac/action`;
const API_AC_ACTION_BULK = `${API_BASE}/api/ac/action/bulk`;

// ===== State =====
let fullPcList = [];
let currentPage = 0;
let activeDrawerPcId = null;
let pendingAction = null;

let filterStatus = 'ALL';
let searchTerm = '';

// ===== (NEW) AC State =====
let acState = {
  temp: 24,
  mode: 'cool',
  swing: false,
  fan: 'auto',
  devices: []
};

// ===== DOM =====
const grid = document.getElementById("grid");
const onCount = document.getElementById("onCount");
const offCount = document.getElementById("offCount");
const totalNetworkUsage = document.getElementById("totalNetworkUsage");

const drawer = document.getElementById("drawer");
const drawerClose = document.getElementById("drawerClose");
const specBtn = document.getElementById("specBtn");
const specDrawer = document.getElementById("specDrawer");

const restartBtn = document.getElementById("restartBtn");
const shutdownBtn = document.getElementById("shutdownBtn");

const confirmModal = document.getElementById("confirmModal");
const confirmTitle = document.getElementById("confirmTitle");
const confirmText = document.getElementById("confirmText");
const confirmOk = document.getElementById("confirmOk");
const confirmCancel = document.getElementById("confirmCancel");
const pinInput = document.getElementById("pinInput");

const d_pcid = document.getElementById('d_pcid'), d_status = document.getElementById('d_status'),
      d_uptime = document.getElementById('d_uptime'), d_cpu_val = document.getElementById('d_cpu_val'),
      d_cpu = document.getElementById('d_cpu'), d_ram_val = document.getElementById('d_ram_val'),
      d_ram = document.getElementById('d_ram'), d_net_down_val = document.getElementById('d_net_down_val'),
      d_net_up_val = document.getElementById('d_net_up_val'), drawerTitle = document.getElementById('drawerTitle'),
      s_os = document.getElementById('s_os'), s_pc_name = document.getElementById('s_pc_name'),
      s_cpu = document.getElementById('s_cpu'), s_gpu = document.getElementById('s_gpu'),
      s_ram_total = document.getElementById('s_ram_total'), s_partitions = document.getElementById('s_partitions');

const prevPageBtn = document.getElementById('prevPageBtn'),
      nextPageBtn = document.getElementById('nextPageBtn'),
      paginationDots = document.getElementById('paginationDots'),
      serverBadge = document.getElementById('serverBadge'),
      serverText = document.getElementById('serverText'),
      lastUpdate = document.getElementById('lastUpdate'),
      refreshBtn = document.getElementById('refreshBtn'),
      shutdownAllBtn = document.getElementById('shutdownAllBtn');

// ===== (NEW) DOM AC =====
const acBtn = document.getElementById('acBtn');
const acChipText = document.getElementById('acChipText');
const acDrawer = document.getElementById('acDrawer');
const acClose = document.getElementById('acClose');
const acPinInput = document.getElementById('acPinInput');
const acTemp = document.getElementById('acTemp');
const tempUp = document.getElementById('tempUp');
const tempDown = document.getElementById('tempDown');
const swingToggle = document.getElementById('swingToggle');
const fanOn = document.getElementById('fanOn');
const fanOff = document.getElementById('fanOff');
const acAllOn = document.getElementById('acAllOn');
const acAllOff = document.getElementById('acAllOff');
const acList = document.getElementById('acList');

// ===== (NEW) DOM Aktivitas =====
const activityBtn = document.getElementById('activityBtn');
const activityDrawer = document.getElementById('activityDrawer');
const appsContainer = document.getElementById('appsContainer');
const fgHint = document.getElementById('fgHint');

// ===== Helpers =====
const formatBytes = (bytes, decimals = 1) => {
  if (!bytes) return '0 B/s';
  const k = 1024; const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B/s','KB/s','MB/s','GB/s','TB/s'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
};
const formatUptime = (bootTime) => {
  if (!bootTime) return '—';
  const now = Date.now() / 1000;
  const uptimeSeconds = now - bootTime;
  if (uptimeSeconds < 60) return 'kurang dari semenit';
  const d = Math.floor(uptimeSeconds / 86400);
  const h = Math.floor((uptimeSeconds % 86400) / 3600);
  const m = Math.floor((uptimeSeconds % 3600) / 60);
  const parts = [];
  if (d>0) parts.push(`${d} hari`);
  if (h>0) parts.push(`${h} jam`);
  if (m>0) parts.push(`${m} menit`);
  return parts.join(', ');
};
const getColorForUsage = (p) => p > 65 ? '#e74c3c' : p > 30 ? '#f1c40f' : '#2ecc71';
const matchesFilter = (pc) => (filterStatus === 'ALL') ? true : pc.status === filterStatus;
const matchesSearch = (pc) => pc.pc_id.toLowerCase().includes(searchTerm.toLowerCase());

function setServerOnline(online){
  serverBadge.classList.toggle("online", online);
  serverBadge.classList.toggle("offline", !online);
  serverText.textContent = online ? "Server Online" : "Server Offline";
}

// ====== AUDIO (opsional) untuk "Matikan semua PC" ======
const AUDIO = {
  pcAllOff: "static/audio/info PC all of.mp3"
};
const audioCache = new Map();
let audioUnlocked = false;

function playAudioFile(filename){
  if (!filename) return;
  if (!audioUnlocked) return; // butuh user gesture
  let audio = audioCache.get(filename);
  if (!audio){
    audio = new Audio(`${API_BASE}/${filename}`);
    audio.preload = "auto";
    audioCache.set(filename, audio);
  }
  try { audio.currentTime = 0; audio.play().catch(()=>{}); } catch(_){}
}
function unlockAudioOnce(){
  if (audioUnlocked) return;
  audioUnlocked = true;
  // preload singkat
  Object.values(AUDIO).forEach(src=>{
    const a = new Audio(`${API_BASE}/${src}`); a.preload = "auto";
  });
}
window.addEventListener('pointerdown', unlockAudioOnce, {once:true});

// ===== Modal aksi (per PC) =====
function showConfirmModal(pc_id, action) {
  pendingAction = { pc_id, action };
  const actionText = action === 'shutdown' ? 'mematikan' : 'me-restart';
  const actionVerb = action === 'shutdown' ? 'Matikan' : 'Restart';
  confirmTitle.textContent = `Konfirmasi ${actionVerb}`;
  confirmText.innerHTML = `Apakah Anda yakin ingin <strong>${actionText}</strong> PC <strong>${pc_id}</strong>?`;
  confirmOk.className = `action-btn ${action}`;
  if (pinInput) pinInput.value = "";
  confirmModal.classList.add("show");
}
function closeConfirmModal() {
  confirmModal.classList.remove("show");
  pendingAction = null;
}
async function handleConfirmAction() {
  if (!pendingAction) return;
  const { pc_id, action } = pendingAction;
  const pin = (pinInput?.value || "").trim();
  if (!pin) { alert("PIN wajib diisi."); return; }

  confirmOk.disabled = true;
  try{
    const res = await fetch(API_ACTION, {
      method:'POST',
      headers:{ 'Content-Type':'application/json' },
      body: JSON.stringify({ pc_id, action, pin })
    });
    if (!res.ok) {
      const msg = await res.text().catch(()=>null);
      throw new Error(msg || `HTTP ${res.status}`);
    }
    closeDrawer();
  }catch(e){
    alert(`Gagal mengirim perintah: ${e.message}`);
  }finally{
    confirmOk.disabled = false;
    closeConfirmModal();
  }
}

// ===== Drawer =====
function updateSpecBlock(pc){
  const specs = pc.specs || {};
  s_os.textContent = specs.os || '...';
  s_pc_name.textContent = specs.pc_name || '...';
  s_cpu.textContent = specs.cpu || '...';
  s_gpu.textContent = specs.gpu || '...';
  s_ram_total.textContent = specs.ram_total ? `${(specs.ram_total / 1024**3).toFixed(2)} GB` : '...';
  s_partitions.innerHTML = '';
  (specs.partitions || []).forEach(p => {
    const dev = (p.device || '').replace(':\\','');
    const used = ((p.used || 0) / 1024**3).toFixed(2);
    const tot  = ((p.total || 0) / 1024**3).toFixed(2);
    const pct  = p.percent ?? 0;
    s_partitions.innerHTML += `<div>Partisi ${dev}</div><strong>${used} GB dari ${tot} GB (${pct}%)</strong>`;
  });
}

function iconForExe(exe){
  exe = (exe || '').toLowerCase();
  if (exe.includes('chrome')) return 'fa-brands fa-chrome';
  if (exe.includes('edge')) return 'fa-brands fa-edge';
  if (exe.includes('firefox')) return 'fa-brands fa-firefox';
  if (exe.includes('code')) return 'fa-brands fa-windows';
  if (exe.includes('notepad')) return 'fa-regular fa-file-lines';
  if (exe.includes('word') || exe.includes('winword')) return 'fa-regular fa-file-word';
  if (exe.includes('excel')) return 'fa-regular fa-file-excel';
  if (exe.includes('powerpnt')) return 'fa-regular fa-file-powerpoint';
  if (exe.includes('acro')) return 'fa-regular fa-file-pdf';
  if (exe.includes('vlc')) return 'fa-solid fa-play';
  return 'fa-solid fa-window-maximize';
}
function renderApps(pc){
  const appsData = pc.apps || {};
  const list = Array.isArray(appsData.list) ? appsData.list : [];
  if (!appsContainer) return;

  appsContainer.innerHTML = '';
  if (!list.length){
    appsContainer.innerHTML = `<div class="muted">Tidak ada aplikasi relevan terdeteksi.</div>`;
  } else {
    list.forEach(a=>{
      const div = document.createElement('div');
      div.className = 'app-item';
      div.innerHTML = `
        <div class="app-icon"><i class="${iconForExe(a.exe)}"></i></div>
        <div class="app-meta">
          <div class="app-name">${a.name}</div>
          <div class="app-sub muted">${a.exe} · PID ${a.pid} · CPU ${Math.round(a.cpu||0)}%</div>
        </div>
      `;
      appsContainer.appendChild(div);
    });
  }
  const fg = appsData.foreground;
  if (fg && fg.exe){
    fgHint.innerHTML = `<i class="fa-solid fa-circle-dot"></i> Aplikasi aktif: <b>${fg.name}</b> (${fg.exe})`;
  } else {
    fgHint.textContent = '';
  }
}

function updateDrawerContent(pc){
  d_pcid.textContent = pc.pc_id;
  d_status.textContent = pc.status;
  d_uptime.textContent = formatUptime(pc.boot_time);
  const cpu = pc.cpu || 0, ram = pc.ram || 0;
  d_cpu_val.textContent = `${Math.round(cpu)}%`;
  d_cpu.style.width = `${cpu}%`; d_cpu.style.background = getColorForUsage(cpu);
  d_ram_val.textContent = `${Math.round(ram)}%`;
  d_ram.style.width = `${ram}%`; d_ram.style.background = getColorForUsage(ram);
  d_net_down_val.textContent = formatBytes(pc.net_down || 0);
  d_net_up_val.textContent = formatBytes(pc.net_up || 0);
  drawerTitle.textContent = `Detail ${pc.pc_id}`;

  if (specDrawer.classList.contains('show')) updateSpecBlock(pc);
  if (activityDrawer?.classList.contains('show')) renderApps(pc);
}
function openDrawer(pc){ activeDrawerPcId = pc.pc_id; updateDrawerContent(pc); drawer.classList.add("show"); specDrawer.classList.remove("show"); }
function closeDrawer(){ drawer.classList.remove("show"); activeDrawerPcId = null; activityDrawer?.classList.remove('show'); }

// ===== Render =====
function renderGrid(pageItems){
  grid.innerHTML = "";
  pageItems.forEach(item=>{
    const isDelay = item.status === "DELAY";
    const isOff = item.status === "OFF";

    const card = document.createElement("div");
    card.className = `pc-card ${isOff ? 'off' : ''} ${isDelay ? 'warn' : ''}`;

    const cpuTag = isOff
      ? `<span class="tag off">${Math.round(item.cpu || 0)}% CPU</span>`
      : `<span class="tag" style="background:${getColorForUsage(item.cpu || 0)}">${Math.round(item.cpu || 0)}% CPU</span>`;
    const ramTag = isOff
      ? `<span class="tag off">${Math.round(item.ram || 0)}% RAM</span>`
      : `<span class="tag" style="background:${getColorForUsage(item.ram || 0)}">${Math.round(item.ram || 0)}% RAM</span>`;
    const netTag = isOff
      ? `<span class="tag off full"><i class="fa-solid fa-arrow-down"></i> ${formatBytes(item.net_down || 0)}</span>`
      : `<span class="tag net full"><i class="fa-solid fa-arrow-down"></i> ${formatBytes(item.net_down || 0)}</span>`;

    card.innerHTML = `
      <div class="row">
        <div class="left">
          <div class="icon"><i class="fa-solid fa-desktop"></i></div>
          <div>
            <div class="title">${item.pc_id}</div>
            <div class="subtitle">${isOff ? "Tidak Aktif" : (isDelay ? "Delay" : "Aktif")}</div>
          </div>
        </div>
        <span class="tag ${isOff ? 'off' : ''}">${isOff ? "OFF" : item.status}</span>
      </div>
      <div class="tags">
        ${cpuTag}
        ${ramTag}
        ${netTag}
      </div>
    `;

    if (!isOff) {
      card.addEventListener("click", ()=> openDrawer(item));
    }
    grid.appendChild(card);
  });
}

function render(){
  let view = fullPcList.filter(p => matchesFilter(p) && matchesSearch(p));

  const pages = [];
  for (let i=0; i<view.length; i+=PAGE_SIZE) pages.push(view.slice(i, i+PAGE_SIZE));
  const totalPages = pages.length || 1;
  if (currentPage >= totalPages) currentPage = totalPages - 1;

  renderGrid(pages[currentPage] || []);

  paginationDots.innerHTML = "";
  for (let i=0;i<totalPages;i++){
    const dot = document.createElement("span");
    dot.className = "dot" + (i===currentPage ? " active" : "");
    dot.onclick = ()=>{ currentPage = i; render(); };
    paginationDots.appendChild(dot);
  }
  prevPageBtn.disabled = currentPage === 0;
  nextPageBtn.disabled = currentPage >= totalPages - 1;

  const active = fullPcList.filter(p => p.status !== 'OFF');
  onCount.textContent = active.length;
  offCount.textContent = Math.max(0, TOTAL_SLOTS - active.length);
  const totalDown = active.reduce((s,p)=> s + (p.net_down||0), 0);
  totalNetworkUsage.textContent = formatBytes(totalDown);
}

// ===== Data shaping =====
function createFullPcList(activePcs){
  const map = new Map(activePcs.map(pc => [pc.pc_id, pc]));
  const list = [];
  for (let i=1;i<=TOTAL_SLOTS;i++){
    const pc_id = `PC${String(i).padStart(2,'0')}`;
    list.push(map.get(pc_id) || { pc_id, status:"OFF", cpu:0, ram:0, net_down:0 });
  }
  return list;
}

// ===== Fetch loop =====
async function tick(){
  try{
    const controller = new AbortController();
    const t = setTimeout(()=>controller.abort(), FETCH_TIMEOUT_MS);
    const res = await fetch(API_STATUS, { signal: controller.signal });
    clearTimeout(t);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const activePcs = await res.json();
    fullPcList = createFullPcList(activePcs);
    setServerOnline(true);
    lastUpdate.textContent = new Date().toLocaleTimeString('id-ID');
    lastUpdate.classList.add('pulse');
    setTimeout(()=>lastUpdate.classList.remove('pulse'), 600);
    render();

    if (activeDrawerPcId){
      const cur = fullPcList.find(p=>p.pc_id===activeDrawerPcId);
      if (cur && cur.status!=='OFF') updateDrawerContent(cur);
      else closeDrawer();
    }
  }catch(e){
    setServerOnline(false);
  }
}

// ===== Aksi: Matikan semua =====
async function shutdownAllActive(){
  const targets = fullPcList.filter(p => p.status !== 'OFF').map(p => p.pc_id);
  if (targets.length === 0){
    alert("Tidak ada PC yang aktif.");
    return;
  }
  const pin = prompt(`Masukkan PIN untuk mematikan ${targets.length} PC:`);
  if (!pin) return;

  try{
    const jobs = targets.map(id =>
      fetch(API_ACTION, {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ pc_id:id, action:'shutdown', pin: pin.trim() })
      })
    );
    await Promise.allSettled(jobs);
    playAudioFile(AUDIO.pcAllOff); // bunyikan audio info
    alert("Perintah shutdown dikirim ke semua PC aktif.");
  }catch(e){
    alert("Sebagian perintah gagal terkirim. Coba ulangi.");
  }
}

/* ============================
   ========== AC PART ==========
   ============================ */

// Kirim aksi (tanpa PIN)
async function acActionAll(action, extra = {}){
  try{
    const payload = { action, temp: acState.temp, mode: acState.mode, swing: acState.swing, fan: acState.fan, ...extra };
    const r = await fetch(API_AC_ACTION_BULK, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
    if(!r.ok){ const t = await r.text().catch(()=>r.status); throw new Error(t); }
    acFetchStatus();
  }catch(err){ alert('Gagal kirim perintah: ' + err.message); }
}
async function acActionOne(ac_id, action, extra = {}){
  try{
    const payload = { ac_id, action, temp: acState.temp, mode: acState.mode, swing: acState.swing, fan: acState.fan, ...extra };
    const r = await fetch(API_AC_ACTION, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
    if(!r.ok){ const t = await r.text().catch(()=>r.status); throw new Error(t); }
    acFetchStatus();
  }catch(err){ alert('Gagal kirim perintah: ' + err.message); }
}
async function acFetchStatus(){
  try{
    const r = await fetch(API_AC_STATUS, {cache:'no-store'});
    if(!r.ok) throw new Error(r.status);
    const arr = await r.json();
    acState.devices = Array.isArray(arr) ? arr : [];
    const on = acState.devices.filter(d => (d.power||'').toUpperCase()==='ON').length;
    const total = acState.devices.length || 4;
    if (acChipText) acChipText.textContent = `AC: ${on}/${total} ON`;
    const firstOn = acState.devices.find(d => (d.power||'').toUpperCase()==='ON' && typeof d.temp === 'number');
    if (firstOn) acState.temp = firstOn.temp;
    renderAcDrawer();
  }catch(e){
    if (acChipText) acChipText.textContent = "AC: —";
  }
}
function renderAcDrawer(){
  if (!acDrawer) return;
  if (acTemp) acTemp.textContent = `${acState.temp}°C`;
  if (!acList) return;
  acList.innerHTML = '';
  const items = acState.devices.length ? acState.devices : [
    {ac_id:'AC01', power:'OFF', temp:24, mode:'cool'},
    {ac_id:'AC02', power:'OFF', temp:24, mode:'cool'},
    {ac_id:'AC03', power:'OFF', temp:24, mode:'cool'},
    {ac_id:'AC04', power:'OFF', temp:24, mode:'cool'},
  ];
  items.forEach(dev=>{
    const el = document.createElement('div');
    el.className = 'ac-item';
    el.innerHTML = `
      <div class="left">
        <div>
          <div class="name">${dev.ac_id}</div>
          <div class="meta">${(dev.power||'OFF').toUpperCase()} · ${dev.temp??'-'}°C · ${dev.mode??'-'}</div>
        </div>
      </div>
      <div class="actions">
        <button class="ghost" data-ac="${dev.ac_id}" data-act="on">ON</button>
        <button class="ghost" data-ac="${dev.ac_id}" data-act="off">OFF</button>
      </div>
    `;
    el.querySelectorAll('button[data-ac]').forEach(btn=>{
      btn.addEventListener('click', ()=>{
        const id = btn.getAttribute('data-ac');
        const act = btn.getAttribute('data-act');
        acActionOne(id, act);
      });
    });
    acList.appendChild(el);
  });
}

// Open/close AC drawer
acBtn?.addEventListener('click', ()=>{ acDrawer?.classList.add('show'); renderAcDrawer(); });
acClose?.addEventListener('click', ()=> acDrawer?.classList.remove('show'));
acDrawer?.addEventListener('click', (e)=>{ if (e.target===acDrawer) acDrawer.classList.remove('show'); });

// AC control buttons
tempUp?.addEventListener('click', ()=>{ acState.temp = Math.min(30, (acState.temp||24)+1); renderAcDrawer(); acActionAll('set'); });
tempDown?.addEventListener('click', ()=>{ acState.temp = Math.max(16, (acState.temp||24)-1); renderAcDrawer(); acActionAll('set'); });
swingToggle?.addEventListener('click', ()=>{ acState.swing = !acState.swing; acActionAll('set'); });
fanOn?.addEventListener('click', ()=>{ acState.fan = 'high'; acActionAll('set'); });
fanOff?.addEventListener('click', ()=>{ acState.fan = 'off'; acActionAll('set'); });
acAllOn?.addEventListener('click', ()=> acActionAll('on'));
acAllOff?.addEventListener('click', ()=> acActionAll('off'));

// ===== Aktivitas: open/close & render =====
activityBtn?.addEventListener('click', ()=>{
  activityDrawer?.classList.toggle('show');
  const cur = fullPcList.find(p=>p.pc_id===activeDrawerPcId);
  if (cur) renderApps(cur);
});

// ===== Init =====
function init(){
  // Swipe Touchscreen
  let touchStartX = 0;
  document.addEventListener('touchstart', (e) => { touchStartX = e.changedTouches[0].screenX; });
  document.addEventListener('touchend', (e) => {
    const diff = e.changedTouches[0].screenX - touchStartX;
    if (Math.abs(diff) > 50) {
      if (diff < 0 && !nextPageBtn.disabled) { currentPage++; render(); }
      if (diff > 0 && !prevPageBtn.disabled) { currentPage--; render(); }
    }
  });

  // filter chips
  document.querySelectorAll('.fchip').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      document.querySelectorAll('.fchip').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      filterStatus = btn.dataset.filter;
      currentPage = 0; render();
    });
  });
  const def = document.querySelector('.fchip[data-filter="ALL"]');
  if (def) def.classList.add('active');

  // search
  const search = document.getElementById('searchInput');
  if (search) search.addEventListener('input', (e)=>{ searchTerm = e.target.value; currentPage = 0; render(); });

  // paging
  prevPageBtn.addEventListener('click', ()=>{ if(currentPage>0){ currentPage--; render(); }});
  nextPageBtn.addEventListener('click', ()=>{ currentPage++; render(); });

  // REFRESH
  refreshBtn.addEventListener('click', ()=>{
    refreshBtn.disabled = true;
    refreshBtn.textContent = 'Merefresh...';
    window.location.reload();
  });

  // tombol matikan semua
  shutdownAllBtn.addEventListener('click', shutdownAllActive);

  // drawer PC
  drawerClose.addEventListener('click', closeDrawer);
  drawer.addEventListener('click', (e)=>{ if (e.target===drawer) closeDrawer(); });
  specBtn.addEventListener('click', ()=> specDrawer.classList.toggle('show'));

  // tombol aksi per-PC
  shutdownBtn.addEventListener('click', ()=>{ if(activeDrawerPcId) showConfirmModal(activeDrawerPcId, 'shutdown'); });
  restartBtn.addEventListener('click', ()=>{ if(activeDrawerPcId) showConfirmModal(activeDrawerPcId, 'restart'); });

  // modal konfirmasi
  confirmOk.addEventListener('click', handleConfirmAction);
  confirmCancel.addEventListener('click', closeConfirmModal);
  confirmModal.addEventListener('click', (e)=>{ if (e.target===confirmModal) closeConfirmModal(); });

  // hotkeys
  window.addEventListener('keydown',(e)=>{
    if (!e.ctrlKey && (e.key==='r' || e.key==='R')) { e.preventDefault(); tick(); }
    if (e.key==='ArrowLeft'){ if(currentPage>0){ currentPage--; render(); } }
    if (e.key==='ArrowRight'){ currentPage++; render(); }
  });

  // initial render & polling PC
  fullPcList = createFullPcList([]);
  render();
  tick();
  setInterval(tick, REFRESH_MS);

  // ==== AC tweaks UI ====
  if (acChipText) acChipText.style.color = '#fff';
  try { const pinRow = acPinInput?.closest('div'); if (pinRow) pinRow.style.display = 'none'; } catch (_) {}

  // polling AC (aman walau endpoint belum ada)
  acFetchStatus();
  setInterval(acFetchStatus, 5000);
}
init();
