#!/usr/bin/env python3
"""MATLAB 패키지(fta_recompute) 의 기준값 만들기 — 같은 계산을 Python 으로 독립 구현.

    python3 reference.py <분석기록.json> <공통시간축.csv> [<결과.json>]

HTML 의 계산 정의(app.js gsWalk / computeEvents, modea.js vdUpper)를 그대로 옮김:
- 지상활주 거리 = GS(m/s) 사다리꼴 적분. gsBridge 초 이하 공백은 앞뒤 값을 직선으로 이음, 그보다 길면 0.
- 접지 강하율 = (h[D-k] - h[D]) / (k*dt), k = max(1, round(sinkWin/dt)),
  h = 레이더 고도(있으면) 아니면 해발(또는 WGS) 고도.
- 판정(상한 기준): guard = 측정값+U ≤ 기준 적합, 측정값-U > 기준 부적합, 그 사이 판정 보류. simple = U 를 0 으로.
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
        out['takeoffs'].append({'k': e['k'], 'rollGS': roll, 'totalGS': gs_walk(gs, dt, a, c, cfg['gsBridge']) if c is not None else math.nan,
                                'rollTime': t[b] - t[a],
                                'verdict': vd_upper(roll, num(e['rollU']), cfg.get('accToRoll', 0), cfg.get('accRule', 'guard'))})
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
        st = vd_upper(sink, num(e['sinkU']), cfg['sinkWarn'], cfg.get('accRule', 'guard'))
        if st == '적합' and cfg['sinkCaution'] > 0 and sink > cfg['sinkCaution']:
            st = '주의'
        lst = '주의' if not e['rollEnded'] else vd_upper(roll, num(e['rollU']), cfg.get('accLdRoll', 0), cfg.get('accRule', 'guard'))
        out['landings'].append({'k': e['k'], 'rollGS': roll, 'rollTimeGrid': t[E] - t[D], 'sink': sink, 'sinkVerdict': st, 'rollVerdict': lst})
    return out


if __name__ == '__main__':
    res = main(sys.argv[1], sys.argv[2])
    clean = lambda o: {k: clean(v) for k, v in o.items()} if isinstance(o, dict) else [clean(v) for v in o] if isinstance(o, list) else None if isinstance(o, float) and not math.isfinite(o) else o
    txt = json.dumps(clean(res), ensure_ascii=False, indent=1)
    if len(sys.argv) > 3:
        open(sys.argv[3], 'w', encoding='utf-8').write(txt)
    print(txt)
