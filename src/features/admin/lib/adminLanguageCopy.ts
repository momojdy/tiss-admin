import type {WantissLocale} from './locales';
// Explicit admin contexts; never translate an arbitrary merchant or staff name.
const rows = {
  "nav.overview": [
    "Overview",
    "Vue d’ensemble",
    "Apèsi",
    "Resumen",
    "概览"
  ],
  "nav.operations": [
    "Operations",
    "Opérations",
    "Operasyon",
    "Operaciones",
    "运营"
  ],
  "nav.ecosystem": [
    "Ecosystem",
    "Écosystème",
    "Ekosistèm",
    "Ecosistema",
    "生态系统"
  ],
  "nav.content": [
    "Content",
    "Contenu",
    "Kontni",
    "Contenido",
    "内容"
  ],
  "nav.finance": [
    "Finance",
    "Finances",
    "Finans",
    "Finanzas",
    "财务"
  ],
  "nav.analytics": [
    "Analytics",
    "Statistiques",
    "Estatistik",
    "Análisis",
    "数据分析"
  ],
  "nav.people": [
    "People",
    "Utilisateurs",
    "Itilizatè",
    "Usuarios",
    "用户"
  ],
  "dock.menu": [
    "Show / hide menu",
    "Afficher / masquer le menu",
    "Montre / kache meni an",
    "Mostrar / ocultar menú",
    "显示/隐藏菜单"
  ],
  "dock.quickStart": [
    "Quick Start",
    "Démarrage rapide",
    "Kòmanse vit",
    "Inicio rápido",
    "快速入门"
  ],
  "dock.search": [
    "Search",
    "Rechercher",
    "Chèche",
    "Buscar",
    "搜索"
  ],
  "dock.reviewQueue": [
    "Review queue",
    "File des dossiers à examiner",
    "Dosye k ap tann revizyon",
    "Cola de revisión",
    "审核队列"
  ],
  "dock.auditLog": [
    "Audit log",
    "Journal d’audit",
    "Jounal odit",
    "Registro de auditoría",
    "审计日志"
  ],
  "dock.export": [
    "Export",
    "Exporter",
    "Ekspòte",
    "Exportar",
    "导出"
  ],
  "dock.settings": [
    "Settings",
    "Paramètres",
    "Paramèt",
    "Configuración",
    "设置"
  ],
  "dock.help": [
    "Help & Support",
    "Aide et assistance",
    "Èd ak sipò",
    "Ayuda y soporte",
    "帮助与支持"
  ],
  "header.notifications": [
    "Notifications",
    "Notifications",
    "Notifikasyon",
    "Notificaciones",
    "通知"
  ],
  "header.account": [
    "Account menu",
    "Menu du compte",
    "Meni kont lan",
    "Menú de cuenta",
    "账户菜单"
  ],
  "account.title": [
    "Account",
    "Compte",
    "Kont",
    "Cuenta",
    "账户"
  ],
  "account.appearance": [
    "Appearance",
    "Apparence",
    "Aparans",
    "Apariencia",
    "外观"
  ],
  "account.password": [
    "Change password",
    "Modifier le mot de passe",
    "Chanje modpas",
    "Cambiar contraseña",
    "更改密码"
  ],
  "account.preview": [
    "Preview as",
    "Aperçu en tant que",
    "Gade apèsi kòm",
    "Vista previa como",
    "以此身份预览"
  ],
  "account.activity": [
    "My activity",
    "Mon activité",
    "Aktivite mwen",
    "Mi actividad",
    "我的活动"
  ],
  "account.light": [
    "Light",
    "Clair",
    "Klè",
    "Claro",
    "浅色"
  ],
  "account.dark": [
    "Dark",
    "Sombre",
    "Fonse",
    "Oscuro",
    "深色"
  ],
  "account.system": [
    "System",
    "Système",
    "Sistèm",
    "Sistema",
    "跟随系统"
  ],
  "language.title": [
    "App language",
    "Langue de l’application",
    "Lang aplikasyon an",
    "Idioma de la aplicación",
    "应用语言"
  ],
  "language.note": [
    "Saved to your Wantiss account.",
    "Enregistrée dans votre compte Wantiss.",
    "Lang lan anrejistre sou kont Wantiss ou.",
    "Se guarda en tu cuenta Wantiss.",
    "保存到您的 Wantiss 账户。"
  ],
  "language.loading": [
    "Loading language…",
    "Chargement de la langue…",
    "N ap chaje lang lan…",
    "Cargando idioma…",
    "正在加载语言…"
  ],
  "language.saving": [
    "Saving language…",
    "Enregistrement de la langue…",
    "N ap anrejistre lang lan…",
    "Guardando idioma…",
    "正在保存语言…"
  ],
  "language.error": [
    "Could not save your language. Try again.",
    "Impossible d’enregistrer votre langue. Réessayez.",
    "Nou pa t ka anrejistre lang ou. Eseye ankò.",
    "No se pudo guardar tu idioma. Inténtalo de nuevo.",
    "无法保存您的语言，请重试。"
  ],
  "language.signIn": [
    "Please sign in again.",
    "Veuillez vous reconnecter.",
    "Tanpri konekte ankò.",
    "Vuelve a iniciar sesión.",
    "请重新登录。"
  ]
} as const;
export type AdminCopyKey=keyof typeof rows;
const index:Record<WantissLocale,0|1|2|3|4>={en:0,fr:1,ht:2,es:3,'zh-Hans':4};
export const adminCopyKeys=Object.keys(rows) as AdminCopyKey[];
export function translateAdmin(key:AdminCopyKey,locale:WantissLocale){return rows[key][index[locale]];}
