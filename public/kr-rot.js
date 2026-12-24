// Kroma : affichage toujours en portrait sur téléphone. Les navigateurs d'iPhone ne permettent pas de verrouiller la rotation :
// quand le téléphone est tourné, la page est pivotée en sens inverse, à la même taille. À l'écran, rien ne bouge.
(() => {
  const E = document.documentElement, M = () => document.querySelector('meta[name="viewport"]'), short = Math.min(screen.width, screen.height), long = Math.max(screen.width, screen.height);
  if (!matchMedia('(pointer:coarse)').matches || short >= 600) return; // tablettes et ordinateurs : libres
  const css = document.createElement('style'); css.textContent = `html.kr-rot{position:absolute!important;top:0!important;left:0!important;margin:0!important;overflow:hidden!important;transform-origin:0 0!important;width:var(--kW)!important;height:var(--kH)!important;min-height:0!important}
html.kr-rot>body{width:var(--kW)!important;height:var(--kH)!important;min-height:0!important;margin:0!important;overflow-x:hidden!important;overflow-y:auto!important;-webkit-overflow-scrolling:touch}
html.kr-rot #phone{min-height:var(--kH)!important}html.kr-rot:not(.kr-pro) #phone{height:var(--kH)!important}html.kr-rot .isheet-box{max-height:calc(var(--kH)*.88)!important}html.kr-rot #kr-land{display:none!important}`;
  const put = () => (document.head || E).appendChild(css); put();
  let on = false, base = '', keep = 0, tm = 0;
  const angle = () => { const a = screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : +window.orientation || 0; return (a + 360) % 360; };
  const land = () => matchMedia('(orientation:landscape)').matches && (angle() === 90 || angle() === 270);
  const place = () => { const vw = window.innerWidth, vh = window.innerHeight, W = short, k = vh / W, H = Math.round(vw / k), left = angle() === 90;
    E.style.setProperty('--kW', W + 'px'); E.style.setProperty('--kH', H + 'px'); E.style.transform = left ? `translate(0,${vh}px) rotate(-90deg) scale(${k})` : `translate(${vw}px,0) rotate(90deg) scale(${k})`; };
  const upd = () => { const l = land(), m = M(); if (!css.isConnected) put();
    if (l && !on) { on = true; keep = window.scrollY; base = m ? m.content : ''; if (m) m.content = `width=${short},viewport-fit=cover`; E.classList.add('kr-rot'); place(); document.body && (document.body.scrollTop = keep); }
    else if (l && on) place();
    else if (!l && on) { on = false; keep = document.body ? document.body.scrollTop : 0; E.classList.remove('kr-rot'); E.style.transform = ''; E.style.removeProperty('--kW'); E.style.removeProperty('--kH'); if (m) m.content = base; window.scrollTo(0, keep); } };
  const go = () => { upd(); clearTimeout(tm); tm = setTimeout(upd, 120); setTimeout(upd, 450); };
  addEventListener('orientationchange', go); addEventListener('resize', go); if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', go);
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();
