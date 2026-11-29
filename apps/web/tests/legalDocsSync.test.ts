import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { getLegalDoc } from '@/lib/legalDocs';

// 개인정보 처리방침 정본(docs/legal/privacy-policy.md)과 웹 게시본(lib/legalDocs.ts)이 어긋나지 않게 한다.
// 표는 웹에서 문단으로 풀어 쓰므로 본문 문자열은 비교하지 않고, 절 구성·버전·시행일과
// 공개 전 확정 칸(보호책임자·시행일 '미정')을 맞춘다. 2026-06 초안은 웹에 4절(외부 전송)이 통째로 빠져 있었다.
// jsdom 환경에서는 import.meta.url이 file: 스킴이 아니다 — 형제 시험처럼 __dirname 기준으로 읽는다.
const POLICY_MD = join(__dirname, '../../../docs/legal/privacy-policy.md');

function readPolicy() {
  const text = readFileSync(POLICY_MD, 'utf8');
  const headings = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]!.trim());
  const version = /^> - 버전: `([^`]+)`/m.exec(text)?.[1];
  const effective = /^> - 시행일: (.+)$/m.exec(text)?.[1]?.trim();
  return { text, headings, version, effective };
}

describe('개인정보 처리방침 정본 ↔ 웹 게시본', () => {
  const md = readPolicy();
  const web = getLegalDoc('privacy-policy');

  it('웹 게시본이 있다', () => {
    expect(web).toBeDefined();
  });

  it('절 제목과 순서가 같다', () => {
    expect(md.headings.length).toBeGreaterThan(0);
    expect(web?.sections.map((s) => s.heading)).toEqual(md.headings);
  });

  it('버전이 같다', () => {
    expect(md.version).toBeDefined();
    expect(web?.version).toBe(md.version);
  });

  it('시행일 표기가 같다(미정이면 웹은 null)', () => {
    const mdUndecided = md.effective === undefined || md.effective.includes('미정');
    if (mdUndecided) {
      expect(web?.effectiveDate).toBeNull();
    } else {
      expect(md.effective).toContain(web?.effectiveDate ?? '<null>');
    }
  });

  it('모든 절에 본문이 있다', () => {
    for (const section of web?.sections ?? []) {
      expect(section.paragraphs.length, section.heading).toBeGreaterThan(0);
      for (const p of section.paragraphs)
        expect(p.trim().length, section.heading).toBeGreaterThan(0);
    }
  });

  it('정본이 보호책임자를 미정으로 두면 웹도 미정으로 둔다', () => {
    const cpoSection = web?.sections.find((s) => s.heading.includes('보호책임자'));
    expect(cpoSection).toBeDefined();
    const webUndecided = cpoSection!.paragraphs.some((p) => p.includes('(미정)'));
    expect(webUndecided).toBe(/^- 개인정보 보호책임자: \(미정\)$/m.test(md.text));
  });
});
