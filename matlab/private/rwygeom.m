function g = rwygeom(r)
%RWYGEOM  활주로 한 줄 (분석 설정 cfg.runways 의 한 칸) → 기하. HTML core.js rwyGeomOf 와 같은 정의. (v0.67, 검토 M7)
%   fta_frame · fta_runways · fta_usar2 가 같이 씀 — 활주로 규칙(평면 근사 · 번호 · 10 m · 폭)을 고칠 곳은 여기 한 곳.
%
%   g = rwygeom(r)   r: lat1 · lon1 · lat2 · lon2 (숫자 또는 글자 숫자) · name · n1 · n2 · elev · width
%     g.la1 lo1 la2 lo2   두 끝 [°]
%     g.kx g.ky           평면 근사 [m/°] (동 = 경도차 × 111320 cos(위도1), 북 = 위도차 × 111320)
%     g.d g.len g.u       1 → 2 벡터 [m] · 길이 [m] · 단위 벡터
%     g.hdg               1 → 2 진북 방위 [°]
%     g.n1 g.n2 g.name g.label   번호 (비면 방위로) · 이름 · '이름 n1/n2'
%     g.width             폭 [m] (0 < 폭 < 1000 만, 아니면 NaN → 설정 rwyWidth)
%     g.elev              중앙점 WGS84 고도 [m] (없으면 NaN)
%   좌표가 모자라거나 두 끝이 10 m 안이면 [].
g = [];
a = [fnum(r, 'lat1') fnum(r, 'lon1') fnum(r, 'lat2') fnum(r, 'lon2')];
if ~all(isfinite(a)), return; end
ky = 111320; kx = ky * cos(a(1) * pi / 180);
d = [(a(4) - a(2)) * kx, (a(3) - a(1)) * ky]; len = hypot(d(1), d(2));
if len < 10, return; end
u = d / len; hdg = mod(atan2(u(1), u(2)) * 180 / pi + 360, 360);
n1 = fstr(r, 'n1'); if isempty(n1), n1 = rwno(hdg); end
n2 = fstr(r, 'n2'); if isempty(n2), n2 = rwno(mod(hdg + 180, 360)); end
nm = fstr(r, 'name'); lab = [n1 '/' n2]; if ~isempty(nm), lab = [nm ' ' lab]; end
wd = fnum(r, 'width'); if ~(wd > 0 && wd < 1000), wd = NaN; end
g = struct('la1', a(1), 'lo1', a(2), 'la2', a(3), 'lo2', a(4), 'kx', kx, 'ky', ky, 'd', d, 'len', len, 'u', u, 'hdg', hdg, ...
  'n1', n1, 'n2', n2, 'name', nm, 'label', lab, 'width', wd, 'elev', fnum(r, 'elev'));
end

function s = rwno(h)
n = mod(round(h / 10), 36); if n == 0, n = 36; end
s = sprintf('%02d', n);
end
