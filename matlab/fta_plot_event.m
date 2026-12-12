function fig = fta_plot_event(D, type, k, varargin)
%FTA_PLOT_EVENT  이륙 또는 착륙 하나의 그래프 창 (대지속도·높이 – 시간, 대지속도 – 거리).
%
%   fta_plot_event(D, 'to', 1)        이륙 #1
%   fta_plot_event(D, 'ld', 1)        착륙 #1
%   fta_plot_event(D, 'ld', 1, 'Before', 30, 'After', 20, 'Png', 'ld1.png')
%
%   D = fta_read(기록, 공통시간축CSV). 가로축 = 이착륙 공통 시간축 (fta_evtaxis: 그림 구간, 이륙시작 / 접지 기준 초).
%   'Before' · 'After' 를 주면 기준 지점 앞뒤 그 초만.
p = struct('Before', [], 'After', [], 'Png', '', 'Visible', 'on');
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
if isempty(D.grid), error('fta:nogrid', '공통 시간축 CSV 가 필요합니다.'); end
if strcmpi(type, 'to'), ttl = sprintf('이륙 #%d', k); else, ttl = sprintf('착륙 #%d', k); end
no = ''; if isfield(D.testInfo, 'no'), no = D.testInfo.no; end
fig = figure('Name', strtrim(sprintf('%s · %s', no, ttl)), 'NumberTitle', 'off', 'Color', 'w', 'Visible', p.Visible, 'Position', [100 100 760 800]);
ax = [subplot(3, 1, 1), subplot(3, 1, 2), subplot(3, 1, 3)];
for a = ax, set(a, 'FontSize', 10); P0 = get(a, 'Position'); set(a, 'Position', P0 .* [1 0.96 1 0.96]); end      % v0.76: 맨 위 시험 정보 줄 자리
fta_draw_event(ax, D, type, k, 'Before', p.Before, 'After', p.After);
title(ax(1), sprintf('%s · %s', ttl, no), 'FontWeight', 'bold');
ftstamp(fig, D, [ttl ' · 대지속도·높이']); fttips(fig);
try, linkaxes(ax(1:2), 'x'); catch, end %#ok<NOCOM>
if ~isempty(p.Png), print(fig, p.Png, '-dpng', '-r150'); end
end
