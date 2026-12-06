#!/usr/bin/env python3
"""MATLAB 패키지(fta_recompute) 의 기준값 만들기 — 같은 계산을 Python 으로 독립 구현.

    python3 reference.py <분석기록.json> <공통시간축.csv> [<결과.json>]

HTML 의 계산 정의(app.js gsWalk / computeEvents, modea.js vdUpper)를 그대로 옮김:
- 지상활주 거리 = GS(m/s) 사다리꼴 적분. gsBridge 초 이하 공백은 앞뒤 값을 직선으로 이음, 그보다 길면 0.
- 접지 강하율 = (h[D-k] - h[D]) / (k*dt), k = max(1, round(sinkWin/dt)),
  h = 레이더 고도(있으면) 아니면 해발(또는 WGS) 고도.
- 판정(상한 기준): guard = 측정값+U ≤ 기준 적합, 측정값-U > 기준 부적합, 그 사이 판정 보류. simple = U 를 0 으로.
- 바람 (FAA AC 25-7D Chg 1 9.5.2.3, app.js acWind): 구간 = 이륙 브레이크 해제 → 50 ft, 착륙 50 ft → 완전 정지(없으면 활주 끝).
  성분 = 풍속 × cos/sin(풍향 − 진행 방위) × (10/H)^(1/7) (H = 풍속계 높이, 기체 계산 바람은 기체 높이 + 센서 지상 높이, 5 ft 이상).
  평균 = 사다리꼴 적분 / 유효 시간, 돌풍 = 가운데 이동평균(gustSec) 의 최대 |값|.
"""
import csv, json, math, sys

SPEED = {'km/h': 1 / 3.6, 'kt': 0.514444, 'm/s': 1.0, 'mph': 0.44704}


def unit_of(head):
    return head[head.rfind('[') + 1:-1] if head.endswith(']') and '[' in head else ''


def read_grid(path):
    with open(path, encoding='utf-8-sig', newline='') as f:
        rd = csv.reader(f)
        head = next(rd)
        cols = [[] for _ in head]
        for row in rd:
            for j, h in enumerate(head):
                x = row[j] if j < len(row) else ''
                if j in (1, 2):
                    cols[j].append(x)
                else:
                    try:
                        cols[j].append(float(x))
                    except ValueError:
                        cols[j].append(math.nan)
    return head, cols


def gs_walk(gs, dt, a, b, bridge):
    mx = round(bridge / dt)
    prev, d = -1, 0.0
    for i in range(a, b + 1):
        if not math.isfinite(gs[i]):
            continue
        if prev >= 0:
            n = i - prev
            if n == 1 or n <= mx:
                d += (gs[prev] + gs[i]) / 2 * dt * n
        prev = i
    return d if prev >= 0 else math.nan


def vd_upper(v, u, lim, rule):
    if not math.isfinite(v) or not (lim > 0):
        return '기준 없음'
    u = 0 if rule == 'simple' or not math.isfinite(u) else u
    return '적합' if v + u <= lim else '부적합' if v - u > lim else '판정 보류'


FT50, HMIN = 15.24, 1.524


def rnd(x):
    return int(math.floor(x + 0.5))


def k10(h):
    return (10 / max(HMIN, h)) ** (1 / 7)


def run_heading(cfg, lat, lon, a, b):
    """활주로(분석 설정) 중 a 지점에서 가장 가까운 것의 방위, 진행 방향(a → b)으로"""
    best = None
    for r in cfg.get('runways', []):
        try:
            la1, lo1, la2, lo2 = (float(r[k]) for k in ('lat1', 'lon1', 'lat2', 'lon2'))
        except (KeyError, ValueError):
            continue
        ky = 111320.0
        kx = ky * math.cos(math.radians(la1))
        d = ((lo2 - lo1) * kx, (la2 - la1) * ky)
        L = math.hypot(*d)
        u = (d[0] / L, d[1] / L)
        pe = ((lon[a] - lo1) * kx, (lat[a] - la1) * ky)
        s = min(max(pe[0] * u[0] + pe[1] * u[1], 0), L)
        dist = math.hypot(pe[0] - s * u[0], pe[1] - s * u[1])
        if best is None or dist < best[0]:
            mv = ((lon[b] - lon[a]) * kx, (lat[b] - lat[a]) * ky)
            hd = math.degrees(math.atan2(u[0], u[1])) % 360
            best = (dist, hd if mv[0] * u[0] + mv[1] * u[1] >= 0 else (hd + 180) % 360)
    return best[1] if best else math.nan


def ac_wind(cfg, cols, col, dt, h, typ, a, b, hd):
    N = len(cols[0])
    k = max(1, rnd(min(30, max(1, cfg.get('gustSec', 3))) / dt / 2))
    i0, i1 = max(0, a - k), min(N - 1, b + k)
    kA = lambda i: k10((max(0, h[i]) if math.isfinite(h[i]) else 0) + cfg.get('windAdsH', 2))
    def comp(ks, kd, kfun):
        if ks not in col or kd not in col:
            return None
        ws, wd = cols[col[ks]], cols[col[kd]]
        out = ([], [])
        for i in range(i0, i1 + 1):
            ok = math.isfinite(hd) and math.isfinite(ws[i]) and math.isfinite(wd[i])
            out[0].append(kfun(i) * ws[i] * math.cos(math.radians(wd[i] - hd)) if ok else math.nan)
            out[1].append(kfun(i) * ws[i] * math.sin(math.radians(wd[i] - hd)) if ok else math.nan)
        return out if any(math.isfinite(x) for x in out[0]) else None
    meas = comp('wspd', 'wdir', lambda i: k10(cfg.get('windH', 10)))
    est = comp('w:ws', 'w:wd', kA)
    def stat(A):
        n, w = len(A), 2 * k + 1
        G = []
        for i in range(n):
            v = [A[j] for j in range(max(0, i - k), min(n - 1, i + k) + 1) if math.isfinite(A[j])]
            G.append(sum(v) / len(v) if len(v) * 2 >= w else math.nan)
        s = d = 0.0
        gu = math.nan
        for i in range(a, b + 1):
            j = i - i0
            if i < b and math.isfinite(A[j]) and math.isfinite(A[j + 1]):
                s += (A[j] + A[j + 1]) / 2 * dt
                d += dt
            if math.isfinite(G[j]) and not (abs(G[j]) <= abs(gu)):
                gu = G[j]
        return (s / d if d > 0 else math.nan), gu
    src = meas or est
    cm, cg = stat(src[1]) if src else (math.nan, math.nan)
    hm, _ = stat(src[0]) if src else (math.nan, math.nan)
    return {'i0': a, 'i1': b, 'heading': hd, 'head': hm, 'cross': cm, 'gust': cg, 'src': 'meas' if meas else 'est' if est else None}


def height(cols, col, cfg, ref, typ):
    """지면 위 높이: 레이더 고도 (이륙은 toRef 가 radalt 일 때) 아니면 고도 − 기준 지점 고도"""
    if 'radalt' in col and (typ == 'ld' or cfg.get('toRef', 'radalt') == 'radalt'):
        return cols[col['radalt']]
    k_alt = 'alt_msl' if 'alt_msl' in col else 'alt_wgs'
    return [x - cols[col[k_alt]][ref] for x in cols[col[k_alt]]]


def main(rec_path, grid_path):
    rec = json.load(open(rec_path, encoding='utf-8'))
    R, cfg = rec['results'], rec['profile']['cfg']
    head, cols = read_grid(grid_path)
    G = R['grid']
    dt = G['dt']
    col = {k: head.index(h) for k, h in G['columns'].items() if h in head}
    gs = [x * SPEED[unit_of(head[col['gs']])] for x in cols[col['gs']]]
    t = cols[0]
    out = {'takeoffs': [], 'landings': []}
    num = lambda x: math.nan if x is None else x
    for e in R['takeoffs']:
        a, b, c = e['rollStart']['i'], e['liftoff']['i'], (e['complete'] or {}).get('i')
        roll = gs_walk(gs, dt, a, b, cfg['gsBridge'])
        hgt = height(cols, col, cfg, b, 'to')
        lim = rnd(120 / dt)
        w1 = next((i for i in range(b, min(len(t), b + lim)) if math.isfinite(hgt[i]) and hgt[i] >= FT50), c if c is not None else b)
        hd = run_heading(cfg, cols[col['lat']], cols[col['lon']], a, b)
        out['takeoffs'].append({'k': e['k'], 'rollGS': roll, 'totalGS': gs_walk(gs, dt, a, c, cfg['gsBridge']) if c is not None else math.nan,
                                'rollTime': t[b] - t[a],
                                'verdict': vd_upper(roll, num(e['rollU']), cfg.get('accToRoll', 0), cfg.get('accRule', 'guard')),
                                'wind': ac_wind(cfg, cols, col, dt, hgt, 'to', a, w1, hd)})
    for e in R['landings']:
        D, E = e['touchdown']['i'], e['rollEnd']['i']
        roll = gs_walk(gs, dt, D, E, cfg['gsBridge'])
        if 'radalt' in col:
            h = cols[col['radalt']]
        else:
            k_alt = 'alt_msl' if 'alt_msl' in col else 'alt_wgs'
            h = [x - cols[col[k_alt]][D] for x in cols[col[k_alt]]]
        kk = max(1, round(cfg['sinkWin'] / dt))
        sink = (h[D - kk] - h[D]) / (kk * dt) if D - kk >= 0 else math.nan
        # 부적합 기준: 기준 세트 Part 2(v0.38 기본) = sinkUsar 2.13 m/s(7 ft/s), FAA = sinkWarn, critSet 없는 예전 기록 = sinkWarn
        lim = cfg['sinkWarn'] if cfg.get('critSet') in (None, '', 'faa') else cfg.get('sinkUsar', 2.13)
        st = vd_upper(sink, num(e['sinkU']), lim, cfg.get('accRule', 'guard'))
        if st == '적합' and cfg['sinkCaution'] > 0 and sink > cfg['sinkCaution']:
            st = '주의'
        lst = '주의' if not e['rollEnded'] else vd_upper(roll, num(e['rollU']), cfg.get('accLdRoll', 0), cfg.get('accRule', 'guard'))
        lim = rnd(120 / dt)
        w0 = next((i for i in range(D - 1, max(0, D - lim), -1) if math.isfinite(h[i]) and h[i] >= FT50), (e['gate'] or e['touchdown'])['i'])
        stop = -1                       # 완전 정지: 활주 끝 뒤 20 s 안에 GS < fullStopGs 가 1 s 이어짐 (app.js computeEvents)
        gk = cols[col['gs']]
        if e['rollEnded']:
            hold = max(1, rnd(1 / dt))
            for i in range(D, min(len(t) - 1, E + rnd(20 / dt)) + 1):
                if all(math.isfinite(gk[j]) and gk[j] < cfg.get('fullStopGs', 5) for j in range(i, min(len(t), i + hold))):
                    stop = i
                    break
        w1 = stop if stop >= 0 else E
        hd = run_heading(cfg, cols[col['lat']], cols[col['lon']], max(0, w0), w1)
        out['landings'].append({'k': e['k'], 'rollGS': roll, 'rollTimeGrid': t[E] - t[D], 'sink': sink, 'sinkVerdict': st, 'rollVerdict': lst,
                                'wind': ac_wind(cfg, cols, col, dt, h, 'ld', w0, w1, hd)})
    return out


if __name__ == '__main__':
    res = main(sys.argv[1], sys.argv[2])
    clean = lambda o: {k: clean(v) for k, v in o.items()} if isinstance(o, dict) else [clean(v) for v in o] if isinstance(o, list) else None if isinstance(o, float) and not math.isfinite(o) else o
    txt = json.dumps(clean(res), ensure_ascii=False, indent=1)
    if len(sys.argv) > 3:
        open(sys.argv[3], 'w', encoding='utf-8').write(txt)
    print(txt)
