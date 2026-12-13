function fig = fta_plot_perf(P, varargin)
%FTA_PLOT_PERF  비행 성능 표 출력 + 그래프 창 (v0.75, HTML 도구 탭 '비행 성능' 과 같은 표 · 그래프).
%
%   P = fta_perf(D); fta_plot_perf(P)
%   fta_plot_perf(P, 'Png', 'perf.png', 'Visible', 'off', 'Quiet', true)
%
%   그래프 4개: 비항속거리 – TAS (순항 구간) · 기압고도 – 상승률 (고도 칸 표준일 · 테이프라인 · 중량 환산 · 직선 맞춤 · 실용 상승한도)
%              · 회전수 – 스로틀 (보정 · 측정) · 토크 – 스로틀 (보정 · 측정)
%   표 (명령 창): 대기 상태 · 순항 · 상승 칸 · 상승한도 · 하강 · 엔진. 'Quiet', true 면 표를 쓰지 않음
p = struct('Png', '', 'Visible', 'on', 'Quiet', false, 'D', []);      % 'D', D 를 주면 맨 위에 시험 번호 · 일자 · 기체 (v0.76)
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
if isempty(P), error('fta:noperf', '비행 성능 결과가 없습니다 (고도 열 필요).'); end
if ~p.Quiet, printTables(P); end
C1 = [0.039 0.392 0.839]; C2 = [0.537 0.267 0.671]; C3 = [0.118 0.557 0.243]; C4 = [0.843 0 0.082];   % HTML 선 색 1 · 3 · 2 · 4
nm = '비행 성능'; if isstruct(p.D) && isfield(p.D, 'testInfo') && isfield(p.D.testInfo, 'no'), nm = [p.D.testInfo.no ' · ' nm]; end
fig = figure('Name', nm, 'NumberTitle', 'off', 'Color', 'w', 'Visible', p.Visible, 'Position', [80 80 1100 800]);
set(fig, 'DefaultAxesFontSize', 10, 'DefaultLineLineWidth', 1.6);      % v0.76: 글자 · 선 키움

ax = subplot(2, 2, 1); hold(ax, 'on'); grid(ax, 'on');
cr = P.cruise;
if ~isempty(cr), plot(ax, [cr.tas], [cr.srAir], 'o', 'Color', C1, 'MarkerFaceColor', C1, 'MarkerSize', 8, 'DisplayName', '순항 구간'); end
xlabel(ax, 'TAS [km/h]'); ylabel(ax, '비항속거리 [km/kg]'); title(ax, sprintf('순항 %d 구간', numel(cr)));

ax = subplot(2, 2, 2); hold(ax, 'on'); grid(ax, 'on');
B = P.climb.bins; F = P.climb.ceiling;
if ~isempty(B)
  plot(ax, [B.rocStd], [B.h], 'o', 'Color', C1, 'MarkerFaceColor', C1, 'DisplayName', '고도 칸 표준일');
  plot(ax, [B.rocTape], [B.h], 'd', 'Color', C2, 'DisplayName', '테이프라인');
  if isstruct(F) && F.weightCorrected, plot(ax, [B.rocW], [B.h], 's', 'Color', C3, 'DisplayName', '중량 환산 (맞춤에 씀)'); end
  if isstruct(F)
    top = F.absolute; if ~isfinite(top), top = F.hTop; end
    plot(ax, [F.intercept, F.intercept + F.slope * top], [0 top], '--', 'Color', C3, 'LineWidth', 1, 'DisplayName', '직선 맞춤');
    if isfinite(F.service)
      plot(ax, 0.508, F.service, 'x', 'Color', C4, 'MarkerSize', 10, 'LineWidth', 2, 'DisplayName', '실용 상승한도');
      text(ax, 0.508, F.service, sprintf('  %.0f m', F.service));
    end
  end
end
xlabel(ax, '상승률 [m/s]'); ylabel(ax, '기압고도 [m]'); title(ax, '상승 성능');

E = P.engine;
labs = {'회전수', '토크'}; f = {'rpm', 'trq'};
for s = 1:2
  ax = subplot(2, 2, 2 + s); hold(ax, 'on'); grid(ax, 'on');
  if ~isempty(E)
    plot(ax, [E.thr], [E.([f{s} 'C'])], '-o', 'Color', C1, 'LineWidth', 1.5, 'MarkerFaceColor', C1, 'DisplayName', ['보정 ' labs{s}]);
    plot(ax, [E.thr], [E.(f{s})], 'o', 'Color', C2, 'MarkerSize', 8, 'DisplayName', labs{s});
  end
  xlabel(ax, '스로틀'); ylabel(ax, labs{s}); title(ax, ['엔진 추세: ' labs{s}]);
end
for a = findobj(fig, 'type', 'axes', '-not', 'tag', 'legend')', P0 = get(a, 'Position'); set(a, 'Position', P0 .* [1 0.96 1 0.96]); end
for a = findobj(fig, 'type', 'axes', '-not', 'tag', 'legend')', lgAll(a); end      % 범례는 축 자리를 정한 뒤 (v0.78)
if isstruct(p.D), ftstamp(fig, p.D, '비행 성능 (순항 · 상승 · 엔진)'); end
fttips(fig);
if ~isempty(p.Png), print(fig, p.Png, '-dpng', '-r150'); end
end

% ---------------------------------------------------------------------------
function printTables(P)
a = P.atmosphere;
fprintf('\n 비행 성능 (fta_perf, HTML perf.js 와 같은 정의 — 고도 = 기압고도로 봄)\n');
if a.oat
  fprintf(' 대기: 공중 표준대기 온도 차 평균 %.1f °C (%.1f ~ %.1f) · 최고 밀도고도 %.0f m\n', a.isaDevMean, a.isaDevMin, a.isaDevMax, a.densAltMax);
else
  fprintf(' 대기: 외기온도 열 없음 — 표준대기 온도로 봄\n');
end
fprintf(' TAS: %s · 상승률: %s\n', iff(isempty(P.tasSource), '없음', P.tasSource), P.rocSource);
fprintf('\n 순항 %d 구간\n %-19s %7s %8s %8s %8s %9s %9s %9s %8s %9s\n', numel(P.cruise), '시각 [s]', '시간', '고도', 'TAS', 'kg/h', '비항속', '남은 연료', '항속 h', '항속 km', '중량');
for c = P.cruise
  fprintf(' %9.1f~%-9.1f %7.0f %8.0f %8.1f %8.1f %9.3f %9.1f %9.2f %8.0f %9.0f\n', c.t0, c.t1, c.dur, c.hp, c.tas, c.kgh, c.srAir, c.fuel, c.endur, c.range, c.w);
end
fprintf('\n 상승 칸 %d (상승 구간 %d)\n %-13s %6s %8s %10s %9s %9s\n', numel(P.climb.bins), numel(P.climb.segments), '고도 칸 [m]', '시간', '평균 고도', '테이프라인', '표준일', '중량 환산');
for b = P.climb.bins
  fprintf(' %5.0f~%-7.0f %6.0f %8.0f %10.2f %9.2f %9.2f\n', b.lo, b.hi, b.sec, b.h, b.rocTape, b.rocStd, b.rocW);
end
F = P.climb.ceiling;
if isstruct(F)
  fprintf(' 상승률 = %.3f %+.3f × 고도(km)%s → 실용 상승한도 %.0f m · 절대 상승한도 %.0f m%s\n', F.intercept, F.slope * 1000, ...
    iff(F.weightCorrected, ' (중량 환산)', ''), F.service, F.absolute, iff(F.extrapolated, sprintf(' — 자료 고도(%.0f m) 위로 외삽, 참고값', F.hTop), ''));
else
  fprintf(' 상승한도: 고도 칸이 3개 넘어야 맞춤\n');
end
fprintf('\n 하강 %d 구간\n', numel(P.descent));
for d = P.descent, fprintf(' %9.1f~%-9.1f %6.0f s  %6.0f → %6.0f m  강하율 %.2f m/s · 활공비 %.1f\n', d.t0, d.t1, d.dur, d.h0, d.h1, d.rate, d.glide); end
fprintf('\n 엔진 추세 %d 칸\n %8s %7s %8s %10s %10s %10s %10s\n', numel(P.engine), '스로틀', '시간', '고도', '회전수', '보정 회전수', '토크', '보정 토크');
for e = P.engine, fprintf(' %8.1f %7.0f %8.0f %10.0f %10.0f %10.1f %10.1f\n', e.thr, e.sec, e.hp, e.rpm, e.rpmC, e.trq, e.trqC); end
fprintf('\n');
end

function lgAll(ax)      % v0.78: 이름(DisplayName) 있는 선 모두 · 자료를 가리지 않는 자리 (ftlegend)
H = findobj(ax, 'Type', 'line'); N = get(H, 'DisplayName'); if ~iscell(N), N = {N}; end
k = ~cellfun(@isempty, N); H = flipud(H(k)); N = flipud(N(k)); ftlegend(ax, H, N);
end
