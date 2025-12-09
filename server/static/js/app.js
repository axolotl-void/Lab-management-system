;(function (App) {
  const D = App.dom,
    S = App.store,
    C = App.cfg;

  function init() {
    // ===== Swipe pagination (mobile) =====
    let x0 = 0;
    document.addEventListener("touchstart", (e) => {
      x0 = e.changedTouches[0].screenX;
    });
    document.addEventListener("touchend", (e) => {
      const diff = e.changedTouches[0].screenX - x0;
      if (Math.abs(diff) > 50) {
        if (diff < 0 && !D.nextPageBtn.disabled) {
          S.currentPage++;
          App.grid.render();
        }
        if (diff > 0 && !D.prevPageBtn.disabled) {
          S.currentPage--;
          App.grid.render();
        }
      }
    });

    // ===== Filter chips (Semua / ON / Delay / OFF) =====
    document.querySelectorAll(".fchip").forEach((btn) => {
      btn.addEventListener("click", () => {
        document
          .querySelectorAll(".fchip")
          .forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        S.filterStatus = btn.dataset.filter;
        S.currentPage = 0;
        App.grid.render();
      });
    });
    document
      .querySelector('.fchip[data-filter="ALL"]')
      ?.classList.add("active");

    // ===== Search PC =====
    document
      .getElementById("searchInput")
      ?.addEventListener("input", (e) => {
        S.searchTerm = e.target.value;
        S.currentPage = 0;
        App.grid.render();
      });

    // ===== Paging button =====
    D.prevPageBtn.addEventListener("click", () => {
      if (S.currentPage > 0) {
        S.currentPage--;
        App.grid.render();
      }
    });
    D.nextPageBtn.addEventListener("click", () => {
      S.currentPage++;
      App.grid.render();
    });

    // ===== Refresh dashboard =====
    D.refreshBtn.addEventListener("click", () => {
      D.refreshBtn.disabled = true;
      D.refreshBtn.textContent = "Merefresh...";
      window.location.reload();
    });

    // ===== Matikan semua PC =====
    D.shutdownAllBtn.addEventListener("click", App.actions.shutdownAll);

    // ===== Drawer detail PC =====
    D.drawerClose.addEventListener("click", App.drawer.close);
    D.drawer.addEventListener("click", (e) => {
      if (e.target === D.drawer) App.drawer.close();
    });
    D.specBtn.addEventListener("click", () =>
      D.specDrawer.classList.toggle("show")
    );

    // ===== Tombol per-PC (shutdown / restart) =====
    D.shutdownBtn.addEventListener("click", () => {
      if (S.activeDrawerPcId)
        App.actions.showConfirm(S.activeDrawerPcId, "shutdown");
    });
    D.restartBtn.addEventListener("click", () => {
      if (S.activeDrawerPcId)
        App.actions.showConfirm(S.activeDrawerPcId, "restart");
    });

    // ===== Modal konfirmasi PIN =====
    D.confirmOk.addEventListener("click", App.actions.doConfirm);
    D.confirmCancel.addEventListener("click", App.actions.closeConfirm);
    D.confirmModal.addEventListener("click", (e) => {
      if (e.target === D.confirmModal) App.actions.closeConfirm();
    });

    // ===== Hotkeys =====
    window.addEventListener("keydown", (e) => {
      if (!e.ctrlKey && (e.key === "r" || e.key === "R")) {
        e.preventDefault();
        App.polling.tick();
      }
      if (e.key === "ArrowLeft") {
        if (S.currentPage > 0) {
          S.currentPage--;
          App.grid.render();
        }
      }
      if (e.key === "ArrowRight") {
        S.currentPage++;
        App.grid.render();
      }
    });

    // ===== Initial state grid =====
    S.fullPcList = App.grid.createFullPcList([]);
    App.grid.render();

    // ===== AC control =====
    App.ac.bindUI();
    App.ac.fetchStatus();
    setInterval(App.ac.fetchStatus, 5000);

    // ===== Aktivitas aplikasi di PC =====
    App.activity.bind();

    // ===== Polling status PC =====
    App.polling.start();

    // ======= Fitur BERBAGI LAYAR (pakai drawer) =======
    initShareUI();
  }

  // ================= SHARE LAYAR =================
  function initShareUI() {
    const shareBtn = document.getElementById("shareBtn");
    const shareDrawer = document.getElementById("shareDrawer");
    if (!shareBtn || !shareDrawer) return; // kalau HTML lama, skip

    const shareClose = document.getElementById("shareClose");
    const sourceSelect = document.getElementById("shareSourceSelect");
    const targetsContainer = document.getElementById("shareTargets");
    const shareStartBtn = document.getElementById("shareStart");
    const shareStopBtn = document.getElementById("shareStop");

    function openDrawer() {
      shareDrawer.classList.add("show"); // sama kayak drawer lain
      loadPcList();
      refreshShareState();
    }

    function closeDrawer() {
      shareDrawer.classList.remove("show");
    }

    shareBtn.addEventListener("click", openDrawer);
    shareClose.addEventListener("click", closeDrawer);
    shareDrawer.addEventListener("click", (e) => {
      if (e.target === shareDrawer) closeDrawer();
    });

    // ----- Ambil daftar PC -----
    async function loadPcList() {
      if (!sourceSelect || !targetsContainer) return;

      sourceSelect.innerHTML = "";
      targetsContainer.innerHTML =
        "<span class='muted'>Memuat daftar PC...</span>";

      try {
        const res = await fetch(`${C.API_BASE}/api/status`);
        if (!res.ok) throw new Error("HTTP " + res.status);
        const pcs = await res.json();

        pcs.sort((a, b) => a.pc_id.localeCompare(b.pc_id));

        // sumber
        for (const pc of pcs) {
          const opt = document.createElement("option");
          opt.value = pc.pc_id;
          opt.textContent = `${pc.pc_id} (${pc.status})`;
          sourceSelect.appendChild(opt);
        }

        // target
        targetsContainer.innerHTML = "";
        for (const pc of pcs) {
          const wrap = document.createElement("label");
          wrap.style.display = "inline-flex";
          wrap.style.alignItems = "center";
          wrap.style.gap = "6px";
          wrap.style.margin = "4px 8px 4px 0";

          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.value = pc.pc_id;
          cb.className = "share-target-cb";

          const span = document.createElement("span");
          span.textContent = pc.pc_id;

          wrap.appendChild(cb);
          wrap.appendChild(span);
          targetsContainer.appendChild(wrap);
        }
      } catch (e) {
        console.error("[share] gagal load PC:", e);
        targetsContainer.innerHTML =
          "<span class='muted'>Gagal memuat daftar PC</span>";
      }
    }

    // ----- Baca state share dari server -----
    async function refreshShareState() {
      try {
        const res = await fetch(`${C.API_BASE}/api/screen/status`);
        if (!res.ok) return;
        const data = await res.json();
        const src = data.pc_id || null;

        // label tombol di topbar
        if (src) {
          shareBtn.textContent = `Berbagi: ${src}`;
        } else {
          shareBtn.textContent = "Berbagi Layar";
        }

        // nggak ada info target di backend, jadi cuma sinkron sumber
        if (src && sourceSelect && sourceSelect.options.length > 0) {
          sourceSelect.value = src;
        }
      } catch (e) {
        console.warn("[share] gagal cek state:", e);
      }
    }

    // ----- Mulai berbagi -----
    shareStartBtn.addEventListener("click", async () => {
      const source = sourceSelect.value;
      if (!source) {
        alert("Pilih PC sumber dulu (mis. PC01).");
        return;
      }

      // kita kirim juga daftar target kalau mau dipakai backend nanti,
      // tapi server kamu minimal butuh pc_id (kompat lama).
      const targets = [];
      const cbs = targetsContainer.querySelectorAll(".share-target-cb");
      cbs.forEach((cb) => {
        if (cb.checked) targets.push(cb.value);
      });

      try {
        const res = await fetch(`${C.API_BASE}/api/screen/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pc_id: source, targets }),
        });
        const txt = await res.text();
        let ok = res.ok;
        let data = null;
        try {
          data = JSON.parse(txt);
        } catch (_) {}

        if (!ok) {
          alert("Gagal mulai share: " + txt);
          return;
        }

        shareBtn.textContent = `Berbagi: ${source}`;
        closeDrawer();
      } catch (e) {
        console.error(e);
        alert("Gagal menghubungi server share.");
      }
    });

    // ----- Hentikan berbagi -----
    shareStopBtn.addEventListener("click", async () => {
      try {
        const res = await fetch(`${C.API_BASE}/api/screen/stop`, {
          method: "POST",
        });
        if (!res.ok) {
          const t = await res.text();
          alert("Gagal menghentikan share: " + t);
          return;
        }
        shareBtn.textContent = "Berbagi Layar";
        await refreshShareState();
      } catch (e) {
        console.error(e);
        alert("Gagal menghentikan share.");
      }
    });

    // auto cek state share
    setInterval(refreshShareState, 4000);
    refreshShareState();
  }

  document.addEventListener("DOMContentLoaded", init);
})(window.App = window.App || {});
