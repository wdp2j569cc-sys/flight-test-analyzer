function Log = import_web_log(jsonFile, logFile)
% import_web_log : HTML판 예측 기록 파일(JSON)을 MATLAB판 예측 기록 파일(.mat)로 바꿈
%   import_web_log(jsonFile)               -> gui/prediction_log.mat
%   import_web_log(jsonFile, logFile)
%   HTML판에서 한 비행 전 예측을 MATLAB판 easy/after_flight · predLogEvaluate 로 평가할 때 씁니다.
%   이미 있는 기록 파일은 .bak 와 날짜별 백업에 남긴 뒤 바꿉니다 (TakeoffLearn.safeSave).
%   바꾼 뒤 확인값(SHA-256)을 다시 확인해 결과를 알려 줍니다.
here = fileparts(mfilename('fullpath'));
addpath(fileparts(here));
if nargin < 2 || isempty(logFile), logFile = fullfile(fileparts(here), 'gui', 'prediction_log.mat'); end
fid = fopen(jsonFile, 'r');
if fid < 0, error('import_web_log:file', '파일을 열 수 없습니다 : %s', jsonFile); end
b = fread(fid, Inf, '*uint8')'; fclose(fid);
if numel(b) >= 3 && isequal(b(1:3), uint8([239 187 191])), b = b(4:end); end
D = jsondecode(quoteNumbers(native2unicode(b, 'UTF-8')));   % 숫자는 글로 받아 str2double (jsondecode 는 Octave 에서 끝자리가 바뀜)
if ~isstruct(D) || ~isfield(D, 'format') || ~strcmp(D.format, 'TakeoffLearnLog') || ~isfield(D, 'Log')
    error('import_web_log:format', '예측 기록 파일이 아닙니다 : %s', jsonFile);
end
L = D.Log; if isstruct(L), L = num2cell(L); end         % jsondecode : 같은 모양이면 구조체 배열, 아니면 셀
NUM = '~num~';                              % quoteNumbers 표시
E0 = TakeoffLearn.logTemplate(); f = fieldnames(E0);
Log = repmat(E0, numel(L), 1);
for i = 1:numel(L)
    E = E0; x = L{i};
    for j = 1:numel(f)
        if ~isfield(x, f{j}), continue; end
        v = x.(f{j}); d = E0.(f{j});
        if ischar(d)
            if isnumeric(v), v = ''; end                  % null
            if strncmp(v, NUM, numel(NUM)), v = v(numel(NUM) + 1:end); end
            E.(f{j}) = char(v);
        else
            E.(f{j}) = numOf(v);
        end
    end
    Log(i) = E;
end
TakeoffLearn.safeSave(logFile, Log, TakeoffLearn.BackupKeep);
V = TakeoffLearn.predLogVerify(Log);
fprintf('MATLAB판 예측 기록 파일을 만들었습니다 : %s (%d건)\n  %s\n', logFile, numel(Log), V.text);
end

function v = numOf(v)
% JSON 값 -> 숫자 : null = NaN, "Inf"/"-Inf"/"NaN" 글자 = 그 값, quoteNumbers 로 글이 된 숫자는 str2double (값 그대로)
if isempty(v), v = NaN; return; end
NUM = '~num~';
if ischar(v) && strncmp(v, NUM, numel(NUM)), v = str2double(v(numel(NUM) + 1:end)); return; end
if ischar(v)
    switch v
        case 'Inf', v = Inf;
        case '-Inf', v = -Inf;
        otherwise, v = NaN;
    end
    return
end
v = double(v(1));
end

function t = quoteNumbers(s)
% JSON 글의 숫자(따옴표 밖)를 표시를 붙인 글로 : "~num~405.92645021965467"
NUM = '~num~';
isNumCh = @(c) (c >= '0' && c <= '9') || c == '-' || c == '+' || c == '.' || c == 'e' || c == 'E';
parts = {}; i = 1; n = numel(s); last = 1; inStr = false;
while i <= n
    c = s(i);
    if inStr
        if c == '\', i = i + 2; continue; end
        if c == '"', inStr = false; end
        i = i + 1;
    elseif c == '"'
        inStr = true; i = i + 1;
    elseif (c >= '0' && c <= '9') || c == '-'
        j = i;
        while j <= n && isNumCh(s(j)), j = j + 1; end
        parts{end + 1} = s(last:i - 1); parts{end + 1} = ['"' NUM s(i:j - 1) '"']; %#ok<AGROW>
        last = j; i = j;
    else
        i = i + 1;
    end
end
parts{end + 1} = s(last:end);
t = [parts{:}];
end
