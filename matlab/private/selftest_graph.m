function ST = selftest_graph(ST)
%SELFTEST_GRAPH  fta_selftest 의 한 묶음: 그래프 · 바람 · 이착륙 그림 · 공문서 날짜 (0.94.3 에 fta_selftest.m 에서 나눔).
%   ST = 자체 시험 공용 값 (here · ex · tmp · vis, 예제 D · C · X, 긴 샘플 D5). check · same 은 private/strec.m 에 셈.
here = ST.here; ex = ST.ex; tmp = ST.tmp; vis = ST.vis; %#ok<NASGU>
ST = stsample(ST); D = ST.D; C = ST.C; X = ST.X; %#ok<NASGU>
R = fta_decode(encodeFTA1(fta_readtext(fullfile(ex, 'sample_record.json')), D.grid));      % 파일 없이 받은 같은 예제 (batch 묶음과 같음)
% --- 7) 그래프 ---------------------------------------------------------------
Ft = fta_frame(D, 'to', 1); Fl = fta_frame(D, 'ld', 1);
check('활주로 기준 좌표 = HTML 기록의 지점 (시단 거리·편차 차이 1 m 이하)', double([Ft.check, Fl.check] < 1), [1 1], 0);
same('활주로 기준: 진행 방향 시단', Fl.name, '활주로 03 시단');
[figs, I] = fta_plot(D, 'all', '', 1, 'Visible', vis, 'Png', fullfile(tmp, 'graphs'));
np = numel(dir(fullfile(tmp, 'graphs', '*.png')));
check('그래프 모두 (개요·분산·이착륙마다 성능·측면·바람·시간 그래프·구간 위치도 = 12장) 파일', [numel(I), np], [12 12], 0);
pn = dir(fullfile(tmp, 'graphs', '*.png')); no0 = D.testInfo.no;
nst = 0; for q = 1:numel(figs), sa = findall(figs(q), 'type', 'axes', 'tag', 'ftstamp'); tx = findall(sa, 'type', 'text');
  if numel(sa) == 1 && any(~cellfun(@isempty, strfind(get(tx, 'String'), no0))) && ~isempty(strfind(get(figs(q), 'Name'), no0)), nst = nst + 1; end, end
check('v0.76 식별: 그림 파일 이름 · 창 제목 · 맨 위 머리줄에 시험 번호 (12장)', [sum(strncmp({pn.name}, [no0 '_'], numel(no0) + 1)), nst], [12 12], 0);
% v0.77 공통 시간축: 이착륙마다 모든 시간 그래프 축이 같은 범위 · 같은 눈금 (HTML evtgeom.js 와 같은 표 — tests/unit 도 같은 값)
check('v0.77 눈금 간격 표 (HTML timeStepOf 와 같음): 4 · 9 · 9.1 · 30 · 39.44 · 71.1 · 100 · 400 · 2000 s', arrayfun(@(v) fttick([0 v]), [4 9 9.1 30 39.44 71.1 100 400 2000]), [0.5 1 2 5 5 10 15 60 300], 0);
[~, tk1] = fttick([-11.6 59.5]); [~, tk2] = fttick([-28.86 10.58]);
check('v0.77 눈금 (HTML relTickVals 와 같음): [−11.6 59.5] → −10:10:50, [−28.86 10.58] → −25:5:10', [tk1 tk2], [-10:10:50 -25:5:10], 1e-9);
Xt = fta_evtaxis(D, 'to', 1); Xl = fta_evtaxis(D, 'ld', 1);
same('v0.77 기준: 이륙 = 이륙시작 · 착륙 = 접지', [Xt.label ' / ' Xl.label], '이륙시작 기준 시간 [s] (− 이전 · + 이후) / 접지 기준 시간 [s] (− 이전 · + 이후)');
check('v0.77 기준 시각 = 기록 rollStart.t · touchdown.t, 구간 = HTML 기록 plotRange (1.5 표본 안)', [Xt.t0 - D.takeoffs(1).rollStart.t, Xl.t0 - D.landings(1).touchdown.t, ...
  abs(Xt.xr + Xt.t0 - [D.takeoffs(1).plotRange.t0 D.takeoffs(1).plotRange.t1]) <= 1.5 * D.grid.dt, abs(Xl.xr + Xl.t0 - [D.landings(1).plotRange.t0 D.landings(1).plotRange.t1]) <= 1.5 * D.grid.dt], [0 0 1 1 1 1], 1e-9);
nx = [0 0]; badq = {};
for q = [3 5 6 8 10 11]
  XQ = I{q}.xaxis; A = findobj(figs(q), 'type', 'axes', '-not', 'tag', 'legend', '-not', 'tag', 'ftright');
  for a = A'
    if ~isempty(strfind(get(get(a, 'XLabel'), 'String'), '기준 시간')) || isequal(get(a, 'XTick'), XQ.ticks)
      xl = get(a, 'XLim'); if isequal(get(a, 'XTick'), XQ.ticks) && max(abs(xl - XQ.xr)) < 1e-9, nx(1) = nx(1) + 1; else, nx(2) = nx(2) + 1; badq{end + 1} = sprintf('%d', q); end %#ok<AGROW>
    end
  end
end
if nx(2) > 0, fprintf('    (다른 축: 그림 %s)\n', strjoin(unique(badq), ' ')); end
check('v0.77 이착륙 시간 축 모두 (성능 · 바람 · 시간 그래프) = 같은 범위 · 같은 눈금, 축 24개 (성능 4+4 · 바람 2+2 · 시간 그래프 6+6, 예제에 수직 속도 없음), 다른 것 0', nx, [24 0], 0);
check('0.90.0 이착륙 시간 그래프: 칸 6 (속도 · 높이 · 자세 · 바퀴/브레이크 · 조종방식 · 시단 거리, 예제에 수직 속도 없음 → 칸 없음), 바퀴 떨어짐 3 · 접지 3', [numel(I{6}.panels), numel(I{11}.panels), numel(I{6}.wheels), numel(I{11}.wheels), isequal(I{6}.panels, [1 2 4 5 6 7])], [6 6 3 3 1], 0);
nR = 0; nRx = 0; nE = 0; nEx = 0; nM = 0; nRot = 0; nOv = 0;      % 0.90.0 그래프 읽기: 한 칸 한 단위 · 선 끝 이름 · 가로 이름표
for q = [6 11]
  for b = findobj(figs(q), 'type', 'axes', 'tag', 'ftright')', nR = nR + 1; dn = get(findobj(b, 'type', 'line'), 'DisplayName'); if ischar(dn), dn = {dn}; end, dn = dn(~cellfun(@isempty, dn)); nRx = nRx + any(~strncmp(dn, '중심선 편차(우+)', 10)); end
  for tq = findall(figs(q), 'type', 'text', 'tag', 'ftendlab')'
    if ~isempty(strfind(get(tq, 'UserData'), 'EAS')), nE = nE + 1; p0 = get(tq, 'Position'); xl = get(get(tq, 'Parent'), 'XLim'); nEx = nEx + (p0(1) >= xl(2)); end
  end
  for a = findobj(figs(q), 'type', 'axes')'
    T = findobj(a, 'type', 'text', 'tag', 'ftmark'); B = zeros(0, 4);
    for tq = T', nM = nM + 1; nRot = nRot + (get(tq, 'Rotation') ~= 0); B(end + 1, :) = get(tq, 'Extent'); end %#ok<AGROW>
    for i = 1:size(B, 1), for j = i + 1:size(B, 1)
      ox = min(B(i, 1) + B(i, 3), B(j, 1) + B(j, 3)) - max(B(i, 1), B(j, 1)); oy = min(B(i, 2) + B(i, 4), B(j, 2) + B(j, 4)) - max(B(i, 2), B(j, 2));
      nOv = nOv + (ox > 0.002 * diff(get(a, 'XLim')) && oy > 0.002 * diff(get(a, 'YLim')));
    end, end
  end
end
check('0.90.0 이착륙 시간 그래프: 오른쪽 축은 시단 거리 칸의 중심선 편차만 (2장 = 2), 다른 신호 0', [nR nRx], [2 0], 0);
check('0.90.0 선 끝 이름: 속도 칸 EAS 이름이 두 그림 모두 축 오른쪽 끝 바깥', [nE nEx], [2 2], 0);
check('0.90.0 사건 이름표: 가로(회전 0) · 서로 겹침 0', [nM > 0, nRot, nOv], [1 0 0], 0);
check('v0.77 구간 위치도: 지점 이륙 3 · 착륙 3, 바퀴 점 3 · 3', [I{7}.points, I{12}.points, I{7}.wheelPts, I{12}.wheelPts], [3 3 3 3], 0);
nlc = arrayfun(@(f) ftlegend('clash', f), figs);
if any(nlc), fprintf('    (범례가 가리는 그림: %s)\n', mat2str(find(nlc))); end
check('v0.77 범례: 그래프 12장 모두 범례가 선 · 점 · 이름표를 가리지 않음', sum(nlc), 0, 0);
STq = ftstyle(); ngs = 0; nbad = 0;
for f = figs(:)', for h = findobj(f, 'type', 'line')', dn = get(h, 'DisplayName'); if ischar(dn) && strcmp(dn, 'GS'), ngs = ngs + 1; nbad = nbad + any(abs(get(h, 'Color') - STq.sig.gs) > 1e-6); end, end, end
check('0.77.4 신호 고정 색 = HTML (fta_style.json): GS #c14657 · EAS #7b4703 · RALT #2b890b · 정풍 #005094, 그림 속 GS 선 모두 같은 색', [round(255 * [STq.sig.gs STq.sig.eas STq.sig.radalt STq.sig.head]), ngs > 0, nbad], [193 70 87 123 71 3 43 137 11 0 80 148 1 0], 0);
close(figs);
It = I{3}; Il = I{8};
R1 = It.rotation;
check('이륙: 회전 시점이 이륙시작과 이륙 사이 · 회전 속도 1~10 °/s', ...
  double([R1.i > D.takeoffs(1).rollStart.i, R1.i < D.takeoffs(1).liftoff.i, R1.rate > 1 && R1.rate < 10]), [1 1 1], 0);
check('이륙: 지상활주 거리 = 기록 · 공중 거리 = 기준높이까지 − 지상활주', [It.groundRoll, It.airDist], ...
  [D.takeoffs(1).rollGS, D.takeoffs(1).totalGS - D.takeoffs(1).rollGS], 1e-9);
check('이륙: 평균 가속도 = 이륙 GS / 지상활주 시간 (±10 %)', It.accMean / ((D.takeoffs(1).liftoff.gs - D.takeoffs(1).rollStart.gs) / 3.6 / D.takeoffs(1).rollTime), 1, 0.1);
check('착륙: 접지 강하율 = 기록 · 감속도 평균 > 0', [Il.sinkTd, Il.decMean > 0], [D.landings(1).sink, 1], 1e-9);
check('착륙: 착륙 거리 = 공중 거리 + 착륙 지상활주', Il.landingDist, Il.airDist + D.landings(1).rollGS, 1e-9);
check('착륙: 활공각 편차 RMS 구함', double(isfinite(Il.glideDev.rms)), 1, 0);
check('바람: 지점 3개마다 정풍·측풍 값', [numel(I{5}.wind), all(isfinite([I{10}.wind.head]))], [3 1], 0);
% --- 바람 (FAA AC 25-7D 9.5.2.3): 구간 · 10 m 보정 · 평균 · 돌풍 = HTML 기록 = Python 독립 구현
for ty = {'to', 'ld'}
  Wm = fta_acwind(D, ty{1}, 1);
  if strcmp(ty{1}, 'to'), Wh = D.record.results.takeoffs(1).wind; Wp = X.takeoffs(1).wind; nm = '이륙'; else, Wh = D.record.results.landings(1).wind; Wp = X.landings(1).wind; nm = '착륙'; end
  check(sprintf('AC 25-7D %s 바람 구간(행) = HTML = Python', nm), [Wm.i0, Wm.i1, Wm.i0, Wm.i1], [Wh.i0 + 1, Wh.i1 + 1, Wp.i0 + 1, Wp.i1 + 1], 0);
  check(sprintf('AC 25-7D %s 정풍·측풍 평균·돌풍 = HTML 기록 (±0.001 km/h)', nm), [Wm.headMean, Wm.crossMean, Wm.gust], [Wh.head, Wh.cross, Wh.gust], 1e-3);
  check(sprintf('AC 25-7D %s 정풍·측풍 평균·돌풍 = Python 독립 구현 (±1e-6)', nm), [Wm.headMean, Wm.crossMean, Wm.gust], [Wp.head, Wp.cross, Wp.gust], 1e-6);
end
same('AC 25-7D 구간 이름: 이륙 브레이크 해제 → 50 ft', [fta_acwind(D, 'to', 1).from ' → ' fta_acwind(D, 'to', 1).to], '브레이크 해제 (이륙시작) → 50 ft');
Dg = D; Wt = fta_acwind(D, 'to', 1); N = D.grid.N;               % 돌풍: 측정 열(풍속계 5 m) 측풍 20 km/h + 구간 가운데 4 s 동안 35 km/h
wsp = 20 * ones(N, 1); tm = (Wt.t0 + Wt.t1) / 2; pulse = abs(D.grid.t - tm) < 2 - 1e-9; wsp(pulse) = 35;
Dg.grid.v.wspd = wsp; Dg.grid.v.wdir = mod(Wt.hdg + 90, 360) * ones(N, 1); Dg.grid.unit.wspd = 'km/h'; Dg.grid.unit.wdir = '°';
Dg.grid.keys = [Dg.grid.keys, {'wspd', 'wdir'}]; Dg.cfg.windH = 5; kk = 2 ^ (1 / 7);
Wg = fta_acwind(Dg, 'to', 1); np = sum(pulse(Wg.i0:Wg.i1));
check('돌풍 시험: 측정 열 우선 · 평균 = (20 + 15·n·dt/T)·(10/5)^(1/7) · 돌풍 = 35·(10/5)^(1/7)', [double(strcmp(Wg.crossSrc, 'meas')), Wg.crossMean, Wg.gust], ...
  [1, (20 + 15 * np * D.grid.dt / (Wg.t1 - Wg.t0)) * kk, 35 * kk], 1e-6);
Dg.cfg.gustSec = 5; Wg5 = fta_acwind(Dg, 'to', 1);
check('돌풍 시험: 5 s 이동평균이면 (35·4 + 20)/5 × k', Wg5.gust, (35 * 4 + 20) / 5 * kk, 0.2);
same('창: 측풍 판정 항목을 새 이름(AC 25-7D)으로도 찾음', iff(any(strncmp({D.verdict.item}, '최대 측풍', numel('최대 측풍'))), 'ok', 'none'), 'ok');
Id = fta_draw_graph(figure('Visible', vis), {D, R}, 'dispersion'); close(gcf);
check('접지점 분산: 비행 2개 → 접지 2점', Id.n, 2, 0);
Bx = ftbox(struct('gsAim', 300, 'tdBoxAlong', 150, 'tdBoxCross', 10), [400 460 300], [5 0 -11]); B0 = ftbox(struct('gsAim', 300, 'tdBoxAlong', 0, 'tdBoxCross', 10), 300, 0);
check('v0.82.4 접지 목표 상자 ftbox (= HTML tdBoxOn): 안 · 밖 · 밖, 크기 0 → 상자 없음', [double(Bx.on), double(Bx.inside), double(B0.on), numel(B0.inside)], [1 1 0 0 0 0], 0);
D0 = D; D0.cfg.tdBoxAlong = 0; I0 = fta_draw_graph(figure('Visible', vis), {D0}, 'dispersion'); n0 = numel(findall(gcf, 'Type', 'patch')); close(gcf);
check('v0.82.4 상자 크기 0 → 분산 그림 상자 없음 · 안 비율 없음 (HTML 과 같음)', [n0, double(isnan(I0.inside))], [0 1], 0);
app = fta_app(D, 'Visible', vis); app.select(2); app.graph('perf'); st = app.state();
same('창: [그래프] 탭 · 착륙 성능 해석', [st.tab ' ' st.graph.kind], 'graph perf');
check('창: 그래프 탭 값 = fta_plot 값 (착륙 거리)', st.graph.landingDist, Il.landingDist, 1e-9);
app.graph('side'); st = app.state();
check('창: 측면 프로필로 바꿔도 오류 없음 (활주로 길이)', st.graph.len, Fl.len, 1e-9);
close(app.fig);

% --- v0.50: 이착륙 그림 구간 (EOR ± 216 m) · 높이 RALT · AGL · 바람 m/s · ÷10 선 · 제한 빨간 선 (HTML 과 같음)
fv = figure('Visible', vis);
Is = fta_draw_graph(fv, D, 'side', 'to', 1);
same('v0.63 이륙 그림 구간: 자동이륙 시작 → 반대쪽 EOR + 216 m', [Is.range.from ' → ' Is.range.to], '자동이륙 시작 → 반대쪽 EOR + 216 m');
mm = fta_si(D.grid, 'mode'); ato = cfgv(D.cfg, 'atoMode', NaN);
check('v0.63 이륙 그림 시작 = 자동이륙 방식이 처음 켜진 점 (앞 점은 다른 방식)', double(mm(Is.range.i0) == ato && mm(Is.range.i0 - 1) ~= ato), 1, 0);
check('v0.64 평면 경로 중심선 편차 축 ± 40 m 고정 · 활주로 폭 = 설정 rwyWidth (활주로에 폭 없음)', [Is.planY Is.width], [-40 40 cfgv(D.cfg, 'rwyWidth')], 0);
Dw = D; rw = Dw.cfg.runways; if iscell(rw), for q = 1:numel(rw), rw{q}.width = '30'; end, else, for q = 1:numel(rw), rw(q).width = '30'; end, end, Dw.cfg.runways = rw;
fw = figure('Visible', vis); Iw = fta_draw_graph(fw, Dw, 'side', 'to', 1); close(fw);
check('v0.64 활주로마다 폭 30 m → 그림 활주로 폭 30 m', Iw.width, 30, 0);
check('v0.65 이륙 그림 구간 = HTML 분석 기록 plotRange (이름 · 시각 대조 통과)', double(isequal(Is.rangeMatch, true)), 1, 0);
Do = D; Do.takeoffs = rmfield(Do.takeoffs, 'plotRange'); fo = figure('Visible', vis); Io = fta_draw_graph(fo, Do, 'side', 'to', 1); close(fo);
check('v0.65 옛 기록 (plotRange 없음) → 대조 안 함 (빈 값)', double(isempty(Io.rangeMatch)), 1, 0);
Do = D; Do.takeoffs(1).plotRange.t1 = Do.takeoffs(1).plotRange.t1 + 5; fo = figure('Visible', vis); lastwarn('');
Io = fta_draw_graph(fo, Do, 'side', 'to', 1); close(fo); [~, wid] = lastwarn();
check('v0.65 HTML 구간과 5 s 다르면 경고 (fta:plotRange) · rangeMatch = false', double(isequal(Io.rangeMatch, false) && strcmp(wid, 'fta:plotRange')), 1, 0);
check('v0.50 이륙 끝 = 활주로 길이 + 216 m 를 처음 넘는 점', double(Is.range.x1 >= Is.len + 216 && Is.range.x1 < Is.len + 216 + 5), 1, 0);
check('v0.50 AGL 기준 고도: 자료 추정 ≈ 175 m (HTML 174.91)', Is.agl.elev, 174.91, 0.05);
Da = D; Da.takeoffs(1).agl = struct('elev', 170.5, 'src', '활주로 설정'); Aa = fta_agl(Da, 'to', 1);
check('v0.50 AGL: 기록의 활주로 중앙 고도 170.5 m → AGL = WGS84 − 170.5', max(abs(Aa.h - (fta_si(D.grid, 'alt_wgs') - 170.5))), 0, 1e-9);
% 0.85.0 (§35 안 D): 그림 기준선 · 높이 기준 = HTML sideSpecOn (기록 side 와 대조)
check('0.85.0 이륙 그림 기준선 = 활주로 길이 + 216 m · 높이 기준선 15 m · RALT 있으면 AGL 추정 경고 없음', [Is.side.refX - Is.len, Is.side.h15, double(Is.side.warn)], [216 15 0], 1e-9);
check('0.85.0 옛 기록 (side 없음) → 대조 안 함 (빈 값)', double(isempty(Is.sideMatch)), 1, 0);
Ds = D; Ds.takeoffs(1).side = struct('refX', Is.side.refX, 'h15', 15, 'warn', false); fo = figure('Visible', vis); Id = fta_draw_graph(fo, Ds, 'side', 'to', 1); close(fo);
check('0.85.0 기록 side 와 같으면 sideMatch = true', double(isequal(Id.sideMatch, true)), 1, 0);
Ds.takeoffs(1).side.refX = Is.side.refX + 30; fo = figure('Visible', vis); lastwarn(''); Id = fta_draw_graph(fo, Ds, 'side', 'to', 1); close(fo); [~, wid] = lastwarn();
check('0.85.0 기준선이 HTML 과 30 m 다르면 경고 (fta:side) · sideMatch = false', double(isequal(Id.sideMatch, false) && strcmp(wid, 'fta:side')), 1, 0);
Dn = D; Dn.grid.v = rmfield(Dn.grid.v, 'radalt'); fo = figure('Visible', vis); In = fta_draw_graph(fo, Dn, 'side', 'to', 1); close(fo);
check('0.85.0 RALT 없고 AGL 자료 추정 → 경고 (그림 제목 ⚠ · side.warn)', double(In.side.warn && strncmp(In.side.note, '⚠ AGL 자료 추정', 6)), 1, 0);
% 0.85.1 (HTML 과 같은 규칙): 계류장 브레이크 풀림이 이륙시작으로 남은 예전 기록 — 방향 · 그림 시작 · AGL 추정 구간은 활주로 위 기준
rg = D.cfg.runways; if iscell(rg), rg = rg{1}; else, rg = rg(1); end
la1 = fnumT(rg.lat1); lo1 = fnumT(rg.lon1); ky = 111320; kx = ky * cosd(la1);
uE = (fnumT(rg.lon2) - lo1) * kx; uN = (fnumT(rg.lat2) - la1) * ky; Ln = hypot(uE, uN); uE = uE / Ln; uN = uN / Ln;
sA = 0.9 * Ln; xA = 1500;                          % 계류장: 시단에서 90 % 지점 옆 1.5 km (이륙 위치보다 앞쪽 → 예전 계산은 방향이 뒤집힘)
Dx = D; R0 = D.takeoffs(1).rollStart.i; ix = (1:10)';
Dx.grid.v.lat(ix) = la1 + (sA * uN - xA * uE) / ky; Dx.grid.v.lon(ix) = lo1 + (sA * uE + xA * uN) / kx;
Dx.grid.v.alt_wgs(1:R0 - 1) = Dx.grid.v.alt_wgs(1:R0 - 1) + 8;       % 유도로 · 계류장이 활주로보다 8 m 높음
Dx.takeoffs(1).rollStart.i = 3; Dx.takeoffs(1).agl = [];             % 예전 기록: 이륙시작 = 계류장 브레이크 풀림 · AGL 기준 고도 없음 (MATLAB 이 추정)
F0 = fta_frame(D, 'to', 1); Fx = fta_frame(Dx, 'to', 1);
same('0.85.1 이륙시작이 계류장이어도 이륙 방향 · 기준 시단 그대로 (이륙 직전 10 s 움직임)', Fx.name, F0.name);
[a2, mv] = fg_rollOnRwy(Dx, Dx.takeoffs(1), Fx, 3); wR = cfgv(D.cfg, 'rwyWidth');
check('0.85.1 계류장 시작 → GS 기준 이륙시작 (활주로 위 · 이륙 전)', double(mv && abs(Fx.cross(a2)) <= wR / 2 + 30 && a2 < Dx.takeoffs(1).liftoff.i && a2 > 10), 1, 0);
[a3, mv3] = fg_rollOnRwy(D, D.takeoffs(1), F0, R0);
check('0.85.1 활주로 위 이륙시작은 그대로', [a3 double(mv3)], [R0 0], 0);
Ax = fta_agl(Dx, 'to', 1);
check('0.85.1 AGL 기준 고도 추정에 계류장 · 유도로(+8 m)가 섞이지 않음 (≈ 175 m)', Ax.elev, 174.91, 0.3);
Is = fta_draw_graph(fv, D, 'side', 'ld', 1);
same('v0.50 착륙 그림 구간: 진입 EOR − 216 m 부터', Is.range.from, '진입 EOR − 216 m');
% v0.67 (검토 F3): 판정 활주로 없이 HTML 이 추정 활주로로 그린 착륙 — 기록 plotRange.runway 로 MATLAB 도 같은 활주로로 그림 · 바람은 활주 방향
Dr = D; Dr.landings(1).runway = []; rg = Dr.cfg.runways; if iscell(rg), rg = rg{1}; else, rg = rg(1); end
Dr.landings(1).plotRange.runway = struct('label', '03/21 (추정)', 'lat1', fnumT(rg.lat1), 'lon1', fnumT(rg.lon1), 'lat2', fnumT(rg.lat2), 'lon2', fnumT(rg.lon2), 'n1', '03', 'n2', '21', 'width', [], 'est', true);
Dr.cfg.runways = {};
Fj = fta_frame(Dr, 'ld', 1); Fd = fta_frame(Dr, 'ld', 1, 'draw'); fo = figure('Visible', vis); Ir = fta_draw_graph(fo, Dr, 'side', 'ld', 1); close(fo);
check('v0.67 F3: 판정 활주로 없음 → 판정 좌표는 활주로 없음 · 그림 좌표는 기록의 추정 활주로 (길이 = 원래 활주로)', [isnan(Fj.len), Fd.disp, Fd.est, Fd.len], [1 1 1 Fl.len], 1e-6);
check('v0.67 F3: 추정 활주로로 그린 착륙 구간 = 원래 구간 · HTML plotRange 대조 통과 (경고 없음)', [Ir.range.i0 Ir.range.i1 double(isequal(Ir.rangeMatch, true))], [Is.range.i0 Is.range.i1 1], 0);
Wr = fta_acwind(Dr, 'ld', 1);
check('v0.67 F1 · F3: 바람 기준 방위는 그림용 활주로가 아니라 활주 방향 (= fta_frame 판정 좌표)', Wr.hdg, Fj.hdg, 1e-9);
check('v0.65 착륙 그림 구간 = HTML 분석 기록 plotRange', double(isequal(Is.rangeMatch, true)), 1, 0);
check('v0.50 착륙 시작 진행 거리 −216 m 근처', double(Is.range.x0 >= -216 && Is.range.x0 < -211), 1, 0);
Dw = D; Dw.cfg.wlHead = 15; Dw.cfg.wlTail = 5; Dw.cfg.wlCross = 8;
Iw = fta_draw_graph(fv, Dw, 'wind', 'ld', 1);
check('0.86.0 바람 제한 빨간 선: 예전 기록(cfgVer 6) 설정 −8 −5 8 15 m/s → km/h (× 3.6) → 0.92.2 그림 m/s', Iw.limits, [-8 -5 8 15], 1e-9);
Dw8 = Dw; Dw8.cfg.cfgVer = 8; fw8 = figure('Visible', vis); Iw8 = fta_draw_graph(fw8, Dw8, 'wind', 'ld', 1);
check('0.86.1 바람 제한 빨간 선: 새 기록(cfgVer 8) 설정 −8 −5 8 15 km/h → 0.92.2 그림 m/s (÷ 3.6)', Iw8.limits, [-8 -5 8 15] / 3.6, 1e-9);
Ar = findall(fw8, 'Tag', 'ftright'); Am = findall(fw8, 'Tag', 'ftminor1s'); xm = cellfun(@(h) mean(get(h, 'XData')), num2cell(Am));
check('0.92.2 바람 그림: 오른쪽 눈금 축 2개 (음수 눈금 없음) · 보조선 = 정수 초 자리 (1 s 간격)', [numel(Ar), double(all(cellfun(@(t) all(t >= 0), get(Ar, 'YTick')))), double(numel(xm) > 10), double(all(abs(xm - round(xm)) < 1e-9))], [2 1 1 1], 0);
close(fw8);
Pc = findall(fv, 'Tag', 'ftcrit'); yc = cell2mat(arrayfun(@(h) [min(get(h, 'YData')) max(get(h, 'YData'))], Pc(:), 'UniformOutput', false));
check('v0.80.2 바람 기준 띠 4개 · 각각 제한선에서 바깥쪽 (|안쪽 끝| = 제한, 0.92.2 그림 m/s)', [numel(Pc), sort(min(abs(yc), [], 2))'], [4 5 8 8 15], 1e-9);
check('v0.81 공문서 날짜 표기 (= HTML ofcDate): 2026. 12. 4. · 24시각제 · 날짜 아닌 글 그대로', double([strcmp(ftdate('2026-12-04'), '2026. 12. 4.'), strcmp(ftdate(datenum(2026, 1, 5, 9, 5, 0), true), '2026. 1. 5. 09:05'), strcmp(ftdate('2026-12-04T13:07', true), '2026. 12. 4. 13:07'), strcmp(ftdate('12월 첫 주'), '12월 첫 주')]), [1 1 1 1], 0);
check('v0.66 착륙 바람 그림 구간 = 경로 · 높이 그림 구간 (진입 EOR − 216 m → 끝) · HTML plotRange 대조 통과', [Iw.range.i0 Iw.range.i1 double(isequal(Iw.rangeMatch, true))], [Is.range.i0 Is.range.i1 1], 0);
check('v0.66 착륙 바람 그림 가로 범위 = 그 구간 (접지 기준 s)', Iw.xrange, D.grid.t([Is.range.i0 Is.range.i1])' - D.grid.t(D.landings(1).touchdown.i), 1e-9);
fw = figure('Visible', vis); Iwt = fta_draw_graph(fw, D, 'wind', 'to', 1); Ist = fta_draw_graph(figure('Visible', vis), D, 'side', 'to', 1); close all;
check('v0.66 이륙 바람 그림 구간 = 자동이륙 시작 → 반대쪽 EOR + 216 m (경로 그림과 같음)', [Iwt.range.i0 Iwt.range.i1 double(isequal(Iwt.rangeMatch, true))], [Ist.range.i0 Ist.range.i1 1], 0);
fv = figure('Visible', vis);
same('0.92.2 착륙 바람 오른쪽 축: 위 칸 대기속도 km/h · 아래 칸 RALT m (예전 ÷ 10 없음)', strjoin({Iw.legend{1}{end}, Iw.legend{2}{end}, Iw.right{1}.name, Iw.right{2}.name}, '|'), ...
  '대기속도 (EAS, km/h, 오른쪽 축)|RALT (m, 오른쪽 축)|대기속도 (EAS, km/h, 오른쪽 축)|RALT (m, 오른쪽 축)');
Iw = fta_draw_graph(fv, D, 'wind', 'to', 1);
check('v0.50 이륙 바람: RALT 없음 (두 칸 오른쪽 축 = 대기속도) · 제한 0 이면 선 없음', [any(strcmp([Iw.legend{:}], 'RALT (m, 오른쪽 축)')), numel(Iw.limits), double(strcmp(Iw.right{2}.name, Iw.right{1}.name))], [0 0 1], 0);
close(fv);
end
