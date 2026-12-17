function C = fta_recompute(D)
%FTA_RECOMPUTE  공통 시간축 자료로 핵심 결과를 MATLAB 에서 다시 계산.
%
%   C = fta_recompute(D)     D = fta_read(기록, 공통시간축CSV)
%
%   이착륙 지점(이륙시작·이륙·접지·활주 끝)은 HTML 이 찾은 것을 그대로 쓰고,
%   그 지점 사이의 값을 HTML 과 같은 정의로 독립 계산합니다.
%     이륙: rollGS (이륙시작~이륙 GS 적분), totalGS (이륙시작~이륙 완료), rollTime (공통 시간축 기준)
%     착륙: rollGS (접지~활주 끝), rollTimeGrid (공통 시간축 기준), sink (접지 직전 sinkWin 초 평균 강하율)
%     판정: 지상활주 거리·강하율 (fta_verdict_upper, HTML 판정 요약과 같은 규칙)
%     속도 (v0.60, fta_speeds): 이륙 vr (기수 들기) · vlof · v15 [km/h]
%     연료 (v0.74, fta_fuel): 비행 전체 · 체계모드별 kg/h · 소모량 · 연료량 감소 (C.fuel, 유량 열이 없으면 [])
%     비행 성능 (v0.75, fta_perf): 대기 상태 · 순항 · 상승 · 하강 · 엔진 추세 (C.perf, 고도 열이 없으면 [])
%     시험 계획 (v0.79, fta_plan): 계획 시험점마다 완료 · 부족 · 미실시 (C.plan, 설정 testPlan 이 없으면 [])
%     명령 추종 · 조종방식 전환 (0.94.1, fta_cmdresp): 오차(응답 − 명령) 공중 통계 · 전환 뒤 최대 변화 · 정착 (C.cmdresp, 명령 짝도 조종방식도 없으면 [])
%     GNSS 품질 (v0.78, fta_gnss): 위성 수 · HDOP 나쁜 구간 · 활주 중 위치 σ (C.gnss, 두 열 모두 없으면 [])
%
%   결과를 HTML 값과 맞춰 보려면 fta_compare(D, C).
if ~isstruct(D.grid) || isempty(D.grid)
  error('fta:nogrid', '공통 시간축 CSV 가 필요합니다: D = fta_read(기록, ''auto'') 또는 파일 이름을 주세요.');
end
G = D.grid; c = D.cfg; dt = G.dt;
bridge = cfgv(c, 'gsBridge');
rule = cfgv(c, 'accRule');
if ~isfield(G.v, 'gs'), error('fta:gs', '공통 시간축에 대지속도(gs)가 없습니다.'); end
gs = fta_si(G, 'gs');

C = struct('takeoffs', struct([]), 'landings', struct([]));
for j = 1:numel(D.takeoffs)
  e = D.takeoffs(j);
  a = e.rollStart.i; b = e.liftoff.i; z = e.complete.i;
  r = struct();
  r.k = e.k;
  r.rollGS = fta_gs_distance(gs, dt, a, b, bridge);
  if isfinite(z), r.totalGS = fta_gs_distance(gs, dt, a, z, bridge); else, r.totalGS = NaN; end
  if isfinite(a) && isfinite(b), r.rollTime = G.t(b) - G.t(a); else, r.rollTime = NaN; end
  r.verdict = fta_verdict_upper(r.rollGS, e.rollU, cfgv(c, 'accToRoll'), rule);
  Sp = fta_speeds(D, 'to', j); r.vr = Sp.vr; r.vlof = Sp.vlof; r.v15 = Sp.v15;   % v0.60: 속도 (HTML evSpeeds 와 같은 정의)
  C.takeoffs = addRow(C.takeoffs, r);
end

if isfield(G.v, 'radalt')
  H = fta_si(G, 'radalt'); href = 'radalt';
elseif isfield(G.v, 'alt_msl')
  H = fta_si(G, 'alt_msl'); href = 'alt_msl';
elseif isfield(G.v, 'alt_wgs')
  H = fta_si(G, 'alt_wgs'); href = 'alt_wgs';
else
  H = []; href = '';
end
kk = max(1, round(cfgv(c, 'sinkWin') / dt));
for j = 1:numel(D.landings)
  e = D.landings(j);
  d = e.touchdown.i; z = e.rollEnd.i;
  r = struct();
  r.k = e.k;
  r.rollGS = fta_gs_distance(gs, dt, d, z, bridge);
  if isfinite(d) && isfinite(z), r.rollTimeGrid = G.t(z) - G.t(d); else, r.rollTimeGrid = NaN; end
  r.sink = NaN; r.heightRef = href;
  if ~isempty(H) && isfinite(d) && d - kk >= 1
    r.sink = (H(d - kk) - H(d)) / (kk * dt);      % 고도 차이만 쓰므로 해발 고도도 기준점 빼기가 필요 없음
  end
  st = fta_verdict_upper(r.sink, e.sinkU, fta_sink_limit(c), rule);   % Part 2 7 ft/s · FAA 10 ft/s (v0.38)
  cau = cfgv(c, 'sinkCaution');
  if strcmp(st, '적합') && isfinite(r.sink) && cau > 0 && r.sink > cau, st = '주의'; end
  r.sinkVerdict = st;
  if isequal(e.rollEnded, false) || isequal(e.rollEnded, 0)
    r.rollVerdict = '주의';                         % 착륙활주가 자료 끝에서 끊김
  else
    r.rollVerdict = fta_verdict_upper(r.rollGS, e.rollU, cfgv(c, 'accLdRoll'), rule);
  end
  C.landings = addRow(C.landings, r);
end
C.fuel = fta_fuel(D);
C.perf = fta_perf(D, 'Fuel', C.fuel);     % v0.75: 비행 성능
C.gnss = fta_gnss(D);                     % v0.78: GNSS 품질
C.plan = fta_plan(D);                     % v0.79: 시험 계획 대비 실적
C.cmdresp = fta_cmdresp(D);               % 0.94.1: 명령 추종 오차 · 조종방식 전환 과도응답
end

function S = addRow(S, r)
if isempty(S), S = r; else, S(end + 1) = r; end
end
