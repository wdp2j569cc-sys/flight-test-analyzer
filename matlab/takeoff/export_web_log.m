function export_web_log(logFile, jsonFile)
% export_web_log : MATLAB판 예측 기록 파일(prediction_log.mat)을 HTML판 예측 기록 파일(JSON)로 바꿈
%   export_web_log                         gui/prediction_log.mat -> 같은 폴더 prediction_log_web.json
%   export_web_log(logFile, jsonFile)
%   HTML판 [비행 전 예측·기록] > [기록 파일 불러오기] 로 jsonFile 을 고르면 됩니다.
%   숫자는 값 그대로 (%.17g) 옮기므로 확인값(SHA-256)이 HTML판에서도 그대로 맞습니다.
%   자료는 이 PC 안에서만 바뀌며 어디로도 보내지 않습니다. MATLAB R2016b 이상, Octave 7 이상
here = fileparts(mfilename('fullpath'));
addpath(fileparts(here));
if nargin < 1 || isempty(logFile), logFile = fullfile(fileparts(here), 'gui', 'prediction_log.mat'); end
if nargin < 2 || isempty(jsonFile)
    [p, n] = fileparts(logFile);
    jsonFile = fullfile(p, [n '_web.json']);
end
if exist(logFile, 'file') ~= 2, error('export_web_log:file', '예측 기록 파일이 없습니다 : %s', logFile); end
Log = TakeoffLearn.predLogLoad(logFile);
V = TakeoffLearn.predLogVerify(Log);
J = struct('format', 'TakeoffLearnLog', 'version', 1, 'Log', {num2cell(Log(:)')});
fid = fopen(jsonFile, 'w');
if fid < 0, error('export_web_log:write', '파일을 쓸 수 없습니다 : %s', jsonFile); end
fwrite(fid, unicode2native(web_json_text(J), 'UTF-8'), 'uint8');
fclose(fid);
fprintf('HTML판 예측 기록 파일을 만들었습니다 : %s (%d건)\n  %s\n', jsonFile, numel(Log), V.text);
end
