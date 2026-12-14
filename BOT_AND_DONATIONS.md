# Донаты и Telegram-бот — как всё устроено и как не наступать на грабли

> Документ для владельца проекта и для других ИИ-ассистентов.
> Описывает механику доната (Telegram Stars + крипта) и деплой бота.
> **Читай раздел «Грабли» перед любыми изменениями бота или деплоя.**

---

## 1. Что сделано

**Фронтенд (мини-апп, на GitHub Pages):**
- Внизу сайдбара — кнопки **«❤️ Поддержать проект»** и **«📖 Скоро: книги на немецком»**.
- Модалка доната (`js/support.js` + стили в `css/base.css`) с выбором:
  - **Telegram Stars** — оплата открывается **прямо в мини-аппе** через `TG.openInvoice()`
    (номиналы 50/100/250/500 ⭐, invoice-ссылки в `DONATE.starsTiers`).
    Вне Telegram показывается подсказка открыть курс через бота.
  - **Криптовалюта** — список кошельков (USDT TRC-20/ERC-20, TON, BTC, ETH, SOL) с копированием.
- Работает одинаково в Telegram Mini App, на мобильном и десктопе.

**Бот (на Vercel, webhook, бесплатно 24/7):**
- `api/webhook.py` — serverless-функция (только stdlib Python, без зависимостей).
- Команды `/start`, `/donate`, inline-кнопки, `sendInvoice` в валюте **XTR**,
  подтверждение `pre_checkout_query`, ответ на `successful_payment`.
- `bot/bot.py` — альтернативный вариант на **polling** (для локального теста без Vercel).

---

## 2. Архитектура

```
Пользователь в Telegram
        │
        ▼
Мини-апп (статика)            Telegram Stars оплата
GitHub Pages                  через TG.openInvoice(invoice_link)
vanguar.github.io/…                     │
        │  кнопка «Звёзды»               ▼
        └──────────────►  Telegram шлёт pre_checkout / payment
                                          │
                                          ▼
                          Бот на Vercel (webhook)
                          deutsch-meister-puce.vercel.app/api/webhook
                          подтверждает оплату за <10 сек
```

- **Сайт/мини-апп:** GitHub Pages → `https://vanguar.github.io/deutsch-meister/`
- **Бот:** Vercel serverless → `https://deutsch-meister-puce.vercel.app/api/webhook`
- **Бот в Telegram:** `@GermanMorningBot`
- **Vercel-проект:** `vanguars-projects/deutsch-meister`

---

## 3. ГРАБЛИ (главное — читать первым)

1. **GitHub Pages НЕ запускает бота.** Pages отдаёт только статику. Бот — это
   отдельный процесс/функция на другом хостинге (у нас — Vercel).

2. **Telegram Stars невозможны без живого бота.** На каждый платёж Telegram шлёт
   `pre_checkout_query`, и его нужно подтвердить **за 10 секунд**. Сделать это
   «чисто фронтом» / на статике нельзя. Даже готовая invoice-ссылка не оплатится,
   если в момент оплаты бот офлайн.

3. **Vercel + Python: НЕ клади `requirements.txt` в корень проекта.** Он переключает
   Vercel в режим «single Python entrypoint» и деплой падает с
   `No python entrypoint found`. Правильно — файл **`pyproject.toml`** в корне:
   ```toml
   [tool.vercel]
   entrypoint = "api.webhook:handler"
   ```
   Зависимостей у нас нет (stdlib), поэтому `requirements.txt` вообще не нужен.

4. **Vercel Deployment Protection ломает webhook.** Часть алиасов проекта защищена
   логином и отдаёт **302 на страницу авторизации** — Telegram туда не достучится.
   - Защищён (302): `deutsch-meister-vanguars-projects.vercel.app`
   - Публичный (200): **`deutsch-meister-puce.vercel.app`** ← его и используем для webhook.
   - Проверка: `curl -I https://…/api/webhook` должен вернуть **200**, а не 302.
   - Альтернатива: отключить защиту в *Vercel → Project → Settings → Deployment Protection*.

5. **Webhook и polling нельзя одновременно.** Если задан webhook, а ты запустишь
   `python bot/bot.py` (polling) — будет конфликт (`getUpdates` вернёт 409).
   При активном webhook локальный бот **не нужен**. Хочешь тестировать локально —
   сначала сними webhook: `curl https://api.telegram.org/bot<TOKEN>/deleteWebhook`.

6. **Service Worker кэширует агрессивно.** Изначально был `cache-first` — обновления
   не долетали до пользователей. Исправлено: **network-first для HTML** + версия кэша
   (`CACHE = 'deutsch-meister-vNN'`) + версии ассетов (`?v=N`).
   **При любой правке `css/*.css` или `js/*.js` — поднимай номер версии** (в SW и/или `?v=`).

7. **Telegram кэширует мини-аппы отдельно от SW.** Если после деплоя в Telegram видна
   старая версия — закрыть мини-апп полностью и/или *Настройки → Данные и память →
   Очистить кэш*.

8. **Секрет webhook.** `setWebhook` передаёт `secret_token`, а функция проверяет
   заголовок `X-Telegram-Bot-Api-Secret-Token`. Чужой POST → 403.

9. **Токен бота — не хардкодить.** Хранить в переменных окружения (Vercel env),
   не коммитить. Если токен утёк в git — `@BotFather → /revoke`, затем п.10.

10. **invoice-ссылки привязаны к боту/токену.** При смене токена их нужно
    **пересоздать** и заменить URL в `js/support.js → DONATE.starsTiers` (см. п.6 деплоя).


11. **Пересоздание токена в BotFather УДАЛЯЕТ вебхук.** Одна причина — два
    симптома, и по отдельности они сбивают с толку: Telegram перестаёт слать
    апдейты (вебхук снесён), а функция не может ответить (в окружении лежит
    старый токен). Снаружи всё выглядит живым: health отдаёт 200, POST с
    секретом отдаёт 200, в логах Vercel тишина — потому что Telegram туда
    просто не стучится. **Проверять обе вещи разом:**
    ```bash
    scripts/bot_doctor.sh <ТОКЕН>          # диагноз
    scripts/bot_doctor.sh <ТОКЕН> --fix    # новый секрет + деплой + setWebhook
    ```
    Или прямо в браузере, без токена:
    `https://deutsch-meister-puce.vercel.app/api/webhook?probe=1` —
    поле `verdict` называет причину словами. Секретов в ответе нет:
    `getWebhookInfo` никогда не возвращает `secret_token`.

12. **`WEBHOOK_SECRET` и `BOT_TOKEN` помечены Sensitive.** Прочитать их
    нельзя ничем — ни в панели, ни через `vercel env pull` (приезжают
    пустыми независимо от реального значения). Поэтому при починке вебхука
    секрет не «вспоминают», а генерируют новый и прописывают с обеих
    сторон. И поэтому же пустое значение в `vercel env pull` — НЕ повод
    считать переменную сломанной.

13. **Правка CSS/JS сайта деплоя на Vercel не требует.** Фронтенд живёт на
    GitHub Pages; на Vercel — только бот (`api/webhook.py` отвечает на любой
    путь домена). Лишние `vercel --prod` ничего не чинят и только
    перекладывают прод бота.

---

## 4. Переменные окружения (Vercel → Settings → Environment Variables)

| Name             | Назначение                                   |
|------------------|----------------------------------------------|
| `BOT_TOKEN`      | токен бота от @BotFather                      |
| `WEBHOOK_SECRET` | секрет для проверки входящих запросов Telegram|
| `APP_URL`        | URL мини-аппа (GitHub Pages)                  |

> Значения хранятся зашифрованными в Vercel и в локальном `.env.local`
> (он в `.gitignore`, в репозиторий не попадает). В этом файле секретов нет — и не надо.

---

## 5. Типовые операции (шпаргалка)

**Передеплой бота после правки `api/webhook.py`:**
```bash
vercel --prod --yes
```

**Переустановить webhook** (после смены URL/секрета):
```bash
curl "https://api.telegram.org/bot<TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://deutsch-meister-puce.vercel.app/api/webhook",
       "secret_token":"<WEBHOOK_SECRET>",
       "allowed_updates":["message","callback_query","pre_checkout_query","my_chat_member"]}'
```

**Проверить состояние webhook:**
```bash
curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"
# url должен указывать на …-puce.vercel.app, pending_update_count близко к 0
```

**Пересоздать invoice-ссылки на звёзды** (после смены токена):
```bash
TOKEN="<НОВЫЙ_ТОКЕН>"
for n in 50 100 250 500; do
  curl -s "https://api.telegram.org/bot$TOKEN/createInvoiceLink" \
    -H "Content-Type: application/json" \
    -d "{\"title\":\"Поддержка Deutsch Meister\",\"description\":\"Спасибо за поддержку на $n звёзд!\",\"payload\":\"donate_$n\",\"currency\":\"XTR\",\"prices\":[{\"label\":\"$n Stars\",\"amount\":$n}]}"
  echo
done
# полученные https://t.me/$... вписать в js/support.js → DONATE.starsTiers, затем git push
```

**Обновление фронта:** правишь файлы → поднимаешь версию (SW `CACHE` и/или `?v=`) →
`git push origin main`. GitHub Pages опубликует автоматически за 1–2 минуты.

---

## 6. Как проверить, что всё работает

1. `curl https://deutsch-meister-puce.vercel.app/api/webhook` → `Deutsch Meister bot webhook is running` (200).
2. В Telegram открой `@GermanMorningBot` → `/donate` → выбери номинал → оплати.
3. В мини-аппе: сайдбар → «❤️ Поддержать проект» → «⭐ Telegram Stars» →
   оплата открывается прямо в апке; после — тост «Спасибо за поддержку! ⭐».

---

## 7. Файлы, которых это касается

| Файл                | Роль                                             |
|---------------------|--------------------------------------------------|
| `js/support.js`     | UI доната, кошельки, Stars (`openInvoice`)        |
| `css/base.css`      | стили модалки/тоста                               |
| `css/sidebar.css`   | стили кнопок в сайдбаре                           |
| `index.html`        | подключение `support.js`, регистрация SW          |
| `service-worker.js` | стратегия кэша (network-first HTML), версия кэша  |
| `api/webhook.py`    | **боевой** бот на Vercel (webhook)               |
| `pyproject.toml`    | точка входа Python-функции для Vercel             |
| `bot/bot.py`        | локальный бот на polling (только для теста)        |


## База пользователей бота

Каждый, кто пишет боту, нажимает в нём кнопку или открывает мини-апп внутри
Telegram, сразу записывается в Upstash Redis (та же база, что у прогресса):
ID, имя, фамилия, @username, язык Telegram, язык приложения, дата первого и
последнего визита, откуда пришёл (параметр `/start`, мини-апп), заблокировал
ли бота. Ключи описаны в `api/webhook.py`, раздел «База пользователей».

Команда владельца одна — `/stats` (ID из `ADMIN_IDS`; только если список ID пуст — @username из
`ADMIN_USERNAMES`, по умолчанию `ObiVan1978`; в меню «/» владельца она есть,
у остальных — нет). Сводка: всего, новые за сутки/7/30 дней, кто заходил,
последние 10 новых, статус уведомлений. Под ней — кнопки:

| Кнопка | Что делает |
|---|---|
| 👥 Последние 20 / 100 | список новых пользователей по дате прихода |
| 📄 Скачать всех (CSV) | файл со всеми пользователями для Excel |
| 🔕 Выключить / 🔔 Включить уведомления | сообщение «🆕 Новый пользователь» владельцу |
| 📥 Перенести старых пользователей | один раз: добавить тех, кто был до базы (`dm:lang:*`, `dm:progress:*`), и включить `my_chat_member` |
| 🔄 Обновить | обновить сводку в том же сообщении |

Кнопки проверяют владельца так же, как команда: чужому нажатию бот отказывает.

Это персональные данные: базу не выгружать в репозиторий (он публичный).
Тест без сети: `python scripts/test_bot_users.py`.


## Платный доступ (Telegram Stars, этап 1 — «мягкий пейвол»)

Один товар — `full_forever`, полный доступ навсегда. Цены и правила
бесплатного — в `data/access.json` (общий для `js/access.js` и
`api/payments.py`); ключи Redis и логика — в докстринге `api/payments.py`.

- **Права и платежи — только на сервере.** Доступ выдаёт `successful_payment`
  (идемпотентно по `telegram_payment_charge_id`), а не колбэк `openInvoice('paid')`.
  `pre_checkout_query` по-прежнему первым и с одним запросом к Redis (таймаут 2 с);
  Redis не ответил — платёж подтверждается.
- **Замок — на клиенте** (`js/access.js`, подключён сразу после `i18n.js` на всех
  страницах — `python tools/access/inject.py`). Контент лежит в публичном репо,
  технарь замок обойдёт — это осознанно. Этап 2 (контент с сервера) меняет только
  `access.js` и `has_access` на сервере.
- **Момент запуска** не в конфиге: его фиксирует первое нажатие «📸 Запуск: снимок
  legacy» в `/stats` (`dm:launch_ts`, SET NX). Пока его нет, пейвол выключен —
  фронт и бэк можно выкатывать в любом порядке. Legacy — все из `dm:users:joined`
  со временем прихода раньше запуска; повторный снимок берёт ту же дату и никого
  нового не добавляет. Скидка 150 ⭐ — 30 дней от запуска (до 23:59 по Берлину), потом 250 ⭐.
- **Бесплатно для новых:** A1 (уроки и диалоги), словарь и повторение, первые 2
  книги / новости (две самые свежие) / главы истории / праздника / земли (БВ и
  Бавария), первая тема автошколы, LiD — первые 30 вопросов и «Мои ошибки».
- **Legacy** — бесплатно всё, кроме ключей из `premium_for_all` (сейчас пусто).
- Вне Telegram (браузер, PWA) — только бесплатное и ссылка на бота.

| Владельцу | Что делает |
|---|---|
| 📸 Запуск: снимок legacy | фиксирует запуск (один раз) и бесплатный доступ навсегда для пришедших раньше |
| 🧪 Тест: убрать меня из legacy / ↩️ Вернуть | проверить покупку на себе как новый пользователь |
| `/refund <ID>` | `refundStarPayment` по последней покупке и снятие прав (с подтверждением) |
| `/stats` | legacy / новые, пейвол: показы и люди (HyperLogLog), покупки, донаты, конверсию |

Пользователям: `/terms` и `/paysupport` (ru/uk/ar) — их требует Telegram для оплаты.
Описание бота в профиле обновляет `scripts/set_bot_description.py` (запускать вручную).

Тесты: `python scripts/test_payments.py` (без сети), `node tools/test_access.js`
(правила клиента и сервера совпадают на всех ключах), браузер —
`node --experimental-websocket tools/e2e/paywall_flow.mjs`.
