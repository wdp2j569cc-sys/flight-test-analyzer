function s = fg_wTxt(D, v, pre)
%FG_WTXT  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
% 풍속 글: km/h (분석 기록의 풍속 단위가 m/s 면 m/s 도) — v0.43 부터 kt 는 쓰지 않음
if ~isfinite(v), s = '-'; return; end
u = ''; if isfield(D, 'record') && isstruct(D.record) && isfield(D.record, 'criteria') && isstruct(D.record.criteria) && isfield(D.record.criteria, 'windUnit'), u = D.record.criteria.windUnit; end
if strcmp(u, 'm/s'), s = sprintf('%s%.1f m/s (%.1f km/h)', pre, v / 3.6, v); else, s = sprintf('%s%.1f km/h', pre, v); end
end
