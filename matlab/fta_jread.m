function b = fta_jread(in, n, deadline)
%FTA_JREAD  Java InputStream 에서 n 바이트를 읽어 uint8 행 벡터로 (fta_receive · fta_decode 가 씀).
%   deadline: 이 시각(now 기준 일수)을 넘기면 오류. 생략하면 제한 없음.
if nargin < 3, deadline = Inf; end
if exist('OCTAVE_VERSION', 'builtin') > 0, java_matrix_autoconversion(true); end
ch = javaMethod('newChannel', 'java.nio.channels.Channels', in);     % javaMethod: MATLAB · Octave 모두
bb = javaMethod('allocate', 'java.nio.ByteBuffer', int32(n));
while bb.hasRemaining()
  r = ch.read(bb);
  if r < 0, error('fta:short', '자료가 중간에 끊겼습니다 (%d / %d 바이트).', double(bb.position()), n); end
  if now > deadline, error('fta:timeout', '자료를 받는 데 시간이 너무 걸립니다.'); end
end
b = typecast(int8(bb.array()), 'uint8');
b = b(:)';
end
