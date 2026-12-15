function [a, b, aName, bName] = fg_profRange(D, e, type, k, F, hOf)
%FG_PROFRANGE  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
% HTML profRangeOn 과 같음 (EOR ± 216 m, 없으면 높이 15 m, 300 s 안에서 찾음. 0.84.0: 이륙은 EOR + 216 m 와 높이 15 m 중 늦은 쪽)
G = D.grid; N = G.N; lim = round(300 / G.dt); EOR = 216; H15 = 15; rwy = isfinite(F.len) && ~F.noPlan;
if strcmp(type, 'to')
  a = e.rollStart.i; aName = '이륙시작';
  if isfield(e, 'takeoffInfo') && isstruct(e.takeoffInfo) && isfield(e.takeoffInfo, 't0') && isnumeric(e.takeoffInfo.t0) && ~isempty(e.takeoffInfo.t0) && isfinite(e.takeoffInfo.t0)
    [~, a] = min(abs(G.t - e.takeoffInfo.t0));
    if isfield(e.takeoffInfo, 'from') && strcmp(e.takeoffInfo.from, '브레이크 해제'), aName = '이륙대기'; end
  end
  [a, mv] = fg_rollOnRwy(D, e, F, a); if mv, aName = '이륙시작'; end      % 0.85.1: 활주로 밖(계류장) 브레이크 풀림 → GS 기준 이륙시작 (HTML 과 같음)
  AT = fg_atoSeg(D, e, type, F); if ~isempty(AT), a = AT(1); aName = '자동이륙 시작'; end
  L = e.liftoff.i;
  b = NaN;
  for i = L:min(N, L + lim), if isfinite(hOf(i)) && hOf(i) >= H15, b = i; break; end, end
  if rwy   % 0.84.0: EOR + 216 m 와 높이 15 m 중 늦은 쪽 (짧은 활주로)
    for i = L:min(N, L + lim)
      if isfinite(F.along(i)) && F.along(i) >= F.len + EOR
        if isfinite(b) && b > i, bName = sprintf('높이 %d m (EOR + %d m 뒤)', H15, EOR); else, b = i; bName = sprintf('반대쪽 EOR + %d m', EOR); end
        return;
      end
    end
  end
  if isfinite(b), bName = sprintf('높이 %d m%s', H15, iff(rwy, ' (EOR + 216 m 전에 자료 끝)', ''));
  elseif isfinite(e.complete.i), b = e.complete.i; bName = '이륙완료';
  else, b = L; bName = '이륙';
  end
  return;
end
Td = e.touchdown.i; W = fta_acwind(D, 'ld', k); b = W.i1; bName = W.to;
if strcmp(bName, '완전 정지'), bName = '정지'; end
if rwy
  for i = Td:-1:max(2, Td - lim + 1)
    q = F.along(i); r = F.along(i - 1);
    if isfinite(q) && isfinite(r) && q >= -EOR && r < -EOR, a = i; aName = sprintf('진입 EOR − %d m', EOR); return; end
  end
end
a = NaN;
for i = Td - 1:-1:max(1, Td - lim + 1), if isfinite(hOf(i)) && hOf(i) >= H15, a = i; break; end, end
if isfinite(a), aName = sprintf('높이 %d m (EOR − 216 m 지점 못 찾음)', H15);
elseif isfinite(e.gate.i), a = e.gate.i; aName = '접근 기준높이';
else, a = Td; aName = '접지';
end
end
