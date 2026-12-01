/* Главное меню VK открывается до сборки города. */
import { STARTUP } from './startuptrace.js';
import './menu.css';
import './vk-menu-start.css';
import { t } from '../i18n/index.js';
import * as UPD from './update.js';
import { MONEY_K } from './econ.js';
import { createRewardButton } from './vk-shift-reward.js';
import Platform from '../platform/index.js';
import { showGuide } from '../platform/vk-moderation-ui.js';

let A, el, go, balance, guide, courierCard, faceUrl = '';
const $ = id => document.getElementById(id);
const WALLET = 'dlv-msk-wallet';
const rubles = new Intl.NumberFormat('ru', { maximumFractionDigits: 0 });
const walletScale = () => Platform.store.get('dlv-money-x8', 0) ? 1 : MONEY_K;

export function init (api) {
  A = api;
}

function build () {
  el = document.createElement('div');
  el.id = 'cr-menu';
  el.className = 'vk-start-menu';
  el.innerHTML = `
    <div class="crm-top">
      <div class="crm-head"><img class="crm-mark" src="./brand/logo-px.png" alt=""><div class="crm-logo"></div></div>
      <div class="vk-menu-balance"><span></span><strong></strong></div>
    </div>
    <div class="crm-sky"></div>
    <div class="vk-start-actions">
      <div class="crm-card main k-go on">
        <button type="button" class="crm-cb" data-a="go" data-main autofocus>
          <i class="crm-ico" aria-hidden="true">▶</i><b></b>
        </button>
      </div>
      <div class="vk-start-options">
        <button type="button" class="pp-note" data-a="garage">Гараж</button>
        <button type="button" class="pp-note" data-a="settings">Настройки</button>
        <button type="button" class="pp-note" data-a="guide">Как играть</button>
      </div>
    </div>
    <div class="crm-meta"><div class="crm-ver"></div></div>
  `;
  go = el.querySelector('[data-a="go"]');
  el.querySelector('.vk-menu-balance span').textContent = t('Баланс');
  balance = el.querySelector('.vk-menu-balance strong');
  for (const button of el.querySelectorAll('button[data-a]')) {
    button.addEventListener('click', () => activate(button.dataset.a));
  }
  if (Platform.features.ads) {
    const status = document.createElement('span');
    status.className = 'vk-reward-status pp-note';
    status.setAttribute('role', 'status');
    const reward = createRewardButton(grantMenuReward, message => { status.textContent = message; });
    const options = el.querySelector('.vk-start-options');
    options.append(reward);
    options.after(status);
  }
  $('big').append(el);
}

function grantMenuReward (amount) {
  const store = Platform.store;
  // Until the game migrates an older wallet, its balance uses the old scale.
  store.set(WALLET, readWallet() + amount / walletScale());
  store.flush();
  refreshBalance();
}

function readWallet () {
  return Number(Platform.store.get(WALLET, 0)) || 0;
}

function refreshBalance () {
  balance.textContent = t('{amount} ₽', { amount: rubles.format(readWallet() * walletScale()) });
}

function activate (action) {
  if (Platform.paused || (A.canNavigate && !A.canNavigate()) || modal()) return;
  if (action === 'guide') {
    guide = showGuide(() => Platform.removeData());
    return;
  }
  if (A.launchSelect) { A.launchSelect(action); return; }
  if (action === 'settings') { A.openSettings(); return; }
  if (action === 'garage') {
    A.garage(() => { show(); focus(); });
    return;
  }
  STARTUP.request({ menuKey: 'go', district: 0 });
  A.menuGo();
}

export function show () {
  if (!A) return;
  if (!el) build();
  refreshBalance();
  const logo = ($('big-t').textContent || t('Птица Пицца')).trim();
  el.querySelector('.crm-logo').replaceChildren(...logo.split(/\s+/).map(word => {
    const line = document.createElement('span');
    line.textContent = word;
    return line;
  }));
  go.querySelector('b').textContent = t('на смену');
  const version = UPD.version();
  el.querySelector('.crm-ver').textContent = version ? t('версия {v}', { v: String(version).replace(/^v(?=\d)/, '') }) : '';
}

export function launchMenu ({ Store, pollPad }) {
  return new Promise(resolve => {
    let frame;
    A = { Store, launchSelect: action => { cancelAnimationFrame(frame); el.inert = true; resolve(action); } };
    const pad = () => {
      frame = requestAnimationFrame(pad);
      if (pollPad().menuOk) go.click();
    };
    show();
    focus();
    frame = requestAnimationFrame(pad);
  });
}

export function resumeLaunch (action, ready) {
  if (!el) return false;
  el.inert = false;
  if (action !== 'go') { activate(action); return false; }
  if (A.canNavigate && !A.canNavigate()) return false;
  STARTUP.request({ menuKey: 'go', district: 0 });
  A.menuGo(false, ready);
  return true;
}

export const hot = () => false;
export const shiftWindow = () => null;
export const flip = () => false;
export const shown = () => !!(el && el.isConnected && !el.closest('[hidden]'));

export function focus () {
  A?.padClear?.();
  A?.kbClear?.();
  if (shown()) go.focus({ preventScroll: true });
}

export function face () {
  if (!faceUrl && A?.person && A?.face) {
    try { faceUrl = A.face(A.person({ seed: (0x51ED + 0x9E3779B1) >>> 0 }), 96); } catch { /* портрет необязателен */ }
  }
  return faceUrl;
}

export async function openStats (after) {
  courierCard ||= await import('./couriercard.js');
  courierCard.open({ Store: A.Store, money: A.money, face: face(), onClose: () => {
    if (after) after(); else { show(); focus(); }
  } });
}

export const modal = () => courierCard?.root() || (guide?.open ? guide : null);
export function back () {
  if (courierCard?.root()) { courierCard.close(); return true; }
  if (guide?.open) { guide.close(); focus(); return true; }
  return false;
}

/* ── камера заставки: медленный облёт на высоте; меню — полосой внизу, поэтому пиццерия —
   по центру в верхней половине кадра (смотрим ниже её) ── */
export function cam (c, P, tG) {
  const a = tG * 0.035 + 0.8;
  const R = 92 + Math.sin(tG * 0.021) * 8, H = 46 + Math.sin(tG * 0.027) * 5;
  const x = P.bx + Math.sin(a) * R, z = P.bz + Math.cos(a) * R;
  c.position.set(x, P.by + H, z);
  c.lookAt(P.bx, P.by - (c.aspect > 1.15 ? 26 : 18), P.bz);
}
