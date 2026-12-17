function ST = stlong(ST)
%STLONG  자체 시험 긴 샘플 (examples/long_record.json) 을 아직 안 읽었으면 읽음: D5.
if isfield(ST, 'D5') && ~isempty(ST.D5), return; end
ST.D5 = fta_read(fullfile(ST.ex, 'long_record.json'), 'auto');
end
