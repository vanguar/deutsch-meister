"""
Единый Vercel-обработчик для Deutsch Meister (Python, только stdlib).

ВНИМАНИЕ: на этом проекте ВСЕ запросы /api/* приходят в этот файл
(api.webhook:handler — единая точка входа). Поэтому здесь реализован
диспетчер по пути:

  /api/webhook   — Telegram-бот (webhook)
  /api/tts       — прокси Google Translate TTS (mp3 + CORS) для звука
  /api/progress  — облачный прогресс (Upstash Redis, авторизация по initData)
  /api/lang      — язык интерфейса (ru/uk) <-> бот (Upstash Redis, initData)
  /api/access    — платный доступ: запущен ли пейвол, цена; с initData — ещё
                   legacy и покупки (логика и ключи Redis — api/payments.py);
                   вне Telegram (PWA с иконки) — по токену прав из access_token
  /api/invoice   — ссылка на счёт Telegram Stars за полный доступ (initData)
  /api/event     — счётчики пейвола: показ, клик, счёт (initData, без ПДн)

ENV (Vercel → Project → Settings → Environment Variables):
  BOT_TOKEN                 — токен бота от @BotFather
  WEBHOOK_SECRET            — секрет вебхука (обязательно)
  APP_URL                   — URL мини-аппа (по умолчанию GitHub Pages)
  UPSTASH_REDIS_REST_URL    — база Upstash Redis (или KV_REST_API_URL —
  UPSTASH_REDIS_REST_TOKEN    так их называет интеграция Vercel Marketplace)
  ADMIN_IDS                 — ID владельцев через запятую (команды /stats и др.)
  ADMIN_USERNAMES           — их @username через запятую (по умолчанию ObiVan1978)

База пользователей бота (Upstash): см. раздел «База пользователей» ниже.
Команды владельца: /admin — панель с кнопками (статистика, новые, кто заблокировал
бота, CSV, платный доступ, уведомления, перенос, список команд); /stats — сводка;
/refund <ID> — возврат покупки.
"""

import os
import re
import json
import hmac
import hashlib
import time
import contextvars
import secrets
import urllib.error
import urllib.parse
import urllib.request

BOT_TOKEN = os.environ.get("BOT_TOKEN", "")
WEBHOOK_SECRET = os.environ.get("WEBHOOK_SECRET", "")
APP_URL = os.environ.get("APP_URL", "https://vanguar.github.io/deutsch-meister/")
# Интеграция «Upstash for Redis» из Vercel Marketplace создаёт KV_REST_API_*,
# ручная настройка — UPSTASH_REDIS_REST_*. Берём то, что есть.
UPSTASH_URL = (os.environ.get("UPSTASH_REDIS_REST_URL")
               or os.environ.get("KV_REST_API_URL") or "").rstrip("/")
UPSTASH_TOK = (os.environ.get("UPSTASH_REDIS_REST_TOKEN")
               or os.environ.get("KV_REST_API_TOKEN") or "")

DONATE_TIERS = [50, 100, 250, 500]
# Крипто-кошельки — копия из js/support.js (DONATE.wallets), только
# подтверждённые. USDT TRC-20 не показываем, пока адрес не подтверждён.
# Совпадение адресов с js/support.js проверяет scripts/test_bot_lang.py.
CRYPTO_WALLETS = [
    ("💎", "USDT", "ERC-20 (Ethereum)", "0xf0e70cb55f38ad3Ca7ABCDD276A997092ecb7346"),
    ("💧", "TON", "The Open Network", "UQB0W1KEAR7RFQ03AIA872jw-2G2ntydiXlyhfTN8rAb2KN5"),
    ("🟡", "Bitcoin", "BTC", "bc1qq0rs5j43yh09tyvdynregg56c68d2yaz6ek8dx"),
]
API = "https://api.telegram.org/bot{}/{}"

# ══════════════════════════════════════════════════════
#  Telegram Bot
# ══════════════════════════════════════════════════════

def _tg_http(method, payload):
    if not BOT_TOKEN:
        return {"ok": False, "retryable": True, "error": "BOT_TOKEN not set"}
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        API.format(BOT_TOKEN, method),
        data=data,
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        try:
            result = json.loads(exc.read().decode("utf-8"))
            result["error_code"] = exc.code
            return result
        except (ValueError, UnicodeError):
            return {"ok": False, "error_code": exc.code, "error": "Telegram HTTP error"}
    except Exception:  # noqa: BLE001
        return {"ok": False, "retryable": True, "error": "Telegram connection failed"}


_TG_UPDATE = contextvars.ContextVar("tg_update", default=None)


class TelegramRetry(RuntimeError):
    pass


def tg(method, payload):
    update_id = _TG_UPDATE.get()
    key = None
    if update_id is not None and UPSTASH_URL and UPSTASH_TOK and method != "answerPreCheckoutQuery":
        digest = hashlib.sha256(json.dumps([method, payload], sort_keys=True, ensure_ascii=False).encode()).hexdigest()
        key = f"dm:delivery:{update_id}:{digest}"
        cached = _upstash(["GET", key])
        if not cached or "result" not in cached or "error" in cached:
            raise TelegramRetry("Delivery state unavailable")
        if cached["result"]:
            return json.loads(cached["result"])
    result = _tg_http(method, payload)
    code = result.get("error_code", 0)
    if update_id is not None and (result.get("retryable") or code == 429 or code >= 500):
        raise TelegramRetry("Telegram temporary failure")
    if key and result.get("ok"):
        saved = _upstash(["SET", key, json.dumps(result), "EX", 604800])
        if not saved or saved.get("result") != "OK":
            raise TelegramRetry("Delivery receipt not saved")
    if update_id is not None and not result.get("ok"):
        print("Telegram rejected method:", method, "code:", code)
    return result


def process_update(update):
    # Payment acknowledgement must reach Telegram within ten seconds; do not
    # put storage round trips in front of it.
    uid = update.get("update_id")
    token = _TG_UPDATE.set(uid if uid is not None else "unidentified")
    lock_key = None
    lock_value = secrets.token_hex(16)
    try:
        if "pre_checkout_query" in update or uid is None or not UPSTASH_URL or not UPSTASH_TOK:
            handle_update(update)
            return
        done_key = f"dm:update:{uid}:done"
        done = _upstash(["GET", done_key])
        if not done or "result" not in done or "error" in done:
            raise TelegramRetry("Update state unavailable")
        if done["result"]:
            return
        lock_key = f"dm:update:{uid}:lock"
        locked = _upstash(["SET", lock_key, lock_value, "NX", "EX", 120])
        if not locked or locked.get("result") != "OK":
            lock_key = None
            raise TelegramRetry("Update is being processed")
        handle_update(update)
        saved = _upstash(["SET", done_key, "1", "EX", 604800])
        if not saved or saved.get("result") != "OK":
            raise TelegramRetry("Update receipt not saved")
    finally:
        _TG_UPDATE.reset(token)
        if lock_key:
            _upstash(["EVAL", "if redis.call('GET',KEYS[1]) == ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0", 1, lock_key, lock_value])


def _verdict(info):
    """Человекочитаемый диагноз для /api/webhook?probe=1.

    Порядок проверок — от корня к следствию: без токена бот не может даже
    спросить Telegram, поэтому токен первым.
    """
    if not info["env"]["bot_token"]:
        return "BOT_TOKEN не задан в окружении — бот не сможет ответить ни на что"
    if info.get("bot") is None:
        return ("BOT_TOKEN недействителен (%s) — скорее всего токен "
                "пересоздали в BotFather, а в окружении остался старый"
                % info.get("bot_error", "?"))
    wh = info.get("webhook") or {}
    if wh.get("error"):
        return "не удалось спросить Telegram о вебхуке: %s" % wh["error"]
    if not wh.get("url"):
        return ("вебхук НЕ зарегистрирован — Telegram некуда слать апдейты. "
                "Лечение: scripts/bot_doctor.sh")
    if not info["env"]["webhook_secret"]:
        return "WEBHOOK_SECRET не задан — приём webhook отключён"
    if wh.get("last_error"):
        return "Telegram не может достучаться: %s" % wh["last_error"]
    return "всё на месте"


# ── Языки ─────────────────────────────────────────────
# ru — исходный, uk — полностью переведён, ar — пробная версия (в приложении
# переведены меню и урок A1-01, остальное помечено «скоро», см. js/ar-trial.js).
LANGS = ("ru", "uk", "ar")
LANG_SOON = ()

T = {
    "ru": {
        "welcome": (
            "👋 <b>Привет, {name}!</b>\n\n"
            "Рад видеть тебя здесь — ты только что сделал отличный выбор! 🎉\n\n"
            "<b>🇩🇪 German Morning</b> — интерактивный курс немецкого от A1 до B2 "
            "прямо здесь, в Telegram.\n\n"
            "📚 68 уроков (A1 — 20, A2 — 20, B1 — 14, B2 — 14) · 🔊 озвучка · "
            "✏️ упражнения · 🃏 флэшкарты · 🔥 стрики\n\n"
            "💬 <b>Диалоги</b> — живые сценки из жизни в Германии, A1–B2.\n"
            "🔤 <b>Словарь</b> — все слова курса с переводом и озвучкой.\n"
            "📖 <b>Книги</b> и 📰 <b>новости</b> на немецком — с переводом каждого "
            "предложения, подсказками над словами и озвучкой.\n"
            "🚗 <b>Автошкола</b> — немецкий для экзамена на права: правила и знаки, "
            "диалоги с инструктором и ситуации на дороге в анимации.\n\n"
            "Нажми кнопку ниже и поехали! 👇"
        ),
        "friend": "друг",
        "open": "🇩🇪 Открыть курс",
        "menu": "Курс",
        "donate_btn": "❤️ Поддержать проект",
        "lang_btn": "🌐 Язык",
        "donate": (
            "❤️ <b>Поддержать German Morning</b>\n\n"
            "German Morning — немецкий для жизни в Германии. Ваша поддержка "
            "звёздами помогает добавлять новые уроки, озвучку и книги. Спасибо! 🙏\n\n"
            "Выберите количество звёзд:"
        ),
        "crypto_btn": "💎 Криптовалюта",
        "crypto": (
            "💎 <b>Поддержать криптовалютой</b>\n\n"
            "Нажмите на адрес, чтобы скопировать его. Отправляйте только "
            "в указанной сети — перевод в другой сети может потеряться.\n\n"
            "{wallets}\n\n"
            "Спасибо за поддержку! 🙏"
        ),
        "invoice_title": "Поддержка German Morning",
        "invoice_desc": "Спасибо за поддержку проекта на {stars} ⭐!",
        "thanks": (
            "🎉 <b>Спасибо за поддержку!</b>\n\n"
            "Вы поддержали проект на {amount} ⭐. "
            "Это очень помогает развитию German Morning! ❤️"
        ),
        "lang_set": "✅ Язык: Русский",
        "wl_ask": (
            "🔑 <b>Вход в German Morning вне Telegram</b>\n\n"
            "Приложение на телефоне (с иконки) или в браузере просит ваш доступ: "
            "покупки и «старый пользователь». Нажмите кнопку, если это вы, — "
            "потом вернитесь в приложение."
        ),
        "wl_btn": "✅ Да, это я — войти",
        "wl_ok": "✅ Готово! Вернитесь в приложение — замки снимутся через пару секунд.",
        "wl_old": "Эта ссылка для входа устарела. Нажмите «Войти через Telegram» в приложении ещё раз.",
        "cmd_start": "Открыть курс",
        "cmd_language": "Сменить язык",
        "cmd_donate": "Поддержать проект",
        "cmd_terms": "Условия оплаты",
        "cmd_paysupport": "Помощь с оплатой",
        "buy_title": "German Morning — полный доступ",
        "buy_desc": "Все уроки A1–B2, диалоги, идиомы, книги, новости, история, земли, автошкола и тест LiD — навсегда.",
        "buy_label": "Полный доступ навсегда",
        "buy_thanks": (
            "🎉 <b>Спасибо за покупку!</b>\n\n"
            "Полный доступ к German Morning открыт навсегда: все уроки, диалоги, "
            "книги и разделы курса. Если приложение уже открыто, замки снимутся "
            "сами через несколько секунд.\n\n"
            "Приятной учёбы! 🇩🇪"
        ),
        "pc_owned": "У вас уже есть полный доступ — платить ещё раз не нужно.",
        "pc_bad": "Этот счёт устарел. Откройте покупку в приложении заново.",
        "terms": (
            "📄 <b>Условия оплаты German Morning</b>\n\n"
            "• «Полный доступ навсегда» — разовая покупка за Telegram Stars. Открывает "
            "все уроки A1–B2, диалоги, идиомы, книги, новости, историю, праздники, земли, "
            "автошколу и тест Leben in Deutschland — включая то, что появится позже.\n"
            "• Доступ привязан к вашему аккаунту Telegram и работает в мини-приложении курса.\n"
            "• Пожертвования (донаты) — добровольная поддержка, доступа они не дают.\n"
            "• Если оплата прошла, а доступ не открылся, или что-то не работает — "
            "напишите /paysupport: разберёмся и при необходимости вернём звёзды.\n\n"
            "Оплачивая, вы соглашаетесь с этими условиями."
        ),
        "paysupport": (
            "🛟 <b>Помощь с оплатой</b>\n\n"
            "Проблема с покупкой или нужен возврат? Напишите @ObiVan1978 — "
            "укажите дату покупки и ваш ID: <code>{uid}</code>. Ответим как можно скорее."
        ),
        "bcast_legacy": (
            "🎁 <b>{name}, спасибо, что ты с German Morning с самого начала!</b>\n\n"
            "Курс становится платным для новых пользователей. Для тебя всё, что есть "
            "в курсе сейчас, остаётся бесплатным — навсегда. Ничего делать не нужно.\n\n"
            "Если курс тебе помогает, расскажи о нём друзьям, которые учат немецкий, — "
            "это лучшая поддержка 🙏"
        ),
        "bcast_share_btn": "📤 Рассказать друзьям",
        "bcast_share_text": "German Morning — немецкий для жизни в Германии, прямо в Telegram",
    },
    "uk": {
        "welcome": (
            "👋 <b>Привіт, {name}!</b>\n\n"
            "Радий бачити тебе тут — ти щойно зробив чудовий вибір! 🎉\n\n"
            "<b>🇩🇪 German Morning</b> — інтерактивний курс німецької від A1 до B2 "
            "просто тут, у Telegram.\n\n"
            "📚 68 уроків (A1 — 20, A2 — 20, B1 — 14, B2 — 14) · 🔊 озвучення · "
            "✏️ вправи · 🃏 флешкартки · 🔥 стрики\n\n"
            "💬 <b>Діалоги</b> — живі сценки з життя в Німеччині, A1–B2.\n"
            "🔤 <b>Словник</b> — усі слова курсу з перекладом та озвученням.\n"
            "📖 <b>Книжки</b> і 📰 <b>новини</b> німецькою — з перекладом кожного "
            "речення, підказками над словами та озвученням.\n"
            "🚗 <b>Автошкола</b> — німецька для іспиту на права: правила і знаки, "
            "діалоги з інструктором і ситуації на дорозі в анімації.\n\n"
            "Натисни кнопку нижче — і вперед! 👇"
        ),
        "friend": "друже",
        "open": "🇩🇪 Відкрити курс",
        "menu": "Курс",
        "donate_btn": "❤️ Підтримати проєкт",
        "lang_btn": "🌐 Мова",
        "donate": (
            "❤️ <b>Підтримати German Morning</b>\n\n"
            "German Morning — німецька для життя в Німеччині. Ваша підтримка "
            "зірками допомагає додавати нові уроки, озвучення та книжки. Дякуємо! 🙏\n\n"
            "Оберіть кількість зірок:"
        ),
        "crypto_btn": "💎 Криптовалюта",
        "crypto": (
            "💎 <b>Підтримати криптовалютою</b>\n\n"
            "Натисніть на адресу, щоб скопіювати її. Надсилайте тільки "
            "в зазначеній мережі — переказ в іншій мережі може загубитися.\n\n"
            "{wallets}\n\n"
            "Дякуємо за підтримку! 🙏"
        ),
        "invoice_title": "Підтримка German Morning",
        "invoice_desc": "Дякуємо за підтримку проєкту на {stars} ⭐!",
        "thanks": (
            "🎉 <b>Дякуємо за підтримку!</b>\n\n"
            "Ви підтримали проєкт на {amount} ⭐. "
            "Це дуже допомагає розвитку German Morning! ❤️"
        ),
        "lang_set": "✅ Мова: Українська",
        "wl_ask": (
            "🔑 <b>Вхід у German Morning поза Telegram</b>\n\n"
            "Застосунок на телефоні (з іконки) або в браузері просить ваш доступ: "
            "покупки й «давній користувач». Натисніть кнопку, якщо це ви, — "
            "потім поверніться в застосунок."
        ),
        "wl_btn": "✅ Так, це я — увійти",
        "wl_ok": "✅ Готово! Поверніться в застосунок — замки зникнуть за кілька секунд.",
        "wl_old": "Це посилання для входу застаріло. Натисніть «Увійти через Telegram» у застосунку ще раз.",
        "cmd_start": "Відкрити курс",
        "cmd_language": "Змінити мову",
        "cmd_donate": "Підтримати проєкт",
        "cmd_terms": "Умови оплати",
        "cmd_paysupport": "Допомога з оплатою",
        "buy_title": "German Morning — повний доступ",
        "buy_desc": "Усі уроки A1–B2, діалоги, ідіоми, книжки, новини, історія, землі, автошкола й тест LiD — назавжди.",
        "buy_label": "Повний доступ назавжди",
        "buy_thanks": (
            "🎉 <b>Дякуємо за покупку!</b>\n\n"
            "Повний доступ до German Morning відкрито назавжди: усі уроки, діалоги, "
            "книжки й розділи курсу. Якщо застосунок уже відкритий, замки зникнуть "
            "самі за кілька секунд.\n\n"
            "Приємного навчання! 🇩🇪"
        ),
        "pc_owned": "У вас уже є повний доступ — платити ще раз не потрібно.",
        "pc_bad": "Цей рахунок застарів. Відкрийте покупку в застосунку заново.",
        "terms": (
            "📄 <b>Умови оплати German Morning</b>\n\n"
            "• «Повний доступ назавжди» — разова покупка за Telegram Stars. Відкриває "
            "усі уроки A1–B2, діалоги, ідіоми, книжки, новини, історію, свята, землі, "
            "автошколу й тест Leben in Deutschland — зокрема те, що з’явиться пізніше.\n"
            "• Доступ прив’язаний до вашого акаунта Telegram і працює в міні-застосунку курсу.\n"
            "• Пожертви (донати) — добровільна підтримка, доступу вони не дають.\n"
            "• Якщо оплата пройшла, а доступ не відкрився, або щось не працює — "
            "напишіть /paysupport: розберемося й за потреби повернемо зірки.\n\n"
            "Оплачуючи, ви погоджуєтеся з цими умовами."
        ),
        "paysupport": (
            "🛟 <b>Допомога з оплатою</b>\n\n"
            "Проблема з покупкою або потрібне повернення? Напишіть @ObiVan1978 — "
            "вкажіть дату покупки й ваш ID: <code>{uid}</code>. Відповімо якнайшвидше."
        ),
        "bcast_legacy": (
            "🎁 <b>{name}, дякуємо, що ти з German Morning від самого початку!</b>\n\n"
            "Курс стає платним для нових користувачів. Для тебе все, що є "
            "в курсі зараз, залишається безкоштовним — назавжди. Нічого робити не потрібно.\n\n"
            "Якщо курс тобі допомагає, розкажи про нього друзям, які вчать німецьку, — "
            "це найкраща підтримка 🙏"
        ),
        "bcast_share_btn": "📤 Розповісти друзям",
        "bcast_share_text": "German Morning — німецька для життя в Німеччині, просто в Telegram",
    },
    # Пробная версия: недостающие ключи (донат, крипта) берутся из ru.
    "ar": {
        "welcome": (
            "👋 <b>أهلًا {name}!</b>\n\n"
            "<b>🇩🇪 German Morning</b> — دورة تفاعلية لتعلّم اللغة الألمانية "
            "من A1 إلى B2 مباشرة هنا في Telegram.\n\n"
            "📚 68 درسًا (A1 — 20، A2 — 20، B1 — 14، B2 — 14) · 🔊 نطق · ✏️ تمارين\n\n"
            "💬 <b>حوارات</b> من الحياة اليومية في ألمانيا.\n"
            "📖 <b>كتب</b> و📰 <b>أخبار</b> بالألمانية مع ترجمة كل جملة وتلميحات فوق الكلمات ونطق.\n"
            "🚗 <b>مدرسة القيادة</b> — الألمانية لامتحان رخصة القيادة: القواعد واللافتات "
            "وحوارات مع المدرّب ومواقف على الطريق بالرسوم المتحركة.\n\n"
            "💬 يسعدنا سماع رأيك — اكتب لنا: @ObiVan1978\n\n"
            "اضغط الزر أدناه وابدأ! 👇"
        ),
        "friend": "صديقي",
        "open": "🇩🇪 افتح الدورة",
        "menu": "الدورة",
        "donate_btn": "❤️ ادعم المشروع",
        "lang_btn": "🌐 اللغة",
        "lang_set": "✅ اللغة: العربية (نسخة تجريبية)",
        "wl_ask": (
            "🔑 <b>الدخول إلى German Morning خارج Telegram</b>\n\n"
            "التطبيق على الهاتف (من الأيقونة) أو في المتصفح يطلب وصولك: "
            "المشتريات وصفة «مستخدم قديم». اضغط الزر إن كنت أنت، "
            "ثم عُد إلى التطبيق."
        ),
        "wl_btn": "✅ نعم، هذا أنا — دخول",
        "wl_ok": "✅ تم! عُد إلى التطبيق — ستختفي الأقفال خلال ثوانٍ.",
        "wl_old": "انتهت صلاحية رابط الدخول هذا. اضغط «الدخول عبر Telegram» في التطبيق مرة أخرى.",
        "cmd_start": "افتح الدورة",
        "cmd_language": "تغيير اللغة",
        "cmd_donate": "ادعم المشروع",
        "cmd_terms": "شروط الدفع",
        "cmd_paysupport": "مساعدة في الدفع",
        "buy_title": "German Morning — وصول كامل",
        "buy_desc": "جميع دروس A1–B2 والحوارات والتعابير والكتب والأخبار والتاريخ والولايات ومدرسة القيادة واختبار LiD — مدى الحياة.",
        "buy_label": "وصول كامل مدى الحياة",
        "buy_thanks": (
            "🎉 <b>شكرًا على الشراء!</b>\n\n"
            "فُتح لك الوصول الكامل إلى German Morning مدى الحياة: جميع الدروس والحوارات "
            "والكتب وأقسام الدورة. إذا كان التطبيق مفتوحًا، ستختفي الأقفال تلقائيًا "
            "خلال ثوانٍ.\n\n"
            "تعلّمًا ممتعًا! 🇩🇪"
        ),
        "pc_owned": "لديك وصول كامل بالفعل — لا حاجة إلى الدفع مرة أخرى.",
        "pc_bad": "انتهت صلاحية هذه الفاتورة. افتح الشراء من التطبيق من جديد.",
        "terms": (
            "📄 <b>شروط الدفع في German Morning</b>\n\n"
            "• «وصول كامل مدى الحياة» — شراء لمرة واحدة بنجوم Telegram. يفتح جميع دروس "
            "A1–B2 والحوارات والتعابير والكتب والأخبار والتاريخ والأعياد والولايات ومدرسة القيادة "
            "واختبار Leben in Deutschland، بما في ذلك ما سيُضاف لاحقًا.\n"
            "• الوصول مرتبط بحسابك في Telegram ويعمل داخل التطبيق المصغّر للدورة.\n"
            "• التبرعات دعم طوعي ولا تمنح وصولًا.\n"
            "• إذا تمّ الدفع ولم يُفتح الوصول، أو واجهت أي مشكلة — اكتب /paysupport "
            "وسنحلّ الأمر، ونعيد النجوم عند الحاجة.\n\n"
            "بإتمام الدفع فإنك توافق على هذه الشروط."
        ),
        "paysupport": (
            "🛟 <b>مساعدة في الدفع</b>\n\n"
            "مشكلة في الشراء أو تحتاج إلى استرداد؟ اكتب إلى @ObiVan1978 — "
            "واذكر تاريخ الشراء ومعرّفك: <code>{uid}</code>. سنردّ في أقرب وقت."
        ),
        "bcast_legacy": (
            "🎁 <b>{name}، شكرًا لأنك مع German Morning منذ البداية!</b>\n\n"
            "تصبح الدورة مدفوعة للمستخدمين الجدد. أما أنت، فكل ما في الدورة الآن "
            "يبقى متاحًا لك بلا مقابل — مدى الحياة. لا تحتاج إلى فعل أي شيء.\n\n"
            "إذا كانت الدورة تساعدك، فأخبر عنها أصدقاءك الذين يتعلّمون الألمانية — "
            "فهذا أفضل دعم 🙏"
        ),
        "bcast_share_btn": "📤 أخبر أصدقاءك",
        "bcast_share_text": "German Morning — الألمانية للحياة في ألمانيا، مباشرة في Telegram",
    },
}

CHOOSE_TEXT = (
    "🌐 <b>Выберите язык · Оберіть мову · اختر اللغة</b>\n\n"
    "На этом языке будут переводы, объяснения и интерфейс курса.\n"
    "Цією мовою будуть переклади, пояснення та інтерфейс курсу."
)
AR_SOON_ALERT = (
    "🚧 العربية — قيد التطوير\n\n"
    "Арабский язык в разработке — скоро будет!\n"
    "Арабська мова в розробці — незабаром буде!"
)


def tr(lang, key, **kw):
    text = T.get(lang, T["ru"]).get(key) or T["ru"][key]
    return text.format(**kw) if kw else text


def default_lang(user):
    """Язык по умолчанию — из настроек Telegram (uk → uk, ar → ar), иначе ru."""
    code = str((user or {}).get("language_code") or "").lower()[:2]
    return code if code in LANGS else "ru"


def read_lang(uid):
    """Сохранённый выбор: {"lang": "uk", "ts": <ms>} или None."""
    res = _upstash(["GET", f"dm:lang:{uid}"])
    if not res or res.get("result") in (None, "null"):
        return None
    try:
        rec = json.loads(res["result"])
    except (ValueError, TypeError):
        return None
    if isinstance(rec, dict) and rec.get("lang") in LANGS:
        return {"lang": rec["lang"], "ts": int(_num(rec.get("ts")))}
    return None


def write_lang(uid, lang, ts=None):
    """Last-write-wins: более старый ts не перетирает свежий выбор.
    Возвращает действующую запись или None, если хранилище недоступно."""
    if lang not in LANGS:
        return None
    ts = int(_num(ts) or time.time() * 1000)
    cur = read_lang(uid)
    if cur and cur["ts"] > ts:
        return cur
    rec = {"lang": lang, "ts": ts}
    res = _upstash(["SET", f"dm:lang:{uid}", json.dumps(rec)])
    return rec if res and res.get("result") == "OK" else None


def user_lang(user):
    """(lang, ts) пользователя: сохранённый выбор или язык Telegram (ts=0)."""
    rec = read_lang(user.get("id")) if user and user.get("id") else None
    if rec:
        return rec["lang"], rec["ts"]
    return default_lang(user), 0


def app_url(lang, ts):
    """Ссылка на мини-апп с выбранным языком. lts — время выбора: приложение
    сравнивает его со своим и не даёт старой кнопке перебить новый выбор."""
    sep = "&" if "?" in APP_URL else "?"
    return f"{APP_URL}{sep}lang={lang}&lts={int(ts)}"


def lang_kb():
    return {"inline_keyboard": [
        [{"text": "Русский", "callback_data": "lang:ru"}],
        [{"text": "🇺🇦 Українська", "callback_data": "lang:uk"}],
        [{"text": "🇸🇦 العربية · نسخة تجريبية", "callback_data": "lang:ar"}],
    ]}


def welcome_kb(lang, ts):
    return {"inline_keyboard": [
        [{"text": tr(lang, "open"), "web_app": {"url": app_url(lang, ts)}}],
        [{"text": tr(lang, "donate_btn"), "callback_data": "donate"}],
        [{"text": tr(lang, "lang_btn"), "callback_data": "lang"}],
    ]}


def donate_kb(lang="ru"):
    rows = [[{"text": f"⭐ {n}", "callback_data": f"donate:{n}"}] for n in DONATE_TIERS]
    rows.append([{"text": tr(lang, "crypto_btn"), "callback_data": "donate_crypto"}])
    return {"inline_keyboard": rows}


def set_menu_button(chat_id, lang, ts):
    """Кнопка меню чата тоже открывает приложение на выбранном языке."""
    return tg("setChatMenuButton", {
        "chat_id": chat_id,
        "menu_button": {
            "type": "web_app",
            "text": tr(lang, "menu"),
            "web_app": {"url": app_url(lang, ts)},
        },
    })


def set_commands(chat_id, lang, admin=False):
    """Меню команд «/» этого чата — на выбранном языке; владельцу — ещё /admin, /stats и /refund."""
    commands = [
        {"command": "start", "description": tr(lang, "cmd_start")},
        {"command": "language", "description": tr(lang, "cmd_language")},
        {"command": "donate", "description": tr(lang, "cmd_donate")},
        {"command": "terms", "description": tr(lang, "cmd_terms")},
        {"command": "paysupport", "description": tr(lang, "cmd_paysupport")},
    ]
    if admin:
        commands.append({"command": "admin", "description": "Панель владельца (только для вас)"})
        commands.append({"command": "stats", "description": "Пользователи бота (только для вас)"})
        commands.append({"command": "refund", "description": "Возврат покупки: /refund <ID>"})
    return tg("setMyCommands", {
        "commands": commands,
        "scope": {"type": "chat", "chat_id": chat_id},
    })


def send_lang_choice(chat_id):
    tg("sendMessage", {
        "chat_id": chat_id,
        "text": CHOOSE_TEXT,
        "parse_mode": "HTML",
        "reply_markup": lang_kb(),
    })


def send_welcome(chat_id, first_name, lang, ts):
    tg("sendMessage", {
        "chat_id": chat_id,
        "text": tr(lang, "welcome", name=first_name or tr(lang, "friend")),
        "parse_mode": "HTML",
        "reply_markup": welcome_kb(lang, ts),
    })


def send_donate(chat_id, lang="ru"):
    tg("sendMessage", {
        "chat_id": chat_id,
        "text": tr(lang, "donate"),
        "parse_mode": "HTML",
        "reply_markup": donate_kb(lang),
    })


def crypto_text(lang="ru"):
    wallets = "\n\n".join(
        f"{icon} <b>{name}</b> · {net}\n<code>{addr}</code>"
        for icon, name, net, addr in CRYPTO_WALLETS
    )
    return tr(lang, "crypto", wallets=wallets)


def send_crypto(chat_id, lang="ru"):
    tg("sendMessage", {
        "chat_id": chat_id,
        "text": crypto_text(lang),
        "parse_mode": "HTML",
    })


def send_invoice(chat_id, stars, lang="ru"):
    tg("sendInvoice", {
        "chat_id": chat_id,
        "title": tr(lang, "invoice_title"),
        "description": tr(lang, "invoice_desc", stars=stars),
        "payload": f"donate_{stars}",
        "currency": "XTR",
        "prices": [{"label": f"{stars} Stars", "amount": stars}],
    })


# ══════════════════════════════════════════════════════
#  База пользователей (Upstash Redis)
#
#  Кто хоть раз написал боту, нажал в нём кнопку или открыл мини-апп
#  внутри Telegram, попадает сюда сразу:
#    dm:users           SET  — все ID
#    dm:users:joined    ZSET — ID → первый визит (мс): «новые за сутки/неделю»
#    dm:users:seen      ZSET — ID → последний визит (мс): «активные»
#    dm:users:blocked   SET  — заблокировали бота (апдейт my_chat_member)
#    dm:user:<ID>       HASH — id, first_name, last_name, username, tg_lang,
#                              first_seen, last_seen, via, last_via, source, status
#    dm:admins          SET  — чаты админов: им приходит «🆕 новый пользователь»
#    dm:admin:mute      SET  — админы, выключившие уведомления (кнопка 🔔 под /stats)
#
#  Админ — ID из ADMIN_IDS; если ID не настроены, @username из ADMIN_USERNAMES. Username
#  в апдейте подставляет сам Telegram, подделать его нельзя; ID надёжнее —
#  его бот показывает в /stats, чтобы можно было вписать в ADMIN_IDS.
# ══════════════════════════════════════════════════════

ADMIN_IDS = {s.strip() for s in os.environ.get("ADMIN_IDS", "").split(",") if s.strip()}
ADMIN_USERNAMES = {s.strip().lstrip("@").lower()
                   for s in os.environ.get("ADMIN_USERNAMES", "ObiVan1978").split(",") if s.strip()}
DAY_MS = 24 * 60 * 60 * 1000
USER_FIELDS = ("first_name", "last_name", "username")


def _now_ms():
    return int(time.time() * 1000)


def is_admin(user):
    if not user or not user.get("id"):
        return False
    if ADMIN_IDS:
        return str(user["id"]) in ADMIN_IDS
    return str(user.get("username") or "").lower() in ADMIN_USERNAMES


def _upstash_pipe(commands):
    """Несколько команд Redis одним запросом. Список {"result": …} или None."""
    if not UPSTASH_URL or not UPSTASH_TOK or not commands:
        return None
    req = urllib.request.Request(
        UPSTASH_URL + "/pipeline",
        data=json.dumps(commands).encode("utf-8"),
        headers={"Authorization": f"Bearer {UPSTASH_TOK}",
                 "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            res = json.loads(r.read().decode("utf-8"))
            return res if isinstance(res, list) else None
    except Exception:  # noqa: BLE001
        return None


def _results(res, n):
    """Результаты конвейера по порядку; при сбое — None на каждом месте."""
    if not res:
        return [None] * n
    return [(r or {}).get("result") if isinstance(r, dict) else None for r in res] + [None] * (n - len(res))


def _hash(flat):
    """HGETALL → dict (Upstash отдаёт плоский список [k, v, k, v, …])."""
    if isinstance(flat, dict):
        return flat
    if not isinstance(flat, list):
        return {}
    return {flat[i]: flat[i + 1] for i in range(0, len(flat) - 1, 2)}


def track_user(user, via, source=""):
    """Записать визит. via: "bot" | "app". True — если человек новый."""
    if not user or not user.get("id") or user.get("is_bot"):
        return False
    uid = str(user["id"])
    now = str(_now_ms())
    key = f"dm:user:{uid}"
    fields = ["id", uid, "tg_lang", str(user.get("language_code") or ""),
              "last_seen", now, "last_via", via, "status", "active"]
    for f in USER_FIELDS:
        fields += [f, str(user.get(f) or "")]
    cmds = [
        ["SADD", "dm:users", uid],
        ["HSET", key] + fields,
        ["HSETNX", key, "first_seen", now],
        ["HSETNX", key, "via", via],
        ["ZADD", "dm:users:joined", "NX", now, uid],
        ["ZADD", "dm:users:seen", now, uid],
        ["SREM", "dm:users:blocked", uid],
    ]
    if source:
        cmds.append(["HSETNX", key, "source", source[:64]])
    # SCARD — в том же конвейере, что и SADD: отдельный запрос на чтение Upstash
    # может отдать с реплики, ещё не видевшей запись, — и номер повторялся.
    cmds.append(["SCARD", "dm:users"])
    res = _results(_upstash_pipe(cmds), len(cmds))
    is_new = res[0] == 1
    if is_new:
        notify_admins_new(user, via, source, res[-1])
    return is_new


def mark_blocked(user, blocked):
    """my_chat_member: человек заблокировал бота (kicked) или вернулся."""
    if not user or not user.get("id"):
        return
    uid = str(user["id"])
    if blocked:
        _upstash_pipe([["SADD", "dm:users:blocked", uid],
                       ["HSET", f"dm:user:{uid}", "status", "blocked", "blocked_at", str(_now_ms())]])
    else:
        track_user(user, "bot")


def _html(s):
    return str(s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _tz():
    try:
        from zoneinfo import ZoneInfo
        return ZoneInfo("Europe/Berlin")
    except Exception:  # noqa: BLE001 — нет tzdata в рантайме
        return None


def _fmt_ts(ms, with_year=False):
    import datetime
    try:
        ms = int(float(ms))
    except (TypeError, ValueError):
        return "—"
    tz = _tz()
    dt = datetime.datetime.fromtimestamp(ms / 1000, tz or datetime.timezone.utc)
    s = dt.strftime("%d.%m.%Y %H:%M" if with_year else "%d.%m %H:%M")
    return s if tz else s + " UTC"


VIA_RU = {"bot": "бот", "app": "мини-апп", "import": "перенесён"}


def user_line(u, lang=None, full=False):
    """Одна строка о пользователе для /stats и уведомлений (HTML)."""
    name = " ".join(x for x in (u.get("first_name"), u.get("last_name")) if x) or "без имени"
    uid = str(u.get("id") or "")
    # Ссылка на профиль: открывается в Telegram и без @username
    parts = [f'<a href="tg://user?id={uid}"><b>{_html(name)}</b></a>' if uid.isdigit()
             else f"<b>{_html(name)}</b>"]
    if u.get("username"):
        parts.append("@" + _html(u["username"]))
    parts.append(f"<code>{_html(u.get('id'))}</code>")
    tail = []
    if lang:
        tail.append(lang)
    elif u.get("tg_lang"):
        tail.append(_html(u["tg_lang"]))
    tail.append(VIA_RU.get(u.get("via"), _html(u.get("via") or "")))
    if u.get("source") and u.get("source") not in ("app", "import"):
        tail.append("/start " + _html(u["source"]))
    if u.get("status") == "blocked":
        tail.append("🚫 заблокировал бота")
    line = " · ".join(parts) + "\n    " + " · ".join(t for t in tail if t)
    if full:
        line = _fmt_ts(u.get("first_seen")) + " — " + line
    return line


def notify_admins_new(user, via, source="", total=None):
    admins, muted = _results(_upstash_pipe([
        ["SMEMBERS", "dm:admins"], ["SMEMBERS", "dm:admin:mute"]]), 2)
    targets = [a for a in (admins or []) if a not in set(muted or [])]
    if not targets:
        return
    u = {"id": user.get("id"), "via": via, "source": source,
         "tg_lang": user.get("language_code") or ""}
    for f in USER_FIELDS:
        u[f] = user.get(f) or ""
    text = f"🆕 <b>Новый пользователь</b> (№{total or '?'})\n" + user_line(u)
    for chat in targets:
        chat = int(chat) if str(chat).lstrip("-").isdigit() else chat
        tg("sendMessage", {"chat_id": chat, "text": text, "parse_mode": "HTML",
                           "disable_notification": False})


def _users_by_ids(ids):
    """HGETALL для списка ID одним запросом."""
    if not ids:
        return []
    res = _results(_upstash_pipe([["HGETALL", f"dm:user:{i}"] for i in ids]), len(ids))
    out = []
    for i, flat in zip(ids, res):
        u = _hash(flat)
        u.setdefault("id", i)
        out.append(u)
    return out


def _app_langs(ids):
    """Язык интерфейса, выбранный в боте/приложении (dm:lang:<ID>)."""
    if not ids:
        return {}
    res = _results(_upstash_pipe([["GET", f"dm:lang:{i}"] for i in ids]), len(ids))
    out = {}
    for i, raw in zip(ids, res):
        try:
            rec = json.loads(raw) if raw else None
            if isinstance(rec, dict) and rec.get("lang"):
                out[i] = rec["lang"]
        except (TypeError, ValueError):
            pass
    return out


STATS_HELP = (
    "<b>Кнопки:</b>\n"
    "👥 — новые пользователи по дате прихода: имя, @username, язык, откуда пришёл\n"
    "📄 — все пользователи одним файлом для Excel\n"
    "🔔/🔕 — присылать ли мне сообщение о каждом новом пользователе\n"
    "📥 — один раз: добавить тех, кто пользовался ботом до появления базы\n"
    "📸 — запуск платного доступа: фиксирует момент запуска; все, кто пришёл раньше, "
    "получают бесплатный доступ навсегда (legacy). До нажатия пейвол выключен\n"
    "🧪 — проверить покупку на себе: временно убрать себя из legacy и вернуть\n"
    "/refund ID — вернуть звёзды за покупку и снять доступ\n"
    "🚫 — кто заблокировал бота\n"
    "📣 — письмо-благодарность legacy-пользователям (каждому один раз, сначала предпросмотр)\n"
    "🛠 — панель владельца (/admin)"
)


def stats_kb(muted, launched=False, me_legacy=True):
    """Инлайн-кнопки под /stats: вместо отдельных команд."""
    pay = [[{"text": "📸 Снимок legacy" if launched else "📸 Запуск: снимок legacy",
             "callback_data": "adm:legacy"}]]
    if launched:
        pay.append([{"text": "🧪 Тест: убрать меня из legacy" if me_legacy else "↩️ Вернуть меня в legacy",
                     "callback_data": "adm:me:off" if me_legacy else "adm:me:on"}])
    return {"inline_keyboard": pay + [
        [{"text": "👥 Последние 20", "callback_data": "adm:users:20"},
         {"text": "👥 Последние 100", "callback_data": "adm:users:100"}],
        [{"text": "📄 Скачать всех (CSV)", "callback_data": "adm:export"}],
        [{"text": "🔔 Включить уведомления" if muted else "🔕 Выключить уведомления",
          "callback_data": "adm:notify:on" if muted else "adm:notify:off"}],
        [{"text": "📥 Перенести старых пользователей", "callback_data": "adm:import"}],
        [{"text": "🚫 Заблокировали бота", "callback_data": "adm:blocked"}],
        [{"text": "🔄 Обновить", "callback_data": "adm:stats"},
         {"text": "🛠 Меню", "callback_data": "adm:menu"}],
    ]}


BACK_KB = {"inline_keyboard": [[{"text": "⬅️ К статистике", "callback_data": "adm:stats"},
                                {"text": "🛠 Меню", "callback_data": "adm:menu"}]]}
MENU_KB = {"inline_keyboard": [[{"text": "⬅️ Меню", "callback_data": "adm:menu"}]]}


def _show(chat_id, text, kb, message_id=None):
    """Обновить сообщение с кнопками на месте или прислать новое."""
    if message_id:
        res = tg("editMessageText", {"chat_id": chat_id, "message_id": message_id, "text": text,
                                     "parse_mode": "HTML", "disable_web_page_preview": True,
                                     "reply_markup": kb})
        # «message is not modified» — данные не изменились, это не ошибка
        if res.get("ok") or "not modified" in str(res.get("description", "")):
            return
    tg("sendMessage", {"chat_id": chat_id, "text": text, "parse_mode": "HTML",
                       "disable_web_page_preview": True, "reply_markup": kb})


# ── Панель владельца (/admin) ─────────────────────────

ADMIN_HELP = (
    "📋 <b>Все команды</b>\n\n"
    "<b>Владельцу</b> (у других пользователей их нет):\n"
    "/admin — панель владельца с кнопками\n"
    "/stats — сводка: пользователи и платный доступ\n"
    "/refund ID — вернуть звёзды за покупку и снять доступ\n\n"
    "<b>Всем пользователям</b>:\n"
    "/start — открыть курс\n"
    "/language — сменить язык\n"
    "/donate — поддержать проект\n"
    "/terms — условия оплаты\n"
    "/paysupport — помощь с оплатой\n\n"
)


def admin_menu_kb(muted):
    return {"inline_keyboard": [
        [{"text": "📊 Статистика", "callback_data": "adm:stats"}],
        [{"text": "👥 Новые: 20", "callback_data": "adm:users:20"},
         {"text": "👥 Новые: 100", "callback_data": "adm:users:100"}],
        [{"text": "🚫 Заблокировали бота", "callback_data": "adm:blocked"}],
        [{"text": "📄 Все пользователи (CSV)", "callback_data": "adm:export"}],
        [{"text": "💳 Платный доступ", "callback_data": "adm:pay"}],
        [{"text": "📣 Письмо legacy-пользователям", "callback_data": "adm:bcast"}],
        [{"text": "🔔 Включить уведомления" if muted else "🔕 Выключить уведомления",
          "callback_data": "adm:notify:on:menu" if muted else "adm:notify:off:menu"}],
        [{"text": "📥 Перенести старых пользователей", "callback_data": "adm:import"}],
        [{"text": "📋 Все команды", "callback_data": "adm:help"}],
    ]}


def send_admin_menu(chat_id, user, message_id=None):
    _, total, blocked, launch, muted = _results(_upstash_pipe([
        ["SADD", "dm:admins", str(chat_id)],   # кто открыл панель — получает уведомления
        ["SCARD", "dm:users"],
        ["SCARD", "dm:users:blocked"],
        ["GET", "dm:launch_ts"],
        ["SISMEMBER", "dm:admin:mute", str(chat_id)],
    ]), 5)
    if total is None:
        _show(chat_id, "⚠️ База недоступна: в Vercel не подключён Upstash Redis.", None, message_id)
        return
    paid = (f"✅ запущен {_fmt_ts(launch, True)}" if launch
            else "⏸ ещё не запущен — включает «📸 Запуск» в разделе «💳 Платный доступ»")
    text = "\n".join([
        "🛠 <b>Панель владельца</b>",
        f"Пользователей: <b>{total}</b> · заблокировали бота: <b>{blocked or 0}</b>",
        f"Платный доступ: {paid}",
        "Уведомления о новых: " + ("🔕 выключены" if muted else "🔔 включены"),
        "",
        "Выберите раздел 👇",
    ])
    _show(chat_id, text, admin_menu_kb(bool(muted)), message_id)


def send_pay_menu(chat_id, user, message_id=None):
    lines, launched, me_legacy = pay_lines(user.get("id"))
    rows = [[{"text": "📸 Снимок legacy" if launched else "📸 Запуск: снимок legacy",
              "callback_data": "adm:legacy"}]]
    if launched:
        rows.append([{"text": "🧪 Тест: убрать меня из legacy" if me_legacy else "↩️ Вернуть меня в legacy",
                      "callback_data": "adm:me:off:pay" if me_legacy else "adm:me:on:pay"}])
    rows.append([{"text": "⬅️ Меню", "callback_data": "adm:menu"}])
    text = "\n".join([l for l in lines if l] + [
        "", "↩️ Возврат покупки: <code>/refund ID</code> (ID — в списках и CSV)"])
    _show(chat_id, text, {"inline_keyboard": rows}, message_id)


# ── Письмо legacy-пользователям ───────────────────────
#  dm:bcast:legacy1:sent  SET — кому уже отправлено (или занято отправкой):
#                               ID заносится ДО отправки — повтор вебхука или
#                               второе нажатие не пришлют письмо дважды
#  dm:bcast:legacy1:fail  SET — не доставлено (заблокировал бота, удалил аккаунт)

BCAST = "dm:bcast:legacy1"
BCAST_BUDGET = 45          # секунд на пачку: меньше лимитов вебхука и блокировки апдейта
BCAST_PAUSE = 0.04         # ~25 сообщений в секунду — ниже лимита Telegram (30/с)


def bcast_payload(chat_id, lang, name):
    share = "https://t.me/share/url?" + urllib.parse.urlencode({
        "url": "https://t.me/GermanMorningBot?start=share", "text": tr(lang, "bcast_share_text")})
    return {"chat_id": chat_id, "parse_mode": "HTML",
            "text": tr(lang, "bcast_legacy", name=_html(name or tr(lang, "friend"))),
            "reply_markup": {"inline_keyboard": [
                [{"text": tr(lang, "open"), "web_app": {"url": app_url(lang, 0)}}],
                [{"text": tr(lang, "bcast_share_btn"), "url": share}]]}}


def _bcast_state():
    legacy, blocked, sent, failed, launch = _results(_upstash_pipe([
        ["SMEMBERS", "dm:legacy"], ["SMEMBERS", "dm:users:blocked"],
        ["SMEMBERS", BCAST + ":sent"], ["SMEMBERS", BCAST + ":fail"], ["GET", "dm:launch_ts"]]), 5)
    if legacy is None:
        return None
    legacy, blocked, sent, failed = (set(str(i) for i in (x or [])) for x in (legacy, blocked, sent, failed))
    todo = sorted(legacy - blocked - sent)
    return {"legacy": len(legacy), "blocked": len(legacy & blocked), "sent": len(sent - failed),
            "failed": len(failed), "todo": todo, "launch": launch}


def send_bcast_prompt(chat_id, user, message_id=None):
    st = _bcast_state()
    if st is None:
        _show(chat_id, "⚠️ База недоступна.", MENU_KB, message_id)
        return
    if not st["launch"]:
        _show(chat_id, "📣 Письмо legacy-пользователям\n\nСначала запуск: «💳 Платный доступ» → "
                       "«📸 Запуск: снимок legacy». До снимка список legacy пуст.", MENU_KB, message_id)
        return
    lang = user_lang(user)[0]
    lines = ["📣 <b>Письмо legacy-пользователям</b>", "",
             "Каждому — на его языке (ru/uk/ar), с кнопками «Открыть курс» и «Рассказать друзьям»; "
             "друзья приходят в бот с меткой <code>share</code> (видно в /stats).", "",
             "<b>Текст (пример):</b>", tr(lang, "bcast_legacy", name=_html(user.get("first_name") or "Иван")), "",
             f"Legacy: <b>{st['legacy']}</b> · заблокировали бота: {st['blocked']}",
             f"Уже получили: {st['sent']}" + (f" · не доставлено: {st['failed']}" if st["failed"] else ""),
             f"<b>Осталось отправить: {len(st['todo'])}</b>"]
    rows = [[{"text": "👀 Прислать мне пример (ru/uk/ar)", "callback_data": "adm:bcast:test"}]]
    if st["todo"]:
        rows.append([{"text": f"✅ Отправить {len(st['todo'])}", "callback_data": "adm:bcast:go"}])
    rows.append([{"text": "⬅️ Меню", "callback_data": "adm:menu"}])
    _show(chat_id, "\n".join(lines), {"inline_keyboard": rows}, message_id)


def send_bcast_test(chat_id, user):
    for lang in LANGS:
        tg("sendMessage", bcast_payload(chat_id, lang, user.get("first_name")))


def _bcast_send(payload):
    """(доставлено, заблокирован) — с одним повтором при 429 (retry_after)."""
    for _ in range(2):
        res = _tg_http("sendMessage", payload)
        if res.get("ok"):
            return True, False
        code = res.get("error_code", 0)
        if code == 429:
            wait = int((res.get("parameters") or {}).get("retry_after") or 1)
            time.sleep(min(wait, 10))
            continue
        return False, code == 403
    return False, False


def run_bcast(chat_id, budget=BCAST_BUDGET):
    started = time.time()
    st = _bcast_state()
    if st is None or not st["launch"]:
        tg("sendMessage", {"chat_id": chat_id, "text": "⚠️ Рассылка не началась: база недоступна или запуска ещё не было."})
        return
    todo, sent_now, failed_now = st["todo"], 0, 0
    i = 0
    while i < len(todo) and time.time() - started < budget:
        part = todo[i:i + 50]
        i += len(part)
        users = {str(u.get("id")): u for u in _users_by_ids(part)}
        langs = _app_langs(part)
        for uid in part:
            if time.time() - started >= budget:
                break
            claim = _results(_upstash_pipe([["SADD", BCAST + ":sent", uid]]), 1)[0]
            if claim != 1:
                continue          # уже отправлено (или отправляется параллельно)
            u = users.get(uid, {})
            lang = langs.get(uid) or default_lang({"language_code": u.get("tg_lang")})
            ok, blocked = _bcast_send(bcast_payload(int(uid), lang, u.get("first_name")))
            if ok:
                sent_now += 1
            else:
                failed_now += 1
                cmds = [["SADD", BCAST + ":fail", uid]]
                if blocked:
                    cmds += [["SADD", "dm:users:blocked", uid],
                             ["HSET", f"dm:user:{uid}", "status", "blocked", "blocked_at", str(_now_ms())]]
                _upstash_pipe(cmds)
            time.sleep(BCAST_PAUSE)
    after = _bcast_state() or {"sent": "?", "failed": "?", "todo": []}
    left = len(after["todo"])
    text = "\n".join([
        "📣 <b>Рассылка: " + ("пачка отправлена</b>" if left else "готово</b>"),
        f"Сейчас: доставлено <b>{sent_now}</b>" + (f", не доставлено {failed_now}" if failed_now else ""),
        f"Всего получили: <b>{after['sent']}</b>" + (f" · не доставлено: {after['failed']}" if after["failed"] else ""),
        f"Осталось: <b>{left}</b>" + (" — нажмите «▶️ Продолжить»" if left else ""),
    ])
    rows = ([[{"text": f"▶️ Продолжить ({left})", "callback_data": "adm:bcast:go"}]] if left else []) + \
        [[{"text": "⬅️ Меню", "callback_data": "adm:menu"}]]
    tg("sendMessage", {"chat_id": chat_id, "text": text, "parse_mode": "HTML",
                       "reply_markup": {"inline_keyboard": rows}})


def send_blocked(chat_id, limit=500):
    """Кто заблокировал бота: свежие сверху (время блокировки — Германия)."""
    # о блокировке бот узнаёт из апдейта my_chat_member — включаем, если вебхук без него
    tracking = enable_member_updates()
    ids = [str(i) for i in (_results(_upstash_pipe([["SMEMBERS", "dm:users:blocked"]]), 1)[0] or [])]
    note = ("<i>Блокировки бот видит с момента, когда включено отслеживание (my_chat_member); "
            "кто заблокировал раньше, здесь не виден.</i>" if tracking else
            "<i>⚠️ Не удалось включить отслеживание блокировок (my_chat_member) — "
            "проверьте вебхук: /api/webhook?probe=1.</i>")
    if not ids:
        _send_long(chat_id, "🚫 Никто не заблокировал бота 🎉\n\n" + note, MENU_KB)
        return
    users = []
    for k in range(0, len(ids), 200):
        users += _users_by_ids(ids[k:k + 200])
    users.sort(key=lambda u: -int(_num(u.get("blocked_at"))))
    langs = _app_langs([str(u.get("id")) for u in users[:limit]])
    lines = [f"🚫 <b>Заблокировали бота: {len(users)}</b> (время блокировки — Германия)"]
    for u in users[:limit]:
        when = _fmt_ts(u["blocked_at"], True) if u.get("blocked_at") else "дата неизвестна"
        lines.append(when + " — " + user_line(u, langs.get(str(u.get("id")))))
    if len(users) > limit:
        lines.append(f"…и ещё {len(users) - limit} — полный список в CSV (📄)")
    lines += ["", note]
    _send_long(chat_id, "\n".join(lines), MENU_KB)


def send_stats(chat_id, user, message_id=None, limit=10):
    """Сводка + кнопки. message_id — обновить это сообщение, а не слать новое."""
    now = _now_ms()
    total, d1, d7, d30, act1, act7, blocked, recent, muted = _results(_upstash_pipe([
        ["SADD", "dm:admins", str(chat_id)],   # кто смотрит /stats — получает уведомления
        ["SCARD", "dm:users"],
        ["ZCOUNT", "dm:users:joined", str(now - DAY_MS), "+inf"],
        ["ZCOUNT", "dm:users:joined", str(now - 7 * DAY_MS), "+inf"],
        ["ZCOUNT", "dm:users:joined", str(now - 30 * DAY_MS), "+inf"],
        ["ZCOUNT", "dm:users:seen", str(now - DAY_MS), "+inf"],
        ["ZCOUNT", "dm:users:seen", str(now - 7 * DAY_MS), "+inf"],
        ["SCARD", "dm:users:blocked"],
        ["ZREVRANGE", "dm:users:joined", "0", str(limit - 1)],
        ["SISMEMBER", "dm:admin:mute", str(chat_id)],
    ]), 10)[1:]
    if total is None:
        tg("sendMessage", {"chat_id": chat_id,
                           "text": "⚠️ База недоступна: в Vercel не подключён Upstash Redis "
                                   "(нет KV_REST_API_URL/TOKEN или UPSTASH_REDIS_REST_URL/TOKEN)."})
        return
    ids = [str(i) for i in (recent or [])]
    users = _users_by_ids(ids)
    langs = _app_langs(ids)
    lines = [
        "📊 <b>Пользователи бота</b>",
        f"Всего: <b>{total}</b>" + (f" · заблокировали бота: {blocked}" if blocked else ""),
        f"Новых: за сутки <b>{d1}</b> · за 7 дней <b>{d7}</b> · за 30 дней <b>{d30}</b>",
        f"Заходили: за сутки <b>{act1}</b> · за 7 дней <b>{act7}</b>",
        "Уведомления о новых: " + ("🔕 выключены" if muted else "🔔 включены"),
    ]
    pay, launched, me_legacy = pay_lines(user.get("id"))
    lines += pay + [
        "",
        f"<b>Последние {len(users)} новых</b> (время — Германия):" if users else "Пока никого нет.",
    ]
    lines += [user_line(u, langs.get(str(u.get("id"))), full=True) for u in users]
    lines += ["", STATS_HELP, "", f"Ваш ID: <code>{_html(user.get('id'))}</code>"]
    text = "\n".join(lines)[:4000]
    _show(chat_id, text, stats_kb(bool(muted), launched, me_legacy), message_id)


def _send_long(chat_id, text, reply_markup=None):
    """Telegram режет сообщения на 4096 символах — шлём кусками по строкам,
    кнопки — под последним куском."""
    chunks, chunk = [], ""
    for line in text.split("\n"):
        if len(chunk) + len(line) + 1 > 3900:
            chunks.append(chunk)
            chunk = ""
        chunk += line + "\n"
    if chunk.strip():
        chunks.append(chunk)
    for i, c in enumerate(chunks):
        payload = {"chat_id": chat_id, "text": c, "parse_mode": "HTML",
                   "disable_web_page_preview": True}
        if reply_markup and i == len(chunks) - 1:
            payload["reply_markup"] = reply_markup
        tg("sendMessage", payload)


def send_users(chat_id, limit):
    ids = _results(_upstash_pipe([["ZREVRANGE", "dm:users:joined", "0", str(limit - 1)]]), 1)[0] or []
    ids = [str(i) for i in ids]
    users = _users_by_ids(ids)
    langs = _app_langs(ids)
    head = (f"👥 <b>Последние {len(users)} новых пользователей</b> (время — Германия):"
            if users else "👥 Пока никого нет.")
    _send_long(chat_id, "\n".join([head] + [user_line(u, langs.get(str(u.get("id"))), full=True)
                                             for u in users]), BACK_KB)


def tg_upload(method, fields, file_field, filename, content, ctype="text/csv"):
    """multipart/form-data для sendDocument (только stdlib)."""
    if not BOT_TOKEN:
        return {"ok": False}
    boundary = "dm" + hashlib.sha1(str(time.time()).encode()).hexdigest()
    body = b""
    for k, v in fields.items():
        body += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n").encode("utf-8")
    body += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{file_field}\"; "
             f"filename=\"{filename}\"\r\nContent-Type: {ctype}\r\n\r\n").encode("utf-8")
    body += content + f"\r\n--{boundary}--\r\n".encode("utf-8")
    req = urllib.request.Request(API.format(BOT_TOKEN, method), data=body,
                                 headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": str(e)}


def users_csv():
    import csv
    import io
    ids = _results(_upstash_pipe([["ZRANGE", "dm:users:joined", "0", "-1"]]), 1)[0] or []
    ids = [str(i) for i in ids]
    users, langs = [], {}
    for k in range(0, len(ids), 200):
        part = ids[k:k + 200]
        users += _users_by_ids(part)
        langs.update(_app_langs(part))
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(["id", "username", "first_name", "last_name", "tg_lang", "app_lang",
                "first_seen", "last_seen", "via", "source", "status"])
    for u in users:
        uid = str(u.get("id"))
        w.writerow([uid, u.get("username", ""), u.get("first_name", ""), u.get("last_name", ""),
                    u.get("tg_lang", ""), langs.get(uid, ""),
                    _fmt_ts(u.get("first_seen"), True), _fmt_ts(u.get("last_seen"), True),
                    u.get("via", ""), u.get("source", ""), u.get("status", "")])
    # BOM — чтобы Excel открыл кириллицу правильно
    return ("﻿" + buf.getvalue()).encode("utf-8"), len(users)


def send_export(chat_id):
    data, n = users_csv()
    stamp = time.strftime("%Y-%m-%d")
    res = tg_upload("sendDocument", {"chat_id": str(chat_id), "caption": f"Пользователи бота: {n}"},
                    "document", f"deutsch-meister-users-{stamp}.csv", data)
    if not res.get("ok"):
        tg("sendMessage", {"chat_id": chat_id, "text": "⚠️ Не удалось отправить файл: "
                           + str(res.get("description") or res.get("error") or "")})


def _scan_ids(pattern):
    """Все ID из ключей вида dm:lang:<ID> (SCAN, без KEYS)."""
    ids, cursor = set(), "0"
    for _ in range(1000):
        res = _upstash(["SCAN", cursor, "MATCH", pattern, "COUNT", "500"])
        if not res or not isinstance(res.get("result"), list):
            break
        cursor, keys = res["result"][0], res["result"][1]
        for k in keys:
            tail = str(k).rsplit(":", 1)[-1]
            if tail.isdigit():
                ids.add(tail)
        if str(cursor) == "0":
            break
    return ids


def import_old_users(chat_id):
    """Одноразовый перенос: всех, кто уже оставил след в базе (язык, прогресс),
    добавить в dm:users. Имена и username — через getChat (личный чат с ботом)."""
    started = time.time()
    known = set(str(i) for i in (_results(_upstash_pipe([["SMEMBERS", "dm:users"]]), 1)[0] or []))
    lang_ids = _scan_ids("dm:lang:*")
    found = (lang_ids | _scan_ids("dm:progress:*")) - known
    langs = _app_langs(sorted(lang_ids & found))
    added, unnamed, left = 0, 0, 0
    for uid in sorted(found):
        if time.time() - started > 240:   # запас до лимита функции Vercel
            left += 1
            continue
        info = tg("getChat", {"chat_id": int(uid)})
        chat = (info.get("result") or {}) if info.get("ok") else {}
        if not chat:
            unnamed += 1
        ts = None
        raw = _results(_upstash_pipe([["GET", f"dm:lang:{uid}"]]), 1)[0] if uid in langs else None
        try:
            ts = int(json.loads(raw).get("ts") or 0) if raw else None
        except (TypeError, ValueError, AttributeError):
            ts = None
        first = str(ts or _now_ms())
        fields = ["id", uid, "first_seen", first, "last_seen", first, "via", "import",
                  "last_via", "import", "source", "import", "status", "active"]
        for f in USER_FIELDS:
            fields += [f, str(chat.get(f) or "")]
        _upstash_pipe([["SADD", "dm:users", uid], ["HSET", f"dm:user:{uid}"] + fields,
                       ["ZADD", "dm:users:joined", "NX", first, uid],
                       ["ZADD", "dm:users:seen", "NX", first, uid]])
        added += 1
    hook = enable_member_updates()
    text = (f"📥 Перенос завершён: добавлено <b>{added}</b>"
            + (f" (без имени: {unnamed} — заблокировали бота или скрыли профиль)" if unnamed else "")
            + (f"\n⏳ Не успел: {left} — нажмите «📥 Перенести» ещё раз" if left else "")
            + f"\nУже были в базе: {len(known)}"
            + ("\n🔔 Бот теперь узнаёт, кто его заблокировал." if hook else ""))
    tg("sendMessage", {"chat_id": chat_id, "text": text, "parse_mode": "HTML"})


def enable_member_updates():
    """Добавить my_chat_member в allowed_updates вебхука (URL и секрет — прежние)."""
    info = tg("getWebhookInfo", {})
    r = (info.get("result") or {}) if info.get("ok") else {}
    url = r.get("url")
    if not url:
        return False
    want = ["message", "callback_query", "pre_checkout_query", "my_chat_member"]
    if set(want) <= set(r.get("allowed_updates") or []):
        return True
    payload = {"url": url, "allowed_updates": want}
    if WEBHOOK_SECRET:
        payload["secret_token"] = WEBHOOK_SECRET
    return bool(tg("setWebhook", payload).get("ok"))


def handle_admin(cmd, text, chat_id, user):
    """Команды владельца: /admin (панель), /stats (сводка) и /refund <ID>."""
    if cmd == "/admin":
        set_commands(chat_id, user_lang(user)[0], admin=True)
        send_admin_menu(chat_id, user)
        return True
    if cmd == "/refund":
        send_refund_prompt(chat_id, text.split(maxsplit=1)[1].strip() if len(text.split()) > 1 else "")
        return True
    if cmd != "/stats":
        return False
    set_commands(chat_id, user_lang(user)[0], admin=True)
    send_stats(chat_id, user)
    return True


def handle_admin_callback(cq, user):
    """Кнопки панели /admin и сводки /stats (callback_data «adm:…»)."""
    data = cq.get("data", "")
    chat_id = cq["message"]["chat"]["id"]
    message_id = cq["message"].get("message_id")
    if not is_admin(user):
        tg("answerCallbackQuery", {"callback_query_id": cq["id"],
                                   "text": "Эта кнопка только для владельца бота.", "show_alert": True})
        return
    parts = data.split(":")
    action = parts[1] if len(parts) > 1 else ""
    hint = {"users": "Собираю список…", "export": "Готовлю файл…",
            "import": "Переношу старых пользователей…",
            "refund": "Возвращаю звёзды…", "blocked": "Собираю список…",
            "bcast": "Отправляю…" if data == "adm:bcast:go" else ""}.get(action, "")
    tg("answerCallbackQuery", {"callback_query_id": cq["id"], "text": hint})
    if action == "stats":
        send_stats(chat_id, user, message_id)
    elif action == "menu":
        send_admin_menu(chat_id, user, message_id)
    elif action == "pay":
        send_pay_menu(chat_id, user, message_id)
    elif action == "help":
        _show(chat_id, ADMIN_HELP + STATS_HELP, MENU_KB, message_id)
    elif action == "blocked":
        send_blocked(chat_id)
    elif action == "bcast":
        sub = parts[2] if len(parts) > 2 else ""
        if sub == "test":
            send_bcast_test(chat_id, user)
        elif sub == "go":
            run_bcast(chat_id)
        else:
            send_bcast_prompt(chat_id, user, message_id)
    elif action == "users":
        try:
            n = int(parts[2])
        except (IndexError, ValueError):
            n = 20
        send_users(chat_id, max(1, min(n, 300)))
    elif action == "export":
        send_export(chat_id)
    elif action == "notify":
        off = len(parts) > 2 and parts[2] == "off"
        _upstash_pipe([["SADD", "dm:admins", str(chat_id)],
                       ["SADD" if off else "SREM", "dm:admin:mute", str(chat_id)]])
        # кнопка сама покажет новое состояние — там, где её нажали
        if len(parts) > 3 and parts[3] == "menu":
            send_admin_menu(chat_id, user, message_id)
        else:
            send_stats(chat_id, user, message_id)
    elif action == "import":
        import_old_users(chat_id)
    elif action == "legacy":
        if len(parts) > 2 and parts[2] == "yes":
            run_legacy_snapshot(chat_id)
        else:
            send_legacy_prompt(chat_id)
    elif action == "me":
        try:
            PAY.set_legacy(_upstash_pipe, user.get("id"), len(parts) > 2 and parts[2] == "on")
        except PAY.PaymentsUnavailable:
            tg("sendMessage", {"chat_id": chat_id, "text": "⚠️ База недоступна."})
            return
        if len(parts) > 3 and parts[3] == "pay":
            send_pay_menu(chat_id, user, message_id)
        else:
            send_stats(chat_id, user, message_id)
    elif action == "refund" and len(parts) > 2 and parts[2].isdigit():
        run_refund(chat_id, parts[2])


# ══════════════════════════════════════════════════════
#  Платный доступ (Telegram Stars) — логика и ключи Redis в api/payments.py
# ══════════════════════════════════════════════════════

def answer_pre_checkout(pcq):
    """Донаты подтверждаем как раньше. Покупку (payload buy:…) — после
    проверок без хранилища и ОДНОГО быстрого запроса «уже куплено?».
    Хранилище не ответило — подтверждаем: лучше выдать доступ, чем потерять платёж."""
    answer = {"pre_checkout_query_id": pcq["id"], "ok": True}
    payload = str(pcq.get("invoice_payload") or "")
    if payload.startswith("buy:"):
        err = None
        try:
            err = PAY.check_buy(pcq)
            if not err:
                p = PAY.parse_payload(payload)
                res = _upstash(PAY.owns_query(p["uid"], p["product"]), timeout=2)
                if not res or "result" not in res or "error" in res:
                    print("pre_checkout: storage unavailable, accepting")
                elif res["result"] == "forever":
                    err = "owned"
        except Exception as exc:  # noqa: BLE001 — конфиг/хранилище: не теряем платёж
            print("pre_checkout: check failed, accepting:", type(exc).__name__)
            err = None
        if err:
            print("pre_checkout rejected:", err)
            lang = default_lang(pcq.get("from"))
            answer = {"pre_checkout_query_id": pcq["id"], "ok": False,
                      "error_message": tr(lang, "pc_owned" if err == "owned" else "pc_bad")}
    tg("answerPreCheckoutQuery", answer)


def handle_payment(msg):
    """successful_payment: покупка — записать и выдать права (идемпотентно по
    charge_id), донат — сохранить для /stats. Хранилище недоступно —
    TelegramRetry: Telegram пришлёт апдейт ещё раз, платёж не потеряется."""
    sp = msg["successful_payment"]
    user = msg.get("from") or {}
    payload = str(sp.get("invoice_payload") or "")
    charge = sp.get("telegram_payment_charge_id")
    amount = sp.get("total_amount")
    ts = int(msg.get("date") or time.time()) * 1000
    buy = PAY.parse_payload(payload) if payload.startswith("buy:") else None
    if buy and user.get("id"):
        try:
            PAY.record_purchase(_upstash_pipe, charge, user["id"], buy["product"], amount, ts, payload)
        except PAY.PaymentsUnavailable:
            raise TelegramRetry("Purchase not saved")
        except ValueError:
            print("successful_payment without charge id: access NOT granted, uid", user.get("id"))
        lang, lts = user_lang(user)
        tg("sendMessage", {"chat_id": msg["chat"]["id"], "parse_mode": "HTML",
                           "text": tr(lang, "buy_thanks"),
                           "reply_markup": {"inline_keyboard": [[
                               {"text": tr(lang, "open"), "web_app": {"url": app_url(lang, lts)}}]]}})
        return
    if charge and user.get("id"):
        # донат: раньше хранилище здесь не требовалось — сбой не блокирует «спасибо»
        try:
            PAY.record_purchase(_upstash_pipe, charge, user["id"], PAY.DONATE, amount, ts, payload)
        except (PAY.PaymentsUnavailable, ValueError):
            print("donation not saved to stats")
    lang, _ = user_lang(user)
    tg("sendMessage", {
        "chat_id": msg["chat"]["id"],
        "parse_mode": "HTML",
        "text": tr(lang, "thanks", amount=amount),
    })


def _pct(x):
    return "—" if x is None else f"{x * 100:.1f}%".replace(".0%", "%")


def pay_lines(admin_id):
    """Блок «Платный доступ» в /stats: (строки, запущен ли, админ в legacy)."""
    try:
        s = PAY.stats(_upstash_pipe)
        me = _results(_upstash_pipe([["SISMEMBER", "dm:legacy", str(admin_id)]]), 1)[0]
        info = PAY.price_info(s["launch"], _now_ms())
    except (PAY.PaymentsUnavailable, OSError, ValueError, KeyError):
        return ["", "💳 <b>Платный доступ</b>: нет данных (хранилище или data/access.json)"], False, False
    lines = ["", "💳 <b>Платный доступ</b>"]
    if not s["launch"]:
        lines.append("Пейвол выключен: запуск не зафиксирован. Включает кнопка «📸 Запуск».")
        return lines, False, False
    c, u = s["counts"], s["uniq"]
    lines += [
        f"Запуск: {_fmt_ts(s['launch'], True)} · сейчас цена <b>{info['price']} ⭐</b>"
        + (f" (скидка до {_fmt_ts(info['earlyBirdUntil'], True)})" if info["earlyBird"] else ""),
        f"Legacy (бесплатно навсегда): <b>{s['legacy']}</b> · новых после запуска: <b>{s['new']}</b>",
        f"Пейвол видели: <b>{u['paywall_view']}</b> чел. ({c['paywall_view']} показов) · "
        f"нажали «Купить»: {u['paywall_click']} чел. · открыли счёт: {u['invoice_open']} чел.",
        f"Покупки: <b>{s['buys']}</b> на <b>{s['stars_buy']} ⭐</b>"
        + (f" · возвраты: {s['refunds']} ({s['stars_refunded']} ⭐)" if s["refunds"] else ""),
        f"Донаты: {s['donates']} на {s['stars_donate']} ⭐",
        f"Конверсия (купили / видели пейвол): <b>{_pct(s['conversion'])}</b>",
    ]
    if s["views_by_section"]:
        lines.append("Где упёрлись в замок: " + ", ".join(
            f"{k} {v}" for k, v in sorted(s["views_by_section"].items(), key=lambda kv: -kv[1])))
    if not me:
        lines.append("🧪 Вы сейчас НЕ в legacy — видите пейвол как новый пользователь.")
    return lines, True, bool(me)


def send_legacy_prompt(chat_id):
    launch = _results(_upstash_pipe([["GET", "dm:launch_ts"], ["SCARD", "dm:users"]]), 2)
    if launch[1] is None:
        tg("sendMessage", {"chat_id": chat_id, "text": "⚠️ База недоступна."})
        return
    if launch[0]:
        text = (f"📸 Запуск уже зафиксирован: <b>{_fmt_ts(launch[0], True)}</b> (Германия).\n\n"
                "Повторный снимок берёт ту же дату и никого нового в legacy не добавит "
                "(только догонит, если первый снимок прервался).")
        yes = "🔁 Пересчитать по той же дате"
    else:
        text = ("📸 <b>Запуск платного доступа</b>\n\n"
                "Сейчас будет зафиксирован момент запуска. Все, кто пришёл в бот или "
                f"мини-апп ДО этой секунды (сейчас их <b>{launch[1]}</b>), навсегда получат "
                "бесплатный доступ ко всему текущему контенту. Для остальных включится пейвол, "
                "скидка 150 ⭐ — 30 дней.\n\nОтменить запуск нельзя. Запускаем?")
        yes = "✅ Да, запустить"
    tg("sendMessage", {"chat_id": chat_id, "text": text, "parse_mode": "HTML",
                       "reply_markup": {"inline_keyboard": [
                           [{"text": yes, "callback_data": "adm:legacy:yes"}],
                           [{"text": "⬅️ Отмена", "callback_data": "adm:stats"}]]}})


def run_legacy_snapshot(chat_id):
    try:
        r = PAY.snapshot_legacy(_upstash_pipe, _now_ms())
    except PAY.PaymentsUnavailable:
        tg("sendMessage", {"chat_id": chat_id, "text": "⚠️ База недоступна — снимок не сделан, нажмите ещё раз."})
        return
    info = PAY.price_info(r["launch"], _now_ms())
    head = "✅ <b>Платный доступ запущен</b>" if r["first"] else "🔁 <b>Снимок пересчитан</b> (дата запуска прежняя)"
    text = "\n".join([
        head,
        f"Момент запуска: <b>{_fmt_ts(r['launch'], True)}</b> (Германия)",
        f"В legacy: <b>{r['legacy']}</b>" + (f" (добавлено сейчас: {r['added']})" if r["added"] else " (никого нового)"),
        f"Отсечено по дате (пришли после запуска): <b>{r['cut']}</b>",
        f"Всего пользователей: {r['total']}" + (f" · исключены вручную: {r['optout']}" if r["optout"] else ""),
        f"Скидка {info['prices']['earlyBird']} ⭐ до {_fmt_ts(info['earlyBirdUntil'], True)}, "
        f"потом {info['prices']['regular']} ⭐",
    ])
    tg("sendMessage", {"chat_id": chat_id, "text": text, "parse_mode": "HTML", "reply_markup": BACK_KB})


def send_refund_prompt(chat_id, arg):
    if not arg.isdigit():
        tg("sendMessage", {"chat_id": chat_id, "text": "Формат: /refund <ID пользователя> — ID есть в /stats и CSV."})
        return
    product = PAY.load_config()["product"]
    try:
        t = PAY.refund_target(_upstash_pipe, arg, product)
    except PAY.PaymentsUnavailable:
        tg("sendMessage", {"chat_id": chat_id, "text": "⚠️ База недоступна."})
        return
    if not t:
        tg("sendMessage", {"chat_id": chat_id, "text": f"У {arg} нет действующей покупки «{product}»."})
        return
    tg("sendMessage", {"chat_id": chat_id, "parse_mode": "HTML",
                       "text": (f"↩️ Возврат для <code>{arg}</code>: покупка {_fmt_ts(t['ts'], True)} "
                                f"на <b>{t['stars']} ⭐</b>.\nЗвёзды вернутся покупателю, доступ снимется."),
                       "reply_markup": {"inline_keyboard": [
                           [{"text": f"↩️ Вернуть {t['stars']} ⭐ и снять доступ", "callback_data": f"adm:refund:{arg}"}],
                           [{"text": "⬅️ Отмена", "callback_data": "adm:stats"}]]}})


def run_refund(chat_id, uid):
    product = PAY.load_config()["product"]
    try:
        t = PAY.refund_target(_upstash_pipe, uid, product)
    except PAY.PaymentsUnavailable:
        tg("sendMessage", {"chat_id": chat_id, "text": "⚠️ База недоступна — возврат не сделан."})
        return
    if not t:
        tg("sendMessage", {"chat_id": chat_id, "text": f"У {uid} нет действующей покупки — возвращать нечего."})
        return
    res = tg("refundStarPayment", {"user_id": int(uid), "telegram_payment_charge_id": t["charge"]})
    already = "CHARGE_ALREADY_REFUNDED" in str(res.get("description", ""))
    if not res.get("ok") and not already:
        tg("sendMessage", {"chat_id": chat_id, "text": "⚠️ Telegram отказал в возврате: "
                           + str(res.get("description") or res.get("error") or "?")})
        return
    try:
        PAY.revoke(_upstash_pipe, uid, product, t["charge"], _now_ms())
    except PAY.PaymentsUnavailable:
        tg("sendMessage", {"chat_id": chat_id, "text": "⚠️ Звёзды возвращены, но доступ снять не удалось — "
                           f"повторите /refund {uid}."})
        return
    tg("sendMessage", {"chat_id": chat_id, "parse_mode": "HTML", "reply_markup": BACK_KB,
                       "text": (f"✅ Возврат сделан: <b>{t['stars']} ⭐</b> → <code>{uid}</code>"
                                + (" (Telegram: уже был возвращён)" if already else "")
                                + ". Доступ снят.")})


def handle_update(update):
    # Платёжный путь — строго первым: Telegram даёт на pre_checkout_query
    # 10 секунд, иначе платёж отменяется. Никакой код не должен стоять раньше.
    if "pre_checkout_query" in update:
        answer_pre_checkout(update["pre_checkout_query"])
        return

    if "message" in update and "successful_payment" in update["message"]:
        handle_payment(update["message"])
        return

    # Заблокировал бота или вернулся (нужен my_chat_member в allowed_updates)
    if "my_chat_member" in update:
        mcm = update["my_chat_member"]
        if (mcm.get("chat") or {}).get("type") == "private":
            status = (mcm.get("new_chat_member") or {}).get("status")
            mark_blocked(mcm.get("from") or {}, status in ("kicked", "left"))
        return

    if "message" in update:
        msg = update["message"]
        text = (msg.get("text") or "").strip()
        chat_id = msg["chat"]["id"]
        user = msg.get("from") or {}
        first_name = user.get("first_name", "")
        cmd = text.split()[0].split("@")[0] if text else ""
        if (msg.get("chat") or {}).get("type") == "private":
            # source — откуда пришёл: параметр /start (t.me/бот?start=…) или просто «start»
            src = (text[len("/start"):].strip() or "start") if text.startswith("/start") else ""
            if src.startswith("web_"):
                src = "web"   # вход из браузера: код входа — не источник
            track_user(user, "bot", src)
        if is_admin(user) and handle_admin(cmd, text, chat_id, user):
            return
        if text.startswith("/start"):
            arg = text[len("/start"):].strip()
            rec = read_lang(user.get("id")) if user.get("id") else None
            if arg == "donate":
                send_donate(chat_id, rec["lang"] if rec else default_lang(user))
            elif WEBLOGIN_RE.match(arg):
                send_weblogin(chat_id, arg[4:], rec["lang"] if rec else default_lang(user))
            elif rec:
                send_welcome(chat_id, first_name, rec["lang"], rec["ts"])
            else:
                # Язык ещё не выбран — сначала выбор, потом приветствие
                send_lang_choice(chat_id)
        elif text.startswith("/donate"):
            send_donate(chat_id, user_lang(user)[0])
        elif cmd == "/terms":
            tg("sendMessage", {"chat_id": chat_id, "parse_mode": "HTML",
                               "text": tr(user_lang(user)[0], "terms")})
        elif cmd == "/paysupport":
            tg("sendMessage", {"chat_id": chat_id, "parse_mode": "HTML",
                               "text": tr(user_lang(user)[0], "paysupport", uid=user.get("id"))})
        elif cmd in ("/language", "/lang", "/mova", "/yazyk"):
            send_lang_choice(chat_id)
        return

    if "callback_query" in update:
        cq = update["callback_query"]
        data = cq.get("data", "")
        user = cq.get("from") or {}
        chat_id = cq["message"]["chat"]["id"]
        track_user(user, "bot")

        if data.startswith("adm:"):
            handle_admin_callback(cq, user)
            return

        if data.startswith("wl:"):
            confirm_weblogin(cq, user, data[3:])
            return

        if data.startswith("lang:") and data[5:] in LANG_SOON:
            tg("answerCallbackQuery", {"callback_query_id": cq["id"],
                                       "text": AR_SOON_ALERT, "show_alert": True})
            return

        if data.startswith("lang:") and data[5:] in LANGS:
            lang = data[5:]
            rec = write_lang(user.get("id"), lang) if user.get("id") else None
            # хранилище недоступно — всё равно открываем на выбранном языке
            ts = rec["ts"] if rec else int(time.time() * 1000)
            lang = rec["lang"] if rec else lang
            tg("answerCallbackQuery", {"callback_query_id": cq["id"],
                                       "text": tr(lang, "lang_set")})
            set_menu_button(chat_id, lang, ts)
            set_commands(chat_id, lang, admin=is_admin(user))
            send_welcome(chat_id, user.get("first_name", ""), lang, ts)
            return

        tg("answerCallbackQuery", {"callback_query_id": cq["id"]})
        lang = user_lang(user)[0]
        if data == "lang":
            send_lang_choice(chat_id)
        elif data == "donate":
            send_donate(chat_id, lang)
        elif data == "donate_crypto":
            send_crypto(chat_id, lang)
        elif data.startswith("donate:"):
            try:
                send_invoice(chat_id, int(data.split(":", 1)[1]), lang)
            except ValueError:
                pass
        return


# ══════════════════════════════════════════════════════
#  TTS-прокси (Google Translate TTS -> mp3 + CORS)
# ══════════════════════════════════════════════════════

GOOGLE_TTS = "https://translate.google.com/translate_tts"               # client=tw-ob
GOOGLE_TTS_FALLBACK = "https://translate.googleapis.com/translate_tts"  # client=gtx
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0 Safari/537.36")


def _fetch_tts_once(base_url, client, text, tl):
    """Возвращает (audio_bytes, content_type) или (None, error_str)."""
    url = base_url + "?" + urllib.parse.urlencode({
        "ie": "UTF-8", "client": client, "tl": tl, "q": text[:200],
    })
    req = urllib.request.Request(url, headers={
        "User-Agent": UA, "Referer": "https://translate.google.com/",
    })
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            return r.read(), r.headers.get("Content-Type", "audio/mpeg")
    except Exception as e:  # noqa: BLE001
        return None, str(e)


def fetch_tts(text, tl="de"):
    """Возвращает (audio_bytes, content_type, source) или (None, error_str, None).

    source: 'google' (translate.google.com, client=tw-ob) или
    'fallback' (translate.googleapis.com, client=gtx). Запасной источник
    пробуем при не-200 / пустом теле / не-audio content-type основного.
    """
    audio, ct = _fetch_tts_once(GOOGLE_TTS, "tw-ob", text, tl)
    if audio and str(ct).startswith("audio"):
        return audio, ct, "google"
    err1 = ct if audio is None else "bad response: %s, %d bytes" % (ct, len(audio))

    audio, ct = _fetch_tts_once(GOOGLE_TTS_FALLBACK, "gtx", text, tl)
    if audio and str(ct).startswith("audio"):
        return audio, ct, "fallback"
    err2 = ct if audio is None else "bad response: %s, %d bytes" % (ct, len(audio))

    return None, "google: %s; fallback: %s" % (err1, err2), None


# ══════════════════════════════════════════════════════
#  Облачный прогресс (Upstash Redis + проверка initData)
# ══════════════════════════════════════════════════════

MAX_AUTH_AGE = 24 * 60 * 60


def verify_init_data(init_data, bot_token, max_age=MAX_AUTH_AGE):
    if not isinstance(init_data, str) or not init_data or not bot_token:
        return None
    data = dict(urllib.parse.parse_qsl(init_data, keep_blank_values=True))
    received_hash = data.pop("hash", None)
    if not received_hash:
        return None
    check_string = "\n".join(f"{k}={v}" for k, v in sorted(data.items()))
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    calc_hash = hmac.new(secret_key, check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(calc_hash, received_hash):
        return None
    try:
        auth_date = int(data.get("auth_date", "0"))
        if auth_date <= 0 or auth_date > time.time() + 60 or (max_age and time.time() - auth_date > max_age):
            return None
    except ValueError:
        return None
    try:
        user = json.loads(data.get("user", "null"))
        return user if isinstance(user, dict) and isinstance(user.get("id"), int) and user["id"] > 0 else None
    except (ValueError, TypeError):
        return None


def _upstash(command, timeout=8):
    if not UPSTASH_URL or not UPSTASH_TOK:
        return None
    req = urllib.request.Request(
        UPSTASH_URL,
        data=json.dumps(command).encode("utf-8"),
        headers={"Authorization": f"Bearer {UPSTASH_TOK}",
                 "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception:  # noqa: BLE001
        return None


try:
    from . import progress_state as PS
    from . import payments as PAY
except ImportError:
    import progress_state as PS
    import payments as PAY

_num = PS._num
_merge_global = PS._merge_global
_merge_books = PS._merge_books
_merge_word = PS._merge_word
_merge_sections = PS._merge_sections
_merge_lesson_pos = PS._merge_lesson_pos


def read_progress(uid):
    return PS.read_raw(_upstash, f"dm:progress:{uid}")[1]


def write_progress(uid, data):
    return PS.write(_upstash, uid, data)


# ══════════════════════════════════════════════════════
#  Vercel handler + диспетчер по пути
# ══════════════════════════════════════════════════════
from http.server import BaseHTTPRequestHandler  # noqa: E402


def _route(path):
    p = urllib.parse.urlparse(path).path
    if p.endswith("/tts"):
        return "tts"
    if p.endswith("/progress"):
        return "progress"
    if p.endswith("/lang"):
        return "lang"
    for name in ("access", "invoice", "event"):
        if p.endswith("/" + name):
            return name
    return "webhook"


def access_state(uid=None):
    """Состояние платного доступа для приложения (или None, если хранилище молчит)."""
    try:
        return PAY.read_state(_upstash_pipe, uid, _now_ms())
    except (PAY.PaymentsUnavailable, OSError, ValueError, KeyError):
        return None


def _access_sig(uid):
    key = hashlib.sha256(b"dm-access-token:" + BOT_TOKEN.encode()).digest()
    return hmac.new(key, str(uid).encode(), hashlib.sha256).hexdigest()[:32]


def access_token(uid):
    """Токен прав для браузера и PWA с иконки: там нет initData Telegram,
    и без него legacy и покупатели видели замки. Даёт только чтение прав
    (/api/access) — ни прогресса, ни счетов, ни событий."""
    return f"{int(uid)}.{_access_sig(uid)}" if BOT_TOKEN else None


def verify_access_token(token):
    """ID пользователя из токена access_token или None."""
    if not isinstance(token, str) or not BOT_TOKEN:
        return None
    uid, _, sig = token.partition(".")
    if not uid.isdigit() or int(uid) <= 0 or not hmac.compare_digest(sig, _access_sig(int(uid))):
        return None
    return int(uid)


def with_token(state, uid):
    tok = access_token(uid)
    return {**state, "token": tok} if tok else state


# ── вход вне Telegram (PWA с иконки на iPhone живёт отдельно от Safari) ──
# Приложение придумывает код и открывает t.me/бот?start=web_<код>; человек
# подтверждает кнопкой; приложение забирает токен прав по коду (POST
# /api/access {login}) — один раз, код живёт 10 минут.
WEBLOGIN_RE = re.compile(r"^web_[A-Za-z0-9_-]{20,40}$")
WEBLOGIN_TTL = 600


def send_weblogin(chat_id, code, lang):
    return tg("sendMessage", {
        "chat_id": chat_id, "parse_mode": "HTML", "text": tr(lang, "wl_ask"),
        "reply_markup": {"inline_keyboard": [[{"text": tr(lang, "wl_btn"), "callback_data": "wl:" + code}]]},
    })


def confirm_weblogin(cq, user, code):
    lang = user_lang(user)[0]
    ok = bool(user.get("id")) and bool(WEBLOGIN_RE.match("web_" + code))
    if ok:
        res = _upstash(["SET", f"dm:weblogin:{code}", str(user["id"]), "EX", str(WEBLOGIN_TTL), "NX"])
        ok = bool(res) and res.get("result") == "OK"
    tg("answerCallbackQuery", {"callback_query_id": cq["id"]})
    msg = cq.get("message") or {}
    tg("editMessageText", {"chat_id": msg.get("chat", {}).get("id"), "message_id": msg.get("message_id"),
                           "text": tr(lang, "wl_ok" if ok else "wl_old")})


def take_weblogin(code):
    """ID, подтвердивший код в боте, или None. Код одноразовый."""
    if not isinstance(code, str) or not WEBLOGIN_RE.match("web_" + code):
        return None
    res = _upstash(["GETDEL", f"dm:weblogin:{code}"])
    v = res.get("result") if res else None
    return int(v) if v and str(v).isdigit() else None


def create_invoice(user, lang):
    """(ответ, HTTP-код) для POST /api/invoice."""
    uid = user["id"]
    state = access_state(uid)
    if state is None:
        return {"ok": False, "error": "storage_unavailable"}, 503
    if not state["launched"]:
        return {"ok": False, "error": "not_launched"}, 409
    product = state["product"]
    if product in state["products"]:
        return {"ok": False, "error": "already_owned", "access": state}, 409
    if lang not in LANGS:
        lang = user_lang(user)[0]
    price = state["price"]
    res = tg("createInvoiceLink", {
        "title": tr(lang, "buy_title"),
        "description": tr(lang, "buy_desc"),
        "payload": PAY.make_payload(product, uid, price, secrets.token_hex(4)),
        "currency": "XTR",
        "prices": [{"label": tr(lang, "buy_label"), "amount": price}],
    })
    if not res.get("ok") or not res.get("result"):
        print("createInvoiceLink failed:", res.get("error_code"), res.get("description"))
        return {"ok": False, "error": "telegram_error"}, 502
    return {"ok": True, "link": res["result"], "price": price}, 200


class handler(BaseHTTPRequestHandler):
    # ── helpers ──
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _text(self, body=b"ok", code=200, ctype="text/plain; charset=utf-8"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.end_headers()
        self.wfile.write(body)

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self._cors()
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _query(self):
        return urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)

    def _body(self, limit=64_000):
        """JSON-объект тела запроса; при ошибке сам отвечает 4xx и возвращает None."""
        try:
            length = int(self.headers.get("content-length", 0) or 0)
            if length < 0 or length > limit:
                self._json({"ok": False, "error": "payload_too_large"}, 413)
                return None
            body = json.loads((self.rfile.read(length) if length else b"{}").decode("utf-8"))
            if not isinstance(body, dict):
                raise ValueError("Expected object")
            return body
        except Exception:  # noqa: BLE001
            self._json({"ok": False, "error": "bad_request"}, 400)
            return None

    # ── OPTIONS (CORS preflight для tts/progress) ──
    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    # ── GET ──
    def do_GET(self):
        route = _route(self.path)

        if route == "tts":
            q = self._query()
            text = (q.get("text") or q.get("q") or [""])[0]
            tl = (q.get("tl") or ["de"])[0]
            if not text:
                self.send_response(400)
                self._cors()
                self.end_headers()
                self.wfile.write(b"missing text")
                return
            audio, ct, source = fetch_tts(text, tl)
            if audio is None:
                self.send_response(502)
                self._cors()
                self.end_headers()
                self.wfile.write(("tts error: " + str(ct)).encode("utf-8"))
                return
            self.send_response(200)
            self.send_header("Content-Type", ct)
            self.send_header("Content-Length", str(len(audio)))
            self.send_header("X-TTS-Source", source)
            self._cors()
            self.send_header("Cache-Control", "public, max-age=604800, immutable")
            self.end_headers()
            self.wfile.write(audio)
            return

        if route == "progress":
            self._json({"ok": True, "service": "progress"})
            return

        if route == "lang":
            self._json({"ok": True, "service": "lang", "langs": list(LANGS)})
            return

        if route == "access":
            # Без initData: запущен ли пейвол и цена — для браузера вне Telegram
            state = access_state()
            if state is None:
                self._json({"ok": False, "error": "storage_unavailable"}, 503)
            else:
                self._json({"ok": True, **state})
            return

        if route in ("invoice", "event"):
            self._json({"ok": True, "service": route})
            return

        # webhook health-check (+ диагностика маршрутизации и конфигурации)
        #
        # Зачем env: снаружи мёртвый BOT_TOKEN неотличим от рабочего. Health
        # отдаёт 200, POST от Telegram отдаёт 200 — а бот молчит, потому что
        # tg() сразу возвращает {"error": "BOT_TOKEN not set"} и до Telegram
        # даже не доходит. Через `vercel env pull` этого тоже не видно:
        # переменные помечены Sensitive и приезжают пустыми всегда.
        info = {
            "ok": True,
            "service": "webhook",
            "build": "dispatch-5-progress-v2",
            "seen_path": self.path,
            "route": route,
            "env": {
                "redis": bool(UPSTASH_URL and UPSTASH_TOK),
                "bot_token": bool(BOT_TOKEN),
                "webhook_secret": bool(WEBHOOK_SECRET),
                "app_url": bool(os.environ.get("APP_URL")),
                "access_config": PAY.config_ok(),
            },
        }

        # ?probe=1 — живой опрос Telegram: валиден ли токен и куда, по мнению
        # Telegram, слать апдейты. Секретов в ответе нет: @username бота
        # публичен, getWebhookInfo secret_token не возвращает никогда.
        #
        # Пересоздание токена в BotFather УДАЛЯЕТ вебхук. Поэтому пустой
        # webhook.url почти всегда значит: токен сменили, а в окружении
        # остался старый. Проверять эти две вещи надо вместе.
        if (self._query().get("probe") or [""])[0] == "1":
            me = tg("getMe", {})
            if me.get("ok"):
                info["bot"] = "@" + (me.get("result") or {}).get("username", "")
            else:
                info["bot"] = None
                info["bot_error"] = str(
                    me.get("error") or me.get("description") or "unknown"
                )

            wh = tg("getWebhookInfo", {})
            if wh.get("ok"):
                r = wh.get("result") or {}
                info["webhook"] = {
                    "url": r.get("url", ""),
                    "pending": r.get("pending_update_count", 0),
                    "last_error": r.get("last_error_message", ""),
                    "allowed_updates": r.get("allowed_updates") or [],
                }
            else:
                info["webhook"] = {"error": str(
                    wh.get("error") or wh.get("description") or "unknown"
                )}

            info["verdict"] = _verdict(info)

        self._json(info)

    # ── POST ──
    def do_POST(self):
        route = _route(self.path)

        if route == "progress":
            try:
                length = int(self.headers.get("content-length", 0) or 0)
                if length < 0 or length > 2_000_000:
                    self._json({"ok": False, "error": "payload_too_large"}, 413)
                    return
                raw = self.rfile.read(length) if length else b"{}"
                body = json.loads(raw.decode("utf-8"))
                if not isinstance(body, dict):
                    raise ValueError("Expected object")
            except Exception:  # noqa: BLE001
                self._json({"ok": False, "error": "bad_request"}, 400)
                return
            user = verify_init_data(body.get("initData", ""), BOT_TOKEN)
            if not user or not user.get("id"):
                self._json({"ok": False, "error": "unauthorized"}, 401)
                return
            uid = user["id"]
            try:
                if "data" in body and body["data"] is not None:
                    merged = write_progress(uid, body["data"])
                    self._json({"ok": True, "saved": True, "data": merged})
                else:
                    data = read_progress(uid)
                    track_user(user, "app", "app")
                    out = {"ok": True, "data": data}
                    access = access_state(uid)
                    if access is not None:
                        out["access"] = with_token(access, uid)
                    self._json(out)
            except PS.ProgressUnavailable:
                self._json({"ok": False, "saved": False, "error": "storage_unavailable"}, 503)
            except (ValueError, TypeError, AttributeError):
                self._json({"ok": False, "error": "invalid_snapshot"}, 400)
            return

        if route == "lang":
            # Язык приложения <-> бот. Без lang — чтение, с lang — запись
            # (last-write-wins по ts) + обновление кнопки меню чата.
            try:
                length = int(self.headers.get("content-length", 0) or 0)
                if length < 0 or length > 2_000_000:
                    self._json({"ok": False, "error": "payload_too_large"}, 413)
                    return
                raw = self.rfile.read(length) if length else b"{}"
                body = json.loads(raw.decode("utf-8"))
                if not isinstance(body, dict):
                    raise ValueError("Expected object")
            except Exception:  # noqa: BLE001
                self._json({"ok": False, "error": "bad_request"}, 400)
                return
            user = verify_init_data(body.get("initData", ""), BOT_TOKEN)
            if not user or not user.get("id"):
                self._json({"ok": False, "error": "unauthorized"}, 401)
                return
            uid = user["id"]
            lang = body.get("lang")
            if lang is None:
                track_user(user, "app", "app")
                rec = read_lang(uid)
                self._json({"ok": True, "lang": rec and rec["lang"],
                            "ts": rec["ts"] if rec else 0})
                return
            if lang not in LANGS:
                self._json({"ok": False, "error": "bad_lang"}, 400)
                return
            rec = write_lang(uid, lang, body.get("ts"))
            if rec:
                # личный чат с ботом: chat_id == user_id
                set_menu_button(uid, rec["lang"], rec["ts"])
            self._json({"ok": bool(rec), "lang": rec and rec["lang"],
                        "ts": rec["ts"] if rec else 0})
            return

        if route in ("access", "invoice", "event"):
            body = self._body()
            if body is None:
                return
            user = verify_init_data(body.get("initData", ""), BOT_TOKEN)
            if route == "access" and not user:
                # браузер / PWA с иконки: права по токену, выданному в Telegram,
                # или по коду входа, подтверждённому в боте (тогда — и токен)
                tuid = verify_access_token(body.get("token"))
                luid = None if tuid else take_weblogin(body.get("login"))
                if body.get("login") and not tuid and not luid:
                    self._json({"ok": False, "error": "login_pending"}, 202)
                    return
                if tuid or luid:
                    state = access_state(tuid or luid)
                    if state is None:
                        self._json({"ok": False, "error": "storage_unavailable"}, 503)
                    elif luid:
                        self._json({"ok": True, **with_token(state, luid)})
                    else:
                        self._json({"ok": True, **state})
                    return
            if not user or not user.get("id"):
                self._json({"ok": False, "error": "unauthorized"}, 401)
                return
            if route == "access":
                state = access_state(user["id"])
                if state is None:
                    self._json({"ok": False, "error": "storage_unavailable"}, 503)
                else:
                    self._json({"ok": True, **with_token(state, user["id"])})
            elif route == "invoice":
                out, code = create_invoice(user, body.get("lang"))
                self._json(out, code)
            else:
                event, section = body.get("event"), body.get("section") or ""
                if event not in PAY.EVENTS or (section and section not in PAY.SECTIONS):
                    self._json({"ok": False, "error": "bad_event"}, 400)
                    return
                try:
                    PAY.record_event(_upstash_pipe, user["id"], event, section)
                    self._json({"ok": True})
                except PAY.PaymentsUnavailable:
                    self._json({"ok": False, "error": "storage_unavailable"}, 503)
            return

        # webhook (Telegram update)
        if not WEBHOOK_SECRET:
            self._text(b"webhook not configured", 503)
            return
        got = self.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
        if not hmac.compare_digest(got, WEBHOOK_SECRET):
            self._text(b"forbidden", 403)
            return
        try:
            length = int(self.headers.get("content-length", 0) or 0)
            if length <= 0 or length > 2_000_000:
                self._text(b"invalid request size", 400)
                return
            update = json.loads(self.rfile.read(length).decode("utf-8"))
            if not isinstance(update, dict):
                raise ValueError("Invalid update")
        except (ValueError, TypeError):
            self._text(b"bad request", 400)
            return
        try:
            process_update(update)
        except Exception as exc:  # log type only: never token-bearing URLs/payloads
            print("webhook failed:", type(exc).__name__)
            self._text(b"retry later", 503)
            return
        self._text(b"ok")
