;(function(App){
  const {d, drawer, specDrawer} = App.dom;
  const S = App.store, U = App.utils;

  function updateSpecBlock(pc){
    const s = pc.specs || {};
    d.s_os.textContent = s.os || '...';
    d.s_pc_name.textContent = s.pc_name || '...';
    d.s_cpu.textContent = s.cpu || '...';
    d.s_gpu.textContent = s.gpu || '...';
    d.s_ram_total.textContent = s.ram_total ? `${(s.ram_total/1024**3).toFixed(2)} GB` : '...';
    d.s_partitions.innerHTML = '';
    (s.partitions||[]).forEach(p=>{
      const dev=(p.device||'').replace(':\\',''); const used=((p.used||0)/1024**3).toFixed(2); const tot=((p.total||0)/1024**3).toFixed(2); const pct=p.percent??0;
      d.s_partitions.innerHTML += `<div>Partisi ${dev}</div><strong>${used} GB dari ${tot} GB (${pct}%)</strong>`;
    });
  }

  function update(pc){
    d.pcid.textContent = pc.pc_id;
    d.status.textContent = pc.status;
    d.uptime.textContent = U.formatUptime(pc.boot_time);
    const cpu=pc.cpu||0, ram=pc.ram||0;
    d.cpuVal.textContent = `${Math.round(cpu)}%`;
    d.cpuBar.style.width = `${cpu}%`; d.cpuBar.style.background = U.colorUsage(cpu);
    d.ramVal.textContent = `${Math.round(ram)}%`;
    d.ramBar.style.width = `${ram}%`; d.ramBar.style.background = U.colorUsage(ram);
    d.netDown.textContent = U.formatBytes(pc.net_down||0);
    d.netUp.textContent = U.formatBytes(pc.net_up||0);
    d.title.textContent = `Detail ${pc.pc_id}`;

    if (specDrawer.classList.contains('show')) updateSpecBlock(pc);
    if (App.activity?.isOpen()) App.activity.render(pc);
  }

  function open(pc){ S.activeDrawerPcId = pc.pc_id; update(pc); drawer.classList.add('show'); specDrawer.classList.remove('show'); }
  function close(){ drawer.classList.remove('show'); S.activeDrawerPcId = null; App.activity?.hide(); }

  App.drawer = { update, open, close, updateSpecBlock };
})(window.App = window.App || {});
