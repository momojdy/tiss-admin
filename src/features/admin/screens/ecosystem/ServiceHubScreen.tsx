import { GeneralImportAdminScreen } from '../general/GeneralImportAdminScreen';
import { View } from 'react-native';
import { canViewServiceHub } from '../../state/access';
import { db, ui, useDb } from '../../state/db';
import { useNav } from '../../shell/Nav';
import { useOpen } from '../../overlays/registry';
import { Section, Card } from '../../ui/Card';
import { Heading } from '../../ui/Heading';
import { AppIcon } from '../../ui/AppIcon';
import { Pill, Row, StatusPill } from '../../ui/Controls';
import { ListRows } from '../../ui/Lists';
import { Txt } from '../../ui/Txt';
import { useOpenModule } from './useOpenModule';
import { GOODIES_MODULES } from '../goodies/modules';

export function ServiceHubScreen() {
  useDb();
  const { go } = useNav();
  const open = useOpen();
  const openModule = useOpenModule();
  const selectedHub = db.SVC.find((row) => row[0] === ui.hub);
  const service = selectedHub ?? db.SVC[0];
  const serviceName = service[0];
  if (serviceName === 'General') {
    return canViewServiceHub(serviceName) ? <GeneralImportAdminScreen /> : <Card><Txt size={12}>General import operations require an explicit importer permission.</Txt></Card>;
  }
  if (serviceName === 'Konsoliss' && !canViewServiceHub(serviceName)) {
    return <Card><Txt size={12}>Konsoliss operations are restricted to Super Admin. Authorized content editors can edit Konsoliss under Content Studio.</Txt></Card>;
  }
  const modules = serviceName === 'Goodies'
    ? [...GOODIES_MODULES]
    : (db.MOD[serviceName] || 'Overview|Configuration').split('|');
  const isPreOrder = service[5] === 'Pre-order';
  const serviceTransactions = db.INV.filter((tx) =>
    tx.f.toLowerCase().includes(serviceName.toLowerCase()) ||
    (serviceName === 'Top up' && /top.?up/i.test(tx.f)),
  );
  const banners = db.BN.filter((banner) => banner.svc === serviceName);

  return (
    <View>
      <Row style={{ marginBottom: 4 }}>
        <Pill onPress={() => go('ecosystem')}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><AppIcon name="arrow-left" size={12} /><Txt size={9.5}>Back</Txt></View></Pill>
        <Txt size={10.6} mut>{'Ecosystem / ' + serviceName}</Txt>
      </Row>
      <Heading title={serviceName + '\nService hub'} sub={service[1] !== 'Active service' ? service[1] : undefined} kpis={[
        { icon: 'activity', value: serviceTransactions.length, label: 'Transactions matched', onPress: () => go('finance') },
        { icon: 'clipboard-list', value: '—', label: 'Applications by service', onPress: () => go('operations') },
        { icon: 'pie-chart', value: '—', label: 'Service health' },
      ]} />
      {isPreOrder ? <Card><Txt size={11.5} mut>Pre-order is directory metadata. Launch readiness and activity metrics are not reported as live until an authorized service-health endpoint is connected.</Txt></Card> : null}
      <Section title="Modules">
        <ListRows rows={modules.map((module) => ({
          key: module,
          main: module,
          right: <AppIcon name="chevron-right" size={12} />, 
          onPress: () => openModule(serviceName, module),
        }))} />
      </Section>
      <Section title="Content for this service">
        <ListRows
          empty="Not connected yet."
          rows={banners.map((banner) => ({
            key: banner.id,
            main: banner.t,
            right: <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><StatusPill label={banner.st} /><AppIcon name="chevron-right" size={12} /></View>,
            onPress: () => open('ban', banner.id),
          }))}
        />
      </Section>
      <Card>
        <Txt size={10.1} weight={500}>Workspace boundary</Txt>
        <Txt size={9.5} mut lh={1.4} style={{ marginTop: 5 }}>Only connected actions can change live data.</Txt>
      </Card>
    </View>
  );
}
