import { vkRequest } from './vk-cloud-save.js';

const REPORT_MS = 20_000;

export function createAnalytics (token, hub) {
  let playing = false;
  let suspended = false;
  let stopped = false;
  let since = null;
  let activeMs = 0;
  let inFlight = false;
  let queued = false;
  let sent = '';
  const progress = { started: 0, deliveries: 0, ended: 0, full: 0 };

  function updateTime () {
    const now = performance.now();
    // Limit gaps from system sleep or an unresponsive tab.
    if (since !== null) activeMs += Math.min(now - since, REPORT_MS * 2);
    since = playing && !suspended && !hub.paused && !document.hidden ? now : null;
  }

  function report (keepalive = false) {
    if (stopped) return;
    updateTime();
    const sample = { activeMs: Math.round(activeMs), ...progress };
    const key = JSON.stringify(sample);
    if (key === sent) return;
    if (inFlight && !keepalive) { queued = true; return; }
    if (!keepalive) inFlight = true;
    vkRequest('analytics', 'PUT', sample, token, { keepalive })
      .then(() => { sent = key; })
      .catch(error => { if (error.status === 401 || error.status === 403) stop(); })
      .finally(() => {
        if (keepalive) return;
        inFlight = false;
        if (queued) { queued = false; report(); }
      });
  }

  const online = () => report();
  const hide = () => { suspended = true; report(true); };
  const show = () => { suspended = false; updateTime(); };
  function stop () {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    window.removeEventListener('online', online);
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', show);
  }

  const timer = setInterval(online, REPORT_MS);
  window.addEventListener('online', online);
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', show);
  hub.onPause(() => report(true));
  hub.onResume(updateTime);
  report();

  return {
    stop,
    gameplay (on) {
      if (playing === on || stopped) return;
      playing = on;
      if (on) updateTime();
      else report();
    },
    startShift () { progress.started++; report(); },
    delivery (n) { progress.deliveries += n; report(); },
    endShift ({ full }) {
      progress.ended++;
      if (full) progress.full++;
      report();
    },
  };
}
