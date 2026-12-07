function L = fta_usar_limits(ac)
%FTA_USAR_LIMITS  기체 제원 → Part 2 (USAR = STANAG 4671) 기준 속도 (CAS, 기록의 단위 그대로 — v0.43 부터 km/h). HTML(modea.js usarLims) 과 같은 규칙.
%
%   L = fta_usar_limits(ac)
%     ac.engines = 'single' | 'multi',  ac.VS0, ac.VS1, ac.VMC (기록과 같은 단위 — v0.43 부터 km/h, 0 = 입력 안 함)
%   L.vr   USAR 51(a): VR ≥ VS1 (단발),  max(1.05 VMC, 1.10 VS1) (다발)
%   L.v15  USAR 51(b): 15 m 속도 ≥ 1.20 VS1 (단발),  max(1.10 VMC, 1.20 VS1) (다발)
%   L.vref USAR 73   : VREF ≥ max(VMC, 1.3 VS0)  (단발은 VMC 를 넣었을 때만 VMC 포함)
%   L.xw   USAR 233(a): 90° 측풍 실증 ≥ 0.2 VS0
%   필요한 값이 없으면 NaN.  소수 둘째 자리로 반올림 (HTML 과 같음).
g = @(f) getf(ac, f);
multi = strcmp(gets(ac, 'engines'), 'multi');
vs0 = g('VS0'); vs1 = g('VS1'); vmc = g('VMC');
if multi
  L.vr = big([vmc vs1], [1.05 1.10]);
  L.v15 = big([vmc vs1], [1.10 1.20]);
else
  L.vr = big(vs1, 1);
  L.v15 = big(vs1, 1.20);
end
if multi || vmc > 0, L.vref = big([vmc vs0], [1 1.3]); else, L.vref = big(vs0, 1.3); end
L.xw = big(vs0, 0.2);
end

function v = big(x, k)
if all(x > 0), v = round(max(x .* k) * 100) / 100; else, v = NaN; end
end
function v = getf(s, f)
if isfield(s, f) && ~isempty(s.(f)) && isnumeric(s.(f)), v = double(s.(f)); else, v = 0; end
end
function v = gets(s, f)
if isfield(s, f) && ischar(s.(f)), v = s.(f); else, v = ''; end
end
