function s = enumname(D, kind, v)
%ENUMNAME  조종방식 · 체계모드 값의 이름 (0.90.6, HTML ingest.js modeName · sysModeName 과 같은 차례)
%   kind = 'mode' : 기록 results.modes 이름 → 설정 modeTable → '방식 v'
%   kind = 'sys'  : 기록 results.fuel 체계모드 줄 이름 → 설정 sysTable → '모드 v'
%   표 읽기는 private/enumtable.m (core.js enumTable 과 같음). fta_fuel 체계모드 이름도 이것을 씀 (0.90.9)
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
s = def;
for e = enumtable(T)      % 이름표 읽기 한 곳 (private/enumtable.m)
  if any(e.keys == v), s = e.name; return; end
end
end
