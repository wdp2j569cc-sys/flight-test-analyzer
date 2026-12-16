function [fig, info] = fta_plot(D, kind, type, k, varargin)
%FTA_PLOT  그래프 창 하나 (HTML 주요 그래프 · 비행시험 이착륙 분석 그래프).
%
%   fta_plot(D, 'overview')             개요: 비행경로 · 고도–시간 · 속도–시간
%   fta_plot(D, 'side', 'ld', 1)        측면 프로필: 평면 경로 + 높이–진행 거리 (활공각)
%   fta_plot(D, 'wind', 'to', 1)        정풍·측풍 성분
%   fta_plot(D, 'perf', 'to', 1)        이륙 성능 해석 6칸 (Vr·회전·지상/공중 거리·가속도–속도 …)
%   fta_plot(D, 'perf', 'ld', 1)        착륙 성능 해석 6칸 (접근 경로·강하율·감속도–속도 …)
%   fta_plot(D, 'time', 'ld', 1)        대지속도·높이–시간, 대지속도–거리
%   fta_plot(D, 'evtts', 'to', 1)       이착륙 시간 그래프 (HTML 이착륙 탭: 속도 · 높이 · 수직 속도 · 자세 · 바퀴/브레이크 · 조종방식 · 시단 거리)
%   fta_plot(D, 'evtmap', 'to', 1)      구간 위치도 (위도·경도, 비행 구간 색, 지점 · 바퀴 떨어짐/접지)
%   fta_plot(D, 'seg', R(3))           구간 시간 그래프 (0.90.6): R = fta_segments(D, 'Sys', .., 'Mode', ..), R 전체면 처음~끝 · 고른 조합 자료만
%   fta_plot(D, 'dispersion')           접지점 분산 ({D1, D2, ...} 로 여러 비행)
%   fta_plot(D, 'all')                  위 그림 모두를 차례로 (이착륙마다)
%
%   이착륙 시간 그래프는 모두 같은 가로축 (fta_evtaxis: 그림 구간 · 이륙시작/접지 기준 · 같은 눈금 간격, HTML 과 같음).
%   이름-값: 'Png', '파일.png' (저장, 'all' 이면 폴더), 'Visible', 'on'/'off'
%   각 그림 설명은 fta_draw_graph 참고.
if nargin < 3, type = 'to'; end
if nargin < 4, k = 1; end
p = struct('Png', '', 'Visible', 'on');
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
if strcmp(kind, 'all'), [fig, info] = plotAll(D, p); return; end
sz = struct('overview', [1400 820], 'side', [1100 760], 'wind', [1200 660], 'perf', [1500 880], 'time', [800 800], 'dispersion', [900 600], 'evtts', [1500 1000], 'evtmap', [1000 760], 'seg', [1500 1050]);
if isfield(sz, kind), wh = sz.(kind); else, wh = [1200 800]; end
fig = figure('Name', winName(D, kind, type, k), 'NumberTitle', 'off', 'Color', 'w', 'Visible', p.Visible, 'Position', [60 60 wh]);
info = fta_draw_graph(fig, D, kind, type, k);
if ~isempty(p.Png), savePng(fig, p.Png); end
end

function savePng(fig, file)
if exist('OCTAVE_VERSION', 'builtin') > 0 && strcmp(get(fig, 'Visible'), 'on')
  drawnow; F = getframe(fig); imwrite(F.cdata, file);         % Octave: print 는 글자가 많으면 몇 분 걸림
else
  axes('Parent', fig, 'Position', [0 0 0.001 0.001], 'Visible', 'off', 'HandleVisibility', 'off');   % Octave print 용 (숨긴 창)
  print(fig, file, '-dpng', '-r130');
end
end

function [figs, info] = plotAll(D, p)
figs = []; info = {};
J = {'overview', '', 1; 'dispersion', '', 1};
for j = 1:numel(D.takeoffs), J(end + 1, :) = {'perf', 'to', j}; J(end + 1, :) = {'side', 'to', j}; J(end + 1, :) = {'wind', 'to', j}; J(end + 1, :) = {'evtts', 'to', j}; J(end + 1, :) = {'evtmap', 'to', j}; end %#ok<AGROW>
for j = 1:numel(D.landings), J(end + 1, :) = {'perf', 'ld', j}; J(end + 1, :) = {'side', 'ld', j}; J(end + 1, :) = {'wind', 'ld', j}; J(end + 1, :) = {'evtts', 'ld', j}; J(end + 1, :) = {'evtmap', 'ld', j}; end %#ok<AGROW>
if ~isempty(p.Png) && ~exist(p.Png, 'dir'), mkdir(p.Png); end
pre = ''; no = tiNo(D); if ~isempty(no), pre = [regexprep(no, '[^\w가-힣.-]+', '_') '_']; end      % v0.76: 파일 이름 앞에 시험 번호
for q = 1:size(J, 1)
  png = '';
  if ~isempty(p.Png), png = fullfile(p.Png, sprintf('%s%02d_%s%s.png', pre, q, J{q, 1}, iff(isempty(J{q, 2}), '', sprintf('_%s%d', J{q, 2}, J{q, 3})))); end
  [f, in] = fta_plot(D, J{q, 1}, J{q, 2}, J{q, 3}, 'Png', png, 'Visible', p.Visible);
  figs(end + 1) = f; info{end + 1} = in; %#ok<AGROW>
end
end

function s = winName(D, kind, type, k)
% v0.76: 창 이름 = 시험 번호 · 이착륙 · 그림 (작업 표시줄에서 여러 창을 알아보게)
KN = struct('overview', '개요', 'side', '측면 프로필', 'wind', '바람 성분', 'perf', '이착륙 성능 해석', 'time', '대지속도·높이', 'dispersion', '접지점 분산', 'evtts', '시간 그래프', 'evtmap', '구간 위치도', 'seg', '구간 시간 그래프');
if isfield(KN, kind), s = KN.(kind); else, s = kind; end
if any(strcmp(kind, {'side', 'wind', 'perf', 'time', 'evtts', 'evtmap'})), s = sprintf('%s #%d · %s', iff(strcmpi(type, 'to'), '이륙', '착륙'), k, s); end
no = tiNo(D); if ~isempty(no), s = [no ' · ' s]; end
end
function s = tiNo(D)
s = ''; if iscell(D), D = D{1}; end
if isfield(D, 'testInfo') && isstruct(D.testInfo) && isfield(D.testInfo, 'no') && ischar(D.testInfo.no), s = D.testInfo.no; end
end
