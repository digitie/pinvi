'use client';

import { createFormFields } from '@kor-travel/ui/shared-fields';
import { HelpTip } from '@/components/admin/ui/help-tip';
import { FieldMessage } from './field';
import { Input } from './input';

export { describedBy, requiredFieldAriaLabel, useFieldIds } from '@kor-travel/ui/shared-fields';
export type { FieldShellProps } from '@kor-travel/ui/shared-fields';

export const { FormField, FormSelect, FormTextArea, FieldCaption, FieldFeedback } = createFormFields({
  Input,
  HelpTip,
  FieldMessage,
});
