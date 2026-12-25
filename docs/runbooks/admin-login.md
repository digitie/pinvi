# 관리자 로그인 Runbook

관리 화면은 관리자 전용 계정으로 연다. 설계와 설정 표는 [admin-login.md](../architecture/admin-login.md)에 있다.

## 1. 로컬에서 준비하기

```bash
cd apps/web
read -rs PASSWORD && printf '%s' "$PASSWORD" | node scripts/admin-login-init.mjs "$HOME/.pinvi/admin/password.sqlite"; unset PASSWORD
```

출력한 해시와 저장소 경로를 `apps/web/.env.local`에 넣고, `PINVI_ADMIN_UI_SESSION_SECRET`과 `PINVI_ADMIN_PROXY_SECRET`에 서로 다른
난수(`openssl rand -hex 32`)를 넣는다. `PINVI_ADMIN_PROXY_SECRET`은 `apps/api/.env`에도 같은 값을 넣는다. 저장소는 Linux 파일 시스템에
둔다. `0600`을 지키지 않는 Windows 마운트에서는 로그인이 막힌다.

## 2. 처음 배포하기

한 단계라도 실패하면 다음으로 가지 않는다. 명령은 Manager의 `docs/ui-password.md`를 따른다.

1. PinVi 항목이 있는 Manager를 설치한다.
2. 첫 계정을 준비한다. 값은 화면과 로그에 남지 않는다.
3. 세션 서명 키, 내부 비밀, 공개 주소를 넣는다. 내부 비밀은 웹과 API가 같은 값을 쓴다. `PINVI_ADMIN_UI_TRUSTED_PROXY_HOPS`는 비워 둔다.
4. Manager에서 PinVi의 저장소를 준비하고 켠다. 켜기 전에는 Manager가 새 웹 이미지의 배포를 거절한다.
5. Manager의 재구축 명령으로 배포한다([deploy.md](deploy.md) §2). migration을 적용하고 API, 웹, ETL 이미지를 함께 바꾼다.
6. API 컨테이너에서 `pinvi-deploy-check`를 부른다. Map 조회가 되면 0으로 끝나고 `admin_login`이 `null`이다. 비밀번호를 쓰지 않는다.
7. 화면에서 확인한다.
   - 첫 화면이 열리고 일반 사용자로 로그인된다.
   - `/admin`이 관리자 로그인으로 가고, 첫 계정으로 로그인된다.
   - 사용자, 추천 여행, 운영 개요, 감사가 열린다. 감사의 "관리자 로그인"에 방금 로그인이 있다.
   - 설정의 계정 목록이 보이고 바꿀 수 있다.

첫 배포에서는 로그인 기록에 접속 주소의 해시가 없는 것이 정상이다. 배포를 확인한 뒤 따로 켠다. 배포하면서 함께 바꾸지 않는다.

1. 웹에 앞단 프록시로만 접속되는지 확인한다. 확인하지 못했으면 비워 둔다.
2. `PINVI_ADMIN_UI_TRUSTED_PROXY_HOPS`에 웹 앞에 있는 프록시의 수를 넣고 Manager로 웹을 다시 만든다.
3. 다시 로그인하고, 그 기록에 접속 주소의 해시가 있는지 읽기 전용으로 확인한다. `f`이면 2의 수를 고친다.

   ```sql
   SELECT ip_hash IS NOT NULL FROM app.admin_auth_events ORDER BY event_id DESC LIMIT 1;
   ```

## 3. 일반 계정의 관리자 권한 빼기

소유자가 2의 7을 확인한 뒤에만 한다. 이전 이미지로 돌아갈 길을 닫는 일이므로 Manager의 `ktdctl ui-password forget-previous pinvi`를 먼저 한다.

```bash
pinvi-admin-roles revoke-legacy --by <관리자 아이디>            # 바꿀 계정 수만 보인다
pinvi-admin-roles revoke-legacy --by <관리자 아이디> --confirm
```

그 계정으로 로그인한 기록이 없으면 거절한다. 로그인 기록은 1년만 보관하므로 1년 넘게 로그인하지 않았으면 먼저 다시 로그인한다. 바뀐 사용자의 로그인은 끝난다. 뺀 권한은 작업 기록에 남는다.

## 4. 되돌리기

- 3을 하기 전: Manager의 `ktdctl pinvi-pair rollback-pinvi`로 API, 웹, ETL을 배포 전의 이미지로 함께 되돌린다([deploy.md](deploy.md) §3).
  웹만 되돌리면 관리 화면이 닫힌다. 관리자는 전처럼 일반 계정으로 들어간다. 새 로그인의 계정 저장소와 설정은 그대로 둔다.
- 3을 한 뒤: 되돌리지 않는다. 3을 하기 전에 Manager의 `ktdctl ui-password forget-previous pinvi`로 되돌리는 길을 먼저 닫는다.

분리 전에 승인하고 아직 실행하지 않은 보존 기한 파기는 새 계정으로 다시 승인해야 한다.

## 5. 비밀번호를 잊었을 때

다른 관리자가 있으면 설정의 계정 화면에서 임시 비밀번호를 만든다. 없으면 Manager의 `ui-password reset pinvi`를 쓴다.

## 6. 관리 화면을 별도 주소로 옮기기

설계는 [admin-login.md](../architecture/admin-login.md) §8에 있다. 두 웹이 계정 저장소를 함께 열지 않도록 **한쪽을 닫은 뒤 다른 쪽을 연다.**
한 단계라도 실패하면 되돌린다.

1. 관리 웹을 아는 Manager와 PinVi를 먼저 배포한다. 설정이 비어 있어 화면은 그대로다.
2. 소유자가 새 도메인, 인증서, 앞단 프록시를 준비한다. VWorld 키가 도메인마다 허용하는 것이면 새 도메인도 등록한다.
3. `PINVI_ADMIN_WEB_ORIGIN`과 `PINVI_ADMIN_UI_PUBLIC_ORIGINS`에 새 주소를 넣고, 운영 화면의 실시간 연결(`KT_OPS_LIVE_ALLOWED_ORIGINS`)도
   새 주소로 바꾼 뒤 API를 다시 만든다.
4. 공개 웹을 `PINVI_WEB_SURFACE=public`으로 다시 만든다. 계정 저장소와 관리자 비밀을 뺀다. 이때부터 다음 단계까지 관리 화면만 닫힌다.
5. 관리 웹을 `PINVI_WEB_SURFACE=admin`으로 띄운다. 계정 저장소를 붙이고 `/api/health`로 상태를 본다.
6. 새 주소에서 로그인, 파일 올리기, 운영 로그의 실시간 연결을 확인한다. 옛 `/admin/users`가 새 주소의 같은 화면으로 간다. 일반 화면과 일반
   로그인도 확인한다.

되돌릴 때는 관리 웹을 먼저 내린다. 그다음 저장소와 비밀을 공개 웹에 돌려주고 3의 주소를 되돌린 뒤 API와 공개 웹(`all`)을 다시 만든다. 이미지와 DB는
그대로다. 이 기능이 없는 이미지로 돌아갈 때도 이것을 먼저 한다. 그 이미지는 `PINVI_WEB_SURFACE`를 읽지 않고 늘 모든 화면을 연다.
