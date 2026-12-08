function d = cfg_default(k)
%CFG_DEFAULT  HTML 분석 설정의 기본값 (matlab/fta_defaults.json — scripts/matlab-defaults.js 가 cfg.js DEF_CFG 로 만듦). 없는 키는 NaN.
persistent T
if isempty(T)
  f = fullfile(fileparts(fileparts(mfilename('fullpath'))), 'fta_defaults.json');
  T = jsondecode(fta_readtext(f));
end
if isfield(T, k), d = T.(k); else, d = NaN; end
end
