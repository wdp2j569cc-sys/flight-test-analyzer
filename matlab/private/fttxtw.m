function w = fttxtw(s)
%FTTXTW  글자 10 기준 대략 폭 [px] (0.90.6): 한글 · 기호 11, 그 밖 6. 글자 단위로 셈 (Octave 는 char 가 UTF-8 바이트). cellstr 이면 가장 긴 것.
if iscell(s), w = 0; for q = 1:numel(s), w = max(w, fttxtw(s{q})); end, return; end
c = regexp(s, '.', 'match'); w = sum(cellfun(@(x) iff(numel(x) > 1 || double(x) > 255, 11, 6), c));
end
