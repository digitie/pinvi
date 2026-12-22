import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { basename } from 'node:path';
import packageJson from '../package.json' with { type: 'json' };

/** 지도 canvas가 있어야 하는 시험이 `test.skip`에 적는 이유. */
const CANVAS_REASON = 'VWorld canvas 검증 환경에서 실행';

/**
 * canvas가 없어 건너뛴 시험이 `test:e2e:map-canvas`의 파일과 `--grep`에 들어 있는지 본다. 빠져 있으면 CI의 두 묶음
 * 어디에서도 돌지 않으므로 실패로 끝낸다.
 */
export default class CanvasCoverageReporter implements Reporter {
  private readonly missing = new Set<string>();
  private readonly files: string[];
  private readonly grep: RegExp;

  constructor() {
    const script = packageJson.scripts['test:e2e:map-canvas'];
    this.files = script.match(/[\w-]+\.e2e\.ts/g) ?? [];
    this.grep = new RegExp(/--grep '([^']+)'/.exec(script)?.[1] ?? '$^');
  }

  onTestEnd(test: TestCase, result: TestResult) {
    if (result.status !== 'skipped') return;
    if (!test.annotations.some(({ description }) => description === CANVAS_REASON)) return;
    const title = test.titlePath().filter(Boolean).join(' ');
    if (!this.files.includes(basename(test.location.file)) || !this.grep.test(title))
      this.missing.add(title);
  }

  onEnd(): Promise<{ status?: FullResult['status'] } | undefined> {
    if (this.missing.size === 0) return Promise.resolve(undefined);
    console.error(
      `\ntest:e2e:map-canvas에 없어 어디에서도 돌지 않는 시험:\n- ${[...this.missing].join('\n- ')}`,
    );
    return Promise.resolve({ status: 'failed' });
  }
}
