function E = enumtable(T)
%ENUMTABLE  조종방식 · 체계모드 이름표 글 → struct 배열 (keys = 값들, name = 이름). 0.90.9, HTML core.js enumTable · enumKeys 와 같음.
%   줄 구분 = 줄바꿈 · ';', 줄 꼴 = '키 [= : , 빈칸] 이름'. 키: 0x58 → 88 과 58, 01 꼴(0 · 1 두 자 이상) → 2진 · 10진, 그 밖의 숫자 → 그 값.
%   이름의 < > & " 는 뺌 (HTML 과 같음). 같은 키가 두 번 나오면 앞의 것 (찾는 쪽이 앞에서부터 봄).
%   enumname (값 → 이름) · fta_usar2 modeSet (이름 패턴 → 값) 이 씀.
E = struct('keys', {}, 'name', {});
if ~ischar(T) || isempty(T), return; end
for ln = regexp(T, '\r?\n|;', 'split')
  m = regexp(strtrim(ln{1}), '^([^\s=:,]+)\s*[=:,]?\s*(.+)$', 'tokens', 'once'); if isempty(m), continue; end
  tok = m{1}; K = [];
  if ~isempty(regexpi(tok, '^0x[0-9a-f]+$', 'once'))
    K = hex2dec(tok(3:end)); if ~isempty(regexpi(tok, '^0x[0-9]+$', 'once')), K(end + 1) = str2double(tok(3:end)); end %#ok<AGROW>
  elseif ~isempty(regexp(tok, '^[01]{2,}$', 'once')), K = [bin2dec(tok) str2double(tok)];
  elseif isfinite(str2double(tok)), K = str2double(tok);
  end
  if ~isempty(K), E(end + 1) = struct('keys', K, 'name', strtrim(regexprep(m{2}, '[<>&"]', ''))); end %#ok<AGROW>
end
end
