function fttips(fig)
%FTTIPS  MATLAB 데이터 팁 (v0.76): 점을 누르면 신호 이름 · 가로 값 · 세로 값을 축 이름과 함께. Octave 는 그대로 둠.
if exist('OCTAVE_VERSION', 'builtin') > 0, return; end
try
  dcm = datacursormode(fig); set(dcm, 'UpdateFcn', @tip);
catch
end
end
function s = tip(~, ev)
h = get(ev, 'Target'); p = get(ev, 'Position'); a = ancestor(h, 'axes');
nm = ''; try, nm = get(h, 'DisplayName'); catch, end
xl = get(get(a, 'XLabel'), 'String'); yl = get(get(a, 'YLabel'), 'String');
if iscell(xl), xl = strjoin(xl, ' '); end, if iscell(yl), yl = strjoin(yl, ' '); end
if isempty(xl), xl = 'x'; end, if isempty(yl), yl = 'y'; end
s = {sprintf('%s: %.4g', xl, p(1)), sprintf('%s: %.4g', yl, p(2))};
if ~isempty(nm) && ~strncmp(nm, 'data', 4), s = [{nm}, s]; end
end
