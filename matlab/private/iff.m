function v = iff(c, a, b)
%IFF  c 가 참이면 a, 아니면 b (한 줄 조건식). matlab/private — fta_*.m 만 부름 (v0.60, 9개 파일에 있던 복사본을 하나로)
if c, v = a; else, v = b; end
end
