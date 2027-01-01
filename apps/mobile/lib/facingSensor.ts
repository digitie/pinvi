import * as Location from 'expo-location';

export type Facing = {
  /** 진북 기준 방위. 위치를 몰라 편각을 더하지 못했으면 null. */
  north: number | null;
  /** 자북 기준 방위 */
  magnetic: number;
  /** 0~3. 클수록 정확하다. */
  accuracy: number;
};

/** 휴대폰이 보는 쪽을 듣는다. Android 밖에서는 기기가 주는 나침반 값을 그대로 쓴다. */
export const watchFacing = (read: (facing: Facing) => void): Promise<{ remove: () => void }> =>
  Location.watchHeadingAsync(({ trueHeading, magHeading, accuracy }) =>
    read({ north: trueHeading >= 0 ? trueHeading : null, magnetic: magHeading, accuracy }),
  );
