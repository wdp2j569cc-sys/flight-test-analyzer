function same(name, got, want)
%SAME  자체 시험 글 항목: 글이 같음.
strec('add', name, strcmp(got, want), got, want);
end
