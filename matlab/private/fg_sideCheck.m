function ok = fg_sideCheck(e, type, k, Sd)
%FG_SIDECHECK  0.85.0 (§35 안 D): HTML 이 분석 기록에 남긴 그림 기준(side: refX · h15 · warn)과 이 그림의 값을 대조.
%   다르면 경고 (fta:side), 옛 기록(side 없음)은 [] (대조 안 함). Sd = struct('refX', 'h15', 'warn').
ok = [];
if ~isfield(e, 'side') || ~isstruct(e.side) || ~isfield(e.side, 'h15'), return; end
P = e.side; d = {};
rx = fg_numOr(P.refX);
if ~(isequal(isnan(rx), isnan(Sd.refX)) && (isnan(rx) || abs(rx - Sd.refX) <= 0.5)), d{end + 1} = sprintf('기준선 %.1f m ≠ HTML %.1f m', Sd.refX, rx); end
if ~(abs(fg_numOr(P.h15) - Sd.h15) <= 1e-9), d{end + 1} = sprintf('높이 기준선 %g m ≠ HTML %g m', Sd.h15, fg_numOr(P.h15)); end
if ~isequal(logical(P.warn), logical(Sd.warn)), d{end + 1} = sprintf('AGL 추정 경고 %d ≠ HTML %d', Sd.warn, P.warn); end
ok = isempty(d);
if ~ok, warning('fta:side', '%s #%d 그림 기준이 HTML 과 다릅니다: %s', iff(strcmp(type, 'to'), '이륙', '착륙'), k, strjoin(d, ' · ')); end
end
