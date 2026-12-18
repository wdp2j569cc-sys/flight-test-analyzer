function s = web_json_text(v)
% web_json_text : HTML판 파일용 JSON 글 (export_web_json·export_web_log 공통)
%   숫자는 %.17g 로 적어 값이 그대로 옮겨짐 (jsonencode 는 버전에 따라 자릿수를 줄여 확인값이 어긋날 수 있음)
%   NaN = null, 무한대 = "Inf" / "-Inf", 셀 1 x n = 목록, 셀 n x m = 줄 목록, 구조체 배열 = 목록
if ischar(v)
    s = jsonencode(v);
elseif islogical(v) && isscalar(v)
    if v, s = 'true'; else, s = 'false'; end
elseif isnumeric(v) || islogical(v)
    v = double(v);
    if isempty(v), s = '[]'; return; end
    if isscalar(v), s = num(v); return; end
    if isvector(v)
        s = ['[' strjoin(arrayfun(@num, v(:)', 'UniformOutput', false), ',') ']'];
    else
        r = cell(1, size(v, 1));
        for i = 1:size(v, 1), r{i} = web_json_text(v(i, :)); end
        s = ['[' strjoin(r, ',') ']'];
    end
elseif iscell(v)
    if isempty(v), s = '[]'; return; end
    if ~isvector(v)
        r = cell(1, size(v, 1));
        for i = 1:size(v, 1), r{i} = web_json_text(v(i, :)); end
        s = ['[' strjoin(r, ',') ']'];
        return
    end
    s = ['[' strjoin(cellfun(@web_json_text, v(:)', 'UniformOutput', false), ',') ']'];
elseif isstruct(v)
    if numel(v) ~= 1
        s = ['[' strjoin(arrayfun(@web_json_text, v(:)', 'UniformOutput', false), ',') ']'];
        return
    end
    f = fieldnames(v);
    r = cell(1, numel(f));
    for i = 1:numel(f), r{i} = [jsonencode(f{i}) ':' web_json_text(v.(f{i}))]; end
    s = ['{' strjoin(r, ',') '}'];
elseif isa(v, 'string')
    s = jsonencode(char(strjoin(v(:)', ' ')));
else
    s = 'null';
end
end

function s = num(x)
if isnan(x), s = 'null';
elseif isinf(x), if x > 0, s = '"Inf"'; else, s = '"-Inf"'; end
else, s = sprintf('%.17g', x);
end
end
