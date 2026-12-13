function [F, A, ra, hk, hx, hOf, i0, i1, aName, bName] = fg_sideCtx(D, type, k)
%FG_SIDECTX  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
% 이착륙 그림 틀 (HTML profCtxOn): 좌표 F · AGL · 높이 hOf · 그림 구간 [i0, i1] — 측면 그림과 바람 그림이 같이 씀 (v0.66, 검토 F2)
G = D.grid; e = fg_ev(D, type, k);
F = fta_frame(D, type, k, 'draw');                 % v0.67 (검토 F3): 판정 활주로가 없으면 HTML 그림용 활주로 (기록 plotRange.runway)
A = fta_agl(D, type, k);
if isfield(G.v, 'radalt'), ra = fta_si(G, 'radalt'); else, ra = []; end
hk = ''; if isempty(A.h), for kk = {'alt_msl', 'alt_wgs'}, if isfield(G.v, kk{1}), hk = kk{1}; break; end, end, end
if ~isempty(hk)                                    % WGS84 고도가 없을 때만: 고도 − 지면 (이륙·접지 순간 고도 − RA)
  r0 = fg_refIdx(e, type); al = fta_si(G, hk); g0 = al(r0); if ~isempty(ra) && isfinite(ra(r0)), g0 = g0 - ra(r0); end
  hx = al - g0;
elseif ~isempty(A.h), hx = A.h; else, hx = NaN(G.N, 1);
end
hOf = hx; if ~isempty(ra), m = isfinite(ra); hOf(m) = ra(m); end
[i0, i1, aName, bName] = fg_profRange(D, e, type, k, F, hOf);
end
