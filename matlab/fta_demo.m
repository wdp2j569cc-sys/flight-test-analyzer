%FTA_DEMO  MATLAB 패키지 빠른 시작 — 예제 자료로 한 바퀴.
%   이 폴더에서 실행:  >> fta_demo
here = fileparts(mfilename('fullpath'));

% 1) HTML 이 내보낸 분석 기록 + 공통 시간축 CSV 읽기
D = fta_read(fullfile(here, 'examples', 'sample_record.json'), 'auto');
fprintf('시험 %s (%s), 이륙 %d · 착륙 %d, HTML v%s\n', D.testInfo.no, ftdate(D.testInfo.date), ...
  numel(D.takeoffs), numel(D.landings), D.appVersion);

% 2) 판정 요약 (HTML 개요 탭과 같은 표)
for q = 1:numel(D.verdict)
  v = D.verdict(q);
  fprintf('  %-8s %-30s %-10s\n', v.ev, v.item, v.verdict);
end

% 3) 핵심 결과를 MATLAB 으로 다시 계산하고 HTML 과 맞춰 보기
C = fta_recompute(D);
ok = fta_compare(D, C);

% 4) 그래프: 착륙 #1 의 대지속도·높이 (접지 기준)
fta_plot_event(D, 'ld', 1);

% 5) 공통 시간축 자료를 직접 쓰기 — 예: 접지 전후 20 s 피치각
t0 = D.landings(1).touchdown.t;
w = abs(D.grid.t - t0) <= 20;
if isfield(D.grid.v, 'pitch')
  figure; plot(D.grid.t(w) - t0, D.grid.v.pitch(w)); grid on;
  xlabel('접지 기준 시간 [s]'); ylabel(sprintf('피치각 [%s]', D.grid.unit.pitch));
end

% 6) 여러 비행: 분석 기록(*_record.json)을 한 폴더에 모아
%    S = fta_batch('D:\비행시험\기록');
