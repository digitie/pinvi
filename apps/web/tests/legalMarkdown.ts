import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { DataSourceEntry, LegalLink } from '@/lib/legalDocs';

/**
 * docs/legal/*.md(법무 문서 정본) 읽기 — tests/legalDocsSync.test.ts 전용.
 *
 * 머리 인용 블록(`> - 버전: …`·`> - 시행일: …`)과 `## 절` 제목은 모든 문서에서 읽는다. 데이터 출처 고지
 * (data-sources.md)는 본문까지 웹 게시본과 글자 단위로 대조하므로 문단·참고 링크·`### 출처` 항목도 읽는다.
 *
 * 문단 규칙: 빈 줄로 나뉜 덩어리 하나가 문단 하나다(여러 줄이면 공백으로 잇는다). 글머리표(`- `) 덩어리는
 * 항목 하나가 문단 하나다(들여쓴 다음 줄은 공백으로 잇는다). `참고 링크:`로 시작하는 문단은 그 절의 링크
 * 목록이다. `### 이름` 아래 글머리표는 `라벨: 값` 여섯 줄(상태·제공기관·표시하는 정보·라이선스·표기 방법·원문)이다.
 * 정본에 서식(굵게·코드)을 넣으면 웹과 글자가 달라지므로 본문에는 쓰지 않는다.
 */

// jsdom 환경에서는 import.meta.url이 file: 스킴이 아니다 — 형제 시험처럼 __dirname 기준으로 읽는다.
const LEGAL_DIR = join(__dirname, '../../../docs/legal');

const LINK_RE = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
const LINKS_PREFIX = '참고 링크: ';

/** `### 출처` 아래 여섯 줄의 라벨 → 웹 `DataSourceEntry` 필드. 순서도 이대로다. */
export const SOURCE_FIELDS = [
  ['상태', 'status'],
  ['제공기관', 'provider'],
  ['표시하는 정보', 'usage'],
  ['라이선스', 'license'],
  ['표기 방법', 'attribution'],
  ['원문', 'links'],
] as const;

export interface MdSection {
  heading: string;
  paragraphs: string[];
  links: LegalLink[];
  sources: DataSourceEntry[];
}

export interface MdLegalDoc {
  text: string;
  headings: string[];
  version: string | undefined;
  effective: string | undefined;
  /** 첫 `## ` 앞, 제목·인용 블록이 아닌 문단(데이터 출처 고지의 요약). */
  summary: string[];
  sections: MdSection[];
}

export function readLegalText(file: string): string {
  return readFileSync(join(LEGAL_DIR, file), 'utf8');
}

export function parseLinks(value: string): LegalLink[] {
  return [...value.matchAll(LINK_RE)].map((m) => ({ label: m[1]!, href: m[2]! }));
}

/** 빈 줄로 나눈 덩어리. */
function blocks(lines: string[]): string[][] {
  const out: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (line.trim() === '') {
      if (current.length) out.push(current);
      current = [];
    } else {
      current.push(line);
    }
  }
  if (current.length) out.push(current);
  return out;
}

/** 덩어리 하나 → 문단들(글머리표면 항목마다, 아니면 하나). */
function blockParagraphs(block: string[]): string[] {
  if (!block[0]!.startsWith('- ')) return [block.map((l) => l.trim()).join(' ')];
  const items: string[] = [];
  for (const line of block) {
    if (line.startsWith('- ')) items.push(line.slice(2).trim());
    else items[items.length - 1] = `${items[items.length - 1]} ${line.trim()}`;
  }
  return items;
}

function parseEntry(name: string, lines: string[]): DataSourceEntry {
  const items = blocks(lines).flatMap(blockParagraphs);
  const labels = items.map((item) => item.slice(0, item.indexOf(':')));
  const expected = SOURCE_FIELDS.map(([label]) => label);
  if (JSON.stringify(labels) !== JSON.stringify(expected)) {
    throw new Error(
      `출처 "${name}"의 항목이 ${expected.join('·')} 순서가 아니다: ${labels.join('·')}`,
    );
  }
  const value = (i: number) => items[i]!.slice(items[i]!.indexOf(':') + 1).trim();
  return {
    name,
    status: value(0),
    provider: value(1),
    usage: value(2),
    license: value(3),
    attribution: value(4),
    links: parseLinks(value(5)),
  };
}

function parseSection(heading: string, lines: string[]): MdSection {
  const firstEntry = lines.findIndex((l) => l.startsWith('### '));
  const body = firstEntry === -1 ? lines : lines.slice(0, firstEntry);
  const paragraphs: string[] = [];
  const links: LegalLink[] = [];
  for (const paragraph of blocks(body).flatMap(blockParagraphs)) {
    if (paragraph.startsWith(LINKS_PREFIX)) links.push(...parseLinks(paragraph));
    else paragraphs.push(paragraph);
  }
  const sources: DataSourceEntry[] = [];
  if (firstEntry !== -1) {
    let name = '';
    let entryLines: string[] = [];
    for (const line of [...lines.slice(firstEntry), '### ']) {
      if (line.startsWith('### ')) {
        if (name) sources.push(parseEntry(name, entryLines));
        name = line.slice(4).trim();
        entryLines = [];
      } else {
        entryLines.push(line);
      }
    }
  }
  return { heading, paragraphs, links, sources };
}

export function readLegalDoc(file: string): MdLegalDoc {
  const text = readLegalText(file);
  // `---` 아래(사업자 정보 placeholder)는 정본 본문이 아니다.
  const lines = text.split('\n').map((l) => l.trimEnd());
  const end = lines.indexOf('---');
  const body = end === -1 ? lines : lines.slice(0, end);
  const firstSection = body.findIndex((l) => l.startsWith('## '));
  const preamble = firstSection === -1 ? body : body.slice(0, firstSection);
  const summary = blocks(preamble.filter((l) => !l.startsWith('#') && !l.startsWith('>'))).map(
    (b) => b.map((l) => l.trim()).join(' '),
  );

  const sections: MdSection[] = [];
  if (firstSection !== -1) {
    let heading = '';
    let sectionLines: string[] = [];
    for (const line of [...body.slice(firstSection), '## ']) {
      if (line.startsWith('## ')) {
        if (heading) sections.push(parseSection(heading, sectionLines));
        heading = line.slice(3).trim();
        sectionLines = [];
      } else {
        sectionLines.push(line);
      }
    }
  }

  return {
    text,
    headings: [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]!.trim()),
    version: /^> - 버전: `([^`]+)`/m.exec(text)?.[1],
    effective: /^> - 시행일: (.+)$/m.exec(text)?.[1]?.trim(),
    summary,
    sections,
  };
}
