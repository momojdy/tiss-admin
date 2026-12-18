/** Keep UI labels aligned with the keys and minimum levels enforced by RPCs. */
const keys: Record<string, {key: string; minimum: number}> = {
  'Review General import requests': {key: 'importer.access.review', minimum: 3},
  'Manage General import allowances': {key: 'importer.usage.adjust', minimum: 3},
  'Manage General import plans': {key: 'importer.plans.manage', minimum: 3},
  'Manage General orders': {key: 'general.orders.manage', minimum: 3},
  'Moderate General customer feedback': {key: 'general.customer_feedback.manage', minimum: 3},
  'Manage General promotions': {key: 'general.promotions.manage', minimum: 3},
  'Review General products': {key: 'importer.moderation.review', minimum: 3},
  'Manage General import budgets': {key: 'importer.provider.manage', minimum: 3},
  'Content': {key: 'content.manage', minimum: 1},
  'Manage content': {key: 'content.manage', minimum: 2},
  'Publish content': {key: 'content.publish', minimum: 3},
  'Archive content': {key: 'content.archive', minimum: 3},
  'Manage assets': {key: 'content.assets', minimum: 2},
  'Manage permissions': {key: 'staff.manage', minimum: 3},
  'Manage Wallet policy': {key: 'wallet.policy.manage', minimum: 3},
  'Review Wallet documents': {key: 'wallet.kyc.review', minimum: 3},
  'Pause accounts': {key: 'accounts.restrict', minimum: 3},
  'Issue refunds': {key: 'finance.refund', minimum: 3},
  'Read audit log': {key: 'audit.read', minimum: 1},
};
export const permissionKey = (label: string) => keys[label]?.key || label.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
export const requiredPermissionLevel = (label: string) => keys[label]?.minimum || 1;
export const superAdminOnlyRight = (label: string) => label === 'Ban accounts';


