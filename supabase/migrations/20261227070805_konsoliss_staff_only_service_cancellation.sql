CREATE OR REPLACE FUNCTION public.konsoliss_warehouse_cancel_service(p_service uuid, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r private.konsoliss_warehouse_service_orders%rowtype; staff boolean:=private.konsoliss_warehouse_staff(); tx uuid;
begin
 if auth.uid() is null or not staff then raise exception 'WAREHOUSE_STAFF_REQUIRED' using errcode='42501';end if;
 r:=private.konsoliss_warehouse_service_lock(p_service,true);
 if r.status in('cancelled','refunded') then return;end if;
 if r.status not in('requested','quoted','paid') or (r.status='paid' and not staff) then raise exception 'SERVICE_NOT_CANCELLABLE' using errcode='55000';end if;
 if staff and length(trim(coalesce(p_reason,'')))<10 then raise exception 'AUDIT_REASON_REQUIRED' using errcode='22023';end if;
 if r.status='paid' then
  if not exists(select 1 from public.wallet_transactions t where t.id=r.wallet_transaction_id and t.user_id=r.customer_id and t.direction='debit' and t.status='completed' and t.wallet_currency='USD' and t.wallet_amount=r.quoted_cents::numeric/100 and t.reference_id=r.id::text and t.activity_type='konsoliss_warehouse_service') then raise exception 'SERVICE_PAYMENT_NOT_VERIFIED' using errcode='55000';end if;
  perform private.lock_wallet_account_access(r.customer_id);
  update public.wallets set balance=balance+r.quoted_cents::numeric/100,updated_at=now() where user_id=r.customer_id and balance::text not in('NaN','Infinity','-Infinity');
  if not found then raise exception 'REFUND_WALLET_UNAVAILABLE' using errcode='55000';end if;
  insert into public.wallet_transactions(user_id,amount,wallet_amount,wallet_currency,status,description,feature_name,activity_type,direction,reference_id,metadata)
  values(r.customer_id,r.quoted_cents::numeric/100,r.quoted_cents::numeric/100,'USD','completed','Konsoliss warehouse service refund','Konsoliss','konsoliss_warehouse_service_refund','credit',r.id::text,jsonb_build_object('original_wallet_tx',r.wallet_transaction_id,'piece_id',r.piece_id)) returning id into tx;
  update private.konsoliss_warehouse_service_orders set status='refunded',refund_transaction_id=tx,updated_at=now() where id=r.id;
 else update private.konsoliss_warehouse_service_orders set status='cancelled',updated_at=now() where id=r.id;end if;
 if r.kind='verify' then update private.konsoliss_warehouse_piece_ops set verification_status='not_requested',updated_at=now() where piece_id=r.piece_id and verification_status='requested';
 else update private.konsoliss_warehouse_piece_ops set repack_status='not_requested',updated_at=now() where piece_id=r.piece_id and repack_status='requested';end if;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.service_cancelled','consignment_piece',r.piece_id::text,jsonb_build_object('service_id',r.id,'reason',p_reason,'refund_wallet_tx',tx));
end $function$
;
revoke execute on function public.konsoliss_warehouse_cancel_service(uuid,text) from public,anon;
grant execute on function public.konsoliss_warehouse_cancel_service(uuid,text) to authenticated,service_role;;
