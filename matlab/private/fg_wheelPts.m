function W = fg_wheelPts(D, e, type)
%FG_WHEELPTS  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
% 바퀴별 떨어짐(이륙) / 접지(착륙) 시각 · 위치 — HTML events.js e.wh 와 같은 규칙을 공통 시간축 표본으로
% 이륙: [이륙시작 − 1 s, 이륙 + 2 표본] 에서 지상 → 공중 으로 바뀐 마지막 표본, 착륙: [접지 − (tdRef mainBoth ? bounceWin : 2 표본), 활주 끝 + 1 표본] 에서 처음 지상이 된 표본
G = D.grid; c = D.cfg; gnd = cfgv(c, 'wowGround'); W = struct('key', {}, 'wheel', {}, 't', {}, 'i', {}, 'lat', {}, 'lon', {});
K = {'wow_n', '전륜'; 'wow_l', '좌 주륜'; 'wow_r', '우 주륜'};
for q = 1:3
  if ~isfield(G.v, K{q, 1}), continue; end
  v = G.v.(K{q, 1}); on = abs(v - gnd) < 1e-9; ok = isfinite(v);
  if strcmp(type, 'to')
    w = find(G.t >= e.rollStart.t - 1 & G.t <= e.liftoff.t + 2 * G.dt); w = w(w > 1);
    j = w(on(w - 1) & ~on(w) & ok(w) & ok(w - 1)); if isempty(j), continue; end, j = j(end);
  else
    pre = iff(strcmp(fstr(c, 'tdRef'), 'mainBoth'), cfgv(c, 'bounceWin'), 2 * G.dt);
    tE = e.rollEnd.t; if ~isfinite(tE), tE = e.touchdown.t + 20; end
    w = find(G.t >= e.touchdown.t - pre & G.t <= tE + G.dt); w = w(w > 1);
    j = w(~on(w - 1) & on(w) & ok(w) & ok(w - 1)); if isempty(j), continue; end, j = j(1);
  end
  la = NaN; lo = NaN; if isfield(G.v, 'lat'), la = G.v.lat(j); lo = G.v.lon(j); end
  W(end + 1) = struct('key', K{q, 1}, 'wheel', K{q, 2}, 't', G.t(j), 'i', j, 'lat', la, 'lon', lo); %#ok<AGROW>
end
end
