// Web experiment. Query override is per launch, like ?oldlook and ?gfx.
const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const mode = import.meta.env && import.meta.env.MODE;
export const PHOTO = (mode === 'web' || mode === 'development' || mode === 'production')
  && q.get('photo') !== '0' && !q.has('oldlook');

// Keep prepared data, the map editor and explicit terrain comparisons on their own path.
export const FAST_WEB = PHOTO && (q.get('map') || 'seversk') === 'seversk'
  && !globalThis.__EDITOR && !globalThis.__startupHost
  && !['fullterrain', 'oldland', 'editor', 'mapcheck', 'landcache', 'landexport17a',
    'landexport17b', 'landmeshbake', 'nolate'].some(key => q.has(key))
  && q.get('faststart') !== '0';
