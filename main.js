'use strict';
/* 샘플 자료 · 단추 연결 · 시작(init) (v0.58, app.js 에서 떼어 냄 — index.html 에서 app.js 다음, 이 순서대로 읽음) */
/* ---------- 샘플 데이터 (가상) ---------- */
function makeSample() {
  // 행 기준 50 Hz. 각 신호는 다른 주기로만 값이 채워짐 (빈 칸 = 그 시각에 갱신 없음)
  const dt = 0.02, lat0 = 37.8638, lon0 = 127.1760, elev = 150, rwy = 31;
  let t = 0, x = 0, y = 0, h = 0, v = 0, hdg = 300, vs = 0, st = 'idle', ts = 0, mode = 1, bounce = -1, brake = 0, rs = null;
  const rnd = (s) => (Math.random() - 0.5) * 2 * s;
  const head = ['TIME_UTC', 'GPS_TOW_s', 'GPS_LAT_deg', 'GPS_LON_deg', 'GPS_ALT_WGS84_m', 'GPS_GND_SPD_kmh', 'ADC_ALT_MSL_m', 'ADC_EAS_kmh', 'RAD_ALT_m', 'WOW_NLG', 'WOW_LMG', 'WOW_RMG', 'BRAKE_REL', 'FLT_CTRL_MODE', 'AHRS_PITCH_deg', 'AHRS_ROLL_deg', 'AHRS_HDG_deg'];
  const FC = [0, 17, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], GP = [1, 2, 3, 4, 5];
  head[17] = 'ADC_TIME';
  const fcc = [FC.map(i => head[i]).join(',')], gps = [['GPS_TIME', ...GP.map(i => head[i])].join(',')];
  const go = (s) => { st = s; ts = t; };
  const toward = (a, b, r) => a + Math.max(-r * dt, Math.min(r * dt, b - a));
  let roll = 0, pitch = 0, k = 0;
  // eslint-disable-next-line no-unmodified-loop-condition -- st 는 go() 안에서 바뀜
  while (st !== 'done') {
    const e = t - ts;
    let tr = 0;   // turn rate deg/s
    switch (st) {
      case 'idle': mode = 1; v = 0; brake = 0; if (e > 20) go('taxi'); break;
      case 'taxi': mode = 1; brake = 1; v = toward(v, 4.2, 0.8); tr = (rwy - hdg + 360) % 360 > 2 && e > 15 ? 2 : 0; if (e > 50) go('hold'); break;
      case 'hold': mode = 2; brake = 0; v = toward(v, 0, 1.5); hdg = toward(hdg, rwy, 2); if (e > 12) { go('roll'); rs = [x, y]; } break;
      case 'roll': mode = 2; brake = 1; v += 2.4 * dt; pitch = v > 38 ? toward(pitch, 8, 3) : 0; if (v >= 42) { go('climb'); } break;
      case 'climb': mode = 3; v = toward(v, 55, 0.8); vs = toward(vs, 5, 2); pitch = toward(pitch, 9, 2); if (h > 300) go('lv1'); break;
      case 'lv1': mode = 4; vs = toward(vs, 0, 1); v = toward(v, 60, 0.5); pitch = toward(pitch, 2, 2); if (e > 40) go('turn1'); break;
      case 'turn1': mode = 5; tr = 3; if (e > 60) go('dw'); break;
      case 'dw': mode = 6; if (e > 147) go('turn2'); break;
      case 'turn2': mode = 7; tr = 3; vs = toward(vs, -2, 0.5); if (e > 60) go('final'); break;
      case 'final': mode = 8; v = toward(v, 40, 0.4); vs = toward(vs, h > 20 ? -3 : -0.8, 0.8); pitch = toward(pitch, h > 10 ? 2 : 5, 2);
        if (h <= 0.05) { h = 0; vs = 0; bounce = t; go('ldroll'); } break;
      case 'ldroll': mode = 9; brake = 0; v = toward(v, 0, 3); pitch = toward(pitch, 0, 3); if (v < 5.5) go('taxiin'); break;
      case 'taxiin': mode = 9; brake = 1; v = toward(v, 4, 0.8); tr = e > 10 && e < 40 ? 3 : 0; if (e > 45) go('stop'); break;
      case 'stop': mode = 1; brake = 0; v = toward(v, 0, 1.5); if (e > 15) go('done'); break;
    }
    hdg = (hdg + tr * dt + 360) % 360;
    roll = toward(roll, st === 'turn1' || st === 'turn2' ? 25 : 0, 8);
    h = Math.max(0, h + vs * dt);
    x += v * Math.sin(hdg * Math.PI / 180) * dt; y += v * Math.cos(hdg * Math.PI / 180) * dt;
    if (st === 'final') { x += 0.15 * Math.sin((rwy + 90) * Math.PI / 180) * dt; y += 0.15 * Math.cos((rwy + 90) * Math.PI / 180) * dt; }   // 측풍 편류
    const air = h > 0.05 || st === 'final';
    let wl = air ? 0 : 1, wr = wl, wn = air || pitch > 1.5 ? 0 : 1;
    if (bounce > 0) {
      if (t - bounce < 0.15) wr = 0;                                   // 좌 주륜 먼저 접지
      if (t - bounce > 0.3 && t - bounce < 0.5) wl = wr = 0;           // 접지 직후 튐(바운스)
    }
    const lat = lat0 + y / 111320, lon = lon0 + x / (111320 * Math.cos(lat0 * Math.PI / 180));
    const sod = 2 * 3600 + 15 * 60 + t;
    const hh = Math.floor(sod / 3600), mm = Math.floor(sod % 3600 / 60), ss = sod % 60;
    const r = new Array(head.length).fill('');
    r[0] = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${ss.toFixed(2).padStart(5, '0')}`;
    if (k % 10 === 0) {   // GPS 5 Hz
      r[1] = (4 * 86400 + sod + 18).toFixed(1); r[2] = (lat + rnd(2e-6)).toFixed(7); r[3] = (lon + rnd(2e-6)).toFixed(7);
      r[4] = (elev + 25.4 + h + rnd(0.8)).toFixed(2); r[5] = Math.max(0, v * 3.6 + rnd(0.3)).toFixed(2);
    }
    if (k % 2 === 0) {    // 대기자료 25 Hz (자기 시간 열 ADC_TIME)
      r[17] = r[0];
      r[6] = (elev + h + rnd(0.3)).toFixed(2);
      const eas = v * 3.6 + 18 * Math.cos((hdg - rwy) * Math.PI / 180);
      r[7] = (eas < 40 ? 0 : eas + rnd(0.5)).toFixed(2);
    }
    if (k % 5 === 0 && h < 700) r[8] = (h + 0.4 + rnd(0.1)).toFixed(2);  // 레이더고도 10 Hz
    r[9] = wn; r[10] = wl; r[11] = wr;                                       // WOW 50 Hz
    if (k % 5 === 0) r[12] = brake;                                          // 브레이크 10 Hz
    if (k % 25 === 0) r[13] = mode;                                          // 조종방식 2 Hz
    r[14] = (pitch + rnd(0.1)).toFixed(2); r[15] = (roll + rnd(0.1)).toFixed(2); r[16] = hdg.toFixed(2);
    fcc.push(FC.map(i => r[i]).join(','));
    if (k % 10 === 0) { const g = sod + 18, gh = Math.floor(g / 3600), gm = Math.floor(g % 3600 / 60), gsx = g % 60;
      gps.push([`${String(gh).padStart(2, '0')}:${String(gm).padStart(2, '0')}:${gsx.toFixed(2).padStart(5, '0')}`, ...GP.map(i => r[i])].join(',')); }
    t += dt; k++;
  }
  // 샘플용 활주로: 이륙 시작 40 m 뒤 ~ 2400 m
  const c = Math.cos(lat0 * Math.PI / 180), ux = Math.sin(rwy * Math.PI / 180), uy = Math.cos(rwy * Math.PI / 180);
  const ll = (px, py) => [(lat0 + py / 111320).toFixed(7), (lon0 + px / (111320 * c)).toFixed(7)];
  const p1 = ll(rs[0] - 40 * ux, rs[1] - 40 * uy), p2 = ll(rs[0] + 2360 * ux, rs[1] + 2360 * uy);
  return { fcc: fcc.join('\n'), gps: gps.join('\n'), rwy: { rwy1Lat: p1[0], rwy1Lon: p1[1], rwy2Lat: p2[0], rwy2Lon: p2[1] } };
}

/* ---------- 이벤트 연결 ---------- */
function filesChanged(note) {
  dataClear(); tsSelReset();
  guessMapping();
  renderMapping();
  $('#btnApply').disabled = $('#btnRun').disabled = !S.files.length; $('#btnRun').title = S.files.length ? '열 지정 적용 & 분석 (Ctrl+Enter)' : '먼저 파일을 여세요 (열기 · 끌어 놓기 · 샘플)';
  $('#timeline').classList.remove('on'); viewReset();
  marksSet((S.pendingRecord && S.pendingRecord.marks) ? S.pendingRecord.marks.slice() : []);
  for (const b of $$('#tabs button')) b.disabled = !['map', 'cfg', 'icd', 'tool'].includes(b.dataset.tab);
  for (const id of ['#btnExpGrid', '#btnExpEv', '#btnExpMode', '#btnMlSend', '#btnMlCopy', '#btnFigZip']) $(id).disabled = true;
  showTab(curTab === 'cfg' ? 'cfg' : 'map');      // 0.92.7: 분석 설정 화면에서 프로필을 적용해도 그 화면 그대로
  msg(note || '파일별 기본 시간 열과 항목별 열을 확인하고 "열 지정 적용 & 분석"을 누르세요.', 'ok');
}
async function addFile(name, blob, opts = {}) {
  const saved = loadLS('fta.mapping', {});
  const F = { name, blob, enc: opts.enc || S.cfg.enc, src: opts.src || null, headers: [], sample: [], tcol: '', toff: 0 };
  await parseFile(F);
  const old = S.files.findIndex(x => x.name === name);
  if (old >= 0) S.files[old] = F; else S.files.push(F);
  // 시간 열 · 보정값 기억
  F.tcol = (saved.ftime || []).find(h => F.headers.includes(h)) || '';
  F.toff = F.tcol && saved.foff && isFinite(saved.foff[F.tcol]) ? +saved.foff[F.tcol] : 0;
  F.toffMem = !!F.toff;                     // 이전 자료에서 기억한 보정 — 표·분석 메시지에 표시
  const rf = S.pendingRecord && S.pendingRecord.files.find(x => x.name === name);
  if (rf) { F.tcol = String(rf.timeColumn ?? ''); F.toff = +rf.timeOffset || 0; }
}
/* 샘플이 쓴 설정(활주로·자동이륙 방식·GPS_TIME −18 s 같은 시각 보정 기억·열 지정)이 실제 자료에 남지 않게: 샘플 전 상태로 되돌림 */
/* 파일 목록 S.files 는 이 파일이 주인 (0.94.5): 열 지정 화면은 시간 열을 이 함수로 바꿈 */
function fileTimeCol(i, col) { S.files[i].tcol = col; }
/* 파일 시각 보정 (user: 사용자가 고친 값이면 '기억된 값' 표시를 끔) */
function fileTimeOff(i, v, user = true) { const F = S.files[i]; if (user && v !== F.toff) F.toffMem = false; F.toff = v; }
/* 분석 기록을 불러와 다음 분석에서 재현 확인 (한 번 쓰고 비움) */
function pendingRecordTake() { const r = S.pendingRecord; S.pendingRecord = null; return r; }
const SAMPLE_KEYS = ['fta.cfg', 'fta.mapping', 'fta.modeNames'];
function leaveSample() {
  const sn = S.sampleSnap; if (!sn) return false;
  for (const [k, v] of Object.entries(sn.ls)) { try { if (v === null) LS.removeItem(k); else LS.setItem(k, v); } catch (e) { /* 저장 공간 */ } }
  try { LS.removeItem('fta.sampleSnap'); } catch (e) { /* 저장 공간 */ }
  cfgReplace(JSON.parse(sn.cfg)); viewSet('modeNames', JSON.parse(sn.modeNames || '{}'), false); S.sampleSnap = null; resReset();
  const had = S.files.some(F => F.isSample);
  S.files = S.files.filter(F => !F.isSample); if (had) resetMapping();
  cfgToUI(); return true;
}
async function loadFiles(list) {
  uxEv('open');
  const leftSample = leaveSample();
  list = Array.from(list || []).filter(Boolean);
  const icdF = list.filter(f => /\.(accdb|mdb|accde|mde)$/i.test(f.name) || /icd.*\.json$/i.test(f.name));
  if (icdF.length) { list = list.filter(f => !icdF.includes(f)); showTab('icd'); await icdOpen(icdF); }
  if (!list.length) return;
  msg('읽는 중…');
  cfgSet({ enc: $('#enc').value });
  const errs = [], notes = [];
  for (const fl of list) {
    if (!XL.isExcelName(fl.name)) { await addFile(fl.name, fl); continue; }
    try {                                    // Excel: 시트마다 CSV 로 바꿔 CSV 파일과 똑같이 다룸 (자료 있는 시트 모두)
      msg(`Excel 읽는 중: ${fl.name} (${fmtSize(fl.size)})…`); await sleep(10);
      const parts = await excelToFiles(fl);
      for (const p of parts) await addFile(p.name, p.blob, p.text ? {} : { enc: 'utf-8', src: { file: fl.name, size: fl.size, sheet: p.sheet, kind: p.kind } });
      if (parts.length > 1) notes.push(`${fl.name}: 시트 ${parts.length}개`);
    } catch (e) { errs.push(`${fl.name}: ${e.message}`); }
  }
  filesChanged();
  if (leftSample) notes.unshift('샘플 자료와 샘플 설정(활주로·시각 보정 등)을 치웠습니다');
  if (errs.length) msg('열지 못한 파일: ' + errs.join(' · '), 'err');
  else if (notes.length) msg($('#msg').textContent + ' · ' + notes.join(' · '), 'ok');
}
/* 분석 기록·프로파일 파일 암호 (보안 · 잠금 설정에서 켬). 결과: 저장할 글 또는 null(취소) */
async function sealExport(text, kind) {
  if (!loadLS('fta.encFiles', false)) return text;
  const pw = await VAULT.askPassword({ title: '파일 암호 정하기', text: '이 파일을 열 때 넣을 암호입니다. 받는 사람에게는 파일과 다른 경로(전화 등)로 알려 주세요. 잊으면 열 수 없습니다.', confirm: true, check: true });
  if (!pw) { msg('저장을 취소했습니다.'); return null; }
  return VAULT.encryptFile(text, pw, kind);
}
async function readMaybeEncrypted(text, what) {
  const j = JSON.parse(text);
  if (!VAULT.isEncryptedFile(j)) return j;
  for (let i = 0; i < 5; i++) {
    const pw = await VAULT.askPassword({ title: `암호가 걸린 ${what} 파일`, text: i ? '암호가 맞지 않습니다. 다시 넣으세요.' : '파일을 만들 때 정한 암호를 넣으세요.' });
    if (!pw) return null;
    try { return JSON.parse(await VAULT.decryptFile(j, pw)); } catch (e) { /* 틀린 암호 */ }
  }
  throw new Error('암호가 5번 틀렸습니다.');
}
function bindLock() {
  $('#btnLock').addEventListener('click', () => VAULT.lockNow());
  $('#lockNow2').addEventListener('click', () => VAULT.lockNow());
  $('#lockPw').addEventListener('click', async () => { if (await VAULT.changePassword()) msg('앱 암호를 바꿨습니다. 저장 정보를 새 암호로 다시 암호화했습니다.', 'ok'); });
  const sel = $('#lockAuto'), m = VAULT.getAutoMin();
  if (![...sel.options].some(o => +o.value === m)) sel.insertAdjacentHTML('beforeend', `<option value="${m}">${m}분</option>`);
  sel.value = String(m); sel.addEventListener('change', () => VAULT.setAutoMin(sel.value));
  $('#encFiles').checked = !!loadLS('fta.encFiles', false);
  $('#encFiles').addEventListener('change', e => saveLS('fta.encFiles', e.target.checked));
}
/* 파일 · 열 지정 · 분해능 · 예제 자료 (1번 탭) — v0.75.1 에 init 에서 나눔 (등록 순서 그대로) */
function bindFileUI() {
  $('#file').addEventListener('change', e => { loadFiles(e.target.files); e.target.value = ''; });
  $('#enc').addEventListener('change', () => { cfgSet({ enc: $('#enc').value }); msg('인코딩은 이후에 여는 파일부터 적용됩니다. 깨진 파일은 다시 여세요.', 'ok'); });
  document.body.addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('dragover'); });
  document.body.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dragover'); });
  document.body.addEventListener('drop', () => document.body.classList.remove('dragover'));
  document.body.addEventListener('drop', e => { e.preventDefault(); loadFiles(e.dataTransfer.files); });
  $('#btnClear').addEventListener('click', () => { const ls = leaveSample(); S.files = []; resetMapping(); filesChanged(ls ? '파일을 모두 뺐습니다. 샘플 설정도 원래대로 되돌렸습니다.' : '파일을 모두 뺐습니다.'); });
  $('#fileTable').addEventListener('click', e => {
    const z = e.target.closest('[data-ftz]');
    if (z) {         // 시간대 차이 제안 적용 (0.94.7): 묶음 파일 모두의 시각 보정에 더하고 다시 분석
      const i = +z.dataset.ftz, h = (S.tzHint || {})[i]; if (!h) return;
      readMapping();
      for (const M of members(S.files[i])) { const j = S.files.indexOf(M); fileTimeOff(j, +((M.toff || 0) + h * 3600).toFixed(3)); }
      tzHintDrop(); renderMapping(); $('#btnApply').click(); return;
    }
    const b = e.target.closest('[data-fdel]'); if (!b) return;
    readMapping();
    S.files = S.files.filter((_, i) => i !== +b.dataset.fdel);
    resetMapping();      // 파일 번호가 바뀌므로 저장된 열 이름으로 다시 찾음
    filesChanged();
  });
  $('#fileTable').addEventListener('change', e => {
    if (e.target.dataset.ftime === undefined) return;
    readMapping(); const F = S.files[+e.target.dataset.ftime]; fileMem(F).tc = null;
    for (const fd of FIELDS) { const u = unref(S.map[fd.key]); if (u && u.F === F) setAutoTmap(fd.key); }
    renderMapping();
  });
  for (const id of ['#mapShowAll', '#mapShowTime']) $(id).addEventListener('change', mapView);
  { const op = loadLS('fta.fsOpen', {});           // 설정 칸 펼침 상태 기억
    for (const d of $$('details.fs')) { if (op[d.dataset.fs] !== undefined) d.open = !!op[d.dataset.fs];
      d.addEventListener('toggle', () => { if ($('#cfgFind').value.trim()) return; op[d.dataset.fs] = d.open; saveLS('fta.fsOpen', op); }); }
    $('#cfgFind').addEventListener('input', e => cfgFindApply(e.target.value)); }
  $('#mapTable').addEventListener('change', e => {
    if (e.target.dataset.res !== undefined) {             // 열 분해능 (icd.js)
      const u = unref(S.map[e.target.dataset.res]); if (!u) return;
      const v = parseFloat(e.target.value);
      resPut(u.h, isFinite(v) && v !== 0 && v !== 1 ? v : undefined);
      saveRes(); renderMapping(); return;
    }
    const k = e.target.dataset.map; if (k === undefined) return;
    readMapping();
    setAutoTmap(k);
    mapUserPick(k);      // 직접 지정: 이름의 단위 · 같은 열을 쓰던 다른 항목 비움 (mapstate.js)
    renderMapping();
  });
  $('#mapTable').addEventListener('click', e => {
    const b = e.target.closest('[data-resicd]'); if (!b) return;
    const u = unref(S.map[b.dataset.resicd]), k = parseFloat(b.dataset.k); if (!u || !ICD.idx || !isFinite(k) || !(icdResAll(u.h) || []).some(x => x.k === k)) { renderMapping(); return; }
    resPut(u.h, k); saveRes(); renderMapping(); msg(`${u.h}: ICD 분해능 ×${+k.toPrecision(6)} 을 넣었습니다. "열 지정 적용 & 분석" 으로 다시 계산하세요.`, 'ok');
  });
  $('#btnResImp').addEventListener('click', () => $('#resFile').click());
  $('#resFile').addEventListener('change', async e => {
    const fl = e.target.files[0]; if (!fl) return;
    try {
      let src;
      if (/\.(accdb|mdb|accde|mde)$/i.test(fl.name)) src = await resAccessTables(fl);        // ESICD Access 파일 그대로 (v0.51.1)
      else {
        const x = await xlRead(fl);
        src = x.text ? await fl.text() : x.sheets.map(q => ({ name: q.name, rows: q.rows.map(r => (r || []).map(v => v ?? '')) })).filter(q => q.rows.length);
        if (!x.text && !src.length) throw new Error('자료가 있는 시트가 없습니다');
      }
      const R = resImport(src);
      renderMapping();
      msg(`분해능 표 "${fl.name}" (${R.tables.length ? `표 ${R.tables.join(', ')}` : `이름 열 ${R.nameCol} · 분해능 열 ${R.kCol}`}): ${R.n}개 이름의 분해능을 기억했습니다${S.files.length ? ` · 지금 파일의 열 ${R.hit.length}개에 적용${R.hit.length ? ` (${R.hit.slice(0, 5).join(', ')}${R.hit.length > 5 ? ' …' : ''})` : ''}` : ''}.`
        + (R.one ? ` 분해능 1 은 ${R.one}개 뺌.` : '') + (R.conf.length ? ` 같은 이름에 분해능이 달라 넣지 않음 ${R.conf.length}개 (${R.conf.slice(0, 4).join(', ')}). 줄에 직접 넣으세요.` : '')
        + (R.off ? ` 오프셋이 있는 항목 ${R.off}개는 분해능만 넣었습니다.` : '') + (S.files.length ? ' "열 지정 적용 & 분석" 으로 다시 계산하세요.' : '') + (typeof src !== 'string' ? ' 다음에는 "분해능 표 내보내기" 로 저장한 작은 CSV 나 기체 프로필을 쓰면 원본을 다시 읽지 않아도 됩니다.' : ''), R.conf.length || R.off ? 'warn' : 'ok');
    } catch (er) { msg('분해능 표 오류: ' + er.message, 'err'); }
    e.target.value = '';
  });
  $('#btnResExp').addEventListener('click', () => {
    const n = Object.keys(resTab()).length; if (!n) return msg('기억한 분해능이 없습니다.', 'err');
    download('resolution_table.csv', resExportCsv(), 'text/csv'); msg(`분해능 ${n}개를 resolution_table.csv 로 내보냈습니다.`, 'ok');
  });
  $('#resIcdOn').addEventListener('change', e => { cfgSet({ resIcd: e.target.checked }, { rerun: true }); renderMapping(); });
  $('#btnResIcd').addEventListener('click', () => {
    const R = resFromIcd();
    if (R.noDict) { msg('ICD 사전이 없습니다. 왼쪽 "ICD 사전" 에서 먼저 가져오세요.', 'err'); return; }
    saveRes(); renderMapping();
    const P = (ICD.dict.tables || []).filter(t => t.use === 'param' && t.roles), nmCol = [...new Set(P.map(t => t.roles.name || t.roles.id).filter(Boolean))].join('·') || '없음', kCol = [...new Set(P.map(t => t.roles.k).filter(Boolean))].join('·') || '없음';
    const why = `CSV 열 ${R.cols}개 중 ICD 이름과 같은 열 ${R.cols - R.miss.length}개 (ICD 이름 열: ${nmCol}, 분해능 열: ${kCol})${R.one.length ? ` · 분해능이 없거나 1 인 열 ${R.one.length}개` : ''}${R.conf.length ? ` · 메시지마다 분해능이 달라 넣지 않은 열 ${R.conf.length}개 (${
        R.conf.slice(0, 3).join(', ')}. 줄의 ICD 단추로 고르세요)` : ''}${R.miss.length ? ` · ICD 에 없는 열 ${R.miss.length}개 (예: ${R.miss.slice(0, 4).join(', ')})` : ''}`;
    msg(R.n ? `ICD 사전에서 분해능 ${R.n}개 열에 넣음: ${R.list.slice(0, 6).join(', ')}${R.n > 6 ? ' …' : ''}. ${why}. "열 지정 적용 & 분석" 으로 다시 계산하세요.` : `분해능을 넣은 열이 없습니다. ${why}. ICD 이름 열·분해능 열이 틀리면 왼쪽 'ICD 사전 → 표 구성 → 열 바꾸기' 에서 고치세요.`, R.n ? 'ok' : 'warn');
  });
  $('#resList').addEventListener('click', e => {
    if (e.target.id !== 'btnResClr') return;
    const used = new Set([...Object.values(S.map), ...S.extras].map(r => unref(r)).filter(Boolean).map(u => u.h)), T = resTab();
    for (const h of Object.keys(T)) if (used.has(h)) resPut(h);
    saveRes(); renderMapping(); msg('쓰는 열의 분해능을 모두 지웠습니다.', 'ok');
  });
  $('#btnReguess').addEventListener('click', () => {
    resetMapping(); guessMapping(true); renderMapping();
    const n = FIELDS.filter(fd => S.map[fd.key]).length;
    msg(`열 이름·단위·값으로 다시 판단했습니다: ${n}개 항목을 찾았습니다. 신뢰도 '보통'인 것은 확인하세요.`, 'ok');
  });
  $('#previewSel').addEventListener('change', renderPreview);
  $('#concatBox').addEventListener('change', () => { cfgFromUI(); resetMapping(); filesChanged(); });
  // 샘플 불러오기 (짧은 샘플 · 0.89.0 긴 샘플 공통): 파일마다 [이름, 내용, 시간 열, 시각 보정 s]
  const loadSample = async (smp, files, ato, ald, note) => {
    uxEv('open');
    if (!S.sampleSnap) { S.sampleSnap = { ls: Object.fromEntries(SAMPLE_KEYS.map(k => [k, LS.getItem(k)])), cfg: JSON.stringify(S.cfg), modeNames: JSON.stringify(S.modeNames) }; saveLS('fta.sampleSnap', S.sampleSnap); }
    S.files = []; resetMapping();
    for (const [nm, txt] of files) await addFile(nm, new Blob([txt]));
    files.forEach(([, , tc, off], i) => { S.files[i].isSample = true; if (tc) { S.files[i].tcol = tc; S.files[i].toff = off; } });
    if (!allRunways().length) cfgPut('runways', [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '', n2: '' }]);
    if (S.cfg.atoMode === '') cfgPut('atoMode', ato);
    if (ald && S.cfg.aldMode === '') cfgPut('aldMode', ald);
    cfgSet(); cfgToUI();
    filesChanged(note);
    if (confirm(`샘플 CSV 파일 ${files.length}개도 내려받을까요? (취소해도 바로 시험할 수 있습니다)`)) for (const [nm, txt] of files) download(nm, txt);
  };
  $('#btnSample').addEventListener('click', () => { const smp = makeSample();
    return loadSample(smp, [['sample_fcc.csv', smp.fcc], ['sample_gps.csv', smp.gps, 'GPS_TIME', -18]], '2', '',
      '샘플 2개 파일(비행제어 50 Hz + GPS 5 Hz, GPS 시각이라 -18 s 보정)을 불러왔습니다. 샘플용 활주로·자동이륙 방식·시각 보정은 샘플에만 쓰고, 실제 자료를 열거나 파일을 모두 빼면 원래 설정으로 되돌립니다.'); });
  $('#btnSampleLong').addEventListener('click', () => { const smp = makeSampleLong();
    return loadSample(smp, [['long_fcc.csv', smp.fcc], ['long_eng.csv', smp.eng], ['long_gps.csv', smp.gps, 'GPS_TIME', -18]], String(LONG_MODES.ato), String(LONG_MODES.ald),
      '긴 샘플 3개 파일(약 76분: 비행제어 20 Hz · 엔진/연료 2 Hz · GNSS 5 Hz, GNSS 는 GPS 시각이라 -18 s 보정)을 불러왔습니다. 임무 중 노브 · 점항법 · 자동임무 · 카메라 유도, 복행 한 번, ' +
      '체계모드 · 연료 · GNSS 품질 · 엔진 열이 모두 들어 있습니다. 샘플용 설정은 실제 자료를 열면 원래대로 되돌립니다.'); });
  $('#btnSampleMission').addEventListener('click', async () => {
    msg('5시간 임무 샘플을 만드는 중입니다 (몇 초 걸립니다).', ''); await new Promise(r => { setTimeout(r, 30); });
    const smp = makeSampleMission();
    return loadSample(smp, [['mis_fcc.csv', smp.fcc], ['mis_cmd.csv', smp.cmd], ['mis_status.csv', smp.stat], ['mis_eng.csv', smp.eng], ['mis_gps.csv', smp.gps, 'GPS_TIME', -18]],
      String(MIS_MODES.ato), String(MIS_MODES.ald),
      '5시간 임무 샘플 5개 파일(약 4시간 55분: 비행제어 10 Hz · 통제명령 5 Hz · 상태정보 1 Hz · 엔진/연료 2 Hz · GNSS 5 Hz, GNSS 는 GPS 시각이라 -18 s 보정)을 불러왔습니다. ' +
      '최고 5000 m, 점검 · 노브 시험 카드 · 점항법 · 자동임무 · 카메라 유도 · 자동귀환 · 복행 한 번이 들어 있습니다. 샘플용 설정은 실제 자료를 열면 원래대로 되돌립니다.');
  });
  $('#btnApply').addEventListener('click', runAnalysis);
}
/* 분석 실행 · 탭 이동 · 시간 그래프 · 궤적 · X-Y · 이착륙 · 조종방식 표 · 내보내기 — v0.75.1 에 init 에서 나눔 (등록 순서 그대로) */
function bindTabUI() {
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) showTab(b.dataset.tab); });
  $('#extraFilter').addEventListener('input', renderExtraList);
  $('#extraList').addEventListener('change', e => {
    const h = e.target.dataset.extra; if (!h) return;
    extrasToggle(h, e.target.checked);
  });
  $('#tsDraw').addEventListener('click', renderTs);
  $('#tsRangeGo').addEventListener('click', tsApplyRange);
  for (const id of ['#tsT0', '#tsT1']) $(id).addEventListener('keydown', e => { if (e.key === 'Enter') tsApplyRange(); });
  $('#tsRangeAll').addEventListener('click', () => { $('#tsRangeMsg').textContent = ''; $('#tsSeg').value = ''; tsModeSelAll(); tsModeFilterHtml(); setView(null); });
  $('#tsSeg').addEventListener('change', e => tsPickSeg(e.target.value));
  $('#tab-ts').addEventListener('change', e => {
    if (e.target.id === 'tsFilter') return;
    if (e.target.dataset.panel !== undefined) viewPut('panels', e.target.dataset.panel, +e.target.value);
    if (e.target.dataset.axis !== undefined) viewPut('axes', e.target.dataset.axis, e.target.value);
    if (e.target.id === 'tsXTop') viewSet('xTop', e.target.value);
    if (e.target.id === 'tsXBot') { cfgSet({ timeDisp: e.target.value }); cfgToUI(); }
    if (e.target.matches('input, select')) renderTs();
  });
  $('#tsPanelReset').addEventListener('click', () => applyTsTemplate('기본'));
  $('#tsTpl').addEventListener('click', e => { const b = e.target.closest('[data-tpl]'); if (b) applyTsTemplate(b.dataset.tpl); });
  $('#tsFilter').addEventListener('input', tsFilterInput);
  $('#tsAll').addEventListener('click', () => { tsModeSelAll(); tsModeFilterHtml(); renderTs(); });
  $('#tsZoomSel').addEventListener('click', () => { renderTs(); tsZoomSel(); });
  $('#tsModes').addEventListener('change', e => { if (e.target.matches('[data-tsm]')) renderTs(); });
  $('#tsSys').addEventListener('change', e => { if (e.target.matches('[data-tss]')) tsSysChanged(); });
  $('#tab-trk').addEventListener('change', renderTrack);
  $('#tab-xy').addEventListener('change', e => { if (!e.target.closest('#xyAxEd')) renderXY(); });
  $('#xyPresets').addEventListener('click', e => { const b = e.target.closest('[data-xy]'); if (!b) return; const [x, y] = b.dataset.xy.split(','); $('#xyX').value = x; xyAxesSet({ L: [y], R: [] }); renderXY(); });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-curclear],[data-curdel],[data-curcopy]'); if (!b) return;
    if (b.dataset.curclear) { const d = document.getElementById(b.dataset.curclear); d._cur = { pts: [] }; drawCursor(d); }
    if (b.dataset.curdel) { const [id, k] = b.dataset.curdel.split(':'); delCursor(document.getElementById(id), +k); }
    if (b.dataset.curcopy) copyTables(['#' + b.dataset.curcopy + 'CurTbl']);
  });
  document.addEventListener('change', e => {
    if (e.target.dataset.curdelta === undefined) return;
    curDeltaSet(e.target.value);
    for (const d of $$('.plot')) if (curList(d._cur).length) renderCursor(d);
  });
  $('#evtSel').addEventListener('change', renderEvt);
  $('#modeTable').addEventListener('change', e => {
    if (e.target.dataset.ato !== undefined) {
      cfgSet({ atoMode: e.target.dataset.ato }); cfgToUI(); recompute(['atoMode']);   // v0.82: 연료 · 성능도 다시 (전에는 이전 자동이륙 기준 그대로)
      msg(`자동이륙 방식을 "${modeName(+S.cfg.atoMode)}"(으)로 지정했습니다. 이륙 판정을 다시 계산했습니다.`, 'ok'); return;
    }
    const v = e.target.dataset.mname; if (v === undefined) return;
    viewPut('modeNames', v, e.target.value.trim() || undefined); setTimeout(() => { renderModeTimes(); renderModes(); }, 0);
  });
  $('#mtRange').addEventListener('change', renderModeTimes);
  $('#mtMin').addEventListener('input', renderModeTimes);
  $('#ovFlCopy').addEventListener('click', () => copyTables(['#ovFlTable']));
  $('#mtCopy').addEventListener('click', () => copyTables(['#mtFlights table', '#mtTable'].filter(id => $(id))));
  $('#btnExpGrid').addEventListener('click', () => fileHashesReady().then(exportGrid));
  $('#btnFigZip').addEventListener('click', () => makeDeck('figs'));
  $('#btnExpEv').addEventListener('click', () => fileHashesReady().then(exportEvents));
  $('#btnExpMode').addEventListener('click', () => fileHashesReady().then(exportModes));
  $('#btnRecSave').addEventListener('click', async () => { await fileHashesReady(); const t = await sealExport(JSON.stringify(analysisRecord(), null, 2), 'record'); if (t != null) download(`${base()}_record.json`, t, 'application/json'); pendingWarn(); });
  $('#btnReport').addEventListener('click', () => { flowReported(); renderFlow(); return makeReport(); });
  $('#ovKpis').addEventListener('click', e => { if (e.target.closest('[data-flow]')) flowGo('res'); });
  $('#flow').addEventListener('click', e => { const b = e.target.closest('[data-flow]'); if (b && b.getAttribute('aria-disabled') !== 'true') flowGo(b.dataset.flow); });
}
/* 분석 기록 열기 · 기체 프로파일 · 설정 칸 — v0.75.1 에 init 에서 나눔 (등록 순서 그대로) */
function bindRecordUI() {
  $('#btnRecOpen').addEventListener('click', () => $('#recFile').click());
  $('#recFile').addEventListener('change', async e => {
    const fl = e.target.files[0]; if (!fl) return;
    try {
      const rec = await readMaybeEncrypted(await fl.text(), '분석 기록'); if (!rec) { e.target.value = ''; return; }
      if (rec.type !== 'flight-test-analysis-record') throw new Error('분석 기록 파일이 아닙니다.');
      await applyProfile(rec.profile);
      S.pendingRecord = rec;
      // 파일별 시간 열·보정은 기록 그대로
      for (const rf of rec.files) { const F = S.files.find(x => x.name === rf.name); if (F) { F.tcol = String(rf.timeColumn ?? ''); F.toff = +rf.timeOffset || 0; } }
      renderMapping();
      const need = rec.files.filter(rf => rf.used).map(rf => rf.name), have = S.files.map(F => F.name);
      const miss = need.filter(n => !have.includes(n));
      msg(`분석 기록(${ofcDate(rec.created, true)}, 버전 ${rec.appVersion})의 설정을 적용했습니다. ` + (miss.length ? `기록의 파일을 여세요: ${miss.join(', ')}. ` : '') + '"열 지정 적용 & 분석"을 누르면 기록과 결과를 비교합니다.', 'ok');
    } catch (er) { msg('분석 기록 오류: ' + er.message, 'err'); }
    e.target.value = '';
  });
  $('#profApply').addEventListener('click', () => { const n = $('#profSel').value, P = profiles(); if (!n || !P[n]) return msg('적용할 프로파일을 고르세요.', 'err'); applyProfile(P[n]); });
  $('#profSave').addEventListener('click', () => {
    const n = $('#profName').value.trim(); if (!n) return msg('프로파일 이름을 넣으세요(예: 기체 이름).', 'err');
    const P = profiles(); P[n] = currentProfile(n, true); saveLS('fta.profiles', P); saveLS('fta.profileCur', n); renderProfileUI();
    msg(`현재 설정을 프로파일 "${n}" (판 ${P[n].rev})으로 저장했습니다.`, 'ok');
  });
  $('#profDel').addEventListener('click', () => { const n = $('#profSel').value, P = profiles(); if (!n) return; delete P[n]; saveLS('fta.profiles', P); if (loadLS('fta.profileCur', '') === n) saveLS('fta.profileCur', ''); renderProfileUI(); msg(`프로파일 "${n}"을 지웠습니다.`, 'ok'); });
  $('#profExport').addEventListener('click', () => {
    const n = $('#profName').value.trim() || $('#profSel').value || '기체';
    sealExport(JSON.stringify(currentProfile(n), null, 2), 'profile').then(t => { if (t != null) download('aircraft_profile.json', t, 'application/json'); });
  });
  $('#profImport').addEventListener('click', () => $('#profFile').click());
  $('#profFile').addEventListener('change', async e => {
    const fl = e.target.files[0]; if (!fl) return;
    try {
      const j = await readMaybeEncrypted(await fl.text(), '프로파일'); if (!j) { e.target.value = ''; return; }
      if (!j.cfg && !j.mapping) throw new Error('프로파일 파일이 아닙니다.');
      const n = j.name || fl.name.replace(/\.json$/i, '');
      j.name = n; const P = profiles(); P[n] = j; saveLS('fta.profiles', P);
      await applyProfile(j);
    } catch (er) { msg('프로파일 파일 오류: ' + er.message, 'err'); }
    e.target.value = '';
  });
  for (const el of $$('#tab-evt [data-cfg], #tab-info [data-cfg]')) el.addEventListener('change', () => { cfgFromUI('#tab-evt, #tab-info'); if (S.grid) showTab(curTab); });   // v0.70: 자기 칸만 (데이터 탭 칸은 [분석] 때)
  for (const ev of ['change', 'input']) for (const sec of ['#tab-map', '#tab-cfg']) $(sec).addEventListener(ev, () => { clearTimeout(S._pendT); S._pendT = setTimeout(pendingNote, 150); });   // v0.70: 다시 분석 알림   // 화면 설정: 바로 다시 계산
  $('#lkBox').addEventListener('click', e => { const tr = e.target.closest('tr[data-lkt]'); if (!tr) return; const t = +tr.dataset.lkt; tsRangeSet([t - 30, t + 30]); showTab('ts'); });
  $('#evtWindCopy').onclick = () => copyTables(['#evtWindTable']);
  $('[data-cfg=yZero]').addEventListener('change', e => { cfgSet({ yZero: e.target.checked }); if (S.grid) showTab(curTab); });
  $('[data-cfg=legendPos]').addEventListener('change', e => { cfgSet({ legendPos: e.target.value }); if (S.grid) showTab(curTab); });
}
/* 활주로 목록 (추가 · 내장 · 파일) — v0.75.1 에 init 에서 나눔 (등록 순서 그대로) */
function bindRunwayButtons() {
  $('#rwyAdd').addEventListener('click', () => { readRunwayUI(); cfgPut('runways', S.cfg.runways.concat([{ name: '', lat1: '', lon1: '', lat2: '', lon2: '', n1: '', n2: '' }])); renderRunwayUI(); });
  $('#rwyPreset').addEventListener('click', () => {
    readRunwayUI(); const dr = dropRetiredRunways(S.cfg.runways), m = mergeRunways(dr.list, RWY_PRESET);
    cfgSet({ runways: m.list }, { rerun: true }); renderRunwayUI();
    msg(`논산 · 포천 활주로 ${RWY_PRESET.length}개를 넣었습니다 (새로 ${m.added} · 바꿈 ${m.replaced}${dr.removed ? ` · 쓰지 않는 논산 11R ${dr.removed}개 지움` : ''}). 공개 자료 좌표(약 ±10 m)이니 측량값으로 고치세요.${S.grid ? ' 다시 분석하면 이착륙 결과에 반영됩니다.' : ''}`, 'ok');
  });
  $('#rwyExport').addEventListener('click', () => { readRunwayUI(); download('runways.csv', runwaysToCsv(S.cfg.runways)); });
  $('#rwyFile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return; const r = runwaysFromText(await f.text()); e.target.value = '';
    if (!r.list.length) return msg(`활주로 파일을 읽지 못했습니다: ${r.err || '좌표가 맞는 줄 없음'}${r.bad ? ` (뺀 줄 ${r.bad}개)` : ''}`, 'err');
    readRunwayUI(); const m = mergeRunways(S.cfg.runways, r.list);
    cfgSet({ runways: m.list }, { rerun: true }); renderRunwayUI();
    msg(`활주로 ${r.list.length}개를 넣었습니다 (새로 ${m.added} · 바꿈 ${m.replaced}${r.bad ? ` · 좌표가 틀려 뺀 줄 ${r.bad}` : ''}).${S.grid ? ' 다시 분석하면 이착륙 결과에 반영됩니다.' : ''} 좌표는 측량값인지 확인하세요.`, 'ok');
  });
  $('#rwyList').addEventListener('click', e => { const b = e.target.closest('[data-rwydel]'); if (!b) return; readRunwayUI(); cfgPut('runways', S.cfg.runways.filter((_, i) => i !== +b.dataset.rwydel)); renderRunwayUI(); cfgSet({ runways: S.cfg.runways }, { rerun: true }); });
}
function init() {
  loadState(); bindLock();
  { const sn = loadLS('fta.sampleSnap', null); if (sn && sn.ls && sn.cfg) { S.sampleSnap = sn; leaveSample(); } }
  applyTheme(); bindChrome(); bindTimeline(); bindFold(); document.body.dataset.tab = curTab; renderSideFoot(); renderFiles(); bindIcd(); icdRestore(); bindGeo(); geoRestore(); bindDeck(); $('#btnDeck').addEventListener('click', renderDeckDlg); bindTool(); bindValid(); histLoad();
  $('#appVer').textContent = 'v' + APP_VERSION + ' · 오프라인';
  cfgToUI();
  bindFileUI();
  bindTabUI();
  bindRecordUI();
  bindRunwayButtons();
  bindTko();
}
VAULT.ready(init);
