function v = cfgv(c, k, d)
%CFGV  분석 설정 값 하나 (v0.60, docs/architecture-review.md 안 M1 · M2).
%   v = cfgv(D.cfg, 'gsBridge')       기록에 없거나 비었으면 HTML 기본값 (fta_defaults.json = cfg.js DEF_CFG)
%   v = cfgv(D.cfg, 'x', d)           HTML 기본값 대신 d
%   기본값이 숫자면: 글자 숫자('10')도 숫자로 읽고, 숫자 하나가 아니거나 NaN 이면 기본값.
%   기본값이 글자면: 글자가 아니면 기본값.  (예전 getc · cfg 복사본 5곳, 기본값이 HTML 과 달랐던 것 — gsBridge 0 · 1 ↔ 10 — 을 없앰)
if nargin < 3, d = cfg_default(k); end
v = d;
if ~(isstruct(c) && isfield(c, k)), return; end
x = c.(k);
if isnumeric(d) || islogical(d)
  if ischar(x), x = str2double(x); end
  if (isnumeric(x) || islogical(x)) && isscalar(x) && isfinite(x), v = double(x); end
elseif ischar(d)
  if ischar(x), v = x; end
elseif ~isempty(x)
  v = x;
end
end
