-- Read-only prerequisite for General. No seller, order, charge or capacity mutation.
create or replace function public.konsoliss_general_space_check()
returns text language plpgsql security invoker set search_path=''
as $$
declare bookings jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 bookings := public.konsoliss_warehouse_list(false,1,0)->'bookings';
 if jsonb_typeof(bookings) is distinct from 'array' then raise exception 'Booking status unavailable'; end if;
 if exists (select from jsonb_array_elements(bookings) b
   where jsonb_typeof(b->'active_cbm')='number' and jsonb_typeof(b->'remaining_cbm')='number'
   and (b->>'remaining_cbm')::numeric>0 and (b->>'remaining_cbm')::numeric <= (b->>'active_cbm')::numeric)
 then return 'space_booked'; end if;
 return 'book_space';
end
$$;
revoke all on function public.konsoliss_general_space_check() from public,anon;
grant execute on function public.konsoliss_general_space_check() to authenticated;
