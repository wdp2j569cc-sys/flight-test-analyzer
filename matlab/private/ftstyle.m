function S = ftstyle()
%FTSTYLE  그래프 공통 모양 (v0.76, 신호 색 0.77.2): 글자 크기 · 선 굵기 · 신호별 고정 색 · 지점 색.
%   같은 신호는 어느 그림에서나 같은 색 (HTML 시간 그래프 색과 같은 계열) — 그림끼리 비교할 때 알아보기 쉽게.
S.font = 10; S.title = 11; S.legend = 10; S.mark = 10; S.lw = 1.5;
% 0.80.1 선 굵기 3단계 (HTML cfg.js LINE_W 와 같은 비율, px ÷ 1.33): 자료 · 기준/한계/맞춤 · 보조(이벤트 세로선) · 강조
S.lwRef = 1; S.lwAux = 0.75; S.lwEmph = 2.25;
% 신호별 고정 색 (0.77.2): HTML 과 한 벌 — matlab/fta_style.json (scripts/matlab-defaults.js 가 cfg.js SIG_COLOR 로 만듦)
%   GS 빨강 · EAS 주황 · CAS 갈색 · TAS 청록 · 해발 고도 파랑 · WGS-84 보라 · RALT 초록 · AGL 분홍 · 피치 파랑 · 정풍 파랑 · 측풍 빨강
persistent SIG
if isempty(SIG)
  T = jsondecode(fta_readtext(fullfile(fileparts(fileparts(mfilename('fullpath'))), 'fta_style.json')));
  SIG = struct(); fn = fieldnames(T.sig);
  for q = 1:numel(fn), h = T.sig.(fn{q}); SIG.(fn{q}) = [hex2dec(h(2:3)) hex2dec(h(4:5)) hex2dec(h(6:7))] / 255; end
end
S.sig = SIG;
% 이착륙 지점 (pts 와 같은 순서 · 글자도 이 색이라 흰 바탕에서 읽히게 진하게)
S.pt = struct('rollStart', [0.09 0.50 0.22], 'liftoff', [0.80 0.36 0.00], 'complete', [0.62 0.45 0.00], ...
  'gate', [0.50 0.20 0.80], 'touchdown', [0.80 0.10 0.10], 'rollEnd', [0.30 0.30 0.30]);
end
