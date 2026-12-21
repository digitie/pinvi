import { createAdminRolesIssueReporter } from '@kor-travel/ui/admin-roles-issue-report';
import { API_BASE_URL } from '@/lib/api';

export const ADMIN_ROLES_ISSUE_PATH = '/auth/me/roles-issues';
export const reportAdminRolesIssue = createAdminRolesIssueReporter({
  endpoint: API_BASE_URL.replace(/\/+$/, '') + ADMIN_ROLES_ISSUE_PATH,
});
