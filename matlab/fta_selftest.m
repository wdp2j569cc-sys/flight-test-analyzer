function ok = fta_selftest(varargin)
%FTA_SELFTEST  MATLAB 패키지 자체 시험. 회사 PC 에서 처음 한 번 실행해 보세요.
%
%   ok = fta_selftest()                  모든 묶음
%   ok = fta_selftest('cmdresp', 'plan') 고른 묶음만 (이름은 아래 표, 앞부분만 써도 됨)
%   fta_selftest('list')                 묶음 이름만 보기
%
%   0.94.3 부터 묶음마다 파일 하나 (private/selftest_*.m). 한 묶음이 오류로 멈춰도 다음 묶음은 돌고,
%   그 묶음은 '실행 오류' 한 항목으로 실패에 셉니다.
%
%   basic     손 계산 (GS 적분 · 공백 잇기 · 판정 규칙), 예제 읽기 · 재계산 = Python 독립 구현, 설정 기본값 = HTML, Part 2 (USAR), 임무장비
%   compare   HTML 결과와 허용 범위 안 (fta_compare), 이중 계통 · v0.44 기록, 활주로, 기록 약속, 판정 독립 확인 (fta_usar2), 판정 표
%   batch     일괄 처리 · 그림, 창 프로그램 (fta_app), 파일 없이 받은 자료 (HTML 'MATLAB 으로 바로 보내기' 꼴) 풀기
%   graph     그래프 (fta_draw_graph · fta_plot · fta_frame), 바람 AC 25-7D (fta_acwind), 이착륙 그림, 공문서 날짜
%   esicd     ESICD 정리 (fta_esicd) · 기체 프로필 (fta_profile)
%   calc      연료 (fta_fuel) · 비행 성능 (fta_perf) · GNSS (fta_gnss)
%   cmdresp   명령 추종 오차 · 조종방식 전환 (fta_cmdresp)
%   plan      시험 계획 대비 실적 (fta_plan)
%   long      긴 샘플 (모든 열) HTML 기록과 대조
%   fuelrule  연료 탱크 규칙 = HTML · 이름표 풀이
%   segments  구간 고르기 (fta_segments) · 구간 시간 그래프
SEC = {'basic'; 'compare'; 'batch'; 'graph'; 'esicd'; 'calc'; 'cmdresp'; 'plan'; 'long'; 'fuelrule'; 'segments'};
FN = {@selftest_basic; @selftest_compare; @selftest_batch; @selftest_graph; @selftest_esicd; @selftest_calc; @selftest_cmdresp; ...
  @selftest_plan; @selftest_long; @selftest_fuelrule; @selftest_segments};      % private/ 파일 (이 파일에서만 부름)
if nargin && strcmpi(varargin{1}, 'list'), fprintf('%s\n', SEC{:}); ok = true; return; end
pick = SEC;
if nargin
  pick = {};
  for q = 1:numel(varargin)
    k = find(strncmpi(SEC, varargin{q}, numel(varargin{q})));
    if isempty(k), error('fta:selftest', '묶음 이름을 모릅니다: %s (fta_selftest(''list'') 로 보세요)', varargin{q}); end
    pick = [pick; SEC(k)]; %#ok<AGROW>
  end
  pick = SEC(ismember(SEC, pick));      % 차례는 표 차례
end

here = fileparts(mfilename('fullpath'));
ST = struct('here', here, 'ex', fullfile(here, 'examples'), 'tmp', tempname, ...
  'vis', iff(exist('OCTAVE_VERSION', 'builtin') > 0, 'on', 'off'));     % Octave 는 숨긴 그림을 파일로 못 쓰는 경우가 있음
mkdir(ST.tmp);
strec('reset'); errs = {};
for q = 1:numel(pick)
  fprintf('\n── %s ──\n', pick{q});
  try
    ST = FN{strcmp(SEC, pick{q})}(ST);
  catch err
    errs{end + 1} = pick{q}; %#ok<AGROW>
    strec('add', sprintf('[%s] 실행 오류', pick{q}), false, [err.message where(err)], '오류 없음');
  end
end
close all;
try, rmdir(ST.tmp, 's'); catch, end %#ok<NOCOM>

[n, bad, fails] = strec('get');
fprintf('\n자체 시험: %d 항목 중 %d 통과%s\n', n, n - bad, iff(bad == 0, ', 모두 통과', ''));
if bad
  fprintf('실패한 항목:\n'); fprintf('  %s\n', fails{:});
  if ~isempty(errs), fprintf('실행 오류로 멈춘 묶음: %s\n', strjoin(errs, ', ')); end
end
ok = bad == 0;
end

function s = where(err)
% 0.94.12: 실행 오류가 난 자리 (맨 안쪽 함수 + 이 패키지 파일 이름 · 줄, 4곳까지) — MATLAB 에서만 나는 오류를 사진 한 장으로 찾게
here = fileparts(mfilename('fullpath')); s = ''; k = 0;
for q = 1:numel(err.stack)
  f = err.stack(q); [~, n] = fileparts(f.file); if isempty(n), n = f.name; end
  if q > 1 && ~strncmpi(f.file, here, numel(here)), continue; end
  s = sprintf('%s%s %s:%d', s, iff(k == 0, ' @', ' ←'), n, f.line); k = k + 1;
  if k == 4, break; end
end
end
