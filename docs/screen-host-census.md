# Tiss Admin screen host census

WP-02 source trace at `2a91f12ebd8ec916204ad3d33b70064aa544bb2c`. The IDs below match the consumer master census. This trace covers the 16 dispatch keys at the Admin shell boundary. Role-filtered modules, drawers, tab content and their runtime states have separate acceptance work.

[Screen host](../src/features/admin/shell/ScreenHost.tsx) maps all 16 [navigation IDs](../src/features/admin/shell/Nav.tsx) to renderers. The seven dock tabs are also eligible for first authorized entry. The [shell](../src/features/admin/AdminApp.tsx) resolves the first visible tab once for the authenticated identity. [Access checks](../src/features/admin/state/access.ts) require active staff with the screen’s section grant, except for the ingredient request route, which uses `goodies.requests`. Screen-specific and backend permissions still apply to actions.

| Census ID | Host key | Entry, access and return trace |
| --- | --- | --- |
| `WTX-ADMIN-HOST-A-af9993211f72` | `overview` | Initial default, dock, and No access recovery. Overview section. Leave by dock. |
| `WTX-ADMIN-HOST-A-1dbd766e66f2` | `operations` | Dock and service, business, and workspace shortcuts. Operations section. Leave by dock. |
| `WTX-ADMIN-HOST-A-8e4e05c4d270` | `ecosystem` | Dock and return from the service hub and workspaces. Ecosystem section. Leave by dock. |
| `WTX-ADMIN-HOST-A-0aafea622075` | `content` | Dock, customer editor return, and workspace content shortcuts. Content section. Leave by dock. The palette editor is a Content Studio section. |
| `WTX-ADMIN-HOST-A-c18cae48f4fb` | `finance` | Dock and service hub and workspace shortcuts. Finance section. Leave by dock. |
| `WTX-ADMIN-HOST-A-d80b1c8f18d2` | `analytics` | Dock. Analytics section. Leave by dock or use the selected service shortcut. |
| `WTX-ADMIN-HOST-A-a1980e987516` | `people` | Dock and workspace shortcuts. People section. Leave by dock. |
| `WTX-ADMIN-HOST-A-7d6c452f41af` | `business` | Ecosystem business records, applications drawer, and People links. Operations section. The renderer distinguishes list and selected record. It links back to the list and Ecosystem. `NavProvider.back` can restore the previous screen and falls back to Operations. |
| `WTX-ADMIN-HOST-A-07be6e4dda41` | `hub` | Ecosystem service card/list, search, analytics and transaction drawer. Ecosystem section, with an additional Super Admin gate for the Konsoliss service. The Back control goes to Ecosystem. |
| `WTX-ADMIN-HOST-A-e1cb27e6d520` | `editor` | Content Studio and the Goodies content editor shortcut. Content section. Returns to the Editor section of Content Studio. |
| `WTX-ADMIN-HOST-A-c155657ab19a` | `potssy` | Service hub module dispatch with a registered Potssy module. Ecosystem section. Returns to Ecosystem. |
| `WTX-ADMIN-HOST-A-5bdefa9676e0` | `workspace` | Service hub module dispatch for a generic service workspace. Ecosystem section. Returns to Ecosystem. |
| `WTX-ADMIN-HOST-A-24e554c1bef8` | `goodies` | Service hub module dispatch, promotions or Goodies product notifications. Ecosystem section plus module-specific checks. Leave by dock or follow the customer editor shortcut. |
| `WTX-ADMIN-HOST-A-134c6631b9f3` | `goodiesRequests` | Ingredient request notification. View uses `goodies.requests`, edit controls require level 2 or higher. Leave by dock. |
| `WTX-ADMIN-HOST-A-5017ffe1e145` | `branding` | Settings → Branding & identity. Content section plus server-side branding policy. Leave by dock. |
| `WTX-ADMIN-HOST-A-df9911cca93f` | `konsoliss` | Service hub module dispatch. Ecosystem section plus the feature’s Super Admin requirement. Returns to the Konsoliss hub. |

`NoAccess` is a shared state that can open the access request drawer or return to Overview. `NotPorted` is a shell fallback with zero missing keys in the current 16-entry map. The fallback and the role states remain in the runtime queue. [Module dispatch](../src/features/admin/screens/ecosystem/useOpenModule.ts) uses a dedicated screen for Goodies, Konsoliss and known Potssy modules and routes other modules to the shared workspace. Record-level and module-level state still needs reconciliation before an Admin page total can be reported.
