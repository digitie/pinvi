import { createStatusBadges } from '@kor-travel/ui/status-badge';
import { Badge } from '@/components/admin/ui/badge';
import { toneBadgeTone } from '@/components/admin/status-badge-variants';
import { NULL_GLYPH } from '@/lib/admin/format';
import { httpStatusTone, statusLabel, toneFor } from '@/lib/admin/status-label';
import { cn } from '@/lib/admin/cn';
export const { StatusBadge, LevelBadge, SeverityBadge, HttpStatusBadge, LiveBadge } =
  createStatusBadges({
    cn,
    NULL_GLYPH,
    toneFor,
    httpStatusTone,
    statusLabel,
    Badge: ({ statusTone, ...props }) => <Badge tone={toneBadgeTone(statusTone)} {...props} />,
  });
