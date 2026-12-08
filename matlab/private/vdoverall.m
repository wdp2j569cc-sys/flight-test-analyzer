function [o, n] = vdoverall(V)
%VDOVERALL  종합 판정 = 가장 나쁜 판정 (부적합 > 판정 보류 > 주의 > 적합), 하나도 없으면 '기준 없음'.
%   n = 그 네 판정의 개수. V = 판정 줄 구조체 배열 (.verdict). (v0.60, fta_app · fta_batch 복사본을 하나로)
ord = {'부적합', '판정 보류', '주의', '적합'};
n = zeros(1, 4);
if ~isempty(V), for q = 1:4, n(q) = sum(strcmp({V.verdict}, ord{q})); end, end
k = find(n, 1);
if isempty(k), o = '기준 없음'; else, o = ord{k}; end
end
