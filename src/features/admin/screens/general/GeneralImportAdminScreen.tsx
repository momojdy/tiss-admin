import {GeneralCommerceAdmin} from './GeneralCommerceAdmin';
import {GeneralCategoryAdmin} from './general-category-admin';
import {GeneralProductTranslationAdmin} from './GeneralProductTranslationAdmin';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, View } from 'react-native';
import { hasServerPermission, session } from '../../state/access';
import { useDb } from '../../state/db';
import { useNav } from '../../shell/Nav';
import { Card, Section } from '../../ui/Card';
import { Heading } from '../../ui/Heading';
import { Btn, Chips, OutlineBtn, Pill, Row, SearchInput, StatusPill } from '../../ui/Controls';
import { useForm, type FieldSpec, type FormValues } from '../../ui/FormSheet';
import { Txt } from '../../ui/Txt';
import { useToast } from '../../ui/Toast';
import { useWantissLanguage } from '../../lib/wantissLanguage';
import { importerRpc, integer, listGeneralImport, listGeneralReviewPage, operationUuid, SECTION_PERMISSION, showUsd, usdMicros,
  reviewMedia, type ReviewRow, type ReadinessRow, type BudgetRow, type BudgetView, type ImportSection, type JobRow, type ListResult, type MerchantRow, type DiscountRow, type LifetimeRow, type PlanRow, type QuotaRow, type RequestRow } from './generalImportApi';

const SECTIONS = Object.keys(SECTION_PERMISSION) as ImportSection[];
const FILTERS: Record<ImportSection, readonly string[]> = {
  Requests: ['submitted', 'all', 'needs_info', 'approved', 'rejected'], Allowances: ['all', 'approved', 'suspended', 'revoked'],
  Plans: ['all'], Discounts: ['all'], Budgets: ['all'], Jobs: ['all'], Moderation: ['all'], Rollout: ['all'],
};
const PAGE_LIMIT = 25;
const label = (s: string) => s.replaceAll('_', ' ');
const jobReferenceCopy = { en: 'Job reference', ht: 'Referans travay', fr: 'Référence de la tâche',
  es: 'Referencia de la tarea', 'zh-Hans': '任务编号' } as const;
const reasonField: FieldSpec = { id: 'reason', label: 'Reason (audit log)', type: 'textarea', required: true, maxLength: 500 };
const numField = (id: string, name: string, value?: number): FieldSpec => ({ id, label: name, type: 'number', required: true, value: value ?? null });
const limitFields = (q?: QuotaRow | LifetimeRow | PlanRow | null): FieldSpec[] => [
  numField('imports', 'Product imports', q?.import_limit), numField('refreshes', 'Source refreshes', q?.refresh_limit),
  numField('uploads', 'Upload count', q?.upload_limit), numField('bytes', 'Upload bytes', q ? ('bytes_limit' in q ? q.bytes_limit : q.upload_bytes_limit) : undefined),
  numField('attempts', 'Attempt limit', q?.attempt_limit), numField('concurrency', 'Concurrent operations', q?.concurrency_limit),
];
function parseLimits(v: FormValues, trial: boolean) {
  return {
    p_import_limit: integer(v.imports, 'Product imports', trial ? 1 : 0, 1000000),
    p_refresh_limit: integer(v.refreshes, 'Refreshes', 0, 1000000), p_upload_limit: integer(v.uploads, 'Uploads', 0, 1000000),
    p_bytes_limit: integer(v.bytes, 'Upload bytes', 0, 1000000000000), p_attempt_limit: integer(v.attempts, 'Attempts', trial ? 1 : 0, 1000000),
    p_concurrency_limit: integer(v.concurrency, 'Concurrency', 1, 100),
  };
}
const getReason = (v: FormValues) => { const r = String(v.reason || '').trim(); if (r.length < 3 || r.length > 500) throw new Error('Enter an audit reason (3–500 characters).'); return r; };
const utcDay = () => new Date().toISOString().slice(0, 10);
const dateText = (value: string) => value === 'infinity' ? 'No expiry' : new Date(value).toLocaleString();

export function GeneralImportAdminScreen() {
  useDb();
  const { locale } = useWantissLanguage();
  const { go } = useNav(), form = useForm(), toast = useToast();
  const allowedSections = SECTIONS.filter(key => hasServerPermission(SECTION_PERMISSION[key], 'view'));
  const [selected, setSelected] = useState<ImportSection>('Requests');
  const section = allowedSections.includes(selected) ? selected : allowedSections[0];
  const [filter, setFilter] = useState('submitted'), [draftSearch, setDraftSearch] = useState(''), [search, setSearch] = useState('');
  const activeFilter = section && FILTERS[section].includes(filter) ? filter : 'all';
  const [page, setPage] = useState(0), [revision, setRevision] = useState(0);
  const identity = session.userId ?? '';
  const key = JSON.stringify([identity, section, activeFilter, search, page, revision]);
  const [response, setResponse] = useState<{ key: string; data: ListResult | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!section || !identity) return;
    const controller = new AbortController(); let active = true;
    listGeneralImport(section, activeFilter, search, page, PAGE_LIMIT, controller.signal).then(data => {
      if (active) setResponse({ key, data, error: null });
    }).catch(e => { if (active) setResponse({ key, data: null, error: e instanceof Error ? e.message : 'Could not load General.' }); });
    return () => { active = false; controller.abort(); };
  }, [key, section, identity, activeFilter, search, page]);
  const current = response?.key === key ? response : null;
  const busy = !current;
  const data = current?.data ?? null;
  const reviewScope = useRef<typeof current>(null);
  const pendingReview = useRef<typeof current>(null);
  useLayoutEffect(() => {
    if (section !== 'Moderation' || !Array.isArray(current?.data)) return;
    reviewScope.current = current;
    return () => { reviewScope.current = null; };
  }, [current, section]);
  const refresh = () => setRevision(v => v + 1);
  const manage = !!section && hasServerPermission(SECTION_PERMISSION[section], 'manage');
  const selectSection = (value: ImportSection) => { setSelected(value); setFilter(FILTERS[value][0]); setPage(0); setDraftSearch(''); setSearch(''); };
  const submit = async (name: string, args: Record<string, unknown>, success: string) => {
    await importerRpc(name, args); refresh(); toast(success);
  };
  function decideProduct(row: ReviewRow, decision: 'approved' | 'rejected') {
    const target = reviewScope.current;
    const canSubmit = () => !!target && reviewScope.current === target && session.userId === identity
      && hasServerPermission(SECTION_PERMISSION.Moderation, 'manage');
    if (!canSubmit() || pendingReview.current === target) return;

    const stale = 'This review page or your access changed. Close the form and reopen the current product.';
    const uncertain = 'Could not confirm the product decision. Close the form and check the refreshed queue before trying again.';
    form({
      title: decision + ' · ' + row.title,
      sub: 'This decision applies to the submitted product revision. Public sales require the existing publication step.',
      fields: [reasonField],
      buttons: [{label: 'Confirm decision', key: 'save', primary: true}],
      onSubmit: async (_, values) => {
        if (!canSubmit() || pendingReview.current === target) return stale;
        const reason = getReason(values);
        pendingReview.current = target;
        try {
          const receipt = await importerRpc<{status: string} | null>('wantiss_general_admin_decide', {
            p_review_id: row.id, p_decision: decision, p_reason: reason,
          });
          if (!canSubmit()) return stale;
          if (receipt?.status !== decision) throw new Error(uncertain);
          const queue = await listGeneralReviewPage(page, PAGE_LIMIT);
          if (!canSubmit()) return stale;
          if (queue.some(item => item.id === row.id)) throw new Error(uncertain);
          reviewScope.current = null;
          setResponse({key, data: queue, error: null});
          toast('Product review saved');
        } catch {
          if (!canSubmit()) return stale;
          reviewScope.current = null;
          refresh();
          return uncertain;
        } finally {
          if (pendingReview.current === target) pendingReview.current = null;
        }
      },
    });
  }
  const review = (r: RequestRow, decision: 'approved' | 'needs_info' | 'rejected') => form({
    title: label(decision) + ' · ' + r.business_name, sub: 'This changes only General import access, not business verification or feature activation. Approval grants no allowance.',
    fields: [reasonField], buttons: [{ label: 'Confirm review', key: 'save', primary: true }],
    onSubmit: async (_, v) => submit('wantiss_import_review_request', { p_request_id: r.id, p_decision: decision, p_reason: getReason(v) }, 'Review saved'),
  });
  const changeAccess = (r: RequestRow, status: 'approved' | 'suspended' | 'revoked') => form({
    title: (status === 'approved' ? 'Restore' : status === 'suspended' ? 'Suspend' : 'Revoke') + ' import access',
    sub: status === 'revoked' ? 'Revocation is final in this phase. General feature activation is not changed.' : 'Existing General activation and allowance records remain separate.',
    fields: [reasonField], buttons: [{ label: 'Confirm change', key: 'save', primary: true }],
    onSubmit: async (_, v) => submit('wantiss_import_set_access', { p_business_id: r.business_id, p_status: status, p_reason: getReason(v) }, 'Import access updated'),
  });
  const grant = (r: MerchantRow) => {
    const operation = operationUuid();
    form({ title: 'Grant trial · ' + r.business_name, sub: 'Applies to this business only. No charge or paid subscription is created.',
      fields: [numField('days', 'Days (1–366)'), ...limitFields(), reasonField], buttons: [{ label: 'Grant trial', key: 'save', primary: true }],
      onSubmit: async (_, v) => submit('wantiss_import_admin_grant_trial', { p_business_id: r.business_id, p_grant_key: operation,
        p_days: integer(v.days, 'Days', 1, 366), ...parseLimits(v, true), p_reason: getReason(v) }, 'Trial granted'),
    });
  };
  const adjust = (r: MerchantRow, q: QuotaRow) => form({ title: 'Adjust trial · ' + r.business_name, sub: 'Absolute limits, not additive amounts. Used and reserved units are preserved.',
    fields: [...limitFields(q), reasonField], buttons: [{ label: 'Save limits', key: 'save', primary: true }],
    onSubmit: async (_, v) => submit('wantiss_import_admin_adjust_trial', { p_quota_id: q.id, ...parseLimits(v, false), p_reason: getReason(v) }, 'Allowance updated'),
  });
  const revoke = (r: MerchantRow, q: QuotaRow) => form({ title: 'Revoke trial · ' + r.business_name, sub: 'This ends the trial entitlement without deleting usage records or the merchant approval.',
    fields: [reasonField], buttons: [{ label: 'Revoke trial', key: 'save', primary: true }],
    onSubmit: async (_, v) => submit('wantiss_import_admin_revoke_trial', { p_quota_id: q.id, p_reason: getReason(v) }, 'Trial revoked'),
  });
  const grantLifetime = (r: MerchantRow) => {
    const operation = operationUuid();
    form({ title: 'Grant lifetime access · ' + r.business_name, sub: 'Free lifetime access with a capped monthly allowance, renewed on the first UTC day of each month. Additional top-ups expire at monthly renewal and payment remains gated. No charge.',
      fields: [...limitFields(), reasonField], buttons: [{ label: 'Grant lifetime', key: 'save', primary: true }],
      onSubmit: async (_, v) => submit('wantiss_import_admin_grant_lifetime', { p_business_id: r.business_id, p_grant_id: operation, p_mode: 'monthly', ...parseLimits(v, true), p_reason: getReason(v) }, 'Lifetime access granted'),
    });
  };
  const adjustLifetime = (r: MerchantRow, g: LifetimeRow) => form({
    title: 'Adjust lifetime allowance · ' + r.business_name, sub: 'Monthly limits. Used and reserved units are preserved; the new limits also apply to future months.',
    fields: [...limitFields(g), reasonField], buttons: [{label:'Save limits',key:'save',primary:true}],
    onSubmit: async (_,v) => submit('wantiss_import_admin_adjust_lifetime',{p_business_id:r.business_id,...parseLimits(v,false),p_reason:getReason(v)},'Lifetime limits updated'),
  });
  const lifetimeStatus = (r: MerchantRow, status: 'active'|'suspended'|'revoked') => form({
    title: (status==='active'?'Restore':status==='suspended'?'Suspend':'Revoke')+' lifetime access',
    sub: status==='revoked'?'Revocation is final and keeps usage history.':'Monthly usage is preserved; no additional quota is granted by suspension or restoration.',
    fields: [reasonField], buttons:[{label:'Confirm',key:'save',primary:true}],
    onSubmit: async (_,v) => submit('wantiss_import_admin_set_lifetime_status',{p_business_id:r.business_id,p_status:status,p_reason:getReason(v)},'Lifetime access updated'),
  });
  const publishPlan = (p:PlanRow) => form({
    title: (p.available?'Unpublish':'Publish')+' '+p.display_name+' v'+p.version,
    sub: p.available?'Remove this version from the catalogue. Existing subscriptions keep their contracted terms.':'This replaces the previous published version for this plan code. Payments remain disabled.',
    fields:[reasonField],buttons:[{label:p.available?'Unpublish':'Publish',key:'save',primary:true}],
    onSubmit:async(_,v)=>submit('wantiss_import_admin_publish_plan',{p_plan_id:p.id,p_publish:!p.available,p_reason:getReason(v)},'Plan catalogue updated'),
  });
  const createDiscount = (p:PlanRow) => {
    const id=operationUuid();
    form({title:'Discount · '+p.display_name+' v'+p.version,sub:'Offer applies to new subscriptions on this published version when billing is enabled. No charge or entitlement is created today. UTC dates; ends at the beginning of the end date.',
      fields:[{id:'type',label:'Discount type',type:'select',options:['percent','fixed'],required:true,value:'percent'},
        {id:'value',label:'Percent (e.g. 20) or fixed currency minor units',type:'number',required:true},
        numField('cycles','Discounted billing cycles (1–12)',1),
        {id:'start',label:'Start date (UTC)',type:'date',required:true,value:utcDay()},
        {id:'end',label:'End date (UTC)',type:'date',required:true},reasonField],
      buttons:[{label:'Create discount',key:'save',primary:true}],onSubmit:async(_,v)=>{
        const type=String(v.type), raw=integer(v.value,'Discount',1,type==='percent'?100:p.price_minor);
        const start=String(v.start||''),end=String(v.end||'');
        if(!['percent','fixed'].includes(type)||!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||end<=start)return 'Enter valid UTC offer dates.';
        await submit('wantiss_import_admin_create_discount',{p_discount_id:id,p_plan_id:p.id,p_type:type,p_value:type==='percent'?raw*100:raw,p_cycles:integer(v.cycles,'Cycles',1,12),p_starts_at:start+'T00:00:00Z',p_ends_at:end+'T00:00:00Z',p_reason:getReason(v)},'Discount created');
      }});
  };
  const disableDiscount = (d:DiscountRow) => form({title:'Disable discount',sub:'Stops this offer for future subscriptions; it does not retrospectively change a paid contract.',fields:[reasonField],buttons:[{label:'Disable offer',key:'save',primary:true}],onSubmit:async(_,v)=>submit('wantiss_import_admin_disable_discount',{p_discount_id:d.id,p_reason:getReason(v)},'Discount disabled')});
  const createPlan = (p?: PlanRow) => {
    const operation = operationUuid();
    form({ title: p ? 'Create new plan version' : 'Create draft plan', sub: 'Terms are versioned. This does not make a subscription purchasable or charge any merchant.',
      fields: [
        { id: 'code', label: 'Plan code (e.g. starter)', type: 'text', required: true, maxLength: 50, value: p?.plan_code },
        { id: 'name', label: 'Display name', type: 'text', required: true, maxLength: 100, value: p?.display_name },
        numField('price', 'Price in currency minor units', p?.price_minor), { id: 'currency', label: 'Currency (ISO code)', type: 'text', required: true, maxLength: 3, value: p?.currency },
        { id: 'interval', label: 'Billing interval (months)', type: 'select', options: ['1', '12'], required: true, value: p?.interval_months },
        ...limitFields(p), numField('skus', 'Maximum SKUs per product', p?.max_skus), numField('assets', 'Maximum assets per product', p?.max_assets), reasonField,
      ], buttons: [{ label: 'Save draft version', key: 'save', primary: true }],
      onSubmit: async (_, v) => {
        const code = String(v.code || '').trim().toLowerCase(), currency = String(v.currency || '').trim().toUpperCase();
        if (!/^[a-z][a-z0-9_]{1,49}$/.test(code) || !/^[A-Z]{3}$/.test(currency)) return 'Enter a valid plan code and three-letter currency.';
        await submit('wantiss_import_admin_create_plan', { p_plan_id: operation, p_plan_code: code, p_display_name: String(v.name || '').trim(),
          p_price_minor: integer(v.price, 'Price', 0, 1000000000000), p_currency: currency, p_interval_months: integer(v.interval, 'Interval', 1, 12),
          ...parseLimits(v, false), p_max_skus: integer(v.skus, 'SKUs', 1, 10000), p_max_assets: integer(v.assets, 'Assets', 1, 10000), p_reason: getReason(v) }, 'Draft plan version saved');
      },
    });
  };
  const policy = (b: BudgetView) => form({ title: 'Application policy', sub: 'Opening applications lets verified General owners apply. It cannot activate extraction or a supplier platform.',
    fields: [{ id: 'open', label: 'Accept import applications', type: 'check', value: b.settings.applications_enabled },
      { id: 'cost', label: 'Maximum operation cost (USD)', type: 'text', required: true, value: showUsd(b.settings.max_operation_cost_microusd) }, reasonField],
    buttons: [{ label: 'Save policy', key: 'save', primary: true }],
    onSubmit: async (_, v) => submit('wantiss_import_admin_set_policy', { p_applications_enabled: v.open === true, p_max_operation_cost_microusd: usdMicros(v.cost), p_reason: getReason(v) }, 'Application policy saved'),
  });
  const budget = (kind: 'day' | 'month', row?: BudgetRow) => form({ title: (row ? 'Edit ' : 'Configure ') + kind + ' budget', sub: 'UTC periods. Founder reserve is unavailable to merchants; existing spend and reservations stay intact.',
    fields: [{ id: 'date', label: 'Period start (UTC YYYY-MM-DD)', type: 'date', required: true, value: row?.period_start ?? (kind === 'day' ? utcDay() : utcDay().slice(0, 7) + '-01') },
      { id: 'cap', label: 'Total budget (USD)', type: 'text', required: true, value: row ? showUsd(row.cap_microusd) : undefined },
      { id: 'reserve', label: 'Founder reserve (USD)', type: 'text', required: true, value: row ? showUsd(row.founder_reserve_microusd) : undefined }, reasonField],
    buttons: [{ label: 'Save budget', key: 'save', primary: true }],
    onSubmit: async (_, v) => {
      const date = String(v.date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (row && date !== row.period_start)) return 'Enter a valid period; editing cannot change its date.';
      await submit('wantiss_import_admin_set_budget', { p_kind: kind, p_period_start: date, p_cap_microusd: usdMicros(v.cap), p_founder_reserve_microusd: usdMicros(v.reserve), p_reason: getReason(v) }, 'Budget saved');
    },
  });

  if (!section) return <View><Row><OutlineBtn onPress={()=>go('ecosystem')}>Back</OutlineBtn><Txt mut>Ecosystem / General</Txt></Row><GeneralCategoryAdmin/><GeneralProductTranslationAdmin/><GeneralCommerceAdmin/></View>;
  const count = Array.isArray(data) ? data.length : data?.budgets.length ?? 0;
  return <View>
    <Row><OutlineBtn onPress={() => go('ecosystem')}>Back</OutlineBtn><Txt mut>Ecosystem / General</Txt></Row>
    <Heading title="General" sub="Physical products · Import administration" />
    <GeneralCategoryAdmin/><GeneralProductTranslationAdmin/><GeneralCommerceAdmin/>
    <Chips options={allowedSections} value={section} onChange={selectSection} />
    {FILTERS[section].length > 1 ? <Chips options={FILTERS[section]} value={activeFilter} onChange={v => { setFilter(v); setPage(0); }} /> : null}
    <Row wrap>
      {section !== 'Discounts' && section !== 'Budgets' && section !== 'Jobs' && section !== 'Moderation' && section !== 'Rollout' ? <><SearchInput value={draftSearch} onChangeText={setDraftSearch} placeholder={section === 'Plans' ? 'Search plans' : 'Search business or vendor ID'} /><OutlineBtn disabled={busy} onPress={() => { setSearch(draftSearch.trim().slice(0, 160)); setPage(0); }}>Search</OutlineBtn></> : null}
      <OutlineBtn disabled={busy} onPress={refresh}>Refresh</OutlineBtn>
      {section === 'Plans' && manage ? <Btn disabled={busy || !!current?.error} onPress={() => createPlan()}>Create draft plan</Btn> : null}
    </Row>
    {busy ? <Card><ActivityIndicator /><Txt mut>Loading General records…</Txt></Card> : current?.error ? <Card><Txt>{current.error}</Txt><OutlineBtn onPress={refresh}>Retry</OutlineBtn></Card> : <>
      {section === 'Requests' && Array.isArray(data) ? (data as RequestRow[]).map(r => <Section key={r.id} title={r.business_name} right={<StatusPill label={label(r.status)} />}>
        <Txt mut size={10}>{r.vendor_id || r.business_id} · {r.verification} · {dateText(r.created_at)}</Txt>
        <Txt size={12} style={{ marginTop: 7 }}>{r.purpose}</Txt>
        <Txt mut size={11}>{r.platforms.join(', ')} · {r.estimated_monthly_imports.toLocaleString()} planned imports/month</Txt>
        <Txt mut size={11}>Rights declaration: {r.rights_acknowledged ? 'Confirmed' : 'Not confirmed'} · destination: General</Txt>
        {r.decision_reason ? <Txt size={11} style={{ marginTop: 5 }}>Decision: {r.decision_reason}</Txt> : null}
        {r.access_status ? <Txt size={11}>Import access: {label(r.access_status)}{r.access_reason ? ' · ' + r.access_reason : ''}</Txt> : null}
        {manage && !r.self_business && r.status === 'submitted' ? <Row wrap style={{ marginTop: 8 }}>
          <Btn disabled={r.verification !== 'verified'} onPress={() => review(r, 'approved')}>Approve</Btn>
          <OutlineBtn onPress={() => review(r, 'needs_info')}>Request information</OutlineBtn><OutlineBtn onPress={() => review(r, 'rejected')}>Reject</OutlineBtn>
        </Row> : null}
        {manage && !r.self_business && r.status === 'approved' && r.access_status !== 'revoked' ? <Row wrap style={{ marginTop: 8 }}>
          {r.access_status === 'suspended' ? <OutlineBtn disabled={r.verification !== 'verified'} onPress={() => changeAccess(r, 'approved')}>Restore</OutlineBtn> : r.access_status === 'approved' ? <OutlineBtn onPress={() => changeAccess(r, 'suspended')}>Suspend</OutlineBtn> : null}
          {r.access_status ? <OutlineBtn onPress={() => changeAccess(r, 'revoked')}>Revoke</OutlineBtn> : null}
        </Row> : null}
      </Section>) : null}
      {section === 'Allowances' && Array.isArray(data) ? (data as MerchantRow[]).map(r => {
        const q = r.quota, lifetime = r.lifetime;
        return <Section key={r.business_id} title={r.business_name} right={<StatusPill label={label(r.access_status)} />}>
          <Txt mut size={10}>{r.vendor_id || r.business_id} · {r.verification}</Txt>
          {q ? <View style={{ marginTop: 7, gap: 4 }}>
            <Txt size={11}>{label(q.source)} · {r.active_period ? 'Current' : 'Inactive'} · ends {dateText(q.ends_at)}</Txt>
            <Txt mut size={11}>Imports: {q.import_used} used + {q.import_reserved} reserved / {q.import_limit}</Txt>
            <Txt mut size={11}>Refreshes: {q.refresh_used} + {q.refresh_reserved} / {q.refresh_limit}</Txt>
            <Txt mut size={11}>Uploads: {q.upload_used} + {q.upload_reserved} / {q.upload_limit}</Txt>
            <Txt mut size={11}>Bytes: {q.bytes_used} + {q.bytes_reserved} / {q.bytes_limit}</Txt>
            <Txt mut size={11}>Attempts: {q.attempt_used} / {q.attempt_limit} · concurrency {q.concurrency_limit}</Txt>
          </View> : <Txt mut>No allowance assigned.</Txt>}
          {lifetime ? <Txt size={11}>Lifetime access · {lifetime.status} · {lifetime.import_limit} imports per month</Txt> : null}
          {manage && !r.self_business ? <Row wrap style={{ marginTop: 8 }}>
            {r.access_status === 'approved' && r.verification === 'verified' && !r.active_period && (!lifetime || lifetime.status==='revoked') ? <Btn onPress={() => grant(r)}>Grant trial</Btn> : null}
            {r.access_status==='approved' && r.verification==='verified' && !r.active_period && !lifetime ? <OutlineBtn onPress={()=>grantLifetime(r)}>Grant lifetime</OutlineBtn> : null}
            {lifetime && lifetime.status!=='revoked' ? <OutlineBtn onPress={()=>adjustLifetime(r,lifetime)}>Adjust lifetime limits</OutlineBtn> : null}
            {lifetime?.status==='active' ? <OutlineBtn onPress={()=>lifetimeStatus(r,'suspended')}>Suspend lifetime</OutlineBtn> : lifetime?.status==='suspended' && r.access_status==='approved' ? <OutlineBtn onPress={()=>lifetimeStatus(r,'active')}>Restore lifetime</OutlineBtn> : null}
            {lifetime && lifetime.status!=='revoked' ? <OutlineBtn onPress={()=>lifetimeStatus(r,'revoked')}>Revoke lifetime</OutlineBtn> : null}
            {q?.source === 'trial' && r.active_period && r.access_status === 'approved' ? <OutlineBtn onPress={() => adjust(r, q)}>Adjust limits</OutlineBtn> : null}
            {q?.source === 'trial' && !q.revoked_at && r.active_period ? <OutlineBtn onPress={() => revoke(r, q)}>Revoke trial</OutlineBtn> : null}
          </Row> : null}
        </Section>;
      }) : null}
      {section === 'Plans' && Array.isArray(data) ? (data as PlanRow[]).map(p => <Section key={p.id} title={p.display_name + ' · v' + p.version} right={<StatusPill label={p.available ? 'Published' : 'Unpublished'} />}>
        <Txt mut size={11}>{p.plan_code} · {(p.price_minor/100).toFixed(2)} {p.currency} / {p.interval_months} month(s)</Txt>
        <Txt size={11}>Imports {p.import_limit} · Refreshes {p.refresh_limit} · Uploads {p.upload_limit}</Txt>
        <Txt size={11}>Bytes {p.upload_bytes_limit} · Attempts {p.attempt_limit} · Concurrent {p.concurrency_limit}</Txt>
        <Txt size={11}>SKUs {p.max_skus} · Assets {p.max_assets}</Txt>
        {manage ? <Row wrap style={{marginTop:8}}><OutlineBtn onPress={() => createPlan(p)}>Change price / new version</OutlineBtn><OutlineBtn onPress={()=>publishPlan(p)}>{p.available?'Unpublish':'Publish'}</OutlineBtn>{p.available?<OutlineBtn onPress={()=>createDiscount(p)}>Add discount</OutlineBtn>:null}</Row> : null}
      </Section>) : null}
      {section === 'Discounts' && Array.isArray(data) ? (data as DiscountRow[]).map(d=><Section key={d.id} title={d.display_name+' · v'+d.version} right={<StatusPill label={!d.enabled?'Disabled':Date.parse(d.ends_at)<=Date.now()?'Expired':Date.parse(d.starts_at)>Date.now()?'Scheduled':'Active'}/>}>
        <Txt>{d.discount_type==='percent'?(d.discount_value/100)+'% off':(d.discount_value/100).toFixed(2)+' '+d.currency+' off'} · {d.discount_cycles} billing cycle(s)</Txt><Txt mut size={11}>{dateText(d.starts_at)} – {dateText(d.ends_at)}</Txt>
        {manage&&d.enabled?<OutlineBtn onPress={()=>disableDiscount(d)}>Disable discount</OutlineBtn>:null}
      </Section>) : null}
      {section === 'Moderation' && Array.isArray(data) ? (data as ReviewRow[]).map(r=><ProductReview key={r.id} row={r} manage={manage} onDecision={decision=>decideProduct(r,decision)}/>) : null}
      {section === 'Rollout' && Array.isArray(data) ? <Section title="Rollout readiness">
        {(data as ReadinessRow[]).map(r=><Row key={r.id}><Txt mut size={11}>{label(r.key)}</Txt><Txt size={11}>{r.value}</Txt></Row>)}
        <Txt mut size={11}>Actual launch remains separately gated. No payment, extraction, catalogue or pilot is enabled by this view.</Txt>
        {manage?<OutlineBtn onPress={()=>form({title:'Stop importer pilot',sub:'Stops applications and new source work without deleting drafts or accounting history.',fields:[reasonField],buttons:[{label:'Stop pilot',key:'save',primary:true}],onSubmit:async(_,v)=>submit('wantiss_import_admin_stop_pilot',{p_reason:getReason(v)},'Pilot stopped')})}>Stop importer pilot</OutlineBtn>:null}
        {manage?<OutlineBtn onPress={()=>form({title:'Pilot merchant allowlist',sub:'Requires separate approved import access; this does not enable extraction or grant quota.',fields:[{id:'business',label:'Business UUID',type:'text',required:true},{id:'enabled',label:'Enable for this merchant (true/false)',type:'text',required:true},reasonField],buttons:[{label:'Save allowlist',key:'save',primary:true}],onSubmit:async(_,v)=>{if(!['true','false'].includes(String(v.enabled)))return 'Enter true or false.';await submit('wantiss_import_admin_pilot_merchant',{p_business_id:String(v.business),p_enabled:v.enabled==='true',p_reason:getReason(v)},'Pilot allowlist saved');}})}>Manage allowlist</OutlineBtn>:null}
      </Section> : null}
      {section === 'Jobs' && Array.isArray(data) ? (data as JobRow[]).map(j => <Section key={j.id} title={j.business_name} right={<StatusPill label={label(j.state)} />}>
        <Txt mut size={10}>{j.platform} · {j.source_product_id} · {dateText(j.created_at)}</Txt>
        <Txt selectable mut size={10}>{jobReferenceCopy[locale]} · {j.id}</Txt>
        <Txt size={11}>{j.cache_hit ? 'Cache hit' : 'Attempt ' + j.attempt_no} · {j.reservation_state}{j.cancellation_requested ? ' · Cancellation requested' : ''}</Txt>
        <Txt size={11}>Reserved cap: ${showUsd(j.reserved_cap_microusd)} · Actual: {j.actual_cost_microusd === null ? 'Unconfirmed' : showUsd(j.actual_cost_microusd) + ' USD'}</Txt>
        {j.error_code ? <Txt mut size={11}>{label(j.error_code)}</Txt> : null}
        {j.state === 'reconcile' ? <Txt size={11}>Reconciliation required. No automatic redispatch; reservation is held.</Txt> : null}
      </Section>) : null}
      {section === 'Budgets' && data && !Array.isArray(data) ? <>
        <Section title="Application policy">
          <Txt size={11}>Applications: {data.settings.applications_enabled ? 'Open' : 'Closed'}</Txt><Txt size={11}>Extraction: {data.settings.imports_enabled ? 'Enabled' : 'Disabled'}</Txt>
          <Txt mut size={11}>Operation cost cap: ${showUsd(data.settings.max_operation_cost_microusd)} USD</Txt>
          {manage ? <OutlineBtn style={{ marginTop: 8 }} onPress={() => policy(data)}>Edit policy</OutlineBtn> : null}
        </Section>
        <Section title="Provider budgets" right={<Pill>USD · UTC</Pill>}>
          {manage ? <Row wrap><OutlineBtn onPress={() => budget('day')}>Configure day</OutlineBtn><OutlineBtn onPress={() => budget('month')}>Configure month</OutlineBtn></Row> : null}
          <Txt mut size={11}>Day and month ceilings both apply. No Apify charges are initiated by this screen.</Txt>
        </Section>
        {data.budgets.map(b => <Section key={b.kind + ':' + b.period_start} title={label(b.kind) + ' · ' + b.period_start}>
          <Txt size={11}>Cap ${showUsd(b.cap_microusd)} · Founder reserve ${showUsd(b.founder_reserve_microusd)}</Txt>
          <Txt size={11}>Spent ${showUsd(b.spent_microusd)} · Reserved ${showUsd(b.reserved_microusd)}</Txt>
          <Txt size={11}>Remaining ${showUsd(Math.max(0, b.cap_microusd - b.founder_reserve_microusd - b.spent_microusd - b.reserved_microusd))}</Txt>
          {manage && b.period_start >= (b.kind === 'day' ? utcDay() : utcDay().slice(0, 7) + '-01') ? <OutlineBtn onPress={() => budget(b.kind, b)}>Edit</OutlineBtn> : null}
        </Section>)}
      </> : null}
      {!count ? <Card><Txt mut>{section === 'Budgets' ? 'No budgets configured.' : 'No records match this view.'}</Txt></Card> : null}
      <Row>{page > 0 ? <OutlineBtn onPress={() => setPage(v => v - 1)}>Previous</OutlineBtn> : null}{count === PAGE_LIMIT ? <OutlineBtn onPress={() => setPage(v => v + 1)}>Next</OutlineBtn> : null}</Row>
    </>}
  </View>;
}



function ProductReview({row:r,manage,onDecision}:{row:ReviewRow;manage:boolean;onDecision:(decision:'approved'|'rejected')=>void}) {
  const [assets,setAssets]=useState<{id:string;url:string|null}[]|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
  const [loaded,setLoaded]=useState<string[]>([]),[skuPage,setSkuPage]=useState(0);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const load = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    setAssets(null);
    setLoaded([]);
    try {
      const media = await reviewMedia(r.id, controller.signal);
      if (!controller.signal.aborted) setAssets(media);
    } catch {
      if (!controller.signal.aborted) setError('Could not load private review photos. Try again.');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  };
  const allVisible = !loading && !!assets?.length && assets.every(asset => !!asset.url && loaded.includes(asset.id));
  return <Section title={r.title} right={<StatusPill label={r.status}/>}>
    <Txt mut size={11}>{r.business_name} · {r.category} · {r.currency} {(r.price_minor/100).toFixed(2)}</Txt>
    <Txt size={12}>{r.description}</Txt>
    <Txt mut size={11}>Market {r.market_id} · Rights {r.rights_confirmed?'confirmed':'not confirmed'} · Weight {r.weight_grams??'Unknown'} g</Txt>
    <Txt size={11}>{r.sku_count? r.sku_count+' variants': 'Stock '+String(r.stock??'Unknown')}</Txt>
    {r.skus.slice(skuPage*30,skuPage*30+30).map((x,i)=><Txt key={i} size={11}>{x.name} · {r.currency} {(x.price_minor/100).toFixed(2)} · Stock {x.stock}</Txt>)}
    {r.sku_count>30?<Row>{skuPage>0?<OutlineBtn onPress={()=>setSkuPage(v=>v-1)}>Previous variants</OutlineBtn>:null}{(skuPage+1)*30<r.sku_count?<OutlineBtn onPress={()=>setSkuPage(v=>v+1)}>Next variants</OutlineBtn>:null}</Row>:null}
    <OutlineBtn disabled={loading} onPress={load}>{loading?'Loading photos…':'Load private photos'}</OutlineBtn>
    {error?<Txt mut>{error}</Txt>:null}
    {assets?.map(a=>a.url?<Image key={a.id} source={{uri:a.url}} style={{width:'100%',height:220,marginTop:8}} resizeMode="contain" onLoad={()=>setLoaded(v=>v.includes(a.id)?v:[...v,a.id])} onError={()=>setLoaded(v=>v.filter(id=>id!==a.id))}/>:<Txt key={a.id} mut>Photo unavailable</Txt>)}
    {manage?<Row wrap><OutlineBtn disabled={!allVisible} onPress={()=>onDecision('approved')}>Approve product</OutlineBtn><OutlineBtn onPress={()=>onDecision('rejected')}>Reject product</OutlineBtn></Row>:null}
  </Section>;
}


