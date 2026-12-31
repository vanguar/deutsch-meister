// Картинки на экране проявляются одной группой (js/image-reveal.js).
//   node tools/test_image_reveal.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict');
const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'image-reveal.js'), 'utf8');

function boot() {
  const timers = [];
  const ctx = { innerHeight: 800, setTimeout: f => { timers.push(f); return timers.length; }, clearTimeout: id => { timers[id - 1] = null; } };
  ctx.window = ctx;
  vm.runInNewContext(src, ctx);
  return { show: imgs => ctx.ImageReveal.show({ querySelectorAll: () => imgs }), expire: () => timers.splice(0).forEach(f => f && f()) };
}
function image(top, { complete = false, alt = 'x' } = {}) {
  const cls = new Set(), on = {};
  return {
    complete, alt, naturalWidth: complete ? 10 : 0, isConnected: true,
    classList: { add: c => cls.add(c), remove: c => cls.delete(c) },
    getBoundingClientRect: () => ({ width: 100, top, bottom: top + 100 }),
    addEventListener: (k, f) => { on[k] = f; }, removeEventListener() {},
    load() { this.naturalWidth = 10; on.load(); }, fail() { on.error(); },
    get shown() { return !cls.has('dm-image-hidden'); }
  };
}

// видимые ждут друг друга, дальние никого не держат
let r = boot(), [a, b, far] = [image(0), image(200), image(3000)];
r.show([a, b, far]);
a.load(); assert.equal(a.shown, false, 'первая ждёт вторую');
b.load(); assert.ok(a.shown && b.shown, 'показаны вместе');
assert.equal(far.shown, false);
far.load(); assert.ok(far.shown);

// уже загруженные (из кэша) не обгоняют остальных
r = boot(); a = image(0, { complete: true }); b = image(200);
r.show([a, b]); assert.equal(a.shown, false);
b.load(); assert.ok(a.shown && b.shown);

// медленная не держит остальных дольше предела и потом появляется сама
r = boot(); a = image(0); b = image(200);
r.show([a, b]); a.load(); r.expire();
assert.ok(a.shown && !b.shown);
b.load(); assert.ok(b.shown);

// ошибка загрузки и перерисованный список группу не держат
r = boot(); a = image(0); b = image(200); const gone = image(300);
r.show([a, b, gone]); gone.isConnected = false;
a.load(); b.fail(); assert.ok(a.shown && b.shown);
console.log('image reveal: ок');
