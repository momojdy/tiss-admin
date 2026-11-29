import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Pressable, Text, TextInput, View} from 'react-native';

type Room = {id?: string; name: string; qty: number; sleeps: number; price: number; hourlyPrice: number; dayPrice: number; extendedPrice: number; active: boolean};
type Props = {listingId: string; rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>; canEdit: boolean; color: string; border: string; onSaved?: () => void};
const fields = [['name', 'Room type name'], ['qty', 'Number of rooms'], ['sleeps', 'Guests per room'], ['price', 'Nightly rate (USD)'], ['hourlyPrice', 'Hourly rate (USD)'], ['dayPrice', 'Day-use rate (USD)'], ['extendedPrice', 'Weekly rate (USD)']] as const;
const blank = (): Room => ({name: '', qty: 1, sleeps: 2, price: 0, hourlyPrice: 0, dayPrice: 0, extendedPrice: 0, active: true});

function RoomButton({label, onPress, disabled = false, color, border}: {label: string; onPress: () => void; disabled?: boolean; color: string; border: string}) {
  return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={{padding: 12, borderWidth: 1, borderColor: border, borderRadius: 8, opacity: disabled ? 0.5 : 1}}><Text style={{color}}>{label}</Text></Pressable>;
}

export function StayzRoomEditor({listingId, rpc, canEdit, color, border, onSaved}: Props) {
  const [open, setOpen] = useState(false);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const version = useRef(0);
  const load = useCallback(async () => {
    if (lock.current) return;
    const id = ++version.current;
    setLoading(true);
    setError('');
    try {
      const rows = await rpc('stayz_room_types', {p_listing: listingId});
      if (!Array.isArray(rows)) throw new Error();
      if (id === version.current) setRooms(rows);
    } catch {
      if (id === version.current) setError('Room types could not load. Try again.');
    } finally {
      if (id === version.current) setLoading(false);
    }
  }, [listingId, rpc]);
  useEffect(() => {
    if (open) void load();
    return () => { version.current += 1; };
  }, [load, open]);

  const choose = (room: Room) => {
    setForm(Object.fromEntries(Object.entries(room).map(([key, value]) => [key, String(value)])));
    setEnabled(room.active);
    setError('');
  };
  const save = async () => {
    if (lock.current || !canEdit) return;
    lock.current = true;
    const id = ++version.current;
    setBusy(true);
    setError('');
    try {
      const room: Record<string, unknown> = {name: form.name?.trim(), active: enabled};
      if (form.id) room.id = form.id;
      for (const key of ['qty', 'sleeps', 'price', 'hourlyPrice', 'dayPrice', 'extendedPrice']) {
        const value = Number(form[key]);
        if (!Number.isFinite(value) || value < 0) throw new Error();
        room[key] = value;
      }
      const rows = await rpc('stayz_save_room_type', {p_listing: listingId, p_room: room});
      if (!Array.isArray(rows)) throw new Error();
      if (id !== version.current) return;
      setRooms(rows);
      setForm({});
      onSaved?.();
    } catch {
      if (id === version.current) setError('Room changes could not be confirmed. Check prices, quantities and active bookings, then reload.');
    } finally {
      lock.current = false;
      if (id === version.current) setBusy(false);
    }
  };
  const appearance = {color, border};
  return <View style={{gap: 10}}>
    <RoomButton {...appearance} label={open ? 'Close room types' : 'Room types'} onPress={() => setOpen(!open)} disabled={busy}/>
    {open ? <>
      {loading ? <ActivityIndicator/> : null}
      {error ? <Text accessibilityRole="alert" style={{color}}>{error}</Text> : null}
      <RoomButton {...appearance} label="Reload room types" onPress={() => void load()} disabled={busy || loading}/>
      {!loading && !error && !rooms.length ? <Text style={{color}}>No room types.</Text> : null}
      {rooms.map(room => <View key={room.id} style={{gap: 6}}>
        <Text style={{color}}>{room.name} · {room.qty} rooms · {room.sleeps} guests each · USD {room.price}/night · {room.active ? 'Active' : 'Disabled'}</Text>
        {canEdit ? <RoomButton {...appearance} label={'Edit ' + room.name} onPress={() => choose(room)} disabled={busy || loading}/> : null}
      </View>)}
      {canEdit ? <RoomButton {...appearance} label="Add room type" onPress={() => choose(blank())} disabled={busy || loading}/> : null}
      {canEdit && Object.keys(form).length ? <>
        {fields.map(([key, label]) => <View key={key}>
          <Text style={{color}}>{label}</Text>
          <TextInput accessibilityLabel={label} editable={!busy && !loading} maxLength={key === 'name' ? 100 : 12} keyboardType={key === 'name' ? 'default' : 'decimal-pad'} value={form[key] ?? ''} onChangeText={value => setForm(previous => ({...previous, [key]: value}))} style={{color, padding: 10, borderWidth: 1, borderColor: border, borderRadius: 8}}/>
        </View>)}
        <RoomButton {...appearance} label={enabled ? 'Active — disable room type' : 'Disabled — enable room type'} onPress={() => setEnabled(!enabled)} disabled={busy || loading}/>
        <Text style={{color}}>Saving returns this property to draft. Submit it again for approval.</Text>
        <RoomButton {...appearance} label={busy ? 'Saving…' : 'Save room type'} onPress={() => void save()} disabled={busy || loading || !form.name?.trim()}/>
      </> : null}
    </> : null}
  </View>;
}
