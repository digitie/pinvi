/** 북반구에서 본 달 모양(반지름 1). `angle`은 삭 0°, 상현 90°, 보름 180°, 하현 270°다. */
export function MoonDisc({ angle }: { angle: number }) {
  const edge = Math.abs(Math.cos((angle * Math.PI) / 180)).toFixed(3);
  const waxing = angle < 180;
  const crescent = angle < 90 || angle > 270;
  // 밝은 쪽 반원을 내려갔다가 밝고 어두운 경계를 따라 올라온다.
  const inner = crescent === waxing ? 0 : 1;
  return (
    <>
      <circle r="1" fill="#3a4257" />
      <path d={`M0 -1A1 1 0 0 ${waxing ? 1 : 0} 0 1A${edge} 1 0 0 ${inner} 0 -1Z`} fill="#f6efd2" />
    </>
  );
}

export function MoonPicture({ angle, className }: { angle: number; className?: string }) {
  return (
    <svg viewBox="-1.08 -1.08 2.16 2.16" className={className} aria-hidden="true">
      <MoonDisc angle={angle} />
      <circle r="1.03" fill="none" stroke="#8a93ab" strokeWidth="0.05" />
    </svg>
  );
}
