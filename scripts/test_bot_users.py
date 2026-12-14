"""
Тест базы пользователей бота без сети: Telegram и Upstash (с конвейером)
подменены в памяти.

Запуск:  python scripts/test_bot_users.py
"""
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.parse

os.environ["BOT_TOKEN"] = "123:TEST"
os.environ["UPSTASH_REDIS_REST_URL"] = "https://redis.test"
os.environ["UPSTASH_REDIS_REST_TOKEN"] = "x"
os.environ["ADMIN_USERNAMES"] = "ObiVan1978"
os.environ.pop("ADMIN_IDS", None)
os.environ.pop("WEBHOOK_SECRET", None)
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "api"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import webhook as W  # noqa: E402

from fake_redis import FakeRedis  # noqa: E402

CALLS, UPLOADS = [], []
R = FakeRedis()
KV, SETS, ZSETS, HASHES = R.kv, R.sets, R.zsets, R.hashes
fake_upstash = R.call
fake_pipe = R.pipe


def fake_tg(method, payload):
    CALLS.append((method, payload))
    if method == "getChat":
        if payload["chat_id"] == 777:
            return {"ok": True, "result": {"id": 777, "first_name": "Старый", "username": "old_user"}}
        return {"ok": False, "description": "chat not found"}
    if method == "getWebhookInfo":
        return {"ok": True, "result": {"url": "https://x.test/api/webhook",
                                       "allowed_updates": ["message", "callback_query", "pre_checkout_query"]}}
    return {"ok": True, "result": {}}


def fake_upload(method, fields, file_field, filename, content, ctype="text/csv"):
    UPLOADS.append((method, fields, filename, content))
    return {"ok": True}


W.tg = fake_tg
W._upstash = fake_upstash
W._upstash_pipe = fake_pipe
W.tg_upload = fake_upload

FAILS = []


def check(name, cond, extra=""):
    print(("  ok   " if cond else "  FAIL ") + name + (("  → " + str(extra)) if not cond and extra else ""))
    if not cond:
        FAILS.append(name)


def sent(chat=None):
    return [p for m, p in CALLS if m == "sendMessage" and (chat is None or p["chat_id"] == chat)]


def msg(text, uid, username="", first="Оля", code="uk"):
    return {"message": {"chat": {"id": uid, "type": "private"}, "text": text,
                        "from": {"id": uid, "first_name": first, "username": username,
                                 "language_code": code}}}


ADMIN = 1000

print("1. Владелец: /stats — регистрирует чат для уведомлений")
W.handle_update(msg("/stats", ADMIN, "ObiVan1978", "Иван", "ru"))
check("владелец сам попал в базу", "1000" in SETS.get("dm:users", set()))
check("чат владельца в dm:admins", "1000" in SETS.get("dm:admins", set()))
st = sent(ADMIN)[-1]["text"]
check("в /stats есть «Всего: 1»", "Всего: <b>1</b>" in st, st)
check("в /stats показан ID владельца", "<code>1000</code>" in st)

print("2. Новый человек нажал /start — сразу в базе, владельцу пришло уведомление")
CALLS.clear()
W.handle_update(msg("/start donate", 42, "olya_k", "Оля"))
u = HASHES.get("dm:user:42", {})
check("ID в dm:users", "42" in SETS["dm:users"])
check("имя, username, язык, источник", u.get("first_name") == "Оля" and u.get("username") == "olya_k"
      and u.get("tg_lang") == "uk" and u.get("source") == "donate" and u.get("via") == "bot", u)
check("даты первого и последнего визита", u.get("first_seen") and u.get("last_seen"))
note = [p for p in sent(ADMIN) if "Новый пользователь" in p["text"]]
check("уведомление владельцу", len(note) == 1 and "@olya_k" in note[0]["text"] and "№2" in note[0]["text"],
      note)
check("пользователь получил обычный ответ бота", len(sent(42)) == 1)

print("3. Повторный визит — не новый, без уведомления, last_seen обновился")
first = u["first_seen"]
time.sleep(0.01)
CALLS.clear()
W.handle_update(msg("/start", 42, "olya_new", "Оля"))
u = HASHES["dm:user:42"]
check("first_seen не изменился", u["first_seen"] == first)
check("username обновился", u["username"] == "olya_new")
check("уведомления нет", not [p for p in sent(ADMIN) if "Новый" in p["text"]])

print("4. Обычный пользователь не может вызвать /stats")
CALLS.clear()
W.handle_update(msg("/stats", 43, "hacker", "Хакер"))
check("статистику не получил", not [p for p in sent(43) if "Пользователи бота" in p["text"]])

print("5. Мини-апп открыт в Telegram без бота — тоже попадает в базу")


def init_data(user):
    data = {"auth_date": str(int(time.time())), "user": json.dumps(user)}
    check_string = "\n".join(f"{k}={v}" for k, v in sorted(data.items()))
    secret = hmac.new(b"WebAppData", b"123:TEST", hashlib.sha256).digest()
    data["hash"] = hmac.new(secret, check_string.encode(), hashlib.sha256).hexdigest()
    return urllib.parse.urlencode(data)


user55 = {"id": 55, "first_name": "Taras", "username": "taras", "language_code": "uk"}
verified = W.verify_init_data(init_data(user55), "123:TEST")
W.track_user(verified, "app", "app")
check("через мини-апп: via=app", HASHES["dm:user:55"].get("via") == "app")

print("6. Заблокировал бота — помечен; вернулся — снова активен")
W.handle_update({"my_chat_member": {"chat": {"id": 42, "type": "private"}, "from": {"id": 42},
                                    "new_chat_member": {"status": "kicked"}}})
check("blocked", "42" in SETS["dm:users:blocked"] and HASHES["dm:user:42"]["status"] == "blocked")
W.handle_update({"my_chat_member": {"chat": {"id": 42, "type": "private"},
                                    "from": {"id": 42, "first_name": "Оля", "username": "olya_new"},
                                    "new_chat_member": {"status": "member"}}})
check("снова active", "42" not in SETS["dm:users:blocked"] and HASHES["dm:user:42"]["status"] == "active")

def press(data, uid=ADMIN, username="ObiVan1978"):
    """Нажатие инлайн-кнопки под сообщением /stats."""
    W.handle_update({"callback_query": {"id": "cq", "data": data,
                                        "from": {"id": uid, "first_name": "Иван", "username": username},
                                        "message": {"chat": {"id": uid}, "message_id": 500}}})


def buttons(payload):
    return [b["callback_data"] for row in payload["reply_markup"]["inline_keyboard"] for b in row]


print("7. Под /stats — кнопки вместо команд; меню «/» владельца с /stats")
CALLS.clear()
W.handle_update(msg("/stats", ADMIN, "ObiVan1978", "Иван"))
st = sent(ADMIN)[-1]
check("кнопки: список, CSV, уведомления, перенос, обновить",
      set(buttons(st)) >= {"adm:users:20", "adm:users:100", "adm:export", "adm:notify:off", "adm:import",
                           "adm:stats"}, buttons(st))
check("под кнопками есть пояснения", "Кнопки:" in st["text"] and "Excel" in st["text"])
cmds = [p for m, p in CALLS if m == "setMyCommands"]
check("в меню «/» владельца есть /stats",
      cmds and any(c["command"] == "stats" for c in cmds[-1]["commands"]), cmds)
for old in ("/users 3", "/export", "/import", "/notify off"):
    CALLS.clear()
    W.handle_update(msg(old, ADMIN, "ObiVan1978", "Иван"))
    check(f"старой команды {old.split()[0]} больше нет", not sent(ADMIN) and not UPLOADS)

print("8. Кнопка уведомлений: выключить → сообщение обновилось, новых не шлём")
CALLS.clear()
press("adm:notify:off")
ed = [p for m, p in CALLS if m == "editMessageText"]
check("сводка обновлена на месте", ed and ed[-1]["message_id"] == 500)
check("кнопка теперь «включить»", ed and "adm:notify:on" in buttons(ed[-1]), ed and buttons(ed[-1]))
CALLS.clear()
W.handle_update(msg("/start", 60, "", "Без ника"))
check("нет уведомления", not [p for p in sent(ADMIN) if "Новый" in p["text"]])
press("adm:notify:on")
CALLS.clear()
W.handle_update(msg("/start", 61, "", "Ещё один"))
check("после включения — снова есть", len([p for p in sent(ADMIN) if "Новый" in p["text"]]) == 1)

print("9. Кнопка «Перенести старых» — из dm:lang:* и dm:progress:*")
KV["dm:lang:777"] = json.dumps({"lang": "ru", "ts": 1700000000000})
KV["dm:progress:888"] = "{}"
KV["dm:progress:42"] = "{}"   # уже в базе — не трогаем
CALLS.clear()
press("adm:import")
check("777 перенесён с именем", HASHES.get("dm:user:777", {}).get("username") == "old_user")
check("first_seen 777 — из даты выбора языка", HASHES["dm:user:777"]["first_seen"] == "1700000000000")
check("888 перенесён без имени", "888" in SETS["dm:users"] and HASHES["dm:user:888"]["via"] == "import")
check("42 не перезаписан", HASHES["dm:user:42"]["via"] == "bot")
check("вебхук: добавлен my_chat_member",
      any(m == "setWebhook" and "my_chat_member" in p["allowed_updates"] for m, p in CALLS))
rep = sent(ADMIN)[-1]["text"]
check("отчёт: добавлено 2", "добавлено <b>2</b>" in rep, rep)

print("10. Кнопки «Последние 20» и «Скачать CSV»")
CALLS.clear()
press("adm:users:20")
lst = sent(ADMIN)[-1]
check("список: все пользователи (их меньше 20)", lst["text"].count("<code>") == len(SETS["dm:users"]), lst["text"])
check("под списком — «К статистике» и «Меню»", buttons(lst) == ["adm:stats", "adm:menu"])
press("adm:export")
check("CSV отправлен", len(UPLOADS) == 1)
csv_text = UPLOADS[0][3].decode("utf-8")
check("CSV: заголовок и все пользователи", csv_text.startswith("\ufeffid;username;first_name")
      and csv_text.count("\n") == len(SETS["dm:users"]) + 1, csv_text[:200])
check("CSV: язык приложения из dm:lang", ";ru;" in csv_text)

print("11. Чужой человек нажал админскую кнопку — отказ")
CALLS.clear()
UPLOADS.clear()
press("adm:export", uid=43, username="hacker")
ans = [p for m, p in CALLS if m == "answerCallbackQuery"]
check("отказ и ничего не отправлено", ans and ans[-1].get("show_alert") and not UPLOADS and not sent(43))

print("12. «Обновить» после всего")
CALLS.clear()
press("adm:stats")
st = [p for m, p in CALLS if m == "editMessageText"][-1]["text"]
total = len(SETS["dm:users"])
check(f"всего {total}", f"Всего: <b>{total}</b>" in st, st)
check("в списке есть username", "@olya_new" in st)

print("13. /admin — панель владельца")
CALLS.clear()
W.handle_update(msg("/admin", ADMIN, "ObiVan1978", "Иван"))
menu = sent(ADMIN)[-1]
check("панель: заголовок и сводка", "Панель владельца" in menu["text"]
      and f"Пользователей: <b>{len(SETS['dm:users'])}</b>" in menu["text"], menu["text"])
check("панель: все разделы кнопками", set(buttons(menu)) >= {
    "adm:stats", "adm:users:20", "adm:users:100", "adm:blocked", "adm:export", "adm:pay",
    "adm:notify:off:menu", "adm:import", "adm:help"}, buttons(menu))
cmds = [p for m, p in CALLS if m == "setMyCommands"][-1]["commands"]
check("в меню «/» владельца — /admin, /stats, /refund",
      [c["command"] for c in cmds][-3:] == ["admin", "stats", "refund"], cmds)
CALLS.clear()
W.handle_update(msg("/admin", 43, "hacker", "Хакер"))
check("чужому /admin — ничего", not [p for p in sent(43) if "Панель" in p["text"]])

print("14. 🚫 Кто заблокировал бота — свежие сверху, с датой")
for uid, name, ts in (("501", "Раньше", "1700000000000"), ("502", "Позже", "1800000000000")):
    SETS.setdefault("dm:users", set()).add(uid)
    SETS.setdefault("dm:users:blocked", set()).add(uid)
    HASHES[f"dm:user:{uid}"] = {"id": uid, "first_name": name, "status": "blocked", "blocked_at": ts}
CALLS.clear()
press("adm:blocked")
bl = sent(ADMIN)[-1]
check("заголовок с числом", f"Заблокировали бота: {len(SETS['dm:users:blocked'])}" in bl["text"], bl["text"])
check("свежие сверху", bl["text"].index("Позже") < bl["text"].index("Раньше"))
check("дата блокировки по Германии", "15.01.2027" in bl["text"], bl["text"])
check("отслеживание блокировок включено в вебхуке",
      any(m == "setWebhook" and "my_chat_member" in p["allowed_updates"] for m, p in CALLS))
check("под списком — «Меню»", buttons(bl) == ["adm:menu"])
saved = set(SETS["dm:users:blocked"])
SETS["dm:users:blocked"].clear()
CALLS.clear()
press("adm:blocked")
check("никого — «Никто не заблокировал»", "Никто не заблокировал" in sent(ADMIN)[-1]["text"])
SETS["dm:users:blocked"].update(saved)

print("15. Разделы панели: команды, оплата, уведомления, назад")
CALLS.clear()
press("adm:help")
hp = [p for m, p in CALLS if m == "editMessageText"][-1]
check("«Все команды»: команды владельца и пользователей",
      all(c in hp["text"] for c in ("/admin", "/stats", "/refund", "/start", "/language", "/donate", "/terms", "/paysupport")))
CALLS.clear()
press("adm:pay")
pm = [p for m, p in CALLS if m == "editMessageText"][-1]
check("«Платный доступ»: состояние, запуск, возврат, назад", "Платный доступ" in pm["text"] and "/refund" in pm["text"]
      and "adm:legacy" in buttons(pm) and "adm:menu" in buttons(pm), (pm["text"], buttons(pm)))
CALLS.clear()
press("adm:notify:off:menu")
nm = [p for m, p in CALLS if m == "editMessageText"][-1]
check("уведомления из меню — меню обновилось на месте", "Панель владельца" in nm["text"]
      and "adm:notify:on:menu" in buttons(nm), buttons(nm))
press("adm:notify:on:menu")
CALLS.clear()
press("adm:menu")
check("«⬅️ Меню» возвращает панель", "Панель владельца" in [p for m, p in CALLS if m == "editMessageText"][-1]["text"])
CALLS.clear()
press("adm:menu", uid=43, username="hacker")
ans = [p for m, p in CALLS if m == "answerCallbackQuery"]
check("чужое нажатие кнопки панели — отказ", ans and ans[-1].get("show_alert") and not sent(43))

print()
print("ПРОВАЛЕНО: " + ", ".join(FAILS) if FAILS else "ВСЕ ПРОВЕРКИ ПРОЙДЕНЫ")
sys.exit(1 if FAILS else 0)
