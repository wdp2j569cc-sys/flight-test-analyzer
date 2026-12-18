/* takeoff_engine.js : 이륙거리 판정 계산 (TakeoffLearn.m 의 기존 방식 판정 경로를 JavaScript 로 옮김)
 * ---------------------------------------------------------------------------------------------
 * MATLAB판 TakeoffLearn 1.5.0 과 같은 식 : 기준모델(곡면 + 표 값 그대로), 표준대기·QNH·습도,
 * 시험 환산(standardizeTest), 기존 방식 보정(corrFromTests / legacyCorr / transferCorr),
 * 판정 거리(predStats), 바람·경사(envForward), 추천·최대 중량, 가속-정지, 15 m 참고값.
 * 계층 보정(poolTests ~ hierCr, fminsearch 는 MATLAB 과 같은 Nelder-Mead), 방식 비교(compareMethods),
 * 비행 전 예측(predictPlan, 몬테카를로 predictMC), 예측 기록(SHA-256 확인값 사슬, 실측 비교, CUSUM) 도 같은 식.
 * 파일 읽기·쓰기만 화면(app.html)이 맡음 (MATLAB .mat 대신 JSON).
 *
 * 자료 형식
 *   Ref   : { Name, Weight[], Temp[], PAlt[], Distance[] (열 우선 : 중량이 가장 빨리 바뀜, nW*nT*nP),
 *             VWeight[], VLOF[], D15[] (Distance 와 같은 칸, 없으면 null 로 채움) }
 *   Tests : 무인기별 배열, 한 줄 = 18 숫자 (TakeoffLearn.COL 순서, 빈 값 = null/NaN)
 *   Info  : 무인기별 배열, 한 줄 = 6 글자 [시험 ID, 날짜, 호기, 형상, 측정 방법, 비고]
 * 브라우저·Node 모두에서 동작 (외부 라이브러리 없음)
 */
(function (root) {
  'use strict';

  var VERSION = 'TakeoffLearn 1.5.0 (2026-12-07) · HTML판 1.1';
  var G0 = 9.80665;
  var EPS = 2.220446049250313e-16;
  var AC = ['A', 'B', 'C'];
  var ACCEL_FLOOR = 0.05;
  var COL = { W: 0, T: 1, PA: 2, Wind: 3, Slope: 4, Ground: 5, Use: 6, Sortie: 7, Xwind: 8, Gust: 9,
              VLOF: 10, EngOK: 11, WindH: 12, Heading: 13, WindDir: 14, QNH: 15, RH: 16, D15: 17 };
  var TEST_DEF = [NaN, NaN, 0, 0, 0, NaN, 1, 0, 0, 0, NaN, 1, 0, NaN, NaN, NaN, 0, NaN];

  // ---------------------------------------------------------------- 기본 도구
  function num(v) { return (v === null || v === undefined || v === '') ? NaN : Number(v); }
  function fin(v) { return typeof v === 'number' && isFinite(v); }
  function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  function mean(a) { return sum(a) / a.length; }
  function median(a) {
    var b = a.slice().sort(function (x, y) { return x - y; });
    var n = b.length;
    if (n === 0) return NaN;
    return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2;
  }
  function variance(a) {
    var n = a.length;
    if (n < 2) return 0;
    var m = mean(a), s = 0;
    for (var i = 0; i < n; i++) s += (a[i] - m) * (a[i] - m);
    return s / (n - 1);
  }
  function std1(a) { return a.length > 1 ? Math.sqrt(variance(a)) : 0; }
  function uniqueSorted(a) {
    var b = a.slice().sort(function (x, y) { return x - y; }), out = [];
    for (var i = 0; i < b.length; i++) if (i === 0 || b[i] !== b[i - 1]) out.push(b[i]);
    return out;
  }
  function clamp(x, lo, hi) { return Math.min(Math.max(x, lo), hi); }
  function fieldOr(S, f, d) {
    if (S && S[f] !== undefined && S[f] !== null && !(Array.isArray(S[f]) && S[f].length === 0)) return S[f];
    return d;
  }

  // ---------------------------------------------------------------- 선형대수 (작은 행렬)
  // 얇은 QR (Householder) : X n x p -> Q n x p, R p x p
  function qrThin(X) {
    var n = X.length, p = X[0].length, i, j, k;
    var A = X.map(function (r) { return r.slice(); });
    var V = [];
    for (k = 0; k < p; k++) {
      var nrm = 0;
      for (i = k; i < n; i++) nrm += A[i][k] * A[i][k];
      nrm = Math.sqrt(nrm);
      var v = new Array(n).fill(0);
      if (nrm === 0) { V.push(null); continue; }
      var alpha = A[k][k] > 0 ? -nrm : nrm;
      for (i = k; i < n; i++) v[i] = A[i][k];
      v[k] -= alpha;
      var vn = 0;
      for (i = k; i < n; i++) vn += v[i] * v[i];
      if (vn === 0) { V.push(null); continue; }
      for (j = k; j < p; j++) {
        var s = 0;
        for (i = k; i < n; i++) s += v[i] * A[i][j];
        s = 2 * s / vn;
        for (i = k; i < n; i++) A[i][j] -= s * v[i];
      }
      V.push({ v: v, vn: vn });
    }
    var R = [];
    for (i = 0; i < p; i++) { R.push([]); for (j = 0; j < p; j++) R[i].push(j >= i ? A[i][j] : 0); }
    // Q = H1 H2 ... Hp [I; 0]
    var Q = [];
    for (i = 0; i < n; i++) { Q.push(new Array(p).fill(0)); if (i < p) Q[i][i] = 1; }
    for (k = p - 1; k >= 0; k--) {
      if (!V[k]) continue;
      var vv = V[k].v, vnn = V[k].vn;
      for (j = 0; j < p; j++) {
        var t = 0;
        for (i = k; i < n; i++) t += vv[i] * Q[i][j];
        t = 2 * t / vnn;
        for (i = k; i < n; i++) Q[i][j] -= t * vv[i];
      }
    }
    return { Q: Q, R: R };
  }
  // 특이값 (한쪽 Jacobi) : rank·cond 용
  function singularValues(X) {
    var n = X.length, p = X[0].length, i, j, k;
    var A = X.map(function (r) { return r.slice(); });
    for (var sweep = 0; sweep < 60; sweep++) {
      var off = 0;
      for (j = 0; j < p - 1; j++) {
        for (k = j + 1; k < p; k++) {
          var a = 0, b = 0, c = 0;
          for (i = 0; i < n; i++) { a += A[i][j] * A[i][j]; b += A[i][k] * A[i][k]; c += A[i][j] * A[i][k]; }
          if (c === 0 || Math.abs(c) <= 1e-300) continue;
          off = Math.max(off, Math.abs(c) / Math.sqrt(a * b));
          var zeta = (b - a) / (2 * c);
          var t = (zeta >= 0 ? 1 : -1) / (Math.abs(zeta) + Math.sqrt(1 + zeta * zeta));
          var cs = 1 / Math.sqrt(1 + t * t), sn = cs * t;
          for (i = 0; i < n; i++) {
            var x = A[i][j], y = A[i][k];
            A[i][j] = cs * x - sn * y;
            A[i][k] = sn * x + cs * y;
          }
        }
      }
      if (off < 1e-15) break;
    }
    var s = [];
    for (j = 0; j < p; j++) { var q = 0; for (i = 0; i < n; i++) q += A[i][j] * A[i][j]; s.push(Math.sqrt(q)); }
    return s.sort(function (x, y) { return y - x; });
  }
  function rankOf(X) {
    var s = singularValues(X);
    var tol = Math.max(X.length, X[0].length) * (s[0] > 0 ? Math.pow(2, Math.floor(Math.log2(s[0])) - 52) : 0);
    var r = 0;
    for (var i = 0; i < s.length; i++) if (s[i] > tol) r++;
    return r;
  }
  function condOf(X) {
    var s = singularValues(X);
    var lo = s[s.length - 1];
    return lo === 0 ? Infinity : s[0] / lo;
  }
  function backSolve(R, b) {            // R x = b (위 삼각)
    var p = R.length, x = new Array(p);
    for (var i = p - 1; i >= 0; i--) {
      var s = b[i];
      for (var j = i + 1; j < p; j++) s -= R[i][j] * x[j];
      x[i] = s / R[i][i];
    }
    return x;
  }
  function rowDivR(x, R) {              // z = x / R  (z R = x)
    var p = R.length, z = new Array(p);
    for (var j = 0; j < p; j++) {
      var s = x[j];
      for (var i = 0; i < j; i++) s -= z[i] * R[i][j];
      z[j] = s / R[j][j];
    }
    return z;
  }
  function invUpper(R) {
    var p = R.length, Ri = [];
    for (var i = 0; i < p; i++) Ri.push(new Array(p).fill(0));
    for (var c = 0; c < p; c++) {
      var e = new Array(p).fill(0); e[c] = 1;
      var col = backSolve(R, e);
      for (var r = 0; r < p; r++) Ri[r][c] = col[r];
    }
    return Ri;
  }
  function matVec(X, b) { return X.map(function (r) { var s = 0; for (var j = 0; j < r.length; j++) s += r[j] * b[j]; return s; }); }
  function QtY(Q, y) {
    var p = Q[0].length, out = new Array(p).fill(0);
    for (var i = 0; i < Q.length; i++) for (var j = 0; j < p; j++) out[j] += Q[i][j] * y[i];
    return out;
  }
  function leverage(Q) { return Q.map(function (r) { var s = 0; for (var j = 0; j < r.length; j++) s += r[j] * r[j]; return s; }); }

  // ---------------------------------------------------------------- 통계 (툴박스 없이)
  function lgamma(x) {                  // ln Γ(x), x > 0 : 올려 놓고 Stirling 급수 (1e-15 수준)
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    var sh = 0;
    while (x < 15) { sh += Math.log(x); x += 1; }
    var z = 1 / (x * x);
    var ser = (1 / 12 + z * (-1 / 360 + z * (1 / 1260 + z * (-1 / 1680 + z * (1 / 1188 + z * (-691 / 360360)))))) / x;
    return (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + ser - sh;
  }
  function betacf(x, a, b) {
    var FPMIN = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d;
    var h = d;
    for (var m = 1; m <= 10000; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      var del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  function betainc(x, a, b) {           // 정규화 불완전 베타 I_x(a, b)
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var lbt = lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log1p(-x);
    if (x < (a + 1) / (a + b + 2)) return Math.exp(lbt) * betacf(x, a, b) / a;
    return 1 - Math.exp(lbt) * betacf(1 - x, b, a) / b;
  }
  function logBisect(F, y) {
    var lo = -745, hi = 0;
    for (var it = 0; it < 64; it++) {
      var mid = (lo + hi) / 2;
      if (F(mid) < y) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }
  function normInv(p) {                 // 표준정규 역함수 (Acklam + Newton 한 번)
    var a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    var b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    var c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    var d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    var q, r, x;
    if (p <= 0) return -Infinity; if (p >= 1) return Infinity;
    if (p < 0.02425) { q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else if (p <= 1 - 0.02425) { q = p - 0.5; r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    else { q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    for (var k = 0; k < 2; k++) {
      var e = 0.5 * erfc(-x / Math.SQRT2) - p;
      var u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
      x = x - u / (1 + x * u / 2);
    }
    return x;
  }
  function erfc(x) {                    // 상보 오차함수 (연분수·급수, 1e-15 수준)
    var z = Math.abs(x), r;
    if (z < 0.5) {
      var t = x * x, s = x, term = x, n = 0;
      do { n++; term *= -t / n; s += term / (2 * n + 1); } while (Math.abs(term) > 1e-17 * Math.abs(s));
      return 1 - 2 / Math.sqrt(Math.PI) * s;
    }
    // Lentz 연분수
    var f = z, C = z, D = 0, FP = 1e-300;
    for (var i = 1; i < 500; i++) {
      var an = i / 2;
      D = z + an * D; if (Math.abs(D) < FP) D = FP; D = 1 / D;
      C = z + an / C; if (Math.abs(C) < FP) C = FP;
      var del = C * D; f *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    r = Math.exp(-z * z) / Math.sqrt(Math.PI) / f;
    return x >= 0 ? r : 2 - r;
  }
  function tinv(p, v) {
    if (!isFinite(v) || v > 1e7) return normInv(p);
    if (isNaN(p)) return NaN;
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    var q = Math.min(p, 1 - p), y = 2 * q, sg = Math.sign(p - 0.5), t = 0;
    if (y > 0 && y <= 0.5) {
      var x = Math.exp(logBisect(function (lx) { return betainc(Math.exp(lx), v / 2, 0.5); }, y));
      t = Math.sqrt(v * (1 - x) / x);
    } else if (y > 0.5 && y < 1) {
      var w = Math.exp(logBisect(function (lw) { return betainc(Math.exp(lw), 0.5, v / 2); }, 1 - y));
      t = Math.sqrt(v * w / (1 - w));
    }
    return sg * t;
  }

  // ---------------------------------------------------------------- 대기
  function atmos(PA, T) {
    var delta = Math.pow(1 - 2.25577e-5 * PA, 5.25588);
    var TK = T + 273.15;
    return { delta: delta, sigma: delta / (TK / 288.15), Teq: TK / delta - 273.15 };
  }
  function paFromQnh(H, QNH) {
    var k = QNH > 0 ? QNH / 1013.25 : 1;
    k = Math.pow(k, 1 / 5.25588);
    return H * k + (1 - k) / 2.25577e-5;
  }
  function virtTemp(T, RH, PA) {
    if (PA === undefined) PA = 0;
    var rh = fin(RH) ? RH : 0;
    rh = clamp(rh, 0, 100);
    if (!(rh > 0)) return T;
    var e = rh / 100 * 6.1094 * Math.exp(17.625 * T / (T + 243.04));
    return (T + 273.15) / (1 - 0.378 * e / (1013.25 * atmos(PA, 15).delta)) - 273.15;
  }
  function densityAlt(sigma) { return (1 - Math.pow(sigma, 1 / 4.25588)) / 2.25577e-5; }

  // ---------------------------------------------------------------- 기준모델
  var BASE_DEFS = [
    { Name: '2차 다항식', LogIn: false, LogY: false, Quad: true },
    { Name: '쌍선형', LogIn: false, LogY: false, Quad: false },
    { Name: '로그 쌍선형', LogIn: true, LogY: true, Quad: false },
    { Name: '로그 2차', LogIn: true, LogY: true, Quad: true }];

  function baseInputs(B, W, T, PA) {
    var u, v, z;
    if (B.LogIn) { u = Math.log(W); v = Math.log(T + 273.15); z = Math.log(atmos(PA, 15).delta); }
    else { u = W; v = T; z = PA; }
    return [(u - B.U0) / B.Us, (v - B.V0) / B.Vs, (z - B.Z0) / B.Zs];
  }
  function baseDesign(u, v, z, quad, has3) {
    if (!has3) return quad ? [1, u, v, u * u, v * v, u * v] : [1, u, v, u * v];
    return quad ? [1, u, v, z, u * u, v * v, z * z, u * v, u * z, v * z] : [1, u, v, z, u * v, u * z, v * z];
  }
  function fitBaseOne(W, T, PA, D, md) {
    var B = { Name: md.Name, LogIn: md.LogIn, LogY: md.LogY, Quad: md.Quad };
    B.Has3 = uniqueSorted(PA).length > 1;
    B.U0 = 0; B.Us = 1; B.V0 = 0; B.Vs = 1; B.Z0 = 0; B.Zs = 1; B.LOO = Infinity;
    B.Coef = null; B.R = null; B.Dof = 0; B.Sigma = NaN;
    var n = D.length, i;
    var uu = [], vv = [], zz = [];
    for (i = 0; i < n; i++) { var r = baseInputs(B, W[i], T[i], PA[i]); uu.push(r[0]); vv.push(r[1]); zz.push(r[2]); }
    B.U0 = mean(uu); B.Us = std1(uu); B.V0 = mean(vv); B.Vs = std1(vv); B.Z0 = mean(zz); B.Zs = std1(zz);
    if (B.Us === 0) B.Us = 1; if (B.Vs === 0) B.Vs = 1; if (B.Zs === 0) B.Zs = 1;
    var X = [];
    for (i = 0; i < n; i++) { var q = baseInputs(B, W[i], T[i], PA[i]); X.push(baseDesign(q[0], q[1], q[2], B.Quad, B.Has3)); }
    var p = X[0].length;
    B.P = p;
    if (n < p + 2 || rankOf(X) < p || condOf(X) > 1e8) return B;
    var y = D.map(function (d) { return B.LogY ? Math.log(d) : d; });
    var qr = qrThin(X);
    var coef = backSolve(qr.R, QtY(qr.Q, y));
    var h = leverage(qr.Q);
    if (!coef.every(fin) || h.some(function (x) { return x >= 1 - 1e-8; })) return B;
    var fit = matVec(X, coef), se2 = 0, l2 = 0;
    for (i = 0; i < n; i++) {
      var e = y[i] - fit[i], eL = e / (1 - h[i]);
      var Dloo = B.LogY ? Math.exp(y[i] - eL) : y[i] - eL;
      se2 += e * e; l2 += (D[i] - Dloo) * (D[i] - Dloo);
    }
    B.Coef = coef; B.R = qr.R; B.Dof = n - p;
    B.Sigma = Math.sqrt(se2 / (n - p));
    B.LOO = Math.sqrt(l2 / n);
    return B;
  }
  function pickModel(score, p) {
    if (!score.some(fin)) return 0;
    var mn = Math.min.apply(null, score.filter(function (s) { return !isNaN(s); }));
    var near = [];
    for (var i = 0; i < score.length; i++) if (score[i] <= 1.05 * mn) near.push(i);
    near.sort(function (a, b) { return (p[a] - p[b]) || (score[a] - score[b]) || (a - b); });
    return near[0];
  }
  function fitBaseSelect(W, T, PA, D) {
    if (D.length < 8) return { B: null, msg: '유효 시험자료 ' + D.length + '개 (최소 8개 필요)' };
    if (uniqueSorted(W).length < 3 || uniqueSorted(T).length < 3)
      return { B: null, msg: '중량과 온도가 각각 3개 이상의 서로 다른 값이어야 합니다.' };
    var Ms = BASE_DEFS.map(function (d) { return fitBaseOne(W, T, PA, D, d); });
    var loo = Ms.map(function (m) { return m.LOO; }), pc = Ms.map(function (m) { return m.P; });
    if (!loo.some(fin)) return { B: null, msg: '사용 가능한 기준모델이 없습니다 (데이터 분포 확인 필요).' };
    return { B: Ms[pickModel(loo, pc)], msg: '' };
  }
  function surfaceDistance(B, W, T, PA) {
    var q = baseInputs(B, W, T, PA), x = baseDesign(q[0], q[1], q[2], B.Quad, B.Has3);
    var y = 0;
    for (var j = 0; j < x.length; j++) y += x[j] * B.Coef[j];
    var z = rowDivR(x, B.R), zz = 0;
    for (j = 0; j < z.length; j++) zz += z[j] * z[j];
    var se = B.Sigma * Math.sqrt(1 + zz);
    if (B.LogY) { var Dn = Math.exp(y); return { D: Dn, S: Dn * se }; }
    return { D: y, S: se };
  }
  function gridAxes(G) { return [G.W.map(Math.log), G.T.map(function (t) { return Math.log(t + 273.15); }), G.P.slice()]; }
  function gridInterp(ax, R, sz, xq) {
    var i0 = [0, 0, 0], wt = [0, 0, 0];
    for (var d = 0; d < 3; d++) {
      var a = ax[d], x = xq[d];
      if (a.length === 1) continue;
      var i = 0;
      for (var k = 0; k < a.length; k++) if (a[k] <= x) i++;
      i = clamp(i, 1, a.length - 1) - 1;
      i0[d] = i; wt[d] = (x - a[i]) / (a[i + 1] - a[i]);
    }
    var out = 0;
    for (var c = 0; c < 8; c++) {
      var w = 1, id = [0, 0, 0];
      for (d = 0; d < 3; d++) {
        if ((c >> d) & 1) { w *= wt[d]; id[d] = ax[d].length === 1 ? 0 : i0[d] + 1; }
        else { w *= (1 - wt[d]); id[d] = i0[d]; }
      }
      out += w * R[id[0] + sz[0] * (id[1] + sz[1] * id[2])];
    }
    return out;
  }
  function tableGrid(B, W, T, PA, D) {
    var gw = uniqueSorted(W), gt = uniqueSorted(T), gp = uniqueSorted(PA);
    var sz = [gw.length, gt.length, gp.length], N = sz[0] * sz[1] * sz[2];
    var R = new Array(N).fill(0), L = new Array(N).fill(0), i;
    for (i = 0; i < D.length; i++) {
      var ix = gw.indexOf(W[i]) + sz[0] * (gt.indexOf(T[i]) + sz[1] * gp.indexOf(PA[i]));
      R[ix] = Math.log(D[i] / surfaceDistance(B, W[i], T[i], PA[i]).D);
      L[ix] = Math.log(D[i]);
    }
    var G = { W: gw, T: gt, P: gp, R: R, sz: sz };
    if (D.length !== N) return { G: G, cv: Infinity };
    var ax = gridAxes(G), cv = 0;
    var at = function (a, b, c) { return L[a + sz[0] * (b + sz[1] * c)]; };
    for (var d = 0; d < 3; d++) {
      var a = ax[d], e = [];
      for (i = 1; i < a.length - 1; i++) {
        var f = (a[i] - a[i - 1]) / (a[i + 1] - a[i - 1]);
        var o = [0, 1, 2].filter(function (q) { return q !== d; });
        for (var j2 = 0; j2 < sz[o[1]]; j2++) for (var j1 = 0; j1 < sz[o[0]]; j1++) {
          var idx = function (ii) { var s = [0, 0, 0]; s[d] = ii; s[o[0]] = j1; s[o[1]] = j2; return at(s[0], s[1], s[2]); };
          e.push(idx(i - 1) * (1 - f) + idx(i + 1) * f - idx(i));
        }
      }
      if (e.length) cv = Math.max(cv, Math.sqrt(mean(e.map(function (x) { return x * x; }))) / 2);
    }
    return { G: G, cv: cv };
  }
  function modelDistance(B, W, T, PA) {
    var s = surfaceDistance(B, W, T, PA);
    if (!B.Grid) return s;
    var G = B.Grid;
    var Wc = clamp(W, G.W[0], G.W[G.W.length - 1]);
    var Tc = clamp(T, G.T[0], G.T[G.T.length - 1]);
    var Pc = clamp(PA, G.P[0], G.P[G.P.length - 1]);
    var k = Math.exp(gridInterp(gridAxes(G), G.R, G.sz, [Math.log(Wc), Math.log(Tc + 273.15), Pc]));
    return { D: s.D * k, S: s.S * k };
  }
  function extendTemp(B, W, T, PA, T0, dr) {
    var m0 = modelDistance(B, W, T0, PA);
    var c = Math.log(surfaceDistance(B, W, T0 + dr, PA).D / surfaceDistance(B, W, T0, PA).D) /
            Math.log((T0 + dr + 273.15) / (T0 + 273.15));
    c = Math.max(c, 0);
    var r = Math.log((T + 273.15) / (T0 + 273.15));
    var Dc = m0.D * Math.exp(c * r);
    var S = Math.sqrt(Math.pow(m0.S * Dc / m0.D, 2) + Math.pow(Dc * Math.abs(r) * c * B.ColdUnc, 2));
    return { D: Dc, S: S };
  }
  function nominalDistance(B, W, T, PA) {
    if (PA === undefined) PA = 0;
    if (B.Has3) {
      var Pc = clamp(PA, B.Pmin, B.Pmax);
      T = (T + 273.15) * atmos(Pc, 15).delta / atmos(PA, 15).delta - 273.15;
      PA = Pc;
    } else {
      T = atmos(PA, T).Teq;
      PA = 0;
    }
    if (T < B.Tmin) return extendTemp(B, W, T, PA, B.Tmin, +1);
    if (T > B.Tmax) return extendTemp(B, W, T, PA, B.Tmax, -1);
    return modelDistance(B, W, T, PA);
  }

  function buildModel(A, Cfg) {
    var M = { ok: false, msg: '', Base: null, N: 0, wLim: [NaN, NaN], tLim: [NaN, NaN], wRange: [NaN, NaN],
              tRange: [NaN, NaN], pRange: [0, 0], Vtab: [], Worst: [NaN, NaN, NaN, 0, 0],
              Base15: null, N15: 0, msg15: '', Worst15: [NaN, NaN, NaN, 0, 0] };
    var Wv = A.Weight.map(num), Tv = A.Temp.map(num);
    var P = (A.PAlt && A.PAlt.length) ? A.PAlt.map(num) : [0];
    var VWeight = (A.VWeight && A.VWeight.length) ? A.VWeight.map(num) : Wv;
    var VLOF = A.VLOF ? A.VLOF.map(num) : [];
    var Dm = A.Distance.map(num);
    if (Dm.length !== Wv.length * Tv.length * P.length) {
      M.msg = '이륙거리 표 크기가 중량 x 온도 x 기압고도와 다릅니다.';
      return M;
    }
    var W = [], T = [], PA = [], D = [];
    for (var k = 0; k < P.length; k++) for (var j = 0; j < Tv.length; j++) for (var i = 0; i < Wv.length; i++) {
      var d = Dm[i + Wv.length * (j + Tv.length * k)];
      if (fin(d) && d > 0 && fin(Wv[i]) && Wv[i] > 0 && fin(Tv[j]) && fin(P[k])) {
        W.push(Wv[i]); T.push(Tv[j]); PA.push(P[k]); D.push(d);
      }
    }
    var T0 = T.slice(), P0 = PA.slice();
    if (PA.length && PA.every(function (p) { return p === PA[0]; }) && PA[0] !== 0) {
      T = T.map(function (t, q) { return atmos(PA[q], t).Teq; });
      PA = PA.map(function () { return 0; });
    }
    M.N = D.length;
    var fs = fitBaseSelect(W, T, PA, D);
    if (!fs.B) { M.msg = fs.msg; return M; }
    var B = fs.B;
    B.Tmin = Math.min.apply(null, T); B.Tmax = Math.max.apply(null, T);
    B.Pmin = Math.min.apply(null, PA); B.Pmax = Math.max.apply(null, PA);
    B.ColdUnc = Cfg.ColdSlopeUncert;
    var rr = D.map(function (dd, q) { return Math.log(dd / surfaceDistance(B, W[q], T[q], PA[q]).D); });
    var iw = 0;
    for (var q = 1; q < rr.length; q++) if (Math.abs(rr[q]) > Math.abs(rr[iw])) iw = q;
    var medAbs = median(rr.map(Math.abs));
    M.Worst = [W[iw], T0[iw], P0[iw], rr[iw], (Math.abs(rr[iw]) >= 0.02 && Math.abs(rr[iw]) >= 5 * medAbs) ? 1 : 0];
    B.Grid = null;
    B.Err = B.LOO;
    if (fieldOr(Cfg, 'TableExact', true)) {
      var tg = tableGrid(B, W, T, PA, D);
      B.Grid = tg.G;
      if (isFinite(tg.cv)) {
        var med = median(D);
        B.Sigma = B.LogY ? tg.cv : tg.cv * med;
        B.Err = tg.cv * med;
      }
    }
    M.wRange = [Math.min.apply(null, W), Math.max.apply(null, W)];
    M.tRange = [Math.min.apply(null, T), Math.max.apply(null, T)];
    M.pRange = [B.Pmin, B.Pmax];
    var r = Cfg.ExtrapSpanRatio, dw = M.wRange[1] - M.wRange[0];
    M.wLim = [M.wRange[0] - r * dw, M.wRange[1] + r * dw];
    M.tLim = Cfg.TempRange.slice();
    var Vt = [];
    if (VLOF.length && VLOF.length === VWeight.length) Vt = VWeight.map(function (w, q) { return [w, VLOF[q]]; });
    else if (VLOF.length && VLOF.length === Wv.length) Vt = Wv.map(function (w, q) { return [w, VLOF[q]]; });
    Vt = Vt.filter(function (v) { return fin(v[0]) && fin(v[1]) && v[1] > 0; });
    Vt.sort(function (a, b) { return a[0] - b[0]; });
    M.Vtab = Vt; B.Vtab = Vt;
    M.Base = B;
    M.ok = true;
    if (A.D15 && A.D15.some(function (v) { v = num(v); return fin(v) && v > 0; })) {
      if (A.D15.length !== A.Distance.length) {
        M.msg15 = '15 m 거리 표 크기가 지상활주 표와 다릅니다.';
      } else {
        var A2 = { Name: A.Name, Weight: A.Weight, Temp: A.Temp, PAlt: A.PAlt, Distance: A.D15, VWeight: A.VWeight, VLOF: A.VLOF };
        var M2 = buildModel(A2, Cfg);
        M.N15 = M2.N; M.msg15 = M2.msg; M.Worst15 = M2.Worst;
        if (M2.ok) M.Base15 = M2.Base;
      }
    }
    return M;
  }
  function buildModels(Ref, Cfg) { return Ref.map(function (A) { return buildModel(A, Cfg); }); }

  function vlofAt(M, W, Cfg) {
    var Vt = M.Vtab, vs;
    if (Vt.length === 0) vs = Cfg.VS_kmh * Math.sqrt(W / Cfg.VS_RefWeight);
    else if (Vt.length === 1) vs = Vt[0][1] * Math.sqrt(W / Vt[0][0]);
    else if (!fin(W)) vs = NaN;
    else if (W < Vt[0][0]) vs = Vt[0][1] * Math.sqrt(W / Vt[0][0]);
    else if (W > Vt[Vt.length - 1][0]) vs = Vt[Vt.length - 1][1] * Math.sqrt(W / Vt[Vt.length - 1][0]);
    else {
      var i = 0;
      while (i < Vt.length - 2 && W > Vt[i + 1][0]) i++;
      var x0 = Vt[i][0], x1 = Vt[i + 1][0];
      vs = W === x1 ? Vt[i + 1][1] : Vt[i][1] + (Vt[i + 1][1] - Vt[i][1]) * (W - x0) / (x1 - x0);
    }
    return Cfg.VLOFFactor * vs + Cfg.VLOFAdd_kmh;
  }
  function liftoffTAS(M, W, sigma, Cfg) { return vlofAt(M, W, Cfg) / 3.6 / Math.sqrt(sigma); }
  function accelRatio(V, Dn) { return V * V / (2 * Dn); }
  function shiftAccel(r, aFrom, aTo, floorF) {
    var k = aFrom / aTo, f = Math.max(1 - k * (1 - Math.exp(-r)), floorF);
    return { r2: -Math.log(f), J: k * Math.exp(-r) / f };
  }

  // ---------------------------------------------------------------- 비행시험
  function normRow(x) {
    var r = [];
    if (x.length === 4) x = [x[0], x[1], 0, 0, 0, x[2], x[3]];
    for (var i = 0; i < 18; i++) r.push(i < x.length ? num(x[i]) : TEST_DEF[i]);
    return r;
  }
  function effRow(x) {
    var r = normRow(x);
    r[COL.PA] = paFromQnh(r[COL.PA], r[COL.QNH]);
    r[COL.T] = virtTemp(r[COL.T], r[COL.RH], r[COL.PA]);
    r[COL.QNH] = NaN; r[COL.RH] = 0;
    return r;
  }
  function windOf(x) {
    var spd = x[COL.Wind], hd = x[COL.Heading], wd = x[COL.WindDir];
    var byDir = fin(hd) && fin(wd);
    var hw = byDir ? spd * Math.cos((wd - hd) * Math.PI / 180) : spd;
    return { hw: hw, byDir: byDir };
  }
  function fmtG(v) {                    // MATLAB %g
    if (!isFinite(v)) return String(v);
    var s = Number(v.toPrecision(6));
    if (s !== 0 && (Math.abs(s) >= 1e6 || Math.abs(s) < 1e-4)) return s.toExponential().replace(/e([+-])(\d)$/, 'e$10$2');
    return String(s);
  }
  function fmtF(v, d) {                 // MATLAB %.Nf (반올림 방식 차이를 줄이려 toFixed)
    if (!isFinite(v)) return isNaN(v) ? 'NaN' : (v > 0 ? 'Inf' : '-Inf');
    if (Math.abs(v) >= 1e21) return BigInt(Math.round(v)).toString() + (d > 0 ? '.' + '0'.repeat(d) : '');
    return v.toFixed(d);
  }
  function standardizeTest(x0, M, Cfg) {
    var out = { S0: NaN, Teq: NaN, note: '', ok: false, status: 'excluded' };
    var x = effRow(x0), wc = windOf(x);
    var W = x[COL.W], T = x[COL.T], PA = x[COL.PA], sl = x[COL.Slope], Sm = x[COL.Ground];
    var Vw = wc.hw, byDir = wc.byDir;
    if (byDir && x[COL.Wind] < 0) { out.note = '제외: 풍향 입력 시 풍속은 0 이상'; return out; }
    var vm = x[COL.VLOF], eng = x[COL.EngOK], wh = x[COL.WindH];
    if (![W, T, PA, Vw, sl, Sm].every(fin) || W <= 0 || Sm <= 0) { out.note = '입력 부족'; out.status = 'missing'; return out; }
    var at = atmos(PA, T), Teq = at.Teq;
    out.Teq = Teq;
    var V = (fin(vm) && vm > 0) ? vm / 3.6 / Math.sqrt(at.sigma) : liftoffTAS(M, W, at.sigma, Cfg);
    var vw = Vw;
    if (fin(wh) && wh > 0) vw = Vw * Math.pow(Cfg.WindRefHeight_m / wh, 1 / 7);
    if (vw >= 0.9 * V) { out.note = '제외: 바람 과대'; return out; }
    var Vg = V - vw, a = Vg * Vg / (2 * Sm) + G0 * sl / 100;
    if (a <= 0) { out.note = '제외: 경사 환산 불가'; return out; }
    out.S0 = (Vg * Vg / (2 * a)) / Math.pow(1 - vw / V, Cfg.WindExp);
    var bad = [], warn = [];
    if (Math.abs(vw) > Cfg.MaxWind_ms) bad.push('바람 ' + fmtF(Math.abs(vw), 1) + 'm/s');
    else if (vw < 0) warn.push('배풍');
    else if (vw > Cfg.WarnWind_ms) warn.push('바람 ' + fmtG(Cfg.WarnWind_ms) + 'm/s 초과');
    if (!byDir && (fin(x[COL.Heading]) !== fin(x[COL.WindDir])) && x[COL.Wind] !== 0)
      warn.push('방향 하나 없음: 풍속을 정풍 성분으로 사용');
    if (fin(eng) && eng === 0) bad.push('엔진 비정상');
    if (Math.abs(sl) > Cfg.MaxSlope_pct) bad.push('경사 ' + fmtF(sl, 1) + '%');
    else if (Math.abs(sl) > 1) warn.push('경사');
    if (W < M.wLim[0] || W > M.wLim[1]) bad.push('중량 범위 밖');
    else if (W < M.wRange[0] || W > M.wRange[1]) warn.push('중량 외삽');
    var tHi = M.tRange[1] + Cfg.ExtrapSpanRatio * (M.tRange[1] - M.tRange[0]);
    if (M.Base.Has3) {
      if (T < M.tLim[0] || T > tHi) bad.push('기온 ' + fmtF(T, 0) + '°C 범위 밖');
      else if (T < M.tRange[0] || T > M.tRange[1]) warn.push('온도 외삽');
      if (PA < M.pRange[0] || PA > M.pRange[1]) warn.push('고도 외삽');
    } else if (Teq < M.tLim[0] || Teq > tHi) bad.push('등가온도 ' + fmtF(Teq, 0) + '°C 범위 밖');
    else if (Teq < M.tRange[0] || Teq > M.tRange[1]) warn.push('온도 외삽');
    if (fin(vm) && vm > 0) warn.push('실측 V_LOF');
    if (bad.length) { out.note = '제외: ' + bad.join(', '); return out; }
    out.ok = true; out.status = 'ok';
    if (!warn.length) out.note = '사용';
    else if (warn.length === 1 && warn[0] === '실측 V_LOF') out.note = '사용 (실측 V_LOF)';
    else out.note = '주의: ' + warn.join(', ');
    return out;
  }
  function isOutlier(x, ref, Cfg) {
    var med = median(ref);
    var sc = Math.max(1.4826 * median(ref.map(function (r) { return Math.abs(r - med); })), Cfg.TestPriorSD);
    return { out: x.map(function (v) { return Math.abs(v - med) > Cfg.OutlierK * sc; }), med: med };
  }
  function emptyCorr() {
    return { on: false, kind: 'const', n: 0, m: 0, s2: 0, varM: 0, dof: Infinity, extra: 0, src: '',
             beta: null, XtXi: null, terms: [], Wc: NaN, Tc: NaN, deff: 1, model: '', sb: NaN, sw: NaN, aref: NaN };
  }
  function reduceTests(M, X, Cfg) {
    var nT = X.length, Dg = { r: [], Sstd: [], Teq: [], used: [], note: [], ad: [], status: [] }, i;
    for (i = 0; i < nT; i++) { Dg.r.push(NaN); Dg.Sstd.push(NaN); Dg.Teq.push(NaN); Dg.used.push(false); Dg.note.push(''); Dg.ad.push(NaN); Dg.status.push(''); }
    if (nT === 0) return Dg;
    if (!M.ok) { for (i = 0; i < nT; i++) { Dg.note[i] = '기준자료 오류'; Dg.status[i] = 'refError'; } return Dg; }
    var Xe = X.map(effRow), cand = [];
    for (i = 0; i < nT; i++) {
      var s = standardizeTest(Xe[i], M, Cfg), x = Xe[i];
      Dg.Sstd[i] = s.S0; Dg.Teq[i] = s.Teq; Dg.note[i] = s.note; Dg.status[i] = s.status;
      var ok = s.ok;
      if (fin(s.S0) && fin(s.Teq)) {
        var Dm = nominalDistance(M.Base, x[COL.W], x[COL.T], x[COL.PA]).D;
        Dg.r[i] = Math.log(s.S0 / Dm);
        var sg = atmos(x[COL.PA], x[COL.T]).sigma;
        Dg.ad[i] = accelRatio(liftoffTAS(M, x[COL.W], sg, Cfg), Dm);
      }
      if (ok && x[COL.Use] === 0) { Dg.note[i] = '사용 안 함'; Dg.status[i] = 'unused'; ok = false; }
      cand.push(ok && fin(Dg.r[i]));
      if (ok && !cand[i]) Dg.status[i] = 'excluded';
    }
    var idx = [];
    for (i = 0; i < nT; i++) if (cand[i]) idx.push(i);
    if (Cfg.AutoOutlier && idx.length >= 3) {
      var rr = idx.map(function (q) { return Dg.r[q]; }), io = isOutlier(rr, rr, Cfg);
      for (var j = 0; j < idx.length; j++) if (io.out[j]) {
        var pct = 100 * (Math.exp(rr[j] - io.med) - 1);
        Dg.note[idx[j]] = '제외: 이상값 (' + (pct >= 0 ? '+' : '') + fmtF(pct, 0) + '%)';
        Dg.status[idx[j]] = 'outlier';
        cand[idx[j]] = false;
      }
    }
    Dg.used = cand;
    for (i = 0; i < nT; i++) if (cand[i]) Dg.status[i] = 'used';
    return Dg;
  }
  function trendDesign(terms, W, Teq, Wc, Tc) {
    var x = [1];
    if (terms.indexOf('w') >= 0) x.push(Math.log(W / Wc));
    if (terms.indexOf('t') >= 0) x.push(Math.log((Teq + 273.15) / (Tc + 273.15)));
    return x;
  }
  function trendName(st) {
    var hw = st.indexOf('w') >= 0, ht = st.indexOf('t') >= 0;
    return hw && ht ? '중량·온도 경향' : hw ? '중량 경향' : ht ? '온도 경향' : '평균';
  }
  function legacyFit(Dg, Xe, Cfg, allowTrend) {
    if (allowTrend === undefined) allowTrend = true;
    var Cr = emptyCorr(), id = [], i;
    for (i = 0; i < Dg.used.length; i++) if (Dg.used[i]) id.push(i);
    var n = id.length;
    if (n === 0) return Cr;
    var lad = id.map(function (q) { return Math.log(Dg.ad[q]); });
    Cr.aref = Math.exp(mean(lad));
    var ru = id.map(function (q) { return shiftAccel(Dg.r[q], Dg.ad[q], Cr.aref, ACCEL_FLOOR).r2; });
    var Wu = id.map(function (q) { return Xe[q][COL.W]; }), Tu = id.map(function (q) { return Dg.Teq[q]; });
    var gu = id.map(function (q) { return Xe[q][COL.Sortie]; });
    Cr.Wc = mean(Wu); Cr.Tc = mean(Tu);
    var sets = (allowTrend && n >= Cfg.TrendMinN) ? [[], ['w'], ['t'], ['w', 't']] : [[]];
    var best = [];
    sets.forEach(function (st) {
      var Xd = Wu.map(function (w, q) { return trendDesign(st, w, Tu[q], Cr.Wc, Cr.Tc); });
      var p = Xd[0].length;
      if (!(p === 1 || (n >= p + 3 && rankOf(Xd) >= p))) return;
      var qr = qrThin(Xd), b = backSolve(qr.R, QtY(qr.Q, ru)), h = leverage(qr.Q);
      var fit = matVec(Xd, b), e = ru.map(function (r, q) { return r - fit[q]; }), loo;
      if (h.some(function (v) { return v >= 1 - 1e-8; })) {
        if (p > 1) return;
        loo = Infinity;
      } else loo = Math.sqrt(mean(e.map(function (v, q) { return Math.pow(v / (1 - h[q]), 2); })));
      best.push({ st: st, p: p, loo: loo, b: b, R: qr.R, e: e });
    });
    var Bk = best[pickModel(best.map(function (b) { return b.loo; }), best.map(function (b) { return b.p; }))];
    var e = Bk.e, p = Bk.p;
    // 회차 묶음
    var gid = gu.slice(), zc = 0;
    for (i = 0; i < n; i++) if (!(gid[i] > 0)) { zc++; gid[i] = -zc; }
    var ug = uniqueSorted(gid), gi = gid.map(function (g) { return ug.indexOf(g); }), G = ug.length;
    var deff = 1, stot;
    if (G >= 2 && G < n && n - G >= 1) {
      var ng = new Array(G).fill(0), gs = new Array(G).fill(0);
      for (i = 0; i < n; i++) { ng[gi[i]]++; gs[gi[i]] += e[i]; }
      var gm = gs.map(function (s, q) { return s / ng[q]; }), me = mean(e);
      var MSW = 0, MSB = 0;
      for (i = 0; i < n; i++) MSW += Math.pow(e[i] - gm[gi[i]], 2);
      MSW /= (n - G);
      for (var g = 0; g < G; g++) MSB += ng[g] * Math.pow(gm[g] - me, 2);
      MSB /= (G - 1);
      var n0 = (n - sum(ng.map(function (v) { return v * v; })) / n) / (G - 1);
      var sb2 = Math.max((MSB - MSW) / n0, 0), sw2 = MSW;
      stot = sb2 + sw2;
      if (stot > 0) deff = 1 + (n / G - 1) * sb2 / stot;
      Cr.sb = Math.sqrt(sb2); Cr.sw = Math.sqrt(sw2);
    } else if (n > p) stot = sum(e.map(function (v) { return v * v; })) / (n - p);
    else stot = 0;
    var dd = Math.max(n / deff - p, 0), nu0 = Cfg.TestPriorDof;
    Cr.kind = 'regress';
    Cr.s2 = (nu0 * Cfg.TestPriorSD * Cfg.TestPriorSD + stot * dd) / (nu0 + dd);
    Cr.dof = nu0 + dd;
    var Ri = invUpper(Bk.R), XtXi = [];
    for (i = 0; i < p; i++) { XtXi.push([]); for (var j = 0; j < p; j++) { var s = 0; for (var k = 0; k < p; k++) s += Ri[i][k] * Ri[j][k]; XtXi[i].push(s); } }
    Cr.XtXi = XtXi; Cr.beta = Bk.b; Cr.terms = Bk.st; Cr.deff = deff; Cr.n = n; Cr.m = Bk.b[0];
    Cr.varM = Cr.s2 * deff * XtXi[0][0];
    Cr.model = trendName(Bk.st);
    return Cr;
  }
  function corrFromTests(M, X, Cfg, allowTrend) {
    X = X || [];
    var Dg = reduceTests(M, X, Cfg);
    return { Cr: legacyFit(Dg, X.map(effRow), Cfg, allowTrend), Dg: Dg };
  }
  function transferCorr(Dn, idx, Cfg) {
    var Cr = emptyCorr();
    Cr.on = true; Cr.extra = Cfg.TransferUncert;
    var m = Dn.map(function (c) { return c.m; }), v = Dn.map(function (c) { return c.varM; }), ar = Dn.map(function (c) { return c.aref; });
    if (ar.every(fin)) {
      Cr.aref = Math.exp(mean(ar.map(Math.log)));
      var sh = m.map(function (mm, q) { return shiftAccel(mm, ar[q], Cr.aref, EPS); });
      m = sh.map(function (s) { return s.r2; });
      v = v.map(function (vv, q) { return vv * sh[q].J * sh[q].J; });
    }
    var w = v.map(function (x) { return 1 / x; }), sw = sum(w);
    Cr.m = sum(w.map(function (x, q) { return x * m[q]; })) / sw;
    var tau2 = m.length > 1 ? Math.max(variance(m) - mean(v), 0) : 0;
    Cr.varM = 1 / sw + tau2;
    var nu0 = Cfg.TestPriorDof, p0 = nu0 * Cfg.TestPriorSD * Cfg.TestPriorSD, SS = 0, dsum = 0, ntot = 0;
    Dn.forEach(function (c) { SS += Math.max(c.s2 * c.dof - p0, 0); dsum += c.dof - nu0; ntot += c.n; });
    Cr.dof = nu0 + dsum; Cr.s2 = (p0 + SS) / Cr.dof; Cr.n = ntot;
    Cr.src = idx.map(function (j) { return AC[j]; }).join('·') + ' 시험 ' + Cr.n + '건 평균 전달';
    Cr.model = '전달';
    return Cr;
  }
  function legacyCorr(Ms, Tests, Cfg, k) {
    var Cr = emptyCorr();
    if (!Ms[k].ok) return Cr;
    Cr = corrFromTests(Ms[k], Tests[k], Cfg).Cr;
    if (Cr.n > 0) { Cr.on = true; Cr.src = '시험 ' + Cr.n + '건, ' + Cr.model; return Cr; }
    if (!Cfg.TransferFromA) return Cr;
    var Dn = [], idx = [];
    for (var j = 0; j < Ms.length; j++) {
      if (j === k || !Ms[j].ok) continue;
      var Cj = corrFromTests(Ms[j], Tests[j], Cfg, false).Cr;
      if (Cj.n > 0) { Dn.push(Cj); idx.push(j); }
    }
    if (idx.length) Cr = transferCorr(Dn, idx, Cfg);
    return Cr;
  }
  function corrMeanVar(Cr, W, T) {
    if (Cr.kind === 'const') return { m: Cr.m, v: Cr.varM };
    var x = trendDesign(Cr.terms, W, T, Cr.Wc, Cr.Tc), m = 0, v = 0;
    for (var i = 0; i < x.length; i++) {
      m += x[i] * Cr.beta[i];
      for (var j = 0; j < x.length; j++) v += x[i] * Cr.XtXi[i][j] * x[j];
    }
    return { m: m, v: Cr.s2 * Cr.deff * v };
  }
  function corrAt(Cr, B, Cfg, W, T, PA, Dn) {
    var at = atmos(PA, T), mv = corrMeanVar(Cr, W, at.Teq);
    if (!fin(Cr.aref)) return { m: mv.m, v: mv.v, J: 1 };
    var ad = accelRatio(liftoffTAS(B, W, at.sigma, Cfg), Dn);
    var sh = shiftAccel(mv.m, Cr.aref, ad, EPS);
    return { m: sh.r2, v: sh.J * sh.J * mv.v, J: sh.J };
  }
  var tqCache = {};
  function tq(p, v) { var key = p + '|' + v; if (!(key in tqCache)) tqCache[key] = tinv(p, v); return tqCache[key]; }
  function predStats(B, Cfg, Cr, W, T, PA) {
    var nd = nominalDistance(B, W, T, PA), Dn = nd.D, rel = nd.S / Dn, m, sp, dof;
    if (!Cr.on) { m = 0; sp = Math.sqrt(Cfg.TestPriorSD * Cfg.TestPriorSD + rel * rel); dof = Cfg.TestPriorDof; }
    else {
      var c = corrAt(Cr, B, Cfg, W, T, PA, Dn);
      m = c.m; sp = Math.sqrt(c.J * c.J * (Cr.s2 + Cr.extra * Cr.extra) + c.v + rel * rel); dof = Cr.dof;
    }
    var t = tq(Cfg.Confidence, dof);
    return { Dn: Dn, m: m, sp: sp, dof: dof, Dc: Dn * Math.exp(m), Dj: Dn * Math.exp(m + t * sp) };
  }
  function judgeDistance(B, W, T, Cfg, Cr, PA) { return predStats(B, Cfg, Cr, W, T, PA === undefined ? 0 : PA).Dj; }
  function ruleWind(wind, Cfg) { return wind >= 0 ? wind * Cfg.HeadwindFactor : wind < 0 ? wind * Cfg.TailwindFactor : wind; }
  function envForward(S0, V, vw, sl, Cfg) {
    var f = 1 - vw / V;
    if (f < 0.1) f = NaN;
    var Sw = S0 * Math.pow(f, Cfg.WindExp), Vg = V - vw;
    var a = Vg * Vg / (2 * Sw) - G0 * sl / 100, Sm = Vg * Vg / (2 * a);
    if (!(a > 0) || !isFinite(Sm)) Sm = Infinity;
    return Sm;
  }
  function dayDistance(M, W, T, Env, Cfg, Cr) {
    T = virtTemp(T, fieldOr(Env, 'RH', 0), Env.PA);
    var at = atmos(Env.PA, T);
    var D0 = judgeDistance(M.Base, W, T, Cfg, Cr, Env.PA);
    var V = liftoffTAS(M, W, at.sigma, Cfg), vwE = ruleWind(Env.Wind, Cfg);
    var D = envForward(D0, V, vwE, Env.Slope, Cfg);
    return { D: D, Teq: at.Teq, Tv: T, sigma: at.sigma, V: V, D0: D0, vwE: vwE };
  }
  function findMaxWeight(fun, Wtop, Wlow, Cfg) {
    var st = Cfg.WeightStep;
    if (!(st > 0) || Wtop < Wlow) return NaN;
    var nn = Math.floor((Wtop - Wlow) / st + 1e-10), best = NaN;
    for (var i = nn; i >= 0; i--) {           // 가벼운 쪽부터 : 그보다 가벼운 모든 중량이 만족해야
      var w = Math.floor((Wtop - st * i) / st + 1e-9) * st;
      if (fun(w) <= Cfg.MaxDistance) best = w; else return best;
    }
    return best;
  }
  function outOfRange(M, W, Tv, PA) {
    var oT;
    if (M.Base.Has3) oT = Tv < M.tRange[0] || Tv > M.tRange[1] || PA < M.pRange[0] || PA > M.pRange[1];
    else { var Teq = atmos(PA, Tv).Teq; oT = Teq < M.tRange[0] || Teq > M.tRange[1]; }
    return W < M.wRange[0] || W > M.wRange[1] || oT;
  }
  function accelStop(M, W, T, Env, Cfg, Cr) {
    var I = dayDistance(M, W, T, Env, Cfg, Cr), D = I.D;
    var r = clamp(Cfg.VRfRatio, 0, 1);
    var t = Cfg.AbortReact_s + fieldOr(Cfg, 'LinkDelay_s', 0) + fieldOr(Cfg, 'SpinDown_s', 0) + fieldOr(Cfg, 'ConfigTime_s', 0);
    var VR = r * I.V, Vg = Math.max(VR - I.vwE, 0), Vl = I.V - I.vwE;
    var dec = Math.max(Cfg.BrakeDecel + G0 * Env.Slope / 100, 0.1);
    var A = { Acc: D * Math.pow(Vg / Vl, 2), Delay: Vg * t, Brake: Vg * Vg / (2 * dec) };
    A.ASD = A.Acc + A.Delay + A.Brake;
    var dec0 = Math.max(Cfg.BrakeDecel, 0.1);
    A.ASD0 = I.D0 * r * r + VR * t + VR * VR / (2 * dec0);
    A.VRf_kmh = VR * Math.sqrt(I.sigma) * 3.6;
    A.Vg_kmh = Vg * 3.6;
    A.t = t; A.ratio = r;
    return A;
  }
  function airRatio(X, Cfg) {
    var A = { n: 0, r: NaN, rUp: NaN, sd: NaN, conf: Cfg.Confidence, bad: [] };
    if (!X || !X.length) return A;
    var L = [];
    X.map(normRow).forEach(function (x, i) {
      var g = x[COL.Ground], d = x[COL.D15], use = x[COL.Use] !== 0;
      var has = use && fin(g) && fin(d) && g > 0;
      if (has && d <= g) A.bad.push(i + 1);
      if (has && d > g) L.push(Math.log(d / g));
    });
    A.n = L.length;
    if (!A.n) return A;
    A.r = Math.exp(mean(L));
    if (A.n >= 2) {
      A.sd = std1(L);
      A.rUp = Math.exp(mean(L) + tq(Cfg.Confidence, A.n - 1) * A.sd * Math.sqrt(1 + 1 / A.n));
    }
    return A;
  }
  function d15Day(M, W, T, Env, Cfg, Cr) {
    var I = dayDistance(M, W, T, Env, Cfg, Cr);
    if (!M.Base15) return NaN;
    var Dn = nominalDistance(M.Base, W, I.Tv, Env.PA).D, Dn15 = nominalDistance(M.Base15, W, I.Tv, Env.PA).D;
    return Dn15 * I.D / Dn;
  }
  function judge(M, W, T, Env, Cfg, Cr, X, full) {
    if (full === undefined) full = true;
    var R = { ok: M.ok, msg: M.msg };
    if (!M.ok) return R;
    var I = dayDistance(M, W, T, Env, Cfg, Cr);
    R.Distance = I.D; R.Cr = Cr; R.Env = Env; R.W = W; R.T = T;
    R.Good = R.Distance <= Cfg.MaxDistance;
    R.Margin = Cfg.MaxDistance - R.Distance;
    R.Teq = I.Teq; R.Tv = I.Tv; R.DA = densityAlt(I.sigma);
    var fun = function (w) { return dayDistance(M, w, T, Env, Cfg, Cr).D; };
    R.RecW = NaN;
    if (R.Distance > Cfg.MaxDistance) R.RecW = findMaxWeight(fun, W, M.wLim[0], Cfg);
    if (!full) return R;
    R.AS = accelStop(M, W, T, Env, Cfg, Cr); R.ASD = R.AS.ASD;
    R.Air = airRatio(X, Cfg);
    R.D15 = R.Distance * R.Air.r; R.D15Up = R.Distance * R.Air.rUp;
    R.D15T = d15Day(M, W, T, Env, Cfg, Cr);
    R.OutOfRange = outOfRange(M, W, R.Tv, Env.PA) || (fin(R.RecW) && R.RecW < M.wRange[0]);
    R.MaxW = findMaxWeight(fun, M.wLim[1], M.wLim[0], Cfg);
    R.MaxWTop = fin(R.MaxW) && R.MaxW >= M.wLim[1] - Cfg.WeightStep;
    R.MaxT = NaN; R.MaxTTop = false;
    var n = Math.floor((Cfg.TempRange[1] - Cfg.TempRange[0]) / 0.5 + 1e-10);
    for (var i = 0; i <= n; i++) {
      var Tg = Cfg.TempRange[0] + 0.5 * i;
      if (dayDistance(M, W, Tg, Env, Cfg, Cr).D <= Cfg.MaxDistance) { R.MaxT = Tg; R.MaxTTop = i === n; }
      else break;
    }
    return R;
  }
  // 판정 한 길 : verdict(Ms, Tests, Info, Cfg, C, full, Cr) (MATLAB 과 같음). 예전 꼴 verdict(Ms, Tests, Cfg, C, full) 도 받음
  //   C : k (또는 Aircraft), W, T, PA, QNH, RH, Wind, Slope, Tail ('' = 무인기 수준), Date (기본 오늘), corrOn, Method
  function verdict(Ms, Tests, a, b, c, d, e) {
    var Info, Cfg, C, full, Cr;
    if (Array.isArray(a) || a === null) { Info = a || []; Cfg = b; C = c; full = d; Cr = e; }
    else { Info = []; Cfg = a; C = b; full = c; Cr = d; }
    if (full === undefined || full === null) full = true;
    var k = C.k !== undefined && C.k !== null ? C.k : acIndex(C.Aircraft), note = '';
    if (!Cr) { var vc = verdictCorr(Ms, Tests, Info, Cfg, k, C); Cr = vc.Cr; note = vc.note; }
    var Env = { PA: paFromQnh(C.PA, fin(C.QNH) ? C.QNH : NaN), Wind: C.Wind, Slope: C.Slope, RH: fin(C.RH) ? C.RH : 0 };
    var R = judge(Ms[k], C.W, C.T, Env, Cfg, Cr, full ? (Tests[k] || []) : [], full);
    R.CorrNote = note;
    return R;
  }
  function verdictCurve(M, R, Cfg, W, Tv) {
    return Tv.map(function (t) { return dayDistance(M, W, t, R.Env, Cfg, R.Cr).D; });
  }

  // ---------------------------------------------------------------- 사람이 읽는 말
  function d15Line(R, long) {
    if (fin(R.D15T)) {
      var s = '15 m 높이까지 (참고) : ' + fmtF(R.D15T, 0) + ' m · 기준자료 표';
      if (long && R.Air.n >= 1) s += ' (시험 비율로는 약 ' + fmtF(R.D15, 0) + ' m)';
      return s;
    }
    if (R.D15T === Infinity || R.D15T === -Infinity) return '15 m 높이까지 : 이 바람·경사에서 계산 안 됨';
    if (R.Air.n === 0) return long ? '15 m 높이까지 거리 : 자료 없음 (기준자료 15 m 표나 비행시험 15 m 거리를 넣으면 참고값 표시)' : '15 m 높이까지 : 자료 없음';
    if (R.Air.n === 1) return '15 m 높이까지 (참고) : 약 ' + fmtF(R.D15, 0) + ' m · 시험 1건 비율 ' + fmtF(R.Air.r, 2);
    if (long) return '15 m 높이까지 (참고) : 약 ' + fmtF(R.D15, 0) + ' m, ' + fmtF(100 * R.Air.conf, 0) + ' % 상한 ' + fmtF(R.D15Up, 0) + ' m · 시험 ' + R.Air.n + '건 비율 ' + fmtF(R.Air.r, 2);
    return '15 m 높이까지 (참고) : 약 ' + fmtF(R.D15, 0) + ' m, 상한 ' + fmtF(R.D15Up, 0) + ' m';
  }
  function verdictView(R, Cfg) {
    var V = { good: false, word: '', band: '', long: '', rec: '', corr: '', asd: '', d15: '', d15Long: '', warn: [], limW: '', limT: '' };
    if (!R.ok) { V.word = '기준자료 오류'; V.band = V.word; V.long = V.word + ' : ' + R.msg; return V; }
    V.good = R.Good;
    if (V.good) { V.word = '만족'; V.band = '√ 만족 · 허용 거리 이내'; V.long = '만족 (허용 거리 이내)'; }
    else { V.word = '초과'; V.band = '× 초과 · 허용 거리를 넘음'; V.long = '초과 (허용 거리를 넘음)'; }
    if (fin(R.RecW)) V.rec = fmtF(R.W - R.RecW, 1) + ' kg 줄이면 만족';
    else if (!V.good) V.rec = '중량을 줄여도 만족 안 됨';
    V.corr = R.Cr.on ? '실측 보정 : ' + R.Cr.src : '실측 보정 없음 (기준자료만 사용)';
    var longRun = Cfg.RunwayLength > 0 && R.ASD > Cfg.RunwayLength;
    V.asd = Cfg.RunwayLength > 0 ? '가속-정지 ' + fmtF(R.ASD, 0) + ' m / 활주로 ' + fmtG(Cfg.RunwayLength) + ' m'
                                 : '가속-정지 ' + fmtF(R.ASD, 0) + ' m (무풍·평탄 ' + fmtF(R.AS.ASD0, 0) + ' m)';
    V.d15 = d15Line(R, false); V.d15Long = d15Line(R, true);
    if (R.OutOfRange) V.warn.push('기준자료 범위 밖(외삽) 조건 · 담당자와 확인');
    if (longRun) V.warn.push('가속-정지가 활주로보다 김');
    V.limW = fin(R.MaxW) ? fmtF(R.T, 1) + ' °C 에서 최대 ' + fmtF(R.MaxW, 1) + ' kg' : fmtF(R.T, 1) + ' °C 에서는 가벼워도 초과';
    V.limT = fin(R.MaxT) ? fmtF(R.W, 1) + ' kg 에서 최고 ' + fmtF(R.MaxT, 1) + ' °C' : fmtF(R.W, 1) + ' kg 은 추워도 초과';
    return V;
  }
  function condLine(C) {
    var s = fin(C.QNH) ? '표고 ' + fmtG(C.PA) + ' m · QNH ' + fmtG(C.QNH) + ' hPa' : '기압고도 ' + fmtG(C.PA) + ' m';
    return s + ' · 습도 ' + fmtG(fin(C.RH) ? C.RH : 0) + ' % · 경사 ' + fmtG(C.Slope) + ' % · 바람 ' + fmtG(C.Wind) + ' m/s';
  }
  function verdictReport(R, Cfg, C, src) {
    var V = verdictView(R, Cfg), L = [];
    L.push('이륙거리 판정 결과 (' + (src.issued || '') + ')');
    L.push('무인기 : ' + src.Name);
    L.push('입력 : 중량 ' + fmtF(C.W, 1) + ' kg, 기온 ' + fmtF(C.T, 1) + ' °C, ' + condLine(C));
    if (!R.ok) { L.push(V.long); return L.join('\n'); }
    L.push('판정 : ' + V.long);
    L.push('공기 : 기압고도 ' + fmtF(R.Env.PA, 0) + ' m, 밀도고도 ' + fmtF(R.DA, 0) + ' m');
    L.push('판정 거리 : ' + fmtF(R.Distance, 1) + ' m / 허용 ' + fmtG(Cfg.MaxDistance) + ' m (여유 ' + (R.Margin >= 0 ? '+' : '') + fmtF(R.Margin, 1) + ' m)');
    if (fin(R.RecW)) L.push('추천 중량 : ' + fmtF(R.RecW, 1) + ' kg 이하');
    var A = R.AS;
    L.push('가속-정지 : ' + fmtF(R.ASD, 0) + ' m (가속 ' + fmtF(A.Acc, 0) + ' + 인지·링크·엔진·형상 ' + fmtF(A.t, 1) + ' 초 동안 ' + fmtF(A.Delay, 0) + ' + 제동 ' + fmtF(A.Brake, 0) + '), 무풍·평탄 ' + fmtF(A.ASD0, 0) + ' m');
    L.push('가속-정지 조건 : 단발, VRf = 이륙속도 x ' + fmtG(A.ratio) + ' (' + fmtF(A.VRf_kmh, 0) + ' km/h), 제동 감속도 ' + fmtG(Cfg.BrakeDecel) + ' m/s², 제동 시작 대지속도 ' + fmtF(A.Vg_kmh, 0) + ' km/h');
    L.push(V.d15Long + ' (판정은 지상활주 기준)');
    L.push('운용 한계 : ' + V.limW);
    L.push('운용 한계 : ' + V.limT);
    V.warn.forEach(function (w) { L.push('주의 : ' + w); });
    L.push(V.corr);
    L.push('설정 : 신뢰수준 ' + fmtF(100 * Cfg.Confidence, 0) + ' %, 정풍 계수 ' + fmtG(Cfg.HeadwindFactor) + ', 배풍 계수 ' + fmtG(Cfg.TailwindFactor) + ', 활주로 ' + fmtG(Cfg.RunwayLength) + ' m');
    var tail = String(fieldOr(C, 'Tail', '')).trim();
    L.push('보정 방식 : ' + (normMethod(Cfg.CompareCurrent) === 'hier' ? '계층' : '기존') + (tail ? ' (호기 ' + tail + ')' : ''));
    if (R.CorrNote) L.push(R.CorrNote);
    L.push('기준자료 : ' + src.Name + (src.factory ? ' (처음 제공된 임시값)' : ''));
    L.push('프로그램 : ' + (src.program || 'HTML판') + ' / ' + VERSION);
    return L.join('\n');
  }
  function testsView(M, X, Cfg, name) {
    var n = X.length;
    if (!M.ok) return '기준자료 오류';
    var cf = corrFromTests(M, X, Cfg), C = cf.Cr, Dg = cf.Dg, s;
    if (C.n === 0) s = name + ' : 사용할 시험이 없습니다 (전체 ' + n + '건). 실측 m 칸을 채우면 보정에 쓰입니다.';
    else {
      var pct = 100 * (Math.exp(C.m) - 1);
      s = name + ' : 사용 ' + C.n + '건 / 전체 ' + n + '건 · 보정 ' + C.model + ' ' + (pct >= 0 ? '+' : '') + fmtF(pct, 1) + ' % · 시험 산포 ' + fmtF(100 * Math.sqrt(C.s2), 1) + ' %';
    }
    var bad = [];
    Dg.status.forEach(function (st, i) { if (st !== 'used' && st !== 'missing') bad.push((i + 1) + '번 (' + Dg.note[i] + ')'); });
    if (bad.length) s += '\n제외 : ' + bad.join(', ');
    var A = airRatio(X, Cfg);
    if (A.n > 0) s += ' · 15 m 거리 ' + A.n + '건 (지상활주의 ' + fmtF(A.r, 2) + '배)';
    if (A.bad.length) s += '\n15 m 거리 확인 : ' + A.bad.join(', ') + '번 (지상활주보다 짧거나 같음, 계산에서 뺌)';
    return s;
  }

  // ---------------------------------------------------------------- 설정·처음 값
  function defaultCfg() {
    return { MaxDistance: 450, Confidence: 0.95, WeightStep: 0.1, ExtrapSpanRatio: 0.25, TempRange: [-32, 43],
             ColdSlopeUncert: 0.25, UseTestCorr: true, TestPriorSD: 0.05, TestPriorDof: 3, TransferFromA: true,
             TrendMinN: 8, TransferUncert: 0.03, VS_kmh: 140, VS_RefWeight: 1675, VLOFFactor: 1.1, VLOFAdd_kmh: 5,
             WindExp: 1.85, MaxWind_ms: 10, WarnWind_ms: 2.5, MaxSlope_pct: 2, AutoOutlier: true, OutlierK: 3,
             WindRefHeight_m: 2, HeadwindFactor: 0, TailwindFactor: 1.5, RunwayLength: 0, BrakeDecel: 2.5,
             AbortReact_s: 2, VRfRatio: 1.0, LinkDelay_s: 0.5, SpinDown_s: 1, ConfigTime_s: 0, TableExact: true,
             // 계층 보정
             HierAircraftSD: 0.03, HierTailSD: 0.02, HierSortieSD: 0.02, HierDriftSD: 0.02, HierPriorDof: 1, DriftTau_days: 180,
             Events: [],                     // 정비 사건 : 한 줄 = ['A', '1호기', '2026-03-02', '엔진 교체']
             // 방식 비교
             CompareMode: 'auto', CompareMinTrain: 10, CompareMinEval: 10, CompareCurrent: 'legacy',
             CompareMinGain: 0.05, CompareAlpha: 0.10, CoverAlpha: 0.20,
             // 예측 기록 감시 · 몬테카를로
             CusumK: 0.5, CusumH: 6, MC_N: 4000, MC_Seed: 12345 };
  }
  var CFG_SPEC = [
    ['MaxDistance', '허용 이륙거리 (지상활주)', 'm', [10, 10000], 'judge', '만족/초과를 나누는 기준 (10 ~ 10000)'],
    ['RunwayLength', '가용 활주로 (0 = 안 봄)', 'm', [0, 20000], 'judge', '가속-정지가 이보다 길면 빨간 글씨 (0 ~ 20000)'],
    ['BrakeDecel', '제동 감속도 (시험값)', 'm/s²', [0.1, 20], 'asd', '제동 시험에서 얻은 평균 감속도 (0.1 ~ 20)'],
    ['AbortReact_s', '고장 인지·판단 시간', '초', [0, 30], 'asd', '조종자·시스템이 고장을 알아채고 중단 명령을 낼 때까지 (0 ~ 30)'],
    ['LinkDelay_s', '데이터링크 지연', '초', [0, 10], 'asd', '지상통제소 명령이 기체에 닿기까지 (0 ~ 10)'],
    ['SpinDown_s', '엔진 출력 감소 시간', '초', [0, 30], 'asd', '엔진 추력이 줄어드는 동안 제동 전 속도 유지로 봄 (0 ~ 30)'],
    ['ConfigTime_s', '형상 변경 시간', '초', [0, 30], 'asd', '드래그 슈트 등 형상 바꾸는 시간, 없으면 0 (0 ~ 30)'],
    ['VRfRatio', 'VRf / 이륙속도', '배', [0.5, 1], 'asd', '엔진 고장을 알아채는 속도 VRf ÷ 이륙속도. 1 = 이륙속도에서 고장 (0.5 ~ 1)']
  ].map(function (c) { return { f: c[0], lab: c[1], unit: c[2], lim: c[3], group: c[4], tip: c[5] }; });
  function mergeCfg(old) {
    var C = defaultCfg();
    if (old) Object.keys(old).forEach(function (k) { if (old[k] !== null && old[k] !== undefined) C[k] = old[k]; });
    if (!Array.isArray(C.TempRange)) C.TempRange = [-32, 43];
    C.Events = normEvents(C.Events);
    C.CompareCurrent = normMethod(C.CompareCurrent);
    return C;
  }
  function factoryRef() {
    var W = [1675, 1625, 1575, 1525, 1475], T = [15, 25, 35, 43, 45];
    var DA = [[377, 403, 431, 454, 459], [355, 380, 406, 427, 432], [333, 357, 381, 401, 406],
              [312, 334, 357, 376, 381], [292, 313, 334, 352, 356]];
    var names = ['A 무인기', 'B 무인기', 'C 무인기'];
    return names.map(function (nm, k) {
      var D = [];
      for (var j = 0; j < T.length; j++) for (var i = 0; i < W.length; i++) D.push(DA[i][j] + 10 * k);
      return { Name: nm, Weight: W.slice(), Temp: T.slice(), PAlt: [0], Distance: D,
               VWeight: [1475, 1525, 1575, 1625, 1675], VLOF: [131.4, 133.6, 135.8, 137.9, 140],
               D15: D.map(function () { return null; }) };
    });
  }
  function condLimits(M, Cfg) {
    var L = { PA: [-500, 5000], QNH: [900, 1080], RH: [0, 100], W: [0, 5000] };
    if (M && M.ok) L.W = M.wLim.slice();
    if (Cfg) { L.T = Cfg.TempRange.slice(); L.Slope = [-Cfg.MaxSlope_pct, Cfg.MaxSlope_pct]; L.Wind = [-Cfg.MaxWind_ms, Cfg.MaxWind_ms]; }
    return L;
  }

  // ================================================================ 날짜 (MATLAB datenum 과 같은 날 번호)
  var DN1970 = 719529;                   // datenum(1970, 1, 1)
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function datenum(y, m, d) { return Math.round(Date.UTC(y, m - 1, d) / 86400000) + DN1970; }
  function eomday(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function dateStr(dn) {
    var t = new Date((Math.floor(dn) - DN1970) * 86400000);
    return t.getUTCFullYear() + '-' + p2(t.getUTCMonth() + 1) + '-' + p2(t.getUTCDate());
  }
  function todayNum(now) { now = now || new Date(); return datenum(now.getFullYear(), now.getMonth() + 1, now.getDate()); }
  function issuedStr(now) {             // 예측 기록 시각 'yyyy-mm-dd HH:MM' (이 컴퓨터 시각)
    now = now || new Date();
    return now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate()) + ' ' + p2(now.getHours()) + ':' + p2(now.getMinutes());
  }
  function parseIssued(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(String(s || '').trim());
    if (!m) return NaN;
    return datenum(+m[1], +m[2], +m[3]) + (+m[4]) / 24 + (+m[5]) / 1440;
  }
  // 날짜 -> { d : 날 번호 (없으면 NaN), bad : 읽을 수 없음 }. TakeoffLearn.parseDate 와 같은 형식
  function parseDate(s) {
    var NO = { d: NaN, bad: false }, BAD = { d: NaN, bad: true };
    if (s === null || s === undefined) return NO;
    if (Array.isArray(s)) { if (!s.length) return NO; if (s.length > 1) return BAD; s = s[0]; }
    if (typeof s === 'number' || typeof s === 'boolean') {
      var x = Number(s);
      if (!isFinite(x)) return NO;
      if (x >= 20000 && x < 80000) return { d: Math.floor(x) + 693960, bad: false };
      if (x >= 700000 && x < 800000) return { d: Math.floor(x), bad: false };
      if (x >= 19000101 && x <= 21001231 && x === Math.round(x)) {
        var y = Math.floor(x / 1e4), m = Math.floor((x % 1e4) / 100), dd = x % 100;
        if (m >= 1 && m <= 12 && dd >= 1 && dd <= eomday(y, m)) return { d: datenum(y, m, dd), bad: false };
        return BAD;
      }
      return BAD;
    }
    s = String(s).trim();
    if (!s) return NO;
    var tk = /^(\d{4})\s*(?:-|\.|\/|년)?\s*(\d{1,2})\s*(?:-|\.|\/|월)?\s*(\d{1,2})\s*(?:일|\.)?(?:\s.*)?$/.exec(s);
    if (tk) {
      var Y = +tk[1], Mo = +tk[2], D = +tk[3];
      if (Y >= 1900 && Y <= 2100 && Mo >= 1 && Mo <= 12 && D >= 1 && D <= eomday(Y, Mo)) return { d: datenum(Y, Mo, D), bad: false };
    }
    if (/^\d+(\.\d+)?$/.test(s)) return parseDate(Number(s));
    return BAD;
  }

  // ================================================================ 숫자 글자 (MATLAB sprintf)
  function fmtGp(v, p) {                // %.{p}g
    if (isNaN(v)) return 'NaN';
    if (!isFinite(v)) return v > 0 ? 'Inf' : '-Inf';
    if (v === 0) return Object.is(v, -0) ? '-0' : '0';
    var e = v.toExponential(p - 1), k = e.indexOf('e'), X = +e.slice(k + 1), man = e.slice(0, k);
    if (X < -4 || X >= p) {
      if (man.indexOf('.') >= 0) man = man.replace(/0+$/, '').replace(/\.$/, '');
      return man + 'e' + (X < 0 ? '-' : '+') + p2(Math.abs(X));
    }
    var f = v.toFixed(Math.max(0, p - 1 - X));
    if (f.indexOf('.') >= 0) f = f.replace(/0+$/, '').replace(/\.$/, '');
    return f;
  }
  function pad(s, w) { s = String(s); while (s.length < w) s = ' ' + s; return s; }
  function fmtS(v, d) { return (v >= 0 || isNaN(v) ? '+' : '') + fmtF(v, d); }       // %+.{d}f

  // ================================================================ 시험 묶음·호기·정비 사건
  function infoRow(r) {
    var o = [];
    for (var j = 0; j < 6; j++) { var v = r && r[j]; o.push(v === null || v === undefined ? '' : String(v).trim()); }
    return o;
  }
  function tailKey(k, tail) {
    tail = tail === null || tail === undefined ? '' : String(tail);
    if (!tail) return '';
    if (typeof k === 'string') k = acIndex(k);
    return AC[k] + '|' + tail;
  }
  function tailOfKey(key) { key = String(key || ''); var i = key.indexOf('|'); return i < 0 ? key : key.slice(i + 1); }
  function eventKey(ev) { return String(ev[0] === undefined || ev[0] === null ? '' : ev[0]).trim().toUpperCase() + '|' + String(ev[1] === undefined || ev[1] === null ? '' : ev[1]).trim(); }
  function normEvents(E) {
    if (!Array.isArray(E)) return [];
    return E.filter(Array.isArray).map(function (r) {
      var o = [];
      for (var j = 0; j < 4; j++) { var v = r[j]; o.push(v === null || v === undefined ? '' : (typeof v === 'number' && j === 2 && fin(parseDate(v).d)) ? dateStr(parseDate(v).d) : String(v)); }
      return o;
    });
  }
  function acIndex(a) {
    if (typeof a === 'number') return a;
    var i = AC.indexOf(String(a || '').trim().toUpperCase());
    if (i < 0) throw new Error('무인기 이름은 A, B, C 중 하나여야 합니다: ' + a);
    return i;
  }
  function testSet(Tests, Info, k) {
    var X = ((Tests && Tests[k]) || []).map(normRow), n = X.length, I0 = (Info && Info[k]) || [], I = [];
    var d = [], bad = [], key = [];
    for (var i = 0; i < n; i++) {
      I.push(infoRow(I0[i]));
      var pd = parseDate(I[i][1]);
      d.push(pd.d); bad.push(pd.bad); key.push(tailKey(k, I[i][2]));
    }
    return { k: k, X: X, I: I, n: n, ID: I.map(function (r) { return r[0]; }), date: d, dateBad: bad,
             tail: I.map(function (r) { return r[2]; }), tailKey: key };
  }
  function trainOnly(Tests, keep) {
    return Tests.map(function (X, k) {
      return (X || []).map(function (x, i) { var r = normRow(x); if (keep[k] && !keep[k][i]) r[COL.Use] = 0; return r; });
    });
  }
  function testDates(Tests, Info) { return Tests.map(function (_, k) { return testSet(Tests, Info, k).date; }); }
  function trainBefore(Tests, D, d) {
    return trainOnly(Tests, D.map(function (dk) { return dk.map(function (x) { return x < d; }); }));
  }
  function checkInputs(Tests, Info, Cfg) {
    var W = { ok: true, nBadDate: 0, nNoDate: 0, nNoTail: 0, nNoSortie: 0, nBadEvent: 0, nEventNoTail: 0, nSortieMixed: 0, n: 0, lines: [] };
    var badList = [], tailsSeen = [], mixList = [];
    for (var k = 0; k < Tests.length; k++) {
      var St = testSet(Tests, Info, k), X = St.X, n = St.n;
      if (n === 0) continue;
      W.n += n;
      for (var i = 0; i < n; i++) {
        if (St.dateBad[i]) { W.nBadDate++; badList.push(AC[k] + ' ' + (i + 1) + '번 "' + St.I[i][1] + '"'); }
        else if (!fin(St.date[i])) W.nNoDate++;
        if (!St.tailKey[i]) W.nNoTail++; else tailsSeen.push(St.tailKey[i]);
        if (!(X[i][COL.Sortie] > 0)) W.nNoSortie++;
      }
      var sn = uniqueSorted(X.map(function (x) { return x[COL.Sortie]; }).filter(function (s) { return s > 0; }));
      sn.forEach(function (s) {
        var r = []; X.forEach(function (x, q) { if (x[COL.Sortie] === s) r.push(q); });
        var dset = {}, tset = {};
        r.forEach(function (q) { dset[fin(St.date[q]) ? St.date[q] : -1] = 1; tset[St.tailKey[q]] = 1; });
        if (Object.keys(dset).length > 1 || Object.keys(tset).length > 1) { W.nSortieMixed++; mixList.push(AC[k] + ' 회차 ' + fmtG(s)); }
      });
    }
    var E = normEvents(Cfg.Events);
    E.forEach(function (ev, e) {
      var pd = parseDate(ev[2]), okAc = AC.indexOf(String(ev[0]).trim().toUpperCase()) >= 0;
      if (pd.bad || !fin(pd.d) || !okAc || !String(ev[1]).trim()) {
        W.nBadEvent++;
        W.lines.push('오류 : 정비 사건 ' + (e + 1) + '번 (' + ev[0] + ' / ' + ev[1] + ' / ' + ev[2] + ') 을 읽을 수 없어 무시합니다.');
      } else if (W.n > 0 && tailsSeen.indexOf(eventKey(ev)) < 0) {
        W.nEventNoTail++;
        W.lines.push('주의 : 정비 사건 ' + (e + 1) + '번의 호기 "' + ev[0] + ' ' + ev[1] + '" 가 시험 기록에 없습니다 (철자·띄어쓰기 확인. 이대로면 이 사건은 아무 시험에도 적용되지 않음)');
      }
    });
    if (W.nBadDate > 0) W.lines.push('오류 : 날짜를 읽을 수 없는 시험 ' + W.nBadDate + '건 (날짜 없음으로 처리) : ' + badList.slice(0, 5).join(', '));
    if (W.nNoDate > 0) W.lines.push('주의 : 날짜가 빈 시험 ' + W.nNoDate + ' / ' + W.n + '건 (시간 변화 학습에서 빠짐)');
    if (W.nNoTail > 0) W.lines.push('주의 : 호기가 빈 시험 ' + W.nNoTail + ' / ' + W.n + '건 (호기 차이 학습에서 빠짐)');
    if (W.nNoSortie > 0) W.lines.push('주의 : 회차 번호가 없는 시험 ' + W.nNoSortie + ' / ' + W.n + '건 (새 방식은 같은 날·같은 호기 시험을 한 회차로, 기존 방식은 각각 다른 회차로 처리)');
    if (W.nSortieMixed > 0) W.lines.push('주의 : 같은 회차 번호가 여러 날짜나 호기에 걸쳐 있음 ' + W.nSortieMixed + '건 (' + mixList.slice(0, 5).join(', ') + '). 새 방식은 날짜·호기로 나눠 보지만 기존 방식은 한 회차로 합침. 회차 번호를 겹치지 않게 매기세요');
    W.ok = W.nBadDate === 0 && W.nBadEvent === 0;
    return W;
  }

  // ================================================================ 작은 행렬 (계층 보정)
  function zerosM(n, m) { var A = []; for (var i = 0; i < n; i++) A.push(new Array(m).fill(0)); return A; }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function cholL(A) {                   // 아래 삼각 L (L L' = A), 양의 정부호가 아니면 null
    var n = A.length, L = zerosM(n, n);
    for (var j = 0; j < n; j++) {
      var Lj = L[j], s = A[j][j];
      for (var k = 0; k < j; k++) s -= Lj[k] * Lj[k];
      if (!(s > 0)) return null;
      var d = Math.sqrt(s); Lj[j] = d;
      for (var i = j + 1; i < n; i++) {
        var Li = L[i], t = A[i][j];
        for (k = 0; k < j; k++) t -= Li[k] * Lj[k];
        Li[j] = t / d;
      }
    }
    return L;
  }
  function lsolve(L, b) {               // L x = b
    var n = L.length, x = new Array(n);
    for (var i = 0; i < n; i++) { var s = b[i], Li = L[i]; for (var k = 0; k < i; k++) s -= Li[k] * x[k]; x[i] = s / Li[i]; }
    return x;
  }
  function ltsolve(L, b) {              // L' x = b
    var n = L.length, x = new Array(n);
    for (var i = n - 1; i >= 0; i--) { var s = b[i]; for (var k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
    return x;
  }
  function colOf(X, j) { return X.map(function (r) { return r[j]; }); }
  function gaussSolve(A, b) {           // 작은 정사각 A x = b (부분 피벗)
    var n = A.length, M = A.map(function (r, i) { return r.slice().concat([b[i]]); });
    for (var c = 0; c < n; c++) {
      var pv = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[pv][c])) pv = r;
      var t = M[c]; M[c] = M[pv]; M[pv] = t;
      for (r = c + 1; r < n; r++) { var f = M[r][c] / M[c][c]; for (var q = c; q <= n; q++) M[r][q] -= f * M[c][q]; }
    }
    var x = new Array(n);
    for (var i = n - 1; i >= 0; i--) { var s = M[i][n]; for (var k = i + 1; k < n; k++) s -= M[i][k] * x[k]; x[i] = s / M[i][i]; }
    return x;
  }
  function invSmall(A) {
    var n = A.length, Ai = zerosM(n, n);
    for (var c = 0; c < n; c++) { var e = new Array(n).fill(0); e[c] = 1; var x = gaussSolve(A, e); for (var r = 0; r < n; r++) Ai[r][c] = x[r]; }
    return Ai;
  }
  function epsOf(x) { x = Math.abs(x); if (x === 0) return 4.9406564584124654e-324; if (!isFinite(x)) return NaN; return Math.pow(2, Math.floor(Math.log2(x)) - 52); }
  // MATLAB fminsearch (Lagarias 등의 Nelder-Mead : 반사 1, 확장 2, 수축 0.5, 축소 0.5, 처음 꼭짓점 5 % / 0.00025)
  function fminsearch(f, x0, opt) {
    var n = x0.length, maxfun = opt.MaxFunEvals, maxit = opt.MaxIter, tolx = opt.TolX, tolf = opt.TolFun;
    var v = [x0.slice()], fv = [f(x0)], j, i;
    for (j = 0; j < n; j++) {
      var y = x0.slice();
      y[j] = y[j] !== 0 ? 1.05 * y[j] : 0.00025;
      v.push(y); fv.push(f(y));
    }
    function sortS() {
      var o = fv.map(function (_, q) { return q; }).sort(function (a, b) { return fv[a] - fv[b] || a - b; });
      v = o.map(function (q) { return v[q]; }); fv = o.map(function (q) { return fv[q]; });
    }
    sortS();
    var evals = n + 1, it = 1;
    while (evals < maxfun && it < maxit) {
      var df = 0, dx = 0;
      for (j = 1; j <= n; j++) { df = Math.max(df, Math.abs(fv[0] - fv[j])); for (i = 0; i < n; i++) dx = Math.max(dx, Math.abs(v[j][i] - v[0][i])); }
      if (df <= Math.max(tolf, 10 * epsOf(fv[0])) && dx <= Math.max(tolx, 10 * epsOf(Math.max.apply(null, v[0])))) break;
      var xbar = new Array(n).fill(0);
      for (j = 0; j < n; j++) for (i = 0; i < n; i++) xbar[i] += v[j][i] / n;
      var last = v[n], comb = function (a, b) { return xbar.map(function (xb, q) { return a * xb + b * last[q]; }); };
      var xr = comb(2, -1), fxr = f(xr); evals++;
      var shrink = false;
      if (fxr < fv[0]) {
        var xe = comb(3, -2), fxe = f(xe); evals++;
        if (fxe < fxr) { v[n] = xe; fv[n] = fxe; } else { v[n] = xr; fv[n] = fxr; }
      } else if (fxr < fv[n - 1]) { v[n] = xr; fv[n] = fxr; }
      else if (fxr < fv[n]) {
        var xc = comb(1.5, -0.5), fxc = f(xc); evals++;
        if (fxc <= fxr) { v[n] = xc; fv[n] = fxc; } else shrink = true;
      } else {
        var xcc = comb(0.5, 0.5), fxcc = f(xcc); evals++;
        if (fxcc < fv[n]) { v[n] = xcc; fv[n] = fxcc; } else shrink = true;
      }
      if (shrink) {
        for (j = 1; j <= n; j++) { v[j] = v[j].map(function (x, q) { return v[0][q] + 0.5 * (x - v[0][q]); }); fv[j] = f(v[j]); }
        evals += n;
      }
      sortS();
      it++;
    }
    return { x: v[0], fval: fv[0], flag: evals >= maxfun || it >= maxit ? 0 : 1 };
  }

  // ================================================================ 계층 보정 (TakeoffLearn.poolTests ... hierCr)
  function poolTests(Ms, Tests, Info, Cfg) {
    var P = { n: 0, ac: [], row: [], W: [], T: [], PA: [], Teq: [], r: [], ad: [], S0: [], date: [], tailKey: [], sortieRaw: [], Sm: [], id: [] };
    for (var k = 0; k < Ms.length; k++) {
      if (!Ms[k].ok || k >= Tests.length || !Tests[k] || !Tests[k].length) continue;
      var X = Tests[k].map(effRow), Dg = reduceTests(Ms[k], X, Cfg), St = testSet(Tests, Info, k);
      for (var i = 0; i < X.length; i++) {
        if (!Dg.used[i]) continue;
        P.ac.push(k); P.row.push(i); P.W.push(X[i][COL.W]); P.T.push(X[i][COL.T]); P.PA.push(X[i][COL.PA]);
        P.Teq.push(Dg.Teq[i]); P.r.push(Dg.r[i]); P.ad.push(Dg.ad[i]); P.S0.push(Dg.Sstd[i]); P.date.push(St.date[i]);
        P.tailKey.push(St.tailKey[i]); P.sortieRaw.push(X[i][COL.Sortie]); P.Sm.push(X[i][COL.Ground]); P.id.push(St.ID[i]);
      }
    }
    var n = P.n = P.ac.length;
    if (n === 0) return P;
    P.aref = Math.exp(mean(P.ad.map(Math.log)));
    P.ru = P.r.map(function (r, i) { return shiftAccel(r, P.ad[i], P.aref, ACCEL_FLOOR).r2; });
    var keys = P.tailKey.filter(function (s) { return s !== ''; }).sort();
    P.tailKeys = keys.filter(function (s, i) { return i === 0 || s !== keys[i - 1]; });
    P.tail = P.tailKey.map(function (s) { return s ? P.tailKeys.indexOf(s) + 1 : 0; });
    P.Events = normEvents(Cfg.Events);
    P.seg = P.tail.map(function (t, i) { return segmentOf(t, P.tailKey[i], P.date[i], P.Events); });
    var sk = [];
    for (i = 0; i < n; i++) {
      var s = P.sortieRaw[i] > 0 ? P.sortieRaw[i] : 0;
      if (fin(P.date[i])) sk.push((P.ac[i] + 1) + '|' + P.tailKey[i] + '|' + P.date[i] + '|' + fmtG(s));
      else if (P.sortieRaw[i] > 0) sk.push((P.ac[i] + 1) + '|' + P.tailKey[i] + '|-|' + fmtG(s));
      else sk.push('one|' + (i + 1));
    }
    var us = sk.slice().sort().filter(function (s, q, a) { return q === 0 || s !== a[q - 1]; });
    P.sortie = sk.map(function (s) { return us.indexOf(s) + 1; });
    return P;
  }
  function segmentOf(ti, key, d, E) {
    if (ti <= 0) return 0;
    var cnt = 0, nEv = 0;
    for (var e = 0; e < E.length; e++) {
      if (eventKey(E[e]) !== key) continue;
      var de = parseDate(E[e][2]).d;
      if (!fin(de)) continue;
      nEv++;
      if (fin(d) && de <= d) cnt++;
    }
    return nEv > 0 && !fin(d) ? ti * 1000 + 999 : ti * 1000 + cnt + 1;
  }
  function hierUnitK(A, B, tau) {
    var nA = A.ac.length, nB = B.ac.length, K = { aircraft: zerosM(nA, nB), tail: zerosM(nA, nB), sortie: zerosM(nA, nB), drift: zerosM(nA, nB) };
    for (var i = 0; i < nA; i++) for (var j = 0; j < nB; j++) {
      K.aircraft[i][j] = A.ac[i] === B.ac[j] ? 1 : 0;
      var ts = A.seg[i] === B.seg[j] && A.seg[i] > 0 && B.seg[j] > 0;
      K.tail[i][j] = ts ? 1 : 0;
      K.sortie[i][j] = A.sortie[i] === B.sortie[j] && A.sortie[i] > 0 && B.sortie[j] > 0 ? 1 : 0;
      K.drift[i][j] = ts && fin(A.date[i]) && fin(B.date[j]) ? Math.exp(-Math.abs(A.date[i] - B.date[j]) / tau) : 0;
    }
    return K;
  }
  function hierKernels(P, Cfg) {
    var K = hierUnitK(P, P, Cfg.DriftTau_days), out = { Ks: [K.aircraft], names: ['aircraft'], s0: [Cfg.HierAircraftSD], nu: [Cfg.HierPriorDof] };
    if (P.tail.some(function (t) { return t > 0; })) { out.Ks.push(K.tail); out.names.push('tail'); out.s0.push(Cfg.HierTailSD); out.nu.push(Cfg.HierPriorDof); }
    var cnt = {}; P.sortie.forEach(function (s) { cnt[s] = (cnt[s] || 0) + 1; });
    if (Object.keys(cnt).some(function (s) { return cnt[s] >= 2; })) { out.Ks.push(K.sortie); out.names.push('sortie'); out.s0.push(Cfg.HierSortieSD); out.nu.push(Cfg.HierPriorDof); }
    var anyD = false;
    for (var i = 0; i < P.n && !anyD; i++) for (var j = 0; j < P.n; j++) if (i !== j && K.drift[i][j] > 0) { anyD = true; break; }
    if (anyD) { out.Ks.push(K.drift); out.names.push('drift'); out.s0.push(Cfg.HierDriftSD); out.nu.push(Cfg.HierPriorDof); }
    return out;
  }
  function hierV(Ks, th) {
    var s2 = th.map(function (t) { return Math.exp(2 * t); }), n = Ks[0].length, V = zerosM(n, n), se = s2[s2.length - 1];
    for (var i = 0; i < n; i++) {
      var Vi = V[i];
      for (var j = 0; j < n; j++) { var s = i === j ? se : 0; for (var c = 0; c < Ks.length; c++) s += s2[c] * Ks[c][i][j]; Vi[j] = s; }
    }
    return { V: V, s2: s2 };
  }
  var TH_LO = Math.log(1e-4);
  function hierNLP(th, y, X, Ks, s0, nu, nue, se0) {
    th = th.map(function (t) { return Math.min(Math.max(t, TH_LO), 0); });
    var hv = hierV(Ks, th), L = cholL(hv.V);
    if (!L) return 1e10;
    var p = X[0].length, Xi = [], j, a;
    for (j = 0; j < p; j++) Xi.push(lsolve(L, colOf(X, j)));
    var yi = lsolve(L, y), A = zerosM(p, p), rhs = [];
    for (a = 0; a < p; a++) { for (j = 0; j < p; j++) A[a][j] = dot(Xi[a], Xi[j]); rhs.push(dot(Xi[a], yi)); }
    var La = cholL(A);
    if (!La) return 1e10;
    var b = ltsolve(La, lsolve(La, rhs)), rr = yi.slice();
    for (j = 0; j < p; j++) for (var i = 0; i < rr.length; i++) rr[i] -= Xi[j][i] * b[j];
    var ll = -0.5 * dot(rr, rr);
    for (i = 0; i < L.length; i++) ll -= Math.log(L[i][i]);
    for (i = 0; i < p; i++) ll -= Math.log(La[i][i]);
    var nuv = nu.concat([nue]), sv = s0.concat([se0]), lp = 0;
    for (i = 0; i < nuv.length; i++) lp += -(nuv[i] / 2) * Math.log(hv.s2[i]) - nuv[i] * sv[i] * sv[i] / (2 * hv.s2[i]);
    return -(ll + lp);
  }
  function trendFits(X) { var n = X.length, p = X[0].length; return p === 1 || (n >= p + 3 && rankOf(X) >= p); }
  function hierCV(P, y, X, Ks, th) {
    var n = y.length, V = hierV(Ks, th).V, G = Math.max.apply(null, P.sortie), p = X[0].length, err = new Array(n).fill(NaN);
    for (var f = 1; f <= G; f++) {
      var ho = [], tr = [];
      for (var i = 0; i < n; i++) (P.sortie[i] === f ? ho : tr).push(i);
      if (!ho.length) continue;
      var Xt = tr.map(function (q) { return X[q]; });
      if (tr.length < p + 1 || rankOf(Xt) < p) continue;
      var Lt = cholL(tr.map(function (a) { return tr.map(function (b) { return V[a][b]; }); }));
      if (!Lt) continue;
      var Xi = [], j;
      for (j = 0; j < p; j++) Xi.push(lsolve(Lt, colOf(Xt, j)));
      var yt = tr.map(function (q) { return y[q]; }), yi = lsolve(Lt, yt), A = zerosM(p, p), rhs = [];
      for (var a = 0; a < p; a++) { for (j = 0; j < p; j++) A[a][j] = dot(Xi[a], Xi[j]); rhs.push(dot(Xi[a], yi)); }
      var b = gaussSolve(A, rhs), res = ltsolve(Lt, lsolve(Lt, yt.map(function (v, q) { return v - dot(Xt[q], b); })));
      ho.forEach(function (h) {
        var pr = dot(X[h], b);
        for (var q = 0; q < tr.length; q++) pr += V[h][tr[q]] * res[q];
        err[h] = y[h] - pr;
      });
    }
    var ok = err.filter(fin);
    return ok.length ? Math.sqrt(mean(ok.map(function (e) { return e * e; }))) : Infinity;
  }
  var HIER_OPT = { MaxFunEvals: 800, MaxIter: 800, TolX: 1e-3, TolFun: 1e-5 };
  // opt.fixed = { terms, th } (점검용) : 최적화 없이 그 추세식·산포로 계산 (MATLAB 결과와 식을 정확히 맞춰 보려고)
  function hierFit(P, Cfg, th0, opt) {
    var H = { ok: false, msg: '', n: P.n, warn: [] }, fixed = opt && opt.fixed;
    if (P.n < 3) { H.msg = '사용 시험 ' + P.n + '건 (계층 보정은 3건 이상 필요)'; return H; }
    var y = P.ru, n = P.n, KK = hierKernels(P, Cfg), Ks = KK.Ks, Wc = mean(P.W), Tc = mean(P.Teq);
    var sets = fixed ? [fixed.terms.slice()] : n >= Cfg.TrendMinN ? [[], ['w'], ['t'], ['w', 't']] : [[]];
    var nth = Ks.length + 1;
    if (!th0 || th0.length !== nth) th0 = KK.s0.concat([Cfg.TestPriorSD]).map(Math.log);
    var fits = [];
    sets.forEach(function (st) {
      var X = P.W.map(function (w, i) { return trendDesign(st, w, P.Teq[i], Wc, Tc); });
      if (!trendFits(X)) return;
      var fobj = function (t) { return hierNLP(t, y, X, Ks, KK.s0, KK.nu, Cfg.TestPriorDof, Cfg.TestPriorSD); };
      var r = fixed ? { x: fixed.th.slice(), flag: 1 } : fminsearch(fobj, th0, HIER_OPT);
      if (r.flag !== 1) r = fminsearch(fobj, r.x.map(function (t) { return t + 0.1; }), HIER_OPT);
      var th = r.x.map(function (t) { return Math.min(Math.max(t, TH_LO), 0); });
      fits.push({ st: st, p: X[0].length, th: th, cv: hierCV(P, y, X, Ks, th), X: X, flag: r.flag });
    });
    var F = fits[pickModel(fits.map(function (f) { return f.cv; }), fits.map(function (f) { return f.p; }))];
    var hv = hierV(Ks, F.th), L = cholL(hv.V), X = F.X, p = F.p, Xi = [], j, a;
    if (!L) { H.msg = '공분산 행렬 오류'; return H; }
    for (j = 0; j < p; j++) Xi.push(lsolve(L, colOf(X, j)));
    var yi = lsolve(L, y), XtX = zerosM(p, p), Xty = [];
    for (a = 0; a < p; a++) { for (j = 0; j < p; j++) XtX[a][j] = dot(Xi[a], Xi[j]); Xty.push(dot(Xi[a], yi)); }
    var A = invSmall(XtX), b = A.map(function (r) { return dot(r, Xty); });
    var alpha = ltsolve(L, lsolve(L, y.map(function (v, i) { return v - dot(X[i], b); })));
    var s2 = hv.s2, sig = { aircraft: 0, tail: 0, sortie: 0, drift: 0, resid: Math.sqrt(s2[s2.length - 1]) };
    KK.names.forEach(function (nm, c) { sig[nm] = Math.sqrt(s2[c]); });
    var nEff = uniqueSorted(P.sortie).length;
    H.ok = true;
    if (F.flag !== 1) H.warn.push('산포 추정이 수렴하지 않음 (결과를 그대로 믿지 마세요)');
    var allNames = KK.names.concat(['resid']), hiB = allNames.filter(function (_, c) { return F.th[c] >= Math.log(0.5); });
    if (hiB.length) H.warn.push('산포 추정이 비정상적으로 큼 (50% 이상) : ' + hiB.join(', '));
    H.names = KK.names; H.th = F.th; H.sig = sig; H.terms = F.st; H.p = p; H.cv = F.cv; H.beta = b; H.A = A; H.L = L;
    H.alpha = alpha; H.X = X; H.Wc = Wc; H.Tc = Tc; H.aref = P.aref;
    H.pts = { ac: P.ac, seg: P.seg, sortie: P.sortie, date: P.date };
    H.tailKeys = P.tailKeys; H.Events = P.Events; H.nSortie = nEff;
    H.dof = Cfg.TestPriorDof + Math.max(nEff - p, 0);
    H.s2new = sig.sortie * sig.sortie + sig.resid * sig.resid;
    H.tau = Cfg.DriftTau_days; H.model = '계층 (' + trendName(F.st) + ')';
    return H;
  }
  function hierCov(H, k, tailName, d0) {
    var s = H.sig, tn = String(tailName === null || tailName === undefined ? '' : tailName).trim();
    var key = tn ? tailKey(k, tn) : '', ti = key ? H.tailKeys.indexOf(key) + 1 : 0;
    var seg0 = segmentOf(ti, key, d0, H.Events);
    var K = hierUnitK({ ac: [k], seg: [seg0], sortie: [0], date: [d0] }, H.pts, H.tau);
    var c0 = K.aircraft[0].map(function (_, j) {
      return s.aircraft * s.aircraft * K.aircraft[0][j] + s.tail * s.tail * K.tail[0][j] + s.sortie * s.sortie * K.sortie[0][j] + s.drift * s.drift * K.drift[0][j];
    });
    return { c0: c0, c00: s.aircraft * s.aircraft + s.tail * s.tail + s.drift * s.drift };
  }
  function hierCr(H, k, tailName, dateIn) {
    var Cr = emptyCorr();
    if (!H.ok) return Cr;
    var d0 = parseDate(dateIn).d, cv = hierCov(H, k, tailName, d0), c0 = cv.c0;
    var w = ltsolve(H.L, lsolve(H.L, c0)), p = H.p, A = H.A, i, j;
    var g = []; for (j = 0; j < p; j++) g.push(dot(colOf(H.X, j), w));
    var Ag = A.map(function (r) { return dot(r, g); }), bq = Ag.map(function (v) { return -v; });
    var K = cv.c00 - dot(c0, w) + dot(g, Ag);
    var Q = zerosM(p, p);
    for (i = 0; i < p; i++) for (j = 0; j < p; j++) Q[i][j] = A[i][j] + (i === 0 ? bq[j] : 0) + (j === 0 ? bq[i] : 0) + (i === 0 && j === 0 ? K : 0);
    for (i = 0; i < p; i++) for (j = 0; j < i; j++) { var m = (Q[i][j] + Q[j][i]) / 2; Q[i][j] = m; Q[j][i] = m; }
    var beta = H.beta.slice(); beta[0] += dot(c0, H.alpha);
    Cr.on = true; Cr.kind = 'regress'; Cr.n = H.n; Cr.beta = beta; Cr.terms = H.terms; Cr.Wc = H.Wc; Cr.Tc = H.Tc;
    Cr.s2 = H.s2new; Cr.deff = 1; Cr.XtXi = Q.map(function (r) { return r.map(function (v) { return v / H.s2new; }); });
    Cr.m = beta[0]; Cr.varM = Q[0][0]; Cr.dof = H.dof; Cr.extra = 0; Cr.aref = H.aref; Cr.model = H.model;
    Cr.sb = H.sig.sortie; Cr.sw = H.sig.resid;
    var tn = String(tailName === null || tailName === undefined ? '' : tailName);
    Cr.src = '계층 보정 (전체 시험 ' + H.n + '건, ' + AC[k] + ' ' + (tn ? tn : '호기 미지정') + ')';
    return Cr;
  }
  function normMethod(m) { return String(m || '').toLowerCase() === 'hier' ? 'hier' : 'legacy'; }
  function methodName(m) { return normMethod(m) === 'hier' ? '새 방식(계층)' : '기존 방식'; }
  function learnCorrM(Ms, Tests, Info, Cfg, k, tailName, dateIn, method) {
    method = normMethod(method === undefined || method === null || method === '' ? Cfg.CompareCurrent : method);
    if (method === 'legacy') return { Cr: legacyCorr(Ms, Tests, Cfg, k), H: null };
    var P = poolTests(Ms, Tests, Info || [], Cfg), H = hierFit(P, Cfg), Cr;
    if (H.ok) Cr = hierCr(H, k, tailName, dateIn);
    else { Cr = legacyCorr(Ms, Tests, Cfg, k); Cr.src = Cr.src + ' (계층 보정 불가: ' + H.msg + ')'; }
    return { Cr: Cr, H: H };
  }
  function learnCorr(Ref, Tests, Info, Cfg, k, tailName, dateIn, method) {
    return learnCorrM(buildModels(Ref, Cfg), Tests, Info, Cfg, k, tailName, dateIn, method).Cr;
  }
  // verdict 의 보정 고르기 : 보정 끔·기준자료 오류 -> 빈 보정, 아니면 C.Method (없으면 Cfg.CompareCurrent) 방식
  function verdictCorr(Ms, Tests, Info, Cfg, k, C) {
    var out = { Cr: emptyCorr(), note: '' };
    if (!Ms[k].ok || C.corrOn === false) return out;
    var m = normMethod(fieldOr(C, 'Method', Cfg.CompareCurrent));
    var tail = String(fieldOr(C, 'Tail', '')).trim(), d = fieldOr(C, 'Date', null);
    if (d === null || d === '') d = todayNum();
    out.Cr = learnCorrM(Ms, Tests, Info, Cfg, k, tail, d, m).Cr;
    if (m === 'hier' && !tail) out.note = '계층 보정 : 호기를 고르지 않아 무인기 수준 보정 (비행 전 예측은 호기별)';
    return out;
  }

  // ================================================================ 통계 보조
  function tcdf(t, v) {
    if (!isFinite(v) || v > 1e7) return 0.5 * erfc(-t / Math.SQRT2);
    if (isNaN(t)) return NaN;
    var tail = 0.5 * betainc(v / (v + t * t), v / 2, 0.5);
    return t > 0 ? 1 - tail : tail;
  }
  function tlogpdf(t, v) {
    if (!isFinite(v) || v > 1e7) return -0.5 * t * t - 0.5 * Math.log(2 * Math.PI);
    return lgamma((v + 1) / 2) - lgamma(v / 2) - 0.5 * Math.log(v * Math.PI) - (v + 1) / 2 * Math.log(1 + t * t / v);
  }
  function binomUpper(k, n, p) {
    if (k <= 0) return 1;
    var s = 0;
    for (var j = k; j <= n; j++) s += Math.exp(lgamma(n + 1) - lgamma(j + 1) - lgamma(n - j + 1) + j * Math.log(p) + (n - j) * Math.log(1 - p));
    return Math.min(s, 1);
  }
  function rand2(st, n) {
    var MOD = 2147483647;
    st = Math.round(Number(st));
    if (!isFinite(st)) st = 1;
    st = ((st % MOD) + MOD) % MOD;
    if (st === 0) st = 1;
    var u = new Array(n);
    for (var i = 0; i < n; i++) { st = (16807 * st) % MOD; u[i] = st / MOD; }
    return { u: u, st: st };
  }
  function randn2(st, n) {
    var r = rand2(st, 2 * n), z = new Array(n);
    for (var i = 0; i < n; i++) z[i] = Math.sqrt(-2 * Math.log(Math.max(r.u[i], 1e-12))) * Math.cos(2 * Math.PI * r.u[n + i]);
    return { z: z, st: r.st };
  }
  function quant(x, p) {
    var s = x.filter(function (v) { return !isNaN(v); }).sort(function (a, b) { return a < b ? -1 : a > b ? 1 : 0; }), n = s.length;
    return p.map(function (pp) {
      if (n === 0) return NaN;
      var h = (n - 1) * pp + 1, lo = Math.floor(h), hi = Math.min(lo + 1, n);
      if (h === lo || s[hi - 1] === s[lo - 1]) return s[lo - 1];
      if (s[hi - 1] === Infinity || s[hi - 1] === -Infinity) return s[hi - 1];
      return s[lo - 1] + (h - lo) * (s[hi - 1] - s[lo - 1]);
    });
  }

  // ================================================================ 방식 비교 (compareMethods)
  function scoreRows(S, St, Cfg) {
    var n = S.length, e = S.map(function (s, i) { return Math.log(s / St[i].Dc); }), sc = {};
    sc.rms = Math.sqrt(mean(e.map(function (v) { return v * v; })));
    sc.bias = mean(S.map(function (s, i) { return s / St[i].Dc - 1; }));
    sc.nExceed = S.filter(function (s, i) { return s > St[i].Dj; }).length;
    sc.margin = mean(St.map(function (x) { return x.Dj / x.Dc - 1; }));
    sc.logscore = mean(e.map(function (v, i) { return -(tlogpdf(v / St[i].sp, St[i].dof) - Math.log(St[i].sp)); }));
    sc.covP = binomUpper(sc.nExceed, n, 1 - Cfg.Confidence);
    sc.covFail = sc.covP < Cfg.CoverAlpha;
    return sc;
  }
  function pairedTest(S, SL, SH, grp) {
    var eL = S.map(function (s, i) { return Math.log(s / SL[i].Dc); }), eH = S.map(function (s, i) { return Math.log(s / SH[i].Dc); });
    var d = eH.map(function (h, i) { return h * h - eL[i] * eL[i]; }), ug = uniqueSorted(grp), sm = new Array(ug.length).fill(0), cn = new Array(ug.length).fill(0);
    grp.forEach(function (g, i) { var q = ug.indexOf(g); sm[q] += d[i]; cn[q]++; });
    var gm = sm.map(function (s, q) { return s / cn[q]; }), G = gm.length;
    var Pd = { G: G, nBetter: eH.filter(function (h, i) { return Math.abs(h) < Math.abs(eL[i]); }).length, t: NaN, pBetter: 1, pWorse: 1,
               gain: 1 - Math.sqrt(mean(eH.map(function (v) { return v * v; }))) / Math.sqrt(mean(eL.map(function (v) { return v * v; }))) };
    var sd = std1(gm);
    if (G >= 3 && sd > 0) { Pd.t = mean(gm) / (sd / Math.sqrt(G)); Pd.pBetter = tcdf(Pd.t, G - 1); Pd.pWorse = 1 - Pd.pBetter; }
    return Pd;
  }
  function decideMethod(C, Cfg) {
    var cur = normMethod(Cfg.CompareCurrent), L = C.legacy, H = C.hier, Pd = C.paired;
    if (C.n < Cfg.CompareMinEval) return { dec: cur, why: '평가 ' + C.n + '건 (' + Cfg.CompareMinEval + '건 미만), 자료가 더 쌓일 때까지 그대로' };
    if (H.nExceed > L.nExceed || H.covFail)
      return { dec: 'legacy', why: '새 방식의 판정 초과 ' + H.nExceed + '건 (기존 ' + L.nExceed + '건, 기대보다 많을 확률 ' + fmtF(1 - H.covP, 2) + '). 판정 초과가 늘어 기존 방식을 씀' };
    if (cur === 'hier') {
      if (Pd.pWorse < Cfg.CompareAlpha) return { dec: 'legacy', why: '새 방식이 유의하게 나빠짐 (우연일 확률 ' + fmtF(Pd.pWorse, 2) + ')' };
      return { dec: 'hier', why: '새 방식이 유의하게 나빠지지 않아 유지' };
    }
    var fails = [];
    if (Pd.gain < Cfg.CompareMinGain) fails.push('개선 ' + fmtF(100 * Pd.gain, 1) + '% < ' + fmtF(100 * Cfg.CompareMinGain, 0) + '%');
    if (Pd.pBetter >= Cfg.CompareAlpha) fails.push('우연일 확률 ' + fmtF(Pd.pBetter, 2) + ' >= ' + fmtF(Cfg.CompareAlpha, 2));
    if (H.logscore > L.logscore) fails.push('로그 점수가 나쁨');
    if (!fails.length) return { dec: 'hier', why: '개선 ' + fmtF(100 * Pd.gain, 1) + '%, 우연일 확률 ' + fmtF(Pd.pBetter, 2) + ', 판정 초과 늘지 않음' };
    return { dec: 'legacy', why: '전환 조건 미충족 : ' + fails.join(', ') };
  }
  function compareText(C, Cfg) {
    var L = C.legacy, Hs = C.hier, Pd = C.paired, lines = C.inputs.lines.slice();
    lines.push('평가 방식 : ' + (C.mode === 'prospective' ? '날짜 순 사전 예측 (그 날 이전 시험만 사용)' : '회차 하나씩 빼고 예측') + ', 평가 ' + C.n + '건 (이전 시험 기준 이상값 ' + C.nOut + '건 제외)');
    lines.push('                    기존 방식    새 방식(계층)');
    lines.push('예측 오차 RMS       ' + pad(fmtF(100 * L.rms, 2), 6) + ' %     ' + pad(fmtF(100 * Hs.rms, 2), 6) + ' %   (개선 ' + fmtS(100 * Pd.gain, 1) + ' %)');
    lines.push('평균 치우침         ' + pad(fmtS(100 * L.bias, 2), 6) + ' %     ' + pad(fmtS(100 * Hs.bias, 2), 6) + ' %');
    lines.push('판정 거리 초과      ' + pad(L.nExceed, 2) + ' / ' + C.n + '       ' + pad(Hs.nExceed, 2) + ' / ' + C.n + '   (기대 ' + fmtF(C.n * (1 - Cfg.Confidence), 1) + '건)');
    lines.push('판정 여유(평균)     ' + pad(fmtF(100 * L.margin, 2), 6) + ' %     ' + pad(fmtF(100 * Hs.margin, 2), 6) + ' %');
    lines.push('로그 점수(작을수록) ' + pad(fmtF(L.logscore, 3), 7) + '      ' + pad(fmtF(Hs.logscore, 3), 7));
    lines.push('짝비교 (회차 ' + Pd.G + '묶음) : 새 방식이 나은 시험 ' + Pd.nBetter + ' / ' + C.n + '건, 우연일 확률 ' + fmtF(Pd.pBetter, 2));
    if (C.nWarnFit > 0) lines.push('주의 : 계층 학습 ' + C.nWarnFit + '회에서 수렴·한계값 경고 (hierFit 의 H.warn 확인)');
    lines.push('결론 : ' + methodName(C.decision) + ' 사용 (지금 ' + methodName(Cfg.CompareCurrent) + ') - ' + C.reason);
    return lines.join('\n');
  }
  // 방식 비교를 한 시험씩 진행 (화면이 멈추지 않게). it.step() 이 false 가 될 때까지 부른 뒤 it.result()
  function compareMethodsIter(Ref, Tests, Info, Cfg) {
    var Ms = buildModels(Ref, Cfg);
    Tests = Tests.map(function (X) { return (X || []).map(normRow); });
    var Win = checkInputs(Tests, Info, Cfg), Cfg0 = Object.assign({}, Cfg, { AutoOutlier: false });
    var P = poolTests(Ms, Tests, Info, Cfg0), mode = String(Cfg.CompareMode || 'auto').toLowerCase();
    if (mode === 'auto') mode = P.n > 0 && mean(P.date.map(function (d) { return fin(d) ? 1 : 0; })) >= 0.9 ? 'prospective' : 'sortie';
    var C = { mode: mode, n: 0, nOut: 0, nWarnFit: 0, rows: [], legacy: null, hier: null, paired: null,
              decision: normMethod(Cfg.CompareCurrent), reason: '', inputs: Win, text: '' };
    var ord = P.date.map(function (_, i) { return i; });
    if (mode === 'prospective') ord.sort(function (a, b) { var da = fin(P.date[a]) ? P.date[a] : Infinity, db = fin(P.date[b]) ? P.date[b] : Infinity; return da < db ? -1 : da > db ? 1 : a - b; });
    var rowDate = testDates(Tests, Info), th = null, nWarn = 0, qq = 0, done = false;
    function finish() {
      done = true;
      if (P.n === 0) { C.reason = '사용할 시험이 없음'; C.text = Win.lines.concat(['사용할 시험이 없습니다. 지금 방식을 유지합니다.']).join('\n'); return; }
      C.nWarnFit = nWarn;
      C.nOut = C.rows.filter(function (r) { return r.out; }).length;
      var R = C.rows.filter(function (r) { return !r.out; });
      C.n = R.length;
      if (C.n === 0) {
        C.reason = '평가할 시험이 없음';
        C.text = Win.lines.concat(['평가할 시험이 없습니다 (이전 시험 ' + Cfg.CompareMinTrain + '건 이상 필요). 지금 방식을 유지합니다.']).join('\n');
        return;
      }
      var S = R.map(function (r) { return r.S; }), SL = R.map(function (r) { return r.L; }), SH = R.map(function (r) { return r.H; });
      C.legacy = scoreRows(S, SL, Cfg); C.hier = scoreRows(S, SH, Cfg);
      C.paired = pairedTest(S, SL, SH, R.map(function (r) { return r.grp; }));
      var d = decideMethod(C, Cfg); C.decision = d.dec; C.reason = d.why;
      C.text = compareText(C, Cfg);
    }
    function step() {
      if (done) return false;
      while (qq < P.n) {
        var q = ord[qq++];
        if (mode === 'prospective' && !fin(P.date[q])) continue;
        var k = P.ac[q], Tt;
        if (mode === 'prospective') Tt = trainBefore(Tests, rowDate, P.date[q]);
        else {
          var keep = Tests.map(function (X) { return X.map(function () { return true; }); });
          for (var i = 0; i < P.n; i++) if (P.sortie[i] === P.sortie[q]) keep[P.ac[i]][P.row[i]] = false;
          Tt = trainOnly(Tests, keep);
        }
        var Pt = poolTests(Ms, Tt, Info, Cfg);
        if (mode === 'prospective' && Pt.n < Cfg.CompareMinTrain) continue;
        var isOut = false;
        if (Cfg.AutoOutlier && Pt.n > 0) {
          var rk = Pt.r.filter(function (_, j) { return Pt.ac[j] === k; });
          if (rk.length >= 3) isOut = isOutlier([P.r[q]], rk, Cfg).out[0];
        }
        var CL = legacyCorr(Ms, Tt, Cfg, k), Ht = hierFit(Pt, Cfg, th), CH;
        if (Ht.ok) { th = Ht.th; if (Ht.warn.length) nWarn++; CH = hierCr(Ht, k, tailOfKey(P.tailKey[q]), P.date[q]); }
        else CH = CL;
        var B = Ms[k].Base;
        C.rows.push({ id: P.id[q], ac: k, date: P.date[q], grp: P.sortie[q], S: P.S0[q], out: isOut,
                      L: predStats(B, Cfg, CL, P.W[q], P.T[q], P.PA[q]), H: predStats(B, Cfg, CH, P.W[q], P.T[q], P.PA[q]) });
        return true;
      }
      finish();
      return false;
    }
    return { total: P.n, done: function () { return qq; }, step: step, result: function () { while (step()) { /* 끝까지 */ } return C; } };
  }
  function compareMethods(Ref, Tests, Info, Cfg) { return compareMethodsIter(Ref, Tests, Info, Cfg).result(); }

  // ================================================================ 몬테카를로·비행 전 예측
  function arrOf(v) { return v === null || v === undefined ? [] : Array.isArray(v) ? v : [v]; }
  function sdOf(v) { v = arrOf(v); return v.length >= 2 ? v[1] : 0; }
  function planErr(s) { var e = new Error(s); e.id = 'TakeoffLearn:plan'; return e; }
  function checkPlan(Plan, M, Cfg) {
    ['W', 'T', 'Wind'].forEach(function (f) {
      var v = arrOf(fieldOr(Plan, f, []));
      if (!v.length || typeof v[0] !== 'number' || !fin(v[0]) || (v.length >= 2 && !(fin(v[1]) && v[1] >= 0)))
        throw planErr('Plan.' + f + ' 는 [평균 표준편차] (평균 유한, 표준편차 0 이상) 이어야 합니다.');
    });
    if (!(arrOf(Plan.W)[0] > 0)) throw planErr('Plan.W (중량) 평균은 0 보다 커야 합니다.');
    ['Aircraft', 'PA', 'Slope'].forEach(function (f) {
      if (Plan[f] === undefined || Plan[f] === null || Plan[f] === '' || (Array.isArray(Plan[f]) && !Plan[f].length))
        throw planErr('Plan.' + f + ' 가 없습니다 (Aircraft, Date, W, T, PA, Wind, Slope 필요).');
    });
    var L = condLimits(), PA = arrOf(Plan.PA)[0];
    if (!(typeof PA === 'number' && fin(PA) && PA >= L.PA[0] && PA <= L.PA[1])) throw planErr('Plan.PA (고도) 는 ' + fmtG(L.PA[0]) + ' ~ ' + fmtG(L.PA[1]) + ' m 이어야 합니다.');
    var q = arrOf(fieldOr(Plan, 'QNH', NaN));
    if (q.length && !isNaN(q[0]) && !(q[0] >= L.QNH[0] && q[0] <= L.QNH[1])) throw planErr('Plan.QNH 는 ' + fmtG(L.QNH[0]) + ' ~ ' + fmtG(L.QNH[1]) + ' hPa 이어야 합니다 (없으면 NaN).');
    var h = arrOf(fieldOr(Plan, 'RH', 0));
    if (h.length && !(typeof h[0] === 'number' && h[0] >= L.RH[0] && h[0] <= L.RH[1])) throw planErr('Plan.RH (상대습도) 는 ' + fmtG(L.RH[0]) + ' ~ ' + fmtG(L.RH[1]) + ' % 이어야 합니다.');
    var sl = arrOf(Plan.Slope)[0];
    if (!(typeof sl === 'number' && fin(sl))) throw planErr('Plan.Slope (경사) 는 유한한 숫자여야 합니다.');
    if (!M) return;
    L = condLimits(M, Cfg);
    [['Wind', '바람', 'm/s'], ['Slope', '경사', '%']].forEach(function (c) {
      var v = arrOf(Plan[c[0]])[0], lim = L[c[0]];
      if (v < lim[0] || v > lim[1])
        throw planErr('Plan.' + c[0] + ' (' + c[1] + ') ' + fmtG(v) + ' ' + c[2] + ' 는 ' + fmtG(lim[0]) + ' ~ ' + fmtG(lim[1]) + ' ' + c[2] + ' 이어야 합니다 (화면 입력 칸과 같은 범위).');
    });
  }
  function planEff(Plan) {
    var P = Object.assign({}, Plan), q = arrOf(fieldOr(Plan, 'QNH', NaN));
    P.PA = paFromQnh(arrOf(Plan.PA)[0], q.length ? q[0] : NaN);
    P.QNH = NaN;
    return P;
  }
  function predictMC(M, Cr, Plan, Cfg) {
    checkPlan(Plan, M, Cfg);
    Plan = planEff(Plan);
    var N = Math.round(Cfg.MC_N);
    if (!(fin(N) && N >= 1)) throw new Error('몬테카를로 횟수(MC_N)는 1 이상이어야 합니다: ' + fmtG(Cfg.MC_N));
    var rz = randn2(Cfg.MC_Seed, 3 * N), z = rz.z, u = rand2(rz.st, N).u;
    var W0 = arrOf(Plan.W)[0], T0 = arrOf(Plan.T)[0], V0 = arrOf(Plan.Wind)[0], sW = sdOf(Plan.W), sT = sdOf(Plan.T), sV = sdOf(Plan.Wind);
    var PA = Plan.PA, sl = arrOf(Plan.Slope)[0], rh = arrOf(fieldOr(Plan, 'RH', 0))[0];
    var D = new Array(N), DR = new Array(N), nOut = 0, nBad = 0;
    for (var i = 0; i < N; i++) {
      var W = W0 + sW * z[i], T = T0 + sT * z[N + i], wind = V0 + sV * z[2 * N + i];
      var bad = !(W > 0 && T >= -90 && T <= 70);
      if (bad) { W = W0; T = T0; }
      T = virtTemp(T, rh, PA);
      var S = predStats(M.Base, Cfg, Cr, W, T, PA);
      var tq0 = tinv(Math.min(Math.max(u[i], 1e-9), 1 - 1e-9), S.dof);
      var D0 = S.Dn * Math.exp(S.m + S.sp * tq0);
      var V = liftoffTAS(M, W, atmos(PA, T).sigma, Cfg);
      D[i] = bad ? Infinity : envForward(D0, V, wind, sl, Cfg);
      DR[i] = bad ? Infinity : envForward(D0, V, ruleWind(wind, Cfg), sl, Cfg);
      if (outOfRange(M, W, T, PA) || bad) nOut++;
      if (bad) nBad++;
    }
    var qs = quant(D, [0.5, 0.9, 0.95]), qr = quant(DR, [0.95])[0];
    var ex = D.filter(function (d) { return !(d <= Cfg.MaxDistance); }).length, exR = DR.filter(function (d) { return !(d <= Cfg.MaxDistance); }).length;
    return { N: N, P50: qs[0], P90: qs[1], P95: qs[2], Exceed: ex / N, P95Rule: qr, ExceedRule: exR / N, OutRange: nOut / N, Invalid: nBad / N };
  }

  // ---------------------------------------------------------------- 예측 기록 (logTemplate ... predLogSummary)
  var LOG_FIELDS = ['LogID', 'Issued', 'Version', 'Aircraft', 'Tail', 'PlanDate', 'TestID', 'Method', 'Src',
    'W', 'T', 'PA', 'Wind', 'Slope', 'RH', 'Wsd', 'Tsd', 'Windsd',
    'Dn_std', 'm', 'sp', 'dof', 'P50_std', 'P95_std', 'Judge_day', 'RecW', 'Verdict', 'MaxDist', 'MC_P50', 'MC_P90', 'MC_P95',
    'MC_Exceed', 'MC_P95Rule', 'MC_ExceedRule', 'MC_OutRange', 'TrainN', 'TrainLast', 'TrainKeys', 'Note',
    'Matched', 'MatchKey', 'Flag', 'Act_W', 'Act_T', 'Act_PA', 'Act_Sm', 'Act_RH', 'Act_S0', 'Err_pct', 'Z', 'PIT', 'Covered', 'Basis',
    'PrevHash', 'Hash'];
  var LOG_TEXT = ['Issued', 'Version', 'Aircraft', 'Tail', 'PlanDate', 'TestID', 'Method', 'Src', 'Verdict', 'TrainLast', 'TrainKeys', 'Note',
    'Matched', 'MatchKey', 'Flag', 'Basis', 'PrevHash', 'Hash'];
  var LOG_HASH_FIELDS = ['LogID', 'Issued', 'Version', 'Aircraft', 'Tail', 'PlanDate', 'TestID', 'Method', 'Src',
    'W', 'T', 'PA', 'Wind', 'Slope', 'RH', 'Wsd', 'Tsd', 'Windsd',
    'Dn_std', 'm', 'sp', 'dof', 'P50_std', 'P95_std', 'Judge_day', 'RecW', 'Verdict', 'MaxDist',
    'MC_P50', 'MC_P90', 'MC_P95', 'MC_Exceed', 'MC_P95Rule', 'MC_ExceedRule', 'MC_OutRange',
    'TrainN', 'TrainLast', 'TrainKeys', 'Note', 'PrevHash'];
  function logTemplate() {
    var E = {};
    LOG_FIELDS.forEach(function (f) { E[f] = LOG_TEXT.indexOf(f) >= 0 ? '' : NaN; });
    E.LogID = 0; E.Wsd = 0; E.Tsd = 0; E.Windsd = 0; E.TrainN = 0;
    return E;
  }
  function normLogEntry(E) {
    var E0 = logTemplate();
    LOG_FIELDS.forEach(function (f) {
      if (!E || !(f in E)) return;
      var v = E[f];
      if (LOG_TEXT.indexOf(f) >= 0) E0[f] = v === null || v === undefined ? '' : String(v);
      else E0[f] = numJ(v);
    });
    return E0;
  }
  function numJ(v) {                     // JSON 숫자 칸 : null -> NaN, "Inf" / "-Inf" / "NaN" 글자도 받음
    if (v === null || v === undefined || v === '') return NaN;
    if (typeof v === 'string') { if (v === 'Inf' || v === 'Infinity') return Infinity; if (v === '-Inf' || v === '-Infinity') return -Infinity; return Number(v); }
    if (typeof v === 'boolean') return v ? 1 : 0;
    return Number(v);
  }
  function testKey(ac, tail, d, W, Sm) {
    var ds = fin(d) ? dateStr(d) : '-';
    if (tail === null) return ac + '|' + ds + '|' + fmtF(W, 1) + '|' + fmtF(Sm, 0);
    return ac + '|' + String(tail).trim() + '|' + ds + '|' + fmtF(W, 1) + '|' + fmtF(Sm, 0);
  }
  function logHashText(E) {
    return LOG_HASH_FIELDS.map(function (f) {
      var v = E[f];
      if (typeof v === 'string') return f + '=' + v;
      if (typeof v === 'number' || typeof v === 'boolean') return f + '=[1 1 ]' + fmtGp(Number(v), 17) + ',';
      throw new Error('예측 기록 ' + f + ' 항목의 형을 확인값에 넣을 수 없습니다.');
    }).join('\n');
  }
  function logHash(E) { return sha256(logHashText(E)); }
  function predLogAdd(Log, E) {
    Log = (Log || []).slice();
    E = normLogEntry(E);
    E.LogID = Log.length + 1;
    E.PrevHash = Log.length ? Log[Log.length - 1].Hash : '';
    E.Hash = logHash(E);
    Log.push(E);
    return Log;
  }
  function predLogVerify(Log, anchor) {
    anchor = String(anchor || '').trim();
    var V = { ok: true, n: 0, nOld: 0, bad: [], last: '', anchorFound: true, text: '' }, started = false;
    for (var i = 0; i < Log.length; i++) {
      var E = Log[i];
      if (!E.Hash) { if (started) V.bad.push(i + 1); else V.nOld++; continue; }
      started = true;
      var prev = i > 0 ? (Log[i - 1].Hash || '') : '', h = '';
      try { h = logHash(E); } catch (e) { h = ''; }
      if (E.Hash !== h || (E.PrevHash || '') !== prev) V.bad.push(i + 1);
      V.n++; V.last = E.Hash;
    }
    if (anchor) V.anchorFound = Log.some(function (E) { return String(E.Hash || '').slice(0, anchor.length).toLowerCase() === anchor.toLowerCase() && String(E.Hash || '').length >= anchor.length; });
    V.ok = !V.bad.length && V.anchorFound;
    if (V.bad.length) V.text = '경고 : 예측 기록 ' + V.bad.join(', ') + '번이 기록한 뒤에 바뀌었거나, 그 앞 기록이 빠졌습니다. 날짜별 백업과 비교하세요.';
    else if (!V.anchorFound) V.text = '경고 : 적어 둔 확인값 ' + anchor + ' 인 기록이 없습니다. 뒤쪽 기록이 빠졌을 수 있습니다.';
    else if (V.n === 0) V.text = '기록 확인 : 확인값이 있는 기록이 아직 없습니다.';
    else V.text = '기록 확인 : ' + V.n + '건 정상, 마지막 확인값 ' + V.last.slice(0, 12);
    if (V.nOld > 0) V.text += ' (예전 기록 ' + V.nOld + '건은 확인값 없음)';
    return V;
  }
  function addFlag(f, s) { return f ? f + '; ' + s : s; }
  function predictPlan(Ref, Tests, Info, Cfg, Plan, method, now) {
    method = normMethod(method === undefined || method === null || method === '' ? Cfg.CompareCurrent : method);
    checkPlan(Plan);
    Plan = planEff(Plan);
    var pd = parseDate(fieldOr(Plan, 'Date', ''));
    if (pd.bad || !fin(pd.d)) { var er = new Error('예정 비행 날짜(Plan.Date)를 읽을 수 없습니다. 예: 2026-07-15'); er.id = 'TakeoffLearn:date'; throw er; }
    var Ms = buildModels(Ref, Cfg), k = acIndex(Plan.Aircraft), M = Ms[k];
    if (!M.ok) throw new Error('기준자료 오류: ' + M.msg);
    checkPlan(Plan, M, Cfg);
    var tail = String(fieldOr(Plan, 'Tail', ''));
    var Cr = verdictCorr(Ms, Tests, Info, Cfg, k, { Tail: tail, Date: pd.d, Method: method }).Cr;
    var E = logTemplate();
    E.Issued = typeof now === 'string' ? now : issuedStr(now);
    E.Version = VERSION; E.Aircraft = AC[k]; E.Tail = tail; E.PlanDate = dateStr(pd.d);
    E.TestID = String(fieldOr(Plan, 'TestID', '')); E.Method = method; E.Src = Cr.src;
    var P = poolTests(Ms, Tests, Info, Cfg), keys = [];
    for (var i = 0; i < P.n; i++) keys.push(testKey(AC[P.ac[i]], tailOfKey(P.tailKey[i]), P.date[i], P.W[i], P.Sm[i]));
    E.TrainN = P.n; E.TrainKeys = keys.join(';');
    var dd = P.date.filter(fin);
    if (P.n > 0 && dd.length) E.TrainLast = dateStr(Math.max.apply(null, dd));
    E.W = arrOf(Plan.W)[0]; E.T = arrOf(Plan.T)[0]; E.PA = Plan.PA; E.Wind = arrOf(Plan.Wind)[0]; E.Slope = arrOf(Plan.Slope)[0];
    E.Wsd = sdOf(Plan.W); E.Tsd = sdOf(Plan.T); E.Windsd = sdOf(Plan.Wind);
    var rh = arrOf(fieldOr(Plan, 'RH', 0))[0]; E.RH = rh;
    var S = predStats(M.Base, Cfg, Cr, E.W, virtTemp(E.T, rh, E.PA), E.PA);
    E.Dn_std = S.Dn; E.m = S.m; E.sp = S.sp; E.dof = S.dof; E.P50_std = S.Dc; E.P95_std = S.Dj;
    var J = verdict(Ms, Tests, Info, Cfg, { k: k, W: E.W, T: E.T, PA: E.PA, Wind: E.Wind, Slope: E.Slope, RH: rh }, false, Cr);
    E.Judge_day = J.Distance; E.RecW = J.RecW; E.Verdict = J.Good ? '가능' : '초과'; E.MaxDist = Cfg.MaxDistance;
    var R = predictMC(M, Cr, Plan, Cfg);
    E.MC_P50 = R.P50; E.MC_P90 = R.P90; E.MC_P95 = R.P95; E.MC_Exceed = R.Exceed;
    E.MC_P95Rule = R.P95Rule; E.MC_ExceedRule = R.ExceedRule; E.MC_OutRange = R.OutRange;
    E.Note = String(fieldOr(Plan, 'Note', ''));
    return E;
  }
  function predLogMatch(E, St) {
    var j = -1, dd = St.date, d0 = parseDate(E.PlanDate).d, tid = String(E.TestID || '').trim(), jj = [], i;
    if (tid) {
      for (i = 0; i < St.n; i++) if (St.ID[i] === tid) jj.push(i);
      if (!jj.length) { E.Matched = '시험 ID ' + tid + ' 인 시험이 아직 없음'; return -1; }
      if (jj.length > 1) E.Flag = addFlag(E.Flag, '시험 ID ' + tid + ' 가 ' + jj.length + '건 (ID 중복)');
      j = jj[0];
      if (fin(dd[j]) && dd[j] !== d0) E.Matched = '(계획과 다른 날 비행)';
      return j;
    }
    var tl = String(E.Tail || '').trim();
    for (i = 0; i < St.n; i++) if (dd[i] === d0 && St.tail[i] === tl) jj.push(i);
    if (!jj.length) return -1;
    if (jj.length > 1) { E.Flag = addFlag(E.Flag, '같은 날 같은 호기 시험이 ' + jj.length + '건이라 짝을 정할 수 없음 (예측에 시험 ID 를 넣으세요)'); return -1; }
    return jj[0];
  }
  function predLogCompare(E, x, j, St, M, Cfg) {
    var dd = St.date, s = standardizeTest(x, M, Cfg);
    E.Matched = (E.Aircraft + ' 시험 ' + (j + 1) + '번 (' + St.ID[j] + ') ' + E.Matched).trim();
    var Xe = effRow(x);
    E.Act_W = x[COL.W]; E.Act_T = x[COL.T]; E.Act_PA = Xe[COL.PA]; E.Act_RH = x[COL.RH]; E.Act_Sm = x[COL.Ground];
    if (x[COL.Use] === 0) E.Flag = addFlag(E.Flag, '사용 안 함 시험 (시험표 7열 = 0)');
    var key = testKey(E.Aircraft, St.tail[j], dd[j], x[COL.W], x[COL.Ground]), keyOld = testKey(E.Aircraft, null, dd[j], x[COL.W], x[COL.Ground]);
    E.MatchKey = key;
    if (E.TrainKeys) { var tk = E.TrainKeys.split(';'); if (tk.indexOf(key) >= 0 || tk.indexOf(keyOld) >= 0) E.Flag = addFlag(E.Flag, '사후 예측 (이 실측이 학습에 들어감)'); }
    var dIss = parseDate(E.Issued).d;
    if (fin(dIss) && fin(dd[j]) && dIss > dd[j]) E.Flag = addFlag(E.Flag, '비행일 뒤에 기록된 예측');
    else if (fin(dIss) && fin(dd[j]) && dIss === dd[j]) E.Matched += ' (비행 당일 기록 : 비행 전에 기록했는지 확인하세요)';
    if (!s.ok || !fin(s.S0)) { E.Matched += ' - ' + s.note; return E; }
    E.Act_S0 = s.S0;
    var Ta, Tp;
    if (fin(E.RH)) { Ta = Xe[COL.T]; Tp = virtTemp(E.T, E.RH, E.PA); E.Basis = '기압고도·습도 반영'; }
    else { Ta = E.Act_T; Tp = E.T; E.Basis = '기압고도 반영, 습도 뺌 (예측 때 습도 기록 없음)'; }
    var ratio = nominalDistance(M.Base, E.Act_W, Ta, E.Act_PA).D / nominalDistance(M.Base, E.W, Tp, E.PA).D;
    var p50 = E.P50_std * ratio, e = Math.log(s.S0 / p50);
    E.Err_pct = 100 * (s.S0 / p50 - 1); E.Z = e / E.sp; E.PIT = tcdf(E.Z, E.dof);
    E.Covered = s.S0 <= E.P95_std * ratio ? 1 : 0;
    return E;
  }
  function predLogScore(Log, Ms, Tests, Info, Cfg) {
    var nA = Tests.length, St = [];
    for (var k = 0; k < nA; k++) St.push((Tests[k] || []).length ? testSet(Tests, Info, k) : null);
    return Log.map(function (E0) {
      var E = Object.assign({}, E0);
      E.Flag = ''; E.Matched = ''; E.MatchKey = '';
      var k = acIndex(E.Aircraft);
      if (k >= nA || !St[k]) return E0;
      var j = predLogMatch(E, St[k]);
      if (j >= 0) predLogCompare(E, St[k].X[j], j, St[k], Ms[k], Cfg);
      return E;
    });
  }
  function predLogLatest(Log) {
    Log = Log.map(function (E) { return Object.assign({}, E); });
    var valid = [];
    Log.forEach(function (E, i) { if (fin(E.Z) && !E.Flag) valid.push(i); });
    var groups = {};
    valid.forEach(function (i) { (groups[Log[i].MatchKey] = groups[Log[i].MatchKey] || []).push(i); });
    Object.keys(groups).forEach(function (key) {
      var ii = groups[key];
      if (ii.length < 2) return;
      var o = ii.slice().sort(function (a, b) {
        var ia = parseIssued(Log[a].Issued), ib = parseIssued(Log[b].Issued);
        if (isNaN(ia)) ia = Infinity; if (isNaN(ib)) ib = Infinity;
        return ia < ib ? -1 : ia > ib ? 1 : Log[a].LogID - Log[b].LogID;
      });
      o.slice(0, -1).forEach(function (q) { Log[q].Flag = '같은 시험의 앞선 예측 (최신 예측만 통계에 사용)'; });
    });
    return Log;
  }
  function cusum(z, K, Hh) {
    var sh = 0, sl = 0, hi = [], lo = [], at = 0, dir = 0;
    for (var i = 0; i < z.length; i++) {
      sh = Math.max(0, sh + z[i] - K); sl = Math.min(0, sl + z[i] + K);
      hi.push(sh); lo.push(sl);
      if (at === 0 && sh > Hh) { at = i + 1; dir = 1; }
      if (at === 0 && sl < -Hh) { at = i + 1; dir = -1; }
    }
    return { at: at, dir: dir, hi: hi, lo: lo };
  }
  function predLogSummary(Log, Cfg) {
    var okE = Log.map(function (E) { return fin(E.Z) && !E.Flag; }), ev = [];
    okE.forEach(function (o, i) { if (o) ev.push(i); });
    var nFlag = Log.filter(function (E) { return fin(E.Z) && !!E.Flag; }).length;
    var R = { Log: Log, n: ev.length, nFlagged: nFlag, bias: NaN, rms: NaN, nCovered: 0, pitHist: [0, 0, 0, 0, 0], cusumHi: [], cusumLo: [], alarm: '', text: '', Used: [] };
    var head = [], nOld = ev.filter(function (i) { return !fin(Log[i].RH); }).length;
    if (nOld > 0) head.push('예전 기록 ' + nOld + '건은 습도를 뺀 기준으로 평가 (예측 때 습도가 기록되지 않음)');
    if (nFlag > 0) head.push('통계 제외 ' + nFlag + '건 : 사후 예측·늦은 기록·같은 시험의 앞선 예측 (Flag 항목 참고)');
    if (!ev.length) { R.text = head.concat(['평가할 수 있는 비행 전 예측이 아직 없습니다.']).join('\n'); return R; }
    var dts = ev.map(function (i) { return parseDate(Log[i].PlanDate).d; });
    var o = ev.map(function (_, q) { return q; }).sort(function (a, b) { var x = isNaN(dts[a]) ? Infinity : dts[a], y = isNaN(dts[b]) ? Infinity : dts[b]; return x < y ? -1 : x > y ? 1 : a - b; });
    ev = o.map(function (q) { return ev[q]; });
    R.Used = ev.map(function (i) { return Log[i]; });
    var z = R.Used.map(function (E) { return E.Z; }), err = R.Used.map(function (E) { return E.Err_pct / 100; });
    R.bias = mean(err); R.rms = Math.sqrt(mean(err.map(function (e) { return e * e; })));
    R.nCovered = R.Used.filter(function (E) { return E.Covered === 1; }).length;
    R.Used.forEach(function (E) { R.pitHist[Math.min(Math.floor(E.PIT * 5) + 1, 5) - 1]++; });
    var cs = cusum(z, Cfg.CusumK, Cfg.CusumH); R.cusumHi = cs.hi; R.cusumLo = cs.lo;
    var lines = head.slice();
    lines.push('비행 전 예측 ' + R.n + '건 : 평균 오차 ' + fmtS(100 * R.bias, 2) + ' %, RMS ' + fmtF(100 * R.rms, 2) + ' %');
    lines.push('판정 거리 안에 든 비율 : ' + R.nCovered + ' / ' + R.n + ' (목표 ' + fmtF(100 * Cfg.Confidence, 0) + ' % 이상)');
    lines.push('PIT 분포 (5칸, 고르면 정상) : [' + R.pitHist.join(' ') + ']');
    if (cs.at > 0) {
      R.alarm = cs.dir > 0 ? 'long' : 'short';
      lines.push('경보 : ' + R.Used[cs.at - 1].PlanDate + ' 부터 실측이 예측보다 계속 ' + (cs.dir > 0 ? '깁니다' : '짧습니다') + ' (CUSUM). 기체 상태(엔진·프로펠러·타이어)나 측정 방법 변화를 확인하세요.');
    } else lines.push('경보 없음 : 실측이 예측보다 한쪽으로 계속 치우치지 않았습니다.');
    R.text = lines.join('\n');
    return R;
  }
  // 기록 평가 (파일 읽기·쓰기는 화면이 맡음) : 확인값 -> 짝짓기·평가 -> 최신 예측 -> 요약
  function predLogEvaluate(Log, Ref, Tests, Info, Cfg) {
    var Vf = predLogVerify(Log), L = predLogLatest(predLogScore(Log, buildModels(Ref, Cfg), Tests, Info, Cfg));
    var R = predLogSummary(L, Cfg);
    R.verify = Vf; R.text = Vf.text + '\n' + R.text;
    return R;
  }
  function csvCell(v) {
    if (typeof v === 'string') {
      if (v && '=+-@\t\r'.indexOf(v[0]) >= 0) v = "'" + v;
      return '"' + v.replace(/"/g, '""') + '"';
    }
    return fin(v) ? fmtGp(v, 6) : '';
  }
  function predLogCsv(Log) {
    var f = LOG_FIELDS.filter(function (x) { return x !== 'TrainKeys'; });
    var L = [f.join(',')];
    Log.forEach(function (E) { L.push(f.map(function (x) { return csvCell(E[x]); }).join(',')); });
    return L.join('\r\n') + '\r\n';
  }
  // 예측 기록 JSON (숫자는 그대로, NaN·무한대는 글자) <-> 기록 배열
  function logToJSON(Log) {
    return { format: 'TakeoffLearnLog', version: 1, Log: Log.map(function (E) {
      var o = {};
      LOG_FIELDS.forEach(function (f) { var v = E[f]; o[f] = typeof v === 'number' && !isFinite(v) ? (isNaN(v) ? 'NaN' : v > 0 ? 'Inf' : '-Inf') : v; });
      return o;
    }) };
  }
  function logFromJSON(D) {
    if (!D || D.format !== 'TakeoffLearnLog' || !Array.isArray(D.Log)) throw new Error('예측 기록 파일이 아닙니다');
    return D.Log.map(function (E) {
      var o = normLogEntry(E);
      if (E.Hash === undefined || E.Hash === null) o.Hash = '';
      return o;
    });
  }

  // ---------------------------------------------------------------- SHA-256 (FIPS 180-4, 글은 UTF-8 바이트로)
  var SHA_K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function utf8(s) {
    var b = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) { var c2 = s.charCodeAt(i + 1); if (c2 >= 0xdc00 && c2 < 0xe000) { c = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00); i++; } }
      if (c < 0x80) b.push(c);
      else if (c < 0x800) b.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) b.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else b.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return b;
  }
  function sha256(s) {
    var b = typeof s === 'string' ? utf8(s) : Array.prototype.slice.call(s), L = b.length * 8;
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    for (var i = 7; i >= 0; i--) b.push(Math.floor(L / Math.pow(2, 8 * i)) & 255);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], W = new Array(64);
    var rotr = function (x, n) { return (x >>> n) | (x << (32 - n)); };
    for (var o = 0; o < b.length; o += 64) {
      for (var t = 0; t < 16; t++) W[t] = (b[o + 4 * t] << 24) | (b[o + 4 * t + 1] << 16) | (b[o + 4 * t + 2] << 8) | b[o + 4 * t + 3];
      for (t = 16; t < 64; t++) {
        var s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3), s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      var a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var T1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + SHA_K[t] + W[t]) | 0;
        var T2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
        h = g; g = f; f = e; e = (d + T1) | 0; d = c; c = bb; bb = a; a = (T1 + T2) | 0;
      }
      H = [H[0] + a, H[1] + bb, H[2] + c, H[3] + d, H[4] + e, H[5] + f, H[6] + g, H[7] + h].map(function (x) { return x | 0; });
    }
    return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  }

  // ================================================================ 기준자료 표 편집 규칙 (RefTable.m 과 같음)
  //   표는 열 우선 평면 배열 : 칸 (iw, it, ip) = iw + nW * (it + nT * ip)
  function numList(v) { return v.map(fmtG).join(', '); }
  function refPAlt(A) { return A.PAlt && A.PAlt.length ? A.PAlt.slice() : [0]; }
  function refD15(A) {
    var n = A.Distance.length;
    return A.D15 && A.D15.length === n ? A.D15.map(num) : A.Distance.map(function () { return NaN; });
  }
  function cloneRef(A) {
    return { Name: A.Name, Weight: A.Weight.slice(), Temp: A.Temp.slice(), PAlt: refPAlt(A), Distance: A.Distance.map(num),
             D15: refD15(A), VWeight: (A.VWeight || []).slice(), VLOF: (A.VLOF || []).slice(), Modified: A.Modified || '' };
  }
  function refCopyData(A, B) {
    var o = cloneRef(B); o.Name = A.Name; o.Modified = A.Modified || ''; return o;
  }
  var REF_HEADER = ['Weight_kg', 'Temp_C', 'PressAlt_m', 'Distance_m', 'Dist15_m'];
  function refResize(A, W, T, P) {
    var P0 = refPAlt(A), W0 = A.Weight, T0 = A.Temp, nW0 = W0.length, nT0 = T0.length, A15 = refD15(A);
    var D = [], D15 = [], i, j, q;
    for (q = 0; q < P.length; q++) for (j = 0; j < T.length; j++) for (i = 0; i < W.length; i++) {
      var iw = W0.indexOf(W[i]), it = T0.indexOf(T[j]), ip = P0.indexOf(P[q]), src = iw + nW0 * (it + nT0 * ip);
      var ok = iw >= 0 && it >= 0 && ip >= 0;
      D.push(ok ? A.Distance[src] : NaN); D15.push(ok ? A15[src] : NaN);
    }
    var cnt = function (a) { return a.filter(fin).length; };
    var nLost = cnt(A.Distance.map(num)) + cnt(A15) - cnt(D) - cnt(D15);
    var has = function (iw, it, ip) { var s = iw + nW0 * (it + nT0 * ip); return fin(num(A.Distance[s])) || fin(A15[s]); };
    var anyP = function (ip) { for (var a = 0; a < nW0; a++) for (var b = 0; b < nT0; b++) if (has(a, b, ip)) return true; return false; };
    var anyW = function (iw) { for (var b = 0; b < nT0; b++) for (var c = 0; c < P0.length; c++) if (has(iw, b, c)) return true; return false; };
    var anyT = function (it) { for (var a = 0; a < nW0; a++) for (var c = 0; c < P0.length; c++) if (has(a, it, c)) return true; return false; };
    var parts = [];
    var gP = P0.filter(function (p, ip) { return P.indexOf(p) < 0 && anyP(ip); });
    var gW = W0.filter(function (w, iw) { return W.indexOf(w) < 0 && anyW(iw); });
    var gT = T0.filter(function (t, it) { return T.indexOf(t) < 0 && anyT(it); });
    if (gP.length) parts.push('기압고도 ' + numList(gP) + ' m');
    if (gW.length) parts.push('중량 ' + numList(gW) + ' kg');
    if (gT.length) parts.push('온도 ' + numList(gT) + ' °C');
    return { D: D, D15: D15, nLost: nLost, lostTxt: parts.join(', ') };
  }
  function uniqCount(v) { return uniqueSorted(v).length; }
  function refSetAxes(A, W, T, P) {
    var out = { A: A, err: '', msg: '', ask: '' }, pl = condLimits().PA;
    if (!P.length || uniqCount(P) !== P.length || P.some(function (p) { return !(p >= pl[0] && p <= pl[1]); })) {
      out.err = '기압고도는 ' + fmtG(pl[0]) + ' ~ ' + fmtG(pl[1]) + ' m 의 서로 다른 숫자를 쉼표로 구분해 넣으세요 (비우면 0 m).'; return out;
    }
    if (!W.length || W.some(function (w) { return !(w > 0); }) || uniqCount(W) !== W.length) { out.err = '중량은 0보다 큰 서로 다른 숫자를 쉼표로 구분해 넣으세요.'; return out; }
    if (!T.length || T.some(function (t) { return !fin(t); }) || uniqCount(T) !== T.length) { out.err = '온도는 서로 다른 숫자를 쉼표로 구분해 넣으세요.'; return out; }
    P = P.slice().sort(function (a, b) { return a - b; });
    var r = refResize(A, W, T, P);
    if (r.nLost > 0) out.ask = '목록에서 빠진 ' + r.lostTxt + ' 의 값 ' + r.nLost + '칸이 지워집니다.\n고도를 더할 때는 기존 고도도 함께 적으세요 (예: 0, 1000).';
    var B = cloneRef(A); B.Weight = W.slice(); B.Temp = T.slice(); B.PAlt = P; B.Distance = r.D; B.D15 = r.D15;
    out.A = B;
    out.msg = '표 크기를 중량 ' + W.length + ' × 온도 ' + T.length + ' × 고도 ' + P.length + ' 로 바꿨습니다. 새 칸은 비어 있습니다.';
    return out;
  }
  function refAltEdit(A, op, i, v) {     // i : 0 부터. 돌려줌 { A, i }
    var P = refPAlt(A), nW = A.Weight.length, nT = A.Temp.length, m = nW * nT, D15 = refD15(A);
    var slabs = [], s15 = [], q;
    for (q = 0; q < P.length; q++) { slabs.push(A.Distance.slice(q * m, (q + 1) * m).map(num)); s15.push(D15.slice(q * m, (q + 1) * m)); }
    var nanS = function () { var a = []; for (var z = 0; z < m; z++) a.push(NaN); return a; }, j;
    if (op === 'add') { P.push(v); slabs.push(nanS()); s15.push(nanS()); j = P.length - 1; }
    else if (op === 'set') { P[i] = v; j = i; }
    else { P.splice(i, 1); slabs.splice(i, 1); s15.splice(i, 1); j = Math.min(i, P.length - 1); }
    var o = P.map(function (_, z) { return z; }).sort(function (a, b) { return P[a] - P[b] || a - b; });
    var B = cloneRef(A);
    B.PAlt = o.map(function (z) { return P[z]; });
    B.Distance = [].concat.apply([], o.map(function (z) { return slabs[z]; }));
    B.D15 = [].concat.apply([], o.map(function (z) { return s15[z]; }));
    return { A: B, i: o.indexOf(j) };
  }
  function refAltChange(A, op, i, v) {
    var P = refPAlt(A), out = { A: A, err: '', msg: '', ask: '', i: i };
    i = Math.min(i, P.length - 1);
    if (op === 'del') {
      if (P.length < 2) { out.err = '고도 표가 하나뿐이라 지울 수 없습니다. 고도 값만 바꾸려면 [고도 변경]을 쓰세요.'; return out; }
      var m = A.Weight.length * A.Temp.length, D15 = refD15(A);
      var nG = A.Distance.slice(i * m, (i + 1) * m).map(num).filter(fin).length, n15 = D15.slice(i * m, (i + 1) * m).filter(fin).length;
      out.ask = '기압고도 ' + fmtG(P[i]) + ' m 표(지상활주 ' + nG + '칸, 15 m ' + n15 + '칸)를 지웁니다.';
      out.msg = '기압고도 ' + fmtG(P[i]) + ' m 표를 지웠습니다.';
    } else {
      var pl = condLimits().PA;
      if (!fin(v) || v < pl[0] || v > pl[1]) { out.err = '고도 칸에 ' + fmtG(pl[0]) + ' ~ ' + fmtG(pl[1]) + ' m 사이 숫자를 넣으세요 (예: 1000).'; return out; }
      var Po = P.slice(); if (op === 'set') Po.splice(i, 1);
      if (Po.indexOf(v) >= 0) { out.err = '기압고도 ' + fmtG(v) + ' m 표가 이미 있습니다. [보는 표]에서 고르세요.'; return out; }
      out.msg = op === 'add' ? '기압고도 ' + fmtG(v) + ' m 빈 표를 더했습니다. 값을 채우세요.' : '표 고도를 ' + fmtG(P[i]) + ' m 에서 ' + fmtG(v) + ' m 로 바꿨습니다.';
    }
    var r = refAltEdit(A, op, i, v);
    out.A = r.A; out.i = r.i;
    return out;
  }
  function refSetVlof(A, W, V) {
    var out = { A: A, err: '', msg: '' }, B;
    if (!W.length && !V.length) { B = cloneRef(A); B.VWeight = []; B.VLOF = []; out.A = B; out.msg = '실속속도 표를 비웠습니다 (기본값 사용).'; return out; }
    if (!W.length || W.some(function (w) { return !(w > 0); }) || uniqCount(W) !== W.length) { out.err = '실속속도 표의 중량은 0보다 큰 서로 다른 숫자를 쉼표로 구분해 넣으세요.'; return out; }
    if (!V.length || V.some(function (x) { return !(x > 0); })) { out.err = '실속속도는 0보다 큰 숫자를 쉼표로 구분해 넣으세요.'; return out; }
    if (W.length !== V.length) { out.err = '중량(' + W.length + '개)과 실속속도(' + V.length + '개)를 같은 개수로 넣으세요.'; return out; }
    var o = W.map(function (_, z) { return z; }).sort(function (a, b) { return W[a] - W[b] || a - b; });
    B = cloneRef(A); B.VWeight = o.map(function (z) { return W[z]; }); B.VLOF = o.map(function (z) { return V[z]; });
    out.A = B; out.msg = '실속속도 ' + W.length + '점을 저장했습니다.';
    return out;
  }
  function refSetCell(A, which, iw, it, ip, v) {
    var out = { A: A, err: '' };
    if (typeof v === 'string') v = v.trim() === '' ? NaN : Number(v.trim());
    if (v === null || v === undefined || !fin(v)) v = NaN;
    else if (v <= 0) { out.err = '거리는 0보다 큰 숫자로 넣으세요 (값이 없으면 비워 두세요).'; return out; }
    var B = cloneRef(A), idx = iw + A.Weight.length * (it + A.Temp.length * ip);
    if (which === 'd15') B.D15[idx] = v; else B.Distance[idx] = v;
    out.A = B;
    return out;
  }
  function refFromRows(X) {               // X : [중량, 온도, 기압고도, 거리] 줄들
    X = X.map(function (r) { return [r[0], r[1], fin(r[2]) ? r[2] : 0, r[3]]; }).filter(function (r) { return fin(r[0]) && fin(r[1]) && r[0] > 0; });
    var W = uniqueSorted(X.map(function (r) { return r[0]; })), T = uniqueSorted(X.map(function (r) { return r[1]; })), P = uniqueSorted(X.map(function (r) { return r[2]; }));
    var nW = W.length, nT = T.length, D = new Array(nW * nT * P.length).fill(NaN), seen = {}, nDup = 0;
    X.forEach(function (r) {
      var idx = W.indexOf(r[0]) + nW * (T.indexOf(r[1]) + nT * P.indexOf(r[2]));
      if (seen[idx]) nDup++; seen[idx] = 1;
      if (fin(r[3]) && r[3] > 0) D[idx] = r[3];
    });
    return { W: W, T: T, P: P, D: D, nDup: nDup };
  }
  function refImportRows(A, X) {           // X : readCsv 결과 [중량 온도 기압고도 지상활주 15m]
    var out = { A: A, err: '', msg: '', ask: '' };
    var f = refFromRows(X.map(function (r) { return r.slice(0, 4); })), pl = condLimits().PA;
    if (f.P.some(function (p) { return p < pl[0] || p > pl[1]; })) {
      out.err = '기압고도 ' + numList(f.P) + ' m 가 ' + fmtG(pl[0]) + ' ~ ' + fmtG(pl[1]) + ' m 밖입니다 (피트가 아니라 m 로 적었는지 확인하세요).'; return out;
    }
    var has15 = X.some(function (r) { return fin(r[4]); }), D15;
    if (has15) D15 = refFromRows(X.map(function (r) { return [r[0], r[1], r[2], r[4]]; })).D;
    else D15 = refResize(A, f.W, f.T, f.P).D15;
    var nVal = f.D.filter(fin).length;
    if (nVal === 0) { out.err = '읽을 수 있는 줄이 없습니다. 첫 줄 열 이름 : ' + REF_HEADER.join(', '); return out; }
    var n15 = D15.filter(fin).length;
    out.ask = A.Name + ' 기준자료를 이 파일 값으로 바꿉니다.\n중량 ' + f.W.length + '개 · 온도 ' + f.T.length + '개 · 기압고도 ' + f.P.length + '개 (' + numList(f.P) + ' m) · 지상활주 ' + nVal + '칸 · 15 m ' + n15 + '칸';
    if (!has15) out.ask += ' (파일에 15 m 열 없음 : 지금 값 유지)';
    if (f.nDup > 0) out.ask += '\n※ 같은 조건이 다시 나온 줄 ' + f.nDup + '개는 뒤에 있는 값을 썼습니다.';
    out.msg = '불러왔습니다 : 지상활주 ' + nVal + '칸 · 15 m ' + n15 + '칸';
    if (f.nDup > 0) out.msg += ' (중복 ' + f.nDup + '줄은 뒤 값)';
    var B = cloneRef(A); B.Weight = f.W; B.Temp = f.T; B.PAlt = f.P; B.Distance = f.D; B.D15 = D15;
    out.A = B;
    return out;
  }
  function refReadCsv(text) {             // CSV 글 -> [중량 온도 기압고도 지상활주 15m] 줄 (RefTable.readFile 의 CSV 부분)
    text = String(text).replace(/^\ufeff/, '');
    var L = text.split(/\r\n|\n|\r/).filter(function (x) { return x.trim() !== ''; });
    if (!L.length) return [];
    var sp = function (x) { return x.split(/[,;\t]/).map(function (t) { return t.trim(); }); };
    var vn = sp(L[0]), sd = function (t) { return t === '' || !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t) ? NaN : Number(t); };
    if (vn.every(function (t) { return isNaN(sd(t)); })) L = L.slice(1); else vn = [];
    var C = L.map(sp), low = vn.map(function (t) { return t.toLowerCase(); });
    var byName = REF_HEADER.some(function (h) { return low.indexOf(h.toLowerCase()) >= 0; });
    return C.map(function (r) {
      var o = [];
      for (var j = 0; j < 5; j++) {
        var c = byName ? low.indexOf(REF_HEADER[j].toLowerCase()) : j;
        o.push(c >= 0 && c < r.length ? sd(r[c]) : NaN);
      }
      return o;
    });
  }
  function refToRows(A) {
    var P = refPAlt(A), D15 = refD15(A), X = [];
    for (var ip = 0; ip < P.length; ip++) for (var it = 0; it < A.Temp.length; it++) for (var iw = 0; iw < A.Weight.length; iw++) {
      var s = iw + A.Weight.length * (it + A.Temp.length * ip);
      X.push([A.Weight[iw], A.Temp[it], P[ip], num(A.Distance[s]), D15[s]]);
    }
    return X;
  }
  function refCsvText(X) {
    var L = [REF_HEADER.join(',')];
    X.forEach(function (r) { L.push(fmtG(r[0]) + ',' + fmtG(r[1]) + ',' + fmtG(r[2]) + ',' + (fin(r[3]) ? fmtG(r[3]) : '') + ',' + (fin(r[4]) ? fmtG(r[4]) : '')); });
    return L.join('\r\n');
  }
  function refIsFactory(A, k) {
    var F = factoryRef()[k], same = function (a, b) { return a.length === b.length && a.every(function (x, i) { return x === b[i]; }); };
    if (!same(A.Weight, F.Weight) || !same(A.Temp, F.Temp) || !same(refPAlt(A), refPAlt(F)) || A.Distance.length !== F.Distance.length) return false;
    for (var i = 0; i < F.Distance.length; i++) { var a = num(A.Distance[i]), f = num(F.Distance[i]); if (!(Math.abs(a - f) < 1e-9) && !(isNaN(a) && isNaN(f))) return false; }
    return !refD15(A).some(fin);
  }
  var RefTable = { header: REF_HEADER, pAlt: refPAlt, d15: refD15, copyData: refCopyData, resize: refResize, altEdit: refAltEdit,
    setAxes: refSetAxes, altChange: refAltChange, setVlof: refSetVlof, setCell: refSetCell, importRows: refImportRows,
    fromRows: refFromRows, readCsv: refReadCsv, toRows: refToRows, csvText: refCsvText, isFactory: refIsFactory, numList: numList, clone: cloneRef };

  // 판정표 (화면 [판정표 내보내기]) : verdict 결과 R 의 당일 조건·보정 그대로 중량 x 기온 판정 거리
  function verdictGrid(M, R, Cfg, Wv, Tv, wantMaxW) {
    if (wantMaxW === undefined) wantMaxW = true;
    var G = { W: Wv, T: Tv, D: [], MaxW: Tv.map(function () { return NaN; }) };
    if (!M.ok) { G.D = Wv.map(function () { return Tv.map(function () { return NaN; }); }); return G; }
    G.D = Wv.map(function (w) { return Tv.map(function (t) { return dayDistance(M, w, t, R.Env, Cfg, R.Cr).D; }); });
    if (wantMaxW) G.MaxW = Tv.map(function (t) { return findMaxWeight(function (w) { return dayDistance(M, w, t, R.Env, Cfg, R.Cr).D; }, M.wLim[1], M.wLim[0], Cfg); });
    return G;
  }
  // 판정표 CSV 글 (TakeoffGUI exportTable 과 같은 모양). C : 당일 조건 (condLine 용)
  function verdictTableText(M, R, Cfg, name, C) {
    var Wv = [], Tv = [], x;
    for (x = Math.ceil(M.wLim[0] / 25) * 25; x <= Math.floor(M.wLim[1] / 25) * 25 + 1e-9; x += 25) Wv.push(x);
    for (x = Math.ceil(Cfg.TempRange[0] / 5) * 5; x <= Math.floor(Cfg.TempRange[1] / 5) * 5 + 1e-9; x += 5) Tv.push(x);
    var L = [csvCell(name + ' 판정 거리 [m] (' + condLine(C).replace(/,/g, ' ') + ', 허용 ' + fmtG(Cfg.MaxDistance) + ' m)')];
    L.push('중량 [kg] \\ 기온 [°C],' + Tv.map(fmtG).join(','));
    var G = verdictGrid(M, R, Cfg, Wv, Tv);
    Wv.forEach(function (w, i) { L.push(fmtG(w) + ',' + G.D[i].map(function (d) { return fmtF(d, 1); }).join(',')); });
    L.push('최대 허용 중량 [kg],' + G.MaxW.map(function (d) { return fmtF(d, 1); }).join(','));
    return L.join('\r\n');
  }
  // 비행 전 예측 한 건을 글로 (TakeoffLearn.printPlan 과 같은 줄)
  function planText(E, Cfg) {
    var L = [];
    L.push('[비행 전 예측] ' + E.Aircraft + ' ' + E.Tail + '  ' + E.PlanDate + '  (시험 ID ' + E.TestID + ', 기록 ' + E.Issued + ')');
    L.push('  입력 : 중량 ' + fmtF(E.W, 0) + '±' + fmtF(E.Wsd, 0) + ' kg, 기온 ' + fmtF(E.T, 1) + '±' + fmtF(E.Tsd, 1) + ' °C, 기압고도 ' + fmtF(E.PA, 0) + ' m, 정풍 ' + fmtF(E.Wind, 1) + '±' + fmtF(E.Windsd, 1) + ' m/s, 경사 ' + fmtF(E.Slope, 1) + ' %');
    L.push('  보정 : ' + E.Src + ' (학습 시험 ' + E.TrainN + '건, 마지막 ' + E.TrainLast + ')');
    L.push('  무풍·평탄 : 공칭 ' + fmtF(E.Dn_std, 0) + ' m, 보정 중앙값 ' + fmtF(E.P50_std, 0) + ' m, 판정(' + fmtF(100 * Cfg.Confidence, 0) + '%) ' + fmtF(E.P95_std, 0) + ' m');
    L.push('  당일 판정 거리 (정풍 이득 없음·배풍 ' + fmtF(Cfg.TailwindFactor, 1) + '배) : ' + fmtF(E.Judge_day, 0) + ' m / 허용 ' + fmtF(E.MaxDist, 0) + ' m  -> ' + E.Verdict);
    if (fin(E.RecW)) L.push('  추천 중량 : ' + fmtF(E.RecW, 1) + ' kg 이하');
    L.push('  몬테카를로 (실제 바람) : P50 ' + fmtF(E.MC_P50, 0) + ' m, P90 ' + fmtF(E.MC_P90, 0) + ' m, P95 ' + fmtF(E.MC_P95, 0) + ' m, 허용거리 초과 확률 ' + fmtF(100 * E.MC_Exceed, 1) + ' %');
    L.push('  몬테카를로 (판정 규칙 바람) : P95 ' + fmtF(E.MC_P95Rule, 0) + ' m, 허용거리 초과 확률 ' + fmtF(100 * E.MC_ExceedRule, 1) + ' %');
    if (E.MC_OutRange > OUT_RANGE_WARN) L.push('  주의 : 입력 범위의 ' + fmtF(100 * E.MC_OutRange, 0) + ' % 가 기준자료 범위 밖 (외삽, 결과 신뢰도 낮음)');
    return L.join('\n');
  }
  var OUT_RANGE_WARN = 0.05;

  var API = {
    VERSION: VERSION, COL: COL, TEST_DEF: TEST_DEF, AC: AC, CFG_SPEC: CFG_SPEC,
    defaultCfg: defaultCfg, mergeCfg: mergeCfg, factoryRef: factoryRef, condLimits: condLimits,
    atmos: atmos, paFromQnh: paFromQnh, virtTemp: virtTemp, densityAlt: densityAlt, tinv: tinv, betainc: betainc,
    buildModel: buildModel, buildModels: buildModels, nominalDistance: nominalDistance, vlofAt: vlofAt,
    standardizeTest: standardizeTest, reduceTests: reduceTests, corrFromTests: corrFromTests,
    legacyCorr: legacyCorr, emptyCorr: emptyCorr, judgeDistance: judgeDistance, predStats: predStats,
    dayDistance: dayDistance, findMaxWeight: findMaxWeight, judge: judge, verdict: verdict, verdictCurve: verdictCurve,
    verdictView: verdictView, verdictReport: verdictReport, testsView: testsView, condLine: condLine,
    airRatio: airRatio, accelStop: accelStop, normRow: normRow, effRow: effRow, fmtF: fmtF, fmtG: fmtG, fmtGp: fmtGp, fmtS: fmtS, num: num,
    // 날짜·시험 묶음
    parseDate: parseDate, dateStr: dateStr, datenum: datenum, todayNum: todayNum, issuedStr: issuedStr,
    testSet: testSet, tailKey: tailKey, tailOfKey: tailOfKey, eventKey: eventKey, normEvents: normEvents, acIndex: acIndex,
    checkInputs: checkInputs, trainOnly: trainOnly, trainBefore: trainBefore, testDates: testDates,
    // 계층 보정
    poolTests: poolTests, segmentOf: segmentOf, hierFit: hierFit, hierCr: hierCr, hierCV: hierCV, hierNLP: hierNLP, hierKernels: hierKernels,
    fminsearch: fminsearch, learnCorr: learnCorr, learnCorrM: learnCorrM, verdictCorr: verdictCorr,
    normMethod: normMethod, methodName: methodName,
    // 방식 비교 · 몬테카를로 · 예측 기록
    compareMethods: compareMethods, compareMethodsIter: compareMethodsIter, decideMethod: decideMethod, scoreRows: scoreRows,
    pairedTest: pairedTest, tcdf: tcdf, tlogpdf: tlogpdf, binomUpper: binomUpper, rand2: rand2, randn2: randn2, quant: quant,
    checkPlan: checkPlan, planEff: planEff, predictMC: predictMC, predictPlan: predictPlan,
    logTemplate: logTemplate, normLogEntry: normLogEntry, logHash: logHash, logHashText: logHashText, testKey: testKey,
    predLogAdd: predLogAdd, predLogVerify: predLogVerify, predLogScore: predLogScore, predLogLatest: predLogLatest,
    predLogSummary: predLogSummary, predLogEvaluate: predLogEvaluate, cusum: cusum, predLogCsv: predLogCsv, csvCell: csvCell,
    logToJSON: logToJSON, logFromJSON: logFromJSON, LOG_FIELDS: LOG_FIELDS, sha256: sha256,
    RefTable: RefTable, verdictGrid: verdictGrid, verdictTableText: verdictTableText, planText: planText, OUT_RANGE_WARN: OUT_RANGE_WARN
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.TakeoffEngine = API;
})(typeof window !== 'undefined' ? window : this);
