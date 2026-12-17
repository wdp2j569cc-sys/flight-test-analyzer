#!/usr/bin/env python3
"""Part 2 (USAR) 속도·강하율 판정을 분석 기록만으로 다시 계산 — HTML(modea.js usarLims · vdLower)과 따로 만든 구현.

    python3 usar_check.py <분석기록.json>

기록의 criteria(기체 제원) 로 기준 속도를 만들고, results 의 이착륙 speeds 와 비교해 판정한 뒤
기록의 verdict 표와 같은지 확인. 다르면 줄마다 출력하고 종료 코드 1.
  USAR 51(a): VR ≥ VS1 (단발), max(1.05 VMC, 1.10 VS1) (다발)
  USAR 51(b): V15m ≥ 1.20 VS1 (단발), max(1.10 VMC, 1.20 VS1) (다발)
  USAR 73   : VREF ≥ max(VMC, 1.3 VS0) — VMC 는 다발이거나 값이 있을 때
  USAR 75(a): 접근 속도 ≥ VREF
  USAR 233(a): 90° 측풍 ≥ 0.2 VS0 이면 실증
  USAR 473(d): 접지 강하율 ≤ 설계 제한 강하속도 (불확도 고려 규칙은 상한 판정과 같음)
  중량: 기준중량 + 연료 좌·중앙·우 + 제빙액 ≤ 최대이륙중량(USAR 25) · 설계착륙중량(USAR 473(b), 넘으면 주의)
"""
import json, math, sys


def limits(ac):
    multi = ac.get('engines') == 'multi'
    vs0, vs1, vmc = (ac.get(k) or 0 for k in ('VS0', 'VS1', 'VMC'))
    def big(*parts):
        return round(max(v * k for v, k in parts), 2) if all(v > 0 for v, _ in parts) else None
    return {
        'vr': big((vmc, 1.05), (vs1, 1.10)) if multi else big((vs1, 1.0)),
        'v15': big((vmc, 1.10), (vs1, 1.20)) if multi else big((vs1, 1.20)),
        'vref': big((vmc, 1.0), (vs0, 1.3)) if (multi or vmc > 0) else big((vs0, 1.3)),
        'xw': round(0.2 * vs0, 2) if vs0 > 0 else None,
    }


def lower(v, lim):
    if v is None or lim is None or not lim > 0:
        return '기준 없음'
    return '적합' if v >= lim else '부적합'


def upper(v, u, lim, rule):
    if v is None or not lim > 0:
        return '기준 없음'
    u = 0 if rule == 'simple' or u is None else u
    return '적합' if v + u <= lim else '부적합' if v - u > lim else '판정 보류'


def main(path):
    rec = json.load(open(path, encoding='utf-8'))
    C = rec.get('criteria') or {}
    if C.get('set') != 'USAR':
        print('기준 세트가 USAR 가 아님 — 확인할 것 없음'); return 0
    L = limits(C['aircraft'])
    bad, n = [], 0
    for k, v in L.items():
        n += 1
        if v != C['limits'][k]:
            bad.append(f'기준 속도 {k}: 기록 {C["limits"][k]} / 다시 계산 {v}')
    V = rec['verdict']
    def find(ev, key):
        return [r for r in V if r['ev'] == ev and key in r['item']]
    vref = C['aircraft']['VREF']
    exp = '기준 없음' if not vref > 0 else ('적합' if L['vref'] is not None and vref >= L['vref'] else '부적합' if L['vref'] is not None else '기준 없음')
    for r in find('기체 제원', 'VREF'):
        n += 1
        if r['verdict'] != exp: bad.append(f'USAR 73: 기록 {r["verdict"]} / 다시 계산 {exp}')
    res = rec['results']
    for e in res['takeoffs']:
        ev, sp = f'이륙 #{e["k"]}', e['speeds']
        for key, val, lim in (('VR', sp.get('vr'), L['vr']), ('V15m', sp.get('v15'), L['v15'])):
            for r in find(ev, key):
                if key == 'VR' and val is None: continue      # 피치가 없거나 안 들림 → 판정 보류/기준 없음 (값 없음)
                n += 1; got = lower(val, lim)
                if abs((r['value'] or 0) - round(val, 1)) > 0.051 or r['verdict'] != got:
                    bad.append(f'{ev} {key}: 기록 {r["value"]} {r["verdict"]} / 다시 계산 {val:.2f} {got}')
    for e in res['landings']:
        ev, sp = f'착륙 #{e["k"]}', e['speeds']
        for r in find(ev, '접근 속도'):
            n += 1; v = sp.get('vapp'); got = lower(v, vref if vref > 0 else None)
            if r['verdict'] != got: bad.append(f'{ev} 접근 속도: 기록 {r["verdict"]} / 다시 계산 {got}')
        for r in find(ev, '강하율'):
            n += 1; got = upper(e['sink'], e.get('sinkU'), C['sinkLimit'], C['rule'])
            if got == '적합' and e['sink'] is not None and C['sinkCaution'] > 0 and e['sink'] > C['sinkCaution']: got = '주의'
            if r['verdict'] != got: bad.append(f'{ev} 강하율: 기록 {r["verdict"]} / 다시 계산 {got}')
    for e in res['takeoffs'] + res['landings']:
        ev = ('이륙' if 'liftoff' in e else '착륙') + f' #{e["k"]}'
        for r in find(ev, '측풍 실증'):
            n += 1; xk = e['speeds'].get('xwind'); got = '적합' if xk is not None and L['xw'] is not None and xk >= L['xw'] else '기준 없음'
            if r['verdict'] != got: bad.append(f'{ev} 측풍 실증: 기록 {r["verdict"]} / 다시 계산 {got}')
    # 중량 (v0.39): 기준중량 + 임무장비 1~4 (0.91.0) + 탱크별 연료 + 제빙액, 이륙 ≤ 최대이륙중량(넘으면 부적합) · 착륙 ≤ 설계착륙중량(넘으면 주의)
    ac, nw = C['aircraft'], 0
    for e in res['takeoffs'] + res['landings']:
        to = 'liftoff' in e; ev = ('이륙' if to else '착륙') + f' #{e["k"]}'; W = e['speeds'].get('weight') or {}
        parts = [v for v in (W.get('parts') or {}).values()]
        base = ac.get('baseWeight') or 0
        pay = sum(v for i, v in enumerate(ac.get('payload') or []) if v and v > 0 and f'pay{i + 1}' not in (W.get('parts') or {}))      # 0.91.0 임무장비 1~4 (옛 기록 = 0), 0.92.0 자료 열 칸은 빼기
        w = base + pay + sum(parts) if base > 0 and parts and all(v is not None for v in parts) else None
        lim = ac.get('mtow' if to else 'mlw') or 0
        exp = '기준 없음' if w is None or not lim > 0 else '적합' if w <= lim else ('부적합' if to else '주의')
        for r in find(ev, '이륙 중량' if to else '착륙 중량'):
            n += 1; nw += 1
            if r['verdict'] != exp or (w is not None and abs((r['value'] or 0) - round(w, 1)) > 0.051):
                bad.append(f'{ev} 중량: 기록 {r["value"]} {r["verdict"]} / 다시 계산 {w} {exp}')
    if nw: print(f'중량 판정 {nw}개 포함')
    for b in bad: print('다름:', b)
    print(f'USAR 판정 {n}개 다시 계산 — {"모두 같음" if not bad else f"{len(bad)}개 다름"}')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1]))
