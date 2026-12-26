## 2026-12-23 (claude) — 웹 이미지에 실행에 필요한 파일만 담기

- `next.config.mjs`를 `output: 'standalone'`으로 바꾸고 이미지에는 standalone, `public`, `.next/static`만 복사한다. 시작 명령은 `node server.js`이고 WORKDIR은 그대로 `/app/apps/web`이다.
- 배포 순서: Manager digitie/kor-travel-docker-manager#760 이상을 먼저 설치한다. 그 Manager는 `server.js`가 있으면 그것으로, 없으면 `next start`로 띄워 예전 이미지로도 되돌릴 수 있다. Manager를 그 전으로 내리려면 PinVi 이미지를 먼저 되돌린다.
- `next/image`를 쓰지 않아 이미지 최적화 주소와 sharp를 뺐다. 화면의 공개 설정(`NEXT_PUBLIC_*`)은 전과 같이 빌드할 때 정해지고 이미지 ENV에도 남는다.
- Playwright는 저장소 밖 임시 폴더에 배포 이미지와 같은 파일을 놓고 띄운다(`scripts/start-standalone.mjs`). 빠진 파일이 있으면 시험이 실패한다.
- CI의 이미지 검사는 개발 도구가 없는지, 첫 화면과 지도 worker가 2xx인지, 이미지의 HEALTHCHECK가 통과하는지 보고, 운영 Manager와 같은 시작 명령(포트 12805)으로도 띄워 본다.
- `npm start`도 같은 스크립트로 띄운다. `next start`는 standalone 설정과 맞지 않아 경고가 난다.
- 창을 닫은 직후 뒤로 가는 지도 시험이 가끔 실패했다(main에서도 같은 실패). Playwright의 `goBack()`은 지금 자리를 읽고 옮기는 일을 나눠 하므로, 그 사이에 공용 UI가 닫힌 창의 방문 기록을 지우면 어긋난다. 시험이 기록 정리를 기다린 뒤 뒤로 가게 했다. 공용 UI의 후속은 common T-513에 있다.
- 의존성 버전은 바꾸지 않았다. 공용 UI 1.9.0 채택 PR에서 한 번에 올린다.
- 다음: 공용 UI 1.9.0을 채택하면 CI의 이미지 검사를 공용 검사기로 바꾼다.
