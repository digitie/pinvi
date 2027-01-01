/** 이 탭에서 이어 쓰는 지도 상태. 메모리에만 두며 저장하지 않고, 탭을 새로 열면 초기화된다. */
export const mapSession: {
  /** 처음 자리 잡기는 세션당 1회다(`docs/architecture/user-location.md` §1). */
  autoCenter: { done: true; coord: { lon: number; lat: number } | null } | null;
  /** 마지막으로 보던 지도. 다른 화면에 갔다 오면 그 자리로 연다. */
  camera: { center: [number, number]; zoom: number } | null;
} = { autoCenter: null, camera: null };

/** 로그아웃했다. 다음 사람에게 앞사람이 보던 자리와 위치를 보이지 않는다. */
export function forgetMapSession() {
  mapSession.autoCenter = null;
  mapSession.camera = null;
}
