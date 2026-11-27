// vendor/mdb-reader.min.js 를 만드는 입구 파일 (Access .accdb/.mdb 읽기, mdb-reader 3.2.2 MIT)
// 다시 만들기:
//   npm i mdb-reader buffer process events stream-browserify string_decoder util esbuild
//   (shim.js:  import { Buffer } from 'buffer'; import process from 'process/browser.js'; export { Buffer, process };)
//   npx esbuild mdb-reader-entry.js --bundle --minify --format=iife --platform=browser \
//     --alias:stream=stream-browserify --inject:./shim.js --define:global=window --legal-comments=none \
//     --outfile=mdb-reader.min.js
import { Buffer } from 'buffer';
import MDBReader from 'mdb-reader';
window.MDBReader = MDBReader;
window.readMdb = (ab, password) => new MDBReader(Buffer.from(ab), password ? { password } : undefined);
