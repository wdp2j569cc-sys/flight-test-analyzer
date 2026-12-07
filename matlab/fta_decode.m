function D = fta_decode(x)
%FTA_DECODE  HTML 이 파일 없이 넘긴 자료(FTA1)를 D 로 풀기. fta_receive · fta_paste 가 씀.
%
%   D = fta_decode(bytes)        uint8 바이트 (fta_receive 가 받은 것)
%   D = fta_decode('FTA1Z:...')  클립보드 글자 (HTML 'MATLAB 용 복사')
%
%   D 는 fta_read(기록, 'auto') 와 같은 모양입니다 (D.grid 포함). D.file = '(HTML 에서 받음)'.
%
%   자료 꼴: 'FTA1' · 머리 길이(uint32 LE) · 머리 JSON(UTF-8) · 8바이트 맞춤 · 열 자료(double / single, little-endian)
%   클립보드 글자: 'FTA1Z:' + 원래 크기 + ':' + base64(zlib 압축(FTA1 자료))
if ischar(x) || (exist('isstring', 'builtin') && isstring(x))
  x = unclip(char(x));
end
x = uint8(x(:)');
if numel(x) < 8 || ~isequal(char(x(1:4)), 'FTA1')
  error('fta:decode', 'HTML 에서 보낸 자료(FTA1)가 아닙니다.');
end
hl = double(typecast(x(5:8), 'uint32'));
if 8 + hl > numel(x), error('fta:decode', '자료가 잘렸습니다 (머리 %d 바이트, 받은 것 %d 바이트).', hl, numel(x)); end
H = jsondecode(utf8(x(9:8 + hl)));
if ~isfield(H, 'type') || ~strcmp(H.type, 'fta-matlab'), error('fta:decode', '자료 종류가 다릅니다.'); end
if H.v > 1, error('fta:decode', '더 새 HTML(v%s)의 자료입니다. MATLAB 패키지를 새 버전으로 바꾸세요.', H.appVersion); end

g = H.grid; N = g.N; cols = g.columns;
if iscell(cols), cols = [cols{:}]; end
off = ceil((8 + hl) / 8) * 8;
need = off + sum(N * arrayfun(@(c) iff(strcmp(c.dtype, 'f8'), 8, 4), cols));
if numel(x) < need, error('fta:decode', '자료가 잘렸습니다 (%d / %d 바이트).', numel(x), need); end

G = struct('file', '(HTML 에서 받음)', 't', [], 'time', {{}}, 'phase', {{}}, 'N', N, 'dt', g.dt, 'hz', g.hz, ...
  'keys', {{}}, 'v', struct(), 'unit', struct(), 'head', struct());
phases = g.phases; if ~iscell(phases), phases = cellstr(phases); end
for q = 1:numel(cols)
  c = cols(q);
  if strcmp(c.dtype, 'f8'), nb = 8; ty = 'double'; else, nb = 4; ty = 'single'; end
  a = double(typecast(x(off + 1:off + N * nb), ty))';
  off = off + N * nb;
  switch c.key
    case 'time_abs_s', G.t = a;
    case 'phase'
      ix = a; ix(~isfinite(ix) | ix < 0 | ix >= numel(phases)) = numel(phases) - 1;
      G.phase = reshape(phases(ix + 1), [], 1);
    otherwise
      k = validKey(c.key);               % MATLAB 필드 이름으로 (예: 'w:tas' → 'w_tas')
      if isfield(G.v, k), k = sprintf('%s_%d', k, numel(G.keys) + 1); end   % 한글·기호만 다른 열 이름이 같은 필드가 되면 번호를 붙여 따로 둠
      G.keys{end + 1} = k;
      G.v.(k) = a;
      G.unit.(k) = c.unit;
      G.head.(k) = c.head;
  end
end
D = fta_read(H.record);
D.grid = G;
tOff = 0;
if isfield(D.cfg, 'tOffset') && isnumeric(D.cfg.tOffset) && ~isempty(D.cfg.tOffset), tOff = D.cfg.tOffset; end
G.time = clockText(G.t + tOff);
D.grid = G;
D.received = H.created;
end

% ---------------------------------------------------------------------------
function b = unclip(s)
s = strtrim(s);
tk = regexp(s(1:min(end, 40)), '^FTA1Z:(\d+):', 'tokens', 'once');
if isempty(tk)
  error('fta:decode', ['클립보드에 HTML 자료가 없습니다. HTML 의 내보내기 → ''MATLAB 용 복사'' 를 누른 뒤 다시 하세요.']);
end
n = str2double(tk{1});
if exist('OCTAVE_VERSION', 'builtin') > 0, java_matrix_autoconversion(true); end
z = javaMethod('getMimeDecoder', 'java.util.Base64').decode(s(numel(tk{1}) + 8:end));
in = javaObject('java.util.zip.InflaterInputStream', javaObject('java.io.ByteArrayInputStream', z));
b = fta_jread(in, n);
in.close();
end

function s = utf8(b)
if exist('OCTAVE_VERSION', 'builtin') > 0, s = char(b);      % Octave: 글자 = UTF-8 바이트
else, s = native2unicode(b, 'UTF-8');
end
end

function c = clockText(t)
cs = round(mod(t(:), 86400) * 100);                 % 1/100 초 (HTML CSV 와 같은 hh:mm:ss.ss)
cs(~isfinite(cs)) = 0;
h = floor(cs / 360000); m = floor(mod(cs, 360000) / 6000); r = mod(cs, 6000) / 100;
c = cellstr(reshape(sprintf('%02d:%02d:%05.2f', [h m r]'), 11, [])');
c(~isfinite(t)) = {'-'};
end

function k = validKey(k)
k = regexprep(k, '[^A-Za-z0-9_]', '_');
if isempty(k) || ~isletter(k(1)), k = ['x' k]; end
k = k(1:min(end, namelengthmax));
end

function v = iff(c, a, b), if c, v = a; else, v = b; end, end
