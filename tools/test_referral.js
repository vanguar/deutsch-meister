'use strict';
/* Приглашение друга: строка видна только при включённой программе, процент
   один и тот же везде, пример считается по цене сервера, ссылка ведёт в
   профиль бота. Запуск: node tools/test_referral.js */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');

const row = { hidden: true };
let html = '', opened = [];
let access = null, tg = null;
const window = { open: (...a) => opened.push(['window', ...a]), Access: { state: () => access } };
const sandbox = vm.createContext({
  window, document: { getElementById: id => (id === 'referralBtn' ? row : null) },
  DONATE: { botUsername: 'GermanMorningBot' }, dmHaptic() {}, dmOpen: h => { html = h; }, dmTG: () => tg,
  get Access() { return window.Access; }
});
vm.runInContext(read('js/referral.js'), sandbox);
const R = window.Referral;

R.init(false);
assert.equal(row.hidden, true, 'программа выключена — строки нет');
R.init(true);
assert.equal(row.hidden, false, 'программа включена — строка есть');

row.onclick();
assert(html.includes(`получите ${R.PERCENT}%`) && !html.includes('ref-example'), 'цены нет — примера нет');
access = { launched: false, price: 150 };
R.open();
assert(!html.includes('ref-example'), 'доступ не продаётся — примера нет');
for (const [price, bonus] of [[150, 30], [250, 50]]) {
  access = { launched: true, price };
  R.open();
  assert(html.includes(`При цене ${price} ⭐ вам придёт ${bonus} ⭐`), `пример для ${price}`);
}

const url = 'https://t.me/GermanMorningBot?profile';
R.openProfile();
assert.deepEqual(opened.pop(), ['window', url, '_blank', 'noopener']);
tg = { initData: '', openTelegramLink: u => opened.push(['tg', u]) };
R.openProfile();
assert.equal(opened.pop()[0], 'window', 'SDK в обычном браузере ссылку не откроет');
tg.initData = 'user=1';
R.openProfile();
assert.deepEqual(opened.pop(), ['tg', url]);

const page = read('index.html');
assert(/id="referralBtn"[^>]*\shidden>/.test(page), 'в разметке строка скрыта');
assert(page.includes(`получите ${R.PERCENT}%</span>`), 'процент на главной и в js/referral.js один');
assert(page.indexOf('src="js/support.js') > 0 && page.indexOf('src="js/support.js') < page.indexOf('src="js/referral.js'), 'модалка (support.js) подключена раньше');
console.log('PASS referral: visibility, percent, price example, profile link');
