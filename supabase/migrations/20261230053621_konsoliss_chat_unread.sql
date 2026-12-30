-- Return only thread identifiers and unread totals, scoped to the calling customer.
create function public.konsoliss_chat_unread() returns jsonb
language sql stable security invoker set search_path='' as $$
 with actor as (select auth.uid() as uid), counts as (
  select 'support' as kind,m.ticket_id as id,count(*) as n
  from public.konsoliss_hub_support_messages m
  join public.settings_support_requests t on t.id=m.ticket_id cross join actor a
  where t.user_id=a.uid and t.subject like '[Konsoliss] %' and m.sender_id<>a.uid
    and m.read_at is null and m.recalled_at is null group by m.ticket_id
  union all
  select 'sourcing',m.request_id,count(*) from public.konsoliss_sourcing_messages m
  join public.konsoliss_sourcing_requests r on r.id=m.request_id cross join actor a
  where r.customer_id=a.uid and m.sender_kind<>'customer' and m.read_at is null and m.recalled_at is null group by m.request_id
 )
 select coalesce(jsonb_object_agg(kind||':'||id,n),'{}'::jsonb) from counts
$$;
revoke all on function public.konsoliss_chat_unread() from public,anon,authenticated,service_role;
grant execute on function public.konsoliss_chat_unread() to authenticated;
notify pgrst,'reload schema';
