function s = ftdate(x, withTime)
%FTDATE  공문서 날짜 표기 (v0.81, 행정업무운영 편람 — HTML core.js ofcDate 와 같음).
%   ftdate(now) / ftdate(datenum) / ftdate('2026-12-04') → '2026. 12. 4.'  (앞 0 없음)
%   ftdate(..., true) → '2026. 12. 4. 13:05'  (24시각제). 날짜 꼴이 아닌 글은 그대로 돌려줌.
%   다시 읽는 자료(기록 · CSV)는 ISO 그대로 두고 그림 · 화면에 보일 때만 씀.
if nargin < 2, withTime = false; end
if isnumeric(x)
  v = datevec(x); s = sprintf('%d. %d. %d.', v(1), v(2), v(3));
  if withTime, s = sprintf('%s %02d:%02d', s, v(4), v(5)); end
  return
end
x = strtrim(char(x));
t = regexp(x, '^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?(?:(?:T|\s+)(\d{1,2}):(\d{2}))?', 'tokens', 'once');
if isempty(t), s = x; return, end
s = sprintf('%d. %d. %d.', str2double(t{1}), str2double(t{2}), str2double(t{3}));
if withTime && numel(t) >= 5 && ~isempty(t{4}), s = sprintf('%s %02d:%s', s, str2double(t{4}), t{5}); end
end
