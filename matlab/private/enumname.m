function s = enumname(D, kind, v)
%ENUMNAME  조종방식 · 체계모드 값의 이름 (0.90.6, HTML ingest.js modeName · sysModeName 과 같은 차례)
%   kind = 'mode' : 기록 results.modes 이름 → 설정 modeTable → '방식 v'
%   kind = 'sys'  : 기록 results.fuel 체계모드 줄 이름 → 설정 sysTable → '모드 v'
%   표 줄은 core.js enumTable 과 같음 (0x58 → 88 과 58, 01 꼴 → 2진 · 10진, 구분 = 빈칸 · = · : · ,)
if ~isfinite(v), s = '(없음)'; return; end
R = struct(); if isfield(D, 'record') && isstruct(D.record), R = D.record; end
c = struct(); if isfield(D, 'cfg') && isstruct(D.cfg), c = D.cfg; end
if strcmp(kind, 'mode')
  try, s = R.results.modes.(sprintf('x%d', v)).name; if ischar(s) && ~isempty(s), return; end, catch, end %#ok<NOCOM>
  s = fromTable(fstr(c, 'modeTable'), v, sprintf('방식 %g', v));
else
  try
    rows = R.results.fuel.rows; if isstruct(rows), rows = num2cell(rows); end
    for q = 1:numel(rows)
      r = rows{q};
      if isfield(r, 'kind') && strcmp(r.kind, 'mode') && isfield(r, 'value') && isequal(double(r.value), v), s = r.name; return; end
    end
  catch
  end
  s = fromTable(fstr(c, 'sysTable'), v, sprintf('모드 %g', v));
end
end

function s = fromTable(T, v, def)
s = def; if isempty(T), return; end
for ln = regexp(T, '\r?\n|;', 'split')
  m = regexp(strtrim(ln{1}), '^([^\s=:,]+)\s*[=:,]?\s*(.+)$', 'tokens', 'once'); if isempty(m), continue; end
  tok = m{1}; K = [];
  if ~isempty(regexpi(tok, '^0x[0-9a-f]+$', 'once')), K = hex2dec(tok(3:end)); if ~isempty(regexpi(tok, '^0x[0-9]+$', 'once')), K(end + 1) = str2double(tok(3:end)); end %#ok<AGROW>
  elseif ~isempty(regexp(tok, '^[01]{2,}$', 'once')), K = [bin2dec(tok) str2double(tok)];
  elseif isfinite(str2double(tok)), K = str2double(tok);
  end
  if any(K == v), s = strtrim(m{2}); return; end
end
end
