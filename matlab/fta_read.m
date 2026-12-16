function D = fta_read(recordFile, gridFile)
%FTA_READ  비행시험 분석 프로그램(HTML)이 내보낸 결과를 MATLAB 으로 읽기.
%
%   D = fta_read(recordFile)            분석 기록(JSON)만 읽기
%   D = fta_read(recordFile, gridFile)  공통 시간축 CSV 도 함께 읽기
%   D = fta_read(recordFile, 'auto')    같은 폴더의 <이름>_grid_*Hz.csv 를 찾아 읽기
%   파일 없이 HTML 에서 바로 받기: D = fta_receive (또는 fta_paste) — 같은 모양의 D
%
%   HTML 에서 내보내는 방법
%     - 분석 기록: '분석 기록 저장' 버튼 → <이름>_record.json
%       (설정에서 '파일 암호'를 켰다면 끄고 저장하세요. 암호 걸린 파일은 읽지 못합니다.)
%     - 공통 시간축 CSV: '공통 시간축 CSV' 버튼 → <이름>_grid_<Hz>Hz.csv
%
%   D 의 내용
%     D.appVersion, D.created      HTML 프로그램 버전, 기록 만든 시각
%     D.testInfo                   시험 번호·일자·기체·장소·운용자·목적·작성·검토·승인자
%     D.cfg                        분석 설정 (gsBridge, sinkWin, accToRoll ... )
%     D.takeoffs, D.landings       이륙·착륙 결과 (구조체 배열, 아래 참고)
%     D.verdict                    판정 요약 (ev, item, value, u95, unit, limit, verdict)
%     D.flights                    비행별 이륙·접지 시각과 비행시간
%     D.grid                       공통 시간축 자료 (gridFile 을 준 경우)
%     D.record                     JSON 원본 (jsondecode 결과)
%   기록에 missing (v0.69: HTML 이 계산하다 오류 난 칸) 이 있으면 경고 fta:missing
%
%   이륙(D.takeoffs) 필드: k, runway, rollStartBy, rollStart, liftoff, complete,
%     rollTime, rollGS, rollGeo, totalGS, rollU, tU
%   착륙(D.landings) 필드: k, runway, gate, touchdown, rollEnd, sink, bounces,
%     rollTime, rollGS, rollGeo, rollEnded, rollU, tU, sinkU
%   지점(rollStart, liftoff, touchdown ...) 필드: i, t, clock, lat, lon, gs, eas, along, cross
%     i 는 공통 시간축 CSV 의 행 번호 (MATLAB 방식, 1부터). 지점이 없으면 i = NaN.
%
%   D.grid 필드: file, hz, dt, t (절대 초), time (시각 글자), phase (비행 구간),
%     keys (신호 이름), v.(신호) 값, unit.(신호) 단위, head.(신호) CSV 열 이름
%
%   예)  D = fta_read('examples/sample_record.json', 'auto');
%        plot(D.grid.t - D.grid.t(1), D.grid.v.gs)

if nargin < 2, gridFile = ''; end
if isstruct(recordFile)            % 이미 읽은 기록 (fta_decode: HTML 에서 바로 받은 자료)
  R = recordFile; recordFile = '(HTML 에서 받음)';
else
  R = jsondecode(fta_readtext(recordFile));
end
if isfield(R, 'type') && strcmp(R.type, 'flight-test-analyzer-encrypted')
  error('fta:encrypted', ['암호가 걸린 분석 기록입니다: %s\n', ...
    'HTML 프로그램 설정에서 ''파일 암호''를 끄고 다시 저장하세요.'], recordFile);
end
if ~isfield(R, 'type') || ~strcmp(R.type, 'flight-test-analysis-record')
  error('fta:type', '분석 기록 파일이 아닙니다: %s', recordFile);
end
if isfield(R, 'missing') && ~isempty(R.missing)     % v0.69: HTML 이 계산하다 오류 난 기록 칸 (그 칸은 null)
  M = R.missing; if isstruct(M), M = num2cell(M); end
  warning('fta:missing', 'HTML 이 기록 칸 %d개를 만들지 못했습니다 (값 없음): %s', numel(M), strjoin(cellfun(@(m) sprintf('%s (%s)', fstr(m, 'field'), fstr(m, 'error')), M(:)', 'UniformOutput', false), ', '));
end
D = struct();
D.file = recordFile;
D.appVersion = fget(R, 'appVersion', '');
D.created = fget(R, 'created', '');
D.testInfo = fget(R, 'testInfo', struct());
D.cfg = struct();
if isfield(R, 'profile') && isstruct(R.profile) && isfield(R.profile, 'cfg'), D.cfg = R.profile.cfg; end
res = R.results;
PT = {'rollStart', 'liftoff', 'complete'};
D.takeoffs = normEvents(fget(res, 'takeoffs', []), PT);
D.landings = normEvents(fget(res, 'landings', []), {'gate', 'touchdown', 'rollEnd'});
D.verdict = normVerdict(fget(R, 'verdict', []));
D.flights = aslist(fget(res, 'flights', []));
D.flights = [D.flights{:}];
D.gridInfo = fget(res, 'grid', struct());
D.record = R;
D.grid = [];

if strcmpi(gridFile, 'auto')
  [p, n] = fileparts(recordFile);
  base = regexprep(n, '_record$', '');
  L = [];
  if isstruct(D.gridInfo) && isfield(D.gridInfo, 'hz') && isnumeric(D.gridInfo.hz) && ~isempty(D.gridInfo.hz)   % 기록의 주기와 같은 파일 먼저
    L = dir(fullfile(p, sprintf('%s_grid_%gHz.csv', base, D.gridInfo.hz)));
  end
  if isempty(L), L = dir(fullfile(p, [base '_grid_*Hz.csv'])); end
  if isempty(L), L = dir(fullfile(p, [base '_grid*.csv'])); end
  if numel(L) > 1, warning('fta:manygrid', '공통 시간축 CSV 가 여러 개입니다. %s 를 씁니다 (기록과 주기가 맞는지 확인하세요).', L(1).name); end
  if isempty(L)
    warning('fta:nogrid', '공통 시간축 CSV 를 찾지 못했습니다 (%s_grid_*Hz.csv). 결과만 읽습니다.', base);
    gridFile = '';
  else
    gridFile = fullfile(p, L(1).name);
  end
end
if ~isempty(gridFile)
  D.grid = gridfuel(fta_read_grid(gridFile, D.gridInfo), R);     % 0.90.6: 동체 연료 열 · 총 연료량 합성
  % 예전 기록(v0.33.0 이하)은 지점의 행 번호가 없음 → 시각으로 가장 가까운 행
  D.takeoffs = fillIdx(D.takeoffs, {'rollStart', 'liftoff', 'complete'}, D.grid);
  D.landings = fillIdx(D.landings, {'gate', 'touchdown', 'rollEnd'}, D.grid);
end
end

function E = fillIdx(E, names, G)
for j = 1:numel(E)
  for q = 1:numel(names)
    p = E(j).(names{q});
    if ~isfinite(p.i) && isfinite(p.t)
      [~, p.i] = min(abs(G.t - p.t));
      E(j).(names{q}) = p;
    end
  end
end
end

% ---------------------------------------------------------------------------
function E = normEvents(x, ptNames)
C = aslist(x);
E = struct([]);
for j = 1:numel(C)
  e = C{j};
  for q = 1:numel(ptNames)
    nm = ptNames{q};
    e.(nm) = normPoint(fget(e, nm, []));
  end
  f = fieldnames(e);
  for q = 1:numel(f)
    v = e.(f{q});
    if isempty(v) && ~ischar(v) && ~isstruct(v), e.(f{q}) = NaN; end   % JSON null → NaN
  end
  if isempty(E), E = e; else, E(end + 1) = orderAs(e, E(1)); end %#ok<AGROW>
end
end

function p = normPoint(p)
F = {'i', 't', 'clock', 'lat', 'lon', 'gs', 'eas', 'along', 'cross'};
if isempty(p) || ~isstruct(p)
  p = struct('i', NaN, 't', NaN, 'clock', '', 'lat', NaN, 'lon', NaN, 'gs', NaN, 'eas', NaN, 'along', NaN, 'cross', NaN);
  return;
end
for q = 1:numel(F)
  if ~isfield(p, F{q}) || (isempty(p.(F{q})) && ~ischar(p.(F{q})))
    if strcmp(F{q}, 'clock'), p.(F{q}) = ''; else, p.(F{q}) = NaN; end
  end
end
p.i = p.i + 1;      % JSON 은 0부터, MATLAB 은 1부터
p = orderfields(p);
end

function V = normVerdict(x)
C = aslist(x);
V = struct('ev', {}, 'item', {}, 'value', {}, 'u95', {}, 'unit', {}, 'limit', {}, 'verdict', {});
for j = 1:numel(C)
  r = C{j};
  v = fget(r, 'value', NaN);
  if isempty(v), v = NaN; end
  u = fget(r, 'u95', NaN);
  if isempty(u), u = NaN; end
  V(end + 1) = struct('ev', fget(r, 'ev', ''), 'item', fget(r, 'item', ''), 'value', {v}, 'u95', u, ...
    'unit', fget(r, 'unit', ''), 'limit', fget(r, 'limit', ''), 'verdict', fget(r, 'verdict', '')); %#ok<AGROW>
end
end

function b = orderAs(a, ref)
fa = fieldnames(a); fr = fieldnames(ref);
for q = 1:numel(fr), if ~isfield(a, fr{q}), a.(fr{q}) = NaN; end, end
b = orderfields(rmfield(a, setdiff(fa, fr)), ref);
end

function C = aslist(x)
if iscell(x), C = x(:)';
elseif isstruct(x), C = num2cell(x(:)');
else, C = {};
end
end

function v = fget(s, f, d)
if isstruct(s) && isfield(s, f), v = s.(f); else, v = d; end
end
