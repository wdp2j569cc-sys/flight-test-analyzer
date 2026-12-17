function ST = stsample(ST)
%STSAMPLE  자체 시험 공용 예제 (examples/sample_record.json) 를 아직 안 읽었으면 읽음: D · C (다시 계산) · X (Python 기준값).
if isfield(ST, 'D') && ~isempty(ST.D), return; end
ST.D = fta_read(fullfile(ST.ex, 'sample_record.json'), 'auto');
ST.C = fta_recompute(ST.D);
ST.X = jsondecode(fta_readtext(fullfile(ST.ex, 'sample_expected.json')));
end
