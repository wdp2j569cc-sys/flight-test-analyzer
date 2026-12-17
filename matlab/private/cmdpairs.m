function P = cmdpairs()
%CMDPAIRS  명령 → 응답 짝 표 (matlab/fta_cmdpairs.json — scripts/matlab-defaults.js 가 HTML cmdresp.js CMD_ACT · CMD_ERR 로 만듦, 0.94.2).
%   P(k).cmd   명령 키 (cmd_alt …)
%   P(k).acts  응답 키 셀 (앞에 있는 것부터 찾음)
%   P(k).name  오차 이름 (고도 …)
%   P(k).tol   허용 오차 설정 키 (cmdTolAlt …)
persistent T
if isempty(T)
  J = jsondecode(fta_readtext(fullfile(fileparts(fileparts(mfilename('fullpath'))), 'fta_cmdpairs.json')));
  T = J.pairs;
  if iscell(T), T = [T{:}]; end
  for k = 1:numel(T)
    a = T(k).acts; if ischar(a), a = {a}; end
    T(k).acts = reshape(cellstr(a), 1, []);
  end
end
P = T;
end
