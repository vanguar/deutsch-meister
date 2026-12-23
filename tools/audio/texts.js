'use strict';
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.resolve(__dirname, '../..');
const json = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const clean = t => String(t || '').replace(/\s+/g, ' ').trim();   // cleanText in js/tts.js

module.exports = { ROOT, clean, json };
