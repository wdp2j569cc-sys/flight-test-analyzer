function R = fta_verdict_table(D, type, k, C)
%FTA_VERDICT_TABLE  이착륙 하나의 성능 · 판정 표 (fta_app [이착륙] 탭 표와 같음) — 창 없이 만듦.
%
%   R = fta_verdict_table(D, 'to', k)        이륙 k번째 (D = fta_read 결과)
%   R = fta_verdict_table(D, 'ld', k)        착륙 k번째
%   R = fta_verdict_table(D, type, k, C)     C = fta_recompute 결과 → MATLAB 재계산 줄 추가
%
%   R  n×3 셀: {항목, 값 글자, 판정('적합' · '부적합' · '주의' · '판정 보류' · '기준 없음' 또는 '')}
%      판정은 기록의 판정 요약(D.verdict)에서 이벤트 이름('이륙 #k' · '착륙 #k')과 항목 이름 앞부분으로 찾음
%      (찾는 이름은 fta_contract.json verdictItems 에 적혀 있음 — HTML 항목 이름이 바뀌면 단위 시험이 알려 줌).
%      판정 요약에만 있는 항목(최대 중심선 편차 · 최대 측풍)은 값 대신 '측정값 단위 (기준 …)' 글자.
%
%   예: R = fta_verdict_table(fta_read('examples/sample_record.json'), 'ld', 1)

if nargin < 4, C = []; end
if strcmp(type, 'to'), e = D.takeoffs(k); nm = sprintf('이륙 #%d', e.k); else, e = D.landings(k); nm = sprintf('착륙 #%d', e.k); end
vd = @(prefix) findVerdict(D, nm, prefix);
R = cell(0, 3);
if strcmp(type, 'to')
  gsL = e.liftoff.gs;
  R(end + 1, :) = {'이륙시작 기준', sprintf('%s  (%s)', rollRef(e.rollStartBy, D.cfg), clk(e.rollStart)), vd('이륙시작 기준')};
  R(end + 1, :) = {'이륙 시각', clk(e.liftoff), ''};
  R(end + 1, :) = {'지상활주 거리 (GS 적분)', pmTxt(e.rollGS, e.rollU, 'm', 1), vd('지상활주 거리')};
  R(end + 1, :) = {'지상활주 시간', pmTxt(e.rollTime, e.tU, 's', 2), ''};
  R(end + 1, :) = {'이륙 완료까지 거리', unitTxt(e.totalGS, 'm', 1), ''};
  R(end + 1, :) = {'이륙 대지속도 (GS)', unitTxt(gsL, 'km/h', 1), ''};
  R(end + 1, :) = {'이륙 대기속도 (EAS)', unitTxt(e.liftoff.eas, 'km/h', 1), ''};
  R(end + 1, :) = {'평균 가속도 (이륙 GS / 시간)', unitTxt((gsL - e.rollStart.gs) / 3.6 / e.rollTime, 'm/s²', 2), ''};
  R(end + 1, :) = {'이륙 지점 (시단 거리 / 편차)', sprintf('%s / %s m', numTxt(e.liftoff.along, 1), numTxt(e.liftoff.cross, 1)), ''};
  R = vdRow(R, D, nm, '최대 중심선 편차', '지상활주 중 최대 중심선 편차');
  R = vdRow(R, D, nm, '최대 측풍 (AC 25-7D 구간, 돌풍 포함)', {'최대 측풍', '지상활주 중 최대 측풍'});
  if ~isempty(C), R(end + 1, :) = {'MATLAB 재계산 지상활주', unitTxt(C.takeoffs(k).rollGS, 'm', 2), C.takeoffs(k).verdict}; end
else
  R(end + 1, :) = {'접지 시각', clk(e.touchdown), ''};
  R(end + 1, :) = {'접지 강하율', pmTxt(e.sink, e.sinkU, 'm/s', 2), vd('접지 강하율')};
  R(end + 1, :) = {'접지 대지속도 (GS)', unitTxt(e.touchdown.gs, 'km/h', 1), ''};
  R(end + 1, :) = {'접지 대기속도 (EAS)', unitTxt(e.touchdown.eas, 'km/h', 1), ''};
  R(end + 1, :) = {'접지점 (시단 거리 / 편차)', sprintf('%s / %s m', numTxt(e.touchdown.along, 1), numTxt(e.touchdown.cross, 1)), vd('접지점')};
  R(end + 1, :) = {'바운스', sprintf('%d 회', e.bounces), vd('바운스')};
  R(end + 1, :) = {'착륙 지상활주 거리', pmTxt(e.rollGS, e.rollU, 'm', 1), vd('착륙 지상활주 거리')};
  R(end + 1, :) = {'착륙 지상활주 시간', pmTxt(e.rollTime, e.tU, 's', 2), ''};
  R(end + 1, :) = {'평균 감속도', unitTxt((e.touchdown.gs - e.rollEnd.gs) / 3.6 / e.rollTime, 'm/s²', 2), ''};
  R(end + 1, :) = {'활주 끝까지 기록됨', iff(isequal(e.rollEnded, true) || isequal(e.rollEnded, 1), '예', '아니오 (자료 끝에서 끊김)'), ''};
  R = vdRow(R, D, nm, '최대 중심선 편차', '지상활주 중 최대 중심선 편차');
  R = vdRow(R, D, nm, '최대 측풍 (AC 25-7D 구간, 돌풍 포함)', {'최대 측풍', '지상활주 중 최대 측풍'});
  if ~isempty(C), R(end + 1, :) = {'MATLAB 재계산 강하율', unitTxt(C.landings(k).sink, 'm/s', 3), C.landings(k).sinkVerdict}; end
end
end

function R = vdRow(R, D, ev, label, item)
% 성능 표에 값이 없는 판정 항목(중심선 편차 · 측풍)은 판정 요약의 측정값 · 기준을 그대로
[v, val] = findVerdict(D, ev, item);
if isempty(v), return; end
R(end + 1, :) = {label, val, v};
end

function [v, val] = findVerdict(D, ev, prefix)
% prefix: 글자 또는 글자 셀 (버전마다 항목 이름이 다름: v0.35 '최대 측풍 (AC 25-7D …)', 예전 '지상활주 중 최대 측풍')
v = ''; val = ''; if ischar(prefix), prefix = {prefix}; end
for q = 1:numel(D.verdict)
  r = D.verdict(q);
  if strcmp(r.ev, ev) && any(cellfun(@(p) strncmp(r.item, p, numel(p)), prefix))
    v = r.verdict;
    if ischar(r.value), val = [r.value ' ' r.unit]; elseif ~isempty(r.value) && isfinite(r.value), val = strtrim(sprintf('%g %s  (기준 %s)', r.value, r.unit, r.limit)); end
    return;
  end
end
end

function s = rollRef(v, c)
switch v
  case 'brake', s = '브레이크 해제';
  case 'mode', s = '자동이륙 방식 진입';
  case 'gs', s = sprintf('GS > %g km/h', cfgv(c, 'rollGs'));
  otherwise, s = '찾지 못함 (이륙 시점)';
end
end
