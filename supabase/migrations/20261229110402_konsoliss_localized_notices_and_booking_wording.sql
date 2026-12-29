-- Existing Wantiss setting labels and codes. Only scoped, app-authored text belongs in push payloads.
create function private.konsoliss_notice_locale(p_user uuid)
returns text language sql stable security invoker set search_path='' as $$
 select case lower(trim((select language from public.user_settings where user_id=p_user)))
   when 'français' then 'fr' when 'fr' then 'fr' when 'kreyòl ayisyen' then 'ht' when 'ht' then 'ht'
   when 'español' then 'es' when 'es' then 'es' when '简体中文' then 'zh-Hans' when 'zh-hans' then 'zh-Hans'
   when 'zh' then 'zh-Hans' else 'en' end
$$;
create function private.konsoliss_notice_text(p_key text,p_locale text)
returns jsonb language sql immutable security invoker set search_path='' as $func$
 select $translations$
{
 "admin_registered": {
  "en": [
   "New incoming package",
   "Review carrier, warehouse address and package ownership."
  ],
  "fr": [
   "Nouveau colis annoncé",
   "Vérifiez le transporteur, l’adresse et le propriétaire du colis."
  ],
  "ht": [
   "Nouvo pakè sou wout",
   "Verifye transpòtè a, adrès depo a ak pwopriyetè pakè a."
  ],
  "es": [
   "Nuevo paquete en camino",
   "Verifica el transportista, la dirección y el titular del paquete."
  ],
  "zh-Hans": [
   "新入库预报",
   "请核实承运商、仓库地址和包裹归属。"
  ]
 },
 "admin_service_requested": {
  "en": [
   "Warehouse service requested",
   "Review the request and publish a priced service scope."
  ],
  "fr": [
   "Service d’entrepôt demandé",
   "Vérifiez la demande et publiez le détail du service et son prix."
  ],
  "ht": [
   "Demann sèvis nan depo",
   "Verifye demann lan epi pibliye detay sèvis la ak pri li."
  ],
  "es": [
   "Servicio de almacén solicitado",
   "Revisa la solicitud y publica el alcance y precio del servicio."
  ],
  "zh-Hans": [
   "仓库服务申请",
   "请核实申请并发布服务范围和价格。"
  ]
 },
 "admin_service_paid": {
  "en": [
   "Warehouse service paid",
   "Payment is confirmed. The requested work may now be performed."
  ],
  "fr": [
   "Service d’entrepôt payé",
   "Paiement confirmé. Le travail peut commencer."
  ],
  "ht": [
   "Sèvis depo peye",
   "Peman konfime. Travay la ka kòmanse."
  ],
  "es": [
   "Servicio de almacén pagado",
   "Pago confirmado. Ya puede comenzar el trabajo."
  ],
  "zh-Hans": [
   "仓库服务已付款",
   "付款已确认，可以开始作业。"
  ]
 },
 "admin_return_requested": {
  "en": [
   "Supplier return requested",
   "Review the return request. Customer-arranged shipping is paid directly to the courier; quote shipping only for Wantiss-arranged returns."
  ],
  "fr": [
   "Retour au fournisseur demandé",
   "Vérifiez la demande. Ne facturez le transport que si Wantiss l’organise. Sinon le client paie directement le transporteur."
  ],
  "ht": [
   "Demann retou bay founisè",
   "Verifye demann lan. Bay yon pri transpò sèlman si Wantiss òganize l. Sinon kliyan an peye transpòtè a dirèkteman."
  ],
  "es": [
   "Devolución al proveedor solicitada",
   "Revisa la solicitud. Cotiza el transporte solo si lo organiza Wantiss. De lo contrario, el cliente paga directamente al transportista."
  ],
  "zh-Hans": [
   "申请退回供应商",
   "请核实申请。仅在 Wantiss 安排退货运输时提供运费报价，否则由客户直接支付承运商。"
  ]
 },
 "admin_return_paid": {
  "en": [
   "Supplier return paid",
   "Return payment is confirmed. Check storage fees, prepare pickup or arrange the quoted shipping."
  ],
  "fr": [
   "Retour au fournisseur payé",
   "Vérifiez les frais de stockage puis préparez le retrait ou l’expédition convenue."
  ],
  "ht": [
   "Retou bay founisè peye",
   "Tcheke frè depo yo epi prepare retrè a oswa ekspedisyon yo te dakò sou li a."
  ],
  "es": [
   "Devolución al proveedor pagada",
   "Comprueba los cargos de almacenamiento y prepara la recogida o el envío acordado."
  ],
  "zh-Hans": [
   "退货费用已支付",
   "请核实仓储费用，并安排取件或按报价发货。"
  ]
 },
 "admin_storage_paid": {
  "en": [
   "Warehouse storage paid",
   "Check current outstanding charges before releasing the package."
  ],
  "fr": [
   "Stockage payé",
   "Vérifiez les frais restant dus avant la remise."
  ],
  "ht": [
   "Depo peye",
   "Verifye lòt frè ki rete anvan ou remèt pakè a."
  ],
  "es": [
   "Almacenamiento pagado",
   "Verifica los cargos pendientes antes de entregar el paquete."
  ],
  "zh-Hans": [
   "仓储费用已支付",
   "放行前请核实未结清费用。"
  ]
 },
 "carrier_accepted": {
  "en": [
   "Konsoliss package confirmed",
   "Your carrier and warehouse delivery details have been verified."
  ],
  "fr": [
   "Colis Konsoliss confirmé",
   "Votre transporteur et les détails de livraison à l’entrepôt ont été vérifiés."
  ],
  "ht": [
   "Pake Konsoliss konfime",
   "Yo verifye transpòtè ak detay livrezon depo ou."
  ],
  "es": [
   "Paquete Konsoliss confirmado",
   "Se verificaron el transportista y los datos de entrega al almacén."
  ],
  "zh-Hans": [
   "Konsoliss 包裹已确认",
   "快递及仓库配送信息已核验。"
  ]
 },
 "carrier_rejected": {
  "en": [
   "Konsoliss package not confirmed",
   "The delivery details could not be verified. Declared space has been released."
  ],
  "fr": [
   "Colis Konsoliss non confirmé",
   "La livraison n’a pas pu être vérifiée. L’espace déclaré a été libéré."
  ],
  "ht": [
   "Pake Konsoliss pa konfime",
   "Yo pa t ka verifye livrezon an. Espas deklare a disponib ankò."
  ],
  "es": [
   "Paquete Konsoliss no confirmado",
   "No se pudieron verificar los datos de entrega. Se liberó el espacio declarado."
  ],
  "zh-Hans": [
   "Konsoliss 包裹未确认",
   "无法核验配送信息，申报占用空间已释放。"
  ]
 },
 "incoming_cancelled": {
  "en": [
   "Konsoliss registration cancelled",
   "Your pending declaration was cancelled; its declared space is available again."
  ],
  "fr": [
   "Enregistrement Konsoliss annulé",
   "Votre déclaration en attente a été annulée ; l’espace est de nouveau disponible."
  ],
  "ht": [
   "Enskripsyon Konsoliss anile",
   "Deklarasyon ki t ap tann lan anile; espas la disponib ankò."
  ],
  "es": [
   "Registro Konsoliss cancelado",
   "Tu declaración pendiente fue cancelada; el espacio vuelve a estar disponible."
  ],
  "zh-Hans": [
   "Konsoliss 登记已取消",
   "待处理申报已取消，申报空间重新可用。"
  ]
 },
 "received": {
  "en": [
   "Package received at warehouse",
   "Your package has been physically received and measured."
  ],
  "fr": [
   "Colis reçu à l’entrepôt",
   "Votre colis a été réceptionné et mesuré physiquement."
  ],
  "ht": [
   "Depo a resevwa pake a",
   "Yo resevwa epi mezire pake ou fizikman."
  ],
  "es": [
   "Paquete recibido en almacén",
   "Tu paquete fue recibido y medido físicamente."
  ],
  "zh-Hans": [
   "包裹已入库",
   "包裹已实际签收并测量。"
  ]
 },
 "photo": {
  "en": [
   "New package photos",
   "Warehouse evidence is available in your package details."
  ],
  "fr": [
   "Nouvelles photos du colis",
   "Les preuves de l’entrepôt sont disponibles dans les détails du colis."
  ],
  "ht": [
   "Nouvo foto pake a",
   "Prèv depo a disponib nan detay pake ou."
  ],
  "es": [
   "Nuevas fotos del paquete",
   "La evidencia del almacén está disponible en los detalles de tu paquete."
  ],
  "zh-Hans": [
   "新包裹照片",
   "仓库凭证可在包裹详情中查看。"
  ]
 },
 "service_quote": {
  "en": [
   "Warehouse service quote ready",
   "Review the service scope and price before approving Wallet payment."
  ],
  "fr": [
   "Devis du service prêt",
   "Vérifiez le service et le prix avant d’approuver le paiement Wallet."
  ],
  "ht": [
   "Devis sèvis depo a pare",
   "Verifye detay ak pri sèvis la anvan ou apwouve peman Wallet la."
  ],
  "es": [
   "Cotización del servicio lista",
   "Revisa el alcance y el precio antes de aprobar el pago con Wallet."
  ],
  "zh-Hans": [
   "仓库服务报价已就绪",
   "批准钱包付款前请核对服务范围及价格。"
  ]
 },
 "service_paid": {
  "en": [
   "Warehouse service payment confirmed",
   "Your Wallet payment was recorded. The warehouse may now perform the requested work."
  ],
  "fr": [
   "Paiement du service confirmé",
   "Votre paiement Wallet a été enregistré. L’entrepôt peut maintenant effectuer le service."
  ],
  "ht": [
   "Peman sèvis depo konfime",
   "Peman Wallet ou anrejistre. Depo a kapab fè travay ou mande a kounye a."
  ],
  "es": [
   "Pago del servicio confirmado",
   "Se registró tu pago con Wallet. El almacén ya puede realizar el servicio solicitado."
  ],
  "zh-Hans": [
   "仓库服务付款已确认",
   "钱包付款已记录，仓库现在可以执行所申请的服务。"
  ]
 },
 "verified": {
  "en": [
   "Package verification completed",
   "Your warehouse inspection is complete. View your package details."
  ],
  "fr": [
   "Vérification du colis terminée",
   "L’inspection de votre colis est terminée. Consultez ses détails."
  ],
  "ht": [
   "Verifikasyon pake fini",
   "Enspeksyon pake ou fini. Gade detay pake a."
  ],
  "es": [
   "Verificación del paquete completada",
   "La inspección de tu paquete terminó. Consulta sus detalles."
  ],
  "zh-Hans": [
   "包裹验货已完成",
   "仓库验货已完成，请查看包裹详情。"
  ]
 },
 "repacked": {
  "en": [
   "Package repacking completed",
   "Your package has been repacked. View its updated measurements and evidence."
  ],
  "fr": [
   "Reconditionnement du colis terminé",
   "Votre colis a été reconditionné. Consultez les nouvelles mesures et les preuves."
  ],
  "ht": [
   "Re-anbalaj pake fini",
   "Yo re-anbale pake ou. Gade nouvo mezi ak prèv yo."
  ],
  "es": [
   "Reembalaje del paquete completado",
   "Tu paquete fue reembalado. Consulta las nuevas medidas y evidencias."
  ],
  "zh-Hans": [
   "包裹重新打包已完成",
   "包裹已重新打包，请查看更新后的测量及凭证。"
  ]
 },
 "service_cancelled": {
  "en": [
   "Warehouse service cancelled",
   "The unpaid service request has been cancelled."
  ],
  "fr": [
   "Service d’entrepôt annulé",
   "La demande de service non payée a été annulée."
  ],
  "ht": [
   "Sèvis depo anile",
   "Demann sèvis ki poko peye a anile."
  ],
  "es": [
   "Servicio de almacén cancelado",
   "La solicitud de servicio impaga fue cancelada."
  ],
  "zh-Hans": [
   "仓库服务已取消",
   "未付款服务申请已取消。"
  ]
 },
 "service_refunded": {
  "en": [
   "Warehouse service refunded",
   "The cancelled service fee has been returned to your Wantiss Wallet."
  ],
  "fr": [
   "Service d’entrepôt remboursé",
   "Les frais du service annulé ont été recrédités sur votre Wantiss Wallet."
  ],
  "ht": [
   "Sèvis depo ranbouse",
   "Frè sèvis anile a retounen nan Wantiss Wallet ou."
  ],
  "es": [
   "Servicio de almacén reembolsado",
   "Los cargos del servicio cancelado se devolvieron a tu Wantiss Wallet."
  ],
  "zh-Hans": [
   "仓库服务已退款",
   "取消服务的费用已退回您的 Wantiss 钱包。"
  ]
 },
 "return_quote": {
  "en": [
   "Supplier return quote ready",
   "Review the service and shipping fees. Payment is required before handover."
  ],
  "fr": [
   "Devis de retour au fournisseur prêt",
   "Vérifiez les frais de service et de transport. Le paiement est requis avant la remise."
  ],
  "ht": [
   "Devis retou bay founisè pare",
   "Verifye frè sèvis ak transpò. Peman obligatwa anvan remiz."
  ],
  "es": [
   "Cotización de devolución lista",
   "Revisa los cargos de servicio y envío. El pago es obligatorio antes de la entrega."
  ],
  "zh-Hans": [
   "供应商退货报价已就绪",
   "请核对服务费和运费，交接前必须付款。"
  ]
 },
 "return_paid": {
  "en": [
   "Supplier return payment confirmed",
   "Return payment is confirmed. Wait for collection readiness or arranged shipping; outstanding storage charges must also be settled."
  ],
  "fr": [
   "Paiement du retour confirmé",
   "Attendez la confirmation du retrait ou de l’expédition. Les frais de stockage restants sont à régler."
  ],
  "ht": [
   "Peman retou konfime",
   "Tann pakè a pare pou retrè oswa ekspedisyon. Ou dwe peye frè depo ki rete yo tou."
  ],
  "es": [
   "Pago de devolución confirmado",
   "Espera la confirmación de recogida o envío. También debes pagar el almacenamiento pendiente."
  ],
  "zh-Hans": [
   "退货付款已确认",
   "请等待取件或发货通知，并结清未付仓储费。"
  ]
 },
 "return_ready": {
  "en": [
   "Package ready for collection",
   "Open package details for the collection code, pickup address and opening hours. Arrange your own prepaid courier only when ready."
  ],
  "fr": [
   "Colis prêt à retirer",
   "Consultez le code, l’adresse et les horaires dans les détails du colis avant d’envoyer votre transporteur prépayé."
  ],
  "ht": [
   "Pakè pare pou retrè",
   "Tcheke kòd la, adrès la ak lè depo a louvri nan detay pakè a anvan w voye transpòtè ou deja peye a."
  ],
  "es": [
   "Paquete listo para recoger",
   "Consulta el código, la dirección y el horario en los detalles antes de enviar al transportista prepagado."
  ],
  "zh-Hans": [
   "包裹可取件",
   "请在包裹详情中查看取件码、地址和营业时间，再安排已预付运费的快递取件。"
  ]
 },
 "return_released": {
  "en": [
   "Package handed to return courier",
   "The warehouse recorded the actual return handover."
  ],
  "fr": [
   "Colis remis au transporteur de retour",
   "L’entrepôt a enregistré la remise effective du retour."
  ],
  "ht": [
   "Pake remèt transpòtè retou",
   "Depo a anrejistre remiz retou reyèl la."
  ],
  "es": [
   "Paquete entregado al transportista de devolución",
   "El almacén registró la entrega real de devolución."
  ],
  "zh-Hans": [
   "包裹已交给退货快递",
   "仓库已记录实际退货交接。"
  ]
 },
 "return_cancelled": {
  "en": [
   "Supplier return cancelled",
   "Your unpaid return request was cancelled."
  ],
  "fr": [
   "Retour fournisseur annulé",
   "Votre demande de retour non payée a été annulée."
  ],
  "ht": [
   "Retou bay founisè anile",
   "Demann retou ou ki poko peye a anile."
  ],
  "es": [
   "Devolución al proveedor cancelada",
   "Tu solicitud de devolución impaga fue cancelada."
  ],
  "zh-Hans": [
   "供应商退货已取消",
   "您的未付款退货申请已取消。"
  ]
 },
 "staged": {
  "en": [
   "Package moved for consolidation",
   "Your package has moved out of warehouse storage for consolidation."
  ],
  "fr": [
   "Colis transféré pour consolidation",
   "Votre colis a quitté le stockage pour la consolidation."
  ],
  "ht": [
   "Pake deplase pou konsolidasyon",
   "Pake ou soti nan depo pou konsolidasyon."
  ],
  "es": [
   "Paquete trasladado para consolidación",
   "Tu paquete salió del almacén para consolidación."
  ],
  "zh-Hans": [
   "包裹已移至集运",
   "包裹已移出仓库存储进行集运。"
  ]
 },
 "loaded": {
  "en": [
   "Package loaded into container",
   "The warehouse recorded physical loading into the assigned container."
  ],
  "fr": [
   "Colis chargé dans le conteneur",
   "L’entrepôt a enregistré le chargement physique dans le conteneur attribué."
  ],
  "ht": [
   "Pake chaje nan kontenè",
   "Depo a anrejistre chajman fizik nan kontenè ki asiyen an."
  ],
  "es": [
   "Paquete cargado en el contenedor",
   "El almacén registró la carga física en el contenedor asignado."
  ],
  "zh-Hans": [
   "包裹已装入集装箱",
   "仓库已记录实际装入指定集装箱。"
  ]
 },
 "storage_warning": {
  "en": [
   "Free storage ends soon",
   "After 45 days, customer-caused storage delays may incur fees. View your package."
  ],
  "fr": [
   "Le stockage gratuit se termine bientôt",
   "Après 45 jours, les retards imputables au client peuvent être facturés. Consultez votre colis."
  ],
  "ht": [
   "Depo gratis ap fini byento",
   "Apre 45 jou, reta kliyan lakòz ka gen frè. Gade pake ou."
  ],
  "es": [
   "El almacenaje gratuito termina pronto",
   "Después de 45 días, las demoras atribuibles al cliente pueden generar cargos. Consulta tu paquete."
  ],
  "zh-Hans": [
   "免费仓储即将结束",
   "45天后，客户原因造成的仓储延迟可能产生费用，请查看包裹。"
  ]
 },
 "storage_due": {
  "en": [
   "Warehouse storage fee due",
   "Review your accrued storage fees. Payment is required before dispatch or return."
  ],
  "fr": [
   "Frais de stockage à payer",
   "Consultez les frais accumulés. Le paiement est requis avant l’expédition ou le retour."
  ],
  "ht": [
   "Frè depo pou peye",
   "Verifye frè depo akimile yo. Peman obligatwa anvan ekspedisyon oswa retou."
  ],
  "es": [
   "Tarifa de almacenaje pendiente",
   "Revisa los cargos acumulados de almacenaje. El pago es obligatorio antes del envío o devolución."
  ],
  "zh-Hans": [
   "仓储费待支付",
   "请查看累计仓储费，发运或退货前须支付。"
  ]
 },
 "storage_paid": {
  "en": [
   "Warehouse storage payment confirmed",
   "Your Wallet payment was recorded. View the current storage balance."
  ],
  "fr": [
   "Paiement des frais de stockage confirmé",
   "Votre paiement Wallet a été enregistré. Consultez le solde de stockage."
  ],
  "ht": [
   "Peman frè depo konfime",
   "Peman Wallet ou anrejistre. Gade balans depo aktyèl la."
  ],
  "es": [
   "Pago de almacenaje confirmado",
   "Se registró tu pago con Wallet. Consulta el saldo de almacenaje actual."
  ],
  "zh-Hans": [
   "仓储费付款已确认",
   "钱包付款已记录，请查看当前仓储费余额。"
  ]
 },
 "storage_waived": {
  "en": [
   "Warehouse storage fee waived",
   "An authorized staff member waived the outstanding fee."
  ],
  "fr": [
   "Frais de stockage exonérés",
   "Un membre autorisé du personnel a exonéré le solde dû."
  ],
  "ht": [
   "Frè depo egzante",
   "Yon anplwaye otorize egzante frè ki te rete a."
  ],
  "es": [
   "Tarifa de almacenaje exonerada",
   "Un miembro autorizado del personal exoneró el cargo pendiente."
  ],
  "zh-Hans": [
   "仓储费已减免",
   "授权员工已减免尚欠费用。"
  ]
 },
 "support": {
  "en": [
   "Konsoliss support",
   "You have a new reply from Konsoliss."
  ],
  "fr": [
   "Assistance Konsoliss",
   "Vous avez reçu une réponse de Konsoliss."
  ],
  "ht": [
   "Sipò Konsoliss",
   "Ou resevwa yon repons nan men Konsoliss."
  ],
  "es": [
   "Soporte de Konsoliss",
   "Has recibido una respuesta de Konsoliss."
  ],
  "zh-Hans": [
   "Konsoliss 客服",
   "您收到了 Konsoliss 的新回复。"
  ]
 },
 "document": {
  "en": [
   "Konsoliss document available",
   "A new document is available in your Hub."
  ],
  "fr": [
   "Document Konsoliss disponible",
   "Un nouveau document est disponible dans le Hub."
  ],
  "ht": [
   "Dokiman Konsoliss disponib",
   "Gen yon nouvo dokiman nan Hub ou."
  ],
  "es": [
   "Documento de Konsoliss disponible",
   "Hay un nuevo documento en tu Centro."
  ],
  "zh-Hans": [
   "Konsoliss 文件已就绪",
   "请在中心查看新文件。"
  ]
 },
 "generic": {
  "en": [
   "Konsoliss package update",
   "Tap to view your package in Wantiss."
  ],
  "fr": [
   "Suivi de votre colis Konsoliss",
   "Touchez pour voir votre colis dans Wantiss."
  ],
  "ht": [
   "Nouvèl sou pakè Konsoliss ou",
   "Peze pou wè pakè w nan Wantiss."
  ],
  "es": [
   "Actualización de tu paquete Konsoliss",
   "Toca para ver tu paquete en Wantiss."
  ],
  "zh-Hans": [
   "Konsoliss 包裹更新",
   "点按即可在 Wantiss 查看包裹。"
  ]
 },
 "konsoliss_sourcing_message": {
  "en": [
   "Konsoliss",
   "You have a new sourcing message."
  ],
  "fr": [
   "Konsoliss",
   "Vous avez un nouveau message de sourcing."
  ],
  "ht": [
   "Konsoliss",
   "Ou gen yon nouvo mesaj sou rechèch pwodwi a."
  ],
  "es": [
   "Konsoliss",
   "Tienes un mensaje nuevo sobre tu solicitud."
  ],
  "zh-Hans": [
   "Konsoliss",
   "您有一条新的采购消息。"
  ]
 },
 "konsoliss_sourcing_updated": {
  "en": [
   "Konsoliss",
   "A new quotation is ready to review."
  ],
  "fr": [
   "Konsoliss",
   "Un nouveau devis est disponible."
  ],
  "ht": [
   "Konsoliss",
   "Yon nouvo devis pare pou w verifye."
  ],
  "es": [
   "Konsoliss",
   "Tienes una nueva cotización para revisar."
  ],
  "zh-Hans": [
   "Konsoliss",
   "您有一份新报价待查看。"
  ]
 },
 "konsoliss_quote_status": {
  "en": [
   "Konsoliss",
   "Your booking quote has changed."
  ],
  "fr": [
   "Konsoliss",
   "Votre devis de réservation a changé."
  ],
  "ht": [
   "Konsoliss",
   "Devis rezèvasyon ou an chanje."
  ],
  "es": [
   "Konsoliss",
   "Tu cotización de reserva ha cambiado."
  ],
  "zh-Hans": [
   "Konsoliss",
   "您的预订报价已更新。"
  ]
 },
 "konsoliss_booking_status": {
  "en": [
   "Konsoliss",
   "Your booking has been updated."
  ],
  "fr": [
   "Konsoliss",
   "Votre réservation a été mise à jour."
  ],
  "ht": [
   "Konsoliss",
   "Rezèvasyon ou a mete ajou."
  ],
  "es": [
   "Konsoliss",
   "Se actualizó tu reserva."
  ],
  "zh-Hans": [
   "Konsoliss",
   "您的预订已更新。"
  ]
 }
}
$translations$::jsonb -> p_key -> (case when p_locale in ('fr','ht','es','zh-Hans') then p_locale else 'en' end)
$func$;

create function private.konsoliss_push_text(p_recipient uuid,p_kind text,p_event text)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare l text:=private.konsoliss_notice_locale(p_recipient); msg jsonb;
begin
 if p_kind='konsoliss_warehouse_status' then
   msg:=private.konsoliss_notice_text('generic',l);
   if p_event in ('carrier_accepted','carrier_rejected','received') then
     msg:=jsonb_build_array(private.konsoliss_notice_text(p_event,l)->>0,msg->>1);
   end if;
 elsif p_kind in ('konsoliss_sourcing_message','konsoliss_sourcing_updated','konsoliss_quote_status','konsoliss_booking_status') then
   msg:=private.konsoliss_notice_text(p_kind,l);
 elsif p_kind='konsoliss_hub_support_reply' then msg:=private.konsoliss_notice_text('support',l);
 elsif p_kind='konsoliss_hub_document' then msg:=private.konsoliss_notice_text('document',l);
 else msg:='["Konsoliss","Konsoliss"]'::jsonb;
 end if;
 return msg;
end $$;
revoke all on function private.konsoliss_notice_locale(uuid), private.konsoliss_notice_text(text,text), private.konsoliss_push_text(uuid,text,text) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.konsoliss_warehouse_notify(p_piece uuid, p_event text, p_event_key text, p_admin boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare owner_id uuid; recipient uuid; event_code text; msg jsonb;
begin
 select customer_id into owner_id from public.konsoliss_consignment_pieces where id=p_piece;
 if owner_id is null then return;end if;
 event_code:=(case when p_admin then 'admin_' else '' end)||p_event;
 if not p_admin and left(p_event,6)='admin_' then return;end if;
 if p_event not in ('registered','service_requested','service_paid','return_requested','return_paid','storage_paid','carrier_accepted','carrier_rejected','incoming_cancelled','received','photo','service_quote','verified','repacked','service_cancelled','service_refunded','return_quote','return_ready','return_released','return_cancelled','staged','loaded','storage_warning','storage_due','storage_waived') or private.konsoliss_notice_text(event_code,'en') is null then return;end if;
 for recipient in
  select p.id from public.profiles p where (not p_admin and p.id=owner_id)
  or (p_admin and exists(select 1 from public.wantiss_admin_staff a where a.user_id=p.id and a.role='super_admin' and a.status='active'))
 loop
  insert into private.konsoliss_warehouse_notice_events(piece_id,event_key,recipient) values(p_piece,(case when p_admin then 'admin:' else 'customer:' end)||p_event_key,recipient) on conflict do nothing;
  if found then
   msg:=private.konsoliss_notice_text(event_code,private.konsoliss_notice_locale(recipient));
   insert into public.notifications(user_id,vendor_id,title,body,read,feature_name,notification_type,destination,metadata)
   values(recipient,null,msg->>0,msg->>1,false,'Konsoliss',case when p_admin then 'konsoliss_admin_warehouse' else 'konsoliss_warehouse_status' end,case when p_admin then 'admin_konsoliss_warehouse' else 'konsoliss' end,jsonb_build_object('piece_id',p_piece,'event',p_event));
  end if;
 end loop;
end $function$;

CREATE OR REPLACE FUNCTION private.konsoliss_hub_support_notice()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare recipient uuid; msg jsonb;
begin
 select user_id into recipient from public.settings_support_requests where id=new.ticket_id and subject like '[Konsoliss] %';
 if recipient is not null and recipient<>new.sender_id then
 msg:=private.konsoliss_notice_text('support',private.konsoliss_notice_locale(recipient));
 insert into public.notifications(user_id,title,body,read,feature_name,notification_type,destination,metadata)
 values(recipient,msg->>0,msg->>1,false,'Konsoliss','konsoliss_hub_support_reply','konsoliss',jsonb_build_object('konsoliss_ticket_id',new.ticket_id));
 end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION private.konsoliss_record_notice()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare recipient uuid; kind text; details jsonb; message text;
begin
 if tg_table_name='konsoliss_sourcing_messages' or tg_table_name='konsoliss_sourcing_offers' then
  select customer_id into strict recipient from public.konsoliss_sourcing_requests where id=new.request_id;
  kind:=case when tg_table_name='konsoliss_sourcing_messages' then 'konsoliss_sourcing_message' else 'konsoliss_sourcing_updated' end;
  details:=jsonb_build_object('request_id',new.request_id);
 elsif tg_table_name='konsoliss_booking_quotes' then
  recipient:=new.customer_id;kind:='konsoliss_quote_status';details:=jsonb_build_object('quote_id',new.id);
 else
  recipient:=new.customer_id;kind:='konsoliss_booking_status';details:=jsonb_build_object('order_id',new.id);
 end if;
 message:=private.konsoliss_notice_text(kind,private.konsoliss_notice_locale(recipient))->>1;
 insert into public.notifications(user_id,title,body,read,feature_name,notification_type,destination,metadata)
 values(recipient,'Konsoliss',message,false,'Konsoliss',kind,'konsoliss',details);
 return new;
end $function$;

CREATE OR REPLACE FUNCTION private.konsoliss_hub_document_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if new.published and not old.published then
 if not exists(select 1 from storage.objects o where o.bucket_id='konsoliss-hub-documents' and o.name=old.storage_path) then raise exception 'Upload a private PDF before publication' using errcode='22023';end if;
 insert into public.notifications(user_id,title,body,read,feature_name,notification_type,destination,metadata)
 values(new.customer_id,private.konsoliss_notice_text('document',private.konsoliss_notice_locale(new.customer_id))->>0,new.title,false,'Konsoliss','konsoliss_hub_document','konsoliss',jsonb_build_object('konsoliss_document_id',new.id));
 end if;
 return new;
end $function$;

-- Change only the Konsoliss text expressions inside the existing shared sender. Refuse contract drift.
do $patch$
declare original text:=pg_get_functiondef('public.goodies_claim_push_deliveries(integer)'::regprocedure);
before_text text:=$before$    'title',case when lower(n.feature_name)='konsoliss' and n.notification_type<>'konsoliss_warehouse_status' then 'Konsoliss' when lower(n.feature_name)='konsoliss' then case n.metadata->>'event' when 'carrier_accepted' then 'Konsoliss package confirmed' when 'received' then 'Package received at warehouse' when 'carrier_rejected' then 'Konsoliss package not confirmed' else 'Konsoliss package update' end else public.goodies_notification_text('lbl.notification.push.title','Goodies update',n.user_id) end,
    'body',case when lower(n.feature_name)='konsoliss' and n.notification_type<>'konsoliss_warehouse_status' then case when n.notification_type in ('konsoliss_sourcing_updated','konsoliss_sourcing_message','konsoliss_booking_status','konsoliss_quote_status') then n.body else 'Konsoliss' end when lower(n.feature_name)='konsoliss' then 'Tap to view your package in Wantiss.' else public.goodies_notification_text('lbl.notification.push.body','Open Wantiss to see your update.',n.user_id) end$before$;
after_text text:=$after$    'title',case when lower(n.feature_name)='konsoliss' then private.konsoliss_push_text(n.user_id,n.notification_type,n.metadata->>'event')->>0 else public.goodies_notification_text('lbl.notification.push.title','Goodies update',n.user_id) end,
    'body',case when lower(n.feature_name)='konsoliss' then private.konsoliss_push_text(n.user_id,n.notification_type,n.metadata->>'event')->>1 else public.goodies_notification_text('lbl.notification.push.body','Open Wantiss to see your update.',n.user_id) end$after$;
begin
 if strpos(original,before_text)=0 then raise exception 'Review the current push delivery text before applying this change';end if;
 execute replace(original,before_text,after_text);
end $patch$;

-- Scoped version check delegates writes, review permissions and audit to the existing editor.
create function public.konsoliss_save_booking_wording(p_locale text,p_key text,p_text text,p_publish boolean,p_expected_version integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v integer;
begin
 if auth.uid() is null or public.wantiss_has_permission('content.manage','edit') is not true then
  raise exception 'Editing unavailable' using errcode='42501'; end if;
 if p_publish is null or p_expected_version is null or p_expected_version<0 or p_locale is null or p_key is null then raise exception 'Invalid wording' using errcode='22023';end if;
 if p_key='bookspace.history.weeksAgo' and (position('{count}' in p_text)=0 or replace(p_text,'{count}','')~'[{}]' or length(p_text)-length(replace(p_text,'{count}',''))<>7)
   or p_key<>'bookspace.history.weeksAgo' and p_text~'[{}]' then raise exception 'Invalid substitution' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('konsoliss.copy.'||p_locale||'.'||p_key,0));
 select version into v from public.konsoliss_booking_copy where locale=p_locale and copy_key=p_key;
 if coalesce(v,0)<>p_expected_version then raise exception 'Wording changed' using errcode='40001';end if;
 return public.konsoliss_admin_booking_copy(p_locale,p_key,p_text,p_publish);
end $$;
revoke all on function public.konsoliss_save_booking_wording(text,text,text,boolean,integer) from public,anon,service_role;
grant execute on function public.konsoliss_save_booking_wording(text,text,text,boolean,integer) to authenticated;
