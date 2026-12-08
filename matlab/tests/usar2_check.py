#!/usr/bin/env python3
"""v0.52 판정(이륙 포기 · 복행 · 착륙 퍼포이징 · 지상 루프)을 공통 시간축 CSV 로 다시 계산 — HTML(usar2.js)과 따로 만든 구현.

    python3 usar2_check.py <usar2_case.json> <usar2_grid.csv>

case JSON 의 설정으로 CSV 를 분석해 case.html(HTML 결과 · 판정)과 같은지 확인. 다르면 줄마다 출력하고 종료 코드 1.
  이륙 포기 (U1490(e) · U1492): 지상에서 GS 가 rollGs 를 넘어 가속 → 공중에 안 뜨고 GS ≤ stopGs.
      최대 GS ≥ max(rollGs, rtoGs). 방식 신호가 있으면 자동이륙 · 이륙중지 방식을 거친 것만.
      시작 = 브레이크 해제 → 자동이륙 방식 진입 → GS 기준값 (앞 60 s 안), 결심 = 이륙중지 방식 진입(없으면 최대 GS),
      정지 = 결심 뒤 30 s 안 GS < fullStopGs 가 1 s 이어진 첫 점. 거리 = GS 사다리꼴 적분(gsBridge 이하 공백은 이음).
  복행 (U1490(f) · USAR 77): 공중 구간마다 ① 복행 방식 진입 → 60 s 안 최저점, ② 높이로: gaMaxH 이하 · 앞뒤 5 s 최저 ·
      앞 60 s 에서 15 m 넘게 내려옴 · 뒤 120 s 안에 gaClimb 넘게 올라감 (①과 60 s 안이면 같은 것).
      상승 구배 = (최저점 → +gaClimb 높이) 높이 차 ÷ GS 적분 거리 × 100.
  퍼포이징 (USAR 75(c)): 접지 → 정지(최대 30 s) 피치각, porpAmp° 히스테리시스 극값 사이 = 오르내림 한 번, 2번 = 1주기.
  지상 루프: 같은 구간 기수 방위(360° 이어 붙임), 0.5 s 기울기 최대 |°/s|, 활주로 방위와 차이 최대.
"""
import csv, json, math, re, sys

NAN = float('nan')


def fin(x):
    return isinstance(x, (int, float)) and math.isfinite(x)


def mode_keys(tok):
    """core.js enumKeys: 0x58 → 88 과 58, 01 꼴 → 2진 · 10진, 숫자 → 그 값."""
    if re.fullmatch(r'0x[0-9a-f]+', tok, re.I):
        ks = [int(tok, 16)]
        if re.fullmatch(r'0x[0-9]+', tok, re.I):
            ks.append(int(tok[2:], 10))
        return ks
    if re.fullmatch(r'[01]{2,}', tok):
        return [int(tok, 2), int(tok, 10)]
    try:
        return [float(tok)]
    except ValueError:
        return []


def mode_set(v, pat, table):
    s = str(v if v is not None else '').strip()
    if s:
        try:
            x = int(s, 16) if re.fullmatch(r'0x[0-9a-f]+', s, re.I) else float(s)
            return {x} if math.isfinite(x) else set()
        except ValueError:
            return set()
    out = set()
    if not pat:
        return out
    for line in re.split(r'\r?\n|;', table or ''):
        m = re.match(r'^([^\s=:,]+)\s*[=:,]?\s*(.+)$', line.strip())
        if m and re.search(pat, m.group(2), re.I):
            out.update(mode_keys(m.group(1)))
    return out


def gs_dist(gs, dt, bridge, a, b):
    """core.js gsWalkOn 과 같은 정의 (gs km/h → m)."""
    mx = round(bridge / dt) if bridge else 0
    prev, d, any_ = -1, 0.0, False
    for i in range(a, b + 1):
        if not fin(gs[i]):
            continue
        any_ = True
        if prev >= 0:
            n = i - prev
            if n == 1 or n <= mx:
                d += (gs[prev] + gs[i]) / 2 / 3.6 * dt * n
        prev = i
    return d if any_ else NAN


def detect_rto(G, c):
    N, dt, gs, st, mode, brake, cas = G['N'], G['dt'], G['gs'], G['st'], G.get('mode'), G.get('brake'), G.get('cas')
    ato = mode_set(c['atoMode'], None, c['modeTable'])
    rto = mode_set(c['rtoMode'], r'이륙\s*(중지|포기|중단)|reject|abort', c['modeTable'])
    mode_on = mode is not None and bool(ato or rto)
    roll, stop, full = c['rollGs'], c['stopGs'], c['fullStopGs']
    vmin = max(roll or 0, c['rtoGs'] or 0)
    hold, gap = max(1, round(1 / dt)), max(1, round((c['gsBridge'] or 0) / dt))
    edge = lambda S, a, b: next((i for i in range(max(1, a), b + 1) if mode[i] in S and mode[i - 1] not in S), -1) if (mode is not None and S) else -1
    seen = lambda S, a, b: mode is not None and bool(S) and any(mode[i] in S for i in range(a, b + 1))
    out, prev_end, i = [], 0, 1
    while i < N:
        if not (st[i] == 1 and gs[i] > roll and not (gs[i - 1] > roll) and st[i - 1] == 1):
            i += 1
            continue
        j, pk, air, last = i, i, False, i
        while j < N - 1:
            if st[j] == 0:
                air = True
                break
            if fin(gs[j]):
                last = j
                if gs[j] <= stop:
                    break
                if gs[j] > gs[pk]:
                    pk = j
            elif j - last > gap:
                break
            j += 1
        w0 = max(1, i - round(60 / dt), prev_end + 1)
        prev_end = j
        if air or not (gs[pk] >= vmin) or not (gs[j] <= stop):
            i = j + 1
            continue
        a, a_by = -1, 'GS 기준값'
        if brake is not None:
            for k in range(i, w0, -1):
                if fin(brake[k]) and abs(brake[k] - c['brakeRel']) < 1e-9 and fin(brake[k - 1]) and abs(brake[k - 1] - c['brakeRel']) >= 1e-9:
                    a, a_by = k, '브레이크 해제'
                    break
        if a < 0 and mode is not None and ato:
            k = edge(ato, w0, i)
            if k >= 0:
                a, a_by = k, '자동이륙 방식 진입'
        if a < 0:
            a = i
        if mode_on and not seen(ato, a, j) and not seen(rto, a, j):
            i = j + 1
            continue
        dm = edge(rto, a, j) if mode is not None else -1
        d = dm if dm >= 0 else pk
        s, lim = -1, min(N - 1, j + round(30 / dt))
        for k in range(d, lim + 1):
            if gs[k] < full and all(gs[q] < full for q in range(k, min(N, k + hold))):
                s = k
                break
        s_name = '정지' if s >= 0 else f'GS < {stop} km/h'
        if s < 0:
            s = j
        vd, ts = gs[d], (s - d) * dt
        gss = gs[s] if fin(gs[s]) else 0
        out.append({'start': a, 'startBy': a_by, 'decision': d, 'decisionBy': '이륙중지 방식 진입' if dm >= 0 else '최대 GS 시점 (감속 시작)',
                    'stop': s, 'stopBy': s_name, 'peak': pk, 'vmax': gs[pk], 'vDecision': vd, 'asDecision': cas[d] if cas is not None else NAN,
                    'accelStop': gs_dist(gs, dt, c['gsBridge'], a, s), 'stopDist': gs_dist(gs, dt, c['gsBridge'], d, s), 'tStop': ts,
                    'decel': (vd - gss) / 3.6 / ts if ts > 0 and fin(vd) else NAN, 'estimated': not mode_on})
        i = j + 1
    return out


def detect_ga(G, c):
    N, dt, st, H, mode, cas, gs = G['N'], G['dt'], G['st'], G.get('radalt'), G.get('mode'), G.get('cas'), G['gs']
    if H is None:
        return []
    gam = mode_set(c['gaMode'], r'복행|go\s*-?\s*around|balk', c['modeTable'])
    hmax, climb, desc = c['gaMaxH'] or 60, c['gaClimb'] or 30, 15
    w60, w5 = round(60 / dt), max(1, round(5 / dt))
    out = []

    def add(ini, m, by):
        k2 = -1
        for k in range(m, min(N, m + 2 * w60)):
            if st[k] == 1:
                break
            if fin(H[k]) and H[k] >= H[m] + climb:
                k2 = k
                break
        h_ini = H[ini] if ini >= 0 else NAN
        dist = gs_dist(gs, dt, c['gsBridge'], m, k2) if k2 > 0 else NAN
        vmin = NAN
        if cas is not None:
            for j in range(ini if ini >= 0 else m, (k2 if k2 > 0 else m) + 1):
                if fin(cas[j]) and not (cas[j] >= vmin):
                    vmin = cas[j]
        out.append({'start': ini, 'startBy': by, 'min': m, 'climbEnd': k2, 'hStart': h_ini, 'hMin': H[m], 'loss': h_ini - H[m] if fin(h_ini) else NAN,
                    'gradient': (H[k2] - H[m]) / dist * 100 if fin(dist) and dist > 0 else NAN, 'dist': dist,
                    'tClimb': (k2 - m) * dt if k2 > 0 else NAN, 'vmin': vmin})

    p = 0
    while p < N:
        if st[p] != 0:
            p += 1
            continue
        q = p
        while q < N - 1 and st[q + 1] == 0:
            q += 1
        used = []
        if mode is not None and gam:
            for i in range(p + 1, q + 1):
                if mode[i] in gam and mode[i - 1] not in gam:
                    m = i
                    for k in range(i, min(q, i + w60) + 1):
                        if fin(H[k]) and not (H[k] >= H[m]):
                            m = k
                    add(i, m, '복행 방식 진입')
                    used.append(m)
        m = p + w5
        while m <= q - 1:
            hm = H[m]
            if fin(hm) and hm <= hmax and not any(fin(H[k]) and H[k] < hm for k in range(max(p, m - w5), min(q, m + w5) + 1)):
                pre = max([H[k] for k in range(max(p, m - w60), m) if fin(H[k])], default=-math.inf)
                post = max([H[k] for k in range(m + 1, min(q, m + 2 * w60) + 1) if fin(H[k])], default=-math.inf)
                if pre >= hm + desc and post >= hm + climb:
                    if not any(abs(u - m) <= w60 for u in used):
                        add(-1, m, '높이로 찾음 (방식 신호 없음: 최저점 기준)')
                        used.append(m)
                    m += w60
            m += 1
        p = q + 1
    out.sort(key=lambda x: x['min'])
    return out


def ld_dyn(G, c, L):
    i0, i1 = L['touchdown'] - 1, L['stop'] - 1
    dt = G['dt']
    i1 = min(i1, i0 + int(math.floor(30 / dt + 1e-9)))
    A = c['porpAmp'] or 2
    o = {}
    p = G.get('pitch')
    if p is not None:
        ext = last = NAN
        hi, lo, dirn, n, pp = -math.inf, math.inf, 0, 0, 0.0
        for j in range(i0, i1 + 1):
            v = p[j]
            if not fin(v):
                continue
            turn = None
            if dirn > 0:
                if v > ext:
                    ext = v
                elif ext - v >= A:
                    turn = -1
            elif dirn < 0:
                if v < ext:
                    ext = v
                elif v - ext >= A:
                    turn = 1
            else:
                hi, lo = max(hi, v), min(lo, v)
                if hi - v >= A:
                    dirn, ext = -1, v
                elif v - lo >= A:
                    dirn, ext = 1, v
            if turn is not None:
                if fin(last):
                    n += 1
                    pp = max(pp, abs(ext - last))
                last, ext, dirn = ext, v, turn
        o['porpoise'] = {'swings': n, 'cycles': n // 2, 'maxPP': pp, 'amp': A}
    h = G.get('hdg')
    if h is not None:
        ts, hs, off, prev = [], [], 0.0, NAN
        for j in range(i0, i1 + 1):
            v = h[j]
            if not fin(v):
                continue
            if fin(prev):
                d = v + off - prev
                if d > 180:
                    off -= 360
                elif d < -180:
                    off += 360
            v += off
            prev = v
            ts.append(j * dt)
            hs.append(v)
        rate, dev, q = NAN, NAN, 0
        for k in range(len(ts)):
            while q < len(ts) and ts[q] < ts[k] + 0.5:
                q += 1
            r = q - 1
            if r > k and ts[r] - ts[k] > 0.2:
                x = abs((hs[r] - hs[k]) / (ts[r] - ts[k]))
                if not (x <= rate):
                    rate = x
        rh = L['rwyHdg'] if L['dir'] > 0 else (L['rwyHdg'] + 180) % 360
        for v in hs:
            d = abs(math.fmod(math.fmod(v + (c.get('hdgVar') or 0) - rh, 360) + 540, 360) - 180)
            if not (d <= dev):
                dev = d
        o['groundLoop'] = {'maxRate': rate, 'maxDev': dev}
    return o


def upper(v, lim):
    return '기준 없음' if not fin(v) or not (lim > 0) else '적합' if v <= lim else '부적합'


def lower(v, lim):
    return '기준 없음' if not fin(v) or not (lim > 0) else '적합' if v >= lim else '부적합'


def verdicts(R, A, Y, c):
    V = []
    for k, r in enumerate(R, 1):
        V.append({'ev': f'이륙 포기 #{k}', 'item': '가속-정지 거리', 'value': r['accelStop'], 'st': upper(r['accelStop'], c['accAsd'])})
    for k, a in enumerate(A, 1):
        nm, dh = f'복행 #{k}', c['acDh']
        V.append({'ev': nm, 'item': '복행 시작 높이', 'value': a['hStart'], 'st': ('적합' if a['hStart'] >= dh else '주의') if dh > 0 and fin(a['hStart']) else '기준 없음'})
        V.append({'ev': nm, 'item': '최저 높이', 'value': a['hMin'], 'st': ('적합' if a['hMin'] >= c['gaMinH'] else '부적합') if c['gaMinH'] > 0 else '적합'})
        V.append({'ev': nm, 'item': '상승 구배', 'value': a['gradient'], 'st': lower(a['gradient'], c['gaGrad']) if fin(a['gradient']) else '판정 보류'})
    P, Q = Y['porpoise'], Y['groundLoop']
    V.append({'ev': '착륙 #1', 'item': '퍼포이징', 'value': P['cycles'], 'st': '주의' if P['cycles'] >= (c['porpCyc'] or 2) else '적합'})
    V.append({'ev': '착륙 #1', 'item': '지상 루프 변화율', 'value': Q['maxRate'], 'st': ('주의' if Q['maxRate'] > c['gloopRate'] else '적합') if c['gloopRate'] > 0 and fin(Q['maxRate']) else '기준 없음'})
    V.append({'ev': '착륙 #1', 'item': '지상 루프 방향 차이', 'value': Q['maxDev'], 'st': ('주의' if Q['maxDev'] > c['gloopHdg'] else '적합') if c['gloopHdg'] > 0 else '기준 없음'})
    return V


def read_grid(path, columns):
    with open(path, encoding='utf-8-sig', newline='') as f:
        rows = list(csv.reader(f))
    head, body = rows[0], rows[1:]
    G = {'N': len(body)}
    for key, name in columns.items():
        if name in head:
            j = head.index(name)
            G[key] = [float(r[j]) if r[j] != '' else NAN for r in body]
    t = [float(r[0]) for r in body]
    G['dt'] = (t[-1] - t[0]) / (len(t) - 1)
    return G


def same(a, b, tol=1e-4):
    if isinstance(b, bool) or isinstance(b, str) or isinstance(a, str):
        return a == b
    if b is None:
        return a is None or (isinstance(a, float) and not math.isfinite(a)) or a == -1
    return fin(a) and abs(a - b) <= tol * max(1, abs(b))


def main(case_path, grid_path):
    C = json.load(open(case_path, encoding='utf-8'))
    c, H = C['cfg'], C['html']
    G = read_grid(grid_path, C['grid']['columns'])
    G['dt'] = C['grid']['dt']
    G['st'] = [int(x) for x in G['st']]
    R, A, Y = detect_rto(G, c), detect_ga(G, c), ld_dyn(G, c, C['landing'])
    idx = ('start', 'decision', 'stop', 'peak', 'min', 'climbEnd')
    for lst in (R, A):
        for x in lst:
            for k in idx:
                if k in x and x[k] >= 0:
                    x[k] += 1          # 행 번호 1부터
    bad = []

    def cmp(name, mine, html):
        if len(mine) != len(html):
            bad.append(f'{name}: {len(mine)}건 (HTML {len(html)}건)')
            return
        for n, (x, y) in enumerate(zip(mine, html), 1):
            for k, w in y.items():
                if not same(x.get(k), w):
                    bad.append(f'{name} #{n} {k}: {x.get(k)} (HTML {w})')

    cmp('이륙 포기', R, H['rto'])
    cmp('복행', A, H['ga'])
    for part in ('porpoise', 'groundLoop'):
        cmp(part, [Y[part]], [H['dynamics'][part]])
    V = verdicts(R, A, Y, c)
    cmp('판정', V, H['verdict'])
    n = sum(len(x) for x in H['rto'] + H['ga']) + sum(len(H['dynamics'][p]) for p in H['dynamics']) + 4 * len(H['verdict'])
    print(f'usar2 확인: 이륙 포기 {len(R)} · 복행 {len(A)} · 퍼포이징 {Y["porpoise"]["cycles"]}주기 · 지상 루프 {Y["groundLoop"]["maxRate"]:.3g} °/s · 값 {n}개 비교')
    for b in bad:
        print('  다름:', b)
    print('HTML 과 같음' if not bad else f'다름 {len(bad)}개')
    return 0 if not bad else 1


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1], sys.argv[2]))
