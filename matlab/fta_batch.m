function [S, files] = fta_batch(folder, varargin)
%FTA_BATCH  폴더 안의 여러 분석 기록(*_record.json)을 모아 추세표와 그림 만들기.
%
%   S = fta_batch(folder)
%   S = fta_batch(folder, 'Csv', '요약.csv', 'Png', '추세.png', 'Plot', true)
%
%   이착륙 하나가 한 줄:
%     file, testNo, date, aircraft, site, event, type, k, runway,
%     rollGS, rollU, rollTime, sink, sinkU, bounces, tdAlong, tdCross, overall
%   overall = 그 기록의 종합 판정 (부적합 > 판정 보류 > 주의 > 적합)
%
%   기본으로 folder 에 fta_batch_summary.csv (Excel 에서 열림) 를 쓰고,
%   그림(이륙·착륙 지상활주 거리 ± U95, 접지 강하율)을 그립니다.
%   MATLAB 에서는 S 가 표(table), Octave 에서는 구조체 배열.
p = struct('Csv', fullfile(folder, 'fta_batch_summary.csv'), 'Png', '', 'Plot', true);
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
L = dir(fullfile(folder, '*_record.json'));
files = {};
S = struct('file', {}, 'testNo', {}, 'date', {}, 'aircraft', {}, 'site', {}, 'sinkLim', {}, 'sinkCau', {}, 'event', {}, 'type', {}, 'k', {}, 'runway', {}, ...
  'rollGS', {}, 'rollU', {}, 'rollTime', {}, 'sink', {}, 'sinkU', {}, 'bounces', {}, 'tdAlong', {}, 'tdCross', {}, 'overall', {});
for f = 1:numel(L)
  fn = fullfile(folder, L(f).name);
  try
    D = fta_read(fn);
  catch err
    warning('fta:batch', '%s 건너뜀: %s', L(f).name, err.message);
    continue;
  end
  files{end + 1} = fn; %#ok<AGROW>
  ti = D.testInfo; ov = overall(D.verdict);
  base = struct('file', L(f).name, 'testNo', g(ti, 'no'), 'date', g(ti, 'date'), 'aircraft', g(ti, 'ac'), 'site', g(ti, 'site'), 'sinkLim', fta_sink_limit(D.cfg), 'sinkCau', cfgNum(D.cfg, 'sinkCaution', 1.83));
  for j = 1:numel(D.takeoffs)
    e = D.takeoffs(j);
    S(end + 1) = row(base, sprintf('이륙 #%d', e.k), 'to', e.k, e.runway, e.rollGS, e.rollU, e.rollTime, NaN, NaN, NaN, NaN, NaN, ov); %#ok<AGROW>
  end
  for j = 1:numel(D.landings)
    e = D.landings(j);
    S(end + 1) = row(base, sprintf('착륙 #%d', e.k), 'ld', e.k, e.runway, e.rollGS, e.rollU, e.rollTime, e.sink, e.sinkU, ...
      e.bounces, e.touchdown.along, e.touchdown.cross, ov); %#ok<AGROW>
  end
end
fprintf('분석 기록 %d개, 이착륙 %d건\n', numel(files), numel(S));
if ~isempty(p.Csv) && ~isempty(S), writeCsv(p.Csv, S); fprintf('요약: %s\n', p.Csv); end
if p.Plot && ~isempty(S), plotTrend(S, p.Png); end
if exist('struct2table') > 0 && ~isempty(S), S = struct2table(S(:), 'AsArray', true); end %#ok<EXIST>
end

function r = row(b, ev, ty, k, rw, roll, U, rt, sink, sU, nb, al, cr, ov)
if ~ischar(rw), rw = ''; end
r = b;
r.event = ev; r.type = ty; r.k = k; r.runway = rw; r.rollGS = roll; r.rollU = U; r.rollTime = rt;
r.sink = sink; r.sinkU = sU; r.bounces = nb; r.tdAlong = al; r.tdCross = cr; r.overall = ov;
end

function v = cfgNum(c, f, d)
v = d; if isstruct(c) && isfield(c, f), x = c.(f); if ischar(x), x = str2double(x); end, if isnumeric(x) && isscalar(x) && isfinite(x) && x > 0, v = double(x); end, end
end

function v = g(s, f)
if isstruct(s) && isfield(s, f) && ischar(s.(f)), v = s.(f); else, v = ''; end
end

function o = overall(V)
ord = {'부적합', '판정 보류', '주의', '적합'};
o = '기준 없음';
for q = 1:numel(ord)
  if any(strcmp({V.verdict}, ord{q})), o = ord{q}; return; end
end
end

function plotTrend(S, png)
% 가로축 = 분석 기록(시험) 하나에 한 칸, 같은 기록의 이착륙이 여럿이면 조금씩 비켜 그림
uf = {}; rid = zeros(1, numel(S));
for q = 1:numel(S)
  j = find(strcmp(uf, S(q).file), 1);
  if isempty(j), uf{end + 1} = S(q).file; j = numel(uf); end %#ok<AGROW>
  rid(q) = j;
end
lab = cellfun(@(f) ifempty(S(find(strcmp({S.file}, f), 1)).testNo, f), uf, 'UniformOutput', false);
x = rid(:)' + ([S.k] - 1) * 0.12;
xt = 1:numel(uf);
fig = figure('Name', '비행시험 추세', 'Color', 'w');
subplot(2, 1, 1); hold on; grid on;
to = strcmp({S.type}, 'to'); ld = ~to;
U = [S.rollU]; U(~isfinite(U)) = 0;
h = []; nm = {};
if any(to), h(end + 1) = errorbar(x(to), [S(to).rollGS], U(to), 'o-'); nm{end + 1} = '이륙 지상활주'; end
if any(ld), h(end + 1) = errorbar(x(ld), [S(ld).rollGS], U(ld), 's-'); nm{end + 1} = '착륙 지상활주'; end
ylabel('거리 [m] (± U95)'); title('지상활주 거리'); legend(h, nm, 'Location', 'best');
set(gca, 'XTick', xt, 'XTickLabel', lab); xlim([0.5, numel(uf) + 0.5]);
subplot(2, 1, 2); hold on; grid on;
if any(ld)
  sU = [S(ld).sinkU]; sU(~isfinite(sU)) = 0;
  h = errorbar(x(ld), [S(ld).sink], sU, 's-');
  sc = [S(ld).sinkCau]; h(2) = plot(x(ld), sc, '_', 'Color', [0.85 0.5 0], 'MarkerSize', 18, 'LineWidth', 2);   % 기록마다 설정의 주의 기준
  sl = [S(ld).sinkLim]; h(3) = plot(x(ld), sl, 'r_', 'MarkerSize', 18, 'LineWidth', 2);   % 기록마다 기준 세트의 부적합 기준 (Part 2 2.13 · FAA 3.05)
  legend(h, {'접지 강하율', sprintf('주의 기준 (%s m/s)', strjoin(arrayfun(@(v) sprintf('%.2f', v), unique(sc), 'UniformOutput', false), ' · ')), sprintf('부적합 기준 (%s m/s)', strjoin(arrayfun(@(v) sprintf('%.2f', v), unique(sl), 'UniformOutput', false), ' · '))}, 'Location', 'best');
end
ylabel('강하율 [m/s] (± U95)'); title('접지 강하율');
set(gca, 'XTick', xt, 'XTickLabel', lab); xlim([0.5, numel(uf) + 0.5]);
if ~isempty(png), print(fig, png, '-dpng', '-r150'); fprintf('그림: %s\n', png); end
end

function v = ifempty(a, b), if isempty(a), v = b; else, v = a; end, end

function writeCsv(f, S)
fid = fopen(f, 'w', 'n', 'UTF-8');
c = onCleanup(@() fclose(fid));
if exist('OCTAVE_VERSION', 'builtin'), fprintf(fid, '%s', char([239 187 191])); else, fprintf(fid, '%s', char(65279)); end
F = fieldnames(S);
fprintf(fid, '%s\n', strjoin(F', ','));
for q = 1:numel(S)
  c2 = cell(1, numel(F));
  for j = 1:numel(F)
    v = S(q).(F{j});
    if ischar(v), c2{j} = csvq(v); elseif isfinite(v), c2{j} = sprintf('%.10g', round(v * 1e4) / 1e4); else, c2{j} = ''; end
  end
  fprintf(fid, '%s\n', strjoin(c2, ','));
end
end

function s = csvq(s)
if any(s == ',') || any(s == '"'), s = ['"' strrep(s, '"', '""') '"']; end
end
