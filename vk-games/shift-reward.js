import Platform from '../platform/index.js';
import { t } from '../i18n/index.js';

const BONUS = 3000;

export function createRewardButton (grant, report) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pp-note';
  const offer = t('Смотреть рекламу · +{amount} игровых ₽', { amount: BONUS });
  button.textContent = offer;
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    report?.('');
    button.disabled = true;
    button.textContent = t('Загружаем рекламу…');
    const watched = await Platform.showRewarded();
    if (watched) {
      grant(BONUS);
      const credited = t('+{amount} игровых ₽ в копилке', { amount: BONUS });
      if (report) {
        report(credited);
        button.textContent = offer;
        button.disabled = false;
      } else {
        button.textContent = credited;
      }
    } else {
      button.disabled = false;
      button.textContent = t('Реклама недоступна · повторить');
      report?.(t('Если включен блокировщик, разрешите рекламу для ВКонтакте и попробуйте снова.'));
    }
  });
  return button;
}

export function addShiftReward ({ over, eligible, grant }) {
  over.querySelector('#ov-vk-reward')?.remove();
  if (!eligible || !Platform.features.ads) return;
  const button = createRewardButton(grant);
  button.id = 'ov-vk-reward';
  over.querySelector('#ov-menu').before(button);
}
