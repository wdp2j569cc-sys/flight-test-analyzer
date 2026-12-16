function info = fta_draw_graph(parent, D, kind, type, k)
%FTA_DRAW_GRAPH  HTML 주요 그래프와 비행시험 이착륙 분석 그래프를 그리기 (fta_plot · fta_app 가 씀).
%
%   info = fta_draw_graph(parent, D, kind, type, k)
%     parent : figure 또는 uipanel (안의 내용을 지우고 축을 새로 만듦)
%     D      : fta_read · fta_receive · fta_paste 결과 (공통 시간축 필요)
%     type,k : 'to' / 'ld' 와 번호 (kind 가 이착륙 그래프일 때)
%
%   kind
%     'overview'   개요 (HTML 개요 탭): 비행경로(비행 구간 색) · 고도–시간 · 속도–시간, 이착륙 표시
%     'side'       측면 프로필 (HTML 이착륙 탭): 평면 경로(활주로 기준, 진행 왼쪽→오른쪽) + 높이–진행 거리
%                  (기준 높이, 착륙은 활공각·조준점)
%     'wind'       이착륙 바람 (HTML): 정풍·측풍 성분–시간, 10 m 보정, FAA AC 25-7D 평균 구간(띠)·평균 선·돌풍(가운데 이동평균) — fta_acwind
%     'perf'       이착륙 성능 해석 (비행시험 표준 그림, 6칸)
%                  이륙: 속도–시간(Vr·Vlof) · 피치각/피치 속도(회전 시점) · 높이–거리(지상·공중 거리)
%                        · 가속도–속도(잉여 추력) · 거리–시간 · 바람
%                  착륙: 접근 경로(높이–시단 거리, 활공각) · 강하율–시간(주의·부적합 선) · 속도–시간
%                        · 피치각(또는 nz)–시간 · 감속도–속도(제동) · 바람
%     'time'       대지속도·높이–시간, 대지속도–거리 (fta_draw_event)
%     'evtts'      이착륙 시간 그래프 (HTML 이착륙 탭 시간 그래프와 같은 칸): 속도 · 높이/수직속도 · 피치/받음각
%                  · 바퀴 WOW/브레이크 · 조종방식 · 시단 거리/중심선 편차 (없는 신호의 칸은 뺌)
%     'evtmap'     구간 위치도 (HTML 이착륙 탭): 그림 구간의 위도·경도 경로(비행 구간 색) · 활주로 · 지점 · 바퀴 떨어짐/접지 점
%   v0.77: 이착륙의 모든 시간 그래프는 같은 가로축 (fta_evtaxis: 그림 구간 · 이륙시작/접지 기준 · 같은 눈금 간격)
%     'seg'        구간 시간 그래프 (0.90.6, HTML 시간 그래프 '구간 고르기'): type = fta_segments 결과, k = 0 이면 구간 안 자료 모두
%     'dispersion' 접지점 분산 (HTML 분석 도구): 시단 거리 × 중심선 편차, 목표 상자, 평균·2σ 타원
%                  D 대신 D 의 셀 배열(여러 비행)도 됨
%
%   info: 그림에서 구한 값 (회전 시점·Vr·공중 거리·접지 피치 등). 시험·표에 씀.
if nargin < 4, type = 'to'; end
if nargin < 5, k = 1; end
if strcmp(kind, 'range')                          % v0.77: 그리지 않고 그림 구간만 (fta_evtaxis 가 씀)
  type = lower(type); G = D.grid; e = fg_ev(D, type, k);
  [~, ~, ~, ~, ~, ~, i0, i1, aName, bName] = fg_sideCtx(D, type, k);
  if ~(i1 > i0), [i0, i1] = win(G, e, type); aName = '이벤트 창 시작'; bName = '이벤트 창 끝'; end
  info = struct('kind', kind, 'range', struct('i0', i0, 'i1', i1, 'from', aName, 'to', bName)); return;
end
clearParent(parent);
info = struct('kind', kind);
if iscell(D), Ds = D; D = Ds{1}; else, Ds = {D}; end
if ~strcmp(kind, 'dispersion') && (~isfield(D, 'grid') || isempty(D.grid))
  ax = fg_mkAxes(parent, 1, 1); axis(ax, 'off');
  text(0.5, 0.5, '공통 시간축 자료가 없어 그래프를 그릴 수 없습니다', 'Parent', ax, 'HorizontalAlignment', 'center', 'Units', 'normalized');
  return;
end
switch kind
  case 'overview', info = fg_overview(parent, D, info);
  case 'side', info = fg_side(parent, D, lower(type), k, info);
  case 'wind', info = fg_wind(parent, D, lower(type), k, info);
  case 'perf', info = fg_perf(parent, D, type, k, info);
  case 'time'
    ax = fg_mkAxes(parent, 3, 1);
    fta_draw_event(ax, D, type, k);
    title(ax(1), fg_evTitle(D, type, k, '대지속도·높이–시간, 대지속도–거리'));
    info.xaxis = fta_evtaxis(D, lower(type), k);
  case 'evtts', info = fg_evtts(parent, D, lower(type), k, info);
  case 'evtmap', info = fg_evtmap(parent, D, lower(type), k, info);
  case 'dispersion', info = fg_disp(parent, Ds, info);
  case 'seg', info = fg_segts(parent, D, type, ~isequal(k, 0), info);      % 0.90.6: type = fta_segments 구간, k = 0 이면 구간 안 자료 모두
  otherwise, error('fta:kind', '모르는 그래프 종류: %s', kind);
end
% v0.76: 맨 위 한 줄 = 시험 번호 · 일자 · 기체 │ 무슨 그림 (PNG 를 따로 돌려도 알아보게), MATLAB 데이터 팁 = 신호 이름 · 축 이름
KN = struct('overview', '개요', 'side', '측면 프로필', 'wind', '바람 성분', 'perf', '이착륙 성능 해석', 'time', '대지속도·높이', 'dispersion', '접지점 분산', 'evtts', '시간 그래프', 'evtmap', '구간 위치도', 'seg', '구간 시간 그래프');
what = KN.(kind); if any(strcmp(kind, {'side', 'wind', 'perf', 'time', 'evtts', 'evtmap'})), what = sprintf('%s #%d · %s', iff(strcmpi(type, 'to'), '이륙', '착륙'), k, what); end
ftstamp(parent, D, what);
fttips(ancestor(parent, 'figure'));
end

function [i0, i1] = win(G, e, type)
if strcmp(type, 'to')
  a = e.rollStart.i; b = max([e.liftoff.i, e.complete.i]);
  i0 = max(1, a - nrows(G, 10)); i1 = min(G.N, b + nrows(G, 15));
else
  a = e.touchdown.i - nrows(G, 40); if isfinite(e.gate.i), a = min(a, e.gate.i - nrows(G, 10)); end
  b = e.rollEnd.i; if ~isfinite(b), b = e.touchdown.i + nrows(G, 20); end
  i0 = max(1, a); i1 = min(G.N, b + nrows(G, 10));
end
end

function clearParent(p)
ch = allchild(p);
for q = 1:numel(ch)
  try
    if strcmp(get(ch(q), 'Tag'), 'ftstamp') || (~strcmp(get(ch(q), 'Type'), 'uimenu') && ~strcmp(get(ch(q), 'Type'), 'uitoolbar') && ~strcmp(get(ch(q), 'HandleVisibility'), 'off'))
      delete(ch(q));
    end
  catch
  end
end
end
