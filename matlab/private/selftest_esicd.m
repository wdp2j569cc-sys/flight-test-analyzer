function ST = selftest_esicd(ST)
%SELFTEST_ESICD  fta_selftest 의 한 묶음: ESICD · 기체 프로필 (0.94.3 에 fta_selftest.m 에서 나눔).
%   ST = 자체 시험 공용 값 (here · ex · tmp · vis, 예제 D · C · X, 긴 샘플 D5). check · same 은 private/strec.m 에 셈.
here = ST.here; ex = ST.ex; tmp = ST.tmp; vis = ST.vis; %#ok<NASGU>
ST = stsample(ST); D = ST.D; C = ST.C; X = ST.X; %#ok<NASGU>
% --- v0.51: ESICD → 분해능 표 (fta_esicd) · 기체 프로필 읽기 · 기록과 비교 (fta_profile)
fi = fullfile(tmp, 'esicd.csv'); fid = fopen(fi, 'w', 'n', 'UTF-8');
fprintf(fid, 'ESICD rev C\n\nMessage,Field Name,Resolution,Units,Offset,Min,Max\nM1,RAD_ALT,0.25,m,0,0,1000\nM1,EAS,1,km/h,0,0,500\nM2,PITCH,0.01,deg,0,-90,90\nM3,PITCH,0.02,deg,0,-90,90\nM4,"FUEL, L",0.5,kg,10,0,2000\nM5,RAD_ALT,0.25,m,0,0,1000\nM5,BAD,x,,,,\n');
fclose(fid);
fo = fullfile(tmp, 'resolution_table.csv');
Te = fta_esicd(fi, fo);
same('v0.51 ESICD: 제목 줄 건너 머리줄 · 이름 열 · 분해능 열', [Te.nameCol ' / ' Te.kCol], 'Field Name / Resolution');
same('v0.51 ESICD: 분해능 표 = FUEL, L · RAD_ALT (중복은 한 줄, 분해능 1 · 글자 뺌)', strjoin(sort({Te.list.name}), '|'), 'FUEL, L|RAD_ALT');
check('v0.51 ESICD: 분해능 값 · 오프셋 · 최대', [Te.list(strcmp({Te.list.name}, 'RAD_ALT')).res, Te.list(strcmp({Te.list.name}, 'FUEL, L')).offset, Te.list(strcmp({Te.list.name}, 'RAD_ALT')).max], [0.25 10 1000], 0);
check('v0.51 ESICD: 메시지마다 다른 PITCH → 충돌 목록 · 뺀 줄 수 (1 · 글자)', [numel(Te.conflicts), Te.conflicts(1).res, Te.one, Te.bad], [1 0.01 0.02 1 1], 0);
tx = fta_readtext(fo); tc = fta_readtext(fullfile(tmp, 'resolution_table_conflicts.csv'));
same('v0.51 ESICD 저장: 머리줄 (HTML 분해능 표 가져오기와 같은 이름) · 따옴표 · 충돌 파일', iff(strncmp(tx, 'Field Name,Resolution,', 22) && ~isempty(strfind(tx, '"FUEL, L",0.5,kg,10')) && ~isempty(strfind(tc, 'PITCH,0.01/0.02,M2|M3')), 'ok', tx), 'ok');
pj = fullfile(tmp, 'aircraft_profile.json'); fid = fopen(pj, 'w', 'n', 'UTF-8');
fprintf(fid, '{"type":"flight-test-analyzer-profile","name":"시험기","rev":3,"saved":"2026-12-08T10:00:00Z","appVersion":"0.51.0","cfg":{"wlCross":8,"wlHead":15,"wlTail":5,"toHeight":15},"mapping":{"res":{"RAD_ALT":0.25,"rad_alt (m)":0.5,"Q\\"X":2}}}');
fclose(fid);
fi2 = fullfile(tmp, 'esicd2.csv'); fid = fopen(fi2, 'w', 'n', 'UTF-8'); fprintf(fid, 'Mnemonic\tLSB\nA\t1/1024\nB\t2^-7\nC\t180/2^15\nD\t0,5\n'); fclose(fid);
T2 = fta_esicd(fi2);
check('v0.51.1 ESICD 분해능 글자 해석 (HTML 과 같음): 1/1024 · 2^-7 · 180/2^15 · 0,5', [T2.list.res], [1/1024, 2^-7, 180/2^15, 0.5], 1e-15);
fa = fullfile(tmp, 'esicd.accdb'); fid = fopen(fa, 'w'); fwrite(fid, uint8(0)); fclose(fid); ea = '';
try, fta_esicd(fa); catch e, ea = e.identifier; end %#ok<NOCOM>
same('v0.51.1 ESICD Access: Octave · Windows 아닌 곳은 HTML 로 가져오라는 오류', ea, 'fta:access');
[Pf, Dp] = fta_profile(pj, D);
same('v0.51 프로필: 이름 · 판', sprintf('%s 판 %d', Pf.name, Pf.rev), '시험기 판 3');
same('v0.51 프로필: 분해능 표 (열 이름 그대로 · 따옴표 이스케이프)', strjoin(arrayfun(@(e) sprintf('%s=%g', e.name, e.res), Pf.res, 'UniformOutput', false), '|'), 'RAD_ALT=0.25|rad_alt (m)=0.5|Q"X=2');
check('v0.51 프로필 ↔ 기록: 이름 · 판 다름 · 설정 차이 있음 · D.cfg 바뀜', [Pf.sameRev, size(Pf.diff, 1) > 0, Dp.cfg.wlCross], [0 1 8], 0);
Iw = fta_draw_graph(figure('Visible', vis), Dp, 'wind', 'to', 1); close(gcf);
check('v0.51 프로필 설정으로 그래프: 바람 제한 빨간 선 설정 −8 −5 8 15 m/s (예전 프로필) → 0.92.2 그림 m/s 그대로', Iw.limits, [-8 -5 8 15], 1e-9);
end
