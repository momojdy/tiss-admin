import type {WantissLocale} from './locales';
// Administrative reporting and review context only; never translate merchant names or canonical state codes.
const copy:Record<string,readonly [string,string,string,string]>={
  "Message reports": ["Signalements de messages", "Rapò mesaj", "Denuncias de mensajes", "消息举报"],
  "Loading message reports…": ["Chargement des signalements…", "Ap chaje rapò mesaj…", "Cargando denuncias…", "正在加载消息举报…"],
  "Message reports could not be loaded.": ["Impossible de charger les signalements.", "Nou pa t ka chaje rapò mesaj yo.", "No se pudieron cargar las denuncias.", "无法加载消息举报。"],
  "No message reports on this page.": ["Aucun signalement sur cette page.", "Pa gen rapò mesaj sou paj sa a.", "No hay denuncias en esta página.", "此页没有消息举报。"],
  "Could not confirm report status. Refresh and try again.": ["Impossible de confirmer le statut. Actualisez et réessayez.", "Nou pa t ka konfime estati rapò a. Rafrechi epi eseye ankò.", "No se pudo confirmar el estado. Actualiza e inténtalo de nuevo.", "无法确认举报状态。请刷新后重试。"],
  "open": ["ouvert", "ouvè", "abierto", "待处理"],
  "in progress": ["en cours", "an pwogrè", "en curso", "处理中"],
  "resolved": ["résolu", "rezoud", "resuelto", "已解决"],
  "closed": ["clôturé", "fèmen", "cerrado", "已关闭"],
  "Mark in progress": ["Marquer en cours", "Make kòm an pwogrè", "Marcar en curso", "标记为处理中"],
  "Resolve": ["Résoudre", "Rezoud", "Resolver", "解决"],
  "Reopen": ["Rouvrir", "Relouvri", "Reabrir", "重新打开"],
  "Refresh": ["Actualiser", "Rafrechi", "Actualizar", "刷新"],
  "Try again": ["Réessayer", "Eseye ankò", "Intentar de nuevo", "重试"],
  "Previous": ["Précédent", "Anvan", "Anterior", "上一页"],
  "Next": ["Suivant", "Pwochen", "Siguiente", "下一页"],
  "Platform & Overview": [
    "Plateforme et vue d’ensemble",
    "Platfòm ak apèsi",
    "Plataforma y resumen",
    "平台概览"
  ],
  "Active customers": [
    "Clients actifs",
    "Kliyan aktif",
    "Clientes activos",
    "活跃客户"
  ],
  "Approved businesses": [
    "Entreprises approuvées",
    "Biznis ki apwouve",
    "Negocios aprobados",
    "已批准商家"
  ],
  "Waiting for review": [
    "En attente d'examen",
    "Ap tann egzamen",
    "Pendiente de revisión",
    "待审核"
  ],
  "Not connected yet": [
    "Pas encore connecté",
    "Poko konekte",
    "Aún no conectado",
    "尚未连接"
  ],
  "{count} overdue": [
    "{count} en retard",
    "{count} anreta",
    "{count} atrasados",
    "{count} 项超期"
  ],
  "Platform activity": [
    "Activité de la plateforme",
    "Aktivite platfòm",
    "Actividad de la plataforma",
    "平台活动"
  ],
  "Expand": [
    "Agrandir",
    "Elaji",
    "Ampliar",
    "展开"
  ],
  "Analytics": [
    "Analyses",
    "Analiz",
    "Analítica",
    "数据分析"
  ],
  "transactions · all services": [
    "transactions · tous les services",
    "tranzaksyon · tout sèvis",
    "transacciones · todos los servicios",
    "笔交易 · 全部服务"
  ],
  "Completed transactions": [
    "Transactions terminées",
    "Tranzaksyon ki fini",
    "Transacciones completadas",
    "已完成交易"
  ],
  "{range} activity range": [
    "Activité sur {range}",
    "Aktivite sou {range}",
    "Actividad de {range}",
    "{range} 活动范围"
  ],
  "No transactions in this range": [
    "Aucune transaction sur cette période",
    "Pa gen tranzaksyon nan peryòd sa a",
    "No hay transacciones en este período",
    "此期间没有交易"
  ],
  "Needs attention": [
    "À traiter",
    "Bezwen atansyon",
    "Requiere atención",
    "需要关注"
  ],
  "View queue": [
    "Voir la file d'attente",
    "Gade lis datant",
    "Ver cola",
    "查看队列"
  ],
  "Nothing urgent is waiting right now.": [
    "Aucune urgence en attente actuellement.",
    "Pa gen anyen ijan k ap tann kounye a.",
    "No hay nada urgente pendiente ahora.",
    "当前没有紧急待办事项。"
  ],
  "Failed transaction": [
    "Transaction échouée",
    "Tranzaksyon echwe",
    "Transacción fallida",
    "交易失败"
  ],
  "Application waiting {days}d": [
    "Demande en attente depuis {days} j",
    "Demann ap tann depi {days} jou",
    "Solicitud pendiente desde hace {days} d",
    "申请已等待 {days} 天"
  ],
  "Unassigned": [
    "Non attribué",
    "Pa asiyen",
    "Sin asignar",
    "未分配"
  ],
  "Refund needs review": [
    "Remboursement à examiner",
    "Ranbousman bezwen egzamen",
    "Reembolso por revisar",
    "退款待审核"
  ],
  "Escalated support case": [
    "Dossier d'assistance transmis",
    "Dosye sipò eskalade",
    "Caso de soporte escalado",
    "已升级的支持工单"
  ],
  "Open support case": [
    "Dossier d'assistance ouvert",
    "Dosye sipò ouvè",
    "Caso de soporte abierto",
    "未关闭的支持工单"
  ],
  "View request": [
    "Voir la demande",
    "Gade demann nan",
    "Ver solicitud",
    "查看请求"
  ],
  "Review speed": [
    "Délai d'examen",
    "Vitès egzamen",
    "Rapidez de revisión",
    "审核速度"
  ],
  "within 48h": [
    "sous 48 h",
    "nan 48 èdtan",
    "en 48 h",
    "48 小时内"
  ],
  "data unavailable": [
    "données indisponibles",
    "done pa disponib",
    "datos no disponibles",
    "数据不可用"
  ],
  "{count} reviewed · target 48h": [
    "{count} examinées · objectif 48 h",
    "{count} egzamine · objektif 48 èdtan",
    "{count} revisadas · objetivo 48 h",
    "已审核 {count} 项 · 目标 48 小时"
  ],
  "Review timestamps unavailable": [
    "Dates d'examen indisponibles",
    "Dat egzamen yo pa disponib",
    "Fechas de revisión no disponibles",
    "审核时间戳不可用"
  ],
  "Queue mix": [
    "Répartition de la file",
    "Repatisyon lis datant",
    "Distribución de la cola",
    "队列构成"
  ],
  "waiting": [
    "en attente",
    "ap tann",
    "pendientes",
    "待处理"
  ],
  "Submitted": [
    "Soumis",
    "Soumèt",
    "Enviado",
    "已提交"
  ],
  "In review": [
    "En cours d'examen",
    "An egzamen",
    "En revisión",
    "审核中"
  ],
  "Needs info": [
    "Informations requises",
    "Bezwen enfòmasyon",
    "Falta información",
    "待补充信息"
  ],
  "Approved": [
    "Approuvé",
    "Apwouve",
    "Aprobado",
    "已批准"
  ],
  "Rejected": [
    "Refusé",
    "Rejte",
    "Rechazado",
    "已拒绝"
  ],
  "Closed": [
    "Clôturé",
    "Fèmen",
    "Cerrado",
    "已关闭"
  ],
  "pending": [
    "en attente",
    "annatant",
    "pendiente",
    "待处理"
  ],
  "verified": [
    "vérifié",
    "verifye",
    "verificado",
    "已验证"
  ],
  "rejected": [
    "refusé",
    "rejte",
    "rechazado",
    "已拒绝"
  ],
  "Money snapshot": [
    "Aperçu financier",
    "Apèsi finansye",
    "Resumen financiero",
    "财务概况"
  ],
  "Finance": [
    "Finances",
    "Finans",
    "Finanzas",
    "财务"
  ],
  "Completed this week": [
    "Terminées cette semaine",
    "Fini semèn sa a",
    "Completadas esta semana",
    "本周已完成"
  ],
  "Pending settlement": [
    "Règlement en attente",
    "Règleman annatant",
    "Liquidación pendiente",
    "待结算"
  ],
  "Failed or flagged": [
    "Échouées ou signalées",
    "Echwe oswa make",
    "Fallidas o marcadas",
    "失败或已标记"
  ],
  "Refunds waiting": [
    "Remboursements en attente",
    "Ranbousman annatant",
    "Reembolsos pendientes",
    "待退款"
  ],
  "Payouts due": [
    "Versements dus",
    "Peman pou fèt",
    "Pagos pendientes",
    "待打款"
  ],
  "Feature health": [
    "État des services",
    "Eta sèvis yo",
    "Estado de servicios",
    "服务健康状况"
  ],
  "Ecosystem": [
    "Écosystème",
    "Ekosistèm",
    "Ecosistema",
    "生态系统"
  ],
  "Service-health metrics are not supplied by the current authorized endpoint.": [
    "Les indicateurs d'état des services ne sont pas fournis par le point d'accès autorisé actuel.",
    "Pwen aksè otorize aktyèl la pa bay mezi sou eta sèvis yo.",
    "El punto de acceso autorizado actual no proporciona métricas de estado de servicios.",
    "当前已授权接口不提供服务健康指标。"
  ],
  "Unavailable": [
    "Indisponible",
    "Pa disponib",
    "No disponible",
    "不可用"
  ],
  "Content and promotions": [
    "Contenus et promotions",
    "Kontni ak pwomosyon",
    "Contenido y promociones",
    "内容及促销"
  ],
  "Content": [
    "Contenu",
    "Kontni",
    "Contenido",
    "内容"
  ],
  "Live —": [
    "En ligne —",
    "Anliy —",
    "En directo —",
    "已发布 —"
  ],
  "Scheduled —": [
    "Planifiés —",
    "Planifye —",
    "Programados —",
    "已计划 —"
  ],
  "Drafts —": [
    "Brouillons —",
    "Bouyon —",
    "Borradores —",
    "草稿 —"
  ],
  "Expiring —": [
    "Expire bientôt —",
    "Pral ekspire —",
    "Próximos a vencer —",
    "即将到期 —"
  ],
  "Custom range": [
    "Période personnalisée",
    "Peryòd pèsonalize",
    "Período personalizado",
    "自定义范围"
  ],
  "Choose a start and end date. The chart will show only timestamped authorized records within this range.": [
    "Choisissez une date de début et de fin. Le graphique affiche uniquement les enregistrements autorisés et horodatés de cette période.",
    "Chwazi dat kòmansman ak dat fen. Grafik la montre sèlman dosye otorize ki gen dat nan peryòd sa a.",
    "Elige una fecha de inicio y fin. El gráfico solo muestra registros autorizados con fecha y hora dentro del período.",
    "请选择开始和结束日期。图表仅显示此期间带时间戳的已授权记录。"
  ],
  "{range} selected range": [
    "Période sélectionnée : {range}",
    "Peryòd chwazi: {range}",
    "Período seleccionado: {range}",
    "已选范围：{range}"
  ],
  "Service breakdown is unavailable until authorized live transaction data is connected.": [
    "La répartition par service est indisponible tant que les données de transactions autorisées en direct ne sont pas connectées.",
    "Repatisyon pa sèvis pa disponib jiskaske done tranzaksyon otorize an dirèk konekte.",
    "El desglose por servicio no está disponible hasta conectar los datos autorizados de transacciones en tiempo real.",
    "接入已授权的实时交易数据后才能查看服务明细。"
  ],
  "Team and recent activity": [
    "Équipe et activité récente",
    "Ekip ak aktivite resan",
    "Equipo y actividad reciente",
    "团队及近期活动"
  ],
  "Audit log": [
    "Journal d'audit",
    "Jounal odit",
    "Registro de auditoría",
    "审计日志"
  ],
  "{count} unassigned": [
    "{count} non attribués",
    "{count} pa asiyen",
    "{count} sin asignar",
    "{count} 项未分配"
  ],
  "No recent activity.": [
    "Aucune activité récente.",
    "Pa gen aktivite resan.",
    "No hay actividad reciente.",
    "暂无近期活动。"
  ],
  "Enter both dates in YYYY-MM-DD format.": [
    "Saisissez les deux dates au format AAAA-MM-JJ.",
    "Antre toude dat yo nan fòma AAAA-MM-JJ.",
    "Introduce ambas fechas en formato AAAA-MM-DD.",
    "请按 YYYY-MM-DD 格式输入两个日期。"
  ],
  "End date cannot be before the start date.": [
    "La date de fin ne peut pas précéder la date de début.",
    "Dat fen an pa ka anvan dat kòmansman an.",
    "La fecha final no puede ser anterior a la inicial.",
    "结束日期不能早于开始日期。"
  ],
  "Choose dates between {start} and {end}.": [
    "Choisissez des dates entre {start} et {end}.",
    "Chwazi dat ant {start} ak {end}.",
    "Elige fechas entre {start} y {end}.",
    "请选择 {start} 至 {end} 之间的日期。"
  ],
  "7D": [
    "7 j",
    "7 jou",
    "7 d",
    "7天"
  ],
  "30D": [
    "30 j",
    "30 jou",
    "30 d",
    "30天"
  ],
  "90D": [
    "90 j",
    "90 jou",
    "90 d",
    "90天"
  ],
  "1Y": [
    "1 an",
    "1 ane",
    "1 a",
    "1年"
  ],
  "Custom": [
    "Personnalisé",
    "Pèsonalize",
    "Personalizado",
    "自定义"
  ],
  "Operations Queue": [
    "File des opérations",
    "Lis datant operasyon",
    "Cola de operaciones",
    "运营队列"
  ],
  "Documents to verify": [
    "Documents à vérifier",
    "Dokiman pou verifye",
    "Documentos por verificar",
    "待核实文件"
  ],
  "Over 48 hours": [
    "Plus de 48 heures",
    "Plis pase 48 èdtan",
    "Más de 48 horas",
    "超过 48 小时"
  ],
  "oldest {days}d": [
    "plus ancien : {days} j",
    "pi ansyen: {days} jou",
    "más antiguo: {days} d",
    "最久 {days} 天"
  ],
  "Search business, reviewer, service": [
    "Rechercher une entreprise, un examinateur, un service",
    "Chèche biznis, moun k ap egzamine, sèvis",
    "Buscar negocio, revisor o servicio",
    "搜索商家、审核员、服务"
  ],
  "Board": [
    "Tableau",
    "Tablo",
    "Tablero",
    "看板"
  ],
  "List": [
    "Liste",
    "Lis",
    "Lista",
    "列表"
  ],
  "Documents": [
    "Documents",
    "Dokiman",
    "Documentos",
    "文件"
  ],
  "+ Assign": [
    "+ Attribuer",
    "+ Asiyen",
    "+ Asignar",
    "+ 分配"
  ],
  "Clear over-48h filter": [
    "Effacer le filtre plus de 48 h",
    "Retire filtè plis pase 48 èdtan",
    "Quitar filtro de más de 48 h",
    "清除超 48 小时筛选"
  ],
  "Clear unassigned filter": [
    "Effacer le filtre non attribué",
    "Retire filtè pa asiyen",
    "Quitar filtro sin asignar",
    "清除未分配筛选"
  ],
  "Waiting {days}d": [
    "En attente depuis {days} j",
    "Ap tann depi {days} jou",
    "Pendiente desde hace {days} d",
    "已等待 {days} 天"
  ],
  "Nothing here.": [
    "Aucun élément.",
    "Pa gen anyen isit la.",
    "Nada aquí.",
    "暂无内容。"
  ],
  "oldest first": [
    "les plus anciens d'abord",
    "pi ansyen an premye",
    "más antiguos primero",
    "最早提交优先"
  ],
  "documents being reviewed": [
    "documents en cours d'examen",
    "dokiman anba egzamen",
    "documentos en revisión",
    "文件审核中"
  ],
  "waiting on applicant": [
    "en attente du demandeur",
    "ap tann moun ki fè demann nan",
    "a la espera del solicitante",
    "等待申请人"
  ],
  "Business": [
    "Entreprise",
    "Biznis",
    "Negocio",
    "商家"
  ],
  "Stage": [
    "Étape",
    "Etap",
    "Etapa",
    "阶段"
  ],
  "Age": [
    "Ancienneté",
    "Konbyen tan",
    "Antigüedad",
    "等待时长"
  ],
  "Reviewer": [
    "Examinateur",
    "Moun k ap egzamine",
    "Revisor",
    "审核员"
  ],
  "{days}d": [
    "{days} j",
    "{days} jou",
    "{days} d",
    "{days} 天"
  ],
  "No applications match.": [
    "Aucune demande correspondante.",
    "Pa gen demann ki koresponn.",
    "No hay solicitudes coincidentes.",
    "没有匹配的申请。"
  ],
  "No submitted documents are waiting for review. Open an application to see missing requirements.": [
    "Aucun document soumis n'est en attente d'examen. Ouvrez une demande pour voir les pièces manquantes.",
    "Pa gen dokiman soumèt k ap tann egzamen. Louvri yon demann pou wè sa ki manke.",
    "No hay documentos enviados pendientes de revisión. Abre una solicitud para ver los requisitos faltantes.",
    "没有已提交文件待审核。打开申请可查看缺失材料。"
  ],
  "No submitted documents are awaiting review.": [
    "Aucun document soumis n'est en attente d'examen.",
    "Pa gen dokiman soumèt k ap tann egzamen.",
    "No hay documentos enviados pendientes de revisión.",
    "没有已提交文件待审核。"
  ],
  "No closed applications.": [
    "Aucune demande clôturée.",
    "Pa gen demann ki fèmen.",
    "No hay solicitudes cerradas.",
    "没有已关闭的申请。"
  ],
  "Start date (YYYY-MM-DD)": [
    "Date de début (AAAA-MM-JJ)",
    "Dat kòmansman (AAAA-MM-JJ)",
    "Fecha de inicio (AAAA-MM-DD)",
    "开始日期 (YYYY-MM-DD)"
  ],
  "End date (YYYY-MM-DD)": [
    "Date de fin (AAAA-MM-JJ)",
    "Dat fen (AAAA-MM-JJ)",
    "Fecha de fin (AAAA-MM-DD)",
    "结束日期 (YYYY-MM-DD)"
  ],
  "Cancel": [
    "Annuler",
    "Anile",
    "Cancelar",
    "取消"
  ],
  "Apply range": [
    "Appliquer la période",
    "Aplike peryòd la",
    "Aplicar período",
    "应用范围"
  ],
  "Close ×": [
    "Fermer ×",
    "Fèmen ×",
    "Cerrar ×",
    "关闭 ×"
  ],
  "{count} of 3 docs": [
    "{count} documents sur 3",
    "{count} sou 3 dokiman",
    "{count} de 3 documentos",
    "{count}/3 份文件"
  ]
};
const indexes={fr:0,ht:1,es:2,'zh-Hans':3} as const;
export function operationalText(locale:WantissLocale,source:string,values:Record<string,string|number>={}):string{
 const text=locale==='en'?source:copy[source]?.[indexes[locale]]??source;
 return text.replace(/\{([a-zA-Z]+)\}/g,(match,key)=>Object.prototype.hasOwnProperty.call(values,key)?String(values[key]):match);
}
