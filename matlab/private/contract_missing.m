function miss = contract_missing(R, txt)
%CONTRACT_MISSING  분석 기록 R (jsondecode) 에서 빠진 약속 경로 목록 (v0.69, 검토 §26).
%   txt = fta_contract.json 글 (fields 는 'a.b[].c' 꼴 이름이라 jsondecode 대신 글에서 읽음).
%   기록의 appVersion 보다 늦게 생긴 경로는 안 봄. a[] = 목록의 모든 항목, a.* = 이름 자유 (안 봄).
%   부모가 없거나 null 이면 그 아래는 안 봄. HTML 쪽 같은 확인: tests/contract.js fieldsMissing
%   MATLAB 예약어 이름(end 등)은 jsondecode 가 xEnd 로 바꾸므로 그 이름으로 찾음 (v0.74: results.fuel.window.end)
blk = regexp(txt, '"fields"\s*:\s*\{([^}]*)\}', 'tokens', 'once');
T = regexp(blk{1}, '"([^"]+)"\s*:\s*"([^"]*)"', 'tokens');
rv = vnum(fstr(R, 'appVersion'));
miss = {};
for q = 1:numel(T)
  p = T{q}{1};
  if vnum(T{q}{2}) > rv, continue; end
  segs = strsplit(p, '.'); last = segs{end};
  if strcmp(last, '*'), continue; end
  objs = {R};
  for s = segs(1:end - 1)
    arr = ~isempty(regexp(s{1}, '\[\]$', 'once')); k = mname(regexprep(s{1}, '\[\]$', '')); nx = {};
    for o = objs
      if ~isfield(o{1}, k), continue; end
      v = o{1}.(k);
      if arr
        if iscell(v), nx = [nx, v(:)']; elseif isstruct(v), nx = [nx, num2cell(v(:))']; end %#ok<AGROW>
      else
        nx{end + 1} = v; %#ok<AGROW>
      end
    end
    objs = nx(cellfun(@(x) isstruct(x) && isscalar(x), nx));
  end
  k = mname(regexprep(last, '\[\]$', ''));
  if any(cellfun(@(o) ~isfield(o, k), objs)), miss{end + 1} = p; end %#ok<AGROW>
end
end

function k = mname(k)
% jsondecode 가 바꾼 이름: MATLAB 예약어 → 'x' + 첫 글자 대문자 (end → xEnd)
if iskeyword(k), k = ['x' upper(k(1)) k(2:end)]; end
end

function n = vnum(v)
x = str2double(strsplit(char(v), '.')); x(~isfinite(x)) = 0; x(end + 1:3) = 0;
n = x(1) * 1e6 + x(2) * 1e3 + x(3);
end
