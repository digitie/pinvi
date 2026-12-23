import { createAdminRolesIssueReporter } from '@kor-travel/ui/admin-roles-issue-report';
import { ADMIN_API_BASE } from '@/lib/admin-api';

export const ADMIN_ROLES_ISSUE_PATH = '/admin/roles-issues';
export const reportAdminRolesIssue = createAdminRolesIssueReporter({
  endpoint: ADMIN_API_BASE + ADMIN_ROLES_ISSUE_PATH,
});
