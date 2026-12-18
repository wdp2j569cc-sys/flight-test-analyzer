function export_web_json(matFile, jsonFile)
% export_web_json : MATLAB판 자료 파일(takeoff_data.mat)을 HTML판이 읽는 자료 파일(JSON)로 바꿈
%   export_web_json                          gui/takeoff_data.mat -> 같은 폴더 takeoff_data_web.json
%   export_web_json(matFile, jsonFile)
%   HTML판 [설정] > [자료 파일 불러오기] 로 jsonFile 을 고르면 됩니다.
%   기준자료·비행시험·시험 기록·설정(보정 방식·정비 사건 포함)·마지막 입력을 옮김. 숫자는 값 그대로 (%.17g)
%   예측 기록은 따로 : export_web_log
%   자료는 이 PC 안에서만 바뀌며 어디로도 보내지 않습니다. MATLAB R2016b 이상, Octave 7 이상
here = fileparts(mfilename('fullpath'));
addpath(fileparts(here));
if nargin < 1 || isempty(matFile), matFile = fullfile(fileparts(here), 'gui', 'takeoff_data.mat'); end
if nargin < 2 || isempty(jsonFile)
    [p, n] = fileparts(matFile);
    jsonFile = fullfile(p, [n '_web.json']);
end
if exist(matFile, 'file') ~= 2, error('export_web_json:file', '자료 파일이 없습니다 : %s', matFile); end
D = TakeoffLearn.dataLoad(matFile);
if D.readFailed, error('export_web_json:read', '자료 파일을 읽지 못했습니다 : %s', matFile); end
J = struct('format', 'TakeoffLearnWeb', 'version', 1, 'saved', datestr(now, 'yyyy-mm-ddTHH:MM:SS'), ...
           'program', ['MATLAB ' TakeoffLearn.Version]);
R = cell(1, numel(D.Ref));
for k = 1:numel(D.Ref)
    A = D.Ref(k);
    d15 = TakeoffLearn.fieldOr(A, 'D15', NaN(size(A.Distance)));
    if ~isequal(size(d15), size(A.Distance)), d15 = NaN(size(A.Distance)); end
    R{k} = struct('Name', char(A.Name), 'Weight', {vec(A.Weight)}, 'Temp', {vec(A.Temp)}, ...
                  'PAlt', {vec(TakeoffLearn.fieldOr(A, 'PAlt', 0))}, 'Distance', {vec(A.Distance)}, ...
                  'D15', {vec(d15)}, 'VWeight', {vec(TakeoffLearn.fieldOr(A, 'VWeight', A.Weight))}, ...
                  'VLOF', {vec(TakeoffLearn.fieldOr(A, 'VLOF', []))}, 'Modified', char(TakeoffLearn.fieldOr(A, 'Modified', '')));
end
J.Ref = R;
T = cell(1, numel(D.Tests)); I = cell(1, numel(D.Tests));
for k = 1:numel(D.Tests)
    S = TakeoffLearn.testSet(D.Tests, D.Info, k);
    T{k} = cell(1, S.n); I{k} = cell(1, S.n);
    for i = 1:S.n
        T{k}{i} = vec(S.X(i, :));
        I{k}{i} = S.I(i, :);
    end
end
J.Tests = T; J.Info = I;
C = struct();
g = fieldnames(D.Cfg);                                   % 설정 전부 (HTML판이 모르는 항목은 HTML판이 버림)
for i = 1:numel(g)
    v = D.Cfg.(g{i});
    if strcmp(g{i}, 'Events')                            % 정비 사건 : 한 줄 = {무인기, 호기, 날짜, 내용}
        ev = cell(1, size(v, 1));
        for r = 1:size(v, 1)
            ev{r} = cellfun(@evText, v(r, :), 'UniformOutput', false);
        end
        C.Events = ev;
    elseif isnumeric(v) || islogical(v) || ischar(v)
        C.(g{i}) = v;
    end
end
J.Cfg = C;
U = struct('ac', 0);
g = fieldnames(D.UI);
for i = 1:numel(g), U.(g{i}) = D.UI.(g{i}); end
if isfield(U, 'ac'), U.ac = U.ac - 1; end                 % HTML판은 0 부터
if isfield(U, 'QNH') && ~isfinite(U.QNH), U.QNH = []; end
if isfield(U, 'tail'), U.tail = char(U.tail); end
J.UI = U;
txt = web_json_text(J);
fid = fopen(jsonFile, 'w');
if fid < 0, error('export_web_json:write', '파일을 쓸 수 없습니다 : %s', jsonFile); end
fwrite(fid, unicode2native(txt, 'UTF-8'), 'uint8');
fclose(fid);
fprintf('HTML판 자료 파일을 만들었습니다 : %s\n', jsonFile);
fprintf('  무인기 %d종, 비행시험 %s건, 정비 사건 %d건, 보정 방식 %s\n', numel(R), ...
        strjoin(cellfun(@(t) num2str(numel(t)), T, 'UniformOutput', false), '·'), numel(C.Events), char(D.Cfg.CompareCurrent));
end

function t = evText(v)
% 정비 사건 칸 -> 글 (날짜가 숫자로 들어 있으면 yyyy-mm-dd)
if isnumeric(v)
    if isscalar(v) && isfinite(v), t = TakeoffLearn.dateStr(v); else, t = ''; end
else
    t = strtrim(char(v));
end
end

function v = vec(x)
% 1차원 숫자 목록 (열 우선 : 중량이 가장 빨리 바뀜). 한 값이라도 목록으로 (jsonencode 가 숫자 하나로 쓰지 않게 셀로)
x = double(x(:)');
v = num2cell(x);
end
