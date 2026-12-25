import {useEffect, useState} from 'react';
import {ActivityIndicator, View} from 'react-native';
import {supabase} from '../../lib/supabase';
import {hasServerPermission, session} from '../../state/access';
import {useDb} from '../../state/db';
import {Section} from '../../ui/Card';
import {OutlineBtn, Row} from '../../ui/Controls';
import {ListRows} from '../../ui/Lists';
import {Txt} from '../../ui/Txt';

type Cursor = {before: string; id: string};
type Booking = {
  id: string;
  listing_id: string;
  business_id: string | null;
  title: string;
  start_at: string;
  end_at: string;
  status: string;
  currency: string | null;
  total: number | null;
  created_at: string;
};

const pageSize = 50;
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const isId = (value: unknown) => typeof value === 'string' && uuid.test(value);
const isDate = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));

function isBooking(value: unknown): value is Booking {
  const row = value as Booking | null;
  return !!row && isId(row.id) && isId(row.listing_id) && (row.business_id === null || isId(row.business_id))
    && typeof row.title === 'string' && !!row.title.trim() && typeof row.status === 'string' && !!row.status
    && isDate(row.start_at) && isDate(row.end_at) && isDate(row.created_at)
    && (row.currency === null || (typeof row.currency === 'string' && /^[A-Z]{3}$/.test(row.currency)))
    && (row.total === null || (typeof row.total === 'number' && Number.isFinite(row.total)));
}

async function readBookings(cursor: Cursor | null, signal: AbortSignal) {
  const {data, error} = await supabase.rpc('stayz_admin_booking_page', {
    p_before: cursor?.before ?? null,
    p_cursor: cursor?.id ?? null,
  }).abortSignal(signal);
  if (error || !Array.isArray(data) || data.length > pageSize + 1 || !data.every(isBooking)
    || new Set(data.map(row => row.id)).size !== data.length) {
    throw new Error('Could not load Stayz bookings.');
  }

  const rows = data.slice(0, pageSize).map(({
    id, listing_id, business_id, title, start_at, end_at, status, currency, total, created_at,
  }) => ({id, listing_id, business_id, title, start_at, end_at, status, currency, total, created_at}));
  return {rows, hasNext: data.length > pageSize};
}

export function StayzBookingReview() {
  useDb();
  const staff = session.userId;
  if (!staff || !hasServerPermission('ecosystem', 'view')) {
    return <Section title="Bookings"><Txt mut>Ecosystem access is required to view Stayz bookings.</Txt></Section>;
  }
  return <StaffBookingPages key={staff} staff={staff}/>;
}

function StaffBookingPages({staff}: {staff: string}) {
  const [target, setTarget] = useState<{path: (Cursor | null)[]}>({path: [null]});
  const [result, setResult] = useState<{target: typeof target; data: Awaited<ReturnType<typeof readBookings>> | null}>();
  const [expanded, setExpanded] = useState<string>();
  const data = result?.target === target ? result.data : undefined;
  const boundary = data?.rows.at(-1);

  useEffect(() => {
    const controller = new AbortController();
    const current = () => session.userId === staff && hasServerPermission('ecosystem', 'view');
    const deadline = setTimeout(() => {
      if (current()) setResult({target, data: null});
      controller.abort();
    }, 12000);
    void readBookings(target.path.at(-1) ?? null, controller.signal).then(rows => {
      if (current() && !controller.signal.aborted) setResult({target, data: rows});
    }).catch(() => {
      if (current() && !controller.signal.aborted) setResult({target, data: null});
    }).finally(() => clearTimeout(deadline));
    return () => { clearTimeout(deadline); controller.abort(); };
  }, [staff, target]);

  function openPage(path: (Cursor | null)[]) {
    setExpanded(undefined);
    setTarget({path});
  }

  return <Section title="Bookings" right={<OutlineBtn onPress={() => openPage(target.path)}>Refresh bookings</OutlineBtn>}>
    {data === undefined ? <ActivityIndicator accessibilityLabel="Loading Stayz bookings"/> :
      data === null ? <Txt>Could not load Stayz bookings. Refresh to try again.</Txt> : <>
        {data.rows.length ? <Txt mut>Booking times use this device’s time zone.</Txt> : null}
        <ListRows empty="No Stayz bookings on this page." rows={data.rows.map(booking => ({
          key: booking.id,
          main: expanded === booking.id ? <View>
            <Txt weight={600}>{booking.title}</Txt>
            <Txt>Booking · {booking.id}</Txt>
            <Txt>Property · {booking.listing_id}</Txt>
            {booking.business_id ? <Txt>Workspace · {booking.business_id}</Txt> : null}
            <Txt>{new Date(booking.start_at).toLocaleString()} – {new Date(booking.end_at).toLocaleString()}</Txt>
            {booking.total !== null && booking.currency ? <Txt>Total · {booking.currency} {booking.total.toFixed(2)}</Txt> : null}
          </View> : booking.title,
          sub: expanded === booking.id ? undefined : booking.id,
          right: booking.status.replaceAll('_', ' '),
          onPress: () => setExpanded(value => value === booking.id ? undefined : booking.id),
        }))}/>
      </>}
    <Row wrap>
      {target.path.length > 1 ? <OutlineBtn onPress={() => openPage(target.path.slice(0, -1))}>Previous bookings</OutlineBtn> : null}
      {data?.hasNext && boundary ? <OutlineBtn onPress={() =>
        openPage([...target.path, {before: boundary.created_at, id: boundary.id}])}>Next bookings</OutlineBtn> : null}
    </Row>
  </Section>;
}
