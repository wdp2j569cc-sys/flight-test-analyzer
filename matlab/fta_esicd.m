function T = fta_esicd(icdFile, outCsv)
%FTA_ESICD  ESICD(ICD 표) 전체에서 분해능 표만 한 번 뽑기 (v0.51) — HTML '분해능 표 가져오기' 로 넣음.
%
%   T = fta_esicd('ESICD.xlsx')                       뽑기만
%   T = fta_esicd('ESICD.csv', 'resolution_table.csv') 뽑아서 CSV 로 저장 (+ resolution_table_conflicts.csv)
%
%   읽는 파일: CSV · TXT(쉼표 · 탭 · 세미콜론), Excel(.xlsx · .xls — MATLAB R2019a 이후 readcell, 모든 시트)
%   머리줄: 앞 30줄 중 이름 열(Field Name · Mnemonic · 신호명 …)과 분해능 열(Resolution · LSB · 분해능 …)이 다 있는 첫 줄
%           (제목 줄 · 빈 줄이 위에 있어도 됨). 단위 · 오프셋 · 최소 · 최대 · 메시지 열은 있으면 같이.
%   규칙 (HTML 과 같음): 분해능 빈칸 · 0 · 글자 · 1 은 뺌 · 같은 이름이 메시지마다 분해능이 다르면 표에 넣지 않고
%           T.conflicts 와 *_conflicts.csv 로 (사람이 보고 열 지정 표에 직접 넣음) · 같은 이름 같은 분해능은 한 줄.
%
%   T.list       struct 배열: name, res, unit, offset, min, max, msg
%   T.conflicts  struct 배열: name, res (분해능들), msg (메시지들, '|' 로 이음)
%   T.nameCol, T.kCol, T.rows (자료 줄 수), T.one (분해능 1 로 뺀 줄), T.bad (분해능이 글자인 줄), T.sheets
if nargin < 2, outCsv = ''; end
C = readCells(icdFile);
T = struct('list', struct('name', {}, 'res', {}, 'unit', {}, 'offset', {}, 'min', {}, 'max', {}, 'msg', {}), ...
  'conflicts', struct('name', {}, 'res', {}, 'msg', {}), 'nameCol', '', 'kCol', '', 'rows', 0, 'one', 0, 'bad', 0, 'sheets', 0);
names = {}; R = [];
for s = 1:numel(C)
  X = C{s}; [h, ci] = header(X);
  if h == 0, continue; end
  T.sheets = T.sheets + 1; T.nameCol = X{h, ci.name}; T.kCol = X{h, ci.k};
  for r = h + 1:size(X, 1)
    nm = strtrim(txt(X{r, ci.name})); if isempty(nm), continue; end
    T.rows = T.rows + 1;
    kt = X{r, ci.k}; if ischar(kt), k = str2double(strrep(strtrim(kt), ',', '.')); else, k = double(kt); end
    if isempty(k) || ~isfinite(k) || k == 0, if ~isempty(strtrim(txt(kt))), T.bad = T.bad + 1; end, continue; end
    if k == 1, T.one = T.one + 1; continue; end
    e = struct('name', nm, 'res', k, 'unit', col(X, r, ci.unit), 'offset', num(X, r, ci.o), 'min', num(X, r, ci.lo), 'max', num(X, r, ci.hi), 'msg', col(X, r, ci.msg));
    j = find(strcmp(names, nm), 1);
    if isempty(j)
      names{end + 1} = nm; R = [R, struct('e', e, 'ks', k, 'msgs', {{e.msg}})]; %#ok<AGROW>
    else
      R(j).ks(end + 1) = k; R(j).msgs{end + 1} = e.msg;
    end
  end
end
if T.sheets == 0
  error('fta:esicd', ['이름 열과 분해능 열을 찾지 못했습니다: %s\n', ...
    '머리줄에 Field Name(또는 Mnemonic · 신호명 …)과 Resolution(또는 LSB · 분해능 …)이 필요합니다.'], icdFile);
end
for j = 1:numel(R)
  u = unique(R(j).ks);
  if numel(u) == 1
    T.list(end + 1) = R(j).e;
  else
    T.conflicts(end + 1) = struct('name', names{j}, 'res', u, 'msg', strjoin(R(j).msgs, '|'));
  end
end
if ~isempty(outCsv)
  writeList(outCsv, T.list);
  [p, n, x] = fileparts(outCsv); if isempty(x), x = '.csv'; end
  cf = fullfile(p, [n '_conflicts' x]);
  if ~isempty(T.conflicts)
    fid = fopen(cf, 'w', 'n', 'UTF-8'); c = onCleanup(@() fclose(fid)); bom(fid);
    fprintf(fid, 'Field Name,Resolutions,Messages\n');
    for q = 1:numel(T.conflicts)
      fprintf(fid, '%s,%s,%s\n', csvq(T.conflicts(q).name), csvq(strjoin(arrayfun(@(v) sprintf('%.12g', v), T.conflicts(q).res, 'UniformOutput', false), '/')), csvq(T.conflicts(q).msg));
    end
    clear c;
  elseif exist(cf, 'file'), delete(cf);
  end
  fprintf('분해능 표: %s (%d개, 분해능 1 뺌 %d, 메시지마다 달라 뺌 %d%s)\n', outCsv, numel(T.list), T.one, numel(T.conflicts), ...
    iff(isempty(T.conflicts), '', [' → ' n '_conflicts' x]));
end
end

% =============================================================================
function C = readCells(f)
[~, ~, x] = fileparts(f);
if any(strcmpi(x, {'.xlsx', '.xls', '.xlsm'}))
  if exist('readcell', 'file') ~= 2 && exist('readcell', 'builtin') ~= 5
    error('fta:xlsx', 'Excel 읽기(readcell)가 없는 환경입니다 (MATLAB R2019a 이후 필요). Excel 에서 CSV(UTF-8)로 저장해 넣으세요.');
  end
  try, sh = sheetnames(f); catch, sh = {1}; end %#ok<NOCOM>
  if isstring(sh), sh = cellstr(sh); end
  C = cell(1, numel(sh));
  for s = 1:numel(sh)
    X = readcell(f, 'Sheet', sh{s});
    X(cellfun(@(v) (isnumeric(v) && isempty(v)) || (~ischar(v) && ~isnumeric(v) && ~islogical(v)) || (isnumeric(v) && isscalar(v) && isnan(v)) , X)) = {''};   % missing → ''
    C{s} = X;
  end
  return;
end
t = fta_readtext(f);
L = regexp(t, '\r?\n', 'split'); L = L(~cellfun(@(s) isempty(strtrim(s)), L));
rows = cellfun(@splitLine, L, 'UniformOutput', false);
w = max([1, cellfun(@numel, rows)]);
X = repmat({''}, numel(rows), w);
for r = 1:numel(rows), X(r, 1:numel(rows{r})) = rows{r}; end
C = {X};
end

function c = splitLine(l)
if any(l == sprintf('\t')), d = sprintf('\t'); elseif sum(l == ';') > sum(l == ','), d = ';'; else, d = ','; end
c = {}; cur = ''; q = false; i = 1;
while i <= numel(l)
  ch = l(i);
  if ch == '"'
    if q && i < numel(l) && l(i + 1) == '"', cur(end + 1) = '"'; i = i + 1; else, q = ~q; end %#ok<AGROW>
  elseif ch == d && ~q, c{end + 1} = strtrim(cur); cur = ''; %#ok<AGROW>
  else, cur(end + 1) = ch; %#ok<AGROW>
  end
  i = i + 1;
end
c{end + 1} = strtrim(cur);
end

function [h, ci] = header(X)
% HTML ICD_ROLES 와 같은 이름 (정확히 같으면 먼저, 아니면 낱말 포함)
ROLE = {'name', {'fieldname', 'fieldmnemonic', 'fieldlabel', 'field', 'mnemonic', 'mnem', 'paramname', 'parametername', 'signalname', 'signame', 'varname', 'variablename', 'tagname', 'tag', 'name', 'label', 'shortname', 'symbol', '약어', '니모닉', '신호명', '파라미터명', '변수명', '필드명', '필드이름'}, {'fieldname', '필드명', 'mnemonic', '니모닉', '약어', '신호명', '파라미터명', '변수명', 'signame', 'paramname', 'varname'};
  'k', {'resolution', 'lsb', 'res', 'resol', 'lsbweight', 'scale', 'scalefactor', 'factor', 'weight', 'lsbvalue', 'slope', 'gain', '분해능', '배율', '계수', '환산계수'}, {'resolution', 'lsb', 'scale', '분해능', '배율', '환산'};
  'unit', {'unit', 'units', '단위', 'engunit', 'engunits', 'engineeringunit', 'unitname', 'uom'}, {'unit', '단위'};
  'o', {'offset', 'bias', 'intercept', '오프셋', '보정값'}, {'offset', 'bias', '오프셋'};
  'lo', {'min', 'minimum', 'minval', 'minvalue', '최소', '최소값', 'lower', 'lowerlimit', 'rangemin', 'engmin', '하한'}, {'min', '최소', 'lower', '하한'};
  'hi', {'max', 'maximum', 'maxval', 'maxvalue', '최대', '최대값', 'upper', 'upperlimit', 'rangemax', 'engmax', '상한'}, {'max', '최대', 'upper', '상한'};
  'msg', {'msgid', 'msgname', 'msg', 'message', 'messageid', 'messagename', 'frame', 'frameid', 'block', '메시지', '메시지명', '메시지id', '메시지번호'}, {'msg', 'message', '메시지'}};
h = 0; ci = struct();
for r = 1:min(30, size(X, 1))
  keys = cellfun(@(v) regexprep(lower(txt(v)), '[\s\-_\.\(\)\[\]/#:·,]', ''), X(r, :), 'UniformOutput', false);
  cand = zeros(0, 3);                            % [역할, 열, 점수]
  for q = 1:size(ROLE, 1)
    for c = 1:numel(keys)
      k = keys{c}; if isempty(k), continue; end
      j = find(strcmp(ROLE{q, 2}, k), 1); sc = 0;
      if ~isempty(j), sc = 30 - j * 0.1;
      else
        for w = ROLE{q, 3}, if ~isempty(strfind(k, w{1})), sc = 10 + numel(w{1}) * 0.1; break; end, end
      end
      if sc > 0, cand(end + 1, :) = [q, c, sc - q * 0.01]; end %#ok<AGROW>
    end
  end
  if isempty(cand), continue; end
  [~, o] = sort(cand(:, 3), 'descend'); cand = cand(o, :);
  got = struct('name', 0, 'k', 0, 'unit', 0, 'o', 0, 'lo', 0, 'hi', 0, 'msg', 0); used = [];
  for z = 1:size(cand, 1)
    f = ROLE{cand(z, 1), 1};
    if got.(f) == 0 && ~any(used == cand(z, 2)), got.(f) = cand(z, 2); used(end + 1) = cand(z, 2); end %#ok<AGROW>
  end
  if got.name > 0 && got.k > 0, h = r; ci = got; return; end
end
end

function s = txt(v)
if ischar(v), s = v; elseif isstring(v), s = char(v); elseif isnumeric(v) && isscalar(v) && isfinite(v), s = sprintf('%.12g', v); else, s = ''; end
end
function s = col(X, r, c), if c > 0, s = strtrim(txt(X{r, c})); else, s = ''; end, end
function v = num(X, r, c)
v = NaN; if c <= 0, return; end
x = X{r, c}; if ischar(x), x = str2double(strrep(x, ',', '.')); end
if isnumeric(x) && isscalar(x), v = double(x); end
end

function writeList(f, L)
fid = fopen(f, 'w', 'n', 'UTF-8');
if fid < 0, error('fta:open', '파일을 쓸 수 없습니다: %s', f); end
c = onCleanup(@() fclose(fid)); bom(fid);
fprintf(fid, 'Field Name,Resolution,Units,Offset,Min,Max,Message\n');
for q = 1:numel(L)
  e = L(q);
  fprintf(fid, '%s,%.12g,%s,%s,%s,%s,%s\n', csvq(e.name), e.res, csvq(e.unit), nz(e.offset), nz(e.min), nz(e.max), csvq(e.msg));
end
end
function bom(fid), if exist('OCTAVE_VERSION', 'builtin'), fprintf(fid, '%s', char([239 187 191])); else, fprintf(fid, '%s', char(65279)); end, end
function s = nz(v), if isfinite(v), s = sprintf('%.12g', v); else, s = ''; end, end
function s = csvq(s)
if ~isempty(s) && any(s(1) == '=+-@') && isnan(str2double(s)), s = ['''' s]; end      % Excel 수식으로 읽히지 않게
if any(s == ',') || any(s == '"') || any(s == sprintf('\n')), s = ['"' strrep(s, '"', '""') '"']; end
end
function v = iff(c, a, b), if c, v = a; else, v = b; end, end
