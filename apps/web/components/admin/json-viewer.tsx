import { createJsonViewer } from '@kor-travel/ui/json-viewer';
import { CopyButton } from '@/components/admin/copy-button';
import { NULL_GLYPH } from '@/lib/admin/format';
import { cn } from '@/lib/admin/cn';
export const JsonViewer = createJsonViewer({
  CopyButton,
  NULL_GLYPH,
  cn,
  classes: {
    normal: 'border-admin-line bg-admin-subtle text-ink',
    danger: 'border-admin-danger bg-admin-danger-tint text-admin-danger',
    empty: 'text-muted',
  },
});
export type { JsonViewerProps } from '@kor-travel/ui/json-viewer';
