function [h, name] = evheight(D, e, type)
%EVHEIGHT  이착륙 하나의 지면 위 높이 [m] (HTML evtHeight 와 같음, v0.60 에 fta_acwind · fta_draw_graph 두 판을 하나로).
%   레이더 고도 (이륙은 설정 toRef 가 radalt 일 때만), 없으면 해발/WGS84 고도 − 이륙(이륙)·접지(착륙) 순간 고도.
G = D.grid; ref = 'radalt';
if isfield(D, 'cfg') && isstruct(D.cfg) && isfield(D.cfg, 'toRef') && ischar(D.cfg.toRef), ref = D.cfg.toRef; end
isTo = strcmpi(type, 'to');
if isfield(G.v, 'radalt') && (~isTo || strcmp(ref, 'radalt')), h = fta_si(G, 'radalt'); name = '레이더 고도'; return; end
if isTo, r = e.liftoff.i; else, r = e.touchdown.i; end
for kk = {'alt_msl', 'alt_wgs'}
  if isfield(G.v, kk{1})
    a = fta_si(G, kk{1}); h = a - a(r);
    nm = kk{1}; if isfield(G, 'head') && isfield(G.head, nm), nm = regexprep(G.head.(nm), '\[[^\]]*\]$', ''); end
    name = [nm ' − 지면']; return;
  end
end
h = NaN(G.N, 1); name = '높이 없음';
end
