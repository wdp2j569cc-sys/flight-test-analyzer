function S = fta_speeds(D, type, k)
%FTA_SPEEDS  이착륙 하나의 속도 · 가속도 숫자 — HTML evSpeeds · rotationTOn 과 같은 정의 (v0.60, fta_draw_graph 에서 떼어 냄).
%
%   S = fta_speeds(D, 'to', 1)      D = fta_read(기록, 공통시간축CSV)
%     S.src     쓴 속도 열 'CAS' · 'EAS' · 'GS' — 기록에 HTML 이 쓴 열(speeds.source)이 있으면 그것, 없으면 CAS → EAS → GS
%   이륙
%     S.vr, S.tR      기수 들기 속도 VR [km/h] 와 시각: 이륙시작 ~ 이륙 앞쪽 절반 피치의 (위쪽) 중앙값 + vrPitch(기본 1°) 를
%                     이륙 순간에서 거꾸로 처음 넘는 점 (행 사이 직선 보간). 앞쪽 절반 피치가 3개 미만이거나 이륙 순간에도
%                     안 넘으면 NaN — HTML 과 같음
%     S.iR            그 점 바로 뒤 행 (그림 표시용)          S.thr  넘은 기준 피치 [°]
%     S.rate          기수 들기 ~ 이륙 + 1 s 최대 피치 변화율 [°/s] (0.3 s 평활)
%     S.vlof, S.v15   이륙 순간 · 이륙완료(기준 높이) 속도 [km/h]      S.pitchLof  이륙 순간 피치 [°]
%     S.acc, S.accRows  GS 1 s 평활 미분 가속도 [m/s²] 와 쓴 행 (출발 · 이륙 순간 1 s 뺌)
%     S.accFit, S.accMean  가속도 = a + b·V(km/h) 직선 맞춤 [b a] 과 평균 (GS > 10 km/h)
%   착륙
%     S.vtd           접지 속도 [km/h]
%     S.dec, S.decRows, S.decMean, S.decMax  감속도 [m/s²] (접지 + 0.5 s ~ 활주 끝 − 1 s, GS > 2 m/s)
%
%   HTML 은 원본 신호(획득 주기 그대로)로, MATLAB 은 공통 시간축으로 계산하므로 값이 아주 조금 다를 수 있다 —
%   fta_compare 의 허용 범위 (VR · V15m ± 2 km/h).
G = D.grid; isTo = strcmpi(type, 'to');
if isTo, e = D.takeoffs(k); else, e = D.landings(k); end
[v, S.src] = speedCol(G, e);
at = @(i) pick(v, i);
if isTo
  R = e.rollStart.i; Lf = e.liftoff.i; C = e.complete.i;
  S.vr = NaN; S.tR = NaN; S.iR = NaN; S.thr = NaN; S.rate = NaN;
  S.vlof = at(Lf); S.v15 = at(C); S.pitchLof = NaN;
  if isfield(G.v, 'pitch') && isfinite(R) && isfinite(Lf) && Lf > R
    p = G.v.pitch; S.pitchLof = p(Lf);
    b = p(R:R + floor((Lf - R) / 2)); b = sort(b(isfinite(b)));
    if numel(b) >= 3 && p(Lf) > b(floor(numel(b) / 2) + 1) + cfgv(D.cfg, 'vrPitch')
      S.thr = b(floor(numel(b) / 2) + 1) + cfgv(D.cfg, 'vrPitch');
      for i = Lf:-1:R + 1
        if isfinite(p(i - 1)) && p(i - 1) <= S.thr && isfinite(p(i)) && p(i) > S.thr
          f = (S.thr - p(i - 1)) / (p(i) - p(i - 1));
          S.iR = i; S.tR = G.t(i - 1) + f * (G.t(i) - G.t(i - 1)); S.vr = v(i - 1) + f * (v(i) - v(i - 1));
          q = cderiv(nmovmean(p, nrows(G, 0.3)), G.dt); S.rate = max(q(i:min(G.N, Lf + nrows(G, 1))));
          break;
        end
      end
    end
  end
  gs = fta_si(G, 'gs');
  S.acc = cderiv(nmovmean(gs, nrows(G, 1)), G.dt);
  S.accRows = (R + nrows(G, 1):Lf - nrows(G, 1))';
  S.accFit = [NaN NaN]; S.accMean = NaN;
  rr = S.accRows; ok = isfinite(gs(rr)) & isfinite(S.acc(rr)) & gs(rr) * 3.6 > 10;
  if sum(ok) > 5, S.accFit = polyfit(gs(rr(ok)) * 3.6, S.acc(rr(ok)), 1); S.accMean = mean(S.acc(rr(ok))); end
else
  Td = e.touchdown.i; E = e.rollEnd.i;
  S.vtd = at(Td);
  gs = fta_si(G, 'gs');
  S.dec = -cderiv(nmovmean(gs, nrows(G, 1)), G.dt); S.decRows = zeros(0, 1); S.decMean = NaN; S.decMax = NaN;
  if isfinite(E) && E > Td
    S.decRows = (Td + nrows(G, 0.5):max(Td + nrows(G, 0.5), E - nrows(G, 1)))';
    rr = S.decRows; ok = isfinite(gs(rr)) & isfinite(S.dec(rr)) & gs(rr) > 2;
    if any(ok), S.decMean = mean(S.dec(rr(ok))); S.decMax = max(S.dec(rr(ok))); end
  end
end
end

function [v, nm] = speedCol(G, e)
% HTML asSrc 와 같은 순서 CAS → EAS → (대기속도가 없으면) GS. 기록에 HTML 이 쓴 열이 있으면 그 열
nm = 'GS';
if isfield(e, 'speeds') && isstruct(e.speeds) && isfield(e.speeds, 'source') && ischar(e.speeds.source) && isfield(G.v, lower(e.speeds.source))
  nm = upper(e.speeds.source);
else
  for c = {'cas', 'eas'}, if isfield(G.v, c{1}), nm = upper(c{1}); break; end, end
end
v = fta_si(G, lower(nm)) * 3.6;
end

function x = pick(v, i)
if isfinite(i) && i >= 1 && i <= numel(v), x = v(i); else, x = NaN; end
end
