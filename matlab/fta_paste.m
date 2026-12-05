function D = fta_paste(txt)
%FTA_PASTE  HTML 에서 'MATLAB 용 복사' 한 자료를 클립보드에서 바로 받기 (파일 없음).
%
%   D = fta_paste        클립보드 → D (fta_read 와 같은 모양, D.grid 포함)
%   D = fta_paste(글자)  이미 가져온 글자로
%
%   쓰는 순서: HTML 내보내기 → 'MATLAB 용 복사' → MATLAB 에서 D = fta_paste
%   'MATLAB 으로 바로 보내기'(fta_receive)가 회사 보안 설정으로 막힐 때 쓰는 두 번째 길입니다.
%   자료가 크면(수백 MB) 클립보드가 받지 못할 수 있습니다. 그때는 fta_receive 를 쓰세요.
if nargin < 1
  if exist('clipboard', 'file') || exist('clipboard', 'builtin')
    txt = clipboard('paste');
  else                                   % Octave: Java 로 클립보드 읽기
    cb = javaMethod('getDefaultToolkit', 'java.awt.Toolkit').getSystemClipboard();
    txt = char(cb.getData(java_get('java.awt.datatransfer.DataFlavor', 'stringFlavor')));
  end
end
D = fta_decode(txt);
end
