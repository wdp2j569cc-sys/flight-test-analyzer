function A = fta_agl(D, type, k)
%FTA_AGL  이착륙 높이 AGL = WGS84 고도 − 활주로 중앙점 WGS84 고도 (HTML aglOf · rwyElev 와 같은 정의, v0.50).
%
%   A = fta_agl(D, 'to', 1)
%     A.h      공통 시간축 각 행의 AGL [m] (WGS84 고도 열이 없으면 [])
%     A.elev   활주로 중앙점 WGS84 고도 [m]
%     A.src    '활주로 설정' (분석 설정에 입력) / '자료 추정 (지상 활주 WGS84 − RALT)'
%
%   활주로 고도: 분석 기록의 agl.elev (HTML 이 쓴 값) → 없으면(예전 기록) 지상 활주 중 WGS84 − RALT 의 중앙값.
G = D.grid; A = struct('h', [], 'elev', NaN, 'src', '');
if isempty(G) || ~isfield(G.v, 'alt_wgs'), return; end
if strcmpi(type, 'to'), e = D.takeoffs(k); else, e = D.landings(k); end
w = fta_si(G, 'alt_wgs');
if isfield(e, 'agl') && isstruct(e.agl) && isfield(e.agl, 'elev') && isnumeric(e.agl.elev) && ~isempty(e.agl.elev) && isfinite(e.agl.elev)
  A.elev = double(e.agl.elev);
  A.src = '자료 추정 (지상 활주 WGS84 − RALT)';
  if isfield(e.agl, 'src') && ischar(e.agl.src), A.src = e.agl.src; end
else
  if strcmpi(type, 'to'), a = e.rollStart.i; b = e.liftoff.i; a = fg_rollOnRwy(D, e, fta_frame(D, 'to', k), a);     % 0.85.1: 계류장 이륙시작이면 활주로 위부터
  else
    a = e.touchdown.i; b = e.rollEnd.i;
    if ~isfinite(b) || b <= a, b = min(G.N, a + round(5 / G.dt)); end
  end
  if ~isfinite(a) || ~isfinite(b), return; end
  r = (max(1, a):min(G.N, b))';
  if isfield(G.v, 'radalt'), ra = fta_si(G, 'radalt'); x = w(r) - ra(r); else, x = w(r); end
  x = sort(x(isfinite(x)));
  if isempty(x), return; end
  A.elev = x(floor(numel(x) / 2) + 1);           % HTML 과 같은 중앙값 (짝수면 위쪽)
  A.src = '자료 추정 (지상 활주 WGS84 − RALT)';
end
A.h = w - A.elev;
end
