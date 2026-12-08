function T = fta_esicd(icdFile, outCsv)
%FTA_ESICD  ESICD(ICD 표 · Access) 전체에서 분해능 표만 한 번 뽑기 (v0.51) — HTML '분해능 표 가져오기' 로 넣음.
%
%   T = fta_esicd('ESICD.xlsx')                       뽑기만
%   T = fta_esicd('ESICD.csv', 'resolution_table.csv') 뽑아서 CSV 로 저장 (+ resolution_table_conflicts.csv)
%
%   읽는 파일: Access(.accdb · .mdb — Windows MATLAB + Access Database Engine, 모든 표 중 이름 · 분해능 열이 있는 표),
%             CSV · TXT(쉼표 · 탭 · 세미콜론), Excel(.xlsx · .xls — MATLAB R2019a 이후 readcell, 모든 시트)
%   Access 를 MATLAB 에서 못 열면: HTML 열 지정 탭 '분해능 표 가져오기' 에 .accdb 를 그대로 넣어도 됨 (같은 규칙)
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
    kt = X{r, ci.k}; k = parseK(kt);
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
if any(strcmpi(x, {'.accdb', '.mdb'})), C = readAccess(f); return; end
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

function C = readAccess(f)
% Access ESICD (Windows MATLAB): Microsoft Access Database Engine(ACE OLEDB) 으로 모든 표를 읽음 — Database Toolbox 필요 없음
if exist('OCTAVE_VERSION', 'builtin') > 0 || ~ispc
  error('fta:access', ['Access 파일은 Windows 의 MATLAB 에서만 읽습니다 (Access Database Engine 필요).\n', ...
    'HTML 열 지정 탭 ''분해능 표 가져오기'' 에 .accdb 를 그대로 넣거나, Access 에서 파라미터 표를 CSV 로 내보내 넣으세요.']);
end
f = char(java.io.File(f).getAbsolutePath());
cn = actxserver('ADODB.Connection'); c0 = onCleanup(@() closeConn(cn));
ok = false; msg = '';
for pv = {'Microsoft.ACE.OLEDB.16.0', 'Microsoft.ACE.OLEDB.12.0', 'Microsoft.Jet.OLEDB.4.0'}
  try, cn.Open(['Provider=' pv{1} ';Data Source=' f ';']); ok = true; break; catch e, msg = e.message; end
end
if ~ok
  error('fta:access', ['Access 파일을 열지 못했습니다: %s\n(%s)\n', ...
    'Microsoft Access Database Engine(MATLAB 과 같은 64/32 비트)을 설치하거나, HTML ''분해능 표 가져오기'' 에 .accdb 를 그대로 넣으세요.'], f, msg);
end
rs = cn.OpenSchema(20);                          % adSchemaTables
names = {};
while ~rs.EOF
  if strcmpi(rs.Fields.Item('TABLE_TYPE').Value, 'TABLE'), names{end + 1} = rs.Fields.Item('TABLE_NAME').Value; end %#ok<AGROW>
  rs.MoveNext;
end
rs.Close;
C = {};
for q = 1:numel(names)
  r = cn.Execute(['SELECT * FROM [' names{q} ']']);
  nf = r.Fields.Count; hd = cell(1, nf);
  for j = 1:nf, hd{j} = r.Fields.Item(j - 1).Name; end
  if r.EOF, body = cell(0, nf); else, body = r.GetRows'; end   % GetRows = 필드 × 행
  r.Close;
  if ~iscell(body), body = num2cell(body); end
  body(cellfun(@(v) ~(ischar(v) || (isnumeric(v) && isscalar(v)) || islogical(v)), body)) = {''};   % NULL 등
  C{end + 1} = [hd; body]; %#ok<AGROW>
end
end
function closeConn(cn), try, cn.Close; catch, end, try, delete(cn); catch, end, end %#ok<NOCOM>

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

function k = parseK(v)
% HTML icdNum 과 같은 해석: 0.25 · 0,25 · 1/1024 · 2^-7 · 0.5*2^-3 · 180/2^15
if ~ischar(v), if isnumeric(v) && isscalar(v), k = double(v); else, k = NaN; end, return; end
s = regexprep(strtrim(v), '\s+', '');
if ~isempty(regexp(s, '^[-+]?\d+,\d+$', 'once')), s = strrep(s, ',', '.'); end
t = regexp(s, '^([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/2\^\(?([-+]?\d+)\)?$', 'tokens', 'once');
if ~isempty(t), k = str2double(t{1}) / 2 ^ str2double(t{2}); return; end
t = regexp(s, '^([-+]?\d*\.?\d+)/([-+]?\d*\.?\d+)$', 'tokens', 'once');
if ~isempty(t), k = str2double(t{1}) / str2double(t{2}); return; end
t = regexp(s, '^(?:([-+]?\d*\.?\d+)[*x×])?2\^\(?([-+]?\d+)\)?$', 'tokens', 'once');
if ~isempty(t), if numel(t) < 2 || isempty(t{1}), a = 1; else, a = str2double(t{1}); end, k = a * 2 ^ str2double(t{end}); return; end   % Octave 는 맞지 않은 선택 묶음을 빼고 줌
k = str2double(s);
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
