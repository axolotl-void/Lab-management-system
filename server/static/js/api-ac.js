;(function(App){
  const { API_AC_STATUS, API_AC_ACTION } = App.cfg;
  const D = App.dom, S = App.store;

  async function postCmd(payload){
    const r = await fetch(API_AC_ACTION, {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify(payload)
    });
    if(!r.ok){
      const t = await r.text().catch(()=>String(r.status));
      throw new Error(t);
    }
    return r.json();
  }

  async function actionAll(kind){
    // kind: 'on' | 'off' | 'set' | 'temp_up' | 'temp_down' | 'swing_toggle' | 'fan_on' | 'fan_off'
    const map = {
      on:         { cmd: 'power_on_all' },
      off:        { cmd: 'power_off_all' },
      set:        { cmd: 'set_temp', temp: S.acState.temp },
      temp_up:    { cmd: 'temp_up' },
      temp_down:  { cmd: 'temp_down' },
      swing_toggle:{ cmd: 'swing_toggle' },
      fan_on:     { cmd: 'fan_on' },
      fan_off:    { cmd: 'fan_off' },
    };
    const payload = map[kind];
    if(!payload) throw new Error('Aksi AC global tidak dikenal');
    await postCmd(payload);
    await fetchStatus();
  }

  async function actionOne(unitId, kind){
    // kind: 'on' | 'off'
    const map = {
      on:  { cmd:'power_on',  unit: unitId },
      off: { cmd:'power_off', unit: unitId },
    };
    const payload = map[kind];
    if(!payload) throw new Error('Aksi AC unit tidak dikenal');
    await postCmd(payload);
    await fetchStatus();
  }

  async function fetchStatus(){
    try{
      const r = await fetch(API_AC_STATUS, { cache:'no-store' });
      if(!r.ok) throw new Error(String(r.status));
      const s = await r.json();

      // Normalisasi ke state front-end
      S.acState.temp  = typeof s.setpoint==='number' ? s.setpoint : (S.acState.temp||24);
      S.acState.swing = !!s.swing;
      S.acState.fan   = s.fan || 'auto';
      const units = Array.isArray(s.units) ? s.units : [];
      // backend: {id, power, temp, mode}
      S.acState.devices = units.map(u => ({
        ac_id: u.id, power: (u.power||'OFF').toUpperCase(), temp: u.temp, mode: u.mode
      }));

      // Chip summary
      const on = S.acState.devices.filter(d => d.power === 'ON').length;
      const total = S.acState.devices.length || 4;
      if (D.acChipText) D.acChipText.textContent = `AC: ${on}/${total} ON`;

      renderDrawer();
    }catch(e){
      if (D.acChipText) D.acChipText.textContent = 'AC: —';
    }
  }

  function renderDrawer(){
    if (!D.acDrawer) return;

    if (D.acTemp) D.acTemp.textContent = `${S.acState.temp ?? 24}°C`;

    if (!D.acList) return;
    D.acList.innerHTML = '';

    const items = S.acState.devices.length ? S.acState.devices : [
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
            <div class="meta">${(dev.power||'OFF')} · ${dev.temp ?? '-'}°C · ${dev.mode ?? '-'}</div>
          </div>
        </div>
        <div class="actions">
          <button class="ghost" data-ac="${dev.ac_id}" data-act="on">ON</button>
          <button class="ghost" data-ac="${dev.ac_id}" data-act="off">OFF</button>
        </div>
      `;
      el.querySelectorAll('button[data-ac]').forEach(btn=>{
        btn.addEventListener('click', ()=> actionOne(btn.getAttribute('data-ac'), btn.getAttribute('data-act')));
      });
      D.acList.appendChild(el);
    });
  }

  App.ac = {
    fetchStatus, actionAll, actionOne, renderDrawer,
    bindUI(){
      D.acBtn?.addEventListener('click', ()=>{ D.acDrawer?.classList.add('show'); renderDrawer(); });
      D.acClose?.addEventListener('click', ()=> D.acDrawer?.classList.remove('show'));
      D.acDrawer?.addEventListener('click', e=>{ if(e.target===D.acDrawer) D.acDrawer.classList.remove('show'); });

      D.tempUp?.addEventListener('click',   async ()=>{ S.acState.temp = Math.min(30, (S.acState.temp||24)+1); renderDrawer(); await actionAll('set'); });
      D.tempDown?.addEventListener('click', async ()=>{ S.acState.temp = Math.max(16, (S.acState.temp||24)-1); renderDrawer(); await actionAll('set'); });
      D.swingToggle?.addEventListener('click', async ()=>{ await actionAll('swing_toggle'); });
      D.fanOn?.addEventListener('click', async ()=>{ await actionAll('fan_on'); });
      D.fanOff?.addEventListener('click', async ()=>{ await actionAll('fan_off'); });
      D.acAllOn?.addEventListener('click', async ()=>{ await actionAll('on'); });
      D.acAllOff?.addEventListener('click', async ()=>{ await actionAll('off'); });

      // kosmetik kecil
      if (D.acChipText) D.acChipText.style.color = '#fff';
      try{ const pinRow = D.acPinInput?.closest('div'); if(pinRow) pinRow.style.display='none'; }catch(_){}
    }
  };
})(window.App = window.App || {});
