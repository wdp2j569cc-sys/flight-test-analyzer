function ST = selftest_cmdresp(ST)
%SELFTEST_CMDRESP  fta_selftest 의 한 묶음: 명령 추종 오차 · 조종방식 전환 (0.94.3 에 fta_selftest.m 에서 나눔).
%   ST = 자체 시험 공용 값 (here · ex · tmp · vis, 예제 D · C · X, 긴 샘플 D5). check · same 은 private/strec.m 에 셈.
here = ST.here; ex = ST.ex; tmp = ST.tmp; vis = ST.vis; %#ok<NASGU>
% --- 0.94.1: 명령 추종 오차 · 조종방식 전환 과도응답 (fta_cmdresp) — HTML cmdresp.js 가 만든 예제 (tests/make_cmdresp.js) 와 같은 값
Dc = fta_read(fullfile(here, 'examples', 'cmdresp_record.json'), fullfile(here, 'examples', 'cmdresp_grid.csv'));
Rc = fta_cmdresp(Dc);
same('0.94.1 명령 추종: 오차 신호 고도 · 속도 · 방위 · 피치 (CAS 로 짝) · 공중 칸만', strjoin({Rc.errors.key}, ','), 'e:alt,e:spd,e:hdg,e:pitch');
check('0.94.1 명령 추종: 공중 2400 칸 (속도는 명령 빈 칸 50 뺌) · 허용 15 m · 피치 오차 최대 5°', [Rc.errors(1).n, Rc.errors(2).n, Rc.errors(1).tol, Rc.errors(4).max], [2400, 2350, 15, 5], 1e-9);
check('0.94.1 명령 추종: 방위 오차는 ±180° 안 (358° → 2° 넘어도)', all(abs(Rc.errors(3).e(isfinite(Rc.errors(3).e))) <= 180), 1, 0);
Mc = Rc.modeTrans;
check('0.94.1 조종방식 전환: 1→2 · 2→4 · 4→2 · 2→5 (0.6 s 튄 3 은 무시) · 시각 150 · 300 · 310 · 450 s', [[Mc.rows.from]; [Mc.rows.to]; [Mc.rows.t0] - 50000], [1 2 4 2; 2 4 2 5; 150 300 310 450], 1e-9);
check('0.94.1 조종방식 전환: 300 s 창은 다음 전환에서 끊김 (10 s) · 150 s 피치 +5° · 300 s 롤 정착 3.4 s', [Mc.rows(2).cut, Mc.rows(2).dur, Mc.rows(1).dPitch, Mc.rows(2).setRoll], [1, 10, 5, 3.4], 1e-6);
same('0.94.1 조종방식 전환 판정: 피치 상한 4° → 150 s 부적합, 롤 상한 25° → 나머지 적합', strjoin({Mc.rows.verdict}, ','), '부적합,적합,적합,적합');
[okC, Tc] = fta_compare(Dc, struct('takeoffs', struct([]), 'landings', struct([]), 'cmdresp', Rc), 'Quiet', true);
if istable_(Tc), nT = height(Tc); else, nT = numel(Tc); end
check('0.94.1 명령 추종 ↔ HTML 기록 results.cmdresp: 80 항목 모두 허용 범위 안', [okC nT], [1 80], 0);
mc = contract_missing(Dc.record, fta_readtext(fullfile(here, 'fta_contract.json')));
same('0.94.1 명령 추종: 기록 약속 results.cmdresp 빠짐 없음', strjoin(mc(~cellfun('isempty', strfind(mc, 'cmdresp'))), ','), '');
fcg = fta_plot_cmdresp(Rc, 'D', Dc, 'Visible', vis, 'Quiet', true, 'Png', fullfile(tmp, 'cmdresp.png'));
check('0.94.1 명령 오차 그림: 칸 4 · 허용 띠 4 · PNG', [numel(findobj(fcg, 'type', 'axes', '-not', 'tag', 'legend')) >= 4, numel(findall(fcg, 'type', 'patch')), exist(fullfile(tmp, 'cmdresp.png'), 'file') == 2], [1 4 1], 0); close(fcg);
txtC = evalc('close(fta_plot_cmdresp(Rc, ''D'', Dc, ''Visible'', ''off''));');
check('0.94.1 조종방식 전환 표 출력: 4 줄 · 부적합 · 속도 기준 열', [numel(strfind(txtC, ' → ')), ~isempty(strfind(txtC, '부적합')), ~isempty(strfind(txtC, '속도 변화는 cas 기준'))], [4 1 1], 0);
Dc2 = Dc; Dc2.grid.v = rmfield(Dc2.grid.v, {'cmd_alt', 'cmd_spd', 'cmd_hdg', 'cmd_pitch'});
check('0.94.1 명령 열 없음 → 오차 없음, 전환은 그대로', [numel(fta_cmdresp(Dc2).errors), numel(fta_cmdresp(Dc2).modeTrans.rows)], [0 4], 0);
Dc3 = Dc2; Dc3.grid.v = rmfield(Dc3.grid.v, 'mode');
check('0.94.1 명령 짝도 조종방식도 없음 → []', isempty(fta_cmdresp(Dc3)), 1, 0);
% --- 0.94.2: 공중 정의 한 곳 (HTML cmdAirOn) · 명령 짝 표 = HTML (fta_cmdpairs.json) · 각도 감기 한 곳
Dc4 = Dc; Dc4.grid.phase = repmat({'unk'}, Dc.grid.N, 1); R4 = fta_cmdresp(Dc4);
check('0.94.2 WOW 없음(구간이 모두 미상) → 오차 통계는 모든 칸 (공중 2400 → 값 있는 칸 전부)', [R4.errors(1).n, R4.errors(1).n == sum(isfinite(R4.errors(1).e)), R4.errors(1).n > Rc.errors(1).n], [sum(isfinite(R4.errors(1).e)) 1 1], 0);
Dc5 = Dc; ph5 = Dc.grid.phase(:); ph5(strcmp(ph5, 'air') & (1:numel(ph5))' <= 2000) = {'unk'}; Dc5.grid.phase = ph5; R5 = fta_cmdresp(Dc5);
check('0.94.2 비행 중 미상 칸은 뺌 (일부만 미상이면 공중 칸만)', R5.errors(1).n < Rc.errors(1).n, 1, 0);
PPc = cmdpairs();
same('0.94.2 명령 짝 표 = HTML cmdresp.js (10 짝 · 속도 응답 차례 · 도움날개 · 허용 키)', sprintf('%d %s %s %s', numel(PPc), strjoin(PPc(2).acts, ','), PPc(9).name, PPc(5).tol), '10 cas,eas,tas,gs 도움날개 cmdTolAtt');
check('0.94.2 ang180 = HTML: 181 → −179 · −181 → 179 · ±180 → 180 · 540 → 180', ang180([181 -181 180 -180 540]), [-179 179 180 180 180], 1e-12);
end
