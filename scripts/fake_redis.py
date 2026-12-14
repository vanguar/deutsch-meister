"""Redis в памяти для тестов бота без сети (test_bot_users.py, test_payments.py).

Отвечает так же, как Upstash REST: call(cmd) → {"result": …},
pipe(cmds) → [{"result": …}, …]. Неизвестная команда — AssertionError,
чтобы тест сразу показал, что код начал звать что-то новое.
`down = True` — хранилище «упало»: call/pipe возвращают None.
"""
import fnmatch


def _score(v):
    """Граница ZCOUNT/ZRANGEBYSCORE: «-inf», «+inf», «(N» — строго."""
    v = str(v)
    return float(v.lstrip("(")), v.startswith("(")


class FakeRedis:
    def __init__(self):
        self.kv, self.sets, self.zsets, self.hashes, self.hll = {}, {}, {}, {}, {}
        self.down = False
        self.log = []

    def call(self, cmd, timeout=None):
        if self.down:
            return None
        return {"result": self.run(cmd)}

    def pipe(self, cmds):
        if self.down:
            return None
        return [{"result": self.run(c)} for c in cmds]

    def run(self, cmd):  # noqa: C901 — простой диспетчер команд
        self.log.append(cmd)
        op, args = cmd[0].upper(), [str(a) for a in cmd[1:]]
        if op == "GET":
            return self.kv.get(args[0])
        if op == "GETDEL":
            return self.kv.pop(args[0], None)
        if op == "SET":
            if "NX" in args[2:] and args[0] in self.kv:
                return None
            self.kv[args[0]] = args[1]
            return "OK"
        if op == "INCR":
            self.kv[args[0]] = str(int(self.kv.get(args[0], 0)) + 1)
            return int(self.kv[args[0]])
        if op == "SADD":
            s = self.sets.setdefault(args[0], set())
            n = len([m for m in args[1:] if m not in s])
            s.update(args[1:])
            return n
        if op == "SREM":
            s = self.sets.setdefault(args[0], set())
            n = len([m for m in args[1:] if m in s])
            s.difference_update(args[1:])
            return n
        if op == "SMEMBERS":
            return sorted(self.sets.get(args[0], set()))
        if op == "SISMEMBER":
            return int(args[1] in self.sets.get(args[0], set()))
        if op == "SCARD":
            return len(self.sets.get(args[0], set()))
        if op == "HSET":
            h = self.hashes.setdefault(args[0], {})
            n = 0
            for i in range(1, len(args) - 1, 2):
                n += args[i] not in h
                h[args[i]] = args[i + 1]
            return n
        if op == "HSETNX":
            h = self.hashes.setdefault(args[0], {})
            if args[1] in h:
                return 0
            h[args[1]] = args[2]
            return 1
        if op == "HGET":
            return self.hashes.get(args[0], {}).get(args[1])
        if op == "HDEL":
            h = self.hashes.get(args[0], {})
            n = len([f for f in args[1:] if f in h])
            for f in args[1:]:
                h.pop(f, None)
            return n
        if op == "HGETALL":
            out = []
            for k, v in self.hashes.get(args[0], {}).items():
                out += [k, v]
            return out
        if op == "ZADD":
            z = self.zsets.setdefault(args[0], {})
            nx = args[1] == "NX"
            score, member = (args[2], args[3]) if nx else (args[1], args[2])
            if nx and member in z:
                return 0
            new = member not in z
            z[member] = float(score)
            return int(new)
        if op in ("ZCOUNT", "ZRANGEBYSCORE"):
            lo, lo_x = _score(args[1])
            hi, hi_x = _score(args[2])
            z = self.zsets.get(args[0], {})
            hit = [m for m, s in z.items()
                   if (s > lo if lo_x else s >= lo) and (s < hi if hi_x else s <= hi)]
            return len(hit) if op == "ZCOUNT" else sorted(hit, key=lambda m: z[m])
        if op in ("ZREVRANGE", "ZRANGE"):
            z = self.zsets.get(args[0], {})
            items = sorted(z, key=lambda m: z[m], reverse=(op == "ZREVRANGE"))
            a, b = int(args[1]), int(args[2])
            return items[a:(None if b == -1 else b + 1)]
        if op == "PFADD":
            h = self.hll.setdefault(args[0], set())
            n = len(h)
            h.update(args[1:])
            return int(len(h) > n)
        if op == "PFCOUNT":
            return len(self.hll.get(args[0], set()))
        if op == "SCAN":
            pattern = args[args.index("MATCH") + 1]
            keys = [k for k in self.kv if fnmatch.fnmatch(k, pattern)]
            return ["0", keys]
        raise AssertionError(cmd)
