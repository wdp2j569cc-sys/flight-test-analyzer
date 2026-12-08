function [P, D] = fta_profile(file, D)
%FTA_PROFILE  HTML 기체 프로필(aircraft_profile.json) 읽기 — HTML 과 MATLAB 이 같은 설정을 쓰게 (v0.51).
%
%   P = fta_profile('aircraft_profile.json')
%     P.name, P.rev (판 번호, 저장할 때마다 +1), P.saved, P.appVersion
%     P.cfg        분석 설정 (합격 기준 · 활주로(중앙 고도) · 바람 제한치 · 기체 제원 …) — D.cfg 와 같은 꼴
%     P.res        분해능 표 struct 배열: name (열 이름 그대로), res
%     P.raw        JSON 원본 (jsondecode)
%
%   [P, D] = fta_profile('aircraft_profile.json', D)    D = fta_read(…)
%     기록을 분석할 때 쓴 프로필과 비교: P.recordName, P.recordRev, P.sameRev (이름 · 판이 같음),
%     P.diff (설정이 다른 항목: {이름, 기록 값, 프로필 값}), P.resDiff (분해능이 다른 열 이름)
%     D.cfg 를 프로필 설정으로 바꿔 돌려줌 → 그래프(바람 제한 빨간 선 등)가 프로필 기준.
%     (계산 결과 · 공통 시간축 값은 기록 그대로 — 열 분해능이 바뀌었으면 HTML 에서 다시 분석)
%
%   HTML 에서 '파일 암호' 로 저장한 프로필은 읽지 못합니다 (암호를 끄고 다시 내보내기).
t = fta_readtext(file);
J = jsondecode(t);
if isfield(J, 'type') && strcmp(J.type, 'flight-test-analyzer-encrypted')
  error('fta:encrypted', '암호가 걸린 프로필입니다: %s\nHTML 설정에서 ''파일 암호''를 끄고 다시 내보내세요.', file);
end
if ~(isfield(J, 'cfg') || isfield(J, 'mapping'))
  error('fta:type', '기체 프로필 파일이 아닙니다: %s', file);
end
P = struct('name', gets(J, 'name'), 'rev', getn(J, 'rev'), 'saved', gets(J, 'saved'), 'appVersion', gets(J, 'appVersion'), ...
  'cfg', struct(), 'res', resTable(t), 'raw', J);
if isfield(J, 'cfg') && isstruct(J.cfg), P.cfg = J.cfg; end
if nargin < 2, return; end
rp = struct(); if isfield(D, 'record') && isstruct(D.record) && isfield(D.record, 'profile') && isstruct(D.record.profile), rp = D.record.profile; end
P.recordName = gets(rp, 'name'); P.recordRev = getn(rp, 'rev');
P.sameRev = strcmp(P.recordName, P.name) && isequal(P.recordRev, P.rev);
P.diff = cfgDiff(D.cfg, P.cfg);
P.resDiff = {};
if isfield(D, 'record') && isfield(D.record, 'columnRes') && isstruct(D.record.columnRes)
  % 기록이 실제로 쓴 열 분해능(jsondecode 이름) — 프로필 분해능과 다른 열
  f = fieldnames(D.record.columnRes);
  for q = 1:numel(f)
    v = D.record.columnRes.(f{q}); j = find(strcmp(matlab.lang.makeValidName({P.res.name}), f{q}), 1);
    if isempty(j) || abs(P.res(j).res - v) > 1e-12 * max(1, abs(v)), P.resDiff{end + 1} = f{q}; end %#ok<AGROW>
  end
end
D.cfg = P.cfg;
end

% =============================================================================
function L = resTable(t)
% JSON 글자에서 mapping.res 를 바로 읽음 (jsondecode 는 'rad_alt (m)' 같은 열 이름을 필드 이름으로 바꿔 버림)
L = struct('name', {}, 'res', {});
m = regexp(t, '"res"\s*:\s*\{([^{}]*)\}', 'tokens', 'once');
if isempty(m), return; end
kv = regexp(m{1}, '"((?:[^"\\]|\\.)*)"\s*:\s*(-?[0-9.]+(?:[eE][-+]?[0-9]+)?)', 'tokens');
for q = 1:numel(kv)
  nm = regexprep(kv{q}{1}, '\\(["\\/])', '$1');
  L(end + 1) = struct('name', nm, 'res', str2double(kv{q}{2})); %#ok<AGROW>
end
end

function d = cfgDiff(a, b)
d = cell(0, 3);
if ~isstruct(a), a = struct(); end
if ~isstruct(b), b = struct(); end
f = union(fieldnames(a), fieldnames(b));
for q = 1:numel(f)
  k = f{q}; if strcmp(k, 'enc'), continue; end
  x = []; y = []; if isfield(a, k), x = a.(k); end; if isfield(b, k), y = b.(k); end
  if ~isequaln(x, y), d(end + 1, :) = {k, x, y}; end %#ok<AGROW>
end
end

function s = gets(S, f), s = ''; if isstruct(S) && isfield(S, f) && ischar(S.(f)), s = S.(f); end, end
function v = getn(S, f), v = NaN; if isstruct(S) && isfield(S, f) && isnumeric(S.(f)) && ~isempty(S.(f)), v = double(S.(f)); end, end
