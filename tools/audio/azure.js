'use strict';
/* Azure Speech over plain fetch. The key comes from the environment only and is
   never printed: errors carry a status and a cleaned message. */
const FORMAT = 'audio-24khz-48kbitrate-mono-mp3';
const RETRY = new Set([408, 429, 500, 502, 503, 504]);
const ATTEMPTS = 4;

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const escapeXml = s => s.replace(/[&<>"']/g, c => ENTITIES[c]);
// Azure bills everything inside the SSML except the <speak> and <voice> tags.
// So the tag that slows a voice down («-10%») is paid for in every request.
const inner = (text, rate) => (rate ? `<prosody rate="${escapeXml(rate)}">${escapeXml(text)}</prosody>` : escapeXml(text));
const billable = (text, rate) => inner(text, rate).length;
const ssml = (voice, text, rate) =>
  '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="de-DE">' +
  `<voice name="${escapeXml(voice)}">${inner(text, rate)}</voice></speak>`;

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

  return {
    async voices() {
      const res = await fetchFn(`${base}/voices/list`, { headers: { 'Ocp-Apim-Subscription-Key': key } });
      if (!res.ok) throw fail(`Список голосов: HTTP ${res.status}`);
      return (await res.json()).filter(v => v.Locale === 'de-DE');
    },

    // ledger.charge() runs before every attempt: a retry is counted as well.
    async speak({ voice, text, rate }, ledger) {
      for (let attempt = 1; ; attempt++) {
        ledger.charge(billable(text, rate));
        let why, wait = 0;
        try {
          const res = await fetchFn(`${base}/v1`, {
            method: 'POST',
            body: ssml(voice, text, rate),
            signal: AbortSignal.timeout(30000),
            headers: {
              'Ocp-Apim-Subscription-Key': key,
              'Content-Type': 'application/ssml+xml',
              'X-Microsoft-OutputFormat': FORMAT,
              'User-Agent': 'audio-build'
            }
          });
          if (res.ok) {
            const mp3 = Buffer.from(await res.arrayBuffer());
            if (isMp3(mp3)) return mp3;
            why = `ответ не похож на mp3 (${mp3.length} байт)`;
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
  };
}

module.exports = { client, billable, ssml, isMp3, FORMAT, ATTEMPTS };
