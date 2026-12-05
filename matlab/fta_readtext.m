function txt = fta_readtext(file)
%FTA_READTEXT  UTF-8 글자 파일 읽기 (한글이 깨지지 않게, Windows 기본 인코딩과 무관).
fid = fopen(file, 'r', 'n', 'UTF-8');
if fid < 0, error('fta:open', '파일을 열 수 없습니다: %s', file); end
c = onCleanup(@() fclose(fid));
txt = fread(fid, Inf, '*char')';
if ~isempty(txt) && double(txt(1)) == 65279, txt = txt(2:end); end
if numel(txt) >= 3 && isequal(double(txt(1:3)), [239 187 191]), txt = txt(4:end); end
end
