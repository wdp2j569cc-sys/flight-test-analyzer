'use strict';
/* ---------- 발표 자료: 그림 복사 · 슬라이드 크기 그림 · PowerPoint(.pptx) 만들기 · 그림 묶음(ZIP) ----------
 * 인터넷·프로그램 설치 없이 브라우저에서 .pptx 를 직접 만든다 (틀: vendor/pptx-template.js).
 * 그림은 흰 바탕·큰 글자로 다시 그려 넣고, 표는 PowerPoint 표(편집 가능)로 넣는다. */

/* ---------- ZIP (압축 없이 저장) ---------- */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zipBlob(files, type = 'application/zip') {
  const enc = new TextEncoder(), parts = [], cen = [];
  let off = 0;
  const now = new Date(), dt = ((now.getFullYear() - 1980) << 25) | ((now.getMonth() + 1) << 21) | (now.getDate() << 16) | (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint32(10, dt, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint32(12, dt, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true);
    c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const csize = cen.reduce((a, x) => a + x.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type });
}
function dataUrlBytes(u) { const b = atob(u.slice(u.indexOf(',') + 1)); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
/* 파일 저장 (v0.31.2): 임시 주소(blob URL)를 1 s 뒤 지우면, 브라우저가 "다운로드 전에 저장 위치 묻기"로 창을 띄운 동안 주소가 사라져
 * 저장이 실패함(회사 PC 에 흔한 설정). 10분 뒤에 지우고, 저장했다는 메시지를 띄움 */
function saveBlob(name, blob) {
  const nm = safeName(name), a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url; a.download = nm; a.rel = 'noopener'; a.style.display = 'none'; document.body.appendChild(a);
  try { a.click(); } catch (e) { msg(`저장하지 못했습니다: ${e.message}`, 'err'); return; }
  setTimeout(() => a.remove(), 2000); setTimeout(() => URL.revokeObjectURL(url), 600000);
  msg(`저장: ${nm} (${blob.size >= 1048576 ? (blob.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(blob.size / 1024)) + ' KB'}). 브라우저 다운로드 목록(Ctrl+J)에서 확인하세요.`, 'ok');
}

/* ---------- PowerPoint ---------- */
const EMU = 914400, SW = 12192000, SH = 6858000;
const xesc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');
const E = v => Math.round(v);          // EMU 좌표는 정수여야 함 (PowerPoint)
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const XMLH = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
function runXml(t, sz, { b = false, color = '1D1D1F' } = {}) {
  return `<a:r><a:rPr lang="ko-KR" altLang="en-US" sz="${Math.round(sz * 100)}"${b ? ' b="1"' : ''} dirty="0"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="맑은 고딕"/><a:ea typeface="맑은 고딕"/></a:rPr><a:t>${xesc(t)}</a:t></a:r>`;
}
function textBox(id, name, [x, y, w, h], paras, { anchor = 't' } = {}) {      // 위치 · 크기는 [x, y, w, h] 묶음 (v0.82.16)
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${xesc(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${E(x)}" y="${E(y)}"/><a:ext cx="${E(w)}" cy="${E(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchor}"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paras.map(p => `<a:p><a:pPr algn="${p.algn || 'l'}"/>${runXml(p.t, p.sz || 18, p)}</a:p>`).join('')}</p:txBody></p:sp>`;
}
function picXml(id, rid, [x, y, w, h], name) {
  return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${xesc(name)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
<p:spPr><a:xfrm><a:off x="${E(x)}" y="${E(y)}"/><a:ext cx="${E(w)}" cy="${E(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
}
function tableXml(id, x, y, w, T) {
  const nC = T.head.length, rows = [T.head, ...T.rows];
  const fs = rows.length > 16 ? 10 : rows.length > 10 ? 11 : 12, rh = Math.round(fs * 2.1 * 12700);
  const cw = T.widths ? T.widths.map(r => Math.round(w * r)) : Array(nC).fill(Math.floor(w / nC));
  const cell = (t, hd, i) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="${!hd && T.num && T.num[i] ? 'r' : 'l'}"/>${runXml(t, fs, { b: hd, color: hd ? 'FFFFFF' : '1D1D1F' })}</a:p></a:txBody>
<a:tcPr marL="72000" marR="72000" marT="36000" marB="36000" anchor="ctr"><a:lnL w="6350"><a:solidFill><a:srgbClr val="C7C7CC"/></a:solidFill></a:lnL><a:lnR w="6350"><a:solidFill><a:srgbClr val="C7C7CC"/></a:solidFill></a:lnR><a:lnT w="6350"><a:solidFill><a:srgbClr val="C7C7CC"/></a:solidFill></a:lnT><a:lnB w="6350"><a:solidFill><a:srgbClr val="C7C7CC"/></a:solidFill></a:lnB><a:solidFill><a:srgbClr val="${hd ? '0A6CD6' : 'FFFFFF'}"/></a:solidFill></a:tcPr></a:tc>`;
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="표 ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>
<p:xfrm><a:off x="${E(x)}" y="${E(y)}"/><a:ext cx="${E(cw.reduce((a, b) => a + b, 0))}" cy="${E(rh * rows.length)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/>
<a:tblGrid>${cw.map(c => `<a:gridCol w="${c}"/>`).join('')}</a:tblGrid>${rows.map((r, ri) => `<a:tr h="${rh}">${Array.from({ length: nC }, (_, i) => cell(r[i] ?? '', ri === 0, i)).join('')}</a:tr>`).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}
/* slides: [{ title, sub, img: {src, w, h}, table: {head, rows, num, widths}, cover: true, lines: [...] }] */
async function buildPptx(slides0, meta = {}) {
  const files = [], media = [], slides = [];
  for (const s of slides0) {                           // 표가 길면 슬라이드를 나눔 (16행, 그림과 같이면 14행)
    const per = s.img ? 14 : 16;
    if (!s.table || s.table.rows.length <= per) { slides.push(s); continue; }
    const n = Math.ceil(s.table.rows.length / per);
    for (let k = 0; k < n; k++) slides.push(Object.assign({}, s, { title: `${s.title} (${k + 1}/${n})`, img: k ? null : s.img, table: Object.assign({}, s.table, { rows: s.table.rows.slice(k * per, (k + 1) * per) }) }));
  }
  meta.count = slides.length;
  const footer = meta.footer || '';
  const sl = slides.map((s, k) => {
    let id = 2, body = '';
    const rels = ['<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>'];
    if (s.cover) {
      body += textBox(id++, '제목', [0.8 * EMU, 2.2 * EMU, SW - 1.6 * EMU, 1.1 * EMU], [{ t: s.title, sz: 36, b: true }], { anchor: 'b' });
      body += textBox(id++, '부제', [0.8 * EMU, 3.5 * EMU, SW - 1.6 * EMU, 2.4 * EMU], (s.lines || []).map(t => ({ t, sz: 16, color: '3A3A3C' })));
    } else {
      body += textBox(id++, '제목', [0.45 * EMU, 0.28 * EMU, SW - 0.9 * EMU, 0.62 * EMU], [{ t: s.title, sz: 26, b: true }], { anchor: 'ctr' });
      if (s.sub) body += textBox(id++, '설명', [0.45 * EMU, 0.9 * EMU, SW - 0.9 * EMU, 0.32 * EMU], [{ t: s.sub, sz: 13, color: '6E6E73' }]);
      const top = (s.sub ? 1.3 : 1.05) * EMU, bot = SH - 0.42 * EMU, left = 0.45 * EMU, avW = SW - 0.9 * EMU, avH = bot - top;
      if (s.img && s.table) {           // 그림 왼쪽 62%, 표 오른쪽
        const gw = avW * 0.62, k2 = Math.min(gw / s.img.w, avH / s.img.h), w = Math.round(s.img.w * k2), h = Math.round(s.img.h * k2);
        media.push(s.img.src); rels.push(`<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image${media.length}.png"/>`);
        body += picXml(id++, 'rId2', [left, top + Math.round((avH - h) / 2), w, h], s.title);
        body += tableXml(id++, Math.round(left + gw + 0.2 * EMU), top, Math.round(avW - gw - 0.2 * EMU), s.table);
      } else if (s.img) {
        const k2 = Math.min(avW / s.img.w, avH / s.img.h), w = Math.round(s.img.w * k2), h = Math.round(s.img.h * k2);
        media.push(s.img.src); rels.push(`<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image${media.length}.png"/>`);
        body += picXml(id++, 'rId2', [left + Math.round((avW - w) / 2), top + Math.round((avH - h) / 2), w, h], s.title);
      } else if (s.table) body += tableXml(id++, left, top, avW, s.table);
      if (s.lines) body += textBox(id++, '내용', [left, top, avW, avH], s.lines.map(t => ({ t, sz: 16 })));
    }
    if (footer) body += textBox(id++, '바닥글', [0.45 * EMU, SH - 0.36 * EMU, SW - 0.9 * EMU, 0.25 * EMU], [{ t: `${footer}   ${k + 1}`, sz: 9, color: '8E8E93', algn: 'r' }]);
    const xml = `${XMLH}<p:sld ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/>`
        + `<a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${body}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    return { xml, rels: `${XMLH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>` };
  });
  const T = PPTX_TPL, n = sl.length;
  files.push({ name: '[Content_Types].xml', data: `${XMLH}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>
<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
<Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/><Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/>
<Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>${sl.map((_, i) => `<Override PartName="/ppt/slides/slide${
    i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('')}</Types>` });
  files.push({ name: '_rels/.rels', data: `${XMLH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>`
      + `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>`
          + `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>` });
  const iso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  files.push({ name: 'docProps/core.xml', data: `${XMLH}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
      + `<dc:title>${xesc(meta.title || '비행시험 분석')}</dc:title><dc:creator>비행시험 데이터 분석기</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified></cp:coreProperties>` });
  files.push({ name: 'docProps/app.xml', data: `${XMLH}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">`
      + `<Application>Flight Test Analyzer</Application><Slides>${n}</Slides></Properties>` });
  files.push({ name: 'ppt/presentation.xml', data: `${XMLH}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>`
      + `<p:sldIdLst>${sl.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${10 + i}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${SW}" cy="${SH}"/><p:notesSz cx="6858000" cy="9144000"/>${T.defaultTextStyle}</p:presentation>` });
  files.push({ name: 'ppt/_rels/presentation.xml.rels', data: `${XMLH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`
      + `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/>`
      + `<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>`
          + `<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/>${sl.map((_, i) => `<Relationship Id="rId${
              10 + i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join('')}</Relationships>` });
  files.push({ name: 'ppt/slideMasters/slideMaster1.xml', data: T.master });
  files.push({ name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: `${XMLH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`
      + `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>` });
  files.push({ name: 'ppt/slideLayouts/slideLayout1.xml', data: T.layout });
  files.push({ name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: `${XMLH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>` });
  files.push({ name: 'ppt/theme/theme1.xml', data: T.theme });
  files.push({ name: 'ppt/presProps.xml', data: T.presProps }, { name: 'ppt/viewProps.xml', data: T.viewProps }, { name: 'ppt/tableStyles.xml', data: T.tableStyles });
  sl.forEach((s, i) => files.push({ name: `ppt/slides/slide${i + 1}.xml`, data: s.xml }, { name: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: s.rels }));
  media.forEach((src, i) => files.push({ name: `ppt/media/image${i + 1}.png`, data: dataUrlBytes(src) }));
  return zipBlob(files, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
}

/* ---------- 발표용 그림: 흰 바탕 · 큰 글자 · 슬라이드 비율 ---------- */
const PRES_SIZES = { full: ['16:9 슬라이드 전체', 1600, 820, 'full'], half: ['16:9 슬라이드 반쪽', 800, 820, 'half'], wide: ['가로로 긴 그림 (16:6)', 1600, 600, 'full'], std: ['4:3', 1200, 900, 'full'], sq: ['정사각형', 900, 900, 'full'] };
/* ---------- 내보내는 그림의 글자 크기 하나로 ----------
 * 눈금·축 이름·범례·표시 글·제목 모두 같은 크기. 크기(px) = 설정 pt × (그림 폭 px ÷ 실제로 놓일 폭 inch) ÷ 72
 * 놓일 폭: PowerPoint 는 슬라이드 자리(아래 slotIn), 보고서는 A4 본문 폭, 그 밖(PNG·SVG·복사)은 96 dpi 로 봄 */
const FIG_DPI = 96, REPORT_IN = 7.1;
function slotIn(w, h, slot = 'full') {       // buildPptx 와 같은 자리 계산 (설명 줄이 있는 슬라이드 기준)
  const avW = (SW - 0.9 * EMU) / EMU, avH = (SH - 0.42 * EMU - 1.3 * EMU) / EMU;
  const bw = slot === 'left' ? avW * 0.62 : slot === 'half' ? (avW - 0.2) / 2 : avW;
  return w * Math.min(bw / w, avH / h);
}
function figFontPx(w, placeIn) { return (S.cfg.figPt || 9) / 72 * (placeIn > 0 ? w / placeIn : FIG_DPI); }
function setFonts(o, px) {
  if (!o || typeof o !== 'object' || ArrayBuffer.isView(o)) return;
  if (Array.isArray(o)) { for (const x of o) setFonts(x, px); return; }
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (/font$/i.test(k) && v && typeof v === 'object' && !Array.isArray(v)) { v.size = px; setFonts(v, px); }
    else if (v && typeof v === 'object') setFonts(v, px);
  }
}
function figTraces(data, px) {               // 점 이름표·색 막대 글자 (자료 배열은 복사하지 않음)
  return data.map(t => {
    const c = Object.assign({}, t);
    if (c.type === 'scattergl') c.type = 'scatter';     // 내보내는 그림은 WebGL 없이 (GPU 없는 PC·SVG 에서도 그려지게, v0.27.1)
    for (const k of ['textfont', 'insidetextfont', 'outsidetextfont']) if (c[k]) c[k] = Object.assign({}, c[k], { size: px });
    if (c.colorbar) { c.colorbar = JSON.parse(JSON.stringify(c.colorbar)); setFonts(c.colorbar, px); }
    if (c.marker && c.marker.colorbar) { c.marker = Object.assign({}, c.marker, { colorbar: JSON.parse(JSON.stringify(c.marker.colorbar)) }); setFonts(c.marker.colorbar, px); }
    return c;
  });
}
function figLayout(div, w, h, { placeIn = 0, keepTitle = false, xRange = null } = {}) {
  const lay = JSON.parse(JSON.stringify(div.layout, (k, v) => ArrayBuffer.isView(v) ? Array.from(v) : v));
  if (xRange) for (const [k2, ax] of Object.entries(lay)) if (/^xaxis\d*$/.test(k2) && ax && ax.type !== 'category') Object.assign(ax, { range: [tx(xRange[0]), tx(xRange[1])], autorange: false });      // 0.88.0: 긴 기록을 시간대별로 나눠 찍기
  const px = Math.round(figFontPx(w, placeIn) * 10) / 10, k = px / 11;     // 화면 글자는 약 11 px
  lay.font = Object.assign({}, lay.font, { size: px });
  setFonts(lay, px);
  for (const [k2, ax] of Object.entries(lay)) if (/^[xy]axis\d*$/.test(k2) && ax && typeof ax.gridcolor === 'string') ax.gridcolor = ax.gridcolor.replace(/,\s*0\.12\)$/, ', 0.18)');     // 0.80.1: 보고서 · 발표 · PNG 는 격자를 조금 더 진하게 (인쇄에서 사라지지 않게)
  if (!keepTitle && lay.title) { lay.title = { text: '' }; if (lay.margin) lay.margin.t = Math.min(lay.margin.t || 30, Math.round(24 * Math.max(1, k))); }
  if (lay.margin) for (const s of ['l', 'b', 'r', 't']) if (lay.margin[s] && (s !== 't' || keepTitle)) lay.margin[s] = Math.round(lay.margin[s] * Math.min(Math.max(k, 1), 1.8));
  lay.width = w; lay.height = h; lay.autosize = false;
  figTidy(lay, div.data || [], w, h, px);
  { const sl = (lay.annotations || []).filter(a => a.name === 'sigLeg');      // 0.87.0: 시간 그래프 칸 오른쪽 범례 — 글자를 키운 만큼 오른쪽 여백도 (전에는 잘림)
    if (sl.length) { for (const a of sl) a.xshift = Math.round((a.xshift || 0) * Math.max(1, k));
      const need = Math.max(...sl.flatMap(a => String(a.text).split('<br>').map(t => textW(t, px)))) + px, xs = Math.max(...sl.map(a => a.xshift));
      lay.margin.r = Math.max(lay.margin.r || 0, Math.round(xs + need + 8)); } }
  // 칸이 낮아 상태값 눈금(조종방식 이름 등)이 겹치면 몇 개씩 건너 표시
  const ph = h - ((lay.margin && lay.margin.t) || 30) - ((lay.margin && lay.margin.b) || 40);
  for (const [k2, ax] of Object.entries(lay)) {
    if (!/^yaxis\d*$/.test(k2) || !ax || !Array.isArray(ax.tickvals) || !Array.isArray(ax.ticktext) || ax.tickvals.length < 2) continue;
    const dom = ax.domain || [0, 1], room = (dom[1] - dom[0]) * ph / ax.tickvals.length, step = Math.ceil(px * 1.2 / Math.max(1, room));
    if (step > 1) ax.ticktext = ax.ticktext.map((t, i) => i % step ? '' : t);
  }
  return { lay, px };
}
/* 글자 폭 어림 (한글·한자 = 글자 크기, 그 밖 = 0.58 배) */
function textW(s, px) { let n = 0; for (const ch of String(s).replace(/<[^>]*>/g, '')) n += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af]/.test(ch) ? 1 : 0.58; return n * px; }
/* 내보내는 그림 정리 (v0.32): 보고서·발표 그림에서 글자가 겹치지 않게
   1) 위아래로 쌓은 칸의 세로축 이름이 칸 높이보다 길면 → 칸 사이를 벌리고 이름을 칸 위에 가로로
   2) 그림 아래 범례 → 가로축 이름 아래로 내리고 그만큼 아래 여백을 늘림 / 그림 안 세로 범례 → 아래 가로 범례
   3) 가로·세로 비율을 맞춘 지도 → 좁은 칸 대신 폭 전체를 쓰도록 범위를 넓힘 */
function figTidy(lay, data, w, h, px) {
  const M = lay.margin = Object.assign({ l: 80, r: 80, t: 100, b: 80 }, lay.margin);
  const yax = Object.keys(lay).filter(k => /^yaxis\d*$/.test(k) && lay[k]);
  const tText = ax => ax && ax.title ? (typeof ax.title === 'string' ? ax.title : ax.title.text || '') : '';
  // v0.82.13 (기술 부채 §32 안 11): 단계마다 함수 하나, 순서 그대로 (칸 → 축 이름 두 줄 → 지도 → 범례)
  const T = { lay, data, w, h, px, M, yax, tText };
  // v0.87: 주석 속 <span style="font-size:11px"> (그림 제목 옆 회색 설명)은 화면 px 그대로라 보고서 그림에서 글자가 너무 작음 → 한 크기(px) 비율로
  for (const an of lay.annotations || []) if (typeof an.text === 'string' && /font-size:\s*\d/.test(an.text)) an.text = an.text.replace(/font-size:\s*(\d+(?:\.\d+)?)px/g, (_, n) => `font-size:${Math.round(px * Math.min(1, n / 13) * 0.92)}px`);
  figTidyStack(T); figTidyWrap(T); figTidyMaps(T); figTidyLegend(T); figTidyTicks(T);
}
function figTidyTicks(T) {     // 4) v0.87: 글자로 준 눈금(위쪽 경과 시각 등)이 그림 폭에 안 들어가면 건너뛰어 씀 (보고서 좁은 그림에서 글자가 겹침)
  const { lay, w, px, M } = T, pw = w - M.l - M.r;
  for (const k of Object.keys(lay)) {
    const ax = /^xaxis\d*$/.test(k) && lay[k]; if (!ax || !Array.isArray(ax.tickvals) || !Array.isArray(ax.ticktext) || ax.tickvals.length < 3) continue;
    const dw = ((ax.domain || [0, 1])[1] - (ax.domain || [0, 1])[0]) * pw, tw = Math.max(...ax.ticktext.map(t => textW(String(t), px))) * 1.15 + px * 2;
    const fit = Math.max(2, Math.floor(dw / tw)), step = Math.ceil(ax.tickvals.length / fit); if (step <= 1) continue;
    ax.tickvals = ax.tickvals.filter((_, i) => i % step === 0); ax.ticktext = ax.ticktext.filter((_, i) => i % step === 0);
  }
}
function figTidyStack(T) {     // 1) 쌓은 칸: 세로축 이름이 칸보다 길면 칸 위 주석으로 · 칸 높이 다시
  const { lay, h, px, M, yax, tText } = T;
  const bases = yax.filter(k => !lay[k].overlaying), doms = [...new Set(bases.map(k => JSON.stringify(lay[k].domain || [0, 1])))].map(x => JSON.parse(x)).sort((a, b) => a[0] - b[0]);
  if (doms.length >= 2) {
    const ph = h - M.t - M.b;
    const long = yax.some(k => { const d = lay[k].domain || [0, 1], t = tText(lay[k]); return t && textW(t, px) > (d[1] - d[0]) * ph * 0.92; });
    if (long) {
      // v0.87: 칸 사이 = 옮긴 축 이름 한 줄 + 눈금 글자 반 줄씩 (칸 제목이 있으면 두 줄). 예전 1.7 줄은 위 칸 맨 아래 눈금과 아래 칸 이름 · 눈금이 겹침
      const hasPT = (lay.annotations || []).some(an => an.yref === 'paper' && an.xref === 'paper' && (an.x || 0) < 0.5 && doms.some(d => Math.abs(an.y - d[1]) < 1e-6));
      const inGap = (lay.annotations || []).some(an => an.yref === 'paper' && typeof an.y === 'number' && doms.some((d, i) => i < doms.length - 1 && an.y > d[1] + 1e-9 && an.y < doms[i + 1][0] - 1e-9));
      // 0.88.0: 위 칸 아래에도 가로 눈금이 있으면(바람 그림 x2) 그 글자 한 줄만큼 더
      const midX = Object.keys(lay).some(k => /^xaxis\d+$/.test(k) && lay[k] && lay[k].anchor && lay[k].side !== 'top' && lay[k].showticklabels !== false && lay['yaxis' + lay[k].anchor.slice(1)] && (lay['yaxis' + lay[k].anchor.slice(1)].domain || [0, 1])[0] > 0.01);
      const g = Math.min(0.24, (px * ((hasPT || inGap ? 3.3 : 2.7) + (midX ? 1.6 : 0))) / ph), av = 1 - doms.length * g, hs = doms.map(d => d[1] - d[0]);
      // 맨 위 칸에 세로로 쓴 사건 이름표(이륙시작 등)가 있으면 그 칸을 이름표 길이만큼 높임
      const vlab = (lay.annotations || []).filter(an => an.yref === 'paper' && Math.abs(an.textangle || 0) === 90 && an.y >= doms[doms.length - 1][0]);
      if (vlab.length) { const need = Math.max(...vlab.map(an => textW(an.text || '', px))) * 1.1 / (av * ph), H0 = hs.reduce((a, x) => a + x, 0), top = hs.length - 1;
        if (hs[top] / H0 < need && need < 0.6) { const rest = H0 - hs[top]; hs[top] = need * rest / (1 - need); } }
      const H = hs.reduce((a, x) => a + x, 0), map = new Map(); let y = 0;
      doms.forEach((d, i) => { const nd = [y, y + hs[i] * av / H]; map.set(JSON.stringify(d), nd); y = nd[1] + g; });
      lay.annotations = (lay.annotations || []).slice(); const n0 = lay.annotations.length, od2top = od => JSON.parse(od)[1];
      for (const k of yax) {
        const ax = lay[k], base = ax.overlaying ? lay['yaxis' + ax.overlaying.slice(1)] || ax : ax;
        const od = JSON.stringify(base.domain || [0, 1]), nd = map.get(od) || base.domain || [0, 1];
        ax.domain = nd.slice();
        const ppx = (nd[1] - nd[0]) * ph; if (!Array.isArray(ax.tickvals)) { delete ax.dtick; delete ax.tick0; ax.tickmode = 'auto'; } ax.nticks = Math.max(4, Math.min(8, Math.floor(ppx / (px * 2.2))));
        const t = tText(ax); if (!t) continue;
        // 칸 위에 이미 칸 제목(종이 기준 주석)이 있으면 축 이름은 오른쪽 끝에
        // v0.87: 오른쪽 끝에 두면 긴 칸 제목 설명과 겹침 → 축 이름은 왼쪽, 칸 제목은 한 줄 위로
        const pt = lay.annotations.slice(0, n0).filter(an => an.yref === 'paper' && an.xref === 'paper' && Math.abs(an.y - od2top(od)) < 1e-6 && (an.x || 0) < 0.5);
        for (const an of pt) if (!an._up) { an.yshift = (an.yshift || 0) + px * 1.45; an._up = 1; }
        const right = ax.side === 'right';
        lay.annotations.push({ xref: 'paper', yref: 'paper', x: right ? 1 : 0, xanchor: right ? 'right' : 'left', y: nd[1], yanchor: 'bottom', yshift: 1,
          text: t, showarrow: false, align: right ? 'right' : 'left', font: { size: px, color: (ax.title && ax.title.font && ax.title.font.color) || (lay.font && lay.font.color) || '#1d1d1f' } });
        ax.title = { text: '' };
      }
      // 칸 위·아래 끝에 붙은 종이 기준 주석(사건 이름표·칸 제목)은 옮긴 칸을 따라감
      for (const an of lay.annotations.slice(0, n0)) {
        if (an.yref !== 'paper' || typeof an.y !== 'number') continue;
        // 옛 칸 안의 위치 → 새 칸 안의 같은 비율 위치 (칸 사이면 가까운 칸 끝)
        { const ds = [...map].map(([od, nd]) => [JSON.parse(od), nd]).sort((p, q) => p[0][0] - q[0][0]);      // v0.87: 칸 사이 주석(바람 평균 구간 등)은 새 칸 사이 위쪽에 (아래 칸 축 이름과 겹치지 않게)
          const gi = ds.findIndex((x, i) => i < ds.length - 1 && an.y > x[0][1] + 1e-9 && an.y < ds[i + 1][0][0] - 1e-9);
          if (gi >= 0) { an.y = ds[gi + 1][1][0]; an.yanchor = 'top'; an.yshift = -2; continue; } }
        let best = null, bd = Infinity;
        for (const [od, nd] of map) { const d = JSON.parse(od), dist = an.y < d[0] ? d[0] - an.y : an.y > d[1] ? an.y - d[1] : 0;
          if (dist < bd) { bd = dist; best = [d, nd]; } }
        if (best) { const [d, nd] = best, r = d[1] > d[0] ? Math.min(1, Math.max(0, (an.y - d[0]) / (d[1] - d[0]))) : 1; an.y = nd[0] + r * (nd[1] - nd[0]); }
      }
      for (const k of Object.keys(lay)) if (/^xaxis\d*$/.test(k) && lay[k] && lay[k].side === 'top') Object.assign(lay[k], { anchor: 'free', position: 1 });
      // 왼쪽 여백: 세로 이름을 뺐으므로 눈금 글자만큼
      M.l = Math.max(Math.round(px * 4.2), Math.min(M.l, Math.round(px * 5.5)));
      if (yax.some(k => lay[k].side === 'right')) M.r = Math.max(Math.round(px * 4.2), Math.min(M.r, Math.round(px * 5.5)));
    }
  }
}
function figTidyWrap(T) {     // 1b) 칸 하나의 세로축 이름이 칸보다 길면 두 줄로
  const { lay, h, px, M, yax, tText } = T;
  { const ph = h - M.t - M.b;
    for (const k of yax) { const ax = lay[k], t = tText(ax), d = ax.domain || [0, 1]; if (!t || /<br>/i.test(t) || textW(t, px) <= (d[1] - d[0]) * ph * 0.95) continue;
      const cut = [' · ', ', ', ' ('].map(sep => [sep, t.indexOf(sep, Math.floor(t.length * 0.3))]).filter(([, i]) => i > 0 && i < t.length * 0.8)[0];
      const i = cut ? cut[1] + (cut[0] === ' (' ? 0 : cut[0].length) : t.lastIndexOf(' ', Math.ceil(t.length / 2)); if (i <= 0) continue;
      ax.title = Object.assign(typeof ax.title === 'object' ? ax.title : {}, { text: t.slice(0, i).trim() + '<br>' + t.slice(i).trim() });
      if (ax.side === 'right') M.r += Math.round(px * 1.3); else M.l += Math.round(px * 1.3); } }
}
function figTidyMaps(T) {     // 3) 비율 고정 지도
  const { lay, w, px, M, yax } = T;
  for (const k of yax) { const ax = lay[k];
    if (ax.scaleanchor) { ax.constrain = 'range';
    const xa = lay['xaxis' + ax.scaleanchor.slice(1)];
    if (xa) { xa.constrain = 'range';
    xa.domain = [0, 1];
    xa.nticks = Math.max(3, Math.min(8, Math.floor((w - M.l - M.r) / (px * 7)))); } ax.domain = ax.domain || [0, 1]; } }
}
function figTidyLegend(T) {     // 2) 범례: 그림 안이면 아래로 옮기고 아래 여백을 범례 줄 수만큼
  const { lay, data, w, h, px, M, tText } = T;
  const items = data.filter(t => t.name && t.showlegend !== false && t.visible !== false && t.visible !== 'legendonly' && (t.showlegend || data.length > 1));
  if (lay.showlegend === false || !items.length) return;
  const L = lay.legend = Object.assign({}, lay.legend);
  const inside = (L.orientation || 'v') === 'v' && (L.x === undefined || L.x <= 1.0001 || L._auto); delete L._auto;      // _auto = 항목이 많아 화면에서만 밖으로 뺀 범례 (v0.56)
  const below = L.orientation === 'h' && (L.y === undefined || L.y < 0);
  if (!inside && !below) return;
  const xa = lay.xaxis || {}, xt = tText(xa), pw = w - M.l - M.r;
  let rows = 1, cur = 0;
  for (const t of items) { const iw = textW(t.name, px) + px * 4; if (cur && cur + iw > pw) { rows++; cur = 0; } cur += iw; }
  if (L.title && L.title.text) cur += 0;
  const tickH = px * 1.6 * (xa.tickangle ? 1.8 : 1), titleH = xt ? px * 1.7 : 0, gap = px * 0.5, legH = rows * px * 1.65 + 6;
  M.b = Math.round(tickH + titleH + gap + legH + 6);
  const ph2 = h - M.t - M.b;
  Object.assign(L, { orientation: 'h', x: 0, xanchor: 'left', y: -(tickH + titleH + gap) / ph2, yanchor: 'top', bgcolor: 'rgba(0,0,0,0)', borderwidth: 0 });
  if (/grouped/.test(L.traceorder || 'grouped')) L.traceorder = /reversed/.test(L.traceorder || '') ? 'reversed' : 'normal';      // v0.87: 무리(legendgroup)가 있으면 가로 범례가 무리마다 세로로 쌓여 그림이 눌림 → 한 줄로 이어 씀
  if (L.title && L.title.text) L.title = Object.assign({}, L.title, { side: 'left' });
  if (xa.title && typeof xa.title === 'object') xa.title.standoff = undefined;
}
/* 그림 머리줄 (0.94.15, MATLAB ftstamp 와 같은 내용): 따로 저장 · 복사하는 그림 맨 위 한 줄. 왼쪽 = 시험 번호 · 일자 · 기체 │ 무슨 그림, 오른쪽 = 자료 파일 · 만든 시각.
   사람 이름(조종 · 운용자, 작성 · 검토 · 승인자)은 넣지 않음. 보고서 · 발표 자료 그림에는 넣지 않음 (쪽 머리 · 슬라이드 제목과 겹침) */
const FIG_KO = { tsPlot: '시간 그래프', trkPlot: '비행경로', ovMap: '비행경로', trk3d: '3D 비행경로', trkProf: '고도 프로필', xyPlot: '교차 그래프', ovAlt: '고도 · 속도',
  evtTrk: '구간 위치', evtProf: '측면 프로필', evtWind: '바람', evtTs: '시간 그래프', modeGantt: '비행조종방식 사용', cmpTrend: '추세' };
function figName(div) {
  const id = (div && div.id) || '', h2 = div && div.closest && div.closest('.card')?.querySelector('h2');
  const nm = FIG_KO[id] || (h2 && h2.firstChild && String(h2.firstChild.textContent).trim()) || id || '그림';
  const o = /^evt/.test(id) && $('#evtSel') && $('#evtSel').selectedOptions[0], ev = o && o.value ? o.textContent.replace(/\s*\(.*$/, '').trim() : '';
  return ev ? `${ev} · ${nm}` : nm;
}
/* 묶음 파일 이름 앞: 시험 번호 (없으면 자료 파일 이름), 파일 이름에 못 쓰는 글자는 _ */
function figFilePrefix() { return (testInfo().no || base()).replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '') || 'data'; }
function figStamp(name) {
  const T = testInfo(), who = [T.no, T.date && ofcDate(T.date), T.ac].filter(Boolean).join(' · ');
  return { left: who ? `${who} │ ${name}` : name, right: `${base()} · ${ofcDate(new Date(), true)}` };
}
/* lay 맨 위에 머리줄을 넣고 늘린 높이(px)를 돌려줌. 위 여백만 늘려 그래프 칸 크기는 그대로 */
function figStampAdd(lay, h, px, st) {
  const sh = Math.round(px * 2), M = lay.margin = Object.assign({ l: 80, r: 80, t: 100, b: 80 }, lay.margin);
  const w = lay.width, pw = Math.max(1, w - M.l - M.r), ph = Math.max(1, h - M.t - M.b), t0 = M.t;
  M.t = t0 + sh; lay.height = h + sh;
  const fs = Math.round(px * 0.9 * 10) / 10, right = textW(st.left, fs) + textW(st.right, fs) + px * 2 > w ? ofcDate(new Date(), true) : st.right;
  const xl = -(M.l - 6) / pw, xr = 1 + (M.r - 6) / pw, y = 1 + (M.t - 3) / ph, yl = 1 + t0 / ph;
  const ann = (x, text, xanchor) => ({ name: 'figStamp', xref: 'paper', yref: 'paper', x, y, xanchor, yanchor: 'top', text: esc(text), showarrow: false, font: { size: fs, color: '#555' } });
  lay.annotations = [...(lay.annotations || []), ann(xl, st.left, 'left'), ann(xr, right, 'right')];
  lay.shapes = [...(lay.shapes || []), { type: 'line', xref: 'paper', yref: 'paper', x0: xl, x1: xr, y0: yl, y1: yl, line: { color: '#bbb', width: LINE_W.aux } }];
  if (lay.title && lay.title.text) lay.title = Object.assign({}, lay.title, { yref: 'container', y: 1 - (sh + t0 / 2) / lay.height, yanchor: 'middle' });
  return sh;
}
/* 그래프 div → 그림 (지금 화면과 같은 내용, 글자는 한 크기). 기본: 발표용 PNG dataURL, 제목은 슬라이드 제목으로 뺌 */
async function presImage(div, w = 1600, h = 820, { placeIn, slot = 'full', keepTitle = false, format = 'png', scale = 2, xRange = null, stamp = null } = {}) {
  if (!div || !div.data || div.dataset.note) return null;
  const { lay, px } = figLayout(div, w, h, { placeIn: placeIn ?? slotIn(w, h, slot), keepTitle, xRange });
  const H = stamp ? h + figStampAdd(lay, h, px, stamp) : h;
  try { return await Plotly.toImage({ data: figTraces(div.data, px), layout: lay, config: { staticPlot: true } }, { format, width: w, height: H, scale }); }
  catch (e) { console.warn(e); return null; }
}
/* 도구줄 PNG·SVG: 화면 크기 그대로, 글자만 한 크기 */
async function saveFigFile(div, format) {
  const w = div.clientWidth || 1000, h = (div._fullLayout && div._fullLayout.height) || div.clientHeight || 600;
  const url = await presImage(div, w, h, { placeIn: w / FIG_DPI, keepTitle: true, format, scale: format === 'png' ? 2 : 1, stamp: figStamp(figName(div)) });
  if (!url) return;
  const blob = format === 'svg' ? new Blob([decodeURIComponent(url.slice(url.indexOf(',') + 1))], { type: 'image/svg+xml' }) : new Blob([dataUrlBytes(url)], { type: 'image/png' });
  saveBlob(`${imgName(div)}.${format}`, blob);
}
/* 다크 화면이면 잠시 라이트로 다시 그려 fn 실행 */
async function withLight(fn, redraw = () => showTab(curTab)) {
  const dark = isDark();
  if (dark) { document.documentElement.dataset.theme = 'light'; redraw(); await sleep(250); }
  try { return await fn(); }
  finally { if (dark) { applyTheme(); redraw(); } }
}
async function copyPlot(div) {
  try {
    const url = await withLight(() => { const d = (div.id && $('#' + div.id)) || div; const w = Math.max(900, d.clientWidth || 1000); return presImage(d, w, Math.max(500, (d._fullLayout && d._fullLayout.height) || 600), { placeIn: w / FIG_DPI, stamp: figStamp(figName(d)) }); });
    if (!url) throw new Error('그림이 없습니다');
    const blob = await (await fetch(url)).blob();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    msg('그림을 복사했습니다. PowerPoint·한글·메일에 붙여넣기(Ctrl+V) 하세요.', 'ok');
  } catch (e) { msg('복사하지 못했습니다(' + e.message + '). "발표용 PNG"로 저장해 넣으세요.', 'err'); }
}
async function savePresPlot(div, size) {
  const [nm, w, h, slot] = PRES_SIZES[size] || PRES_SIZES.full;
  const url = await withLight(() => { const d = (div.id && $('#' + div.id)) || div; return presImage(d, w, h, { slot, stamp: figStamp(figName(d)) }); });
  if (!url) return;
  saveBlob(`${imgName(div)}_${size}.png`, new Blob([dataUrlBytes(url)], { type: 'image/png' }));
  msg(`발표용 그림(${nm}, ${w * 2}×${h * 2} 픽셀, 흰 바탕·글자 ${S.cfg.figPt} pt)을 저장했습니다.`, 'ok');
}

/* ---------- 발표 자료 한 번에 ---------- */
const DECK_ITEMS = [
  ['cover', '표지', 1], ['verdict', '시험 판정 요약 (합격 기준 대비)', 1], ['summary', '결과 요약 표', 1], ['flights', '비행시간 표', 1], ['track', '비행경로 (지도·공역)', 1], ['altspd', '고도·속도 (시간)', 1],
  ['d3', '3D 경로', 0], ['prof', '고도 프로필', 1], ['ts', '시간 그래프 (지금 배치)', 0], ['modes', '비행조종방식 사용 (그림 + 표)', 1],
  ['events', '이륙·착륙별 결과 (표·위치도·측면 프로필·시간 그래프)', 1], ['corr', '바람·표준 조건 보정 거리', 1], ['steadyT', '안정 구간 (찾은 경우)', 1], ['trackT', '명령 추종 성능 (계산한 경우)', 1],
  ['cmpT', '비행 비교·추세 (이력이 있으면)', 0], ['airspace', '공역 이탈 점검', 1], ['marks', '시험점·메모', 1], ['quality', '데이터 품질 요약', 1],
];
function renderDeckDlg() {
  const saved = loadLS('fta.deck', {});
  $('#deckItems').innerHTML = DECK_ITEMS.map(([k, nm, on]) => `<label class="chk"><input type="checkbox" data-deck="${k}"${(saved[k] ?? on) ? ' checked' : ''}> ${nm}</label>`).join('');
  $('#deckTitle').value = saved._title || `${base()} 비행시험 결과`;
  $('#deckDlg').classList.add('on');
}
const deckOn = k => { const el = $(`[data-deck="${k}"]`); return el && el.checked; };
// 발표 자료: deckIntro
function deckIntro({ sel, add, title, g, FL, tot, evs }) {
  if (sel.cover) add({ cover: true, title, lines: [`시험 시각: ${fmtClock(g.t[0])}~${fmtClock(g.t[g.N - 1])} (${fmtDur(g.t[g.N - 1] - g.t[0])})`,
    `비행 ${FL.length}회 · 총 비행시간 ${hms(tot, 0)}`, `자료: ${S.files.filter(F => fileAlign(F).range).map(F => F.name).join(', ')}`,
    `기체 프로파일: ${loadLS('fta.profileCur', '') || '-'}`, `작성: ${ofcDate(new Date())} · 비행시험 데이터 분석기 ${APP_VERSION}`] });
  if (sel.verdict) {
    const V = verdictRows(), n = verdictCount(V), o = VD_ST[verdictOverall(n)][0];
    const rows = V.map(r => [r.ev, r.item, r.val === null ? '-' : `${r.val}${r.U !== null ? ' ± ' + r.U : ''}${r.unit ? ' ' + r.unit : ''}`, r.lim, VD_ST[r.st][0]]);
    if (rows.length) add({ title: '시험 판정 요약',
      sub: `종합 ${o}: 부적합 ${n.bad} · 판정 보류 ${n.hold} · 주의 ${n.warn} · 적합 ${n.ok} (${S.cfg.accRule === 'simple' ? '측정값만 비교' : '불확도 95 % 고려'})`,
      table: { head: ['구분', '항목', '측정값 (± 95 %)', '기준', '판정'], rows, num: [0, 0, 1, 0, 0], widths: [0.12, 0.3, 0.22, 0.24, 0.12] } }, 'verdict');
  }
  if (sel.summary) {
    const rows = [];
    for (const [, e] of evs) {
      if (e.type === 'to') rows.push([`이륙 #${e.k}`, fmtT(e.pts.L.t), e.rwy ? e.rwy.label : '-', f(e.rollGS, 1), f(e.rollT, 2), isFinite(e.pts.L.along) ? `${f(e.pts.L.along, 0)} / ${f(e.pts.L.cross, 1)}` : '-', `이륙완료까지 ${f(e.totGS, 0)} m`]);
      else rows.push([`착륙 #${e.k}`, fmtT(e.pts.D.t), e.rwy ? e.rwy.label : '-', f(e.rollGS, 1), f(e.rollT, 2), isFinite(e.pts.D.along) ? `${f(e.pts.D.along, 0)} / ${f(e.pts.D.cross, 1)}` : '-', `강하율 ${f(e.sink, 2)} m/s${e.bounce && e.bounce.n ? ` · 바운스 ${e.bounce.n}` : ''}`]);
    }
    add({ title: '이륙·착륙 결과 요약', sub: `지상활주 거리 = GS 적분 · 시단 거리 / 중심선 편차 (m)`, table: { head: ['구분', '시각', '활주로', '지상활주 (m)', '시간 (s)', '시단 / 편차 (m)', '비고'], rows, num: [0, 0, 0, 1, 1, 0, 0], widths: [0.1, 0.15, 0.1, 0.12, 0.09, 0.16, 0.28] } }, 'summary');
  }
  if (sel.flights && FL.length) add({ title: '비행시간', table: { head: ['비행', '이륙', '접지', '비행시간'], rows: [...FL.map((x, i) => [`#${i + 1}`, fmtT(x.t0), fmtT(x.t1), hms(x.t1 - x.t0, 1)]), ['합계', '', '', hms(tot, 1)]], num: [0, 0, 0, 1] } }, 'flights');
}
// 발표 자료: deckFigs
async function deckFigs({ sel, add, pic, evs, figs }) {
  if (sel.track || sel.d3 || sel.prof) {
    showTab('trk'); selectWholeRange(); renderTrack(); await sleep(400);
    for (let w = 0; w < 300 && S.grid.v[$('#trkAlt').value] && !S._t3dDone; w++) await sleep(50);   // 3D 는 뒤에 그려짐
    if (sel.track) { const im = await pic('#trkPlot', 1300, 820); if (im) add({ title: '비행경로', sub: `색 = ${$('input[name=trkColor]:checked').parentNode.textContent.trim()}${airspaces().length ? ' · 공역 표시' : ''}${GEO.imgs.length && S.cfg.mapBg !== 'off' ? ' · 바탕 지도' : ''}`, img: im }, 'track'); }
    if (sel.d3) { const im = await pic('#trk3d', 1300, 820); if (im) add({ title: '3D 비행경로', img: im }, 'track3d'); }
    if (sel.prof) { const im = await pic('#trkProf', 1600, 700); if (im) add({ title: '고도 프로필', sub: '가로 = 이동 거리 (GS 적분)', img: im }, 'altitude_profile'); }
  }
  if (sel.altspd) { showTab('ov'); await sleep(400); const im = await pic('#ovAlt', 1600, 820); if (im) add({ title: '고도 · 속도', sub: '가로 = 시간 · 배경색 = 비행조종방식', img: im }, 'alt_speed'); }
  if (sel.ts) { showTab('ts'); await sleep(500); const im = await pic('#tsPlot', 1600, 840); if (im) add({ title: '시간 그래프', img: im }, 'timeseries'); }
  if (sel.modes && S.modes) {
    showTab('info'); $('#mtRange').value = '0'; renderModeTimes(); await sleep(400);
    const im = await pic('#modeGantt', 1600, 820);
    const M = S.modes, totM = M.values.reduce((a, v) => a + M.stat[v].tot, 0) || 1;
    const table = { head: ['조종방식', '사용 시간', '비율'], rows: M.values.map(v => [modeName(v), hms(M.stat[v].tot, 1), f(M.stat[v].tot / totM * 100, 1) + ' %']), num: [0, 1, 1], widths: [0.5, 0.3, 0.2] };
    add({ title: '비행조종방식 사용', sub: '시간에 따른 조종방식과 비행구간', img: im, table }, 'modes');
  }
  if (sel.events && evs.length) {
    showTab('evt');
    for (const [v, e] of evs) {
      $('#evtSel').value = v; renderEvt(); await sleep(400);
      const nm = e.type === 'to' ? `이륙 #${e.k}` : `착륙 #${e.k}`;
      const P = e.pts, rows = e.type === 'to'
        ? [['브레이크 해제 / 이륙 시작', fmtT(P.R.t)], ['이륙 (모든 바퀴 공중)', fmtT(P.L.t)], ['지상활주 거리', f(e.rollGS, 1) + ' m'], ['지상활주 시간', f(e.rollT, 2) + ' s'],
            ['이륙 GS / EAS', `${f(P.L.gs, 1)} / ${f(P.L.eas, 1)} km/h`], ['이륙완료까지 거리', f(e.totGS, 1) + ' m'], ['이륙 지점 시단 거리 / 편차', isFinite(P.L.along) ? `${f(P.L.along, 1)} / ${f(P.L.cross, 1)} m` : '-'], ['활주로', e.rwy ? e.rwy.label : '-']]
        : [['접지', fmtT(P.D.t)], ['접지 GS / EAS', `${f(P.D.gs, 1)} / ${f(P.D.eas, 1)} km/h`], ['접지 강하율', f(e.sink, 2) + ' m/s'], ['바운스', e.bounce && e.bounce.n ? e.bounce.n + '회' : '없음'],
            ['착륙 지상활주 거리', f(e.rollGS, 1) + ' m'], ['착륙 지상활주 시간', f(e.rollT, 2) + ' s'], ['접지 지점 시단 거리 / 편차', isFinite(P.D.along) ? `${f(P.D.along, 1)} / ${f(P.D.cross, 1)} m` : '-'], ['활주로', e.rwy ? e.rwy.label : '-']];
      add({ title: `${nm} 결과`, figName: `${nm} · 구간 위치`, sub: $('#evtTitle').textContent.replace(/^\s*(이륙|착륙) #\d+ 결과\s*/, '') || '', img: await pic('#evtTrk', 1000, 820, 'left'), table: { head: ['항목', '값'], rows, num: [0, 1], widths: [0.55, 0.45] } }, `${e.type}${e.k}_result`);
      const side = await pic('#evtProf', 1600, 760); if (side) add({ title: `${nm} 측면 프로필`, sub: '높이 vs 활주로 시단 거리 · 색 = 조종방식', img: side }, `${e.type}${e.k}_side`);
      const ts = await pic('#evtTs', 1600, 840); if (ts) add({ title: `${nm} 시간 그래프`, img: ts }, `${e.type}${e.k}_timeseries`);
      const wd = figs ? await pic('#evtWind', 1600, 760) : null; if (wd) add({ title: `${nm} 바람`, img: wd }, `${e.type}${e.k}_wind`);      // 바람은 zip 에만 (발표 자료는 그대로)
    }
  }
}
// 발표 자료: deckTools
async function deckTools({ sel, add, pic, evs }) {
  if (sel.corr && evs.length) { const C = evs.map(([, e]) => correctEvent(e));
    add({ title: '표준 조건 보정 지상활주 거리', sub: '바람 · 경사 · 밀도 · 중량 보정 (판정 기준서 10d)', table: { head: ['구분', '측정 (m)', '정풍 (km/h)', '×바람', '×경사', '×밀도', '×중량', '보정 (m)'],
      rows: C.map(r => [`${r.e.type === 'to' ? '이륙' : '착륙'} #${r.e.k}`, f(r.S0, 1), f(r.Vw, 1), f(r.kWind, 4), f(r.kSlope, 4), f(r.kRho, 4), f(r.kWt, 4), f(r.Sc, 1)]), num: [0, 1, 1, 1, 1, 1, 1, 1] } }, 'corrected'); }
  if (sel.steadyT && TOOL.steady && TOOL.steady.rows.length && TOOL.steady.out.every(k => S.sig[k])) { const T = TOOL.steady;
    add({ title: '안정 구간 · 시험점 평균', sub: '조건: ' + T.crit.map(c => `${S.sig[c.k] ? S.sig[c.k].label : c.k} ±${c.tol}`).join(', '), table: { head: ['#', '시작', '길이 (s)', '조종방식', ...T.out.map(k => S.sig[k].label)],
      rows: T.rows.slice(0, 18).map((r, i) => [i + 1, fmtT(r.t0), f(r.dur, 1), r.mode, ...r.st.map(s => `${f(s.mean, 2)} ± ${f(s.sd, 2)}`)]), num: [0, 0, 1, 0, ...T.out.map(() => 1)] } }, 'steady'); }
  if (sel.trackT && TOOL.track && S.sig[TOOL.track.P.cmd] && S.sig[TOOL.track.P.act]) { const T = TOOL.track, P = T.P;
    add({ title: `명령 추종: ${S.sig[P.act].label}`, sub: `명령 = ${S.sig[P.cmd].label} · 허용 ±${T.band}`, table: { head: ['구간', '시간 (s)', '평균 오차', 'RMS', '최대', `±${T.band} 안 (%)`],
      rows: [['전체', T.all], ...T.byMode.map(s => [modeName(s.v), s])].map(([n, s]) => [n, f(s.t, 1), f(s.mean, 3), f(s.rms, 3), f(s.max, 3), f(s.inBand, 1)]), num: [0, 1, 1, 1, 1, 1] } }, 'tracking');
    if (T.steps.length) add({ title: `명령 계단 응답: ${S.sig[P.act].label}`, table: { head: ['시각', '명령 변화', '상승시간 (s)', '오버슈트 (%)', '정착시간 (s)', '정상상태 오차'],
      rows: T.steps.slice(0, 18).map(s => [fmtT(s.t), `${f(s.from, 1)} → ${f(s.to, 1)}`, f(s.rise, 2), f(s.over, 1), isFinite(s.settle) ? f(s.settle, 1) : '정착 안 함', f(s.sse, 3)]), num: [0, 0, 1, 1, 1, 1] } }, 'steps'); }
  if (sel.cmpT && TOOL.hist.length) {
    add({ title: '비행 비교', table: { head: ['#', '이름', ...CMP_METRICS.slice(0, 7).map(m => m[1])], rows: TOOL.hist.slice(0, 16).map((h, i) => [i + 1, h.name, ...CMP_METRICS.slice(0, 7).map(m => m[2](h).filter(v => v !== null && isFinite(v)).map(v => f(v, 1)).join(' / ') || '-')]) } }, 'compare');
    TOOL.sub = 'cmp'; showTab('tool'); await sleep(400); const im = await pic('#cmpTrend', 1600, 760); if (im) add({ title: '추세', sub: $('#cmpMetric') ? $('#cmpMetric').selectedOptions[0].textContent : '', img: im }, 'trend');
  }
}
// 발표 자료: deckChecks
function deckChecks({ sel, add }) {
  if (sel.airspace) { const R = airspaceCheck(); if (R.length) add({ title: '공역 이탈 점검', sub: '비행 중(지상활주 제외) 공역 경계·상한·하한', table: { head: ['공역', '벗어난 시간', '처음', '수평 최대', '상한 초과 최대', '하한 아래 최대'],
    rows: R.map(r => [r.a.name || '공역', r.tOut ? `${f(r.tOut, 1)} s (${r.segs}번)` : '없음', r.tOut ? fmtT(r.firstOut) : '-', r.maxLat ? f(r.maxLat, 0) + ' m' : '-', r.maxUp ? f(r.maxUp, 0) + ' m' : '-', r.maxDn ? f(r.maxDn, 0) + ' m' : '-']) } }, 'airspace'); }
  if (sel.marks && S.marks.length) add({ title: '시험점 · 메모', table: { head: ['시각', '이름', '조종방식', '고도 (m)', 'EAS (km/h)'], rows: S.marks.map(m => [fmtT(m.t), m.name, S.sig.mode ? modeName(sigAt('mode', m.t)) : '-',
    S.sig.alt_msl ? f(sigAt('alt_msl', m.t), 0) : '-', S.sig.eas ? f(sigAt('eas', m.t), 1) : '-']), num: [0, 0, 0, 1, 1] } }, 'marks');
  if (sel.quality && S.quality) { const Q = S.quality, bad = Q.rows.filter(r => r.status !== '정상');
    add({ title: '데이터 품질', sub: `점검 ${Q.summary.items}항목 · 경고 ${Q.summary.warn} · 주의 ${Q.summary.caution}`, table: bad.length ? { head: ['구분', '대상', '판정', '내용'], rows: bad.slice(0, 18).map(r => [r.item, r.sig, r.status, r.note]), widths: [0.08, 0.2, 0.07, 0.65] }
      : { head: ['결과'], rows: [['모든 점검 항목 정상']] } }, 'quality'); }
}
async function makeDeck(kind = 'pptx') {
  if (!S.grid || S.busy) { if (S.busy) msg('다른 작업 중입니다. 끝난 뒤 다시 누르세요.', 'err'); return; }
  const figs = kind === 'figs';      // 0.94.15 그래프 모두 (zip): 발표 자료 그림을 모두, 그림마다 머리줄 · 파일 이름은 시험 번호로 시작
  const sel = Object.fromEntries(DECK_ITEMS.map(([k]) => [k, figs || deckOn(k)]));
  const title = $('#deckTitle').value.trim() || '비행시험 결과';
  if (!figs) saveLS('fta.deck', Object.assign({}, sel, { _title: title }));
  $('#deckDlg').classList.remove('on');
  const back = curTab, evtVal = $('#evtSel').value, dark = isDark(), keep = { sub: TOOL.sub, trk: $('#trkRange').value, mt: $('#mtRange').value };
  busySet(true);
  if (dark) document.documentElement.dataset.theme = 'light';
  const slides = [], files = [], jobs = [], pre = figFilePrefix();
  const pic = async (id, w = 1600, h = 820, slot = 'full') => { const d = $(id);
    if (figs) return d && d.data && !d.dataset.note ? { div: d, w, h, slot } : null;      // 그릴 때 제목을 알아야 머리줄을 쓰므로 add 에서 바로 그림 (자료는 그 자리에서 복사되어 다음 탭으로 넘어가도 됨)
    const src = await presImage(d, w, h, { slot }); return src ? { src, w, h } : null; };
  const add = (s, fname) => { if (figs) { if (s.img && fname) { const n = String(jobs.length + 1).padStart(2, '0'), { div, w, h, slot } = s.img;
      jobs.push(presImage(div, w, h, { slot, stamp: figStamp(s.figName || s.title) }).then(src => src && { name: `${pre}_${n}_${fname}.png`, data: dataUrlBytes(src) })); } slides.push(s); return; }
    slides.push(s); if (s.img && fname) files.push({ name: `${String(slides.length).padStart(2, '0')}_${fname}.png`, data: dataUrlBytes(s.img.src) });
    if (s.table && fname) files.push({ name: `${String(slides.length).padStart(2, '0')}_${fname}.csv`, data: '﻿' + [s.table.head, ...s.table.rows].map(r => r.map(c => /[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\r\n') }); };
  const g = S.grid, FL = flightList(), tot = FL.reduce((a, x) => a + (isFinite(x.t1) ? x.t1 - x.t0 : 0), 0);
  const evs = [...S.ev.TO.map((e, i) => ['to:' + i, e]), ...S.ev.LD.map((e, i) => ['ld:' + i, e])].sort((a, b) => (a[1].pts.L || a[1].pts.D).t - (b[1].pts.L || b[1].pts.D).t);
  try {
    msg('발표 자료 만드는 중… (그림을 다시 그리느라 잠시 걸립니다)');
    const C = { sel, add, pic, title, g, FL, tot, evs, figs };
    deckIntro(C);
    await deckFigs(C);
    await deckTools(C);
    deckChecks(C);
    if (figs) { const out = (await Promise.all(jobs)).filter(Boolean); if (!out.length) throw new Error('저장할 그래프가 없습니다.');
      saveBlob(`${pre}_그래프.zip`, zipBlob(out)); msg(`그래프 ${out.length}개를 PNG 로 묶어 저장했습니다 (${pre}_그래프.zip). 그림마다 맨 위에 시험 번호 · 일자 · 기체와 그림 이름이 있습니다.`, 'ok');
      S._lastDeck = { slides: slides.length, files: out.length, names: out.map(x => x.name) }; return; }
    if (!slides.length) throw new Error('고른 항목이 없습니다.');
    const name = base() + (kind === 'pptx' ? '_발표자료.pptx' : '_그림.zip');
    const meta = { title, footer: `${title} · ${ofcDate(new Date())}` };
    const blob = kind === 'pptx' ? await buildPptx(slides, meta) : zipBlob(files);
    saveBlob(name, blob);
    msg(kind === 'pptx' ? `발표 자료를 만들었습니다: 슬라이드 ${meta.count || slides.length}장 (${name}). 그림은 흰 바탕·큰 글자, 표는 PowerPoint 표로 고칠 수 있습니다.` : `그림 ${files.filter(x => /png$/.test(x.name)).length}장과 표(CSV)를 묶어 저장했습니다 (${name}).`, 'ok');
    S._lastDeck = { slides: slides.length, files: files.length, blob };
  } catch (e) { console.error(e); msg('발표 자료 오류: ' + e.message, 'err'); }
  finally {
    busySet(false); TOOL.sub = keep.sub;
    if (dark) applyTheme();
    if (keep.trk) $('#trkRange').value = keep.trk; if (keep.mt) $('#mtRange').value = keep.mt;
    showTab(back); if (evtVal) { $('#evtSel').value = evtVal; if (back === 'evt') renderEvt(); }
  }
}
function bindDeck() {
  $('#deckDlg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) { if (e.target.id === 'deckDlg') $('#deckDlg').classList.remove('on'); return; }
    if (b.id === 'deckPptx') makeDeck('pptx');
    if (b.id === 'deckZip') makeDeck('zip');
    if (b.id === 'deckCancel') $('#deckDlg').classList.remove('on');
    if (b.id === 'deckAll' || b.id === 'deckNone') for (const c of $$('[data-deck]')) c.checked = b.id === 'deckAll';
  });
}
