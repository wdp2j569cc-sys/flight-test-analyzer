function varargout = strec(op, varargin)
%STREC  자체 시험 항목 세기 (fta_selftest 와 private/selftest_*.m 이 같이 씀, 0.94.3).
%   strec('reset')                         처음부터
%   strec('add', 이름, 통과, 얻은 값, 기대) 한 항목 (화면에 통과 · 실패 줄)
%   [n, bad, fails] = strec('get')         항목 수 · 실패 수 · 실패 이름
persistent n bad fails
if isempty(n), n = 0; bad = 0; fails = {}; end
switch op
  case 'reset'
    n = 0; bad = 0; fails = {};
  case 'add'
    n = n + 1;
    if varargin{2}
      fprintf('  통과  %s\n', varargin{1});
    else
      bad = bad + 1; fails{end + 1} = varargin{1};
      fprintf('  실패  %s: %s (기대 %s)\n', varargin{1}, varargin{3}, varargin{4});
    end
  case 'get'
    varargout = {n, bad, fails};
end
end
