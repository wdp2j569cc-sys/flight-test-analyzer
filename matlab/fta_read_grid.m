function G = fta_read_grid(gridFile, gridInfo)
%FTA_READ_GRID  HTML 이 내보낸 공통 시간축 CSV 읽기.
%
%   G = fta_read_grid(gridFile)            열 이름으로 신호 이름을 짐작
%   G = fta_read_grid(gridFile, gridInfo)  분석 기록의 results.grid (열 이름 ↔ 신호 이름) 사용
%
%   G.t       절대 시각 (초)              G.time   시각 글자 (cellstr)
%   G.phase   비행 구간 (cellstr)         G.keys   신호 이름 (cellstr)
%   G.v.(k)   신호 값 (CSV 단위 그대로)   G.unit.(k) 단위   G.head.(k) CSV 열 이름
%   G.dt, G.hz, G.N
%
%   단위 바꾸기는 fta_si(G, 'gs') 처럼 (km/h·kt·mph → m/s).

if nargin < 2, gridInfo = struct(); end
fid = fopen(gridFile, 'r', 'n', 'UTF-8');
if fid < 0, error('fta:open', '파일을 열 수 없습니다: %s', gridFile); end
c = onCleanup(@() fclose(fid));
line = fgetl(fid);
line = stripBom(line);
head = splitCsvLine(line);
n = numel(head);
if n < 4 || ~strcmp(head{1}, 'time_abs_s')
  error('fta:grid', '공통 시간축 CSV 가 아닙니다 (첫 열이 time_abs_s 가 아님): %s', gridFile);
end
fmt = ['%f%s%s' repmat('%f', 1, n - 3)];
A = textscan(fid, fmt, 'Delimiter', ',', 'EmptyValue', NaN, 'ReturnOnError', false);

G = struct();
G.file = gridFile;
G.t = A{1};
G.time = A{2};
G.phase = A{3};
G.N = numel(G.t);
G.dt = median(diff(G.t(1:min(end, 1000))));
if isstruct(gridInfo) && isfield(gridInfo, 'dt') && ~isempty(gridInfo.dt)
  if isfinite(G.dt) && abs(G.dt - gridInfo.dt) > 0.01 * gridInfo.dt    % 기록과 주기가 다른 CSV (다른 실행의 파일)
    error('fta:griddt', '공통 시간축 CSV 의 간격 %.4g s 가 분석 기록의 %.4g s 와 다릅니다. 같은 분석에서 내보낸 CSV 를 고르세요: %s', G.dt, gridInfo.dt, gridFile);
  end
  G.dt = gridInfo.dt;
end
G.hz = round(1 / G.dt);

% 열 이름 → 신호 이름: 분석 기록의 grid.columns 가 있으면 그대로, 없으면 열 이름으로 짐작
map = struct();
if isstruct(gridInfo) && isfield(gridInfo, 'columns') && isstruct(gridInfo.columns), map = gridInfo.columns; end
keys = fieldnames(map);
G.keys = {};
G.v = struct(); G.unit = struct(); G.head = struct();
cols = zeros(1, 0); names = {};
for q = 1:numel(keys)
  j = find(strcmp(head, map.(keys{q})), 1);
  if ~isempty(j), cols(end + 1) = j; names{end + 1} = keys{q}; end %#ok<AGROW>
end
for j = 4:n                       % 기록에 없는 열 (예전 버전 기록·기록 없이 읽기) → 열 이름으로 짐작
  if ~any(cols == j), cols(end + 1) = j; names{end + 1} = guessKey(head{j}, j); end %#ok<AGROW>
end
for q = 1:numel(cols)
  k = names{q};
  if isfield(G.v, k), k = sprintf('%s_%d', k, cols(q)); end   % 같은 이름 짐작이 겹치면
  G.keys{end + 1} = k;
  G.v.(k) = A{cols(q)};
  G.head.(k) = head{cols(q)};
  G.unit.(k) = unitOf(head{cols(q)});
end
end

% ---------------------------------------------------------------------------
function k = guessKey(h, j)
L = lower(h);
rules = {'^ground speed|^gs\b|대지속도', 'gs'; '레이더|radalt|^ralt', 'radalt'; '해발|기압 고도|alt_msl', 'alt_msl'; ...
  'wgs', 'alt_wgs'; '^위도|^lat', 'lat'; '^경도|^lon', 'lon'; 'eas', 'eas'; '피치|pitch', 'pitch'; '^nz|수직 가속', 'nz'};
for r = 1:size(rules, 1)
  if ~isempty(regexp(L, rules{r, 1}, 'once')), k = rules{r, 2}; return; end
end
k = sprintf('col%d', j);
end

function u = unitOf(h)
t = regexp(h, '\[([^\]]*)\]$', 'tokens', 'once');
if isempty(t), u = ''; else, u = t{1}; end
end

function s = stripBom(s)
if isempty(s), return; end
if double(s(1)) == 65279, s = s(2:end);                                    % MATLAB (UTF-16 글자)
elseif numel(s) >= 3 && isequal(double(s(1:3)), [239 187 191]), s = s(4:end);  % Octave (UTF-8 바이트)
end
end

function c = splitCsvLine(s)
% 따옴표("...") 안의 쉼표는 나누지 않음, "" 는 " 로
c = {}; cur = ''; q = false; i = 1; n = numel(s);
while i <= n
  ch = s(i);
  if q
    if ch == '"'
      if i < n && s(i + 1) == '"', cur(end + 1) = '"'; i = i + 1; else, q = false; end %#ok<AGROW>
    else
      cur(end + 1) = ch; %#ok<AGROW>
    end
  elseif ch == '"'
    q = true;
  elseif ch == ','
    c{end + 1} = cur; cur = ''; %#ok<AGROW>
  else
    cur(end + 1) = ch; %#ok<AGROW>
  end
  i = i + 1;
end
c{end + 1} = cur;
end
