import { Fragment } from 'react';

/** 운영시간처럼 "~"로 이은 글. 좁으면 시각의 가운데가 아니라 "~" 앞뒤에서 줄을 바꾼다. */
export function TimeText({ children }: { children: string }) {
  return children.split('~').map((part, index) => (
    // 순서가 바뀌지 않는 글 조각이다.
    <Fragment key={index}>
      {index > 0 && (
        <>
          <wbr />~<wbr />
        </>
      )}
      {part}
    </Fragment>
  ));
}
