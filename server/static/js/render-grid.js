;(function (App) {
  const D = App.dom,
        S = App.store,
        U = App.utils,
        C = App.cfg;

  // Animasi cuma dijalankan sekali
  let introDone = false;

  // ===== mapping arah animasi berdasar nomor PC =====
  function getIntroClass(pcId) {
    const n = parseInt(String(pcId).replace(/[^0-9]/g, ''), 10) || 0;

    const left  = [1, 2, 6, 7, 11, 12, 16, 17];
    const right = [4, 5, 9, 10, 14, 15, 19, 20];
    const up    = [3, 8, 13, 18];

    if (left.includes(n))  return 'intro-left';
    if (right.includes(n)) return 'intro-right';
    if (up.includes(n))    return 'intro-up';

    return 'intro-up';
  }

  // ===== render grid satu halaman =====
  function renderGrid(items) {
    D.grid.innerHTML = '';

    // Hanya render intro di render pertama
    const doIntro = !introDone;

    items.forEach((item, idx) => {
      const isDelay = item.status === 'DELAY';
      const isOff   = item.status === 'OFF';

      const card = document.createElement('div');
      card.className = `pc-card ${isOff ? 'off' : ''} ${isDelay ? 'warn' : ''}`;

      const cpuTag =
        `<span class="tag ${isOff ? 'off' : ''}" style="${isOff ? '' : `background:${U.colorUsage(item.cpu || 0)}`}">` +
        `${Math.round(item.cpu || 0)}% CPU</span>`;

      const ramTag =
        `<span class="tag ${isOff ? 'off' : ''}" style="${isOff ? '' : `background:${U.colorUsage(item.ram || 0)}`}">` +
        `${Math.round(item.ram || 0)}% RAM</span>`;

      const netTag =
        `<span class="tag ${isOff ? 'off' : 'net'} full">` +
        `<i class="fa-solid fa-arrow-down"></i> ${U.formatBytes(item.net_down || 0)}</span>`;

      card.innerHTML = `
        <div class="row">
          <div class="left">
            <div class="icon"><i class="fa-solid fa-desktop"></i></div>
            <div>
              <div class="title">${item.pc_id}</div>
              <div class="subtitle">${isOff ? 'Tidak Aktif' : (isDelay ? 'Delay' : 'Aktif')}</div>
            </div>
          </div>
          <span class="tag ${isOff ? 'off' : ''}">${isOff ? 'OFF' : item.status}</span>
        </div>
        <div class="tags">${cpuTag}${ramTag}${netTag}</div>
      `;

      if (!isOff) {
        card.addEventListener('click', () => App.drawer.open(item));
      }

      // 🔥 Kasih animasi morph hanya sekali, di render pertama
      if (doIntro) {
        const titleEl = card.querySelector('.title');
        const pcId = titleEl ? titleEl.textContent.trim() : item.pc_id;
        const introClass = getIntroClass(pcId);

        card.classList.add(introClass);
        card.style.animationDelay = (idx * 0.06) + 's'; // stagger dikit biar kayak bubble
      }

      D.grid.appendChild(card);
    });

    // Setelah grid pertama kali dirender, tandai animasi sudah pernah jalan
    if (doIntro) {
      // kasih buffer dikit biar semua animasi selesai dulu
      setTimeout(() => { introDone = true; }, 1200);
    }
  }

  // ===== buat list PC lengkap PC01..PC40 =====
  function createFullPcList(activePcs) {
    const map = new Map(activePcs.map(pc => [pc.pc_id, pc]));
    const list = [];
    for (let i = 1; i <= C.TOTAL_SLOTS; i++) {
      const pc_id = `PC${String(i).padStart(2, '0')}`;
      list.push(
        map.get(pc_id) || { pc_id, status: 'OFF', cpu: 0, ram: 0, net_down: 0 }
      );
    }
    return list;
  }

  // ===== render utama (dipanggil polling) =====
  function render() {
    let view = S.fullPcList.filter(
      p => U.matchesFilter(p, S.filterStatus) && U.matchesSearch(p, S.searchTerm)
    );

    const pages = [];
    for (let i = 0; i < view.length; i += C.PAGE_SIZE) {
      pages.push(view.slice(i, i + C.PAGE_SIZE));
    }
    const totalPages = pages.length || 1;
    if (S.currentPage >= totalPages) S.currentPage = totalPages - 1;

    const currentItems = pages[S.currentPage] || [];
    renderGrid(currentItems);

    // pagination dots
    D.paginationDots.innerHTML = '';
    for (let i = 0; i < totalPages; i++) {
      const dot = document.createElement('span');
      dot.className = 'dot' + (i === S.currentPage ? ' active' : '');
      dot.onclick = () => {
        S.currentPage = i;
        render();
      };
      D.paginationDots.appendChild(dot);
    }

    D.prevPageBtn.disabled = S.currentPage === 0;
    D.nextPageBtn.disabled = S.currentPage >= totalPages - 1;

    const active = S.fullPcList.filter(p => p.status !== 'OFF');
    D.onCount.textContent = active.length;
    D.offCount.textContent = Math.max(0, C.TOTAL_SLOTS - active.length);

    const totalDown = active.reduce((s, p) => s + (p.net_down || 0), 0);
    D.totalNetworkUsage.textContent = U.formatBytes(totalDown);
  }

  App.grid = { render, renderGrid, createFullPcList };
})(window.App = window.App || {});
