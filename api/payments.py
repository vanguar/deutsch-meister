"""Платный доступ (Telegram Stars): права, покупки, статистика.

Без сети и внешних зависимостей: Redis передаётся вызывающим кодом —
`pipe(commands)` (конвейер Upstash: список {"result": …} или None)
и `call(command)` (одна команда: {"result": …} или None). Так модуль
тестируется в памяти (scripts/test_payments.py), как progress_state.py.

Конфиг — data/access.json (общий с js/access.js): товар, цены, правила
бесплатного, premium_for_all. Момента запуска в конфиге нет: его
фиксирует первое нажатие «📸 Снимок legacy» в /stats (dm:launch_ts).
Пока его нет, пейвол выключен: все видят всё, купить нечего.

Ключи Redis
  dm:launch_ts             STRING — момент запуска (мс), SET NX: ставится один раз
  dm:legacy                SET    — ID, пришедшие ДО запуска (dm:users:joined, score < launch):
                                    бесплатный доступ ко всему, кроме premium_for_all, навсегда
  dm:legacy:optout         SET    — исключены из legacy вручную (кнопка «🧪 Тест» владельца);
                                    повторный снимок их не возвращает
  dm:access:<uid>          HASH   — <product> → "forever", <product>:charge → charge_id
                                    (для /refund)
  dm:purchase:<charge_id>  HASH   — uid, product, stars, ts, payload [, refunded]; ключ
                                    идемпотентности successful_payment. product=donate — донат
  dm:purchases             ZSET   — charge_id → ts (мс); из него /stats считает суммы
  dm:stats:<event>         STRING — INCR: показы пейвола, клики, открытия счёта…
  dm:stats:<event>:<sec>   STRING — INCR по разделу контента (lesson, book, …)
  dm:stats:<event>:uniq    HLL    — PFADD uid: сколько разных людей (ID не хранятся)

Ключ контента — «<раздел>:<id>»: lesson:a1-01, dialog:a1-01, book:kafka,
news:<slug>, history:<slug>, holiday:<slug>, land:<земля>, fs:<юнит>,
lid:<режим> (b0…bN, land, exam, miss), grammar:<тема>, vocab, review.
"""
import json
import os
import re
from datetime import date, datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG_PATH = os.path.join(ROOT, "data", "access.json")
DAY_MS = 24 * 60 * 60 * 1000

EVENTS = ("paywall_view", "paywall_click", "invoice_open", "invoice_paid",
          "invoice_cancelled", "invoice_failed")
SECTIONS = ("lesson", "dialog", "book", "news", "history", "holiday", "land",
            "fs", "lid", "vocab", "review", "idiom", "grammar")
DONATE = "donate"

# Где лежит порядок элементов для правила {"first": N}
INDEX = {
    "book": ("books", "books"),
    "news": ("news", "items"),
    "history": ("history", "chapters"),
    "holiday": ("holidays", "items"),
    "land": ("laender", "items"),
    "fs": ("fahrschule", "topics"),
    "idiom": ("idioms", "items"),
}


class PaymentsUnavailable(RuntimeError):
    pass


# ── конфиг ─────────────────────────────────────────────

_cache = {}


def load_config(path=CONFIG_PATH):
    if path not in _cache:
        with open(path, encoding="utf-8") as f:
            _cache[path] = json.load(f)
    return _cache[path]


def config_ok():
    try:
        cfg = load_config()
        return bool(cfg.get("products", {}).get(cfg.get("product")))
    except (OSError, ValueError):
        return False


def _ordered(section, root=ROOT):
    """Порядок id раздела по index.json (для {"first": N})."""
    key = ("ordered", section, root)
    if key in _cache:
        return _cache[key]
    folder, field = INDEX[section]
    try:
        with open(os.path.join(root, "data", folder, "index.json"), encoding="utf-8") as f:
            items = json.load(f).get(field) or []
    except (OSError, ValueError):
        items = []
    if section == "land":
        out = []
        for it in items:
            land = it.get("land")
            if land and land not in out:
                out.append(land)
    elif section == "fs":
        out = [[u for u in (t.get("units") or [])] for t in items]
    else:
        out = [it.get("id") for it in items if it.get("id")]
    _cache[key] = out
    return out


def _glob(pattern, value):
    """Шаблон id: «*» — любая часть, остальное буквально (как в js/access.js)."""
    rx = "^" + ".*".join(re.escape(p) for p in str(pattern).split("*")) + "$"
    return re.match(rx, value) is not None


def split_key(key):
    section, _, ident = str(key or "").partition(":")
    return section, ident


def matches(patterns, key):
    """premium_for_all: шаблоны полных ключей («book:new-*»)."""
    return any(_glob(p, str(key)) for p in patterns or [])


def is_free(key, cfg=None, ordered=_ordered):
    cfg = cfg or load_config()
    section, ident = split_key(key)
    rule = (cfg.get("free") or {}).get(section)
    if rule is None:
        return False
    if isinstance(rule, list):
        return any(_glob(p, ident) for p in rule)
    n = int(rule.get("first") or 0) if isinstance(rule, dict) else 0
    if n <= 0 or section not in INDEX:
        return False
    head = ordered(section)[:n]
    if section == "fs":
        return any(ident in units for units in head)
    return ident in head


def has_access(state, key, cfg=None, ordered=_ordered):
    """Единая проверка права на контент (state — из read_state)."""
    cfg = cfg or load_config()
    if not state.get("launched"):
        return True
    if is_free(key, cfg, ordered):
        return True
    if cfg.get("product") in (state.get("products") or []):
        return True
    return bool(state.get("legacy")) and not matches(cfg.get("premium_for_all"), key)


# ── цена и время (Берлин без tzdata) ───────────────────

def _last_sunday(year, month):
    d = date(year, month + 1, 1) - timedelta(days=1) if month < 12 else date(year, 12, 31)
    return d - timedelta(days=(d.weekday() + 1) % 7)


def berlin_offset_ms(utc_ms):
    """CET/CEST: летнее время с последнего воскресенья марта 01:00 UTC
    до последнего воскресенья октября 01:00 UTC."""
    dt = datetime.fromtimestamp(utc_ms / 1000, timezone.utc)
    start = datetime.combine(_last_sunday(dt.year, 3), datetime.min.time(), timezone.utc) + timedelta(hours=1)
    end = datetime.combine(_last_sunday(dt.year, 10), datetime.min.time(), timezone.utc) + timedelta(hours=1)
    return (2 if start <= dt < end else 1) * 3600 * 1000


def early_bird_until(launch_ms, days):
    """Конец скидки: 23:59:59.999 по Берлину в день «дата запуска + days»."""
    local = datetime.fromtimestamp((launch_ms + berlin_offset_ms(launch_ms)) / 1000, timezone.utc)
    end_day = local.date() + timedelta(days=int(days))
    end_local = int(datetime.combine(end_day, datetime.min.time(), timezone.utc).timestamp() * 1000) + DAY_MS - 1
    return end_local - berlin_offset_ms(end_local - 3 * 3600 * 1000)


def prices(cfg=None, product=None):
    cfg = cfg or load_config()
    p = cfg["products"][product or cfg["product"]]
    early = p.get("earlyBird") or {}
    return {"regular": int(p["stars"]), "earlyBird": int(early.get("stars") or p["stars"]),
            "earlyBirdDays": int(early.get("days") or 0)}


def price_info(launch_ms, now_ms, cfg=None, product=None):
    pr = prices(cfg, product)
    until = early_bird_until(launch_ms, pr["earlyBirdDays"]) if launch_ms and pr["earlyBirdDays"] else None
    early = bool(until and now_ms <= until)
    return {"price": pr["earlyBird"] if early else pr["regular"], "earlyBird": early,
            "earlyBirdUntil": until, "prices": {"earlyBird": pr["earlyBird"], "regular": pr["regular"]}}


def min_price(cfg=None, product=None):
    pr = prices(cfg, product)
    return min(pr["earlyBird"], pr["regular"])


# ── payload счёта ──────────────────────────────────────

def make_payload(product, uid, price, nonce):
    return f"buy:{product}:{int(uid)}:{int(price)}:{nonce}"


def parse_payload(payload):
    parts = str(payload or "").split(":")
    if len(parts) != 5 or parts[0] != "buy" or not parts[2].isdigit() or not parts[3].isdigit():
        return None
    return {"product": parts[1], "uid": int(parts[2]), "price": int(parts[3]), "nonce": parts[4]}


def check_buy(pcq, cfg=None):
    """Проверки pre_checkout без хранилища. None — всё в порядке, иначе код ошибки."""
    cfg = cfg or load_config()
    p = parse_payload(pcq.get("invoice_payload"))
    if not p or p["product"] not in (cfg.get("products") or {}):
        return "bad_product"
    if p["uid"] != int((pcq.get("from") or {}).get("id") or 0):
        return "wrong_user"
    if pcq.get("currency") != "XTR" or p["price"] != int(pcq.get("total_amount") or 0):
        return "bad_price"
    if p["price"] < min_price(cfg, p["product"]):
        return "bad_price"
    return None


# ── состояние пользователя ─────────────────────────────

def _res(res, n):
    if not isinstance(res, list):
        raise PaymentsUnavailable("storage")
    out = [(r or {}).get("result") if isinstance(r, dict) else None for r in res]
    if len(out) < n or any(isinstance(r, dict) and "error" in r for r in res):
        raise PaymentsUnavailable("storage")
    return out


def _hash(flat):
    if isinstance(flat, dict):
        return flat
    if not isinstance(flat, list):
        return {}
    return {flat[i]: flat[i + 1] for i in range(0, len(flat) - 1, 2)}


def _int(v):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return 0


def read_state(pipe, uid=None, now_ms=0, cfg=None):
    """Что отдаёт /api/access: запущен ли пейвол, цена, legacy, покупки."""
    cfg = cfg or load_config()
    cmds = [["GET", "dm:launch_ts"]]
    if uid:
        cmds += [["SISMEMBER", "dm:legacy", str(uid)], ["HGETALL", f"dm:access:{uid}"]]
    out = _res(pipe(cmds), len(cmds))
    launch = _int(out[0])
    state = {"launched": bool(launch), "launchTs": launch or None, "product": cfg["product"],
             "bot": cfg.get("bot"), "legacy": False, "products": []}
    state.update(price_info(launch, now_ms, cfg))
    if uid:
        state["legacy"] = bool(_int(out[1]))
        state["products"] = sorted(k for k, v in _hash(out[2]).items() if v == "forever")
    return state


def owns_query(uid, product):
    return ["HGET", f"dm:access:{uid}", product]


# ── покупки ────────────────────────────────────────────

def record_purchase(pipe, charge, uid, product, stars, ts, payload):
    """Идемпотентно: повтор того же charge_id перезаписывает те же значения.
    Права выдаются в том же запросе, что и запись покупки."""
    if not charge:
        raise ValueError("charge id required")
    key = f"dm:purchase:{charge}"
    cmds = [
        ["HSETNX", key, "uid", str(uid)],
        ["HSET", key, "product", product, "stars", str(int(stars)), "ts", str(int(ts)),
         "payload", str(payload or "")[:128]],
        ["ZADD", "dm:purchases", "NX", str(int(ts)), charge],
    ]
    if product != DONATE:
        cmds.append(["HSET", f"dm:access:{uid}", product, "forever", product + ":charge", charge])
    out = _res(pipe(cmds), len(cmds))
    if any(r is None for r in out):
        raise PaymentsUnavailable("not saved")
    return out[0] == 1


def refund_target(pipe, uid, product):
    """charge_id покупки, по которой выданы права (или None)."""
    out = _res(pipe([["HGET", f"dm:access:{uid}", product + ":charge"]]), 1)
    if not out[0]:
        return None
    rec = _hash(_res(pipe([["HGETALL", f"dm:purchase:{out[0]}"]]), 1)[0])
    return {"charge": out[0], "stars": _int(rec.get("stars")), "ts": _int(rec.get("ts"))}


def revoke(pipe, uid, product, charge, ts):
    out = _res(pipe([["HDEL", f"dm:access:{uid}", product, product + ":charge"],
                     ["HSET", f"dm:purchase:{charge}", "refunded", str(int(ts))]]), 2)
    return out[0]


# ── запуск и legacy ────────────────────────────────────

def snapshot_legacy(pipe, now_ms):
    """Первое нажатие фиксирует dm:launch_ts (SET NX). Legacy — все из
    dm:users:joined со score < launch_ts, кроме dm:legacy:optout. Повтор
    берёт ту же дату и потому никого нового не добавляет."""
    first, launch = _res(pipe([["SET", "dm:launch_ts", str(int(now_ms)), "NX"],
                               ["GET", "dm:launch_ts"]]), 2)
    launch = _int(launch)
    if not launch:
        raise PaymentsUnavailable("launch not saved")
    ids, optout, before = _res(pipe([
        ["ZRANGEBYSCORE", "dm:users:joined", "-inf", f"({launch}"],
        ["SMEMBERS", "dm:legacy:optout"],
        ["SCARD", "dm:legacy"],
    ]), 3)
    skip = set(str(i) for i in optout or [])
    ids = [str(i) for i in ids or [] if str(i) not in skip]
    for k in range(0, len(ids), 500):
        _res(pipe([["SADD", "dm:legacy"] + ids[k:k + 500]]), 1)
    after, cut, total = _res(pipe([
        ["SCARD", "dm:legacy"],
        ["ZCOUNT", "dm:users:joined", str(launch), "+inf"],
        ["SCARD", "dm:users"],
    ]), 3)
    return {"first": first == "OK", "launch": launch, "legacy": _int(after),
            "added": _int(after) - _int(before), "cut": _int(cut), "total": _int(total),
            "optout": len(skip)}


def set_legacy(pipe, uid, on):
    """Кнопка владельца «🧪 Тест»: убрать себя из legacy и вернуть."""
    uid = str(uid)
    cmds = ([["SADD", "dm:legacy", uid], ["SREM", "dm:legacy:optout", uid]] if on
            else [["SREM", "dm:legacy", uid], ["SADD", "dm:legacy:optout", uid]])
    _res(pipe(cmds), 2)


# ── события и статистика ───────────────────────────────

def record_event(pipe, uid, event, section=""):
    if event not in EVENTS:
        raise ValueError("bad event")
    cmds = [["INCR", f"dm:stats:{event}"], ["PFADD", f"dm:stats:{event}:uniq", str(uid)]]
    if section in SECTIONS:
        cmds.append(["INCR", f"dm:stats:{event}:{section}"])
    _res(pipe(cmds), len(cmds))


def stats(pipe):
    """Сводка для /stats. Суммы считаются по самим покупкам (dm:purchase:*),
    поэтому повтор вебхука или возврат не искажают их."""
    head = ["paywall_view", "paywall_click", "invoice_open", "invoice_paid"]
    cmds = [["GET", "dm:launch_ts"], ["SCARD", "dm:legacy"], ["SCARD", "dm:users"],
            ["ZRANGE", "dm:purchases", "0", "-1"]]
    cmds += [["GET", f"dm:stats:{e}"] for e in head]
    cmds += [["PFCOUNT", f"dm:stats:{e}:uniq"] for e in head]
    cmds += [["GET", f"dm:stats:paywall_view:{s}"] for s in SECTIONS]
    out = _res(pipe(cmds), len(cmds))
    launch, legacy, users, charges = _int(out[0]), _int(out[1]), _int(out[2]), out[3] or []
    counts = dict(zip(head, (_int(v) for v in out[4:8])))
    uniq = dict(zip(head, (_int(v) for v in out[8:12])))
    by_section = {s: _int(v) for s, v in zip(SECTIONS, out[12:]) if _int(v)}
    new = 0
    if launch:
        new = _int(_res(pipe([["ZCOUNT", "dm:users:joined", str(launch), "+inf"]]), 1)[0])
    s = {"launch": launch, "legacy": legacy, "users": users, "new": new, "counts": counts,
         "uniq": uniq, "views_by_section": by_section, "buys": 0, "buyers": 0, "stars_buy": 0,
         "donates": 0, "stars_donate": 0, "refunds": 0, "stars_refunded": 0}
    buyers = set()
    for k in range(0, len(charges), 200):
        part = charges[k:k + 200]
        recs = _res(pipe([["HGETALL", f"dm:purchase:{c}"] for c in part]), len(part))
        for rec in map(_hash, recs):
            stars = _int(rec.get("stars"))
            if rec.get("product") == DONATE:
                s["donates"] += 1
                s["stars_donate"] += stars
            elif rec.get("refunded"):
                s["refunds"] += 1
                s["stars_refunded"] += stars
            else:
                s["buys"] += 1
                s["stars_buy"] += stars
                buyers.add(rec.get("uid"))
    s["buyers"] = len(buyers)
    seen = uniq["paywall_view"]
    s["conversion"] = (s["buyers"] / seen) if seen else None
    return s
