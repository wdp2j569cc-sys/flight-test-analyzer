function fig = fta_plot_plan(P, varargin)
%FTA_PLOT_PLAN  시험 계획 대비 실적 표 출력 + 비행 범위 그림 (고도 – 속도) (v0.79, HTML 도구 탭 '시험 계획 · 비행 범위' 와 같은 그림).
%
%   P = fta_plan(D); fta_plot_plan(P, 'D', D)
%   fta_plot_plan(P, 'Png', 'plan.png', 'Visible', 'off', 'Quiet', true)
%
%   그림: 공중 자료 점(회색, 비행 범위) · 계획 시험점마다 허용 상자 + 이름 (완료 초록 실선 · 부족 주황 파선 · 미실시 빨강 점선)
%         · 완료/부족이면 가장 긴 구간 평균 점(◆)
%   표 (명령 창): 시험점 · 계획 · 허용 · 필요 시간 · 결과 · 가장 긴 구간 · 평균. 'Quiet', true 면 표를 쓰지 않음
p = struct('Png', '', 'Visible', 'on', 'Quiet', false, 'D', []);
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
if isempty(P), error('fta:noplan', '시험 계획이 없습니다 (설정 testPlan 또는 fta_plan(D, ''Plan'', 파일)).'); end
if ~p.Quiet, printTable(P); end
nm = '시험 계획 · 비행 범위'; if isstruct(p.D) && isfield(p.D, 'testInfo') && isfield(p.D.testInfo, 'no'), nm = [p.D.testInfo.no ' · ' nm]; end
fig = figure('Name', nm, 'NumberTitle', 'off', 'Color', 'w', 'Visible', p.Visible, 'Position', [80 80 1000 720]);
set(fig, 'DefaultAxesFontSize', 10, 'DefaultLineLineWidth', 1.6);
ax = axes('Parent', fig); hold(ax, 'on'); grid(ax, 'on'); box(ax, 'on');
k = P.air & isfinite(P.H) & isfinite(P.V);
st = max(1, floor(nnz(k) / 20000));                  % 점이 많으면 솎음 (그림만)
ix = find(k); ix = ix(1:st:end);
hEnv = plot(ax, P.V(ix), P.H(ix), '.', 'Color', [0.62 0.62 0.66], 'MarkerSize', 4, 'DisplayName', '비행 자료 (공중)');
% 상태 색: 완료 · 부족 · 미실시 (HTML 과 같은 값, 글자 · 선 모양이 같이 구분)
SC = struct('done', [0.118 0.557 0.243], 'short', [0.80 0.47 0], 'none', [0.843 0 0.082]);
LS = struct('done', '-', 'short', '--', 'none', ':');
hS = struct('done', [], 'short', [], 'none', []);
for j = 1:numel(P.rows)
  r = P.rows(j); s = stKey(r.status);
  x = r.spd + [-1 1 1 -1 -1] * r.spdTol; y = r.alt + [-1 -1 1 1 -1] * r.altTol;
  h = plot(ax, x, y, LS.(s), 'Color', SC.(s), 'LineWidth', 1.5);
  if isempty(hS.(s)), hS.(s) = h; end
  if isfinite(r.spdMean), plot(ax, r.spdMean, r.altMean, 'd', 'Color', SC.(s), 'MarkerFaceColor', SC.(s), 'MarkerSize', 7, 'HandleVisibility', 'off'); end
end
% 이름: 같은 상자(같은 고도 · 속도 · 허용)는 한 이름표로 묶음 (HTML 과 같음)
K = arrayfun(@(r) sprintf('%.6g|%.6g|%.6g|%.6g', r.spd, r.alt, r.spdTol, r.altTol), P.rows, 'UniformOutput', false);
[~, first] = unique(K, 'first');
for j = sort(first(:))'
  r = P.rows(j); ids = {P.rows(strcmp(K, K{j})).id};
  text(ax, r.spd, r.alt + r.altTol, strjoin(ids, ' · '), 'Color', [0.15 0.15 0.15], 'FontSize', 9, 'VerticalAlignment', 'bottom', 'HorizontalAlignment', 'center', 'Interpreter', 'none');
end
lab = struct('done', sprintf('완료 %d', P.done), 'short', sprintf('부족 %d', P.short), 'none', sprintf('미실시 %d', P.none));
H = hEnv; N = {get(hEnv, 'DisplayName')};
for s = {'done', 'short', 'none'}, if ~isempty(hS.(s{1})), H(end + 1) = hS.(s{1}); N{end + 1} = lab.(s{1}); end, end %#ok<AGROW>
HN = struct('alt_msl', '해발/기압 고도', 'alt_wgs', 'WGS84 고도'); hn = P.hSig; if isfield(HN, hn), hn = HN.(hn); end
xlabel(ax, sprintf('%s [km/h]', upper(P.vSig)), 'Interpreter', 'none'); ylabel(ax, sprintf('%s [m]', hn), 'Interpreter', 'none');
title(ax, sprintf('시험 계획 %d 점: 완료 %d · 부족 %d · 미실시 %d', numel(P.rows), P.done, P.short, P.none));
ftlegend(ax, H, N);
if isstruct(p.D), ftstamp(fig, p.D, '시험 계획 대비 실적 · 비행 범위'); end
fttips(fig);
if ~isempty(p.Png), print(fig, p.Png, '-dpng', '-r150'); end
end

function s = stKey(t)
switch t
  case '완료', s = 'done';
  case '부족', s = 'short';
  otherwise, s = 'none';
end
end

function printTable(P)
fprintf('\n 시험 계획 대비 실적 (fta_plan, HTML plan.js 와 같은 정의) — 고도 %s · 속도 %s\n', P.hSig, P.vSig);
fprintf(' 완료 %d · 부족 %d · 미실시 %d\n', P.done, P.short, P.none);
for e = P.errs, fprintf(' 계획 읽기: %s\n', e{1}); end
fprintf(' %-10s %8s %8s %7s %7s %6s %5s %-8s %8s %8s %8s\n', '시험점', '고도', '속도', '±고도', '±속도', '시간', '방식', '결과', '최장 s', '평균 고도', '평균 속도');
for r = P.rows
  fprintf(' %-10s %8.0f %8.1f %7.0f %7.1f %6.0f %5s %-8s %8.1f %8.0f %8.1f\n', r.id, r.alt, r.spd, r.altTol, r.spdTol, r.dur, ...
    iff(isfinite(r.mode), sprintf('%g', r.mode), '-'), r.status, r.best, r.altMean, r.spdMean);
end
fprintf('\n');
end
