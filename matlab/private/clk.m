function s = clk(p)
%CLK  사건 시점(struct: clock · t) 시각 글자.
if isstruct(p) && ischar(p.clock) && ~isempty(p.clock), s = p.clock; elseif isstruct(p) && isfinite(p.t), s = sprintf('%.2f s', p.t); else, s = '-'; end
end
