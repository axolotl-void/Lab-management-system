;(function(App){
  const S = App.store, D = App.dom, C = App.cfg;

  function showConfirm(pc_id, action){
    S.pendingAction = { pc_id, action };
    const verb = action==='shutdown'?'Matikan':'Restart';
    const text = action==='shutdown'?'mematikan':'me-restart';
    D.confirmTitle.textContent = `Konfirmasi ${verb}`;
    D.confirmText.innerHTML = `Apakah Anda yakin ingin <strong>${text}</strong> PC <strong>${pc_id}</strong>?`;
    D.confirmOk.className = `action-btn ${action}`;
    if (D.pinInput) D.pinInput.value = '';
    D.confirmModal.classList.add('show');
  }
  function closeConfirm(){ D.confirmModal.classList.remove('show'); S.pendingAction=null; }

  async function doConfirm(){
    const p = S.pendingAction; if(!p) return;
    const pin = (D.pinInput?.value||'').trim(); if(!pin){ alert('PIN wajib diisi.'); return; }
    D.confirmOk.disabled = true;
    try{
      const r = await fetch(C.API_ACTION, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...p, pin})});
      if(!r.ok){ throw new Error((await r.text().catch(()=>'')) || `HTTP ${r.status}`); }
      App.drawer.close();
    }catch(e){ alert(`Gagal mengirim perintah: ${e.message}`); }
    finally{ D.confirmOk.disabled=false; closeConfirm(); }
  }

  async function shutdownAll(){
    const targets = S.fullPcList.filter(p=>p.status!=='OFF').map(p=>p.pc_id);
    if(!targets.length){ alert('Tidak ada PC yang aktif.'); return; }
    const pin = prompt(`Masukkan PIN untuk mematikan ${targets.length} PC:`); if(!pin) return;
    try{
      await Promise.allSettled(targets.map(id =>
        fetch(C.API_ACTION, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({pc_id:id, action:'shutdown', pin:pin.trim()})})
      ));
      App.audio.playAllOff();
      alert('Perintah shutdown dikirim ke semua PC aktif.');
    }catch{ alert('Sebagian perintah gagal terkirim. Coba ulangi.'); }
  }

  App.actions = { showConfirm, closeConfirm, doConfirm, shutdownAll };
})(window.App = window.App || {});
