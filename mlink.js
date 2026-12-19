'use strict';
/* MATLAB 으로 바로 보내기 (v0.34)
 * 파일을 만들지 않고 분석 결과(분석 기록 + 공통 시간축 자료)를 MATLAB 으로 넘김 →
 * 회사 문서 보안(DRM)이 내려받은 파일을 암호화해 MATLAB 이 못 읽는 문제, 이 앱의 '파일 암호'를 거치지 않음.
 *   ① 바로 보내기: 이 PC 안(127.0.0.1)에서 MATLAB 이 기다리는 곳(fta_receive / fta_app 'HTML 에서 받기')으로 HTTP 전송.
 *      PC 밖으로 나가지 않음. MATLAB 이 기다리는 동안에만 받음.
 *   ② 클립보드: 같은 자료를 압축·글자로 바꿔 복사 → MATLAB 에서 fta_paste (또는 'HTML 에서 붙여넣기').
 * 자료 꼴 (FTA1): 'FTA1' · 머리 길이(uint32 LE) · 머리 JSON(UTF-8) · 8바이트 맞춤 · 열 자료(f8 / f4, little-endian)
 *   머리 = { type: 'fta-matlab', v: 1, record: 분석 기록, grid: { N, dt, hz, start, phases: [...], columns: [{ key, head, unit, dtype }] } }
 *   열 순서 = columns 순서. 'time_abs_s'(f8) · 'phase'(f4, phases 의 번호) · 신호들(위경도 등 정밀 신호 f8, 나머지 f4) */
const ML_PORT = 52790;
const mlPort = () => { const p = +loadLS('fta.mlPort', ML_PORT); return p >= 1024 && p <= 65535 ? Math.round(p) : ML_PORT; };

function mlPayload() {
  const g = S.grid, N = g.N, keys = Object.keys(g.v);
  const cols = [{ key: 'time_abs_s', head: 'time_abs_s', unit: 's', dtype: 'f8', a: g.t },
    { key: 'phase', head: 'phase', unit: '', dtype: 'f4', a: S.ev.ph }];
  for (const k of keys) cols.push({ key: k, head: gridHead(k), unit: S.sig[k].unit || '', dtype: HIGH_PREC.has(k) ? 'f8' : 'f4', a: g.v[k] });
  const head = { type: 'fta-matlab', v: 1, appVersion: APP_VERSION, created: new Date().toISOString(), record: analysisRecord(),
    grid: { N, dt: g.dt, hz: g.hz, start: g.t[0], phases: PHASES.map(p => p[0]), columns: cols.map(({ key, head: h, unit, dtype }) => ({ key, head: h, unit, dtype })) } };
  const hb = new TextEncoder().encode(JSON.stringify(head)), h0 = 8 + hb.length, hp = Math.ceil(h0 / 8) * 8;
  const size = hp + cols.reduce((s, c) => s + N * (c.dtype === 'f8' ? 8 : 4), 0);
  const out = new Uint8Array(size), dv = new DataView(out.buffer);
  out.set([70, 84, 65, 49], 0); dv.setUint32(4, hb.length, true); out.set(hb, 8);
  let off = hp;
  for (const c of cols) {
    const T = c.dtype === 'f8' ? Float64Array : Float32Array, x = c.a instanceof T && c.a.length === N ? c.a : T.from({ length: N }, (_, i) => c.a[i]);
    out.set(new Uint8Array(x.buffer, x.byteOffset, N * T.BYTES_PER_ELEMENT), off); off += N * T.BYTES_PER_ELEMENT;
  }
  return out;
}
const mlSize = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

async function mlSend() {
  await fileHashesReady();
  if (!S.grid || S.busy) return;
  const port = mlPort(), body = mlPayload();
  msg(`MATLAB 으로 보내는 중… (${mlSize(body.length)}, 이 PC 의 127.0.0.1:${port})`);
  let r;
  try {
    // text/plain = 단순 요청 (사전 확인 없이 바로 전송). MATLAB 쪽은 CORS 머리를 붙여 답함
    r = await fetch(`http://127.0.0.1:${port}/fta`, { method: 'POST', body: new Blob([body], { type: 'text/plain' }), mode: 'cors', cache: 'no-store' });
  } catch (e) {
    msg(`MATLAB 이 받을 준비가 되어 있지 않습니다. MATLAB 에서 먼저 fta_app 의 'HTML 에서 받기' 를 누르거나 fta_receive 를 실행한 뒤 다시 누르세요. (127.0.0.1:${port})`, 'err');
    return false;
  }
  let j = {}; try { j = await r.json(); } catch (e) { /* 빈 답 */ }
  if (!r.ok || !j.ok) { msg(`MATLAB 이 자료를 읽지 못했습니다: ${esc(j.error || r.status)}`, 'err'); return false; }
  msg(`MATLAB 으로 보냈습니다: 이륙 ${j.takeoffs ?? '?'} · 착륙 ${j.landings ?? '?'}, 공통 시간축 ${S.grid.N.toLocaleString()} 행 (${mlSize(body.length)}). 파일은 만들지 않았습니다.`, 'ok');
  return true;
}

/* 클립보드용 글자: 'FTA1Z:' + 원래 크기 + ':' + base64(zlib 압축(FTA1 자료)) */
async function mlClipText() {
  const p = mlPayload();
  const z = await new Response(new Blob([p]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  const u = new Uint8Array(z), parts = [];
  for (let i = 0; i < u.length; i += 3 * 21845) parts.push(btoa(String.fromCharCode.apply(null, u.subarray(i, i + 3 * 21845))));
  return `FTA1Z:${p.length}:` + parts.join('');
}
const ML_CLIP_MAX = 200 * 1048576;
async function mlCopy() {
  if (!S.grid || S.busy) return;
  await fileHashesReady();
  msg('MATLAB 용으로 압축하는 중…');
  const t = await mlClipText();
  if (t.length > ML_CLIP_MAX) { msg(`자료가 커서(${mlSize(t.length)}) 클립보드로 넘기기 어렵습니다. 'MATLAB 으로 바로 보내기' 를 쓰세요.`, 'err'); return false; }
  try { await navigator.clipboard.writeText(t); } catch (e) { msg(`클립보드에 넣지 못했습니다: ${esc(e.message)}`, 'err'); return false; }
  msg(`MATLAB 용으로 복사했습니다 (${mlSize(t.length)}). MATLAB 에서 fta_app 의 'HTML 에서 붙여넣기' 또는 D = fta_paste; 파일은 만들지 않았습니다.`, 'ok');
  return true;
}

document.addEventListener('click', e => {
  const t = e.target; if (!t || !t.id) return;
  if (t.id === 'btnMlSend') { const m = t.closest('.menu'); if (m) m.classList.remove('on'); Promise.resolve(mlSend()).then(pendingWarn); }
  else if (t.id === 'btnMlCopy') { const m = t.closest('.menu'); if (m) m.classList.remove('on'); Promise.resolve(mlCopy()).then(pendingWarn); }
});
