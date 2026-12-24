import { useWantissLanguage } from '../../lib/wantissLanguage';
import { operationalText } from '../../lib/operationalCopy';
import { ScrollView, View } from 'react-native';
import { bump, dataMode, db, ui, useDb } from '../../state/db';
import { can,hasServerPermission } from '../../state/access';
import {MessageReports} from './MessageReports';
import { REQ, useGuard } from '../../state/requirements';
import { useNav } from '../../shell/Nav';
import { useOpen } from '../../overlays/registry';
import { useAssignWork } from '../../overlays/ApplicationDrawers';
import { Section } from '../../ui/Card';
import { Btn, Chips, CountTag, Dot, Pill, Row, SearchInput, StatusPill } from '../../ui/Controls';
import { Deal } from '../../ui/Deal';
import { Heading } from '../../ui/Heading';
import { AppIcon } from '../../ui/AppIcon';
import { ListRows, Small, Table } from '../../ui/Lists';
import { Card } from '../../ui/Card';
import { Txt } from '../../ui/Txt';
import { useTheme } from '../../theme/ThemeContext';
import { STATUS_TONE } from '../../theme/tokens';
import { AdminSnapshotBoundary } from '../../ui/AdminSnapshotBoundary';

const waiting = () => db.APPS.filter((a) => a.st < 3);
const over48 = () => waiting().filter((a) => a.age >= 2);
const pendingDocs = () => waiting().reduce((n, a) => n + a.d.filter((x) => x[1] === 'pending').length, 0);

const rows = () => {
  const q = String(ui.oq).toLowerCase();
  return db.APPS.filter((a) => (!q || (a.n + a.id + a.s + a.o).toLowerCase().includes(q)) && (ui.o48 !== 1 || (a.st < 3 && a.age >= 2)) && (ui.ou !== 1 || (a.o === 'Unassigned' && a.st < 3)));
};

export function OperationsScreen() {
  useDb();
  const {locale}=useWantissLanguage();
  const t=(s:string,values?:Record<string,string|number>)=>operationalText(locale,s,values);
  const { go } = useNav();
  const open = useOpen();
  const guard = useGuard();
  const assignWork = useAssignWork();
  const { c } = useTheme();
  const w = waiting();
  const list = rows();
  const set = (k: string, v: unknown) => { ui[k] = v; bump(); };

  const board = () => {
    const col = (i: number, tone: string, title: string, sub: string, deal: 'y' | 'g' | 'o') => {
      const l = list.filter((a) => a.st === i);
      return (
        <View key={i} style={{ width: 168, backgroundColor: c.card, borderRadius: 22, padding: 10, paddingHorizontal: 8, borderWidth: 1, borderColor: c.bd, minHeight: 420 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Dot color={tone} /><Txt size={11.2} weight={500}>{t(title)}</Txt><CountTag n={l.length} /></View>
          <Txt size={9.5} mut style={{ marginLeft: 11, marginTop: 1, marginBottom: 7 }}>{t(sub)}</Txt>
          <View style={{ gap: 7 }}>
            {l.length ? l.map((a) => (
              <Deal key={a.id} tone={deal} top={t('Waiting {days}d',{days:a.age})} title={a.n} sub={a.s} value={t('{count} of 3 docs',{count:a.d.filter(x=>x[1]==='verified').length})} meta={a.o==='Unassigned'?t('Unassigned'):a.o} onPress={() => open('app', a.id)} />
            )) : <Txt size={12} mut style={{ padding: 8 }}>{t('Nothing here.')}</Txt>}
          </View>
        </View>
      );
    };
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginRight: -10 }}>
        {col(0, 'ye', 'Submitted', 'oldest first', 'y')}{col(1, 'gr', 'In review', 'documents being reviewed', 'g')}{col(2, 'or', 'Needs info', 'waiting on applicant', 'o')}
      </ScrollView>
    );
  };

  const reportAccess=dataMode==='live'&&hasServerPermission('operations','view');
  const body = () => {
    if(ui.ov==='Message reports')return reportAccess?<MessageReports locale={locale} translate={t}/>:null;
    if (ui.ov === 'Board') return board();
    if (ui.ov === 'List') {
      const l = list.filter((a) => a.st < 3).sort((a, b) => b.age - a.age);
      return l.length ? (
        <Table columns={[{ title: t('Business'), flex: 1.6 }, { title: t('Stage'), flex: 1.2 }, { title: t('Age'), flex: 0.6 }, { title: t('Reviewer'), flex: 1 }]}
          rows={l.map((a) => ({ key: a.id, onPress: () => open('app', a.id), cells: [<View key="b"><Txt size={9.5} weight={600}>{a.n}</Txt><Small>{a.id + ' · ' + a.s}</Small></View>, <StatusPill key="s" label={db.STG[a.st]} displayLabel={t(db.STG[a.st])} small />, t('{days}d',{days:a.age}), a.o==='Unassigned'?t('Unassigned'):a.o] }))} />
      ) : <Txt size={12} mut align="center" style={{ paddingVertical: 14 }}>{t('No applications match.')}</Txt>;
    }
    if (ui.ov === 'Documents') {
      const l: [(typeof db.APPS)[number], [string, string], number][] = [];
      list.filter((a) => a.st < 3).forEach((a) => a.d.forEach((d, i) => { if (d[1] !== 'verified') l.push([a, d, i]); }));
      return l.length ? <ListRows rows={l.map((x) => ({ key: x[0].id + x[2], main: x[0].n, sub: x[1][0], right: <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><StatusPill label={x[1][1]} displayLabel={t(x[1][1])} /><AppIcon name="chevron-right" size={12} /></View>, onPress: () => open('app', x[0].id) }))} /> : <Txt size={12} mut>{waiting().some((a) => a.d.length === 0) ? t('No submitted documents are waiting for review. Open an application to see missing requirements.') : t('No submitted documents are awaiting review.')}</Txt>;
    }
    const closed = list.filter((a) => a.st >= 3);
    return closed.length ? <ListRows rows={closed.map((a) => ({ key: a.id, main: a.n, sub: a.id + ' · ' + a.s, right: <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><StatusPill label={db.STG[a.st]} displayLabel={t(db.STG[a.st])} tone={STATUS_TONE[db.STG[a.st]]} /><AppIcon name="chevron-right" size={12} /></View>, onPress: () => open('app', a.id) }))} /> : <Txt size={12} mut>{t('No closed applications.')}</Txt>;
  };

  return (
    <AdminSnapshotBoundary domain="operations"><View>
      <Heading title={t("Operations Queue")} kpis={[
        { icon: 'clock-alert', value: w.length, label: t('Waiting for review'), onPress: () => go('operations', { ov: 'Board', o48: 0, ou: 0 }) },
        { icon: 'file-pen', value: pendingDocs(), label: t('Documents to verify'), onPress: () => go('operations', { ov: 'Documents' }) },
        { icon: 'clipboard-list', value: over48().length, label: t('Over 48 hours'), tag: t('oldest {days}d',{days:Math.max(0, ...w.map((a) => a.age))}), tone: 'r', onPress: () => go('operations', { ov: 'List', o48: 1 }) },
      ]} />
      {ui.ov!=='Message reports'?<Row><SearchInput value={ui.oq} onChangeText={(v) => set('oq', v)} placeholder={t("Search business, reviewer, service")} /></Row>:null}
      <Chips options={reportAccess?['Board', 'List', 'Documents', 'Closed','Message reports']:['Board','List','Documents','Closed']} value={ui.ov} onChange={(v) => set('ov', v)} labelFor={t} />
      {ui.ov!=='Message reports'?<Row wrap>
        {can(...REQ.review) ? <Btn onPress={guard(REQ.review, assignWork)}>{t('+ Assign')}</Btn> : null}
        {ui.o48 === 1 ? <Pill on onPress={() => set('o48', 0)}>{t('Clear over-48h filter')}</Pill> : null}
        {ui.ou === 1 ? <Pill on onPress={() => set('ou', 0)}>{t('Clear unassigned filter')}</Pill> : null}
      </Row>:null}
      {body()}
    </View></AdminSnapshotBoundary>
  );
}
