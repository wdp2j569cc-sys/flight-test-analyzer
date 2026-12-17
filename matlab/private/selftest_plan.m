function ST = selftest_plan(ST)
%SELFTEST_PLAN  fta_selftest 의 한 묶음: 시험 계획 대비 실적 (0.94.3 에 fta_selftest.m 에서 나눔).
%   ST = 자체 시험 공용 값 (here · ex · tmp · vis, 예제 D · C · X, 긴 샘플 D5). check · same 은 private/strec.m 에 셈.
here = ST.here; ex = ST.ex; tmp = ST.tmp; vis = ST.vis; %#ok<NASGU>
% --- v0.79: 시험 계획 대비 실적 (fta_plan) — HTML plan.js 가 만든 예제 (tests/make_plan.js) 와 같은 값
Dl = fta_read(fullfile(here, 'examples', 'plan_record.json'), fullfile(here, 'examples', 'plan_grid.csv'));
Pl = fta_plan(Dl);
same('v0.79 계획: TP-1 완료 · TP-2 부족 (100 s < 120 s) · TP-3 완료 (방식 5) · TP-4 미실시 (방식 3 에는 260 없음) · TP-5 미실시', strjoin({Pl.rows.status}, ','), '완료,부족,완료,미실시,미실시');
check('v0.79 계획: 완료 2 · 부족 1 · 미실시 2 · 읽기 오류 1 · TP-2 유지 100 s · TP-5 가장 가까운 k > 1', [Pl.done, Pl.short, Pl.none, numel(Pl.errs), Pl.rows(2).best, Pl.rows(5).nearK > 1], [2 1 2 1 100 1], 1e-9);
[okL, Tl] = fta_compare(Dl, struct('takeoffs', struct([]), 'landings', struct([]), 'plan', Pl), 'Quiet', true);
if istable_(Tl), nT = height(Tl); else, nT = numel(Tl); end
check('v0.79 계획 ↔ HTML 기록 results.plan: 43 항목 모두 허용 범위 안', [okL nT], [1 43], 0);
ml = contract_missing(Dl.record, fta_readtext(fullfile(here, 'fta_contract.json')));
same('v0.79 계획: 기록 약속 results.plan 빠짐 없음', strjoin(ml(strncmp(ml, 'results.plan', 12)), ','), '');
Pl2 = fta_plan(Dl, 'Plan', sprintf('id,alt,eas\nQ,1000,200'));
check('v0.79 계획: Plan 글로 바꿔 넣기 (영문 머리 · 기본 허용 30 m · 5 km/h · 10 s) → 완료 1', [numel(Pl2.rows), Pl2.done, Pl2.rows(1).altTol, Pl2.rows(1).spdTol, Pl2.rows(1).dur], [1 1 30 5 10], 0);
Dl3 = Dl; Dl3.cfg.testPlan = '';
check('v0.79 계획: 계획 없음 → []', isempty(fta_plan(Dl3)), 1, 0);
fl = fta_plot_plan(Pl, 'Visible', vis, 'Quiet', true, 'D', Dl, 'Png', fullfile(tmp, 'plan.png'));
check('v0.79 비행 범위 그림: 상자 5 + 자료 점 · 상태 범례 3 · 그림 파일', [numel(findobj(fl, 'type', 'line')) >= 6, exist(fullfile(tmp, 'plan.png'), 'file') > 0], [1 1], 0);
close(fl);
end
