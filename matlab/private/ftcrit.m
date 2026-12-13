function h = ftcrit(a, xr, lo, hi, col)
%FTCRIT  판정 기준 띠 (0.80.2, HTML plot.js crit 띠와 같음): 축 a 에 가로 xr, 세로 [lo hi] 옅은 색 사각형 — 자료 선 아래 · 범례에서 뺌.
%   주의 = 주황, 부적합(제한 넘음) = 빨강. 끝없는 쪽은 부르는 쪽이 ylim 끝으로 넘김 (세로 범위를 넓히지 않게).
h = [];
if ~(all(isfinite([xr(:)' lo hi])) && hi > lo), return; end
pale = 1 - 0.12 * (1 - col(:)');      % 흰 바탕 위 12 % 색 (투명도 대신 — Octave 는 반투명 면이 여럿이면 축 전체가 물듦)
h = patch(a, [xr(1) xr(2) xr(2) xr(1)], [lo lo hi hi], pale, 'EdgeColor', 'none', 'Tag', 'ftcrit');
set(a, 'Layer', 'top');      % 격자 · 눈금이 띠 위에 보이게
ch = get(a, 'Children'); set(a, 'Children', [ch(ch ~= h); h]);      % 자료 선 · 글 아래로 (숨긴 손잡이는 순서를 못 바꾸므로 먼저 옮기고 숨김)
set(h, 'HandleVisibility', 'off');      % 범례 · ftlegend 겹침 셈에서 뺌
end
