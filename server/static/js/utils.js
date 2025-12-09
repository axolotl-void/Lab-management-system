;(function (App) {
  const U = {};
  U.formatBytes = (bytes, decimals=1)=>{
    if (!bytes) return '0 B/s';
    const k=1024, dm=decimals<0?0:decimals, sizes=['B/s','KB/s','MB/s','GB/s','TB/s'];
    const i=Math.floor(Math.log(bytes)/Math.log(k));
    return parseFloat((bytes/Math.pow(k,i)).toFixed(dm))+' '+sizes[i];
  };
  U.formatUptime = (bootTime)=>{
    if (!bootTime) return '—';
    const now=Date.now()/1000, s=now-bootTime;
    if (s<60) return 'kurang dari semenit';
    const d=Math.floor(s/86400), h=Math.floor((s%86400)/3600), m=Math.floor((s%3600)/60);
    const parts=[]; if(d)parts.push(`${d} hari`); if(h)parts.push(`${h} jam`); if(m)parts.push(`${m} menit`);
    return parts.join(', ');
  };
  U.colorUsage = (p)=> p>65 ? '#e74c3c' : p>30 ? '#f1c40f' : '#2ecc71';
  U.matchesFilter = (pc, filter)=> (filter==='ALL')? true : pc.status===filter;
  U.matchesSearch = (pc, q)=> pc.pc_id.toLowerCase().includes((q||'').toLowerCase());
  U.setServerOnline = (online)=>{
    const {serverBadge,serverText}=App.dom;
    serverBadge.classList.toggle('online', online);
    serverBadge.classList.toggle('offline', !online);
    serverText.textContent = online? 'Server Online':'Server Offline';
  };
  App.utils = U;
})(window.App = window.App || {});
