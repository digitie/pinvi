# 변경 이력

## 개발 중 — 관리자 공통 UI·모바일 스타일 통합

- 휴양림, 수목원, 국립공원 시설, 탐방로 같은 숲·산 장소의 이름과 위치, 이용 안내를 숲 정보 서버에서 직접 읽습니다. 저장한 여행은 그대로 열립니다. 원천에서 사라진 곳은 "종료된 장소입니다"라고 알리고 마지막으로 받은 정보를 보여 줍니다. 서버 연결을 설정해야 켜집니다.
- 여행 상세가 필요한 정보 위주로 정리됐습니다. 일자마다 날짜(요일)가 크게 보이고(공휴일·토·일은 빨강) 바로 옆에 "n일차"가 붙습니다. 공휴일 이름, 날짜 날씨와 일출·일몰은 일자 옆 ⓘ에서 보며, 그 날짜 예보가 아직 없으면 ⓘ가 주황입니다. 장소마다 날씨 요약은 한 줄로 그대로 보이고, 장소별 일출·일몰과 예보 기간 안내는 일자 ⓘ에서 봅니다. 실시간 연결·접속 인원·기간·지역은 위쪽 ⓘ, 여행 편집·복사·삭제와 일자 편집·삭제는 ⋯ 메뉴로 옮겼고, 탭과 버튼이 한 줄이 됐습니다. 일자 추가는 일자 목록 맨 끝에서 합니다. 휴대폰에서는 지도 대신 일정 목록이 먼저 보입니다. 글자도 커졌습니다.
- 여행 기간은 최대 7일입니다. 일자를 추가하면 종료일이 함께 늘어나고(7일까지), 7일이 되면 추가 줄이 회색이 되며 누르면 안내가 나옵니다. 7일을 넘는 기간으로 새로 만들거나 날짜를 바꿀 수 없습니다(이미 있는 긴 여행의 제목 등은 고칠 수 있습니다).
- 검색이나 장소 카드로 주유소를 열어도 상세에 유가(상표, 유종별 현재 가격, 편의시설)가 보입니다. 지금까지는 지도 '주유소' 레이어의 마커에서 열 때만 보였습니다. 지도 데이터 쪽 갱신이 배포되면 켜집니다.
- 여행 화면의 지난 날짜와 오늘의 이미 지난 시간대(아침·점심·저녁) 날씨를 지도 데이터 서버를 거치지 않고 날씨 서버에서 직접 읽습니다. 화면 모양은 같습니다. 날씨 서버 연결이 없거나 잠시 안 될 때는 그 날짜 날씨를 "확인할 수 없음"으로 보이고, 없는 값을 지어내지 않습니다.
- 지도(탐색 지도·여행 지도)의 장소 묶음 거품이 좌표 한가운데의 둥근 거품으로 바뀌고 개수("79곳", 큰 수는 "1.2만곳")가 거품 안에 보입니다. 위아래로 가까운 거품이 겹치는 일이 크게 줄었습니다(완전히 없애지는 못합니다). 장소·일정 장소 묶음 거품도 같은 모양·크기(44px, 진한 바탕에 흰 글자)입니다. 장소·일정 장소 묶음을 눌러 확대해도 '내 위치 따라가기'가 지도를 되돌리지 않습니다. 키보드로는 지도 표식 앞의 '지도 표식 건너뛰기'로 표식을 한 번에 건너뛸 수 있고, 묶음을 눌러 확대하면 포커스가 지도에 남고 확대 뒤 화면의 "확대됨 — N곳 표시"를 읽어 줍니다.
- 넓게 줄인 지도(탐색 지도·여행 지도)의 장소 묶음 거품이 겹치면 하나로 합쳐지고, 합친 거품에는 그 안의 장소 수를 더한 값("N곳")이 보입니다. 예전 탐색 지도는 묶음과 장소를 섞어 합쳐 거품 숫자가 장소 수가 아니었고, 누르면 확대 폭이 달랐습니다. 겹치면 장소가 많은 묶음이 위에 보이고, 거품을 누르면 적어도 두 단계, 합친 거품은 풀릴 때까지 확대됩니다.
- 여행 지도를 넓게 줄인 화면에서 '휴게소' 같은 분류 칩을 누르면 장소가 있는데도 "고른 분류의 장소가 없습니다"가 뜨던 문제를 고쳤습니다. 이제 그 분류의 장소 묶음이 개수("N곳")를 붙인 채 보이고(휴대폰에서도 개수가 늘 보입니다), 묶음을 누르면 그 자리로 확대됩니다. 묶음 개수에는 이미 여행에 넣은 장소도 들어갈 수 있습니다. '전체'일 때는 지금처럼 묶음을 그리지 않습니다. 탐색 지도의 묶음도 휴대폰에서 개수가 보이도록 고쳤습니다.
- 지도 칩 줄(탐색 지도·여행 지도)에 '휴게소' 칩이 생겼습니다('공항' 바로 뒤). 고속도로 휴게소만 보이고, 휴게소를 열면 상세에 방향별 주유소 가격(휘발유·경유·LPG, 확인 시각, 오래된 가격 표시), 노선과 편의시설(주유소·LPG 충전·전기차 충전), 먹거리(대표 메뉴·가격대·메뉴 수)가 보입니다. 늘 빈 지도였던 '휴게소 유가' 칩은 없앴습니다(휴게소 가격은 이제 휴게소 상세에서 봅니다). 교통 정보를 읽지 못하면 상세는 예전 모습 그대로입니다.
- 장소 날씨를 열어서 볼 때(배지를 눌러 여는 예보 창, 장소 정보의 '날씨·예보', 날짜 옆 날씨를 눌러 여는 창, 날짜 날씨의 '+N', 지난 날의 아침·점심·저녁) 날씨 서버에서 직접 읽은 값을 보여 줍니다. 늘 보이는 배지·날짜 옆 날씨·지도 마커는 그대로이고, 날씨 서버 연결이 없거나 잠시 안 될 때는 예전과 같은 값을 보여 줍니다.
- 공항과 지하철역의 장소 상세(지도에서 '상세보기')에 원천 정보가 더해졌습니다. 공항은 '오늘 운항'(출발·도착을 바꿔 보고, 앞으로의 편 10개씩 '더 보기', 변경 시각과 제공기관 상태), '주차장 현황'(주차장마다 여유/전체 면과 점유 막대, 관측 시각, 합계)과 '지금 평소보다 붐빔/여유/평소와 비슷'(같은 요일·시간대 최근 28일 평균과 비교), 요일·시간대별 주차 여유 패턴(숫자 표 포함)을 보여 줍니다. 지하철역은 노선마다 행선지별 다음 열차 3개와 첫차·막차, 펼쳐 보는 전체 시간표를 보여 주며(예정 시간표 — 실시간 도착 정보가 아닙니다), 시간표 원천이 없는 KTX·일반철도 노선은 보이지 않습니다. 교통 정보 서버 연결이 없는 배포에서는 상세 화면이 예전과 같습니다.
- 지도 칩 줄(탐색 지도·여행 지도)에 '역'·'공항' 칩이 생겼습니다('숙박' 바로 뒤). '역'은 기차역과 지하철역을 함께 보이고 버스 정류장·택시 승강장은 넣지 않습니다.
- 탐색 지도 칩 줄에 장소 세부 분류 칩 '관광지'·'음식점'·'카페'·'숙박'이 생겼습니다(장소 칩 바로 뒤). 고른 칩 중 하나라도 맞으면 보입니다 — 예를 들어 '축제·행사'와 '음식점'을 고르면 축제와 음식점이 함께 보이고, 묶음 숫자도 같은 기준으로 셉니다. '관광지'는 장소에만 걸려 축제는 따라오지 않습니다. '장소'를 켜면 분류 칩은 '장소에 포함' 상태가 되어 누를 수 없고(누르면 안내가 뜹니다), 골라 둔 분류는 눌린 채 남아 장소를 끄면 다시 그 분류만 보입니다. '전체'는 분류 선택도 함께 풉니다. 네 종류를 모두 켜도 칩은 눌린 채 남습니다(결과는 '전체'와 같습니다). 칩이 11개라 데스크톱에서도 칩 줄을 옆으로 밀어서 봅니다. 주유소는 이제 지도 데이터 서버가 어떤 선택에서도 빼므로(주유소는 '주유소' 칩으로만 봅니다) 묶음 숫자와 펼친 장소 목록이 어긋나지 않습니다. 검색으로 고른 장소의 말풍선은 칩을 바꿔도 닫히지 않습니다. API의 옛 `category` 파라미터는 `category_groups`로 바뀌었고(보내면 오류로 알립니다), 지도 데이터 서버가 분류 필터를 적용했다고 확인해 주지 않으면 걸러지지 않은 결과를 보이지 않고 오류로 알립니다.
- 화면에 보이는 장소 소개·사진·날씨·교통·지도 정보의 출처와 이용 조건(공공누리 유형, 위키백과 CC BY-SA 4.0 등)을 한곳에 모은 '데이터 출처·라이선스' 페이지가 생겼습니다(공개 화면 아래쪽 링크, 로그인한 뒤에는 설정 화면 아래 '약관·정책'). 위키백과 소개, 관광사진·고캠핑·두루누비·해수욕장 같은 새 원천, 철도역·여객선 항구·공항, 지도 데이터 시스템이 보강한 전화번호(Google Places·카카오·네이버)도 적었습니다. 출처마다 제공기관, 이용 조건, 화면에 출처를 어떻게 표시하는지, 원문 링크를 적었고, 아직 확인하지 못한 이용 조건은 '[공개 전 확정]'으로 표시했습니다. 이용약관(초안 0.2)에는 공공데이터·위키백과 발췌 같은 제3자 콘텐츠는 원 제공자가 만든 그대로 보여 주며 정확성을 보증하지 않고(위키백과는 누구나 편집할 수 있습니다), 서비스 밖에서 다시 쓰려면 원 라이선스를 따라야 한다는 조항(제6조)을 더했고, 제3자 콘텐츠 면책(제10조)에 회사의 고의·중대한 과실은 예외라는 단서를 넣었습니다. 웹의 이용약관도 정본과 같은 조 구성으로 맞췄습니다. 다시 동의할 필요는 없습니다.
- 장소 상세에 새 원천의 안내가 보입니다(내부 테스트). 한국관광공사 관광사진이 원천 사진이 없던 장소와 국가유산·박물관·휴양림 장소에도 보입니다. 사진마다 사진 제목과 촬영자, '출처: 한국관광공사'와 출처 누리집 링크(관광사진은 포토코리아, 관광지 사진은 대한민국 구석구석), 공공누리 유형을 붙입니다(관광지 사진도 같은 표시로 바뀌었습니다). 사진이 10장보다 많으면 관광사진을 몇 장 함께 보이고 '사진 N장 더 있음'을 알립니다. 고캠핑 캠핑장은 소개·이용 안내와 함께, 휴장 중이면 지도 말풍선·상세·여행 장소 정보에 '현재 휴장' 배지와 그 정보의 기준일이 붙습니다. 해수욕장은 이용 안내에 '해수욕장 안내' 칸이 생겨 해변 폭·길이(m), 특징, 관련 사이트(새 창, 주소 함께), 비상연락처(누르면 전화)를 보여 줍니다. 이용 안내 출처는 '한국관광공사 고캠핑'·'해양수산부'로 적습니다.
- 장소 상세에 위키백과 소개가 보입니다(내부 테스트). 관광공사·국가유산청 등 원천 소개가 없는 장소는 소개 자리에, 원천 소개가 있으면 그 아래 따로 "위키백과" 칸으로 보입니다. 위키백과 문서 도입부를 그대로 옮긴 발췌라 "위키백과 · 도입부 발췌"라고 표시하고, 출처(지금 보이는 글이 실린 위키백과 판으로 가는 링크)와 CC BY-SA 4.0 라이선스 링크가 함께 붙습니다. 운영에서 `PINVI_WIKIPEDIA_ENABLED=false`로 끌 수 있습니다.
- 개인정보를 정한 기간이 지나면 지우는 기능이 생겼습니다(운영자가 대상 건수를 확인·승인한 뒤 매일 자동, 기본은 꺼짐). 탈퇴하고 30일이 지나면, 함께하는 회원이 있는 여행은 그 회원에게 넘어가고(넘겨받은 분께 메일로 알립니다) 혼자 만든 여행은 휴지통으로 옮겨져 30일 뒤 지워집니다. 메일 발송 기록은 30일, 동의·권리 요청 기록은 3년, 위치 확인 기록은 6개월 뒤에 지웁니다. 인증·비밀번호 재설정 메일의 링크는 보낸 직후 서버에서 지웁니다. 서버 기록에는 메일 주소를 가린 값과 IP 주소의 앞자리만 남고, 탈퇴하면 텔레그램 알림 대상이 바로 지워집니다. 개인정보 처리방침(초안 0.3)에 이 기간을 적었고, 다시 동의할 필요는 없습니다. 네이버·카카오 로그인은 제공하지 않습니다(PII 영향).
- 일정의 장소를 다른 날짜로도 끌어 옮길 수 있습니다. 접힌 날짜 줄이나 빈 날짜에 놓으면 그 날짜 맨 끝으로, 그 날짜의 장소 줄 위에 놓으면 그 앞으로 갑니다. 장소 줄에서 Alt+위·아래 화살표로 한 칸씩 옮길 수도 있고, 첫·마지막 장소는 이전·다음 날짜로 넘어갑니다. 모바일 앱의 ↑/↓도 날짜를 넘어갑니다.
- 탐색 지도 위쪽을 국내 지도 앱처럼 바꿨습니다. 검색창이 크고 둥근 모양으로 지도 위에 떠 있고, 검색어를 지우는 버튼이 오른쪽에 붙습니다. 그 바로 아래에 '전체'·'장소'·'축제·행사'·'공지'·'휴게소 유가'와 '주유소'·'교통 돌발'을 고르는 둥근 칩 줄이 생겼습니다. 칩 아이콘은 그 종류의 대표 마커 색입니다(장소 마커는 카테고리마다 색이 다릅니다). 분류 칩을 누르면 그 종류만 지도에 보이고(여러 개를 고를 수 있고, 모두 끄거나 모두 켜면 '전체'), 묶음 숫자도 고른 종류만 셉니다. 걸러진 장소의 말풍선은 닫힙니다. 주유소·교통 돌발은 예전 레이어 체크박스와 같은 일을 하며, 켜면 칩 줄 아래에 상태 카드가 붙고 교통 돌발 목록은 접혀 있다가 펼칩니다. 모바일에서는 칩 줄이 화면 끝까지 닿아 옆으로 밀어서 보고(잘린 끝은 흐려지고, 화면 밖에 켠 칩이 있으면 그쪽에 점이 찍힙니다), 확대/축소 버튼은 칩 줄 아래로 내려갑니다. 키보드 Tab으로도 차례로 닿습니다. 칩 선택은 주소(URL)에 남지 않아 새로 열면 '전체'에서 시작합니다. 여행 지도의 검색창·레이어 패널은 그대로입니다.
- 장소 상세의 관광지·축제 사진이 더 많이 보입니다. 공공누리 제0유형(자유이용)과, PinVi가 상업 서비스가 아니므로 제2·4유형(상업적 이용금지) 사진도 보입니다. 사진은 종전처럼 잘라 내지 않고 원본 비율 그대로이며, 사진마다 공공누리 유형 링크와 출처가 붙습니다.
- 개인정보 처리방침(초안)을 자세히 다시 썼습니다. 어떤 정보를 언제까지 두는지, 메일 발송(Resend, 미국)·텔레그램 알림의 국외 이전, 장소 사진·지도 타일·지도 아이콘을 이용자 기기가 외부 서버에서 직접 받을 때 그 서버에 전달되는 정보(IP 주소 등), '내 위치'는 기기 화면에서만 쓰고 서버로 보내지 않는다는 점, 쿠키와 권리 행사 방법을 적었습니다. 웹 화면의 처리방침도 같은 15개 절로 맞췄습니다. 내부 테스트 단계라 개인정보 보호책임자와 시행일은 아직 정하지 않았고, 문서 버전이 바뀌어도 다시 동의할 필요는 없습니다.
- 지도에서 장소를 누르면 뜨는 말풍선이 예전 크기 안에서 더 많은 것을 보여 줍니다: 작은 사진(출처·공공누리 표시와 함께), 분류, 현재 날씨, 주소, 오늘 영업시간(행사는 기간), 소개 한 줄. '상세보기'는 소개 전문·사진·영업시간·이용 안내가 있는 전체 상세를 열고, '일정에 추가'는 작은 '+ 추가' 버튼이 됐습니다.
- 모바일에서도 지도의 장소를 누르면 상세 화면이 바로 열리지 않고 작은 말풍선이 먼저 뜹니다. '상세보기'를 누르면 상세 화면이 열리고, 다른 곳을 누르거나 지도를 움직이면 말풍선이 닫힙니다.
- 일정의 날짜 옆에 그날 날씨(아이콘·최고/최저)가 보이고, 누르면 그 날짜의 예보가 작은 창으로 열립니다.
- 날짜 날씨·장소 날씨 예보가 짧아졌습니다. 하늘·기온·최저/최고·강수확률만 보이고 나머지(체감온도·습도 등)는 '+N'을 눌러 봅니다. 출처는 '예보' 옆 작은 아이콘을 누르면 갱신 시각·오래된 정보 여부와 함께 보입니다.
- 장소 정보의 항목 버튼(날씨·예보, 영업 정보, 메모, 링크 등)이 글자 없이 아이콘만 보입니다. 마우스를 올리면 이름이 보이고, 펼친 항목은 진한 색으로 표시됩니다.
- '내 위치' 따라가기를 켠 채 장소를 검색해 고르면, 지도가 그 장소로 갔다가 곧바로 내 위치로 되돌아가 고른 장소가 사라지던 문제를 고쳤습니다. 이제 검색 결과·목록의 장소·묶음을 직접 고르면 따라가기가 풀리고(파란 점은 계속 갱신) 버튼을 다시 누르면 돌아옵니다. 여행 지도는 따라가는 동안 장소 목록이 바뀌어도 지도를 다시 맞추지 않습니다.
- 장소 상세에 그 장소가 속한 국립공원·보호지역이 "북한산 국립공원 안"처럼 보입니다(운영에서 켜기 전까지는 보이지 않습니다). 위험지역 안이면 경고로 보입니다.
- 로그인 화면(웹·모바일)에 '로그인 유지'가 생겼습니다. 켜고 로그인하면 이 기기에서 1년 동안 로그인 상태가 유지됩니다(Google 등 소셜 로그인도 같음). 켜지 않으면 지금처럼 마지막 사용 후 7일까지 유지되고, 어느 경우든 로그인 후 1년이 지나면 다시 로그인합니다. 로그아웃·비밀번호 재설정·계정 비활성화는 유지 중인 로그인도 바로 끊습니다. 관리자 계정은 로그인 유지가 적용되지 않습니다.
- 주유소 상세·지도 마커를 교통 유가 지도와 같은 모양으로 바꿨습니다: 상표 로고, 판매하는 유종만 `원/L` 가격(팔지 않는 유종은 표시하지 않음), 7일 넘은 가격의 "오래됨", 편의시설, 데이터 출처. 교통 돌발 마커·상세도 같은 모양입니다. "주유소"·"교통 돌발"을 끄면 그 항목이 일반 장소로도 보이지 않고, 켜면 한 번만 보입니다.
- 지도 레이어 패널에서 쓰임이 적은 '경로'·'영역' 체크박스를 뺐습니다. 패널에는 주유소·교통 돌발만 남습니다.
- 메일 발송이 발신 도메인 미검증 같은 설정 문제로 거절되면 다섯 번 다시 보내지 않고 바로 실패로 표시하고, 관리자 이메일 화면과 서버 기동 로그에 발신 주소 문제를 알립니다.
- 여행 지도의 주유소·교통 돌발(여행 장소 반경)이 Map을 레이어마다 한 번만 부릅니다(종전에는 떨어진 장소마다 한 번, 최대 120번). 결과는 같습니다.
- 탐색 지도가 화면 전체를 씁니다. 검색창·레이어 체크박스·내 위치 버튼은 지도 위에 떠 있고, 레이어 패널은 접을 수 있습니다. 모바일에서는 위쪽 제목 줄도 숨겨 지도가 아래 탭 바로 위까지 보입니다.
- 탐색 지도의 장소 마커도 여행 지도처럼 작은 원과 상자 없는 이름으로 보입니다. 원 색과 아이콘은 장소 종류(카테고리)를 따릅니다.
- 지도에서 고른 장소의 말풍선이 검색창·레이어 체크박스를 가리면 지도가 살짝 움직여 비켜 줍니다(모바일에서 말풍선이 주유소 체크박스를 덮던 문제).
- 모바일 여행 지도에서 장소를 누르거나 목록의 '정보'를 누르면 장소 정보 시트가 열립니다. 현재 날씨·오늘 영업시간을 먼저 보이고, 영업 정보(카카오 전화 포함)·메모·링크·네이버/카카오/구글 지도 앱 열기는 펼쳐서 봅니다. 편집할 수 있는 사람에게는 '장소 편집'이 보입니다.
- 모바일 앱에서 공유 링크로 연 여행에도 지도가 보입니다(로그인 없이). 교통 정보는 웹 공유 화면처럼 보이지 않습니다.
- 모바일 여행 지도의 장소 마커에도 마커 아이콘이 원 안에 보이고, 이름 옆에 그 장소의 현재 날씨 아이콘이 붙습니다. 일정 목록에는 장소마다 현재 날씨(기온·오늘 최고/최저)가 보입니다.
- 모바일 앱의 여행 상세 위에 지도가 생겼습니다. 장소가 일자 색 원과 이름으로 보이고, 목록에서 장소를 누르면 지도가 그 장소로, 지도에서 장소를 누르면 목록의 그 줄로 갑니다. 지도는 접을 수 있습니다.
- 모바일 여행 지도에서도 주유소·교통 돌발을 켜면 여행 장소에서 주유소 10 km, 교통 돌발 20 km 안만 보입니다.
- 로그인하면 내 홈이 먼저 열립니다(로그인 전에 보던 화면이 있으면 그 화면으로 돌아갑니다). 모바일 아래 탭의 첫 칸이 '홈'이 되고, '파일'은 '더보기'로 옮겼습니다. 동행으로 참여한 여행도 내 홈 통계와 목록에 '동행' 표시와 함께 들어갑니다.
- 지도 검색으로 담은 장소도 어느 시도인지 찾아 두어, 내 홈의 '다녀온 지역'에 빠짐없이 들어갑니다. 주소 서비스가 잠시 멈추면 비워 두었다가 나중에 다시 찾습니다.
- 예보가 아직 없는 먼 날짜에는 "예보는 N일 앞까지만 제공됩니다"라고 알려 줍니다.
- 월출·월몰도 일출·일몰처럼 바로 계산합니다. 옛 KASI 출몰 수집 작업과 표는 정리했습니다.
- 탐색 지도의 '내 위치' 버튼도 여행 지도처럼 따라가기 모드로 동작합니다(지도를 끌면 따라가기가 풀리고, 다시 누르면 돌아옵니다).
- 모바일에서 장소 정보 패널이 열리면 '내 위치' 버튼이 패널 위로 올라가 가려지지 않습니다.
- 일정에서 "이 날짜의 날씨 정보가 없습니다." 옆 새로고침 버튼으로 그 장소 날씨를 다시 확인할 수 있습니다(같은 장소는 1분에 한 번).
- 일출·일몰이 장소를 추가하자마자 보이고, 장소마다 날씨 아래에도 나옵니다. 일정의 날짜에 요일이 붙고 토요일은 파랑, 일요일·공휴일은 빨강으로 보입니다.
- 일정 목록이 가벼워졌습니다. 장소 편집기의 마커 색·아이콘·도착·출발·예산은 접혀 있다가 눌러서 펼치고, 예산은 링크 아래에 있습니다. 일자·장소 파일은 편집 버튼 옆 클립 버튼(파일 수 표시)으로 열고, 일자 편집·삭제 버튼은 작아졌습니다.
- 지도 장소 마커가 구글 지도처럼 작은 원으로 바뀌고, 이름이 상자 없이 원 옆에 보입니다. 이름 옆에는 그 장소의 날씨 아이콘이 붙습니다.
- 장소 마커 아이콘을 이름을 입력하는 대신 아이콘 목록에서 고릅니다(색 고르기와 같은 방식).
- 지도에 '내 위치' 버튼이 생겼습니다. 누르면 내 위치로 옮기고 움직이는 동안 지도가 따라옵니다. 지도를 손으로 끌면 따라가기가 풀리고, 다시 누르면 돌아옵니다.
- 모바일에서 일정 패널이 화면 아래 시트로 열려 위쪽에 지도가 보입니다. 목록에서 장소를 누르면 그 장소가 지도 가운데로 옵니다(같은 장소를 다시 눌러도).
- 모바일에서 장소를 누르면 지도 팝업과 상세 시트에 같은 장소가 두 번 보이던 문제를 고쳤습니다.
- 로그인한 상태에서 Pinvi 로고나 '홈'을 누르면 로그인 화면 대신 내 홈이 열립니다. 다음 여행(D-day), 다녀온 여행·여행한 날·다녀온 장소·다녀온 지역 통계, 계획 중·최근 여행, 최근 다녀온 장소를 한 화면에서 봅니다. 로그인하지 않았으면 로그인 화면으로 갑니다.
- 관리자 표와 모달을 공통 접근성 컴포넌트로 정렬하고 폼 검증을 일관되게 연결합니다.
- 모바일은 Tailwind4·NativeWind5RC·Expo58로 이관하며 Pretendard 글꼴을 실제 로드합니다.
- 여행에 장소를 추가하면 날씨 정보를 다시 불러오기 전에도 일정 목록에 곧바로 나타납니다(#733).
- 여행 화면이 날씨 서비스가 느려도 1.5초 안에 열립니다. 늦은 날씨는 잠시 뒤 다시 열면 채워지고, 같은 지역 날씨는 잠깐 재사용합니다(#621).
- PC(Firefox·Safari)에서 바탕지도 타일이 보이지 않던 문제를 고칩니다.
- 지도의 교통 정보에서 공항·휴게소를 뺐습니다. 주유소·교통 돌발은 지도 레이어 패널의 체크박스로 켭니다. 여행 지도에서는 여행 장소에서 주유소 10 km, 교통 돌발 20 km 안만 보입니다.
- 여행 장소 목록의 장소 이름 옆에 현재 날씨(아이콘·기온·오늘 최고/최저)를 보여 주고, 누르면 시간별·일별 예보와 기상 특보를 엽니다.
- 지도에서 장소 마커를 누르면 장소 정보 패널이 열립니다. 현재 날씨·오늘 영업시간·기상 특보를 요약해 보이고, 예보·영업 정보(영업시간·휴무일·전화·웹사이트)·메모·링크·네이버/카카오/구글 지도 열기는 펼쳐서 봅니다. 영업 정보는 여행에 넣은 장소에만 저장되고 '다시 읽어오기'로 새로 받을 수 있습니다.
- 장소 정보 패널에 저장된 전화번호가 없으면 카카오에서 찾은 전화번호를 '전화 (카카오)'로 보여 줍니다(저장하지 않음). 지도 장소 상세 카드에 요일별 영업시간이 나옵니다.
- 지도 상세의 늦은 응답이 새 선택을 덮지 않도록 보완합니다. 최종 공통 산출물 통합과 검증이 남아 있어 아직 배포하지 않았습니다.

## 2026-11-07 — 데스크톱 여행 지도 높이

- 데스크톱에서 여행 지도가 창 높이 안에 맞춰져, 일정이 길어도 지도 아래쪽 장소가 화면 밖으로 밀리지 않습니다. 왼쪽 일정 패널은 따로 스크롤됩니다.

## 2026-11-07 — 지도 연결 안정성·내보내기·지도 팝업

- 전국 지도처럼 무거운 지도 조회가 느려도 검색·장소 상세·여행 화면은 계속 동작합니다. 느린 조회를 반복해서 다시 보내지 않습니다.
- 장소 메모를 저장한 직후 내보내기 미리보기에 방금 저장한 메모가 나옵니다.
- 지도 팝업의 '상세보기' 버튼을 이웃 마커가 가리지 않습니다.
- 여행 지도가 일정 패널 높이가 바뀐 뒤에도 모든 장소가 보이도록 맞춰집니다.

## 2026-11-07 — 신고로 삭제된 첨부의 증거 보존 기간

- 신고 처리로 삭제(takedown)된 첨부는 180일 동안 증거로 보관한 뒤 자동으로 지웁니다. 보관 중에는 올린 사람의 저장 용량에 포함하지 않습니다. 이의제기를 검토하는 동안에는 지우지 않습니다.

## 2026-11-06 — 예약 알림 안정성·보존 기한·신고 파일 보존

- 예약 알림 계획이 겹쳐 실행되지 않고, 사용자가 많아도 한 번에 정해진 시간만 처리한 뒤 남은 사용자를 다음 주기에 이어서 처리합니다.
- 한 사용자의 전송 대기열이 길어도 다른 사용자의 특보·브리프가 먼저 나갑니다. Telegram 응답을 기다리는 동안에도 여행 편집이 막히지 않습니다.
- 발송이 끝난 알림의 본문은 30일 뒤 지웁니다. 발송 내역의 상태·진행률·시각은 그대로 남습니다.
- 기상특보 시각을 초 단위로 맞춰 비교해, 날씨 서비스가 시각을 다르게 표기해도 특보 확인이 실패하지 않습니다.
- 발송 시각이 지난 뒤 일간 브리프를 켜면 그날 브리프를 바로 보냅니다(기존 동작 유지).
- 신고로 숨긴 첨부는 장소·일자·여행을 지우거나 휴지통 기간이 지나도 신고 처리가 끝날 때까지 보존합니다.

## 2026-11-06 — 알림·첨부 보존 리뷰 보완

- 업로드를 시작하지 않고 만료된 첨부 예약은 더 이상 저장 용량에 포함되지 않습니다. 취소한 선택 때문에 새 업로드가 막히지 않습니다.
- 일정 전송은 사용자당 대기 중인 3건까지 받습니다. 그 이상이면 "이전 일정 전송이 아직 진행 중입니다" 안내와 함께 거절합니다.
- 예약 알림 계획 중 한 사용자의 예상하지 못한 오류가 다른 사용자의 예약 알림을 멈추지 않습니다.
- 운영 검증 카탈로그에 일정 전송·특보 동의·브리프 설정·여행 내보내기·휴지통 30일 보존 자동 검사를 추가했습니다.

## 2026-11-06 — 영역 운영 검사 설정 전달

- 영역·설악산·북한산 E2E anchor 설정을 검사 컨테이너에 전달해 사용자 설정이 누락되거나 기본값으로 바뀌는 문제를 고쳤습니다. 기존 운영 origin·고정 revision/image·clean checkout 검사는 유지합니다.
- 운영 인계 런북에 머지 내역과 주소 검색·국립공원 경계·과거 날씨의 미완료 확인을 정리하고 카탈로그의 오래된 이슈 상태를 맞췄습니다.

## 2026-11-05 — 여행 인쇄·PDF 저장·캘린더 내보내기

- 여행 상세와 공유 화면에서 전체 일정의 제목·한국 시각·메모·방문 위치 개요를 미리 보고 브라우저에서 인쇄하거나 PDF로 저장합니다(#641). ICS 캘린더 파일을 내려받고 날짜 미정·종료 시각 오류의 제외 건수를 확인합니다.
- 기존 색상과 컴포넌트를 유지하고 긴 메모의 페이지 나눔·좌표 없는 장소·같은 좌표 재방문을 처리합니다. 공유 token을 출력에 넣지 않으며 발급 공유 URL을 실제 공유 화면 경로로 맞췄습니다.

## 2026-11-05 — 여행 기상특보 Telegram 알림

- 여행 기간·확인된 대표 지역·연결된 대상을 기준으로 기상특보 공식 발표를 알리는 기본 꺼짐 설정을 추가했습니다. 발령·명시 해제·취소를 구분하고 반복 조회 중복과 철회·여행 변경·취소된 대기를 차단합니다(#637).
- 수집 최신성·조회 불완전·연결 실패의 상세 한국어 원인과 코드를 발송 이력에서 확인할 수 있습니다. 기존 색상과 컴포넌트를 유지합니다.

## 2026-11-05 — Telegram 일정 전송·예약 브리프

- 공유 탭에서 여행 전체·특정 일자의 장소·한국 시각·메모 요약을 연결한 Telegram 대상으로 보낸다. 설정에서 일간·주간 브리프의 시각·요일·대상을 선택하고 발송 진행·실패 원인·재시도 시각을 확인한다(#636/#638).
- 대상·동의·계정·일정 날짜를 전송 전에 확인하고 긴 메시지의 확인된 진행 지점부터 재개한다. 만료 예약과 한 사용자의 입력 상한 실패를 격리하고 운영 집계·Prometheus 계측을 추가했다. 기존 색상과 컴포넌트를 유지한다.

## 2026-11-05 — 여행 조회·일출 캐시 경합 복구

- 요청 한도 허용 계정에서도 핸들러 DB 오류를 한도 저장소503으로 오인하거나 핸들러를 재실행하지 않는다(#684).
- 동시 여행 조회의 일출·일몰 캐시는 원자적으로 유지하고 유지 작업 장애가 여행 조회·장소 이동을 깨지 않게 한다. 이전 조회가 최신 이동 기준을 덮지 않도록 입력 변경과 잠금을 공유한다. 기존 색상·화면 구성은 유지한다.

## 2026-11-05 — 미확정 Map 승인 명령 확인

- 관리자 Feature 제안에서 별도 사유·확인창으로 Map 실행 기록을 확인한다(#668). 완료는 반영하고 미실행을 영구 봉인한 경우만 새 승인·거절을 허용한다.
- 지연된 옛 요청은 새 시도로 실행하지 않으며 실패·처리 중에는 대기를 보존한다. 과거 실행 계정·지문을 검증할 수 없으면 운영 검토 원인을 안내한다. 기존 색상과 관리자 컴포넌트를 유지한다.

## 2026-11-05 — 30일 휴지통·보존 첨부 정리

- 삭제한 여행은30일까지 복원하고 기한을 화면에 표시한다. 보존 파일과 미등록 업로드를 계속 과금하여 삭제/복사로 용량 상한을 우회하지 못하게 한다(#667).
- 관리자 사유·확인 후 영구 정리를 실행하며 공유 복사본·신고 보존을 보호한다. 실패 원인과 재시도를 표시하고 실제 삭제를 확인한 뒤 용량을 해제한다.

## 2026-11-05 — #665·#677·#679·#680 리뷰 보완

- 경로·영역 도형 요청은 bbox 가로·세로 1.0° 이하만 받고(전국 도형 요청 차단) 건수는 200으로 자른다. 계약을 어긴 도형 하나는 그 항목의 geometry만 비우고 레이어 전체를 버리지 않는다(#635).
- 사용자별 설정 상한은 최대 6000/분이다 — 설정 하나로 무제한 우회가 되돌아오지 않는다(#653).
- Map 상세 경로의 feature_id를 한 경로 세그먼트로 escape한다(`%3F`·`%2F`로 query·경로를 덧붙이지 못한다).
- 날짜 날씨 대표값은 같은 지표에서 기상청을 시각보다 먼저 고르고, 기상청 PTY(강수형태) 코드표·풍향 `°`·같은 물리량의 같은 라벨을 쓴다(#673).
- live e2e: SRCH-023/024 기본 근처 point(설악산국립공원·북한산성)로 운영에서 실제 실행, SRCH-028은 운영 Map area 0건이라 데이터 blocked.

## 2026-11-05 — 사용자별 영구 요청 상한

- canonical 사용자 UUID별 양의 상한을 네 사용자 정책에 적용하며 기존 allowed도 대상의 상한을 우회하지 않는다(#653). 관리자 표시·집계가 실제 상한과 일치하고 대상의 유효 blocked는 먼저 적용한다.

## 2026-11-05 — 날짜 날씨·관리자 날씨 정합성

- 날짜 날씨의 핵심 지표를 우선하고 체감온도·단위·기상청 하늘 설명을 읽기 쉽게 표시한다. 모바일에서 항목과 출처를 줄바꿈한다(#673).
- 관리자 날씨가 사용자와 같은 설정의 소스를 읽고 실제 원천 정보·지연 신호를 보존한다. 빈 값·실패·메타 부재는 판정 불가로 안내한다(#675).

## 2026-11-05 — 지도 선택·상세 보강 회귀

- 상세 외부 보강을 단일 예산 안에서 병렬 실행하고 완료된 부분 결과를 보존한다(#669). 지도 팝업에도 제한된 상세 카드·부분 상태·공개 오류 안내를 연결한다.
- 검색 선택 뒤 늦은 위치·검색 응답이 덮어쓰는 것을 막고, 팝업 가림과 배경 닫기 뒤 재선택을 수정한다(#674).

## 2026-11-04 — 경로·영역 지도 연결

- 경로·영역 도형과 일부 결과 신호를 API·웹 스키마에 보존한다(#635). 탐색·소유자 여행 지도에 토글·선/면·목록·상세 popup을 연결하고 낮은 확대 수준과 오래된 응답을 차단한다.

## 2026-11-04 — #643 수정 묶음 리뷰 보완

- Fixed: 여행 기간 PATCH 가 휴지통으로 간 여행을 고치지 않고, 기간 이동으로 일자 날짜가 겹치면 422 를 반환한다. 날짜 오류 안내는 한국어다(#624/#649).
- Fixed: 편집 다이얼로그가 역전·한쪽만 비운·기존 기간을 지운 날짜를 요청 전에 해당 날짜 필드에 안내한다(#624).
- Fixed: 휴지통 목록은 지난 여행도 보이고, POI 쓰기는 같은 시각 삭제된 여행에 남지 않는다(#633).
- Fixed: 공유 편집 링크는 바뀐 필드만 저장하고, 지난 만료일은 요청 전에 안내한다(#625/#626).
- Security: Map admin 요청 경로의 id 를 한 세그먼트로 고정하고, OAuth 복귀 경로는 255자·점 세그먼트를 거부한다.
- Changed: 일자 메모는 2,000자까지. live e2e 카탈로그는 휴지통 복원과 수정된 이슈의 정상 단언으로 갱신했다.

## 2026-11-04 — 행사 상세·상세 카드 대기 예산

- Map의 정본 행사 기간·장소를 상세 카드에 표시하며 구 snapshot과 색상을 유지한다.
- 상세 카드 대기를 제한하고 늦은 선택 정보는 부분 카드와 안내로 표시한다. 단계별 시간과 API 로그 저장 대기를 분리해 기록한다(#663).

## 2026-11-04

- Fixed: 선택된 Map 날씨의 수집 SLA 초과·원천 지연을 카드에 반영하고 여행·공유·장소에 오래된 정보 포함 경고를 표시한다(#642).
- Fixed: 이전 Map 후보 선택 캐시는 새 버전 해석 성공 후 재사용한다. 직접 weather 경로의 보존·수집 정책은 유지한다(Map #1440).

- Fixed: 관리자 Feature 검색은 이름·주소·ID 범위를 명시해 희소 검색의 불필요한 원천 내용 조회를 피한다(#648).
- Fixed: 중복 검토 목록을 ops 읽기 전용 자격으로 조회하고, 장애를 빈 큐와 구분해 재시도한다(#651).

## 2026-11-03

- Fixed: 폐기된 관리자 변경 요청 큐를 정리하고 직접 Map 수정·폐쇄의 receipt와 재시도 계약을 맞춘다(#631).
- Added: 제안 형식 검증과 처리 완료 제안 삭제를 제공하며 Map 검토 대기·결과 미확정 요청은 보호한다(#634).
- Confirmed: 비관리자의 관리자 API 접근은 404 은닉과 기존 권한 안내를 유지한다(#632).

- Added: 여행 휴지통에서 초안으로 복원하며 첨부·일자·장소를 보존한다(#633).
- Added: 일자 메모 입력과 소유·공유 화면 표시, 프로필·설정의 로그아웃, 본문 건너뛰기를 제공한다(#640/#645/#647).
- Fixed: 도착 시각을 KST 24시간제로 통일하고 파생 날짜·자동 일자 생성의 중복을 거부한다(#646/#649).

- Fixed: 삭제된 여행·POI의 첨부는 사용자 파일 목록·다운로드·쿼터에서 제외하고 객체·메타데이터는 보존한다(#629).
- Fixed: 수동 입력 POI의 출처를 manual로 채우고 재정렬의 중간 UNIQUE 충돌·DB 원문 노출을 방지한다(#630/#652).
- Added: 장소 편집에서 다른 일자로 이동한다. POI ID·메모·비용·첨부를 유지한다(#639).

- Added: 공유 링크에서 로그인 후 댓글 작성·삭제와 여행 정보 편집을 제공한다(#625).
- Fixed: 공유 만료 시각·댓글 실시간 갱신·여행 소유자 댓글 삭제 UI를 보강한다(#626–#628).
- Fixed: 로그인 후 검증된 원래 앱 경로로 돌아간다(#644).

- Fixed: 여행 부분 수정에서 저장된 날짜와 합친 기간을 검증하고, 역전 또는 한쪽만 있는 기간에는 날짜 안내와 422를 반환한다(#624).

본 문서는 사용자에게 보이는 릴리즈 변경 사항을 기록한다.

## Unreleased

- **(transport)** 주유소 상세 시트가 kor-travel-transport 유가 화면과 같은 내용을 보여 준다 — 전산보고·품질인증 배지, 유종별
  가격 등급("B+ 조금 싸요"), 이 주유소 가격과 시군구·시도·전국 등급 링(평균 대비 차이), 시군구 가격 분포 대화상자, "최근 30일 유가"
  그래프(예전 "가격 추이 보기" 목록을 대신한다). PinVi 서버가 transport service export를 직접 읽는다(ADR-086).
  `PINVI_KOR_TRAVEL_TRANSPORT_BASE_URL`·`PINVI_KOR_TRAVEL_TRANSPORT_SERVICE_TOKEN`이 없으면 시트는 지금과 같다.
- **(admin)** Admin 로그인 화면은 페이지 준비가 끝날 때까지 입력칸과 로그인 버튼을 잠시 비활성으로 보여 준다.
  준비 전에 누른 제출이 서버로 그대로 나가지 않게 하는 공통 로그인 폼(kor-travel-common UI dev.9)의 동작이다.
  공통 Python 라이브러리(kor-travel-common)도 최신 main으로 올렸으며 그 밖의 화면·동작 변화는 없다.
- **(fix)** 주유소 가격 추이에서 한 유종만 볼 때 기간이 길면(최대 90일) 오래된 추이가 잘리던 문제를 고쳤다. 가격 추이를
  일시적으로 불러올 수 없을 때는 "잠시 후 다시 시도해 주세요"로 따로 알려 준다.
- **(weather)** 장소 날씨 카드·여행 일자 날씨·지도 날씨 표시의 관측·예보를 kor-travel-map에서 읽을 수 있다. 기능 플래그
  `PINVI_KOR_TRAVEL_MAP_WEATHER_ENABLED`(기본 꺼짐)로 켜며, 꺼져 있으면 지금과 같다. 켜도 화면 모양은 그대로이고 기상 특보는
  계속 kor-travel-weather에서 온다. 지난 여행 일자는 아침·점심·저녁 구간 요약(최저·최고 기온 등)으로 보인다.
- **(contract)** kor-travel-map 계약을 Map `e0131ec1`로 다시 맞췄다. 주유소 가격 추이를 불러오지 못한 이유가 더 자세히
  구분된다(transport 미지원·요청 거부·수집 기록 없음·시간 초과). 화면 동작은 그대로다.
- **(security)** 모바일 앱 의존성 체인의 `shell-quote`를 1.10.0에서 1.12.0으로 올렸다(루트 `overrides`). critical 권고
  GHSA-pqg4-j6r4-53mv(1.8.4 이상 1.11.0 미만)를 해소한다. 화면·동작 변화는 없다.
- **(security)** 웹 앱의 Next.js를 16.3.3에서 16.4.3으로 올렸다. 이미지 최적화(SVG)·`use cache` 원격 코드 실행
  (GHSA-2464-fhr4-w9xw, GHSA-673q-mjm6-r5xr)과 Server Actions 서비스 거부(GHSA-p3m5-59mp-jv5r) 권고를 해소한다.
  화면·동작 변화는 없다.

- 지도(탐색 지도·여행 상세 지도·모바일 지도)에 **교통 정보 레이어**를 켤 수 있다 — 주유소(유종별 현재가·가격 추이),
  휴게소(휴게소 유가), 고속도로 교통 돌발, 공항. 각 정보에 "n분 전 갱신"이 붙고 오래된 정보는 표시된다. 데이터는
  kor-travel-map을 거쳐 오며, 한 레이어를 불러오지 못해도 지도와 여행 화면은 그대로다. 기능 플래그
  `PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED`(기본 꺼짐)로 켠다. 공유 링크 화면에는 나오지 않는다.

- 배포 때마다 **고정 관리자와 테스트 사용자 계정을 다시 맞출 수 있다**. 운영 호스트의 owner-only
  파일(`PINVI_BOOTSTRAP_FIXED_ACCOUNTS_FILE`)에 둔 값으로 `pinvi-admin-bootstrap`이 두 계정을 생성·복구하고
  비밀번호를 그 값으로 되돌린다. 테스트 사용자는 항상 일반 사용자 권한으로 돌아간다. 로그인은 이제
  이메일 외에 고정 로그인 ID(영문 소문자로 시작하는 3~32자 소문자·숫자)도 받는다(Admin 로그인 화면
  라벨 "이메일 또는 아이디"). 가입·비밀번호 재설정 규칙은 바뀌지 않는다.

- **(fix)** Admin provider sync 화면이 kor-travel-map에 갱신 정책(refresh policy)이 하나라도 등록된 뒤부터
  모든 dataset을 불러오지 못하고 502로 실패하던 문제를 고쳤다. Pinvi가 Map 계약에 있는 정책 식별자
  필드(`provider_dataset_id`)를 받지 않아서였다. 이제 정책이 있는 dataset도 그대로 표시되며, 계약 불일치가
  다시 생기면 어느 필드인지 서버 로그에 남는다.

- 지난 여행 일자의 날씨는 **최근 7일**까지만 볼 수 있다. 날씨 서비스의 보존 기간이 7일로 줄었기
  때문이다. 7일보다 오래된 날짜는 오류 없이 "이 날짜의 날씨 정보가 없습니다."로 표시된다.

- Dagster의 중복 schedule을 줄이고 읽기 전용 작업의 인프라 실패에 한정한 재시도를 적용했다. KASI 수집은 제한된 배치로 처리한다. Admin은 공통 로그인·메뉴·운영 대시보드를 사용하며 장애 중 마지막 정상 상태와 수동 새로고침을 제공한다.

- 지도를 열면 **단말기 위치로 중심점을 잡는다**(웹·앱). 위치 동의와 브라우저/OS 권한이 **이미
  있는 경우에만** 동작하며, 지도에 들어왔다는 이유만으로 권한 프롬프트나 동의 창을 띄우지 않는다.
  동의가 없으면 지금까지처럼 기본 위치(서울)에서 시작하고, "내 위치" 버튼은 그대로 쓸 수 있다.
  현재 위치가 국내 서비스 범위 밖이면 센터링하지 않고 이유를 알린다.
- **(fix)** 위치 동의 저장·조회·철회가 실제로 동작한다. 클라이언트가 서버에 없는 경로
  (`/users/consents`)를 호출해 모든 동의 요청이 404로 실패하고 있었다 — 화면은 동의를 받은 것처럼
  보였지만 서버에는 아무것도 기록되지 않았다. 이제 동의 관리 화면의 기록·철회가 서버에 반영된다.

- Feature request queue 연동의 service token 설정과 HTTP 요청 상관관계 metadata를
  consumer 중립 이름으로 정리했다. `KOR_TRAVEL_MAP_FEATURE_REQUEST_TOKEN`과
  `request_id`를 사용하며 Pinvi 전용 식별자를 더 이상 queue 기능의 설정·변수·전송 metadata에
  사용하지 않는다.

- Admin M04 제안 검토와 M05 참조 조정 증거 dialog가 목록 재렌더 뒤에도 실제로 보이는
  trigger에 keyboard focus를 되돌린다. 모바일 Admin nav의 가로 이동은 유지하면서 dialog를
  열어도 페이지 root가 가로로 넘치지 않게 했고, 중첩 dialog의 scroll lock도 마지막 dialog가
  닫힐 때 원래 상태로 되돌린다.

- Admin의 신규 장소(`new_place`) 제안 승인은 Map의 범용 요청 큐로 immutable 제출한다. 제안 UUID는
  body `request_id`와 `Idempotency-Key`에 같은 값으로 전송되고, Map `pending` receipt 뒤에만 Pinvi
  승인이 완료된다. 이미 같은 identity의 feature가 확인된 `exact_conflict`만 duplicate로 끝난다.
  Map의 확정 거절·일시 장애·계약 오류는 제안/audit를 바꾸지 않아 안전하게 재시도할 수 있다.
  기존 장소의 correction/closure는 기존 Map admin change API를 계속 사용한다. 이 기능은 Map #1029와
  Pinvi draft PR의 paired N150 격리 검증 전까지 completion receipt를 만들지 않는다.
- Admin feature 날씨 탭을 kor-travel-map의 Admin 전용 경로로 전환해 공개되지 않은 feature도 최신
  날씨를 dataset/known-time provenance와 함께 조회할 수 있다. Map Admin 계약에 없는 `asof`는 조용히
  무시하지 않고 422로 알린다.
  상세 화면은 실제 `state_transitions`와 `curations` 개수를 표시하며, Admin OpenAPI 전체 스냅샷을
  고정해 경로·query·응답 필드 drift를 CI에서 탐지한다.
- kor-travel-map service 계약 스냅샷을 Map `f637f3ad`(#1000 stream snapshot materialization)로 재vendor했다.
  사용자에게 보이는 동작 변화는 없다(경로 추가·삭제 없음, snapshot 한도 초과를 설명하는 problem 스키마 6개만
  추가됐다). 계약 핀(provenance revision·sha, 테스트 상수)을 같은 커밋에서 함께 옮겼다.

- 날씨 카드의 시점 조회(`GET /features/{id}/weather?asof=`)가 실제로 그 시점을 조회한다.
  kor-travel-map이 시점 조회를 별도 bitemporal 경로로 옮긴 뒤에도 PinVi는 옛 경로에 `asof`를
  붙여 보냈고, 서버가 모르는 query를 조용히 버려 **어떤 시점을 요청하든 늘 최신 카드**가
  돌아왔다(오류는 나지 않았다). 또한 offset 없이 보낸 시각을 UTC로 해석해 한국 시간 기준으로
  9시간 어긋난 시점의 날씨를 돌려줄 수 있었다 — 이제 offset이 없으면 KST(Asia/Seoul)로 읽고,
  offset을 명시하면 그대로 존중한다. 응답의 `asof`는 요청값의 에코가 아니라 서버가 실제로 고른
  시각이다.
- 카테고리 목록의 `active_only` 필터가 실제로 동작한다. 이 값은 kor-travel-map으로 전달되던 시절
  서버가 모르는 query라 조용히 버려졌고(그리고 삭제되기 전에도 목록을 거르지 않았다) `active_only=true`가
  전체 목록을 돌려주고 있었다. 이제 PinVi가 카테고리의 활성 여부로 직접 거른다. 지금 카탈로그는 전부
  활성이라 응답은 이전과 같고, 앞으로 비활성 카테고리가 생기면 필터가 의미를 갖는다.
- **(breaking)** feature 응답에서 `status` 필드를 제거했다. kor-travel-map이 feature 상태를 3축
  (lifecycle/publication/quality)으로 재편하면서 일반 사용자 표면에서 `status`를 없앴고 대체 필드가
  없다. 한동안은 클라이언트 호환을 위해 **항상 `null`인 키**만 남겨 뒀는데, 그 사이 이 필드로
  분기하던 클라이언트는 이미 아무 정보도 얻지 못했다 — 이제 키까지 사라진다(표시 동작 변화 없음,
  키만 없어짐). 목록/상세/detail-card 응답과 프런트 스키마에서 함께 제거했고, 옛 값이 다시 새어
  나오거나 필드가 되살아나면 red가 되도록 서버·프런트 양쪽에 회귀 게이트를 걸었다.

- kor-travel-map canonical collection import의 2,000 item/10 page 소비자 상한을 검증하고,
  PinVi plan/POI가 collection UUID와 immutable import receipt item proof에 결박되도록 DB 경계를
  강화했다. 배포 가능한 선행 migration은 byte 불변으로 유지하고 새 forward migration에서 완료
  receipt의 source collection·result plan·revision/ETag/hash·response identity·실제 POI set을 exact하게
  대조하며, 직접 terminal INSERT나 완료 뒤 변경을 거부한다.
- PinVi migration과 초기 admin 보장을 `pinvi-admin-bootstrap` one-shot으로 통합했다. API
  startup과 ordinary API/Web/Dagster runtime은 bootstrap password env나 credential mount를 받지 않으며,
  one-shot은 owner-only `0600` JSON credential file만 읽고 성공/실패 출력에서 raw email/password를
  redaction한다.
- Cache-target causal canary의 전체 timeout을 final remote snapshot request와 `Retry-After` 대기까지
  적용해 PostgreSQL writer fence가 운영자 deadline을 넘어 유지되지 않게 했다. `401/403`, `413`, 응답
  계약 오류는 일시 장애로 재시도하지 않고 즉시 typed terminal failure로 분류한다.
- Cache-target generation 7 전환에 strict `preflight`/`finalize` 경계를 추가했다. final writer fence 뒤에는
  Map HTTP를 다시 호출하지 않고 stopped-Map DB typed evidence와 fresh Pin DB provenance를 한 transaction에서
  대조하며, canonical request/Map/fence/evidence digest를 append-only audit 한 행에 결박한다.
- Cache-target source가 삭제된 뒤 다시 활성화될 때 tombstone target의 historical ETag를 재사용하지
  않는다. DELETE completion은 active target identity를 비워 다음 PUT이 `If-None-Match: *`로 새
  target을 생성하게 하며, stale `If-Match` 412로 전파가 중단되던 문제를 수정했다. HTTP 성공 뒤
  local completion 전에 event가 도착하는 crash 경계에서는 strict `state_applied` receipt가
  `source_event_id`의 command를 causal success로 종결하고 active identity를 복원한다. restore epoch
  전환 뒤 도착한 구 epoch HTTP 성공/실패는 command를 terminal `superseded`로 닫고 새 head나 consumer
  readiness를 오염시키지 않는다. Map generation 4 계약을 exact pin해 PUT/DELETE receipt의 target
  UUID·strong ETag·positive target sequence는 필수로, GET tombstone projection만 nullable로 검증한다. If-Match PUT/DELETE
  receipt는 요청 precondition의 target UUID와도 exact하게 같아야 성공으로 수용한다.
- 여행 상세의 kor-travel-map batch 조회가 실패하거나 불완전한 응답을 받았을 때 저장된 장소를
  사용할 수 없는 장소로 잘못 표시하지 않는다. 명시적인 `missing`은 “장소 정보 사용 불가”,
  transport/계약 실패는 저장본을 유지한 “최신 상태 확인 실패”로 구분한다. `@`를 포함한
  `feature_id`도 포맷을 해석하지 않는 불투명 문자열로 그대로 조회하며, 응답 ID가 다르거나 표시
  필드가 잘못된 detail은 캐시에 넣지 않는다.
- kor-travel-map public API key를 URL `key` query에 노출하지 않고
  `X-Kor-Travel-Map-Api-Key` header로만 전송한다. service token이 설정된 호출은 기존처럼 우선하며
  public API key를 함께 보내지 않는다. `POST /v1/features/batch`는 service token 전용으로 유지하고,
  API container에는 map API base/service token/public key 설정을 명시적으로 전달한다.
- Admin 무결성·일관성·system/API log 조회가 kor-travel-map frontend/service 자격을 보내지 않고
  전용 `ops:read` principal만 사용한다. 현재 소비하지 않는 ops metrics/deep-health route는 runtime
  client에 추가하지 않으며 exact 관측 route registry로 drift를 차단한다.
- kor-travel-map Admin feature 수정·삭제 전에 전용 revision endpoint의 strong ETag를 읽어 exact
  `If-Match`로 전달한다. 그 사이 데이터가 바뀐 412는 `PRECONDITION_FAILED`로 보존해 최신 상태를
  다시 확인하도록 하며 stale 변경을 자동 재시도하거나 덮어쓰지 않는다.
- kor-travel-map에서 제거된 해수욕장 `include_quality`·`include_forecast` no-op query를
  PinVi 공개 route와 Python/TypeScript client에서도 제거했다. vendored OpenAPI와 계약 게이트가
  공개 해수욕장 query shape까지 대조해 같은 소비자 drift가 재발하지 않게 한다.
- PinVi API 운영 Docker image를 clean source commit과 결박했다. production build는 exact 40자리
  소문자 commit의 canonical `git archive` context만 허용하고, build/deploy preflight가 Git `HEAD`,
  build arg, `org.opencontainers.image.revision` label과 실제 container image ID 불일치를 거부한다.
  운영 node mutation은 명시적 staging/production에서만 허용하고, 불일치한 API/Web container는
  자동 제거한다.
- Admin의 kor-travel-map provider/ETL 연동을 canonical dataset·pipeline API로 전환했다.
  삭제된 legacy ops 경로와 frontend BFF 자격 공유를 제거하고, read/cancel scope가 분리된
  server-to-server principal로 상태 조회와 계층 취소를 수행한다.
- Canonical ops 응답을 fail-closed로 검증하고 import root와 projected job 표현을 분리했다.
  Provider 표는 rate-limit 재호출 시각과 Dagster 다음 예약을 구분하며, 0~100 정수 진행률과
  cancellation overlay를 그대로 표시한다. ETL 요약은 endpoint별 가용성, operation 집계,
  Dagster 오류를 보존하고 지원되지 않는 집계는 `0` 대신 미가용으로 표시한다.
- 운영 map base URL을 loopback/docker host의 `:12701` root로 제한하고
  `PINVI_ENVIRONMENT`를 다섯 canonical 값으로 고정했다. 비운영도 ops token을 하나라도 설정하면
  read/cancel 쌍의 길이·Unicode whitespace·분리 조건을 동일하게 검증한다.
- 취소 409/502/503의 status/code/details/`Retry-After`를 보존하고 import job 상세 reconciliation
  GET을 추가했다. UI는 canonical 상세 확인 전 재시도를 잠그며, provider schedule 출처 장애와
  오류를 degraded 배너로 표시한다. 단 400/401/403/422/429와 정확한
  `404 PIPELINE_EXECUTION_NOT_FOUND`처럼 결과가 확정된 요청 거절은 polling과 잠금을 해제하고 사유
  입력을 보존한다. 그 밖의 404는 미확정 상태로 reconciliation하며, 사유 입력은 backend와 같은 500자
  제한과 카운터를 제공한다.
- Admin 좌측 메뉴에서 선택된 항목의 아이콘/글자 세로 정렬이 깨지지 않게 정렬 클래스를 보정했다.
- 여행 상세/공유 화면 날짜 UI가 KASI 공휴일 데이터를 받아 공휴일 이름을 함께 표시한다.
- 날짜가 있는 여행 생성 시 기간 전체의 일자 레이어를 자동 생성한다. 여행 상세에서 일자를 다시 추가할
  때는 삭제로 비어 있는 가장 빠른 일자를 먼저 채우고, 일자 설정 팝업에서 날짜를 수정할 수 있다.
- 여행 상세 지도에서 현재 viewport의 `kor-travel-map` feature를 함께 표시한다. 이미 여행에 담긴
  feature는 중복 표시하지 않고, feature marker 팝업에서 선택 일자에 추가할 수 있다. feature가 없는
  지도 지점은 PC 우클릭 또는 모바일 long-touch로 POI 생성 다이얼로그를 열고, `/geo/reverse` 주소를
  보여준 뒤 `feature_snapshot.address_label/address/region`에 저장한다.
- 여행 상세 Day Plan의 POI별 단건 날씨 요청을 제거하고, 같은 여행 날짜의 feature를 최대
  200개씩 `kor-travel-map` bitemporal weather batch로 조회한다. 공개 parent지만 날씨가 없는
  상태, 종료된 parent, transport 실패를 각각 다른 안내로 표시하며 같은 Trip view 안에서는
  단일 `known_at` snapshot을 사용한다. 날짜별 batch fanout과 31일 표시 상한도 제거해
  장기 여행의 모든 일자를 하나의 크기 제한된 다중 날짜 요청으로 조회하며, 응답 일부가
  잘못된 경우에는 부분 날씨를 섞지 않고 전체를 일시 사용 불가로 표시한다.
  같은 일자·기상 격자의 날씨 카드는 `weather_cards`에 한 번만 두고 feature별 상태가
  `card_key`로 참조해 장기 여행 응답의 중복 metric payload를 줄인다.
  화면에서는 중복된 레이어/일정 문구와 빈 장소 안내 문구를 제거하고, 일자 이름 변경은 별도 팝업에서
  처리한다. 모바일 상세 상단의 겹침을 줄이고, 여행 기간이 잘못된 상태에서는 일자를 추가하지 못하게
  검증한다. 모바일 드로워 상단에는 `일자 추가`를 `편집`/복사/삭제 액션 옆으로 올리고, 일자별
  이름 변경·삭제와 파일 업로드는 아이콘 버튼으로 정리했다. 파일 목록은 기본 접힘 상태로 렌더링하며,
  여행 상세 지도 마커는 크기를 줄인 상태에서도 maki 아이콘이 보이도록 렌더링한다.
- 여행 상세 Day Plan에서 날짜가 없는 여행도 패널 내부 `일자 추가` 버튼으로 새 일자를 만들 수 있다.
  Day Plan 안에서 날짜별/장소별 파일 업로드·목록을 바로 처리하고, 날짜와 맞는 현재 날씨·예보·미세먼지
  정보가 있을 때만 함께 표시한다. 모바일에서는 장소 선택 후 지도 화면으로 돌아오며, Day Plan 카드
  테두리와 여백을 줄였다.
- 여행 목록은 기본적으로 예정 여행만 날짜 오름차순으로 보여주고, 같은 날짜는 여행명 오름차순으로
  정렬한다. 지난 여행은 별도 탭에서 관리한다.
- 파일 업로드/다운로드 URL이 RustFS의 `127.0.0.1` 주소를 직접 노출하지 않고 API 프록시
  `/storage/uploads/*`, `/storage/downloads/*`를 사용한다. Reverse proxy의
  `X-Forwarded-Proto`도 반영해 HTTPS 화면에서 mixed content 업로드 차단이 나지 않게 했다.
  Samsung Internet처럼 파일 MIME이 비어 들어오는 브라우저는 확장자로 MIME을 보정하고, 허용되지
  않는 파일 형식은 한국어 문장 메시지로 안내한다.
- 여행 지도 화면의 모바일 레이아웃을 지도 우선으로 조정했다. 여행 상세 왼쪽 패널은 접을 수 있고,
  모바일에서는 기본 숨김 상태로 지도 영역을 넓게 보여준다.
- `/trips`를 지도 중심 대시보드로 재구성했다. 전체 여행의 POI를 지도에 모아 표시하고,
  초안 여행 저장 버튼/상태 문구를 명확히 했다.
- API envelope `meta.total/page/version`의 `null` 응답을 허용해 `/trips` 목록 로딩의 response shape
  mismatch를 수정했다.
- 여행 기간이 있는 여행은 기간보다 많은 일자를 추가할 수 없게 API와 Web UI에서 제한한다.
- `NEXT_PUBLIC_VWORLD_API_KEY`가 Pinvi web Docker build/runtime에 전달되도록 compose/Dockerfile
  설정과 운영 runbook을 보강했다.

## v0.2.0 — 실시간 + ETL + 운영 가시화

릴리즈 상태: 완료. Git tag와 GitHub Release는 2026-06-30에 생성했다.

> `v0.1.0` 이후 main에 반영된 Sprint 5 / `v0.2.0` 변경 사항이다.
> app-owned ETL 추가 job과 Loki/request timeline 범위는 Sprint 5 구현에서 정리됐고,
> 2026-06-28 T-259에서 N150 smoke, backup snapshot, 최신 main API/Web evidence, N150
> Playwright Docker runner smoke, Admin live 200/2000 gate, restore staging drill은 통과했다.
> 2026-06-30 보정된 Admin live full catalog도 N150 우선 + Windows fallback으로 통과했다.
> `v0.2.0` release gate는 T-259에서 닫았다.

### 주요 기능

- Trip 상세 화면이 `WS /ws/trips/{trip_id}`에 연결된다. 공용 `TripRealtimeClient`가
  heartbeat/pong/reconnect를 처리하고, 여행 상세는 presence summary와 domain event debounce reload를
  제공한다.
- Trip WebSocket client가 close code를 분류한다. `4401`은 `/auth/refresh` 후 재연결하고,
  `4403`은 권한 상실 안내와 여행 목록 CTA를 표시하며, `4408`/`4429`는 backoff 안내를 표시한다.
  POI/day/trip/comment domain event별 TanStack Query invalidation key도 정의했다.
- Trip/POI 편집 중 optimistic lock 409가 발생하면 최신 서버 값을 다시 불러와 충돌 다이얼로그를
  표시한다. 사용자는 필드별로 서버 값/내 값을 고르거나 내 값을 전체 덮어쓰기 할 수 있다.
- 사용자 Trip 지도, 탐색 지도, Admin Trip POI preview가 공용 marker resolver를 사용한다.
  marker 색/아이콘은 custom/resolved/upstream/snapshot/category/kind/fallback 순서로 계산하고,
  selected/broken/cluster 상태 metadata를 mock/live e2e에서 확인한다.
- Admin sidebar를 Pinvi 운영 / 지도 데이터 / 시스템 운영 그룹으로 재정렬하고,
  `/admin/system/summary` 기반 대시보드 상태 보드를 추가했다. Pinvi API, DB, Web,
  Dagster, `kor-travel-map` API, RustFS 상태를 raw URL/secret 없이 표시한다.
- Admin `/admin/features`를 `kor-travel-map` Admin API read-only proxy에 연결했다. feature
  목록 검색/필터, cursor pagination, sort/order, provider/category/issue 필터와
  상세 inspector(sources/issues/overrides/versions/change requests/files)를 제공한다.
- Admin feature detail에 `/admin/features/{id}/sources`, `/overrides`, `/weather-values` deep link
  tab을 추가했다. source link, override history, weather metric timeline을 read-only로 확인하며,
  Pinvi-owned override mutation은 제공하지 않는다.
- Admin `/admin/features/change-requests`를 `kor-travel-map` feature change request 큐에 연결했다.
  상태/액션/검색 필터, payload 상세, approve/reject reason 입력, audit 기록, 실패 rollback을 제공하며,
  기존 사용자 feature 제안 검토 화면에서 upstream 변경 요청 큐로 이어진다.
- Admin `/admin/etl`과 `/admin/provider-sync`를 실제 운영 조회 화면으로 교체했다. Pinvi Dagster
  asset/job/schedule registry와 `kor-travel-map` Dagster/metrics/provider/import job 상태를
  조회하고, provider/dataset key와 import job status 필터를 제공한다.
- Admin `/admin/provider-sync`에서 실행 중/대기 중인 upstream import job을 취소할 수 있다.
  취소는 `admin` 전용, 운영 사유 필수, Pinvi 감사 로그 기록 후 `kor-travel-map` cancel 계약으로
  relay한다. provider run-now/pause/resume은 upstream provider mutation 계약 전까지 제공하지 않는다.
- Admin `/admin/dedup-review`, `/admin/integrity`, `/admin/debug/logs`를 실제 운영 조회 화면으로
  교체했다. `kor-travel-map` dedup 후보, consistency issue/report, sanitized system/API logs를
  검색/상태/severity/level 필터와 table/detail 패널로 확인할 수 있다.
- Admin `/admin/integrity`가 Pinvi app-owned integrity source를 함께 표시한다.
  `app.data_integrity_violations` persisted row와 broken POI feature link, marker color drift,
  curated import source drift, soft-delete target attachment 같은 known app issue를
  `source="pinvi_app"`로 구분하고, kor-travel-map consistency issue와 같은 table에서 filter한다.
- Admin `/admin/integrity`의 issue pagination을 보강했다. `source=all`은 Pinvi app issue가 page를
  채워도 upstream `kor-travel-map` issue 조회 공간을 예약하는 opaque composite cursor를 사용하고,
  Pinvi app issue producer/upsert helper는 active partial unique index로 중복 persisted row를 막는다.
  Web action modal은 Escape, backdrop click, 초기 focus, Tab focus trap을 지원한다.
- Admin `/admin/dedup-review`에서 pending dedup 후보를 직접 판정할 수 있다. 병합 master feature와
  운영 사유를 입력하면 `kor-travel-map` verdict API로 relay하고 Pinvi 감사 로그를 남긴다.
- Admin `/admin/category-mapping`을 `kor-travel-map` category catalog와 Pinvi-local override 화면으로
  교체했다. 16색 마커 팔레트 fallback, unmapped count, icon drift, feature count를 확인하고,
  표시명/마커 색/아이콘 override를 감사 로그와 함께 저장·rollback할 수 있다.
- Admin `/admin/notice-plans` 작성기를 추가했다. 추천 여행 plan 목록/필터, 생성, 편집, 삭제,
  POI 생성/수정/삭제/reorder, plan/POI 첨부 업로드를 운영자가 처리할 수 있고, Admin API는
  `If-Match` version conflict와 `admin_audit_log` 기록을 제공한다.
- Admin ETL/Retention summary에서 `admin_audit_log` PII 후보를 PII 삭제 후보와 분리한
  `audit_retention`으로 노출한다. `location_access_log` 후보는 location archive summary가 단독
  소유하며, ETL 원시 SQL은 PostgreSQL compile smoke와 Alembic schema 실행 smoke로 검증한다.
- API 응답에 기본 보안 헤더(`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`,
  `X-Frame-Options`, API CSP)를 적용하고, T-270 성능/보안 gate 스크립트
  `tests/load/api_p95_latency.py`, `tests/security/csp_cors_rate_limit.py`를 추가했다.
- Admin `/admin/incidents`를 추가했다. `app.security_incidents`는
  `detected` → `triage` → `notification_decision` → `reported` → `closed` workflow로 확장됐고,
  CPO 30분 review due, KISA/PIPC 72시간 신고 due, CPO Telegram outbox, 정보주체 통지 email outbox,
  notification payload hash, 접수번호, audit 기록을 제공한다.
- Admin `/admin/rbac`를 추가했다. role별 permission matrix를 확인할 수 있고, 사용자 상세의
  역할 관리 섹션에서 `admin` / `operator` / `cpo` role을 부여하거나 회수할 수 있다. role 변경은
  `admin` 전용, 운영 사유 필수, `admin_audit_log` 기록 대상이며 자기 admin 회수와 마지막 admin
  회수를 차단한다.
- Admin 사용자 상세에 lifecycle 패널을 추가했다. 운영자는 세션 목록(IP hash만 노출), 세션 강제
  로그아웃, 인증 메일 재발송, 강제 비밀번호 reset, disable/reactivate, 삭제 대기, 즉시 익명화를
  사유와 감사 로그와 함께 처리할 수 있다. 사용자 `DELETE /users/me`는 `pending_delete`로 전환하고
  세션과 쿠키를 무효화한다.
- Admin `/admin/abuse`를 추가했다. ADR-038 rate-limit bucket, 429 bucket count, fail-closed
  store 상태, auth/share/storage suspicious bucket을 조회하고, TTL 기반 `blocked` / `allowed`
  override를 생성·rollback할 수 있다. 원문 IP/email/share token은 저장하지 않고 hash label만
  남기며 override mutation은 `admin_audit_log`에 기록된다.
- Sprint 6 보안 threat model / penetration 1차 점검을 기록하고 credential context 분리, 공유 token
  수명주기, storage admin-only presign, incident RBAC 경계 회귀 테스트를 추가했다.
- `v1.0.0` 출시 범위를 Web/API/Admin 운영 출시로 고정하고, 활성 Expo 모바일 앱(`apps/mobile`)은
  Sprint M-1 또는 별도 모바일 release train의 gate로 분리했다. EAS build, 실기기 smoke,
  store 제출, mobile live e2e는 `v1.0.0` release blocker가 아니다.
- Admin `/admin/emails`에 Resend deliverability 상태판을 추가했다. API key configured/console mode,
  FROM domain/domain status, webhook signature/최근 event, queue health, active suppression,
  `users.email_status` count를 raw secret 없이 표시한다. Resend 발송은 REST client로 전환되어
  `api_call_log.provider='resend'`를 남기며, hard bounce/complaint/provider suppression은
  `email_suppressions`와 발송 전 차단 정책에 반영된다.
- Admin `/admin/seed`, `/admin/reset`을 dev/staging 전용 dry-run 화면으로 교체했다. production에서는
  route가 숨겨지고, dry-run은 확인 문구와 운영 사유를 요구하며 감사 로그를 남긴다.
- Admin backup snapshot trigger를 보강했다. backup script는 disk guard와 sha256 검증을 수행하고,
  restore script는 sidecar checksum을 restore 전 검증하며, Admin API/audit은 host 절대경로를
  `backup://<filename>`으로 mask하고 snapshot 실패 audit을 남긴다. host `pg_dump`가 없으면
  Docker fallback으로 같은 custom-format dump를 만들 수 있고, API image에는 backup script와
  Postgres client를 포함한다.
- Restore staging drill 스크립트를 추가했다. staging DB URL 없이는 복구를 시작하지 않고,
  checksum, `pg_restore --list`, DB health row count, admin audit chain link, rollback rehearsal
  evidence를 PII/host path 없이 출력한다. 신규 backup sidecar는 basename 기준으로 생성하고,
  restore는 checksum 값을 실제 dump hash와 비교해 staging 경로로 이동한 snapshot도 검증할 수
  있다.
- N150 Playwright 검증용 Docker runner를 추가했다. `scripts/n150-playwright-runner.sh`는
  lockfile의 Playwright 버전에 맞는 공식 image를 사용하고, N150 host에 Chromium system dependency를
  직접 설치하지 않아도 live/mock e2e를 실행할 수 있게 한다.
- Admin `/admin/backup` snapshot 목록에 검색/status filter와 visible count를 추가했다.
  production 기본 restore 버튼은 `NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED=1` 없이
  비활성화되며, backup read-only live e2e와 staging mutating snapshot e2e를 분리했다.
- Admin `/admin/backup` restore dialog는 schema-swap 전에 snapshot 파일명 직접 입력과 확인 체크를
  요구하고, Escape/backdrop/focus trap을 지원하며, 실행 중에는 닫기 동작을 잠근다. Restore 요청 중
  pending phase를 표시하고 완료 후 API가 반환한 schema-swap phase/result를 보여준다.
- Admin live e2e matrix를 v0.2.0 release gate용으로 확장했다. catalog는 최신 main 기준
  6,363건으로 drift를
  감지하고, request timeline, feature detail subpages, backup read-only guard, ETL app-owned
  rows, Grafana dashboard selector/WebSocket dashboard, raw secret pattern 미노출을 확인한다.
- Admin `/admin` 대시보드에 운영 현황 그래프와 부하/용량 요약을 추가했다. API 호출/실패,
  가입/여행 생성 24시간 막대 그래프, load average, 디스크 사용률, 첨부 저장소 사용량/한도를
  raw 운영 경로/도메인/secret 없이 표시한다.
- Admin `/admin/system` 화면을 추가했다. 의존 API health와 Docker collector 상태,
  container name/image/state/health/compose service를 표시하며, Docker socket이 없거나 권한이
  없으면 실패 대신 `unknown`/`down` 상태로 강등한다.
- Admin 좌측 메뉴는 기본 expanded 상태에서 아이콘+라벨을 표시하고, 필요할 때 compact
  icon-only 상태로 접을 수 있다. 현재 route active state를 정확히 표시하며, Trip 상세 화면은
  여행계획명을 제목으로 표시하고, owner/동반자/POI 추가자 사용자 링크,
  미가입 초대자 상태, 날짜/POI listing, 지도 preview가 포함된 POI 상세 dialog를 제공한다.
- Admin 여행 목록에서 owner 검색/선택 기반으로 여행계획을 직접 생성할 수 있다. 생성 사유는
  `trip.create` 감사 로그에 남고, 생성 후 바로 해당 여행 상세 화면으로 이동한다.
- Admin POI 목록에서 여행계획을 검색/선택해 POI를 직접 생성할 수 있다. 이름/좌표/주소는
  snapshot으로 저장되고, 생성 사유는 `poi.create` 감사 로그에 남는다.
- 사용자와 Admin이 여행계획/날짜/POI 첨부 파일을 모아 보고 다운로드/삭제할 수 있는 파일함을
  추가했다. Admin은 전역 파일 용량 정책과 사용자별 quota override를 관리할 수 있고,
  변경/삭제 사유는 감사 로그에 남는다.
- Admin 여행/POI 상세에서 여행계획, 날짜, POI를 복사·이동·삭제할 수 있는 운영 작업을
  추가했다. 작업 전 영향도와 orphan 불가 사유를 확인하고, 대상 여행/day와 하위 항목
  move/delete 정책을 선택하며, 실행 사유와 결과는 감사 로그에 남는다.
- 이메일 인증이 안 된 계정으로 로그인하면 가입 인증(재인증) 메일을 자동으로 다시 보내고, 로그인
  화면에서 "인증 메일 다시 보내기" 버튼으로도 재발송할 수 있다. `POST /auth/verify-email/resend`
  (계정 enumeration 차단) 추가 + 로그인 `EMAIL_NOT_VERIFIED` 응답에 `verification_email_dispatched`
  플래그를 노출한다. 같은 사용자 반복 발송은 cooldown(`pinvi_email_verification_resend_cooldown_seconds`,
  기본 60초)으로 제한한다.

### 운영/보안

- Trip WebSocket backend가 close code 구조화 로그와 Prometheus gauge/counter를 내보낸다.
  connection accept/reject, close reason, client message, broadcast, send timeout/error를 bounded
  label로 기록하고, process-local broker 운영 전제(`PINVI_API_WORKERS=1`)의 감시 표면을 보강했다.
- Pinvi app-owned Dagster job 표준(ADR-050)을 추가했다. 신규 `apps/etl` job은 `app` schema
  소유 범위, retry/backoff, idempotency, bounded metadata, failure notification, destructive dry-run
  gate를 따른다.
- `pinvi_email_outbox` Dagster asset/job을 추가했다. 15분마다 `app.email_queue`의
  pending/backoff/stuck/failed 상태와 template별 실패율을 PII 없이 집계하고, Admin `/admin/etl`
  요약에 노출한다.
- `pinvi_pii_retention` Dagster asset/job을 추가했다. 매일 삭제 계정 PII, 만료 token/session,
  OAuth transient row, location/admin audit PII 보존 기간 만료 후보를 dry-run으로 집계하고,
  Admin `/admin/etl` 요약에 cutoff와 bounded count만 노출한다.
- `pinvi_location_log_archive` Dagster asset/job을 추가했다. 매일 위치 접근 로그 archive 후보,
  hash-chain bridge 상태, pending outbox blocker를 dry-run으로 집계하고, Admin `/admin/etl`
  요약에 raw 좌표·사용자 식별자 없이 노출한다.
- Admin `/admin/retention` 실행 콘솔을 추가했다. 기본 비활성 kill-switch와 confirm phrase,
  pending outbox/hash-chain precheck 뒤에서 삭제 계정 PII anonymize, 만료 token/session/OAuth
  transient row 삭제, 위치 로그 archive/delete를 실행하고 `app.retention_runs`와 `admin_audit_log`에
  bounded evidence를 남긴다.
- DSR 권리행사 접수/처리 workflow를 추가했다. 사용자는 `/settings/dsr`와
  `/users/me/dsr-requests`에서 열람/정정/삭제/처리정지 요청을 접수·조회·철회할 수 있고,
  CPO는 `/admin/dsr`에서 본인 확인, 처리 시작, 완료/거절 통지를 수행한다. `app.dsr_requests`는
  10일 due, hash/masked 이메일, result notice hash, export manifest, partial response, audit evidence를
  저장한다.
- 콘텐츠 신고/게시중단 workflow를 추가했다. 사용자는 `/settings/moderation`과
  `/users/me/content-reports`에서 여행/댓글/첨부/공유 링크 신고와 이의제기를 접수·조회할 수 있고,
  운영자는 `/admin/moderation`에서 검토, 숨김, 게시중단, 복원, 반려 조치를 수행한다.
  `app.content_reports`와 `app.content_moderation_actions`는 target snapshot, evidence, appeal,
  action history를 저장하고 hide/takedown/restore 조치는 대상 row 상태에 반영된다.
- Admin Grafana embed의 prod public URL을 `NEXT_PUBLIC_GRAFANA_URL` /
  `NEXT_PUBLIC_GRAFANA_DASHBOARD_PATH` build env로 주입하도록 정리했다. Web Docker build/runtime,
  app compose build args, Grafana `GF_SERVER_ROOT_URL`, runbook/env template이 같은 placeholder
  기준을 쓰며 실제 운영 도메인은 gitignore된 env에만 둔다.
- Admin `/admin/grafana`에 Grafana health probe와 `ok`/`degraded` 상태 표시, dashboard selector를
  추가했다. Grafana provisioning은 API p95/error, DB pool, WebSocket, ETL/backup 4종 dashboard와
  기존 Overview를 제공한다.
- Prometheus observability profile에 blackbox exporter를 추가해 Web/Dagster HTTP health를
  scrape target으로 확인한다. API `/metrics`는 SQLAlchemy DB pool gauge를 함께 노출한다.
- production httpx client의 `api_call_log` provider tag를 `kor_travel_map`,
  `kor_travel_map_admin`, `kor_travel_geo`, `telegram`, `google_oauth`로 고정하고, endpoint 저장 전
  query secret과 Telegram bot token path를 mask한다.
- 추적 env 예시의 bootstrap admin 비밀번호 기본값을 비우고, bootstrap admin placeholder
  이메일을 `example.com` 도메인으로 정렬했다. 실제 임시 credential은 gitignore env에만 둔다.

### 외부 계약 동기화 (ADR-049)

- `kor-travel-map` 큐레이션 import를 admin `detail-snapshot` 계약으로 이관했다(공개
  `pinvi-copy` 표면 폐지 + snapshot `plan`→`content` 개명 대응, admin 서비스 토큰 필요).
- `kor-travel-geo` `/regions/within-radius`를 v2 `radius_km`+`levels[]` 요청과 level별 그룹
  응답(`sido`/`sigungu`/`emd`, `relation` = contains|overlaps) 계약에 맞췄다(`legal_dong`→`emd`).

## v0.1.0 — 지도 + 여행 + Admin 기본 기능

릴리즈 상태: 완료. Git tag와 GitHub Release는 2026-06-13에
`2f8da02345581fd3065e9d818352bc187f65b3a9` 기준으로 생성됐다.

### 주요 기능

- Next.js 사용자 앱에서 여행 생성, 일정/POI 관리, 공유 링크, 댓글, 동반자 관리 흐름을 제공한다.
- `vworld-map-web` 기반 지도 화면을 실제 kor-travel-map feature read API와 연결했다.
- Web 지도 의존성을 `maplibre-vworld` / `maplibre-vworld-js`에서
  `maplibre-vworld-react`의 `vworld-map-web` + `vworld-map-core` vendored tarball로 교체했다.
- 지도 viewport feature 로딩, 검색, 내 위치, 우클릭 메뉴, POI 편집/정렬 UI를 추가했다.
- 지도 marker는 kor-travel-map의 `marker_icon`/`marker_color` maki 표현을 유지하되,
  `weather` feature는 `vworld-map-web`의 `WeatherMarker`로 표시한다. 낮은 줌 viewport
  조회는 bbox 키를 더 거칠게 묶고 짧은 클라이언트 캐시를 사용해 pan/zoom refetch churn을 줄였다.
- Admin 콘솔에 사용자, 여행, POI, feature request, 백업, RustFS, MCP token, Grafana 화면을 연결했다.
- FastAPI 백엔드가 `kor-travel-map` OpenAPI HTTP 계약으로 feature read/batch/search/public view를 호출한다.
- `kor-travel-map` curated feature copy snapshot을 Pinvi `curated_trip_plans`로 import할 수 있다.
- Google OAuth, 이메일 인증/비밀번호 재설정, refresh session rotation, 약관 동의를 구현했다.
- RustFS presigned upload/download와 Trip/POI/curated plan 첨부 도메인을 추가했다.
- Telegram target/outbox 기반 알림 channel과 trip-target linking을 추가했다.
- Prometheus `/metrics`, Prometheus/cAdvisor/Grafana compose profile, 기본 Grafana dashboard를 추가했다.
- Pinvi favicon, Apple touch icon, PWA app icon, web manifest를 추가했다.
- StyleSeed 기반 UI 운영 규칙을 문서화하고, 홈/피드백 상태/모바일 공용 UI에
  semantic token, 44px touch target, motion/focus 기준을 반영했다.
- Expo 모바일 스캐폴드의 런타임 기준을 Expo Dev Client + EAS Build로 고정하고,
  Expo Go 미사용 / React Native New Architecture / Android minSdk 24 / VWorld 서버 발급
  키 구조를 문서화했다.

### 운영/보안

- CI/CD gate를 복원하고 API/Web/ETL lint, typecheck, test workflow를 정렬했다.
- 운영 도메인을 공개 repo에 노출하지 않고 gitignore된 `infra/.env.prod`로만 주입하도록
  정리했다(ADR-047). `docker-compose.app.yml`을 환경변수 override 가능하게 parameterize하고,
  Dagster webserver를 12802로 고정(`apps/etl/Dockerfile` 신설)했다.
- Admin UI에서 Next 기본 전역 오류 화면(`This page couldn’t load`)으로 떨어질 수 있던 공백을
  보강했다(kor-travel-geo T-278 이식). App Router error/global-error boundary가 chunk/RSC/
  network 계열 오류를 같은 경로에서 1회 hard reload로 복구하고, admin 좌측 메뉴는
  document navigation으로 이동해 `_rsc` client routing 실패를 예방한다. 브라우저 storage가
  막힌 환경에서도 복구 UI가 다시 깨지지 않도록 storage 접근을 방어했다.
- 지도 viewport feature 검색과 검색창이 빠른 pan/재검색에서 직전 요청을 취소하도록
  AbortSignal 전파를 추가했다(kor-travel-concierge #111 유사 패턴 예방). `@pinvi/api-client`
  feature endpoint가 `signal`을 받아 upstream fetch까지 전달해, superseded 검색이 백엔드에
  쌓이거나 커넥션을 낭비하지 않는다.
- `kor-travel-geo` 신규 v2 공개 API key 계약에 맞춰 Pinvi geocoding 호출이 서버
  `PINVI_VWORLD_API_KEY`를 `key` query로 전달한다. 별도 geo key는 두지 않고,
  공개 API key hash 저장/검증은 `kor-travel-geo`가 소유한다(ADR-048).
- `kor-travel-map` 최신 public/admin API 계약에 맞춰 public REST `key` query fallback,
  admin proxy secret/actor 헤더, curated feature `tripmate-copy` snapshot 경로를 반영했다.
- Web Docker image build가 vendored `vworld-map-web`/`vworld-map-core` tarball과
  `@pinvi/domain` workspace를 install/build stage에서 사용할 수 있도록 package/Dockerfile
  설정을 보강했다.
- Web Docker healthcheck가 운영 고정 포트 `12805`에서 실행되는 컨테이너도 정상으로
  판정하도록 포트 후보를 확장했다.
- N150/live 대상 Admin Playwright E2E matrix를 추가했다. 기존 mock e2e와 분리된
  `test:e2e:admin-live` suite가 Admin UI 기준 live 케이스 3233개를 생성하며,
  실제 실행은 명시적 환경변수와 live admin credential이 있을 때만 수행한다. N150 live
  authenticated run은 2001개 matrix 제한 기준 2004개 테스트 통과로 검증했다.
- Admin audit hash chain, 위치 감사 outbox, geofence fallback, Resend webhook signature 검증을 보강했다.
- 가입 인증/비밀번호 재설정/초대 이메일 queue를 FastAPI lifespan worker가 자동 drain하도록
  연결해, 별도 수동 worker 없이도 Resend 발송이 진행되게 했다.
- `PINVI_BOOTSTRAP_ADMIN_PASSWORD`가 설정된 환경에서 API startup이 bootstrap admin을
  생성/복구하도록 연결하고, 운영 compose가 해당 env를 컨테이너에 전달하도록 했다.
- access token 기본 만료 시간을 10분으로 줄이고, Google OAuth는 client id와 secret이 모두
  설정된 경우에만 활성 provider로 표시되도록 했다.
- `PINVI_*` / `pinvi_*` 런타임 계약과 `Pinvi` / `pinvi` 프로젝트 표기로 hard cutover했다.
- 고정 개발 포트를 PostgreSQL `5432`, RustFS `12101`/`12105`, kor-travel-map `12701`,
  API `12801`, Web `12805`, Dagster `12802`, Grafana `12205`, cAdvisor `12301`,
  Prometheus `12401`로 정렬했다.

### 검증 기준

- API 전체 pytest, ruff, mypy.
- ETL pytest, ruff, mypy.
- Web lint, typecheck, Vitest, Playwright e2e.
- Docker compose observability config.
- Docker app smoke와 수동 smoke는 release tag 생성 전 main에서 재확인했다. 이후 post-v0.1.0
  변경은 `Unreleased` 절에 누적한다.

- #667 공통 수정: 삭제 후에도 보존되는 첨부를 쿼터에 반영하며, 기존 파일 복원은 새 업로드로 계산하지 않는다(보존 정책 결정·최종 검증 진행 중).
