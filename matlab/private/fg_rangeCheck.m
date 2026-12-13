function ok = fg_rangeCheck(G, e, type, k, R)
%FG_RANGECHECK  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
% v0.65 (안 H): HTML 이 분석 기록에 남긴 그림 구간 plotRange 와 이 그림의 구간을 대조. 다르면 경고, 옛 기록(plotRange 없음)은 [] (대조 안 함)
ok = [];
if ~isfield(e, 'plotRange') || ~isstruct(e.plotRange) || ~isfield(e.plotRange, 't0'), return; end
P = e.plotRange; tol = 1.5 * G.dt; d = [];
t0 = fg_numOr(P.t0); t1 = fg_numOr(P.t1);
if ~strcmp(P.from, R.from), d{end + 1} = sprintf('시작 "%s" ≠ HTML "%s"', R.from, P.from); end
if ~strcmp(P.to, R.to), d{end + 1} = sprintf('끝 "%s" ≠ HTML "%s"', R.to, P.to); end
if ~(abs(G.t(R.i0) - t0) <= tol), d{end + 1} = sprintf('시작 %.2f s ≠ HTML %.2f s', G.t(R.i0), t0); end
if ~(abs(G.t(R.i1) - t1) <= tol), d{end + 1} = sprintf('끝 %.2f s ≠ HTML %.2f s', G.t(R.i1), t1); end
ok = isempty(d);
if ~ok, warning('fta:plotRange', '%s #%d 그림 구간이 HTML 과 다릅니다: %s', iff(strcmp(type, 'to'), '이륙', '착륙'), k, strjoin(d, ' · ')); end
end
