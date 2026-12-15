function X = fta_evtaxis(D, type, k)
%FTA_EVTAXIS  이착륙 그래프 공통 시간축 (v0.77, HTML evtgeom.js evtT0On · plot.js evtXAxis 와 같은 규칙).
%
%   X = fta_evtaxis(D, 'to', 1)
%     X.t0     기준 시각 [s]  이륙 = 이륙시작 (없으면 이륙), 착륙 = 접지
%     X.ref    기준 이름 ('이륙시작' · '이륙' · '접지'),  X.label = '이륙시작 기준 시간 [s] (− 이전 · + 이후)' (0.87.0 부호 뜻)
%     X.i0,i1  그림 구간 = 경로 · 높이 그림 구간 (이륙: 자동이륙 시작 → 반대쪽 EOR + 216 m, 착륙: 진입 EOR − 216 m → 정지)
%     X.xr     가로축 범위 [t(i0) t(i1)] − t0
%     X.step   눈금 간격 [s] (0.5 · 1 · 2 · 5 · 10 · 15 · 30 · 60 … 중 구간 ÷ 간격 ≤ 9 인 가장 작은 값), X.ticks 눈금
%   이 이착륙의 모든 시간 그래프(바람 · 성능 해석 · 대지속도·높이 · 이착륙 시간 그래프)가 이 축을 씀 — 스케일 · 눈금이 다르지 않게.
type = lower(type); G = D.grid;
if isempty(G), error('fta:nogrid', '공통 시간축 CSV 가 필요합니다.'); end
I = fta_draw_graph([], D, 'range', type, k);
if strcmp(type, 'to')
  e = D.takeoffs(k);
  if isfinite(e.rollStart.t), t0 = e.rollStart.t; ref = '이륙시작'; else, t0 = e.liftoff.t; ref = '이륙'; end
else
  e = D.landings(k); t0 = e.touchdown.t; ref = '접지';
end
xr = [G.t(I.range.i0) G.t(I.range.i1)] - t0;
[st, tk] = fttick(xr);
X = struct('t0', t0, 'ref', ref, 'label', sprintf('%s 기준 시간 [s] (− 이전 · + 이후)', ref), 'i0', I.range.i0, 'i1', I.range.i1, ...
  'from', I.range.from, 'to', I.range.to, 'xr', xr, 'step', st, 'ticks', tk);
end
