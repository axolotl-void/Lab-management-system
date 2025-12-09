;(function(App){
  const { API_BASE } = App.cfg;
  const AUDIO = { pcAllOff: "static/audio/info PC all of.mp3" };
  const cache = new Map();
  let unlocked=false;

  function play(filename){
    if(!filename || !unlocked) return;
    let a = cache.get(filename);
    if(!a){
      a = new Audio(`${API_BASE}/${filename}`);
      a.preload = 'auto';
      cache.set(filename, a);
    }
    try { a.currentTime=0; a.play().catch(()=>{}); } catch(_){}
  }
  function unlock(){
    if(unlocked) return;
    unlocked = true;
    Object.values(AUDIO).forEach(src => { const a=new Audio(`${API_BASE}/${src}`); a.preload='auto'; });
  }
  window.addEventListener('pointerdown', unlock, {once:true});

  App.audio = { playAllOff(){ play(AUDIO.pcAllOff); } };
})(window.App = window.App || {});
