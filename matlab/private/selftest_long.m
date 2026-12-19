function ST = selftest_long(ST)
%SELFTEST_LONG  fta_selftest 의 한 묶음: 긴 샘플 (모든 열) (0.94.3 에 fta_selftest.m 에서 나눔).
%   ST = 자체 시험 공용 값 (here · ex · tmp · vis, 예제 D · C · X, 긴 샘플 D5). check · same 은 private/strec.m 에 셈.
here = ST.here; ex = ST.ex; tmp = ST.tmp; vis = ST.vis; %#ok<NASGU>
% --- v0.89.1: 긴 샘플 (HTML '긴 샘플 (모든 열)', 76분 · 모든 열) — tests/make_long.js 가 HTML 로 만든 예제
D5 = fta_read(fullfile(here, 'examples', 'long_record.json'), 'auto');
check('긴 샘플: 5 Hz 공통 시간축 자동으로 찾음 · 행 수 = 기록 · 이륙 1 · 착륙 1 · 신호 57 (0.92.0 임무장비 1~4 열 더함)', [D5.grid.hz, D5.grid.N == D5.gridInfo.points, numel(D5.takeoffs), numel(D5.landings), numel(D5.grid.keys)], [5 1 1 1 57], 0);
check('긴 샘플: 비행시간 75분 넘음', (D5.grid.t(end) - D5.grid.t(1)) / 60 > 75, 1, 0);
C5 = fta_recompute(D5);
[ok5, T5] = fta_compare(D5, C5, 'Quiet', true);
if istable_(T5), n5 = height(T5); else, n5 = numel(T5); end
if ~ok5, cmpbad(T5); end
check(sprintf('긴 샘플 ↔ HTML 기록: 이착륙 · 연료 · 비행 성능 · GNSS · 명령 추종 %d 항목 모두 허용 범위 안 (478 항목 이상, 비교 줄이 늘면 그대로 통과)', n5), [ok5 n5 >= 478], [1 1], 0);
check('긴 샘플: 연료 6 줄 (비행 전체 + 체계모드 5) · GNSS 나쁜 구간 1 · 순항 구간 있음', [numel(C5.fuel.rows), sum(strcmp({C5.fuel.rows.kind}, 'mode')), numel(C5.gnss.segs), numel(C5.perf.cruise) > 0], [6 5 1 1], 0);
m5 = contract_missing(D5.record, fta_readtext(fullfile(here, 'fta_contract.json')));
same('긴 샘플: 기록 약속 필드 빠짐 없음', strjoin(m5, ','), '');
f6 = figure('Visible', vis); I6 = fta_draw_graph(f6, D5, 'perf', 'ld', 1); close(f6);
check('긴 샘플 착륙 그림: 접지 하중 = HTML 원본 샘플 값 (기록 nzPeak)', [I6.nzPeak, strcmp(I6.nzSrc, 'raw')], [D5.landings(1).nzPeak, 1], 1e-9);
f5 = fta_plot_fuel(C5.fuel, 'Visible', vis, 'Quiet', true); close(f5);
ST.D5 = D5;
end
