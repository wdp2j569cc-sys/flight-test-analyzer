function app = fta_app(recordFile, varargin)
%FTA_APP  비행시험 이착륙 성능 화면 (MATLAB 창 프로그램).
%
%   fta_app                         창을 열고 '기록 열기' 로 분석 기록(*_record.json) 고르기
%   fta_app('FT-012_record.json')   그 기록을 바로 열기 (같은 폴더의 공통 시간축 CSV 도)
%   fta_app(D)                      fta_receive · fta_paste · fta_read 로 받은 D 를 바로 보기
%
%   파일 없이 HTML 에서 받기 (문서 보안·파일 암호를 거치지 않음)
%     'HTML 에서 받기' → HTML 내보내기 → 'MATLAB 으로 바로 보내기'   (이 PC 안 127.0.0.1 로만)
%     또는 HTML 'MATLAB 용 복사' → '붙여넣기'
%
%   화면
%     위   : 기록 열기 · HTML 에서 받기 · 붙여넣기 · 여러 비행(폴더) · 비교표 저장 · 화면 그림 저장 · 임무장비 / 시험 정보
%            '임무장비…' : 임무장비 1~4 (kg, 0 = 없음)를 넣으면 이착륙 표의 총 중량 · 판정을 다시 계산 (fta_weight)
%     왼쪽 : 이착륙 목록 (고르면 오른쪽이 바뀜), 종합 판정
%     오른쪽 탭
%       [이착륙 성능]   고른 이착륙의 성능 표(측정값 ± 95 % 불확도, 판정)
%                       + 대지속도·높이–시간, 대지속도–거리 그래프
%       [그래프]        HTML 주요 그래프와 비행시험 이착륙 분석 그래프 (fta_draw_graph)
%                       이착륙 성능 해석 · 측면 프로필 · 바람 성분 · 시간 이력 · 개요 · 접지점 분산
%                       '새 창으로' 는 큰 창 (fta_plot), '그림 저장…' 은 PNG 로
%       [판정 요약]     HTML 개요 탭과 같은 판정 표
%       [HTML↔MATLAB]  핵심 값을 MATLAB 으로 다시 계산해 HTML 과 비교
%       [여러 비행]     폴더의 기록을 모은 요약표와 추세 그래프
%
%   MATLAB Compiler 로 묶으면 MATLAB 없는 PC 에서도 실행 파일로 쓸 수 있습니다:
%     mcc -m fta_app.m -a fta_*.m
%
%   app = fta_app(...) 는 시험·자동화용 손잡이를 돌려줌:
%     app.fig, app.open(file 또는 D), app.receive(초), app.paste(글자), app.select(n), app.tab(name), app.batch(folder), app.snap(png),
%     app.payload([p1 p2 p3 p4]) (임무장비 넣기, 창 없이), app.data() (임무장비를 넣은 D)
p = struct('Visible', 'on');
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end

fig = figure('Name', '비행시험 이착륙 성능 (MATLAB)', 'NumberTitle', 'off', 'MenuBar', 'none', 'ToolBar', 'figure', ...
  'Color', [0.96 0.96 0.97], 'Position', [60 60 1440 860], 'Visible', p.Visible);
U = struct();
bg = [0.96 0.96 0.97];

% --- 위 막대 ---------------------------------------------------------------
top = uipanel('Parent', fig, 'Units', 'normalized', 'Position', [0 0.935 1 0.065], 'BorderType', 'none', 'BackgroundColor', bg);
btn = @(s, x, w, cb) uicontrol('Parent', top, 'Style', 'pushbutton', 'String', s, 'Units', 'normalized', ...
  'Position', [x 0.18 w 0.64], 'FontSize', 10, 'Callback', cb);
btn('기록 열기…', 0.005, 0.07, @(~, ~) onOpen(fig, ''));
U.recvBtn = btn('HTML 에서 받기', 0.078, 0.08, @(~, ~) onReceive(fig, 300));
btn('붙여넣기', 0.161, 0.06, @(~, ~) onPaste(fig, []));
btn('여러 비행(폴더)…', 0.224, 0.085, @(~, ~) onBatch(fig, ''));
btn('비교표 저장…', 0.312, 0.07, @(~, ~) onSaveCompare(fig, ''));
btn('화면 그림 저장…', 0.385, 0.08, @(~, ~) onSnap(fig, ''));
btn('임무장비…', 0.468, 0.062, @(~, ~) onPayload(fig, []));      % 0.91.1: 임무장비 1~4 (kg) 넣고 총 중량 · 판정 다시
U.info = uicontrol('Parent', top, 'Style', 'text', 'Units', 'normalized', 'Position', [0.535 0.04 0.46 0.92], ...
  'String', sprintf(['분석 기록(*_record.json)을 열거나, ''HTML 에서 받기'' 를 누른 뒤 HTML 내보내기 → ''MATLAB 으로 바로 보내기'' (파일 없음).\n', ...
  '같은 폴더에 공통 시간축 CSV(*_grid_*Hz.csv)가 있으면 그래프·재계산도 됩니다.']), ...
  'HorizontalAlignment', 'left', 'FontSize', 9, 'BackgroundColor', bg);

% --- 왼쪽: 이착륙 목록 · 종합 판정 -----------------------------------------
left = uipanel('Parent', fig, 'Units', 'normalized', 'Position', [0.005 0.01 0.19 0.92], 'Title', '이착륙', 'FontSize', 10, 'BackgroundColor', 'w');
U.list = uicontrol('Parent', left, 'Style', 'listbox', 'Units', 'normalized', 'Position', [0.04 0.36 0.92 0.62], ...
  'FontSize', 11, 'String', {}, 'Callback', @(s, ~) selectEvent(fig, get(s, 'Value')));
U.overall = uicontrol('Parent', left, 'Style', 'text', 'Units', 'normalized', 'Position', [0.04 0.27 0.92 0.07], ...
  'String', '종합 판정: -', 'FontSize', 12, 'FontWeight', 'bold', 'BackgroundColor', [0.9 0.9 0.9]);
U.counts = uicontrol('Parent', left, 'Style', 'text', 'Units', 'normalized', 'Position', [0.04 0.02 0.92 0.24], ...
  'String', '', 'FontSize', 10, 'HorizontalAlignment', 'left', 'BackgroundColor', 'w');

% --- 오른쪽 탭 (단추로 판 바꾸기: 모든 MATLAB 버전·Octave 에서 같게 동작) --
TABS = {'perf', '이착륙 성능'; 'graph', '그래프'; 'verdict', '판정 요약'; 'cmp', 'HTML ↔ MATLAB'; 'batch', '여러 비행'};
for q = 1:size(TABS, 1)
  U.tabBtn(q) = uicontrol('Parent', fig, 'Style', 'togglebutton', 'String', TABS{q, 2}, 'Units', 'normalized', ...
    'Position', [0.2 + (q - 1) * 0.095, 0.895, 0.093, 0.035], 'FontSize', 10, 'Callback', @(~, ~) showTab(fig, TABS{q, 1}));
  U.panel.(TABS{q, 1}) = uipanel('Parent', fig, 'Units', 'normalized', 'Position', [0.2 0.01 0.795 0.88], 'BackgroundColor', 'w', 'Visible', 'off');
end

% [이착륙 성능]: 왼쪽 표, 오른쪽 그래프 3개
P = U.panel.perf;
U.perfTitle = uicontrol('Parent', P, 'Style', 'text', 'Units', 'normalized', 'Position', [0.01 0.94 0.4 0.05], ...
  'String', '', 'FontSize', 13, 'FontWeight', 'bold', 'HorizontalAlignment', 'left', 'BackgroundColor', 'w');
U.perfTable = uitable('Parent', P, 'Units', 'normalized', 'Position', [0.01 0.01 0.4 0.92], ...
  'ColumnName', {'항목', '값', '판정'}, 'ColumnWidth', {190, 205, 80}, 'RowName', [], 'Data', cell(0, 3), 'FontSize', 10);
U.ax(1) = axes('Parent', P, 'Units', 'normalized', 'Position', [0.48 0.73 0.5 0.24]);
U.ax(2) = axes('Parent', P, 'Units', 'normalized', 'Position', [0.48 0.43 0.5 0.22]);
U.ax(3) = axes('Parent', P, 'Units', 'normalized', 'Position', [0.48 0.07 0.5 0.24]);

% [그래프]: 종류 고르기 + 그림 영역 (고른 이착륙 기준)
GK = {'perf', '이착륙 성능 해석 (Vr·회전·공중 거리·가속도 / 접근·강하율·감속도)'; 'side', '측면 프로필 (평면 경로 · 높이–진행 거리)'; ...
  'wind', '바람 성분 (정풍·측풍)'; 'evtts', '이착륙 시간 그래프 (속도 · 높이 · 피치 · 바퀴 · 조종방식 · 시단 거리)'; ...
  'seg', '구간 시간 그래프 (체계모드 → 조종방식 → 구간, 오른쪽에서 구간 고르기)'; ...
  'evtmap', '구간 위치도 (위도·경도, 지점 · 바퀴 떨어짐/접지)'; 'time', '대지속도·높이–시간, 대지속도–거리'; 'overview', '개요 (비행경로 · 고도 · 속도)'; ...
  'dispersion', '접지점 분산'};
uicontrol('Parent', U.panel.graph, 'Style', 'text', 'Units', 'normalized', 'Position', [0.01 0.955 0.06 0.035], ...
  'String', '그래프:', 'FontSize', 10, 'HorizontalAlignment', 'left', 'BackgroundColor', 'w');
U.gKind = uicontrol('Parent', U.panel.graph, 'Style', 'popupmenu', 'Units', 'normalized', 'Position', [0.07 0.955 0.45 0.04], ...
  'String', GK(:, 2), 'Value', 1, 'FontSize', 10, 'Callback', @(~, ~) drawGraph(fig));
uicontrol('Parent', U.panel.graph, 'Style', 'pushbutton', 'Units', 'normalized', 'Position', [0.54 0.955 0.1 0.04], ...
  'String', '새 창으로', 'FontSize', 10, 'Callback', @(~, ~) graphWindow(fig, ''));
uicontrol('Parent', U.panel.graph, 'Style', 'pushbutton', 'Units', 'normalized', 'Position', [0.65 0.955 0.1 0.04], ...
  'String', '그림 저장…', 'FontSize', 10, 'Callback', @(~, ~) graphWindow(fig, '?'));
U.gSeg = uicontrol('Parent', U.panel.graph, 'Style', 'popupmenu', 'Units', 'normalized', 'Position', [0.76 0.955 0.23 0.04], ...
  'String', {'(구간 없음)'}, 'Value', 1, 'FontSize', 10, 'Visible', 'off', 'TooltipString', '구간 고르기: 고른 조합 전체 또는 구간 하나 (fta_segments)', ...
  'Callback', @(~, ~) drawGraph(fig));      % 0.90.6: HTML 시간 그래프 '구간 고르기'
U.gArea = uipanel('Parent', U.panel.graph, 'Units', 'normalized', 'Position', [0 0 1 0.95], 'BackgroundColor', 'w', 'BorderType', 'none');
U.gKeys = GK(:, 1);

% [판정 요약]
U.vdTable = uitable('Parent', U.panel.verdict, 'Units', 'normalized', 'Position', [0.01 0.01 0.98 0.98], ...
  'ColumnName', {'구분', '항목', '측정값', '± 95 %', '단위', '기준', '판정'}, ...
  'ColumnWidth', {80, 300, 110, 70, 50, 220, 90}, 'RowName', [], 'Data', cell(0, 7), 'FontSize', 10);

% [HTML ↔ MATLAB]
U.cmpText = uicontrol('Parent', U.panel.cmp, 'Style', 'text', 'Units', 'normalized', 'Position', [0.01 0.93 0.98 0.06], ...
  'String', '', 'FontSize', 11, 'FontWeight', 'bold', 'HorizontalAlignment', 'left', 'BackgroundColor', 'w');
U.cmpTable = uitable('Parent', U.panel.cmp, 'Units', 'normalized', 'Position', [0.01 0.01 0.98 0.91], ...
  'ColumnName', {'구분', '항목', 'HTML', 'MATLAB', '차이', '허용', '결과'}, ...
  'ColumnWidth', {80, 240, 110, 110, 90, 80, 90}, 'RowName', [], 'Data', cell(0, 7), 'FontSize', 10);

% [여러 비행]
U.batchText = uicontrol('Parent', U.panel.batch, 'Style', 'text', 'Units', 'normalized', 'Position', [0.01 0.94 0.98 0.05], ...
  'String', '''여러 비행(폴더)…'' 로 분석 기록이 모인 폴더를 고르세요.', 'FontSize', 11, 'HorizontalAlignment', 'left', 'BackgroundColor', 'w');
U.batchTable = uitable('Parent', U.panel.batch, 'Units', 'normalized', 'Position', [0.01 0.01 0.45 0.92], ...
  'ColumnName', {'시험', '이착륙', '지상활주 (m)', '± U', '강하율 (m/s)', '종합'}, ...
  'ColumnWidth', {110, 70, 90, 55, 85, 70}, 'RowName', [], 'Data', cell(0, 6), 'FontSize', 10);
U.bax(1) = axes('Parent', U.panel.batch, 'Units', 'normalized', 'Position', [0.52 0.56 0.46 0.38]);
U.bax(2) = axes('Parent', U.panel.batch, 'Units', 'normalized', 'Position', [0.52 0.08 0.46 0.38]);

axes('Parent', fig, 'Position', [0 0 0.001 0.001], 'Visible', 'off', 'HandleVisibility', 'off');   % Octave 의 print 는 창 바로 아래 축이 있어야 함
setappdata(fig, 'U', U);
setappdata(fig, 'D', []);
setappdata(fig, 'EV', {});
showTab(fig, 'perf');

app = struct('fig', fig, 'open', @(f) onOpen(fig, f), 'select', @(n) selectEvent(fig, n), ...
  'tab', @(t) showTab(fig, t), 'batch', @(d) onBatch(fig, d), 'snap', @(f) onSnap(fig, f), ...
  'saveCompare', @(f) onSaveCompare(fig, f), 'state', @() getState(fig), ...
  'receive', @(t) onReceive(fig, t), 'paste', @(x) onPaste(fig, x), 'graph', @(g) setGraph(fig, g), ...
  'payload', @(v) onPayload(fig, v), 'data', @() getappdata(fig, 'D'));
if nargin >= 1 && ~isempty(recordFile), onOpen(fig, recordFile); end
if nargout == 0, clear app; end
end

% =============================================================================
function showTab(fig, name)
U = getappdata(fig, 'U');
names = fieldnames(U.panel);
for q = 1:numel(names)
  on = strcmp(names{q}, name);
  set(U.panel.(names{q}), 'Visible', iff(on, 'on', 'off'));
  set(U.tabBtn(q), 'Value', on, 'FontWeight', iff(on, 'bold', 'normal'));
end
setappdata(fig, 'tab', name);
if strcmp(name, 'graph'), drawGraph(fig); end
end

% --- [그래프] 탭 ---------------------------------------------------------------
function setGraph(fig, kind)
U = getappdata(fig, 'U');
v = find(strcmp(U.gKeys, kind), 1);
if isempty(v), error('fta:graph', '모르는 그래프 종류: %s', kind); end
set(U.gKind, 'Value', v);
showTab(fig, 'graph');
end

function [kind, ty, j] = graphSel(fig)
U = getappdata(fig, 'U'); EV = getappdata(fig, 'EV'); n = getappdata(fig, 'sel');
kind = U.gKeys{get(U.gKind, 'Value')}; ty = 'to'; j = 1;
if ~isempty(EV) && ~isempty(n) && n >= 1 && n <= size(EV, 1), ty = EV{n, 1}; j = EV{n, 2}; end
set(U.gSeg, 'Visible', iff(strcmp(kind, 'seg'), 'on', 'off'));
if strcmp(kind, 'seg')        % 0.90.6: 구간 목록 = fta_segments (처음 한 번 만들어 둠), 첫 줄 = 고른 조합 전체
  R = getappdata(fig, 'segR'); D = getappdata(fig, 'D');
  if isempty(R) && ~isempty(D)
    try, R = fta_segments(D, 'Quiet', true); catch, R = []; end %#ok<NOCOM>
    setappdata(fig, 'segR', R);
    if isempty(R), L = {'(조종방식 · 체계모드 구간 없음)'}; else
      L = [{sprintf('고른 조합 전체: 처음~끝 (%d개 구간)', numel(R))}, arrayfun(@(r) sprintf('%s · %s~%s', r.name, r.clock0, r.clock1), R, 'UniformOutput', false)];
    end
    set(U.gSeg, 'String', L, 'Value', 1);
  end
  v = get(U.gSeg, 'Value'); if isempty(R), ty = []; elseif v <= 1, ty = R; else, ty = R(min(v - 1, numel(R))); end
end
end

function drawGraph(fig)
D = getappdata(fig, 'D'); U = getappdata(fig, 'U');
if isempty(D) || ~strcmp(getappdata(fig, 'tab'), 'graph'), return; end
[kind, ty, j] = graphSel(fig);
try
  info = fta_draw_graph(U.gArea, D, kind, ty, j);
  setappdata(fig, 'ginfo', info);
catch err
  delete(allchild(U.gArea));
  ax = axes('Parent', U.gArea, 'Position', [0 0 1 1], 'Visible', 'off');
  text(0.5, 0.5, ['그래프를 그리지 못했습니다: ' err.message], 'Parent', ax, 'Units', 'normalized', 'HorizontalAlignment', 'center', 'Interpreter', 'none');
  setappdata(fig, 'ginfo', struct('kind', kind, 'error', err.message));
end
end

function graphWindow(fig, file)
D = getappdata(fig, 'D');
if isempty(D), return; end
[kind, ty, j] = graphSel(fig);
if strcmp(file, '?')
  if isstruct(ty) || isempty(ty), nm = sprintf('%s.png', kind); else, nm = sprintf('%s_%s%d.png', kind, ty, j); end
  [f, d] = uiputfile('*.png', '그림 저장', nm);
  if isequal(f, 0), return; end
  file = fullfile(d, f);
end
fta_plot(D, kind, ty, j, 'Png', file);
end

function onReceive(fig, timeout)
U = getappdata(fig, 'U');
if isappdata(fig, 'recv') && getappdata(fig, 'recv')      % 기다리는 중에 다시 누름 → 그만
  setappdata(fig, 'recvCancel', true); return;
end
setappdata(fig, 'recv', true); setappdata(fig, 'recvCancel', false);
set(U.recvBtn, 'String', '받기 그만');
c = onCleanup(@() endReceive(fig));
try
  D = fta_receive('Timeout', timeout, 'Status', @(s) setInfo(fig, s), 'Cancel', @() ishandle(fig) && getappdata(fig, 'recvCancel'));
catch err
  if ishandle(fig), set(U.info, 'String', ['받지 못함: ' err.message]); end
  return;
end
if ~isempty(D) && ishandle(fig), onOpen(fig, D); end
end

function endReceive(fig)
if ~ishandle(fig), return; end
U = getappdata(fig, 'U');
setappdata(fig, 'recv', false);
set(U.recvBtn, 'String', 'HTML 에서 받기');
end

function setInfo(fig, s)
if ishandle(fig), U = getappdata(fig, 'U'); set(U.info, 'String', s); drawnow; end
end

function onPaste(fig, txt)
U = getappdata(fig, 'U');
try
  if isempty(txt), D = fta_paste; else, D = fta_paste(txt); end
catch err
  set(U.info, 'String', ['붙여넣지 못함: ' err.message]);
  return;
end
onOpen(fig, D);
end

function onOpen(fig, file)
if isstruct(file), D = file; file = '';
elseif isempty(file)
  [f, d] = uigetfile({'*_record.json;*.json', '분석 기록 (*_record.json)'}, '분석 기록 열기');
  if isequal(f, 0), return; end
  file = fullfile(d, f);
end
U = getappdata(fig, 'U');
if ~isempty(file)
  set(U.info, 'String', ['읽는 중… ' file]); drawnow;
  try
    w = warning('off', 'fta:nogrid');
    D = fta_read(file, 'auto');
    warning(w);
  catch err
    set(U.info, 'String', ['열지 못함: ' err.message]);
    errordlg(err.message, '분석 기록 열기');
    return;
  end
end
setappdata(fig, 'D', D); setappdata(fig, 'segR', []);      % 0.90.6: 구간 목록은 새 자료로 다시
C = [];
if ~isempty(D.grid)
  try, C = fta_recompute(D); catch err, warning('fta:app', '재계산 실패: %s', err.message); end %#ok<NOCOM>
end
setappdata(fig, 'C', C);

% 위 막대: 시험 정보
ti = D.testInfo;
if isempty(D.grid), gtx = '공통 시간축 CSV 없음 (표만 보임)'; else, gtx = sprintf('공통 시간축 %d Hz · %d 행', D.grid.hz, D.grid.N); end      % 0.80: iff 는 두 값을 다 계산 → 시간축 없을 때 오류였음
s = sprintf('시험 %s  ·  %s  ·  %s  ·  %s  ·  목적: %s\n%s  ·  HTML v%s  ·  %s', fstr(ti, 'no'), ftdate(fstr(ti, 'date')), fstr(ti, 'ac'), fstr(ti, 'site'), fstr(ti, 'purpose'), ...
  shortName(D.file), D.appVersion, gtx);
Rw = fta_runways(D);                                % v0.63: HTML 활주로 설정 (기록과 같이 옴)
if isempty(Rw), s = sprintf('%s\n활주로: 없음 (HTML 설정 > 활주로)', s); else, s = sprintf('%s\n활주로 (HTML 설정): %s', s, strjoin({Rw.label}, ' · ')); end
set(U.info, 'String', s);

% 왼쪽 목록: 시각 순
EV = {};
% v0.76: 줄 앞 = 그 이착륙의 판정 표시 (✔ 적합 · ● 주의 · ✖ 부적합 · ◐ 판정 보류 · – 기준 없음), 뒤 = 확인할 개수
for j = 1:numel(D.takeoffs), e = D.takeoffs(j); EV(end + 1, :) = {'to', j, e.liftoff.t, evLabel(D, sprintf('이륙 #%d', e.k), clk(e.liftoff))}; end %#ok<AGROW>
for j = 1:numel(D.landings), e = D.landings(j); EV(end + 1, :) = {'ld', j, e.touchdown.t, evLabel(D, sprintf('착륙 #%d', e.k), clk(e.touchdown))}; end %#ok<AGROW>
if ~isempty(EV), [~, o] = sort(cell2mat(EV(:, 3))); EV = EV(o, :); end
setappdata(fig, 'EV', EV);
if isempty(EV), set(U.list, 'String', {'(이착륙 없음)'}, 'Value', 1); else, set(U.list, 'String', EV(:, 4), 'Value', 1); end

% 종합 판정
[ov, n] = vdoverall(D.verdict);
set(U.overall, 'String', ['종합 판정: ' ov], 'BackgroundColor', vdColor(ov), 'ForegroundColor', iff(strcmp(ov, '기준 없음'), [0 0 0], [1 1 1]));
set(U.counts, 'String', sprintf('부적합 %d\n판정 보류 %d\n주의 %d\n적합 %d\n\n판정 규칙: %s', n(1), n(2), n(3), n(4), ...
  iff(strcmp(cfgv(D.cfg, 'accRule'), 'simple'), '측정값만 비교', '불확도(95 %) 고려')));

% 판정 요약 표
V = D.verdict; T = cell(numel(V), 7);
for q = 1:numel(V)
  T(q, :) = {V(q).ev, V(q).item, valTxt(V(q).value), numTxt(V(q).u95), V(q).unit, V(q).limit, mark(V(q).verdict)};
end
set(U.vdTable, 'Data', T);

% 비교표
if isempty(C)
  set(U.cmpText, 'String', '공통 시간축 CSV 가 없어 재계산·비교를 할 수 없습니다. HTML 에서 ''공통 시간축 CSV'' 를 같은 폴더에 저장하세요.');
  set(U.cmpTable, 'Data', cell(0, 7));
else
  [ok, R] = fta_compare(D, C, 'Quiet', true);
  if isa(R, 'table'), R = table2struct(R); end
  T = cell(numel(R), 7);
  for q = 1:numel(R)
    r = R(q);
    if ischar(r.html), T(q, :) = {r.event, r.item, r.html, r.matlab, '', '', iff(r.pass, '✔ 통과', '✖ 불일치')};
    else, T(q, :) = {r.event, r.item, sprintf('%.4f', r.html), sprintf('%.4f', r.matlab), sprintf('%+.4f', r.diff), sprintf('%.4f', r.tol), iff(r.pass, '✔ 통과', '✖ 불일치')};
    end
  end
  set(U.cmpTable, 'Data', T);
  set(U.cmpText, 'String', sprintf('%d 항목 중 %d 통과%s', numel(R), sum([R.pass]), iff(ok, '. HTML 결과와 MATLAB 재계산이 허용 범위 안에서 같음', '. 불일치 있음')), ...
    'ForegroundColor', iff(ok, [0 0.45 0.2], [0.8 0 0]));
end
if ~isempty(EV), selectEvent(fig, 1); end
end

function selectEvent(fig, n)
D = getappdata(fig, 'D'); EV = getappdata(fig, 'EV'); U = getappdata(fig, 'U'); C = getappdata(fig, 'C');
if isempty(D) || isempty(EV) || n < 1 || n > size(EV, 1), return; end
set(U.list, 'Value', n);
ty = EV{n, 1}; j = EV{n, 2};
if strcmp(ty, 'to'), e = D.takeoffs(j); nm = sprintf('이륙 #%d', e.k); else, e = D.landings(j); nm = sprintf('착륙 #%d', e.k); end
V = D.verdict; if ~isempty(V), V = V(strcmp({V.ev}, nm)); end
ovE = vdoverall(V);                                 % v0.76: 제목 색 = 그 이착륙 판정
set(U.perfTitle, 'String', sprintf('%s 성능   (%s)   판정: %s', nm, rwy(e), ovE), 'ForegroundColor', iff(strcmp(ovE, '기준 없음'), [0.2 0.2 0.2], vdColor(ovE)));
R = fta_verdict_table(D, ty, j, C);
R = weightRows(R, D, nm);      % 0.91.1: 총 중량 = 기준중량 + 임무장비 1~4 + 연료 + 제빙액 (fta_weight)
for q = 1:size(R, 1), R{q, 3} = mark(R{q, 3}); end
set(U.perfTable, 'Data', R);
fta_draw_event(U.ax, D, ty, j);
title(U.ax(1), sprintf('%s: 대지속도·높이 (기준 지점부터 초)', nm));
title(U.ax(3), '대지속도 – 거리');
setappdata(fig, 'sel', n);
drawGraph(fig);
end

function R = weightRows(R, D, nm)
W = fta_weight(D, 'Quiet', true); if isempty(W), return; end
W = W(strcmp({W.ev}, nm)); if isempty(W) || ~(W.baseWeight > 0 || ~isempty(fieldnames(W.parts))), return; end
if isfinite(W.w), wt = sprintf('%.1f kg', W.w); elseif ~(W.baseWeight > 0), wt = '기준중량 입력 필요 (HTML 기체 제원)'; else, wt = '그 시각 연료 · 제빙액 값 없음'; end
R(end + 1, :) = {'총 중량 = 기준중량 + 임무장비 + 연료 + 제빙액', wt, W.verdict};
R(end + 1, :) = {'└ 기준중량', iff(W.baseWeight > 0, sprintf('%.1f kg', W.baseWeight), '-'), ''};
for q = find(W.payload > 0), R(end + 1, :) = {sprintf('└ 임무장비 %d', q), sprintf('%.1f kg', W.payload(q)), ''}; end %#ok<AGROW>
R(end + 1, :) = {'└ 연료 · 제빙액 (기록 값)', iff(isfinite(W.fluids), sprintf('%.1f kg', W.fluids), '-'), ''};
R(end + 1, :) = {iff(strcmp(W.type, 'to'), '  최대이륙중량', '  설계착륙중량'), iff(W.lim > 0, sprintf('%.1f kg', W.lim), '입력 안 함'), ''};
end

function onPayload(fig, v)
% 0.91.1: 임무장비 1~4 (kg). v 가 비면 입력 창. 넣은 값은 D 에 저장 (app.data() · fta_usar · fta_perf 가 씀)
D = getappdata(fig, 'D'); U = getappdata(fig, 'U');
if isempty(D), set(U.info, 'String', '먼저 분석 기록을 여세요. 임무장비는 연 기록에 넣습니다.'); return; end
if isempty(v)
  W = fta_weight(D, 'Quiet', true); cur = zeros(1, 4); if ~isempty(W), cur = W(1).payload; end
  a = inputdlg({'임무장비 1 (kg)', '임무장비 2 (kg)', '임무장비 3 (kg)', '임무장비 4 (kg)'}, '임무장비 1~4 (0 = 없음)', 1, ...
    arrayfun(@(x) sprintf('%g', x), cur, 'UniformOutput', false));
  if isempty(a), return; end
  v = cellfun(@str2double, a(:)');
end
[~, D] = fta_weight(D, 'Payload', v, 'Quiet', true);
setappdata(fig, 'D', D);
n = getappdata(fig, 'sel'); if isempty(n), n = 1; end
selectEvent(fig, n);
end

function onBatch(fig, folder)
if isempty(folder)
  folder = uigetdir('', '분석 기록(*_record.json)이 모인 폴더');
  if isequal(folder, 0), return; end
end
U = getappdata(fig, 'U');
showTab(fig, 'batch');
set(U.batchText, 'String', ['읽는 중… ' folder]); drawnow;
[S, files] = fta_batch(folder, 'Plot', false);
if isa(S, 'table'), S = table2struct(S); end
T = cell(numel(S), 6);
for q = 1:numel(S)
  T(q, :) = {iff(isempty(S(q).testNo), S(q).file, S(q).testNo), S(q).event, numTxt(S(q).rollGS, 1), numTxt(S(q).rollU, 1), numTxt(S(q).sink, 2), S(q).overall};
end
set(U.batchTable, 'Data', T);
set(U.batchText, 'String', sprintf('%s: 분석 기록 %d개, 이착륙 %d건 (요약 CSV: fta_batch_summary.csv)', folder, numel(files), numel(S)));
for a = U.bax, cla(a); hold(a, 'on'); ftgrid(a); end
if isempty(S), return; end
uf = {}; rid = zeros(1, numel(S));
for q = 1:numel(S)
  k = find(strcmp(uf, S(q).file), 1);
  if isempty(k), uf{end + 1} = S(q).file; k = numel(uf); end %#ok<AGROW>
  rid(q) = k;
end
lab = cell(1, numel(uf));
for k = 1:numel(uf), q = find(rid == k, 1); lab{k} = iff(isempty(S(q).testNo), S(q).file, S(q).testNo); end
x = rid + ([S.k] - 1) * 0.12;
to = strcmp({S.type}, 'to'); ld = ~to; Uu = [S.rollU]; Uu(~isfinite(Uu)) = 0;
h = []; nm = {};
if any(to), h(end + 1) = errorbar(U.bax(1), x(to), [S(to).rollGS], Uu(to), 'o-'); nm{end + 1} = '이륙 지상활주'; end
if any(ld), h(end + 1) = errorbar(U.bax(1), x(ld), [S(ld).rollGS], Uu(ld), 's-'); nm{end + 1} = '착륙 지상활주'; end
ylabel(U.bax(1), '거리 [m] (± U95)'); title(U.bax(1), '지상활주 거리');
if any(ld)
  sU = [S(ld).sinkU]; sU(~isfinite(sU)) = 0;
  errorbar(U.bax(2), x(ld), [S(ld).sink], sU, 's-');
  if isfield(S, 'sinkCau'), sc = [S(ld).sinkCau]; else, sc = repmat(1.83, 1, sum(ld)); end
  plot(U.bax(2), x(ld), sc, '_', 'Color', [0.85 0.5 0], 'MarkerSize', 18, 'LineWidth', 2);      % 기록마다 설정의 주의 기준
  sl = [S(ld).sinkLim]; plot(U.bax(2), x(ld), sl, 'r_', 'MarkerSize', 18, 'LineWidth', 2);    % 기록마다 기준 세트의 부적합 기준
end
ylabel(U.bax(2), '강하율 [m/s] (± U95)'); title(U.bax(2), '접지 강하율 (주황 막대 = 기록의 주의 기준 · 빨간 막대 = 부적합 기준: Part 2 2.13 · FAA 3.05)');
for a = U.bax, set(a, 'XTick', 1:numel(uf), 'XTickLabel', lab); xlim(a, [0.5, numel(uf) + 0.5]); end
ftlegend(U.bax(1), h, nm);      % v0.78: 자료를 가리지 않는 자리
end

function onSaveCompare(fig, file)
D = getappdata(fig, 'D'); C = getappdata(fig, 'C');
if isempty(C), msgbox('공통 시간축 CSV 가 있어야 비교표를 만들 수 있습니다.', '비교표 저장'); return; end
if isempty(file)
  [f, d] = uiputfile('*.csv', '비교표 저장', 'compare.csv');
  if isequal(f, 0), return; end
  file = fullfile(d, f);
end
fta_compare(D, C, 'Quiet', true, 'Csv', file);
end

function onSnap(fig, file)
if isempty(file)
  [f, d] = uiputfile('*.png', '화면 그림 저장', 'fta_app.png');
  if isequal(f, 0), return; end
  file = fullfile(d, f);
end
% 창에는 단추·표(UI 구성요소)가 있음. 새 MATLAB(R2025a~)은 이런 창을 print 로 저장하면
% 'validateHandleToPrint: UI components are not supported ... use the exportapp function' 오류를 냄
% → MATLAB: exportapp(R2020b~) → 화면 캡처(getframe) → print 순서. Octave: print (exportapp 없음)
fta_snap_ver = 2; %#ok<NASGU>   % 고친 판 표시 (which fta_app 로 확인할 때)
drawnow;
if exist('OCTAVE_VERSION', 'builtin') > 0
  set(fig, 'PaperPositionMode', 'auto'); print(fig, file, '-dpng', '-r120'); return;
end
msgs = {};
if exist('exportapp', 'file') > 0 || exist('exportapp', 'builtin') > 0
  try, exportapp(fig, file); return; catch e, msgs{end + 1} = ['exportapp: ' e.message]; end
end
try, F = getframe(fig); imwrite(F.cdata, file); return; catch e, msgs{end + 1} = ['getframe: ' e.message]; end
try, set(fig, 'PaperPositionMode', 'auto'); print(fig, file, '-dpng', '-r120'); return; catch e, msgs{end + 1} = ['print: ' e.message]; end
error('fta:snap', '화면 그림을 저장하지 못했습니다: %s', strjoin(msgs, ' / '));
end

function s = getState(fig)
U = getappdata(fig, 'U');
s = struct('tab', getappdata(fig, 'tab'), 'events', {get(U.list, 'String')}, 'overall', get(U.overall, 'String'), ...
  'perf', {get(U.perfTable, 'Data')}, 'verdict', {get(U.vdTable, 'Data')}, 'cmp', {get(U.cmpTable, 'Data')}, ...
  'cmpText', get(U.cmpText, 'String'), 'batch', {get(U.batchTable, 'Data')}, 'info', get(U.info, 'String'), 'title', get(U.perfTitle, 'String'), ...
  'graph', {getappdata(fig, 'ginfo')});
end

% --- 도움 함수 ---------------------------------------------------------------

function c = vdColor(v)
switch v
  case '부적합', c = [0.84 0.15 0.16];
  case '판정 보류', c = [0.55 0.35 0.75];
  case '주의', c = [0.85 0.5 0.05];
  case '적합', c = [0.13 0.55 0.25];
  otherwise, c = [0.85 0.85 0.85];
end
end

function s = evLabel(D, nm, tc)
V = D.verdict; if ~isempty(V), V = V(strcmp({V.ev}, nm)); end
[ov, n] = vdoverall(V); sym = struct('a', '✔', 'b', '▲', 'c', '✖', 'd', '?', 'e', '–');      % 0.80: 주의 ▲ · 보류 ? (모양만으로도 구분)
k = find(strcmp(ov, {'적합', '주의', '부적합', '판정 보류', '기준 없음'})); f = fieldnames(sym);
s = sprintf('%s %s  %s', sym.(f{k}), nm, tc);
iss = n(1) + n(2) + n(3); if iss, s = sprintf('%s · 확인 %d', s, iss); end      % 0.80: 목록 폭 안에 들게
end
function s = mark(v)
switch v
  case '적합', s = '✔ 적합';
  case '부적합', s = '✖ 부적합';
  case '주의', s = '▲ 주의';
  case '판정 보류', s = '? 판정 보류';
  otherwise, s = v;
end
end

function s = valTxt(v)
if ischar(v), s = v; elseif isempty(v) || ~isfinite(v), s = '-'; else, s = sprintf('%g', v); end
end

function s = rwy(e)
if ischar(e.runway) && ~isempty(e.runway), s = ['활주로 ' e.runway]; else, s = '활주로 정보 없음'; end
end

function s = shortName(f), [~, n, x] = fileparts(f); s = [n x]; end
