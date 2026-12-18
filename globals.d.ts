// 형식 검사(npm run typecheck, JSDoc · TypeScript 검사기)용 선언. 실행 코드에는 들어가지 않음.
// vendor/ 의 라이브러리와 시험 · 잠금판이 window 에 넣는 값.
declare const Plotly: any;                                     // vendor/plotly.min.js
declare function readMdb(ab: ArrayBuffer, password?: string): any;   // vendor/mdb-reader.min.js (Access .accdb · .mdb)
declare const PPTX_TPL: any;                                   // vendor/pptx-template.js
interface Window {
  __FTA_TEST_PW?: string;      // 시험 전용 잠금 암호 (tests/testpw.js)
  __FTA_TEST_ITER?: number;    // 시험 전용 PBKDF2 반복 수
  FTA_GUARD?: any;             // 시험 전용 전역 상태 감시 (tests/s-guard.js)
}
