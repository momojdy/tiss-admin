import { View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { db, mny, useDb } from '../state/db';
import { canViewServiceHub, serviceHubName } from '../state/access';
import { Section } from '../ui/Card';
import { OutlineBtn, StatusPill } from '../ui/Controls';
import { ListRows } from '../ui/Lists';
import { DrawerBody, useOverlay } from '../ui/Overlay';
import { useToast } from '../ui/Toast';
import { Txt } from '../ui/Txt';
import { AppIcon } from '../ui/AppIcon';
import { useTheme } from '../theme/ThemeContext';
import { shareCsv } from '../lib/csv';
import { drawers } from './registry';
import { useNav } from '../shell/Nav';
import { findById } from '../lib/findById';
import { FinanceAvailabilityNotice } from '../screens/finance/FinanceAvailabilityNotice';


function Receipt({ id }: { id: string }) {
  const { c } = useTheme();
  const x = findById(db.INV, id)!;
  const pd = x.s === 'Completed';
  const note = x.s === 'Failed' ? 'This payment failed and was not charged.' : x.rq > 0 ? `A refund request for ${mny(x.rq)} is pending.` : x.s === 'Pending' ? 'Awaiting settlement.' : '';
  const Cell = ({ k, v, sub }: { k: string; v: string; sub?: string }) => (
    <View style={{ flex: 1 }}><Txt size={9.5} mut>{k}</Txt><Txt size={10.1} weight={600}>{v}</Txt>{sub ? <Txt size={10.1}>{sub}</Txt> : null}</View>
  );
  const Line = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, ...(strong ? { borderTopWidth: 2, borderTopColor: c.ink, marginTop: 4, paddingTop: 6 } : null) }}>
      <Txt size={10.1} weight={strong ? 600 : 400}>{k}</Txt><Txt size={10.1} weight={strong ? 600 : 400}>{v}</Txt>
    </View>
  );
  return (
    <View style={{ backgroundColor: c.card, borderRadius: 18, padding: 14, marginVertical: 10, shadowColor: '#3c321e', shadowOpacity: 0.08, shadowRadius: 9, shadowOffset: { width: 0, height: 6 }, elevation: 2 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 25, height: 25, borderRadius: 8, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}><Txt size={15.8} weight={500} color={c.on}>W</Txt></View>
          <Txt size={16.8} weight={500}>wantiss</Txt>
        </View>
        <View style={{ alignItems: 'flex-end' }}><Txt size={9.5} mut>RECEIPT</Txt><Txt size={10.1} weight={600}>{id}</Txt></View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}><Cell k="USER" v={x.u} sub="Wantiss customer" /><Cell k="FEATURE" v={x.f} sub={'Linked record ' + id.slice(-4)} /></View>
      <View style={{ flexDirection: 'row', gap: 18, marginVertical: 10 }}><Cell k="Created" v={x.d} /><Cell k="Currency" v="USD" /><Cell k="Method" v="Wallet" /></View>
      <View style={{ borderTopWidth: 1, borderTopColor: c.bd }}>
        <Line k={x.f} v={mny(x.a)} /><Line k="Platform fee" v="$0" /><Line k="Approved refund requests" v={mny(x.ref)} /><Line k={pd ? 'Total paid' : 'Total'} v={mny(x.a)} strong />
      </View>
      {pd && !x.ref ? (
        <View style={{ position: 'absolute', left: 14, bottom: 58, transform: [{ rotate: '-8deg' }], borderRadius: 8, borderWidth: 2, borderColor: c.gr, paddingHorizontal: 12, paddingVertical: 2, opacity: 0.85 }}>
          <Txt size={21} weight={600} ls={2} color={c.gr}>PAID</Txt>
        </View>
      ) : null}
      {note ? <Txt size={9.5} mut style={{ marginTop: 8 }}>{note}</Txt> : null}
    </View>
  );
}

export function TransactionDrawer({ id, close }: { id: string; close: () => void }) {
  useDb();
  const x = findById(db.INV, id)!;
  const toast = useToast();
  const { closeAll } = useOverlay();
  const nav = useNav();
  const hub = serviceHubName(x.f);

  const copy = async (text: string, msg: string) => { await Clipboard.setStringAsync(text); toast(msg); };
  const receipt = async () => {
    const ok = await shareCsv(id + '-receipt.csv', [['Reference', id], ['Feature', x.f], ['User', x.u], ['Date', x.d], ['Amount', x.a], ['Status', x.s]]);
    toast(ok ? 'Receipt ready to share' : 'Sharing is not available on this device');
  };
  const actions = (
    <>
      <OutlineBtn onPress={() => copy(id, 'Reference copied')}>Copy reference</OutlineBtn>
      <OutlineBtn onPress={receipt}><View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><AppIcon name="download" size={12} />Receipt</View></OutlineBtn>
    </>
  );
  return (
    <DrawerBody title={id} onClose={close} actions={actions}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 4, marginBottom: 8, flexWrap: 'wrap' }}>
        <StatusPill label={x.s} /><Txt size={10.6}>{x.f}</Txt><Txt size={10.6} mut>{mny(x.a)}</Txt>
      </View>
      <Receipt id={id} />
      <Section title="Timeline"><ListRows rows={x.log.slice().reverse().map((l) => ({ main: l[1], right: l[0] }))} /></Section>
      {hub && canViewServiceHub(hub) ? <ListRows rows={[{ main: 'Open related service', right: <AppIcon name="chevron-right" size={12} />, onPress: () => { closeAll(); nav.go('hub', { hub }); } }]} /> : null}
    </DrawerBody>
  );
}

function UnavailableFinanceDrawer({ title, close }: { title: string; close: () => void }) {
  return <DrawerBody title={title} onClose={close}><FinanceAvailabilityNotice /></DrawerBody>;
}

drawers.inv = (id, close) => <TransactionDrawer id={id} close={close} />;
drawers.stl = (_id, close) => <UnavailableFinanceDrawer title="Settlement" close={close} />;
drawers.pay = (_id, close) => <UnavailableFinanceDrawer title="Payout" close={close} />;
drawers.rec = (_id, close) => <UnavailableFinanceDrawer title="Reconciliation exception" close={close} />;
drawers.rfd = (id, close) => <TransactionDrawer id={id} close={close} />;
