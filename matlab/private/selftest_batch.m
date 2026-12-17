function ST = selftest_batch(ST)
%SELFTEST_BATCH  fta_selftest 의 한 묶음: 일괄 처리 · 창 프로그램 · 파일 없이 받기 (0.94.3 에 fta_selftest.m 에서 나눔).
%   ST = 자체 시험 공용 값 (here · ex · tmp · vis, 예제 D · C · X, 긴 샘플 D5). check · same 은 private/strec.m 에 셈.
here = ST.here; ex = ST.ex; tmp = ST.tmp; vis = ST.vis; %#ok<NASGU>
ST = stsample(ST); D = ST.D; C = ST.C; X = ST.X; %#ok<NASGU>
% --- 4) 일괄 처리 · 그림 ------------------------------------------------------
% (tmp · vis 는 fta_selftest 가 만듦)
copyfile(fullfile(ex, 'sample_record.json'), fullfile(tmp, 'a_record.json'));
txt = fta_readtext(fullfile(ex, 'sample_record.json'));
fid = fopen(fullfile(tmp, 'b_record.json'), 'w', 'n', 'UTF-8'); fprintf(fid, '%s', strrep(txt, 'FT-SAMPLE-01', 'FT-SAMPLE-02')); fclose(fid);
S = fta_batch(tmp, 'Plot', true, 'Png', fullfile(tmp, 'trend.png'));
if istable_(S), nr = height(S); else, nr = numel(S); end
check('일괄 처리: 기록 2개 → 이착륙 4줄', nr, 4, 0);
check('일괄 처리: 요약 CSV · 추세 그림 파일', double([exist(fullfile(tmp, 'fta_batch_summary.csv'), 'file') > 0, exist(fullfile(tmp, 'trend.png'), 'file') > 0]), [1 1], 0);
% (tmp · vis 는 fta_selftest 가 만듦)
fta_plot_event(D, 'ld', 1, 'Visible', vis, 'Png', fullfile(tmp, 'ld1.png'));
fta_plot_event(D, 'to', 1, 'Visible', vis, 'Png', fullfile(tmp, 'to1.png'));
check('이륙·착륙 그림 파일', double([exist(fullfile(tmp, 'to1.png'), 'file'), exist(fullfile(tmp, 'ld1.png'), 'file')] > 0), [1 1], 0);
% --- 5) 창 프로그램 (fta_app) ------------------------------------------------
% 0.91.1: '임무장비…' (app.payload) → 이륙 성능 표에 총 중량 · 임무장비 줄
appW = fta_app(fullfile(ex, 'weight_record.json'), 'Visible', vis); appW.payload([20 0 7.5 5]); stW = appW.state();
iW = find(strncmp(stW.perf(:, 1), '총 중량', numel('총 중량')), 1);
same('0.91.1 창: 임무장비 넣으면 이륙 성능 표에 총 중량 1301.0 kg · 부적합', iff(isempty(iW), '(줄 없음)', [stW.perf{iW, 2} ' / ' stW.perf{iW, 3}]), '1301.0 kg / ✖ 부적합');
check('0.91.1 창: 임무장비 줄 (넣은 칸만: 1 · 3 · 4)', double(sum(strncmp(stW.perf(:, 1), '└ 임무장비', numel('└ 임무장비')))), 3, 0);
close(appW.fig);
app = fta_app(fullfile(ex, 'sample_record.json'), 'Visible', vis);
st = app.state();
check('창: 이착륙 목록 2개 · 이륙 성능 표 10줄 이상', [numel(st.events), size(st.perf, 1) >= 10], [2 1], 0);
same('창: 처음 고른 것은 이륙 #1', iff(strncmp(st.title, '이륙 #1', numel('이륙 #1')), '이륙 #1', st.title), '이륙 #1');
check('창: 판정 요약 표 = 기록의 판정 수', size(st.verdict, 1), numel(D.verdict), 0);
check('창: HTML ↔ MATLAB 비교 모두 통과', double(~isempty(strfind(st.cmpText, '9 항목 중 9 통과'))), 1, 0);
app.select(2); st = app.state();
same('창: 착륙 #1 고르면 성능 표가 착륙으로', iff(strncmp(st.title, '착륙 #1', numel('착륙 #1')), '착륙 #1', st.title), '착륙 #1');
check('창: 착륙 표에 강하율 판정', double(any(strcmp(st.perf(:, 1), '접지 강하율'))), 1, 0);
nLines = numel(findall(app.fig, 'Type', 'line', 'LineStyle', '--'));
app.select(1); app.select(2);
check('창: 이착륙을 바꿔 골라도 지점 선이 쌓이지 않음', numel(findall(app.fig, 'Type', 'line', 'LineStyle', '--')), nLines, 0);
app.batch(tmp); st = app.state();
check('창: 여러 비행 표 4줄', size(st.batch, 1), 4, 0);
app.snap(fullfile(tmp, 'app.png')); app.saveCompare(fullfile(tmp, 'cmp.csv'));
check('창: 화면 그림 · 비교표 파일', double([exist(fullfile(tmp, 'app.png'), 'file'), exist(fullfile(tmp, 'cmp.csv'), 'file')] > 0), [1 1], 0);
close(app.fig);

% --- 6) 파일 없이 받기 (HTML 'MATLAB 으로 바로 보내기' · 'MATLAB 용 복사' 와 같은 자료 꼴) -----
b = encodeFTA1(fta_readtext(fullfile(ex, 'sample_record.json')), D.grid);
R = fta_decode(b);
check('받은 자료(FTA1): 이착륙 · 행 수 · 신호 수 = 파일로 읽은 것', [numel(R.takeoffs), numel(R.landings), R.grid.N, numel(R.grid.keys)], ...
  [numel(D.takeoffs), numel(D.landings), D.grid.N, numel(D.grid.keys)], 0);
check('받은 자료: 시각(double) 그대로 · GS(single) 차이 1e-5 이하 · 행 번호 같음', ...
  [max(abs(R.grid.t - D.grid.t)), max(abs(R.grid.v.gs - D.grid.v.gs) ./ max(1, abs(D.grid.v.gs))) <= 1e-5, R.landings(1).touchdown.i - D.landings(1).touchdown.i], [0 1 0], 0);
same('받은 자료: 구간 이름 · 시각 글자', [R.grid.phase{1} ' ' R.grid.time{1}], [D.grid.phase{1} ' ' D.grid.time{1}]);
Cr = fta_recompute(R);
check('받은 자료로 재계산 = 파일로 읽어 재계산 (지상활주·강하율)', [Cr.takeoffs(1).rollGS, Cr.landings(1).sink], [C.takeoffs(1).rollGS, C.landings(1).sink], 1e-3);
R2 = fta_decode(clipText(b));
check('클립보드 글자(FTA1Z) → 같은 자료', double(isequal(R2.grid.v.gs(isfinite(R2.grid.v.gs)), R.grid.v.gs(isfinite(R.grid.v.gs)))), 1, 0);
bad1 = false; try, fta_decode(b(1:200)); catch, bad1 = true; end %#ok<NOCOM>
bad2 = false; try, fta_decode('아무 글자'); catch, bad2 = true; end %#ok<NOCOM>
check('잘린 자료 · 다른 글자 → 오류로 알림', double([bad1 bad2]), [1 1], 0);
app = fta_app(R, 'Visible', vis); st = app.state();
check('창: 받은 자료 D 로 바로 열기 (목록 2 · 비교 통과)', [numel(st.events), double(~isempty(strfind(st.cmpText, '9 항목 중 9 통과')))], [2 1], 0);
close(app.fig);
same('받은 자료: HTML 의 w:ws 같은 이름 → MATLAB 필드 w_ws', strjoin(sort(R.grid.keys(strncmp(R.grid.keys, 'w_', 2))), ','), ...
  strjoin(sort(D.grid.keys(strncmp(D.grid.keys, 'w_', 2))), ','));
end
