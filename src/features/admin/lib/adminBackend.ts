import {listAllCmsAssets} from './cmsAssetPagination';
import { supabase } from './supabase';

export type AccessLevel = 'view' | 'edit' | 'manage';
export type StaffStatus = 'active' | 'suspended' | 'revoked';
export type CmsStatus = 'draft' | 'published' | 'archived';
export type AdminDomain = 'operations' | 'ecosystem' | 'finance' | 'people' | 'support';

export interface AdminStaffRecord {
  user_id: string;
  display_name: string;
  status: StaffStatus;
  role: 'super_admin' | 'staff';
  created_at: string;
}
export interface PermissionGrant {
  id: string;
  staff_user_id: string;
  permission_key: string;
  access_level: AccessLevel;
  expires_at: string | null;
  revoked_at: string | null;
  reason: string;
  created_at: string;
}
export interface CmsContentRecord {
  id: string;
  content_key: string;
  locale: string;
  version: number;
  status: CmsStatus;
  payload: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  try {
    const { data, error } = await supabase.functions.invoke(name, { body });
    if (error || data?.error) throw new Error('Admin request failed');
    return data as T;
  } catch {
    throw new Error('Could not complete this admin request. Please try again.');
  }
}

async function safeAdminResponse<T extends {error: unknown}>(work: () => PromiseLike<T>, fallback: string, denied?: string): Promise<T> {
  let response: T;
  try { response = await work(); }
  catch { throw new Error(fallback); }
  if (response.error) throw new Error((response.error as {code?: string}).code === '42501' && denied ? denied : fallback);
  return response;
}

export async function inviteStaff(email: string, displayName: string, reason: string) {
  return invoke<{ ok: true; user_id: string; message: string }>('wantiss-admin-staff', {
    action: 'invite', email, display_name: displayName, reason,
  });
}
export async function setStaffStatus(userId: string, status: StaffStatus, reason: string) {
  return invoke<{ ok: true }>('wantiss-admin-staff', { action: 'status', user_id: userId, status, reason });
}
export async function grantStaffPermission(input: {
  userId: string; permissionKey: string; level: AccessLevel; reason: string; expiresAt?: string | null;
}) {
  return invoke<{ ok: true; grant_id: string }>('wantiss-admin-staff', {
    action: 'grant', user_id: input.userId, permission_key: input.permissionKey,
    access_level: input.level, reason: input.reason, expires_at: input.expiresAt || null,
  });
}
export async function revokeStaffPermission(grantId: string, reason: string) {
  return invoke<{ ok: true }>('wantiss-admin-staff', { action: 'revoke', grant_id: grantId, reason });
}
export async function listStaff(): Promise<AdminStaffRecord[]> {
  const { data, error } = await supabase.from('wantiss_admin_staff')
    .select('user_id,display_name,status,role,created_at').order('created_at', { ascending: false });
  if (error) throw new Error('Staff list is unavailable.');
  return data || [];
}
export async function listPermissionGrants(userId?: string): Promise<PermissionGrant[]> {
  let query = supabase.from('wantiss_admin_permission_grants')
    .select('id,staff_user_id,permission_key,access_level,expires_at,revoked_at,reason,created_at')
    .order('created_at', { ascending: false });
  if (userId) query = query.eq('staff_user_id', userId);
  const { data, error } = await query;
  if (error) throw new Error('Permission grants are unavailable.');
  return data || [];
}
export async function loadAdminDomain(domain: AdminDomain): Promise<Record<string, unknown>[]> {
  const { data, error } = await supabase.rpc('wantiss_admin_dashboard_snapshot', { p_domain: domain });
  if (error) throw new Error(error.code === '42501' ? 'You do not have permission to view this data.' : 'Admin data is unavailable.');
  if (domain === 'finance' && !Array.isArray(data?.items)) throw new Error('Finance data is unavailable.');
  return Array.isArray(data?.items) ? data.items : [];
}
export interface ApplicantBusiness { business_id: string; business_name: string; member_role: string }
export async function listApplicationBusinesses(applicationId: string): Promise<ApplicantBusiness[]> {
  const { data, error } = await safeAdminResponse(() => supabase.rpc('wantiss_admin_application_businesses', { p_application_id: applicationId }), 'Applicant businesses could not be loaded. Please retry.', 'You do not have permission to view applicant businesses.');
  return (data || []) as ApplicantBusiness[];
}
export async function assignApplicationBusiness(applicationId: string, businessId: string) {
  const { error } = await safeAdminResponse(() => supabase.rpc('wantiss_admin_assign_business_application', { p_application_id: applicationId, p_business_id: businessId }), 'The application link could not be confirmed. Refresh its status before retrying.', 'You do not have permission to link this application.');
}

export async function reviewBusinessApplication(id: string, status: 'approved' | 'rejected' | 'pending' | 'in_review' | 'needs_info', note: string, finalRejection = false) {
  const { error } = await safeAdminResponse(() => supabase.rpc('wantiss_admin_review_business_application', {
    p_application_id: id, p_status: status, p_review_note: note, p_final_rejection: finalRejection,
  }), 'The application decision could not be confirmed. Refresh its status before retrying.', 'You do not have permission to review applications.');
}

export type BusinessApplicationDocumentStatus = 'pending' | 'verified' | 'rejected' | 'missing';
export interface BusinessApplicationDocument {
  id: string;
  application_id: string;
  document_type: 'business_licence' | 'tax_id' | 'owner_id';
  storage_path: string;
  status: BusinessApplicationDocumentStatus;
  review_note: string | null;
  submitted_at: string;
  reviewed_at: string | null;
}
export async function listBusinessApplicationDocuments(applicationId: string): Promise<BusinessApplicationDocument[]> {
  const { data, error } = await supabase.from('business_application_documents')
    .select('id,application_id,document_type,storage_path,status,review_note,submitted_at,reviewed_at')
    .eq('application_id', applicationId).order('submitted_at', { ascending: false });
  if (error) throw new Error('Application documents are unavailable. Please retry.');
  return (data || []) as BusinessApplicationDocument[];
}
export async function setBusinessApplicationDocumentStatus(
  documentId: string, status: Exclude<BusinessApplicationDocumentStatus, 'pending'>, reason = '',
) {
  const { error } = await safeAdminResponse(() => supabase.rpc('wantiss_admin_set_application_document_status', {
    p_document_id: documentId, p_status: status, p_review_note: reason || null,
  }), 'The document decision could not be confirmed. Refresh its status before retrying.', 'You do not have permission to review documents.');
}
export async function getBusinessApplicationDocumentUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage.from('business-application-documents').createSignedUrl(storagePath, 60);
  if (error || !data?.signedUrl) throw new Error('The document could not be opened. Please retry.');
  return data.signedUrl;
}
export type BusinessVerification = 'pending' | 'verified' | 'restricted';
/** Updates general business verification independently from Goodies store publication. */
export async function setBusinessVerification(businessId: string, status: BusinessVerification, reason: string) {
  const { error } = await safeAdminResponse(() => supabase.rpc('wantiss_admin_set_business_verification', {
    p_business: businessId, p_status: status, p_reason: reason,
  }), 'Business verification could not be confirmed. Refresh its status before retrying.', 'You do not have permission to verify businesses.');
}
export async function saveCmsVersion(input: {
  key: string; locale: string; payload: Record<string, unknown>; status?: CmsStatus;
}, signal?:AbortSignal) {
  const { data, error } = await safeAdminResponse(() => { const query=supabase.rpc('wantiss_admin_save_cms_draft', {
    p_content_key: input.key, p_locale: input.locale, p_payload: input.payload,
  }); return signal?query.abortSignal(signal):query; }, 'The content save could not be confirmed. Reload its status before retrying.', 'You do not have permission to save this content state.');
  return String(data);
}
/** React Native does not guarantee a global Web Crypto API; this is a unique asset identifier, not a security token. */
export function createAssetUploadId() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2);
}

function cmsImageType(fileName: string, reportedType: string, bytes: Uint8Array): string {
  // Inspect the actual file first. iOS Files providers sometimes report text/plain
  // for image documents even when the selected file contains a valid image.
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif';
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
  const extension = fileName.toLowerCase().split('.').pop() || '';
  const byExtension: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4' };
  if (byExtension[extension]) return byExtension[extension];
  if (['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4'].includes(reportedType)) return reportedType;
  throw new Error('We could not identify this image file. Choose a JPEG, PNG, WebP, or GIF image from Photos or Files.');
}

export async function uploadCmsAsset(input: {
  key: string; uri: string; fileName: string; contentType: string; byteSize: number;
  altText?: Record<string, string>; status?: 'draft';
}) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Sign in before uploading assets.');
  const response = await fetch(input.uri);
  if (!response.ok) throw new Error('The selected asset could not be read.');
  const body = await response.arrayBuffer();
  const byteSize = body.byteLength;
  if (byteSize < 1 || byteSize > 10 * 1024 * 1024) throw new Error('Assets must be 10 MB or smaller.');
  const contentType = cmsImageType(input.fileName, input.contentType, new Uint8Array(body));
  const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'asset';
  const path = user.id + '/' + createAssetUploadId() + '-' + safeName;
  const { error: uploadError } = await supabase.storage.from('wantiss-cms-assets').upload(path, body, {
    contentType, upsert: false,
  });
  if (uploadError) throw new Error('The asset upload could not be confirmed. Refresh the asset list before retrying.');
  const { data, error } = await supabase.rpc('wantiss_admin_upsert_asset', {
    p_asset_key: input.key, p_storage_path: path, p_content_type: contentType,
    p_byte_size: byteSize, p_alt_text: input.altText || {}, p_status: 'draft',
  });
  if (error) {
    throw new Error(error.code === '42501' ? 'You do not have permission to publish or upload this asset.' : 'The asset record could not be confirmed. Refresh the asset list before retrying.');
  }
  if (typeof data !== 'string' || !data.trim()) throw new Error('The asset record could not be confirmed. Refresh the asset list before retrying.');
  return data;
}

export async function listCmsAssets(signal?:AbortSignal) {
  return listAllCmsAssets(supabase,signal);
}

export async function publishCmsVersion(id: string, signal?:AbortSignal) {
  const { error } = await safeAdminResponse(() => { const query=supabase.rpc('wantiss_admin_publish_cms_version', { p_content_id: id }); return signal?query.abortSignal(signal):query; }, 'Publication could not be confirmed. Reload its status before retrying.', 'Publishing requires content.publish manage permission.');
}
export async function archiveCmsVersion(id: string) {
  const { error } = await safeAdminResponse(() => supabase.rpc('wantiss_admin_archive_cms_version', { p_content_id: id }), 'Content archiving could not be confirmed. Reload its status before retrying.', 'Archiving requires content.archive manage permission.');
}
export async function publishCmsAsset(id: string) {
  const { error } = await safeAdminResponse(() => supabase.rpc('wantiss_admin_set_cms_asset_status', { p_asset_id: id, p_status: 'published' }), 'Asset publication could not be confirmed. Reload its status before retrying.', 'Publishing requires content.assets manage permission.');
}
export async function archiveCmsAsset(id: string) {
  const { error } = await safeAdminResponse(() => supabase.rpc('wantiss_admin_set_cms_asset_status', { p_asset_id: id, p_status: 'archived' }), 'Asset archiving could not be confirmed. Reload its status before retrying.', 'Archiving requires content.archive manage permission.');
}

export interface AdminAccountRestriction {
  id: string;
  target_user_id: string;
  kind: 'Suspension' | 'Ban';
  scope: string;
  reason: string;
  notes: string;
  starts_at: string;
  ends_at: string | null;
  created_by: string;
  lifted_by: string | null;
  lifted_at: string | null;
  lift_reason: string | null;
  notify_user: boolean;
  status: 'active' | 'lifted';
  appeal_status?: 'none' | 'open' | 'upheld';
}
export async function listAccountRestrictions(): Promise<AdminAccountRestriction[]> {
  const { data, error } = await supabase.from('wantiss_admin_account_restrictions')
    .select('*').order('status').order('created_at', { ascending: false });
  if (error) throw new Error('Account restrictions are unavailable.');
  return data || [];
}
export async function readWalletRestriction(id: string, userId: string) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  const {data} = await safeAdminResponse(
    () => supabase.from('wantiss_admin_account_restrictions')
      .select('id,target_user_id,scope,kind,status,ends_at').eq('id', id)
      .eq('target_user_id', userId).eq('scope', 'Wallet').maybeSingle(),
    'Wallet restriction status could not be loaded.',
  );
  return data?.id === id && data.target_user_id === userId && data.scope === 'Wallet'
    && (data.kind === 'Suspension' || data.kind === 'Ban') && (data.status === 'active' || data.status === 'lifted')
    && (data.ends_at === null || (typeof data.ends_at === 'string' && Number.isFinite(Date.parse(data.ends_at)))) ? data : null;
}

export async function walletAccountControlsAvailable(): Promise<boolean> {
  const {data, error} = await safeAdminResponse(
    () => supabase.rpc('get_my_wallet_access_status'), 'Wallet controls are unavailable on this backend.',
  );
  return !error && (data === 'active' || data === 'under_review' || data === 'blocked');
}
export async function applyAccountRestriction(input: {
  userId: string; kind: 'Suspension' | 'Ban'; scope: string; reason: string; notes: string;
  startsAt: string; endsAt?: string | null; notifyUser: boolean;
}) {
  const restriction = {
    p_user_id: input.userId, p_kind: input.kind, p_reason: input.reason,
    p_notes: input.notes, p_ends_at: input.endsAt || null,
  };
  const { data } = await safeAdminResponse(() => input.scope === 'Wallet'
    ? supabase.rpc('wantiss_admin_apply_wallet_restriction', restriction)
    : supabase.rpc('wantiss_admin_apply_account_restriction', {
      ...restriction, p_scope: input.scope, p_starts_at: input.startsAt, p_notify_user: input.notifyUser,
    }), 'The restriction could not be confirmed. Refresh its status before retrying.', 'You do not have permission to restrict accounts.');
  return String(data);
}
export async function liftAccountRestriction(restrictionId: string, reason: string) {
  const { error } = await safeAdminResponse(() => supabase.rpc('wantiss_admin_lift_account_restriction', {
    p_restriction_id: restrictionId, p_reason: reason,
  }), 'The restriction change could not be confirmed. Refresh its status before retrying.', 'You do not have permission to lift account restrictions.');
}

export async function updateAccountRestriction(restrictionId: string, endsAt: string | null, reason: string) {
  const { error } = await safeAdminResponse(() => supabase.rpc('wantiss_admin_update_account_restriction', {
    p_restriction_id: restrictionId, p_ends_at: endsAt, p_reason: reason,
  }), 'The restriction update could not be confirmed. Refresh its status before retrying.', 'You do not have permission to edit account restrictions.');
}

export interface AdminFinancialAction {
  id: string;
  action_type: 'wallet_adjustment' | 'refund_request';
  transaction_id: string | null;
  target_user_id: string;
  direction: 'credit' | 'debit' | null;
  amount: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'pending_provider';
  requested_by: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  metadata: Record<string, unknown>;
}
export async function listFinancialActions(): Promise<AdminFinancialAction[]> {
  const { data, error } = await supabase.from('wantiss_admin_financial_actions')
    .select('id,action_type,transaction_id,target_user_id,direction,amount,reason,status,requested_by,reviewed_by,reviewed_at,created_at,metadata')
    .order('created_at', { ascending: false }).limit(300);
  if (error) throw new Error('Financial action requests are unavailable.');
  return data || [];
}
export async function requestFinancialAction(input: {
  actionType: 'wallet_adjustment' | 'refund_request'; transactionId?: string | null;
  targetUserId: string; amount: number; direction?: 'credit' | 'debit' | null; reason: string;
}) {
  const { data, error } = await supabase.rpc('wantiss_admin_request_financial_action', {
    p_action_type: input.actionType, p_transaction_id: input.transactionId || null,
    p_target_user_id: input.targetUserId, p_amount: input.amount,
    p_direction: input.direction || null, p_reason: input.reason,
  });
  if (error) throw new Error(error.code === '42501' ? 'You do not have permission to request this financial action.' : error.message);
  return String(data);
}
export async function reviewFinancialAction(id: string, decision: 'approve' | 'reject', reason: string) {
  const { error } = await supabase.rpc('wantiss_admin_review_financial_action', {
    p_action_id: id, p_decision: decision, p_reason: reason,
  });
  if (error) throw new Error(error.code === '42501' ? 'You do not have permission to review financial actions.' : error.message);
}

export async function recordRestrictionAppeal(restrictionId: string, action: 'receive' | 'uphold', reason: string) {
  const {error} = await safeAdminResponse(() => supabase.rpc('wantiss_admin_record_restriction_appeal', {
    p_restriction_id: restrictionId, p_action: action, p_reason: reason.trim(),
  }), 'The appeal update could not be confirmed. Refresh its status before retrying.', 'Super Admin account-restriction permission is required.');
}
