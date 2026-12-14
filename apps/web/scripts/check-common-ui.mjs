import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { checkAdminSources, sourceFiles as files } from '@kor-travel/ui/consumer-checks';

const errors = checkAdminSources({ roots: ['components/admin', 'app/(admin)'], font: 'app/globals.css' });
const overlayEvents = new Set(['focusin', 'focusout', 'keydown', 'pointerdown']);

// 공개 Dialog/Popover에서도 공통 엔진을 우회하는 portal·전역 dismiss/focus engine을 막는다.
for (const path of ['components/ui', 'components/app', 'lib'].flatMap(files)) {
  const source = ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const portalNames = new Set();
  function visit(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const importPath = node.moduleSpecifier.text;
      if (importPath.endsWith('/useModalDialog'))
        errors.push(path + ': 자체 modal engine 재도입 금지');
      const bindings = node.importClause?.namedBindings;
      if (importPath === 'react-dom' && bindings && ts.isNamedImports(bindings))
        for (const specifier of bindings.elements)
          if ((specifier.propertyName ?? specifier.name).text === 'createPortal')
            portalNames.add(specifier.name.text);
    }
    if (ts.isCallExpression(node)) {
      const expr = node.expression;
      if (
        (ts.isIdentifier(expr) && portalNames.has(expr.text)) ||
        (ts.isPropertyAccessExpression(expr) && expr.name.text === 'createPortal')
      )
        errors.push(path + ': 공통 Portal을 사용하세요');
      if (
        ts.isPropertyAccessExpression(expr) &&
        expr.name.text === 'addEventListener' &&
        ts.isIdentifier(expr.expression) &&
        expr.expression.text === 'document' &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0]) &&
        overlayEvents.has(node.arguments[0].text)
      )
        errors.push(path + ': 전역 overlay 이벤트 대신 공통 Radix lifecycle 사용 필요');
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else console.log('관리자/공개 공통 UI·단일 overlay 엔진 경계 일치');
