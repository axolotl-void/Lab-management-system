;(function () {
  // Ambil elemen2 di HTML
  const shareBtn       = document.getElementById('shareBtn');
  const shareDrawer    = document.getElementById('shareDrawer');
  const shareClose     = document.getElementById('shareClose');
  const srcSelect      = document.getElementById('shareSourceSelect');
  const targetWrap     = document.getElementById('shareTargets');
  const shareStartBtn  = document.getElementById('shareStart');
  const shareStopBtn   = document.getElementById('shareStop');

  // API_BASE ambil dari App.cfg kalau ada, kalau nggak ya origin sekarang
  const API_BASE =
    (window.App && App.cfg && App.cfg.API_BASE) || window.location.origin;

  // -------- Helper buka/tutup drawer --------
  function openDrawer() {
    if (!shareDrawer) return;
    shareDrawer.classList.add('show');
  }

  function closeDrawer() {
    if (!shareDrawer) return;
    shareDrawer.classList.remove('show');
  }

  // -------- Ambil list PC dari store / fallback --------
  function getPcList() {
    // Kalau App.store.fullPcList sudah diisi sama polling.js
    if (
      window.App &&
      App.store &&
      Array.isArray(App.store.fullPcList) &&
      App.store.fullPcList.length
    ) {
      return App.store.fullPcList
        .map((p) => p.pc_id || p.id)
        .filter(Boolean)
        .sort();
    }

    // fallback: generate PC01..PC40
    const list = [];
    for (let i = 1; i <= 40; i++) {
      list.push('PC' + String(i).padStart(2, '0'));
    }
    return list;
  }

  // -------- Render dropdown & checkbox target --------
  function renderOptions() {
    if (!srcSelect || !targetWrap) return;

    const pcs = getPcList();

    // Dropdown sumber
    srcSelect.innerHTML = '<option value="">-- Pilih PC Sumber --</option>';
    pcs.forEach((id) => {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = id;
      srcSelect.appendChild(opt);
    });

    // Checkbox target
    targetWrap.innerHTML = '';
    pcs.forEach((id) => {
      const label = document.createElement('label');
      label.className = 'share-target-item';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = id;
      cb.name = 'targetPc';
      const span = document.createElement('span');
      span.textContent = id;

      label.appendChild(cb);
      label.appendChild(span);
      targetWrap.appendChild(label);
    });
  }

  // -------- Mulai share --------
  async function handleStartShare() {
    if (!srcSelect || !targetWrap || !shareBtn) return;

    const source = srcSelect.value.trim();
    if (!source) {
      alert('Pilih dulu PC sumber (PC dosen).');
      return;
    }

    const targets = Array.from(
      targetWrap.querySelectorAll('input[name="targetPc"]:checked')
    )
      .map((el) => el.value)
      .filter((v) => v && v !== source);

    try {
      if (shareStartBtn) shareStartBtn.disabled = true;

      const res = await fetch(`${API_BASE}/api/screen/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_pc: source,
          target_pcs: targets,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.ok) {
        alert(data.error || `Gagal mulai share (HTTP ${res.status})`);
        return;
      }

      // Ubah label tombol di topbar biar ketahuan
      shareBtn.textContent = `Berbagi: ${source}`;
      alert(
        `Berbagi layar dari ${source} ke ${targets.length} PC.\n` +
          `PC tujuan: ${targets.join(', ') || '-'}`
      );

      closeDrawer();
    } catch (err) {
      console.error('[share] start error:', err);
      alert('Gagal konek ke server, cek WiFi / server.py.');
    } finally {
      if (shareStartBtn) shareStartBtn.disabled = false;
    }
  }

  // -------- Stop share --------
  async function handleStopShare() {
    if (!shareBtn) return;

    try {
      if (shareStopBtn) shareStopBtn.disabled = true;

      const res = await fetch(`${API_BASE}/api/screen/share/stop`, {
        method: 'POST',
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        alert(data.error || `Gagal stop share (HTTP ${res.status})`);
        return;
      }

      shareBtn.textContent = 'Berbagi Layar';
      alert('Berbagi layar dihentikan.');
      closeDrawer();
    } catch (err) {
      console.error('[share] stop error:', err);
      alert('Gagal konek ke server saat stop share.');
    } finally {
      if (shareStopBtn) shareStopBtn.disabled = false;
    }
  }

  // -------- Binding event --------
  if (shareBtn) {
    shareBtn.addEventListener('click', () => {
      renderOptions();
      openDrawer();
    });
  }

  if (shareClose) {
    shareClose.addEventListener('click', closeDrawer);
  }

  if (shareDrawer) {
    shareDrawer.addEventListener('click', (e) => {
      if (e.target === shareDrawer) closeDrawer();
    });
  }

  if (shareStartBtn) {
    shareStartBtn.addEventListener('click', handleStartShare);
  }

  if (shareStopBtn) {
    shareStopBtn.addEventListener('click', handleStopShare);
  }
})();
