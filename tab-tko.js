'use strict';
/* 이륙거리 판정 탭 (0.95.0): TakeoffLearn 화면(vendor/takeoff/TakeoffLearn_web.html, 엔진은 고치지 않음)을 iframe 으로 띄우고,
 * 분석한 이륙을 비행시험 줄로 보낸다 (tkolink.js tkoRowOn → postMessage 'fta-tko-add' → 답 'fta-tko-added').
 * 폴더판은 파일을 그대로 읽고, 단일 HTML 은 scripts/single-html.js 가 넣은 <script id="tkoDoc"> (base64) 를 srcdoc 으로 씀.
 * TakeoffLearn 자료는 그 화면이 브라우저 저장소(TakeoffLearnWeb.v1)에 따로 둔다. */
const TKO = { ready: null };
function tkoFrame() {
  if (TKO.ready) return TKO.ready;
  const f = $('#tkoFrame');
  TKO.ready = new Promise(res => {
    f.addEventListener('load', () => { tkoSkinSend(f); res(f); }, { once: true });
    const doc = document.getElementById('tkoDoc'), b64 = doc ? doc.textContent.trim() : '';
    // 0.98.2 다크 · 라이트를 바꾸면 이륙거리 판정 화면도 (tko-skin.js)
    new MutationObserver(() => tkoSkinSend(f)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    if (b64) f.srcdoc = tkoSkinInto(new TextDecoder().decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0))));
    else f.src = 'vendor/takeoff/TakeoffLearn_web.html';
  });
  return TKO.ready;
}
function tkoMeta() {
  const ti = testInfo(), d = new Date(), p = n => String(n).padStart(2, '0');
  return { no: ti.no, base: base(), date: ti.date, today: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, ac: ti.ac, ver: APP_VERSION, files: S.files.map(F => F.name) };
}
function tkoRows(TO) { return S.grid && S.ev ? tkoRowsOn(evtDat(), TO || S.ev.TO, tkoMeta()) : []; }
/** 보내고 답을 기다림. quiet = TakeoffLearn 쪽 확인 창 없이 (시험용) */
async function tkoSend(rows, quiet = false) {
  if (!rows.length) { msg('보낼 이륙이 없습니다. 자료를 열고 분석하세요.', 'warn'); return null; }
  showTab('tko');
  const f = await tkoFrame();
  const r = await new Promise(res => {
    const on = ev => { if (ev.source !== f.contentWindow || !ev.data || ev.data.type !== 'fta-tko-added') return; window.removeEventListener('message', on); res(ev.data); };
    window.addEventListener('message', on);
    f.contentWindow.postMessage({ type: 'fta-tko-add', ac: tkoAc(), quiet, rows: rows.map(x => ({ row: x.row.map(v => (isFinite(v) ? v : null)), info: x.info })) }, '*');
  });
  if (r.err) msg('이륙거리 판정: ' + r.err, 'warn');
  else if (r.cancel) msg('이륙거리 판정으로 보내기를 취소했습니다.');
  else msg(`이륙거리 판정 (${r.ac}): 새 줄 ${r.added} · 고친 줄 ${r.updated}. 사용 칸은 0 이니 값을 확인한 뒤 1 로 바꾸세요.`, 'ok');
  return r;
}
/** 0.98.0: 이륙거리 판정 화면의 비행시험 표 전체 + 엔진 진단 ('fta-tko-get' → 'fta-tko-data'). 화면을 바꾸지 않고 뒤에서 읽음 */
async function tkoGet() {
  const f = await tkoFrame();
  return new Promise((res, rej) => {
    const on = ev => { if (ev.source !== f.contentWindow || !ev.data || ev.data.type !== 'fta-tko-data') return; clearTimeout(to); window.removeEventListener('message', on); res(ev.data); };
    const to = setTimeout(() => { window.removeEventListener('message', on); rej(new Error('20 초 안에 답이 없습니다')); }, 20000);
    window.addEventListener('message', on);
    f.contentWindow.postMessage({ type: 'fta-tko-get' }, '*');
  });
}
const TKO_HEAD = ['시험 ID', '중량 kg', '기온 °C', '고도 m', '정풍 m/s', '지상활주 m', '이륙속도 km/h', '15 m 거리 m', '확인할 것'];
function renderTko() {
  const rows = tkoRows(), b = $('#tkoAll');
  b.disabled = !rows.length; b.textContent = rows.length ? `분석한 이륙 ${rows.length}개 보내기` : '분석한 이륙 보내기';
  $('#tkoPrev').innerHTML = rows.length ? `<table><tr>${TKO_HEAD.map(h => `<th>${h}</th>`).join('')}</tr>` +
    rows.map(x => `<tr><td>${esc(x.info[0])}</td>${[0, 1, 2, 3, 5, 10, 17].map(i => `<td class="num">${isFinite(x.row[i]) ? x.row[i] : '-'}</td>`).join('')}<td class="hint">${esc(x.notes.join(' · '))}</td></tr>`).join('') + '</table>'
    : '<span class="hint">자료를 열고 분석하면 이륙마다 보낼 값이 여기에 나옵니다.</span>';
  accAcFill(); tkoFrame();
}
function bindTko() {
  accAcBind($('#tkoAcSel')); accAcBind($('#evtAc'));
  $('#evtAcc').addEventListener('click', () => { const [ty, i] = String($('#evtSel').value).split(':'); if (ty === 'ld' && S.ev && S.ev.LD[+i]) ldSave(S.ev.LD[+i]); });
  $('#tkoAll').addEventListener('click', () => tkoSend(tkoRows()));
  $('#evtTko').addEventListener('click', () => {
    const [ty, i] = String($('#evtSel').value).split(':');
    if (ty === 'to' && S.ev && S.ev.TO[+i]) tkoSend(tkoRows([S.ev.TO[+i]]));
  });
}
