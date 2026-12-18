function ST = selftest_calc(ST)
%SELFTEST_CALC  fta_selftest 의 한 묶음: 연료 · 비행 성능 · GNSS (0.94.3 에 fta_selftest.m 에서 나눔).
%   ST = 자체 시험 공용 값 (here · ex · tmp · vis, 예제 D · C · X, 긴 샘플 D5). check · same 은 private/strec.m 에 셈.
here = ST.here; ex = ST.ex; tmp = ST.tmp; vis = ST.vis; %#ok<NASGU>
% --- v0.74: 연료 소모 (fta_fuel) — HTML fuel.js 가 만든 예제 (tests/make_fuel.js) 와 같은 값
Df = fta_read(fullfile(here, 'examples', 'fuel_record.json'), fullfile(here, 'examples', 'fuel_grid.csv'));
Ff = fta_fuel(Df);
same('v0.74 연료: 비행 전체 근거 = 이착륙에 이어진 자동이륙 · 자동착륙 구간', Ff.window.basis, 'mode');
check('v0.74 연료: 시작 = 이륙에 이어진 자동이륙 구간 (지상 점검 100~104 s 는 안 씀) · 끝 = 착륙에 이어진 자동착륙 구간 다음 칸', [Ff.window.t0 Ff.window.t1], [30250.5 32160.5], 1e-9);
Df2 = Df; Df2.takeoffs = Df.takeoffs([]); Df2.landings = Df.landings([]);
[okF, Tf] = fta_compare(Df2, struct('takeoffs', struct([]), 'landings', struct([]), 'fuel', Ff), 'Quiet', true);
if istable_(Tf), nT = height(Tf); else, nT = numel(Tf); end
if ~okF, cmpbad(Tf); end
check('v0.74 연료 ↔ HTML 기록 results.fuel: 밀도 · 구간 · 비행 전체 · 체계모드 4줄 29 항목 모두 허용 범위 안', [okF nT], [1 29], 0);
check('v0.74 연료: 비행 전체 kg/h · 소모 kg · 연료량 감소 = HTML (CSV 4자리 안)', [Ff.rows(1).kgh Ff.rows(1).kg Ff.rows(1).gauge], [234.2794 123.6149 125.1442], 2e-4);
check('v0.74 연료: 연료량으로 본 15 °C 밀도 = HTML 809.7117', Ff.rho15Gauge, 809.7117, 1e-3);
mf = contract_missing(Df.record, fta_readtext(fullfile(here, 'fta_contract.json')));
if ~isempty(mf), fprintf('    기록 window 필드: %s\n', strjoin(fieldnames(Df.record.results.fuel.window)', ', ')); end
same('v0.74 연료: 기록 약속 results.fuel 빠짐 없음 (window.end → xEnd 이름 바뀜 처리)', strjoin(mf(strncmp(mf, 'results.fuel', 12)), ','), '');
Rx = Df.record; w = Rx.results.fuel.window; w.x_end = w.xEnd; w = rmfield(w, 'xEnd'); Rx.results.fuel.window = w;      % 0.94.12: MATLAB 판마다 예약어 end 를 다른 이름으로 바꿀 수 있음
mx = contract_missing(Rx, fta_readtext(fullfile(here, 'fta_contract.json')));
same('0.94.12 예약어 이름 (end → xEnd · x_end 어느 꼴이든): 찾는 이름 · 기록 약속 빠짐 없음', [kwfield(struct('xEnd', 1), 'end') '|' kwfield(w, 'end') '|' kwfield(struct('a', 1), 'a') '|' strjoin(mx(strncmp(mx, 'results.fuel', 12)), ',')], 'xEnd|x_end|a|');
F8 = fta_fuel(Df, 'Rho15', 820);
check('v0.74 연료: Rho15 820 → 소모량이 ρ820/ρ800 (25 °C 근처) 만큼 늘어남 (2.4~2.6 %)', [F8.rho15, F8.rows(1).kg / Ff.rows(1).kg > 1.024 && F8.rows(1).kg / Ff.rows(1).kg < 1.026], [820 1], 1e-12);
% 손계산: 360 L/h · 35 °C 한 시간 → 360 × ρ(35) / 1000, ρ(35) = 800·exp(−a·20·(1 + 0.8·a·20)), a = 594.5418/800²
Gh = struct('t', (0:3600)', 'N', 3601, 'dt', 1, 'hz', 1, 'v', struct('ff', 360 * ones(3601, 1), 'fuel_t', 35 * ones(3601, 1), 'sysmode', ones(3601, 1)), 'unit', struct('ff', 'L/h'));
Dh = struct('grid', Gh, 'cfg', struct('fuelRho15', 800), 'takeoffs', struct([]), 'landings', struct([]), 'record', struct());
Fh = fta_fuel(Dh); ah = 594.5418 / 800^2; rh = 800 * exp(-ah * 20 * (1 + 0.8 * ah * 20));
check('v0.74 연료 손계산: 360 L/h · 35 °C 한 시간 = 360 × ρ(35)/1000 kg (체계모드 한 줄, 비행 전체 없음)', [numel(Ff.rows) > 1, numel(Fh.rows), Fh.rows(1).kgh, Fh.rows(1).kg, Fh.rows(1).rho], [1, 1, 360 * rh / 1000, 360 * rh / 1000, rh], 1e-9);
qg = 100 - (0:10)'; qg(10:11) = NaN;
check('0.89.1 연료량 끝 칸 빈 칸 (HTML fuelGaugeAtOn 과 같음): t 10 → 값 있는 마지막 8 s · t 20 → NaN · t 5 → 창 3 s 중앙값', [gaugeat(qg, (0:10)', 1, 5, 10), gaugeat(qg, (0:10)', 1, 5, 20), gaugeat(qg, (0:10)', 1, 5, 5)], [92 NaN 95], 1e-12);
Dn = Dh; Dn.grid.v = rmfield(Dn.grid.v, 'ff');
check('v0.74 연료: 유량 열 없음 → []', isempty(fta_fuel(Dn)), 1, 0);
ffg = fta_plot_fuel(Ff, 'Visible', vis, 'Quiet', true, 'Png', fullfile(tmp, 'fuel.png'));
check('v0.88 체계모드별 연료 그림: 2칸 (평균 kg/h · 소모 kg) · 그림 파일', [numel(findobj(ffg, 'type', 'axes', '-not', 'tag', 'legend')), exist(fullfile(tmp, 'fuel.png'), 'file') > 0], [2 1], 0);
txtF = evalc('close(fta_plot_fuel(Ff, ''Visible'', ''off''));'); close(ffg);
iM = find(strcmp({Ff.rows.kind}, 'mode'), 1);
check('v0.88 체계모드별 연료 표: 평균 kg/h 열 · 체계모드 줄의 평균 kg/h 값', [~isempty(strfind(txtF, '평균 kg/h')), ~isempty(strfind(txtF, sprintf('%.1f', Ff.rows(iM).kgh))), ~isempty(strfind(txtF, '체계모드 합계'))], [1 1 1], 0);

% --- v0.75: 비행 성능 (fta_perf) — HTML perf.js 가 만든 예제 (tests/make_perf.js) 와 같은 값
Dp = fta_read(fullfile(here, 'examples', 'perf_record.json'), fullfile(here, 'examples', 'perf_grid.csv'));
Pp = fta_perf(Dp);
[okP, Tp] = fta_compare(Dp, struct('takeoffs', struct([]), 'landings', struct([]), 'perf', Pp), 'Quiet', true);
if istable_(Tp), nP = height(Tp); else, nP = numel(Tp); end
check('v0.75 비행 성능 ↔ HTML 기록 results.perf: 대기 · 순항 2 · 상승 · 칸 14 · 상승한도 · 하강 · 엔진 4, 85 항목 모두 허용 범위 안', [okP nP], [1 85], 0);
check('v0.75 비행 성능: 상승한도 (중량 환산) · 최대 비항속 TAS · 공중 표준대기 온도 차 = HTML (기록 4자리 안)', ...
  [Pp.climb.ceiling.service Pp.climb.ceiling.absolute Pp.climb.ceiling.weightCorrected Pp.bestCruise Pp.atmosphere.isaDevMean], [2255.1154 2490.9042 1 200 8.074], 2e-4);
same('v0.75 비행 성능: TAS · 상승률 근거', [Pp.tasSource ' / ' Pp.rocSource], 'EAS ÷ √σ / 기압고도 미분 (±1 s)');
mp = contract_missing(Dp.record, fta_readtext(fullfile(here, 'fta_contract.json')));
same('v0.75 비행 성능: 기록 약속 results.perf 빠짐 없음', strjoin(mp(strncmp(mp, 'results.perf', 12)), ','), '');
% 손계산 (HTML 단위 시험과 같은 비행): 상승 dh/dt = 5 − 0.002h (0 ~ 1200 s) → 순항 TAS 180 · 36 kg/h 대신 유량 없음 → 하강 −3 m/s
tq = (0:2700)'; h1 = 2500 * (1 - exp(-2.4));
hq = (tq <= 1200) .* 2500 .* (1 - exp(-0.002 * tq)) + (tq > 1200 & tq < 2400) * h1 + (tq >= 2400) .* (h1 - 3 * (tq - 2400));
vq = (tq <= 1200) .* (5 - 0.002 * hq) + (tq >= 2400) * -3;
Tq = 288.15 - 0.0065 * hq; dq = (1 - 2.25577e-5 * hq) .^ 5.25588;
Vq = struct('alt_msl', hq, 'vs', vq, 'tas', 150 * (tq <= 1200) + 180 * (tq > 1200 & tq < 2400) + 160 * (tq >= 2400), 'thr', 90 * (tq <= 1200) + 60 * (tq > 1200 & tq < 2400) + 20 * (tq >= 2400), ...
  'rpm', 2000 * sqrt(Tq / 288.15), 'trq', 100 * dq);
Dq = struct('grid', struct('t', tq, 'N', 2701, 'dt', 1, 'hz', 1, 'v', Vq, 'unit', struct()), 'cfg', struct(), 'takeoffs', struct([]), 'landings', struct([]), 'record', struct());
Pq = fta_perf(Dq);
check('v0.75 비행 성능 손계산: 상승률 = 5 − 0.002h → 실용 상승한도 (5 − 0.508)/0.002 = 2246 m · 절대 2500 m · 외삽', ...
  [Pq.climb.ceiling.service Pq.climb.ceiling.absolute Pq.climb.ceiling.extrapolated numel(Pq.climb.bins)], [2246 2500 1 14], 1e-6);
check('v0.75 비행 성능 손계산: 순항 1 구간 (1201~2399 s) · 연료 없음 → 비항속 NaN · 하강 3 m/s · 활공비 (160/3.6)/3', ...
  [numel(Pq.cruise) Pq.cruise(1).t0 Pq.cruise(1).t1 isnan(Pq.cruise(1).srAir) Pq.descent(1).rate Pq.descent(1).glide], [1 1201 2399 1 3 160 / 3.6 / 3], 1e-9);
check('v0.75 비행 성능 손계산: 엔진 스로틀 20 · 60 · 90 · 보정 회전수 2000 · 보정 토크 100', [[Pq.engine.thr]; [Pq.engine.rpmC]; [Pq.engine.trqC]], [20 60 90; 2000 2000 2000; 100 100 100], 1e-6);
Dz = Dq; Dz.grid.v = rmfield(Dz.grid.v, 'alt_msl');
check('v0.75 비행 성능: 고도 열 없음 → []', isempty(fta_perf(Dz)), 1, 0);
fp = fta_plot_perf(Pp, 'Png', fullfile(tmp, 'perf.png'), 'Quiet', true);
check('v0.75 비행 성능 그래프: 4칸 (순항 · 상승 · 회전수 · 토크) · 그림 파일', [numel(findobj(fp, 'type', 'axes', '-not', 'tag', 'legend')), exist(fullfile(tmp, 'perf.png'), 'file') > 0], [4 1], 0);
check('v0.77 범례: 비행 성능 그림 자료를 가리지 않음', ftlegend('clash', fp), 0, 0);
txtP = evalc('fta_plot_perf(Pp, ''Visible'', ''off'', ''Png'', '''');');
check('v0.75 비행 성능 표 출력: 순항 · 상승 칸 · 상승한도 (중량 환산) · 엔진', [~isempty(strfind(txtP, '순항 2 구간')), ~isempty(strfind(txtP, '상승 칸 14')), ~isempty(strfind(txtP, '실용 상승한도 2255 m')), ~isempty(strfind(txtP, '(중량 환산)')), ~isempty(strfind(txtP, '엔진 추세 4 칸'))], [1 1 1 1 1], 0);

% --- v0.78: GNSS 품질 (fta_gnss) — HTML gnss.js 가 만든 예제 (tests/make_gnss.js) 와 같은 값
Dg = fta_read(fullfile(here, 'examples', 'gnss_record.json'), fullfile(here, 'examples', 'gnss_grid.csv'));
Qg = fta_gnss(Dg);
check('v0.78 GNSS: 나쁜 구간 3 (위성 5 · HDOP 3.2 · 위성 4, 한 칸 0.5 s 는 뺌) · 나쁜 시간 131 s · 판단 못 한 칸 10 s', [numel(Qg.segs), Qg.badDur, Qg.cover], [3, 131, 1 - 20 / 2401], 1e-9);
check('v0.78 GNSS: 이륙 활주 HDOP 1.4 → σ = 1.5 × 1.4 · 착륙 활주 HDOP 3.2 · 나쁨 20 s → σ = 1.5 × 3.2', [Qg.takeoffs(1).uPos, Qg.landings(1).badDur, Qg.landings(1).uPos], [2.1, 20, 4.8], 1e-9);
Dg2 = Dg; Dg2.takeoffs = Dg.takeoffs([]); Dg2.landings = Dg.landings([]);
[okG, Tg] = fta_compare(Dg2, struct('takeoffs', struct([]), 'landings', struct([]), 'gnss', Qg), 'Quiet', true);
if istable_(Tg), nT = height(Tg); else, nT = numel(Tg); end
check('v0.78 GNSS ↔ HTML 기록 results.gnss · 이착륙 gnss: 24 항목 모두 허용 범위 안', [okG nT], [1 24], 0);
mg = contract_missing(Dg.record, fta_readtext(fullfile(here, 'fta_contract.json')));
same('v0.78 GNSS: 기록 약속 results.gnss · 이착륙 gnss 빠짐 없음', strjoin(mg(~cellfun('isempty', strfind(mg, 'gnss'))), ','), '');
Dg3 = Dg; Dg3.grid.v = rmfield(Dg3.grid.v, {'nsat', 'hdop'});
check('v0.78 GNSS: 위성 수 · HDOP 열 없음 → []', isempty(fta_gnss(Dg3)), 1, 0);
Dg4 = Dg; Dg4.grid.v = rmfield(Dg4.grid.v, 'nsat'); Dg4.cfg.gnssMaxHdop = 5; Qg4 = fta_gnss(Dg4);
check('v0.78 GNSS: HDOP 열만 · 기준 HDOP 5 → 나쁜 구간 없음, 착륙 σ 는 그대로 HDOP 배', [numel(Qg4.segs), Qg4.badDur, Qg4.landings(1).uPos, Qg4.has.nsat], [0, 0, 4.8, 0], 1e-9);
end
