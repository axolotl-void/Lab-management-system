;(function(App){
  const C=App.cfg, D=App.dom, S=App.store, U=App.utils;

  async function tick(){
    try{
      const controller = new AbortController();
      const t = setTimeout(()=>controller.abort(), C.FETCH_TIMEOUT_MS);
      const res = await fetch(C.API_STATUS, { signal: controller.signal });
      clearTimeout(t);
      if(!res.ok) throw new Error(`HTTP ${res.status}`);
      const activePcs = await res.json();
      S.fullPcList = App.grid.createFullPcList(activePcs);
      U.setServerOnline(true);
      D.lastUpdate.textContent = new Date().toLocaleTimeString('id-ID');
      D.lastUpdate.classList.add('pulse'); setTimeout(()=>D.lastUpdate.classList.remove('pulse'), 600);
      App.grid.render();

      if(S.activeDrawerPcId){
        const cur = S.fullPcList.find(p=>p.pc_id===S.activeDrawerPcId);
        if(cur && cur.status!=='OFF') App.drawer.update(cur); else App.drawer.close();
      }
    }catch{
      U.setServerOnline(false);
    }
  }

  function start(){ tick(); setInterval(tick, C.REFRESH_MS); }
  App.polling = { start, tick };
})(window.App = window.App || {});
