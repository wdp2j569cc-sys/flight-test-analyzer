function ST = selftest_segments(ST)
%SELFTEST_SEGMENTS  fta_selftest 의 한 묶음: 구간 고르기 · 구간 시간 그래프 (0.94.3 에 fta_selftest.m 에서 나눔).
%   ST = 자체 시험 공용 값 (here · ex · tmp · vis, 예제 D · C · X, 긴 샘플 D5). check · same 은 private/strec.m 에 셈.
here = ST.here; ex = ST.ex; tmp = ST.tmp; vis = ST.vis; %#ok<NASGU>
ST = stlong(ST); D5 = ST.D5;
% --- 0.90.6: 구간 고르기 (HTML 시간 그래프 '구간 고르기' 카드) · 구간 시간 그래프 · 세로축 제목 = 신호 이름
Rs = fta_segments(D5, 'Sys', '임무', 'Quiet', true); Rm = fta_segments(D5, 'Sys', '임무', 'Mode', '자동임무', 'Quiet', true);
check('0.90.6 구간: 임무 체계모드 8 구간 (연속) · 임무 + 자동임무 1 구간 720 s', [numel(Rs), all([Rs(2:end).i0] == [Rs(1:end-1).i1] + 1), numel(Rm), Rm(1).dur], [8 1 1 720], 1e-9);
same('0.90.6 구간 이름 = 체계모드 · 조종방식', Rm(1).name, '임무 · 자동임무');
[fs, is6] = fta_plot(D5, 'seg', Rs, 1, 'Visible', vis, 'Png', fullfile(tmp, 'seg.png'));
A6 = findobj(fs, 'type', 'axes', '-not', 'tag', 'legend'); yl6 = arrayfun(@(a) get(get(a, 'YLabel'), 'String'), A6, 'UniformOutput', false);
check('0.90.6 구간 시간 그래프: 8칸 · 모든 칸 세로축 제목(신호 이름) · 그림 파일', [numel(is6.panels), numel(A6), sum(cellfun(@isempty, yl6)), exist(fullfile(tmp, 'seg.png'), 'file') > 0], [8 8 0 1], 0); close(fs);
fe = fta_plot(D5, 'evtts', 'ld', 1, 'Visible', vis);
A7 = findobj(fe, 'type', 'axes', '-not', 'tag', 'legend'); yl7 = arrayfun(@(a) get(get(a, 'YLabel'), 'String'), A7, 'UniformOutput', false);
check('0.90.6 이착륙 시간 그래프: 왼쪽 · 오른쪽 모든 축 제목에 신호 이름 · 조종방식 축 = 비행조종방식', [sum(cellfun(@isempty, yl7)), any(strcmp(yl7, '비행조종방식'))], [0 1], 0); close(fe);

keep = getenv('FTA_KEEP');
if ~isempty(keep), copyfile(fullfile(tmp, '*.png'), keep); copyfile(fullfile(tmp, '*.csv'), keep); end
end
