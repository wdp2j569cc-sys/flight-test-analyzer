function st = fta_verdict_upper(v, U, lim, rule)
%FTA_VERDICT_UPPER  상한 기준 판정 — HTML 프로그램(판정 요약)과 같은 규칙.
%
%   st = fta_verdict_upper(value, U95, limit, rule)
%     rule = 'guard'  (기본) ISO 14253-1 방식: 측정값 + U ≤ 기준 → '적합',
%                     측정값 − U > 기준 → '부적합', 그 사이 → '판정 보류'
%     rule = 'simple' 측정값만 비교 (U 를 0 으로)
%   기준이 0 이하이거나 값이 없으면 '기준 없음'.
if nargin < 4 || isempty(rule), rule = 'guard'; end
if ~isfinite(v) || ~(lim > 0), st = '기준 없음'; return; end
if strcmp(rule, 'simple') || ~isfinite(U), U = 0; end
if v + U <= lim, st = '적합';
elseif v - U > lim, st = '부적합';
else, st = '판정 보류';
end
end
