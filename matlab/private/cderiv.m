function d = cderiv(x, dt)
%CDERIV  가운데 차분 미분 (양 끝 NaN). (v0.60, fta_draw_graph 의 deriv)
d = NaN(size(x)); d(2:end - 1) = (x(3:end) - x(1:end - 2)) / (2 * dt);
end
