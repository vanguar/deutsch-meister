"""
Тест платного доступа (Telegram Stars) без сети: Telegram и Upstash подменены
в памяти (scripts/fake_redis.py).

Проверяет: бесплатное по data/access.json, has_access, цену и конец скидки
по Берлину, снимок legacy (момент запуска фиксируется один раз), pre_checkout
(покупка, чужой uid, уже куплено, донат, сбой хранилища), идемпотентность
successful_payment, /refund, события и конверсию в /stats, /terms и /paysupport.

Запуск:  python scripts/test_payments.py
"""
import json
import os
import sys
from datetime import datetime, timezone

os.environ["BOT_TOKEN"] = "123:TEST"
os.environ["UPSTASH_REDIS_REST_URL"] = "https://redis.test"
os.environ["UPSTASH_REDIS_REST_TOKEN"] = "x"
os.environ["ADMIN_USERNAMES"] = "ObiVan1978"
os.environ.pop("ADMIN_IDS", None)
os.environ.pop("WEBHOOK_SECRET", None)
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "api"))
sys.path.insert(0, HERE)

import payments as PAY  # noqa: E402
import webhook as W  # noqa: E402
from fake_redis import FakeRedis  # noqa: E402

R = FakeRedis()
CALLS = []
TG_FAIL = {}


def fake_tg(method, payload):
    CALLS.append((method, payload))
    if method in TG_FAIL:
        return TG_FAIL[method]
    if method == "createInvoiceLink":
        return {"ok": True, "result": "https://t.me/$invoice"}
    return {"ok": True, "result": {}}


W.tg = fake_tg
W._upstash = R.call
W._upstash_pipe = R.pipe
W.PAY = PAY

FAILS = []


def check(name, cond, extra=""):
    print(("  ok   " if cond else "  FAIL ") + name + (("  → " + str(extra)) if not cond and extra else ""))
    if not cond:
        FAILS.append(name)


def calls(method):
    return [p for m, p in CALLS if m == method]


def ms(y, mo, d, h=0, mi=0, s=0):
    return int(datetime(y, mo, d, h, mi, s, tzinfo=timezone.utc).timestamp() * 1000)


CFG = PAY.load_config()
ADMIN, OLD, NEW, BUYER = 1000, 11, 22, 33

print("1. Бесплатное по data/access.json")
free = {
    "lesson:a1-01": True, "lesson:a1-20": True, "lesson:a2-01": False, "lesson:b2-14": False,
    "dialog:a1-10": True, "dialog:a2-01": False,
    "vocab": True, "review": True,
    "book:bremer": True, "book:kafka": True, "book:hebel": False,
    "history:romer-und-germanen": True, "history:frankenreich": True, "history:mittelalter": False,
    "holiday:holiday-dreikoenige": True, "holiday:holiday-frauentag": True, "holiday:holiday-ostern": False,
    "land:baden-wuerttemberg": True, "land:bayern": True, "land:berlin": False,
    "fs:t-01": True, "fs:p-01": True, "fs:k-01": True, "fs:t-02": False, "fs:x-01": False,
    "lid:b0": True, "lid:miss": True, "lid:b1": False, "lid:land": False, "lid:exam": False,
    "unknown:x": False, "": False,
}
news = [it["id"] for it in json.load(open(os.path.join(HERE, "..", "data", "news", "index.json"),
                                          encoding="utf-8"))["items"]]
free["news:" + news[0]] = free["news:" + news[1]] = True
free["news:" + news[2]] = False
bad = {k: v for k, v in free.items() if PAY.is_free(k, CFG) != v}
check("все правила (" + str(len(free)) + " ключей)", not bad, bad)
check("«*» — только подстановка, не regex", not PAY._glob("a1-*", "a1x01x") and PAY._glob("a1-*", "a1-x"))

print("2. has_access: до запуска открыто всё, после — по правам")
pre = {"launched": False}
check("до запуска — всё открыто", PAY.has_access(pre, "lesson:b2-14", CFG))
st_new = {"launched": True, "legacy": False, "products": []}
st_old = {"launched": True, "legacy": True, "products": []}
st_buy = {"launched": True, "legacy": False, "products": ["full_forever"]}
check("новый: бесплатное открыто", PAY.has_access(st_new, "lesson:a1-05", CFG))
check("новый: платное закрыто", not PAY.has_access(st_new, "lesson:b2-14", CFG))
check("legacy: платное открыто", PAY.has_access(st_old, "lesson:b2-14", CFG))
check("купивший: открыто", PAY.has_access(st_buy, "fs:x-01", CFG))
cfg2 = dict(CFG, premium_for_all=["book:new-*"])
check("premium_for_all закрыт и для legacy", not PAY.has_access(st_old, "book:new-1", cfg2))
check("premium_for_all открыт купившему", PAY.has_access(st_buy, "book:new-1", cfg2))
check("сейчас premium_for_all пуст", CFG["premium_for_all"] == [])

print("3. Цена и конец скидки (Берлин, 23:59 дня «запуск + 30»)")
winter = ms(2026, 12, 14, 12)
check("зима: до 13.01.2027 23:59:59 CET",
      PAY.early_bird_until(winter, 30) == ms(2027, 1, 13, 22, 59, 59) + 999)
check("запуск поздно вечером по Берлину считается тем же днём",
      PAY.early_bird_until(ms(2026, 12, 14, 22, 30), 30) == ms(2027, 1, 13, 22, 59, 59) + 999)
check("лето: CEST (+2)", PAY.early_bird_until(ms(2026, 7, 1, 10), 30) == ms(2026, 7, 31, 21, 59, 59) + 999)
p_in = PAY.price_info(winter, ms(2027, 1, 13, 22))
p_out = PAY.price_info(winter, ms(2027, 1, 13, 23))
check("в срок — 150", p_in["price"] == 150 and p_in["earlyBird"], p_in)
check("после срока — 250", p_out["price"] == 250 and not p_out["earlyBird"], p_out)
check("минимальная допустимая цена — 150", PAY.min_price(CFG) == 150)

print("4. Снимок legacy: момент запуска — один раз, позже пришедшие не попадают")
for uid, joined in ((OLD, 1000), (ADMIN, 1500), (BUYER, 2000)):
    R.sets.setdefault("dm:users", set()).add(str(uid))
    R.zsets.setdefault("dm:users:joined", {})[str(uid)] = float(joined)
state = PAY.read_state(R.pipe, NEW, 2500)
check("до снимка пейвол выключен", state["launched"] is False and state["price"] == 250, state)
W.handle_update({"callback_query": {"id": "c", "data": "adm:legacy", "from": {"id": ADMIN, "username": "ObiVan1978"},
                                    "message": {"chat": {"id": ADMIN}, "message_id": 1}}})
prompt = calls("sendMessage")[-1]
check("подтверждение с числом пользователей", "<b>3</b>" in prompt["text"]
      and prompt["reply_markup"]["inline_keyboard"][0][0]["callback_data"] == "adm:legacy:yes", prompt["text"])
check("до «Да» ничего не записано", "dm:launch_ts" not in R.kv)
R.zsets["dm:users:joined"][str(NEW)] = float(10 ** 13)    # придёт после запуска
R.sets["dm:users"].add(str(NEW))
r1 = PAY.snapshot_legacy(R.pipe, 3000)
check("запуск зафиксирован", r1["first"] and r1["launch"] == 3000 and R.kv["dm:launch_ts"] == "3000", r1)
check("legacy = пришедшие до запуска", R.sets["dm:legacy"] == {str(OLD), str(ADMIN), str(BUYER)})
check("отсечён пришедший позже", r1["cut"] == 1 and str(NEW) not in R.sets["dm:legacy"], r1)
R.zsets["dm:users:joined"]["44"] = 9000.0                 # новый человек после запуска
r2 = PAY.snapshot_legacy(R.pipe, 99999)
check("повтор: дата прежняя, никого нового", not r2["first"] and r2["launch"] == 3000 and r2["added"] == 0, r2)
check("повтор не взял нового", "44" not in R.sets["dm:legacy"])
CALLS.clear()
W.handle_update({"callback_query": {"id": "c", "data": "adm:legacy:yes", "from": {"id": ADMIN, "username": "ObiVan1978"},
                                    "message": {"chat": {"id": ADMIN}, "message_id": 1}}})
rep = calls("sendMessage")[-1]["text"]
check("отчёт кнопки: legacy, отсечено, никого нового",
      "В legacy: <b>3</b>" in rep and "никого нового" in rep and "Отсечено по дате" in rep, rep)

print("5. Владелец «🧪» убирает себя из legacy — повторный снимок не возвращает")
PAY.set_legacy(R.pipe, BUYER, False)
PAY.snapshot_legacy(R.pipe, 99999)
check("исключённый не вернулся", str(BUYER) not in R.sets["dm:legacy"])
PAY.set_legacy(R.pipe, BUYER, True)
check("«вернуть» работает", str(BUYER) in R.sets["dm:legacy"] and str(BUYER) not in R.sets["dm:legacy:optout"])
PAY.set_legacy(R.pipe, BUYER, False)

print("6. /api/invoice")
NOW = 3000 + 86400000
W._now_ms = lambda: NOW
CALLS.clear()
out, code = W.create_invoice({"id": BUYER, "first_name": "B"}, "uk")
inv = calls("createInvoiceLink")
check("ссылка выдана", code == 200 and out["link"] == "https://t.me/$invoice" and out["price"] == 150, out)
pl = inv and PAY.parse_payload(inv[0]["payload"])
check("payload buy:full_forever:<uid>:<цена>:<nonce>", pl and pl["uid"] == BUYER and pl["price"] == 150
      and pl["product"] == "full_forever" and len(pl["nonce"]) == 8, inv and inv[0]["payload"])
check("XTR, цена 150, текст uk", inv and inv[0]["currency"] == "XTR" and inv[0]["prices"][0]["amount"] == 150
      and "повний доступ" in inv[0]["title"], inv)
check("legacy тоже может купить (premium_for_all)", W.create_invoice({"id": OLD}, "ru")[1] == 200)
TG_FAIL["createInvoiceLink"] = {"ok": False, "error_code": 400, "description": "bad"}
check("ошибка Telegram → 502", W.create_invoice({"id": BUYER}, "ru")[1] == 502)
del TG_FAIL["createInvoiceLink"]
R.down = True
check("хранилище недоступно → 503", W.create_invoice({"id": BUYER}, "ru")[1] == 503)
R.down = False

print("7. pre_checkout_query")
PAYLOAD = inv[0]["payload"]


def pcq(payload=PAYLOAD, uid=BUYER, amount=150, currency="XTR", code="ru"):
    return {"pre_checkout_query": {"id": "q", "from": {"id": uid, "language_code": code}, "currency": currency,
                                   "total_amount": amount, "invoice_payload": payload}}


def answer(update):
    CALLS.clear()
    n = len(R.log)
    W.handle_update(update)
    a = calls("answerPreCheckoutQuery")
    return (a[0] if len(a) == 1 else None), R.log[n:]


a, used = answer(pcq())
check("валидная покупка → ok", a == {"pre_checkout_query_id": "q", "ok": True}, a)
check("ровно один запрос к хранилищу (HGET)", len(used) == 1 and used[0][0] == "HGET", used)
a, _ = answer(pcq(uid=OLD))
check("чужой uid → отказ", a and a["ok"] is False and a["error_message"], a)
a, _ = answer(pcq(amount=100))
check("сумма не совпадает с payload → отказ", a and a["ok"] is False, a)
a, _ = answer(pcq(payload=PAY.make_payload("full_forever", BUYER, 100, "x"), amount=100))
check("цена ниже скидочной → отказ", a and a["ok"] is False, a)
a, _ = answer(pcq(payload="buy:other:%d:150:x" % BUYER))
check("неизвестный товар → отказ", a and a["ok"] is False, a)
a, _ = answer(pcq(currency="EUR"))
check("не XTR → отказ", a and a["ok"] is False, a)
a, used = answer(pcq(payload="donate_100", amount=100))
check("донат → ok без хранилища", a == {"pre_checkout_query_id": "q", "ok": True} and not used, (a, used))
a, _ = answer({"pre_checkout_query": {"id": "q"}})
check("старый донат-счёт без полей → ok", a == {"pre_checkout_query_id": "q", "ok": True}, a)
R.down = True
a, _ = answer(pcq())
check("хранилище упало → ok (лучше выдать доступ)", a and a["ok"] is True, a)
R.down = False
seen = {}
W._upstash = lambda cmd, timeout=8: (seen.setdefault("t", timeout), R.call(cmd))[1]
answer(pcq())
check("таймаут запроса — 2 с, не 8", seen.get("t") == 2, seen)
W._upstash = R.call

print("8. successful_payment: права, идемпотентность, благодарность")


def paid(payload=PAYLOAD, charge="ch-1", amount=150, uid=BUYER, date=1765700000):
    return {"message": {"chat": {"id": uid}, "date": date, "from": {"id": uid, "language_code": "uk"},
                        "successful_payment": {"currency": "XTR", "total_amount": amount,
                                               "invoice_payload": payload,
                                               "telegram_payment_charge_id": charge}}}


R.kv[f"dm:lang:{BUYER}"] = json.dumps({"lang": "uk", "ts": 1})
CALLS.clear()
W.handle_update(paid())
check("права выданы", R.hashes[f"dm:access:{BUYER}"] == {"full_forever": "forever", "full_forever:charge": "ch-1"})
rec = R.hashes["dm:purchase:ch-1"]
check("покупка записана", rec["uid"] == str(BUYER) and rec["product"] == "full_forever"
      and rec["stars"] == "150" and rec["ts"] == "1765700000000", rec)
thanks = calls("sendMessage")
check("благодарность на языке пользователя + кнопка приложения",
      thanks and "Дякуємо за покупку" in thanks[0]["text"]
      and thanks[0]["reply_markup"]["inline_keyboard"][0][0].get("web_app"), thanks)
W.handle_update(paid())
check("повтор того же платежа — одна покупка", list(R.zsets["dm:purchases"]) == ["ch-1"]
      and R.hashes["dm:purchase:ch-1"]["ts"] == "1765700000000")
state = PAY.read_state(R.pipe, BUYER, NOW)
check("/api/access: куплено", state["products"] == ["full_forever"] and state["launched"], state)
a, _ = answer(pcq(code="uk"))
check("pre_checkout после покупки → «уже куплено» (язык Telegram, uk)", a and a["ok"] is False
      and "уже є повний доступ" in a["error_message"], a)
check("create_invoice после покупки → 409", W.create_invoice({"id": BUYER}, "ru")[1] == 409)
R.down = True
try:
    W.handle_update(paid(charge="ch-x"))
    check("хранилище упало → TelegramRetry", False)
except W.TelegramRetry:
    check("хранилище упало → TelegramRetry (Telegram повторит)", True)
R.down = False
check("недописанной покупки нет", "dm:purchase:ch-x" not in R.hashes)

print("9. Донаты работают как раньше и попадают в статистику")
CALLS.clear()
W.handle_update(paid(payload="donate_100", charge="don-1", amount=100, uid=OLD))
check("спасибо за поддержку", "Дякуємо за підтримку" in calls("sendMessage")[0]["text"], calls("sendMessage"))
check("донат сохранён как product=donate", R.hashes["dm:purchase:don-1"]["product"] == "donate"
      and f"dm:access:{OLD}" not in R.hashes)
R.down = True
CALLS.clear()
W.handle_update(paid(payload="donate_50", charge="don-2", amount=50, uid=OLD))
check("донат при упавшем хранилище — всё равно «спасибо»", calls("sendMessage"))
R.down = False

print("10. События пейвола: показы и уникальные люди")
for uid in (NEW, NEW, NEW, 44, BUYER):
    PAY.record_event(R.pipe, uid, "paywall_view", "lesson")
PAY.record_event(R.pipe, NEW, "paywall_click", "book")
check("INCR показов", R.kv["dm:stats:paywall_view"] == "5" and R.kv["dm:stats:paywall_view:lesson"] == "5")
check("PFADD людей", len(R.hll["dm:stats:paywall_view:uniq"]) == 3)
try:
    PAY.record_event(R.pipe, NEW, "hack", "")
    check("неизвестное событие отклонено", False)
except ValueError:
    check("неизвестное событие отклонено", True)
s = PAY.stats(R.pipe)
check("конверсия = купившие / видевшие пейвол", s["buyers"] == 1 and abs(s["conversion"] - 1 / 3) < 1e-9, s)
check("суммы: покупки и донаты отдельно", s["stars_buy"] == 150 and s["stars_donate"] == 100 and s["donates"] == 1, s)
check("legacy / новые", s["legacy"] == 2 and s["new"] == 2, s)

print("11. /stats: блок платного доступа")
CALLS.clear()
W.handle_update({"message": {"chat": {"id": ADMIN, "type": "private"}, "text": "/stats",
                             "from": {"id": ADMIN, "first_name": "Иван", "username": "ObiVan1978"}}})
st = calls("sendMessage")[-1]
check("покупки, конверсия, legacy", "Покупки: <b>1</b> на <b>150 ⭐</b>" in st["text"]
      and "33.3%" in st["text"] and "Legacy (бесплатно навсегда): <b>2</b>" in st["text"], st["text"])
btns = [b["callback_data"] for row in st["reply_markup"]["inline_keyboard"] for b in row]
check("кнопки снимка и теста", "adm:legacy" in btns and "adm:me:off" in btns, btns)
cmds = calls("setMyCommands")[-1]["commands"]
check("меню владельца: /refund", any(c["command"] == "refund" for c in cmds), cmds)

print("12. /refund: звёзды назад, права сняты")
CALLS.clear()
W.handle_update({"message": {"chat": {"id": ADMIN, "type": "private"}, "text": f"/refund {BUYER}",
                             "from": {"id": ADMIN, "first_name": "Иван", "username": "ObiVan1978"}}})
pr = calls("sendMessage")[-1]
check("подтверждение с суммой", "150 ⭐" in pr["text"]
      and pr["reply_markup"]["inline_keyboard"][0][0]["callback_data"] == f"adm:refund:{BUYER}", pr)
check("до нажатия возврата нет", not calls("refundStarPayment"))
W.handle_update({"message": {"chat": {"id": BUYER, "type": "private"}, "text": f"/refund {BUYER}",
                             "from": {"id": BUYER, "first_name": "B"}}})
check("чужой /refund не работает", not calls("refundStarPayment") and "full_forever" in R.hashes[f"dm:access:{BUYER}"])
CALLS.clear()
W.handle_update({"callback_query": {"id": "c", "data": f"adm:refund:{BUYER}",
                                    "from": {"id": ADMIN, "username": "ObiVan1978"},
                                    "message": {"chat": {"id": ADMIN}, "message_id": 2}}})
rf = calls("refundStarPayment")
check("refundStarPayment по charge покупки", rf == [{"user_id": BUYER, "telegram_payment_charge_id": "ch-1"}], rf)
check("права сняты", "full_forever" not in R.hashes[f"dm:access:{BUYER}"])
check("покупка помечена возвратом", "refunded" in R.hashes["dm:purchase:ch-1"])
s = PAY.stats(R.pipe)
check("статистика: 0 покупок, 1 возврат", s["buys"] == 0 and s["refunds"] == 1 and s["stars_refunded"] == 150, s)
check("снова можно купить", W.create_invoice({"id": BUYER}, "ru")[1] == 200)
CALLS.clear()
W.handle_update({"callback_query": {"id": "c", "data": f"adm:refund:{BUYER}",
                                    "from": {"id": ADMIN, "username": "ObiVan1978"},
                                    "message": {"chat": {"id": ADMIN}, "message_id": 2}}})
check("повторный возврат: возвращать нечего", not calls("refundStarPayment")
      and "нечего" in calls("sendMessage")[-1]["text"])

print("13. /terms и /paysupport на трёх языках")
for lang, word in (("ru", "Условия оплаты"), ("uk", "Умови оплати"), ("ar", "شروط الدفع")):
    R.kv["dm:lang:77"] = json.dumps({"lang": lang, "ts": 1})
    CALLS.clear()
    W.handle_update({"message": {"chat": {"id": 77, "type": "private"}, "text": "/terms",
                                 "from": {"id": 77, "first_name": "X"}}})
    W.handle_update({"message": {"chat": {"id": 77, "type": "private"}, "text": "/paysupport",
                                 "from": {"id": 77, "first_name": "X"}}})
    out = [p["text"] for p in calls("sendMessage") if p["chat_id"] == 77]
    check(f"[{lang}] /terms и /paysupport с ID", len(out) == 2 and word in out[0] and "<code>77</code>" in out[1], out)
    cmds = W.set_commands(77, lang) and calls("setMyCommands")[-1]["commands"]
    check(f"[{lang}] команды terms и paysupport", [c["command"] for c in cmds][-2:] == ["terms", "paysupport"], cmds)
for key in ("terms", "paysupport", "buy_thanks", "buy_title", "buy_desc", "pc_owned", "pc_bad"):
    check(f"ключ {key} есть в ru/uk/ar", all(key in W.T[lang] for lang in ("ru", "uk", "ar")))
check("описание счёта ≤ 255 символов", all(len(W.T[lang]["buy_desc"]) <= 255 for lang in ("ru", "uk", "ar")))

print("14. Бот больше не называет проект бесплатным")
for lang in ("ru", "uk"):
    check(f"[{lang}] донат без «бесплатный»", "бесплат" not in W.T[lang]["donate"]
          and "безкоштов" not in W.T[lang]["donate"])

print("15. HTTP: /api/access, /api/event, /api/invoice, /api/progress")
import hashlib  # noqa: E402
import hmac  # noqa: E402
import io  # noqa: E402
import time  # noqa: E402
import urllib.parse  # noqa: E402


def init_data(user):
    data = {"auth_date": str(int(time.time())), "user": json.dumps(user)}
    check_string = "\n".join(f"{k}={v}" for k, v in sorted(data.items()))
    secret = hmac.new(b"WebAppData", b"123:TEST", hashlib.sha256).digest()
    data["hash"] = hmac.new(secret, check_string.encode(), hashlib.sha256).hexdigest()
    return urllib.parse.urlencode(data)


def http(method, path, body=None):
    raw = json.dumps(body).encode() if body is not None else b""
    h = W.handler.__new__(W.handler)
    h.path, h.command, h.request_version, h.requestline = path, method, "HTTP/1.1", ""
    h.client_address, h.close_connection = ("test", 0), True
    h.headers = {"content-length": str(len(raw))}
    h.rfile, h.wfile = io.BytesIO(raw), io.BytesIO()
    h.log_message = lambda *a: None
    getattr(h, "do_" + method)()
    head, _, payload = h.wfile.getvalue().partition(b"\r\n\r\n")
    return int(head.split()[1]), json.loads(payload or b"null")


ID_NEW = init_data({"id": NEW, "first_name": "N"})
code, out = http("GET", "/api/access")
check("GET /api/access без входа: запущен, цена, без legacy", code == 200 and out["launched"]
      and out["price"] == 150 and out["legacy"] is False and out["products"] == [], out)
code, out = http("POST", "/api/access", {"initData": "x"})
check("POST /api/access с поддельным initData → 401", code == 401, out)
code, out = http("POST", "/api/access", {"initData": ID_NEW})
check("POST /api/access: новый пользователь", code == 200 and out["legacy"] is False
      and out["earlyBirdUntil"] and out["prices"] == {"earlyBird": 150, "regular": 250}, out)
code, out = http("POST", "/api/access", {"initData": init_data({"id": OLD, "first_name": "O"})})
check("POST /api/access: legacy", code == 200 and out["legacy"] is True, out)
code, out = http("POST", "/api/event", {"initData": ID_NEW, "event": "invoice_open", "section": "book"})
check("POST /api/event → ok", code == 200 and R.kv.get("dm:stats:invoice_open:book") == "1", out)
code, out = http("POST", "/api/event", {"initData": ID_NEW, "event": "invoice_open", "section": "hack"})
check("POST /api/event: чужой раздел → 400", code == 400, out)
code, out = http("POST", "/api/invoice", {"initData": ID_NEW, "lang": "ar"})
check("POST /api/invoice → ссылка", code == 200 and out["link"], out)
code, out = http("POST", "/api/progress", {"initData": ID_NEW})
check("POST /api/progress (чтение) отдаёт access", code == 200 and out.get("access", {}).get("launched") is True, out)
code, out = http("POST", "/api/access", None)
check("пустое тело → 401, не 500", code == 401, out)

# PWA с иконки: initData нет, права — по токену, выданному в Telegram
code, out = http("POST", "/api/access", {"initData": init_data({"id": OLD, "first_name": "O"})})
TOK = out.get("token") or ""
check("в Telegram /api/access выдаёт токен прав", TOK.startswith(f"{OLD}."), out)
code, out = http("POST", "/api/progress", {"initData": ID_NEW})
check("/api/progress тоже несёт токен", out["access"].get("token", "").startswith(f"{NEW}."), out)
code, out = http("POST", "/api/access", {"token": TOK})
check("браузер по токену: legacy, без замков", code == 200 and out["legacy"] is True and "token" not in out, out)
code, out = http("POST", "/api/access", {"token": f"{NEW}." + TOK.split(".")[1]})
check("чужая подпись к другому ID → 401", code == 401, out)
code, out = http("POST", "/api/access", {"token": "x.y"})
check("мусорный токен → 401", code == 401, out)
code, out = http("POST", "/api/invoice", {"token": TOK})
check("по токену счёт не выписать → 401", code == 401, out)
code, out = http("POST", "/api/event", {"token": TOK, "event": "invoice_open"})
check("по токену события не пишутся → 401", code == 401, out)

# iPhone-ярлык: вход через бота по коду
CODE = "AbcdEfgh_1234-xyzQWERTY0"
CALLS.clear()
W.handle_update({"message": {"text": f"/start web_{CODE}", "chat": {"id": OLD, "type": "private"},
                             "from": {"id": OLD, "first_name": "O", "language_code": "uk"}}})
ask = [p for m, p in CALLS if m == "sendMessage"]
btn = ask[-1]["reply_markup"]["inline_keyboard"][0][0] if ask else {}
check("бот спрашивает подтверждение входа кнопкой", btn.get("callback_data") == "wl:" + CODE, ask)
check("код входа не записан источником", R.hashes[f"dm:user:{OLD}"].get("source") != f"web_{CODE}",
      R.hashes[f"dm:user:{OLD}"].get("source"))
code, out = http("POST", "/api/access", {"login": CODE})
check("до подтверждения — 202, ждём", code == 202 and out["error"] == "login_pending", out)
CALLS.clear()
W.handle_update({"callback_query": {"id": "q1", "data": "wl:" + CODE, "from": {"id": OLD, "first_name": "O"},
                                    "message": {"chat": {"id": OLD}, "message_id": 7}}})
check("после кнопки — «вернитесь в приложение»", any(m == "editMessageText" and "✅" in p["text"] for m, p in CALLS), CALLS)
code, out = http("POST", "/api/access", {"login": CODE})
check("по коду — права legacy и токен", code == 200 and out["legacy"] is True and out["token"] == TOK, out)
code, out = http("POST", "/api/access", {"login": CODE})
check("код одноразовый", code == 202, out)
code, out = http("POST", "/api/access", {"login": "../../x"})
check("мусорный код → ждём, без ошибки сервера", code == 202, out)
code, out = http("GET", "/api/webhook")
check("health: access_config", code == 200 and out["env"]["access_config"] is True, out)

print("16. 📣 Письмо legacy-пользователям: каждому один раз, на его языке")
HTTP = []
HTTP_PLAN = {}


def fake_http(method, payload):
    HTTP.append((method, payload))
    plan = HTTP_PLAN.get(payload.get("chat_id"))
    if plan:
        return plan.pop(0)
    return {"ok": True, "result": {}}


W._tg_http = fake_http
W.time.sleep = lambda s: None
W.BCAST_PAUSE = 0


def admin_press(data):
    W.handle_update({"callback_query": {"id": "c", "data": data, "from": {"id": ADMIN, "username": "ObiVan1978",
                                                                       "first_name": "Иван"},
                                        "message": {"chat": {"id": ADMIN}, "message_id": 9}}})


launch = R.kv.pop("dm:launch_ts")
CALLS.clear()
admin_press("adm:bcast")
check("до запуска — подсказка про «📸 Запуск», отправки нет",
      "Сначала запуск" in [p for m, p in CALLS if m == "editMessageText"][-1]["text"] and not HTTP)
R.kv["dm:launch_ts"] = launch
R.sets["dm:legacy"] = {"61", "62", "63", "64", "65"}
R.sets["dm:users:blocked"] = {"63"}
R.kv["dm:lang:61"] = json.dumps({"lang": "uk", "ts": 1})
R.kv["dm:lang:65"] = json.dumps({"lang": "ar", "ts": 1})
for uid, name, code in (("61", "Оля", "uk"), ("62", "Петя", "ru"), ("64", "", "de"), ("65", "Ali", "ar")):
    R.hashes[f"dm:user:{uid}"] = {"id": uid, "first_name": name, "tg_lang": code}
CALLS.clear()
admin_press("adm:bcast")
pr = [p for m, p in CALLS if m == "editMessageText"][-1]
btn = [b["callback_data"] for row in pr["reply_markup"]["inline_keyboard"] for b in row]
check("предпросмотр: текст, числа, «отправить 4»", "Осталось отправить: 4" in pr["text"] and "навсегда" in pr["text"]
      and "adm:bcast:go" in btn and "adm:bcast:test" in btn, (pr["text"][-200:], btn))
check("предпросмотр ничего не отправил", not HTTP)
CALLS.clear()
admin_press("adm:bcast:test")
samples = [p for m, p in CALLS if m == "sendMessage" and p["chat_id"] == ADMIN]
check("пример мне — на ru, uk, ar", len(samples) == 3 and "спасибо" in samples[0]["text"]
      and "дякуємо" in samples[1]["text"] and "شكرًا" in samples[2]["text"], [x["text"][:30] for x in samples])
kb = samples[0]["reply_markup"]["inline_keyboard"]
check("кнопки: курс (web_app) и «рассказать друзьям» с меткой share",
      kb[0][0].get("web_app") and "start%3Dshare" in kb[1][0]["url"], kb)
check("пример не считается отправленным", not R.sets.get(W.BCAST + ":sent"))

HTTP_PLAN[62] = [{"ok": False, "error_code": 403, "description": "Forbidden: bot was blocked by the user"}]
HTTP_PLAN[61] = [{"ok": False, "error_code": 429, "parameters": {"retry_after": 1}}]
CALLS.clear()
admin_press("adm:bcast:go")
got = {}
for m, p in HTTP:
    got.setdefault(p["chat_id"], []).append(p["text"])
check("получатели: legacy минус заблокировавшие", set(got) == {61, 62, 64, 65}, set(got))
check("429 — подождать и повторить", len(got[61]) == 2)
check("каждому на его языке", "дякуємо" in got[61][-1] and "شكرًا" in got[65][0] and "спасибо" in got[64][0], got)
check("без имени — «друг»", got[64][0].startswith("🎁 <b>друг,"), got[64][0][:40])
check("403 — помечен заблокировавшим и недоставленным", "62" in R.sets["dm:users:blocked"]
      and "62" in R.sets[W.BCAST + ":fail"] and R.hashes["dm:user:62"]["status"] == "blocked")
rep = [p for m, p in CALLS if m == "sendMessage" and p["chat_id"] == ADMIN][-1]
check("отчёт: доставлено 3, не доставлено 1, готово", "доставлено <b>3</b>" in rep["text"]
      and "не доставлено 1" in rep["text"] and "готово" in rep["text"], rep["text"])
n = len(HTTP)
admin_press("adm:bcast:go")
check("повторное нажатие — никому второй раз", len(HTTP) == n)
R.sets["dm:legacy"].update({"66", "67"})
CALLS.clear()
W.run_bcast(ADMIN, budget=0)
rep = [p for m, p in CALLS if m == "sendMessage" and p["chat_id"] == ADMIN][-1]
btn = [b["callback_data"] for row in rep["reply_markup"]["inline_keyboard"] for b in row]
check("время вышло — «▶️ Продолжить», никто не пропущен", "adm:bcast:go" in btn and "Осталось: <b>2</b>" in rep["text"]
      and not {"66", "67"} & R.sets[W.BCAST + ":sent"], rep["text"])
W.run_bcast(ADMIN)
check("«Продолжить» дослал оставшимся", {"66", "67"} <= R.sets[W.BCAST + ":sent"])

print()
print("ПРОВАЛЕНО: " + ", ".join(FAILS) if FAILS else "ВСЕ ПРОВЕРКИ ПРОЙДЕНЫ")
sys.exit(1 if FAILS else 0)
