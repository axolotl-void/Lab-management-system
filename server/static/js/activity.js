;(function(App){
  const D=App.dom;
  function iconForExe(exe){
    exe=(exe||'').toLowerCase();
    if (exe.includes('chrome')) return 'fa-brands fa-chrome';
    if (exe.includes('edge')) return 'fa-brands fa-edge';
    if (exe.includes('firefox')) return 'fa-brands fa-firefox';
    if (exe.includes('code')) return 'fa-brands fa-windows';
    if (exe.includes('notepad')) return 'fa-regular fa-file-lines';
    if (exe.includes('word')||exe.includes('winword')) return 'fa-regular fa-file-word';
    if (exe.includes('excel')) return 'fa-regular fa-file-excel';
    if (exe.includes('powerpnt')) return 'fa-regular fa-file-powerpoint';
    if (exe.includes('acro')) return 'fa-regular fa-file-pdf';
    if (exe.includes('vlc')) return 'fa-solid fa-play';
    return 'fa-solid fa-window-maximize';
  }
  function render(pc){
    const data=pc.apps||{}, list=Array.isArray(data.list)?data.list:[];
    const wrap=D.appsContainer; if(!wrap) return;
    wrap.innerHTML='';
    if(!list.length){
      wrap.innerHTML = `<div class="muted">Tidak ada aplikasi relevan terdeteksi.</div>`;
    }else{
      list.forEach(a=>{
        const div=document.createElement('div'); div.className='app-item';
        div.innerHTML = `
          <div class="app-icon"><i class="${iconForExe(a.exe)}"></i></div>
          <div class="app-meta">
            <div class="app-name">${a.name}</div>
            <div class="app-sub muted">${a.exe} · PID ${a.pid} · CPU ${Math.round(a.cpu||0)}%</div>
          </div>`;
        wrap.appendChild(div);
      });
    }
    const fg=data.foreground;
    D.fgHint.innerHTML = fg && fg.exe ? `<i class="fa-solid fa-circle-dot"></i> Aplikasi aktif: <b>${fg.name}</b> (${fg.exe})` : '';
  }
  function isOpen(){ return D.activityDrawer?.classList.contains('show'); }
  function hide(){ D.activityDrawer?.classList.remove('show'); }
  function bind(){
    D.activityBtn?.addEventListener('click', ()=>{
      D.activityDrawer?.classList.toggle('show');
      const cur=App.store.fullPcList.find(p=>p.pc_id===App.store.activeDrawerPcId);
      if(cur) render(cur);
    });
  }
  App.activity = { render, isOpen, hide, bind };
})(window.App = window.App || {});
