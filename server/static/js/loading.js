// static/js/loading.js
// Preloader smooth + fade-out + callback ke animasi grid

(function () {

  const MIN_TIME = 2500; // preloader minimal tampil 2.5 detik
  let startTime = Date.now();
  let alreadyHidden = false;

  // --------------------------------------
  // Fungsi untuk menyembunyikan preloader
  // --------------------------------------
  function hidePreloader() {
    if (alreadyHidden) return;
    alreadyHidden = true;

    const pre = document.getElementById("preloader");
    if (!pre) return;

    // Tambahkan animasi fade-out (CSS)
    pre.classList.add("hide");

    // Balikin scroll setelah fade-out selesai
    setTimeout(() => {
      document.body.style.overflow = "auto";
    }, 650);

    // Callback — dipakai App.grid.playIntro()
    if (window.onPreloaderFinished) {
      try { window.onPreloaderFinished(); } catch (e) { console.error(e); }
    }
  }

  // --------------------------------------
  // Eksekusi saat DOM siap
  // --------------------------------------
  document.addEventListener("DOMContentLoaded", () => {
    const pre = document.getElementById("preloader");
    if (!pre) return;

    // Disable scroll saat loading
    document.body.style.overflow = "hidden";

    // Hitung waktu loading minimal
    const elapsed = Date.now() - startTime;
    const delay = Math.max(0, MIN_TIME - elapsed);

    setTimeout(hidePreloader, delay);
  });

  // --------------------------------------
  // Fallback: kalau halaman macet atau error,
  // tetap tutup preloader setelah 6 detik
  // --------------------------------------
  setTimeout(hidePreloader, 6000);

})();
