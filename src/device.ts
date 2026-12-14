/** Works out phone or computer by itself. Tablets and narrow windows get the phone layout. */
export function isDesktop(): boolean {
  const ua = navigator.userAgent;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return matchMedia('(hover: hover) and (pointer: fine)').matches && !mobile && window.innerWidth >= 820;
}

export function watchDevice() {
  const set = () => { document.documentElement.dataset.device = isDesktop() ? 'desktop' : 'phone'; };
  set();
  window.addEventListener('resize', set);
}
