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
2. 서버 안에서 Map의 관리자 아이디와 비밀번호 해시를 옮긴다. 값은 화면과 로그에 남지 않는다.
3. 세션 서명 키, 내부 비밀, 공개 주소를 넣는다. 내부 비밀은 웹과 API가 같은 값을 쓴다.
4. Manager에서 PinVi의 저장소를 준비하고 켠다. 켜기 전에는 Manager가 새 웹 이미지의 배포를 거절한다.
5. API 이미지(migration 포함)를 바꾸고, 바로 이어서 웹 이미지를 바꾼다. 그 사이에는 관리 화면만 닫힌다.
6. API 컨테이너에서 `pinvi-deploy-check`를 부른다. Map 조회가 되면 0으로 끝나고 `admin_login`이 `null`이다. 비밀번호를 쓰지 않는다.
7. 화면에서 확인한다.
   - 첫 화면이 열리고 일반 사용자로 로그인된다.
   - `/admin`이 관리자 로그인으로 가고, 새 계정으로 로그인된다.
   - 사용자, 추천 여행, 운영 개요, 감사가 열린다. 감사의 "관리자 로그인"에 방금 로그인이 있다.
   - 설정의 계정 목록이 보이고 바꿀 수 있다.

## 3. 일반 계정의 관리자 권한 빼기

소유자가 2의 7을 확인한 뒤에만 한다. 이전 이미지로 돌아갈 길을 닫는 일이다.

```bash
pinvi-admin-roles revoke-legacy --by <관리자 아이디>            # 바꿀 계정 수만 보인다
pinvi-admin-roles revoke-legacy --by <관리자 아이디> --confirm
```

그 계정으로 로그인한 기록이 없으면 거절한다. 바뀐 사용자의 로그인은 끝난다. 뺀 권한은 작업 기록에 남는다.

## 4. 되돌리기

- 3을 하기 전: 이전 API와 웹 이미지로 바꾼다. migration은 되돌리지 않는다. 관리자는 전처럼 일반 계정으로 들어간다.
- 3을 한 뒤: 먼저 `pinvi-admin-roles restore-legacy --by <관리자 아이디> --confirm`으로 권한을 돌려준 뒤 이미지를 바꾼다. Manager에서 이전
  이미지로 되돌리는 것을 막았다면 이 길은 없다.

분리 전에 승인하고 아직 실행하지 않은 보존 기한 파기는 새 계정으로 다시 승인해야 한다.

## 5. 비밀번호를 잊었을 때

다른 관리자가 있으면 설정의 계정 화면에서 임시 비밀번호를 만든다. 없으면 Manager의 `ui-password reset pinvi`를 쓴다.
