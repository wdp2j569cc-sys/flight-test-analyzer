'use strict';
/* tests/s-guard.js 자체 점검용 (e2e 가 시험 브라우저에서만 읽음): S.cfg 주인(mapping.js)이 아닌 파일이 S.cfg 를 바꿈 → 실행 중 확인이 잡아야 함 */
/* exported sGuardProbe */
function sGuardProbe() { S.cfg.__sGuardProbe = 1; delete S.cfg.__sGuardProbe; }
