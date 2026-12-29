-- Keep the existing accounting functions intact, without customer execution.
revoke execute on function public.konsoliss_warehouse_pay_storage(uuid,bigint,bigint),
 public.konsoliss_warehouse_pay_service(uuid,integer,integer),
 public.konsoliss_warehouse_pay_return(uuid,integer),
 public.konsoliss_sourcing_pay_wallet(uuid,uuid,bigint),
 konsoliss_sourcing_private.pay_wallet(uuid,uuid,bigint)
 from public,anon,authenticated,service_role;
