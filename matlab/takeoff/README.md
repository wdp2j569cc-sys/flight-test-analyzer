# 이륙거리 판정(TakeoffLearn) 자료 옮기기 도구

분석기 HTML 의 **이륙거리 판정** 탭은 TakeoffLearn HTML판(`vendor/takeoff/TakeoffLearn_web.html`)을 그대로 띄웁니다.
이 폴더의 `.m` 파일은 **TakeoffLearn MATLAB판**과 그 탭 사이에서 자료를 옮기는 도구입니다. 분석기 MATLAB 패키지(`fta_*`)와는 따로 씁니다.

| 파일 | 하는 일 |
|---|---|
| `export_web_json.m` | MATLAB판 자료 파일(`takeoff_data.mat`) → HTML판 자료 파일(JSON). 탭의 [설정] > [자료 파일 불러오기] 로 읽음 |
| `export_web_log.m` | MATLAB판 예측 기록 → HTML판 예측 기록 파일(JSON) |
| `import_web_log.m` | HTML판 예측 기록 파일(JSON) → MATLAB판 예측 기록 (확인값 검사) |
| `web_json_text.m` | 위 도구가 쓰는 JSON 글 만들기 |

## 쓰는 법

1. 이 폴더의 `.m` 파일 4개를 TakeoffLearn MATLAB판 폴더의 `tools/` 에 복사합니다 (`TakeoffLearn.dataLoad` 등 그 프로그램의 함수를 씁니다).
2. MATLAB 에서 `export_web_json` 을 실행하면 `gui/takeoff_data_web.json` 이 생깁니다.
3. 분석기 HTML 의 이륙거리 판정 탭 > [설정] > [자료 파일 불러오기] 로 그 파일을 고릅니다.

자료는 이 PC 안에서만 옮기며 어디로도 보내지 않습니다. 실제 기준자료 · 시험 자료는 저장소에 올리지 마세요.
