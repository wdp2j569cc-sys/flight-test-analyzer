function b = encodeFTA1(recText, G)
% HTML mlPayload 와 같은 꼴로 만들기 (시험용)
cols = [{'time_abs_s', 'time_abs_s', 's', 'f8'}; {'phase', 'phase', '', 'f4'}];
for q = 1:numel(G.keys)
  k = G.keys{q}; cols(end + 1, :) = {k, G.head.(k), G.unit.(k), iff(any(strcmp(k, {'lat', 'lon', 'time2'})), 'f8', 'f4')}; %#ok<AGROW>
end
jk = regexprep(cols(:, 1), '^w_', 'w:');      % HTML 의 신호 이름 (공중 추정 바람 'w:ws' 등)
ph = {'taxi', 'to_roll', 'to_air', 'air', 'appr', 'ld_roll', 'unk'};
cj = cell(1, size(cols, 1));
for q = 1:size(cols, 1)
  cj{q} = sprintf('{"key":"%s","head":%s,"unit":%s,"dtype":"%s"}', jk{q}, jsonencode(cols{q, 2}), jsonencode(cols{q, 3}), cols{q, 4});
end
hj = sprintf('{"type":"fta-matlab","v":1,"appVersion":"test","created":"","record":%s,"grid":{"N":%d,"dt":%.17g,"hz":%g,"start":%.17g,"phases":["%s"],"columns":[%s]}}', ...
  recText, G.N, G.dt, G.hz, G.t(1), strjoin(ph, '","'), strjoin(cj, ','));
if exist('OCTAVE_VERSION', 'builtin') > 0, hb = uint8(hj); else, hb = unicode2native(hj, 'UTF-8'); end
pad = zeros(1, ceil((8 + numel(hb)) / 8) * 8 - 8 - numel(hb), 'uint8');
b = [uint8('FTA1'), typecast(uint32(numel(hb)), 'uint8'), hb(:)', pad];
for q = 1:size(cols, 1)
  switch cols{q, 1}
    case 'time_abs_s', a = G.t;
    case 'phase', [~, a] = ismember(G.phase, ph); a = a - 1;
    otherwise, a = G.v.(cols{q, 1});
  end
  if strcmp(cols{q, 4}, 'f8'), a = double(a); else, a = single(a); end
  b = [b, typecast(a(:)', 'uint8')]; %#ok<AGROW>
end
end
