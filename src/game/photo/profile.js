// Web experiment. Query override is per launch, like ?oldlook and ?gfx.
const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const mode = import.meta.env && import.meta.env.MODE;
export const PHOTO = (mode === 'web' || mode === 'development' || mode === 'production')
  && q.get('photo') !== '0' && !q.has('oldlook');
