# 내 차 API

현대자동차 블루링크에 등록한 차의 마지막 값을 읽는다. 연동 규칙과 설정은
[docs/integrations/my-car.md](../integrations/my-car.md)에 있다.

**허용한 계정이 아니거나 설정이 비어 있으면 아래 `/users/me/car*`는 모두 `404 RESOURCE_NOT_FOUND`다.** 연결이 남아 있는
본인의 `DELETE`만 예외다. 응답은 모두 `Cache-Control: no-store`다. 허용한
계정의 `GET /auth/me`와 앱 로그인 응답의 `user`에만 `my_car: true`가 있다. 다른 계정의 응답에는 이 이름이 없다.

| 메서드와 경로                               | 하는 일                                                                     |
| ------------------------------------------- | --------------------------------------------------------------------------- |
| `GET /users/me/car`                         | 연결 상태와 차 목록. 10분 안에 읽은 값은 다시 쓴다.                         |
| `POST /users/me/car/connect`                | `{"return_to": "web" \| "app"}`을 받아 `{"authorize_url"}`을 준다.          |
| `GET /auth/bluelink/callback`               | 현대자동차가 돌려보내는 곳. 로그인 없이 받고 정해 둔 화면으로 303 이동한다. |
| `POST /users/me/car/complete`               | `{"connect"}`로 연결을 마친다. 연결을 시작한 사용자만 한 번 쓸 수 있다.     |
| `POST /users/me/car/refresh`                | 새로 읽는다. 1분에 한 번만 된다.                                            |
| `PATCH /users/me/car/vehicles/{vehicle_id}` | `is_primary: true`, `fuel_type`(null이면 지움)을 바꾼다.                    |
| `DELETE /users/me/car`                      | 연결을 끊고 토큰과 차 정보를 모두 지운다. `{"revoked"}`를 준다.             |

`GET`, `complete`, `refresh`, `PATCH`는 같은 모양을 준다.

```jsonc
{
  "data": {
    "state": "active", // not_connected | active | expired
    "problem": null, // unavailable(마지막 읽기 실패) | refused(로그인 확인 거절) | consent(정보 제공 동의 필요)
    "read_at": "2027-01-02T00:10:00Z", // 차 목록을 마지막으로 받은 시각. null이면 받은 적이 없고 cars는 비어 있다
    "reading": false, // 다른 요청이 새 값을 읽는 중이면 true. 곧 다시 물으면 새 값이 온다
    "cars": [
      {
        "vehicle_id": "…", // PinVi가 만든 번호. 현대자동차의 차 ID가 아니다.
        "name": "내 전기차",
        "kind": "ev", // ev | gas | hybrid | phev | hydrogen | unknown
        "is_primary": true,
        "fuel_type": null, // gasoline | premium_gasoline | diesel | lpg
        "range": { "km": 312, "at": "2027-01-01T23:12:00Z" }, // 값이 없으면 null
        "odometer": { "km": 12480, "at": "…" },
        "battery": { "percent": 74, "at": "…" },
        "charging": { "state": "unplugged", "at": "…" }, // unplugged | plugged | charging
        "warnings": { "low_fuel": false, "tire_pressure": null }, // true 켜짐, false 꺼짐, null 확인 안 됨
        "unread": [], // 마지막 읽기에서 답을 받지 못한 항목: range | odometer | battery | charging
        "not_registered": false, // true면 현대자동차 개발자 콘솔에 등록하지 않은 차라 값을 주지 않았다
      },
    ],
  },
}
```

`warnings`에는 `low_fuel`, `tire_pressure`, `lamp`, `smart_key_battery`, `washer_fluid`, `brake_oil`,
`engine_oil`이 늘 모두 있다. `incomplete`가 true면 마지막 읽기에서 답하지 않은 경고등이 있고, 그 값은 앞에서 읽은 것이다.
`at`은 차가 값을 보낸 시각이고, 모르면 null이다. `unread`에 있는 항목은 값이 있으면 그 전에 읽은 것이고, null이면 읽은 적이
없다. `unread`에 없는데 null이면 현대자동차가 값이 없다고 답한 것이다.

`DELETE`의 `revoked`가 false면 우리 쪽은 모두 지웠지만 현대자동차의 토큰을 지웠는지 확인하지 못한 것이다. `complete`의
답에는 `previous_revoked`가 더 있다. 앞 연결의 토큰에 대한 같은 뜻이고, 앞 연결이 없었으면 true다.

## 연결 순서

1. `connect`가 준 주소를 연다(웹은 같은 창, 앱은 인증용 브라우저).
2. 현대자동차가 `/auth/bluelink/callback`으로 돌려보낸다.
3. 서버가 웹 `/settings/car` 또는 앱 `pinvi://car`로 옮긴다. 성공이면 `?connect=…`, 아니면
   `?connect_error=denied | expired`가 붙는다. 끝났거나 모르는 시도는 까닭을 나누지 않고 모두 `expired`다.
4. 화면이 `complete`를 부른다. 이때 처음으로 토큰을 받는다.

## 오류

| 코드                       | 때                                                                                           |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| `404 RESOURCE_NOT_FOUND`   | 허용하지 않은 계정, 꺼진 기능, 연결하지 않은 채 다시 읽기, 없는 차. 꺼져 있으면 콜백도 404다 |
| `409 CAR_LINK_EXPIRED`     | 연결 시도가 없거나 10분이 지났거나 이미 썼거나 다른 사용자의 것. 그 사이 끊었을 때도 같다    |
| `429 CAR_REFRESH_TOO_SOON` | 1분 안에 다시 읽음. `Retry-After`가 있다.                                                    |
| `502 CAR_LINK_FAILED`      | 연결하는 중에 현대자동차가 답하지 않음                                                       |

읽기 실패는 오류가 아니다. `unavailable`과 `refused`이면 마지막 값을 그대로 준다. `consent`이면 동의하지 않은 차는 값까지 지우고
나머지 차만 준다.
