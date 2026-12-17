function pe = payuse(pay, has)
% 임무장비 1~4 설정 값 중 총 중량에 더할 것 (0.92.0 규칙 한 곳, 0.92.5. HTML verdict.js acWeightAtOn 과 같음)
%   pay : 설정 값 (1×n, 옛 기록은 빈 값). 음수 · NaN 은 0
%   has : 자료 열이 있는 칸. 중량 항목 struct(필드 pay1~4) 또는 논리값 벡터
%   pe  : 자료 열이 있는 칸은 0 (자료 값은 중량 항목 쪽에 더하므로 두 번 더하지 않음)
pe = double(pay(:)'); pe(~isfinite(pe) | pe < 0) = 0; n = numel(pe);
if isstruct(has), h = arrayfun(@(q) isfield(has, sprintf('pay%d', q)), 1:n);
elseif isempty(has), h = false(1, n);
else, h = false(1, n); m = min(n, numel(has)); h(1:m) = logical(has(1:m)); end
pe(h) = 0;
end
