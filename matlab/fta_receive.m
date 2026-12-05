function D = fta_receive(varargin)
%FTA_RECEIVE  HTML 에서 'MATLAB 으로 바로 보내기' 를 누르면 파일 없이 바로 받기.
%
%   D = fta_receive                 기다리다가 받은 자료를 D 로 (fta_read 와 같은 모양, D.grid 포함)
%   D = fta_receive('Timeout', 600) 기다릴 시간 (초, 기본 300)
%
%   쓰는 순서
%     1) MATLAB 에서 D = fta_receive  (또는 fta_app 의 'HTML 에서 받기')
%     2) HTML 에서 내보내기 → 'MATLAB 으로 바로 보내기'
%     3) 받으면 바로 끝나고 D 가 생김. 파일을 만들지 않으므로 문서 보안(DRM)·파일 암호와 관계없음.
%
%   통로: 이 PC 안에서만 (127.0.0.1, 포트 52790). 다른 PC 에서는 들어올 수 없고,
%         MATLAB 이 기다리는 동안에만 열려 있다가 받으면 바로 닫힙니다.
%   이름-값: 'Port' (기본 52790, HTML 설정과 같아야 함), 'Timeout' (초),
%            'Status' @(글자) 상태 표시 함수, 'Cancel' @() 참이면 그만 기다림 (fta_app 이 씀)
p = struct('Port', 52790, 'Timeout', 300, 'Status', @(s) fprintf('%s\n', s), 'Cancel', @() false);
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
if exist('OCTAVE_VERSION', 'builtin') > 0, java_matrix_autoconversion(true); end

try
  ss = javaObject('java.net.ServerSocket', int32(p.Port), int32(4), javaMethod('getByName', 'java.net.InetAddress', '127.0.0.1'));
catch err
  error('fta:port', ['127.0.0.1:%d 을 열 수 없습니다. 다른 MATLAB 창이 이미 기다리고 있는지 확인하세요.\n(%s)'], p.Port, firstLine(err.message));
end
c = onCleanup(@() ss.close());
ss.setSoTimeout(int32(250));
t0 = now; D = [];
p.Status(sprintf('HTML 에서 ''MATLAB 으로 바로 보내기'' 를 누르세요… (기다림 %d 초, 127.0.0.1:%d)', round(p.Timeout), p.Port));
while isempty(D)
  try
    s = ss.accept();
  catch err
    if isempty(strfind(err.message, 'imeout')), rethrow(err); end   % SocketTimeoutException 만 '아직 안 옴'
    drawnow;
    if p.Cancel(), p.Status('받기를 그만두었습니다.'); return; end
    if (now - t0) * 86400 > p.Timeout
      error('fta:timeout', '%d 초 동안 HTML 에서 보낸 자료가 없었습니다.', round(p.Timeout));
    end
    continue;
  end
  D = serve(s, p);
end
end

% ---------------------------------------------------------------------------
function D = serve(s, p)
D = [];
cs = onCleanup(@() s.close());
s.setSoTimeout(int32(15000));
in = s.getInputStream(); out = s.getOutputStream();
try
  [method, path, H] = readHead(in);
catch err
  reply(out, 400, struct('ok', false, 'error', firstLine(err.message))); return;
end
if strcmp(method, 'OPTIONS'), reply(out, 204, []); return; end     % 브라우저 사전 확인 (CORS · 사설망 접근)
if ~strcmp(method, 'POST')
  reply(out, 200, struct('ok', true, 'ready', true, 'app', 'fta_receive')); return;   % 연결 확인용
end
if ~isfield(H, 'content_length')
  reply(out, 411, struct('ok', false, 'error', 'Content-Length 없음')); return;
end
n = str2double(H.content_length);
if ~isfinite(n) || n < 8 || n > 2^31 - 1
  reply(out, 413, struct('ok', false, 'error', sprintf('자료 크기가 맞지 않습니다 (%g 바이트)', n))); return;
end
p.Status(sprintf('받는 중… %.1f MB', n / 1048576)); drawnow;
try
  b = fta_jread(in, n, now + max(60, n / 1e6) / 86400);
  D = fta_decode(b);
catch err
  reply(out, 422, struct('ok', false, 'error', firstLine(err.message)));
  rethrow(err);
end
reply(out, 200, struct('ok', true, 'takeoffs', numel(D.takeoffs), 'landings', numel(D.landings), 'rows', D.grid.N));
p.Status(sprintf('받았습니다: 이륙 %d · 착륙 %d, 공통 시간축 %d 행 (%.1f MB, 파일 없음)', numel(D.takeoffs), numel(D.landings), D.grid.N, n / 1048576));
end

function [method, path, H] = readHead(in)
b = zeros(1, 16384, 'uint8'); k = 0;
while true
  c = in.read();
  if c < 0, error('fta:head', '요청 머리가 끊김'); end
  k = k + 1; b(k) = c;
  if k >= 4 && isequal(b(k - 3:k), uint8([13 10 13 10])), break; end
  if k == numel(b), error('fta:head', '요청 머리가 너무 김'); end
end
L = regexp(char(b(1:k - 4)), '\r\n', 'split');
rq = regexp(L{1}, '^(\S+)\s+(\S+)', 'tokens', 'once');
if isempty(rq), error('fta:head', '요청 줄이 이상함'); end
method = upper(rq{1}); path = rq{2};
H = struct();
for q = 2:numel(L)
  kv = regexp(L{q}, '^([^:]+):\s*(.*)$', 'tokens', 'once');
  if ~isempty(kv), H.(regexprep(lower(strtrim(kv{1})), '[^a-z0-9]', '_')) = strtrim(kv{2}); end
end
end

function reply(out, code, obj)
txt = {200, 'OK'; 204, 'No Content'; 400, 'Bad Request'; 411, 'Length Required'; 413, 'Payload Too Large'; 422, 'Unprocessable Entity'};
msg = txt{[txt{:, 1}] == code, 2};
if isempty(obj), body = uint8([]); else, body = utf8bytes(jsonencode(obj)); end
h = sprintf(['HTTP/1.1 %d %s\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: %d\r\n', ...
  'Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: POST, GET, OPTIONS\r\n', ...
  'Access-Control-Allow-Headers: Content-Type\r\nAccess-Control-Allow-Private-Network: true\r\n', ...
  'Access-Control-Max-Age: 600\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n'], code, msg, numel(body));
out.write(typecast([uint8(h) body], 'int8'));
out.flush();
end

function b = utf8bytes(s)
if exist('OCTAVE_VERSION', 'builtin') > 0, b = uint8(s);     % Octave: 글자 = UTF-8 바이트
else, b = unicode2native(s, 'UTF-8');
end
end

function s = firstLine(m)
s = strtrim(regexprep(m, '[\r\n].*', ''));
end
