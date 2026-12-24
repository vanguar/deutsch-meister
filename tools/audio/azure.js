'use strict';
/* Azure Speech over plain fetch. The key comes from the environment only and is
   never printed: errors carry a status and a cleaned message. */
const FORMAT = 'audio-24khz-48kbitrate-mono-mp3';
const RETRY = new Set([408, 429, 500, 502, 503, 504]);
const ATTEMPTS = 3;
const MAX_BYTES = 500 * 1000 * 1000; // принято за один запуск

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const escapeXml = s => s.replace(/[&<>"']/g, c => ENTITIES[c]);
// Azure bills everything inside the SSML except the <speak> and <voice> tags.
// So the tags of speed and style are paid for in every request.
function inner({ text, rate, style }) {
  let s = escapeXml(text);
  if (rate) s = `<prosody rate="${escapeXml(rate)}">${s}</prosody>`;
  if (style) s = `<mstts:express-as style="${escapeXml(style)}">${s}</mstts:express-as>`;
  return s;
}
const billable = item => inner(item).length;
const ssml = item =>
  '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="de-DE">' +
  `<voice name="${escapeXml(item.voice)}">${inner(item)}</voice></speak>`;

function isMp3(b) {
  return b.length > 400 && (b.toString('latin1', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0));
}

function client(env = process.env, fetchFn = fetch, sleep = ms => new Promise(r => setTimeout(r, ms))) {
  const key = env.AZURE_SPEECH_KEY, region = env.AZURE_SPEECH_REGION;
  if (!key || !region) throw new Error('Нет AZURE_SPEECH_KEY или AZURE_SPEECH_REGION в переменных окружения.');
  if (!/^[a-z0-9]+$/.test(region)) throw new Error('AZURE_SPEECH_REGION выглядит неверно, пример: swedencentral');
  const base = `https://${region}.tts.speech.microsoft.com/cognitiveservices`;
  const fail = text => Object.assign(
    new Error(text.split(key).join('***').replace(/\s+/g, ' ').trim().slice(0, 200)), { fatal: true });

  let received = 0;
  async function attempts(count, send, take) {
    for (let attempt = 1; ; attempt++) {
      if (received >= MAX_BYTES) throw fail('Лимит трафика за запуск: 500 МБ');
      count();
      let why, wait = 0;
      try {
        const res = await send();
        if (res.ok) {
          const got = await take(res);
          if (got.value) return got.value;
          why = got.why;
        } else {
          why = `HTTP ${res.status}`;
          // A wrong key, tier or request will not heal: stop the whole run.
          if (!RETRY.has(res.status)) throw fail(`${why} ${await res.text().catch(() => '')}`);
          wait = Number(res.headers.get('retry-after')) * 1000 || 0;
        }
      } catch (e) {
        if (e.fatal) throw e;
        why = `сеть: ${e.name}`;
      }
      if (attempt >= ATTEMPTS) throw fail(`${why}, попыток: ${attempt}`);
      await sleep(Math.min(60000, Math.max(wait, 2000 * 2 ** (attempt - 1))));
    }
  }

  return {
    async voices() {
      const res = await fetchFn(`${base}/voices/list`, { headers: { 'Ocp-Apim-Subscription-Key': key } });
      if (!res.ok) throw fail(`Список голосов: HTTP ${res.status}`);
      return (await res.json()).filter(v => v.Locale === 'de-DE');
    },

    // item: { voice, text, rate?, style?, price? }. Counted before every
    // attempt: a retry is paid for as well.
    speak(item, ledger) {
      return attempts(() => ledger.charge(billable(item), item.price), () => fetchFn(`${base}/v1`, {
        method: 'POST',
        body: ssml(item),
        signal: AbortSignal.timeout(120000),
        headers: {
          'Ocp-Apim-Subscription-Key': key,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': FORMAT,
          'User-Agent': 'audio-build'
        }
      }), async res => {
        const mp3 = Buffer.from(await res.arrayBuffer());
        received += mp3.length;
        return isMp3(mp3) ? { value: mp3 } : { why: `ответ не похож на mp3 (${mp3.length} байт)` };
      });
    },

    // What was said and when: [{ text, start, end }] in seconds.
    listen(mp3, seconds, ledger) {
      return attempts(() => ledger.chargeSeconds(seconds), () => {
        const form = new FormData();
        form.append('audio', new Blob([mp3], { type: 'audio/mpeg' }), 'clip.mp3');
        form.append('definition', JSON.stringify({ locales: ['de-DE'], profanityFilterMode: 'None' }));
        return fetchFn(`https://${region}.api.cognitive.microsoft.com/speechtotext/transcriptions:transcribe?api-version=2025-10-15`,
          { method: 'POST', body: form, signal: AbortSignal.timeout(120000), headers: { 'Ocp-Apim-Subscription-Key': key } });
      }, async res => {
        const data = await res.json();
        const list = (data.phrases || []).flatMap(p => p.words || [])
          .map(w => ({ text: w.text, start: w.offsetMilliseconds / 1000, end: (w.offsetMilliseconds + w.durationMilliseconds) / 1000 }));
        return list.length ? { value: list } : { why: 'слова не распознаны' };
      });
    }
  };
}

module.exports = { client, billable, ssml, isMp3, FORMAT, ATTEMPTS, MAX_BYTES };
