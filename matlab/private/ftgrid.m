function ftgrid(a)
%FTGRID  격자 켜기 + 진하기 0.18 (0.80.1 보강, HTML 그림 내보내기 PNG · 보고서 · 슬라이드 격자와 같음).
%   MATLAB · Octave 기본 0.15 보다 조금 진하게 — 인쇄 · 슬라이드에서 눈금 읽기 쉽게, 자료 선보다는 흐리게.
grid(a, 'on');
try, set(a, 'GridAlpha', 0.18, 'GridColor', [0 0 0]); catch, end %#ok<NOCOM>
end
