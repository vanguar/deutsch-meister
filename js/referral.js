/* ═══════════════════════════════════════════════
   js/referral.js — «Приведите друга — получите 20%»

   Начисления целиком на стороне Telegram: это его партнёрская программа
   для мини-аппов (core.telegram.org/api/bots/referrals). Владелец бота
   включает её в профиле бота, человек вступает и получает личную ссылку,
   комиссию звёздами Telegram начисляет сам. Bot API не отдаёт ни личную
   ссылку, ни признак «программа включена», поэтому здесь только
   приглашение и переход в профиль бота, где ссылку выдают и копируют.

   ACTIVE и PERCENT держать равными тому, что включено в профиле бота:
   пока программа выключена, обещать бонус нельзя. Включена 2026-12-25: 20%, 1 год.
   ═══════════════════════════════════════════════ */
const Referral = (() => {
  const ACTIVE = true;
  const PERCENT = 20;

  const profileUrl = () => `https://t.me/${DONATE.botUsername}?profile`;

  // Пример — только по цене, которую назвал сервер (js/access.js)
  function example() {
    const s = window.Access && Access.state();
    if (!s || !s.launched || !(s.price > 0)) return '';
    return `<p class="ref-example">При цене ${s.price} ⭐ вам придёт ${Math.floor(s.price * PERCENT / 100)} ⭐</p>`;
  }

  function open() {
    dmHaptic('light');
    dmOpen(`
      <div class="dm-emoji" aria-hidden="true">🎁</div>
      <h2 class="dm-title">Приведите друга — получите ${PERCENT}%</h2>
      <p class="dm-text">Друг впервые откроет бота по вашей личной ссылке и купит полный доступ — Telegram начислит вам ${PERCENT}% от цены звёздами.</p>
      ${example()}
      <ol class="ref-steps">
        <li>Откройте профиль бота и найдите там партнёрскую программу</li>
        <li>Вступите в неё — Telegram создаст вашу личную ссылку</li>
        <li>Скопируйте ссылку и отправьте друзьям</li>
      </ol>
      <button type="button" class="dm-btn" onclick="Referral.openProfile()">Получить мою ссылку</button>
      <p class="dm-note">Бонус приходит только за новых пользователей: если друг уже открывал бота, покупка не засчитается. Обычная кнопка «Поделиться» бонуса не даёт.</p>
    `);
  }

  function openProfile() {
    const tg = dmTG();
    // initData пуст в обычном браузере: SDK там есть, а открывать ссылку нечем
    if (tg && tg.initData && typeof tg.openTelegramLink === 'function') tg.openTelegramLink(profileUrl());
    else window.open(profileUrl(), '_blank', 'noopener');
  }

  function init(active = ACTIVE) {
    const row = document.getElementById('referralBtn');
    if (!row) return;
    row.hidden = !active;
    row.onclick = open;
  }

  return { init, open, openProfile, PERCENT };
})();
window.Referral = Referral;
