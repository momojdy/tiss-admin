# Tiss Admin screen host census

WP-02 source trace at `2a91f12ebd8ec916204ad3d33b70064aa544bb2c`. The IDs below match the consumer master census. This trace covers the 16 dispatch keys at the Admin shell boundary. Role-filtered modules, drawers, tab content and their runtime states have separate acceptance work.

[Screen host](../src/features/admin/shell/ScreenHost.tsx) maps all 16 [navigation IDs](../src/features/admin/shell/Nav.tsx) to renderers. The seven dock tabs are also eligible for first authorized entry. The [shell](../src/features/admin/AdminApp.tsx) resolves the first visible tab once for the authenticated identity. [Access checks](../src/features/admin/state/access.ts) require active staff with the screen’s section grant, except for the ingredient request route, which uses `goodies.requests`. Screen-specific and backend permissions still apply to actions.

| Census ID | Host key | Entry, access and return trace |
| --- | --- | --- |
| `WTX-ADMIN-HOST-A-af9993211f72` | `overview` | Initial default and first No access recovery destination when granted. Overview section. Leave by dock. |
| `WTX-ADMIN-HOST-A-1dbd766e66f2` | `operations` | Dock and service, business, and workspace shortcuts. Operations section. Leave by dock. |
| `WTX-ADMIN-HOST-A-8e4e05c4d270` | `ecosystem` | Dock and return from the service hub and workspaces. Ecosystem section. Leave by dock. |
| `WTX-ADMIN-HOST-A-0aafea622075` | `content` | Dock, customer editor return, and workspace content shortcuts. Content section. Leave by dock. The palette editor is a Content Studio section. |
| `WTX-ADMIN-HOST-A-c18cae48f4fb` | `finance` | Dock and service hub and workspace shortcuts. Finance section. Leave by dock. |
| `WTX-ADMIN-HOST-A-d80b1c8f18d2` | `analytics` | Dock. Analytics section. Leave by dock or use the selected service shortcut. |
| `WTX-ADMIN-HOST-A-a1980e987516` | `people` | Dock and workspace shortcuts. People section. Leave by dock. |
| `WTX-ADMIN-HOST-A-7d6c452f41af` | `business` | Ecosystem business records, applications drawer and People links. The host checks Operations access and the renderer uses the authorized Ecosystem snapshot. Directory controls open the list. A People entry opens the linked ID and returns to People. Profiles link applications to their exact queue records. |
| `WTX-ADMIN-HOST-A-07be6e4dda41` | `hub` | Ecosystem service card/list, search, analytics and transaction drawer. Ecosystem section, with an additional Super Admin gate for the Konsoliss service. The Back control goes to Ecosystem. |
| `WTX-ADMIN-HOST-A-e1cb27e6d520` | `editor` | Content Studio Overview and Editor sections, plus Goodies and Konsoliss shortcuts. Content access. Returns to the originating Studio section. The workspace shortcuts return to Editor. |
| `WTX-ADMIN-HOST-A-c155657ab19a` | `potssy` | Service hub module dispatch with a registered Potssy module. Ecosystem section. Returns to Ecosystem. |
| `WTX-ADMIN-HOST-A-5bdefa9676e0` | `workspace` | Service hub module dispatch for a generic service workspace. Ecosystem section. Returns to Ecosystem. |
| `WTX-ADMIN-HOST-A-24e554c1bef8` | `goodies` | Service hub module dispatch, promotions or Goodies product notifications. Ecosystem section plus module-specific checks. Leave by dock or follow the customer editor shortcut. |
| `WTX-ADMIN-HOST-A-134c6631b9f3` | `goodiesRequests` | Ingredient request notification. View uses `goodies.requests`, edit controls require level 2 or higher. Leave by dock. |
| `WTX-ADMIN-HOST-A-5017ffe1e145` | `branding` | Settings → Branding & identity. Active Super Admin. The editor waits for saved branding and returns through Settings or the dock. |
| `WTX-ADMIN-HOST-A-df9911cca93f` | `konsoliss` | Service hub module dispatch. Ecosystem section plus the feature’s Super Admin requirement. Returns to the Konsoliss hub. |

`NoAccess` can open the access request drawer or return to the first authorized tab. `NotPorted` is a shell fallback with zero missing keys in the current 16-entry map. Module dispatch uses a dedicated screen for Goodies, Konsoliss and known Potssy modules and routes other modules to the shared workspace. Record-level and module-level state still needs reconciliation before an Admin page total can be reported. [Module dispatch](../src/features/admin/screens/ecosystem/useOpenModule.ts)

## Auth views and return paths

One [AuthFlow host](../src/features/admin/auth/AuthFlow.tsx) renders seven conditional views. These source IDs track substantive steps and states of that host.

| Census ID | View | Entry, action and return |
| --- | --- | --- |
| `WTX-ADMIN-AUTH-A-729d77b2a840` | Sign in | Default and return from account information, recovery and denial. Dashboard entry requires a confirmed email, active staff, accepted invitation, loaded grants and matching session. |
| `WTX-ADMIN-AUTH-A-d18594deb3ab` | Account information | Sign in → Create your account. Explains staff invitation requirements. Back to sign in. |
| `WTX-ADMIN-AUTH-A-055f40bde35d` | Forgot password | Sign-in link. Validates the work email and submits a recovery request. Success opens the code view. Back to sign in. |
| `WTX-ADMIN-AUTH-A-7df543fdcbdb` | Recovery code | Sent after a recovery request. Verify the six-digit code or request another email. A verified code enters Reset. Back to sign in. |
| `WTX-ADMIN-AUTH-A-eac01faf09be` | Accept invitation | Validated invitation link or eligible pending staff record after sign-in. Sets a password and calls the protected acceptance RPC. Returns to sign in after completion. |
| `WTX-ADMIN-AUTH-A-56fdb5bb947e` | Reset password | Verified recovery link, recovery session or successful code check. Sets the new password, signs out and returns to sign in. |
| `WTX-ADMIN-AUTH-A-b81773d3b735` | Blocked | Missing, inactive or expired staff at sign-in. The handler signs out before presenting the state. Back to sign in. |

On Admin `5e339672d4b49aeed4730e0a2cd72a758c15fd8f`, all 17 existing `npm run test:auth` tests passed. They verify transport, link handling and dashboard restoration logic with test responses. Installed authentication interactions, active versus restricted staff shell rendering and nested module navigation remain open.

## Authentication runtime trace

Chromium rendered the actual `AuthFlow` on a 390 × 852 viewport in both appearances. The loopback fixture covered staff sign-in, invitation-only creation, password recovery entry, the sent-code form, verified reset, verified invitation display and blocked staff access. It also checked missing credentials, invalid OTP, return navigation and sign-out on missing staff access. The 14 PNGs and JSON results are included in the paired WP-02 evidence bundle.

The fixture supplies isolated Auth and staff responses. Live email delivery, token redemption, completed writes and installed-device behavior require separate checks.

## Host and Auth classifications

All 16 shell keys identify page destinations and have isolated browser or Android runtime traces. No access is a permission state, and Not ported is the shell's fallback state. Auth contributes six distinct full-screen steps and one blocked state within its existing host. The earlier fixture verified the rendered invitation and reset steps, with real token redemption and email delivery assigned to their own acceptance checks. [Paired runtime register](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/RUNTIME_RECONCILIATION.json)

### Ingredient request notification runtime trace

Chromium opened an owned notification as a staff member with `goodies.requests:view`. The Ingredient requests page displayed the isolated PostgreSQL request and disabled Approve and Save rules. The notification's read state persisted, and the Analytics dock returned to the starting workspace. An Ecosystem-only staff member could read their own notification but reached No access and returned to Ecosystem. The denied route made zero ingredient page RPC calls. Direct PostgreSQL-backed RPC checks also denied the ungranted and anonymous sessions. [Paired ingredient evidence](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_INGREDIENT_ROUTE_VERIFICATION.json)

### Product submission notification runtime trace

The `goodiesProducts` notification opens the existing Product review module inside Goodies Admin. In Chromium, a staff member with `ecosystem:view` and `goodies.ops:view` opened the pending synthetic product and returned to Ecosystem. The notification's read state persisted. Approve and Reject were disabled, the tracked review RPC returned `42501` for the viewer, and the anonymous catalogue returned zero rows for the pending product. A staff member without the Ecosystem grant reached No access from their own notice and returned to Analytics. [Paired product evidence](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_PRODUCT_NOTICE_VERIFICATION.json)

### Goodies Service Hub module aliases

The Goodies Hub offers ten entries into 15 module selectors. Categories opens the Content editor module. Settings opens Fees. The router also declares legacy names Products and catalog, Library and Promos. Chromium opened the same pending product from both the Hub and its notification. The Categories shortcut required Content access, and Settings opened Fees with publishing disabled for the viewer. The permitted Ecosystem dock recovered each path. [Module map](../src/features/admin/screens/ecosystem/useOpenModule.ts) · [Paired Hub evidence](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_GOODIES_HUB_VERIFICATION.json)

## Registered detail drawers

Four source modules register 14 drawer keys for 13 renderers. The Transactions and Refunds sections pass the same invoice ID through `inv` and `rfd` into `TransactionDrawer`. Six keys have a mounted isolated runtime trace. The shell's Notifications, Search and form drawers use separate local overlay mounts. [Paired runtime register](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/RUNTIME_RECONCILIATION.json)

| Key | Entry and return | Disposition |
| --- | --- | --- |
| `app` | Operations, Search and service workspace application rows. Close to the source or open the linked business profile. | Isolated runtime trace. |
| `inv` | Finance Transactions and Wallet, search, or a service workspace record. Close to source or open the related service when permitted. | Isolated runtime trace from Finance Transactions. |
| `rfd` | Finance Refunds to the shared transaction renderer. Close to Refunds. | Alias with its own isolated runtime trace. |
| `staff` | People Staff, Invitations, Access Matrix and Search. Close to the originating list. | Isolated runtime trace from staff rows and matrix. |
| `acc` | People Accounts and Restrictions, Search and service records. Close to source. | Isolated runtime trace from Accounts and Restrictions. |
| `aud` | People Audit log. Close to the logged events. | Isolated runtime trace. |
| `doc` | Prototype document drawer reopen. Signed-in Operations uses the application drawer's View file action and a signed object URL. | Dormant renderer. The existing signed-file evidence covers the live application drawer. |
| `case` | Service workspace support rows. The shared snapshot labels its cases `Support`, and the service directory has no `Support` workspace. Overview directs open support cases to the Operations application list. | Source-reconciled gap. Live case-detail entry and return need a shared support contract. |
| `req` | People Requests and responses from the local access-request store. | Dormant after signed-in hydration. The signed-in request action directs users to a Super Admin. |
| `grant` | Prototype grant and request details backed by the local grants store. | Signed-in People Permissions uses the canonical grant directory and opens the existing `staff` drawer by UUID. The legacy `grant` drawer remains disconnected from the signed-in flow. |
| `cust` | Signed-in People → Customers opens the selected customer UUID from the scoped People snapshot. | The prototype `db.CUST` path remains in Search. Signed-in global Search already opens these profiles under Accounts. |
| `stl` | Finance Settlements uses `db.SET`. | The generic list is disconnected. Goodies settlement uses its dedicated server-backed module. |
| `pay` | Finance Payouts uses `db.PAYO`. | The generic list is disconnected. The drawer's local approval action has no provider call. |
| `rec` | Finance Reconciliation uses `db.RECO`. | The generic list is disconnected. The drawer's local resolution action only updates in-memory state. |

The service hub, two service workspace branches and global search still reference `ban`, which has no drawer factory. These references use `db.BN`, which signed-in hydration clears and leaves empty. The initial notification seed also contains `gp` without a factory. Signed-in hydration clears those sample notices before the shell reads the two active Goodies notification types. [Drawer registry](../src/features/admin/overlays/registry.ts) · [Signed-in hydration](../src/features/admin/lib/hydrateAdminState.ts) · [Notification router](../src/features/admin/shell/NotificationsSheet.tsx)

## Staff shell runtime trace

The Admin export at `f9e6abf` was tested in Chromium against disposable GoTrue, PostgREST and PostgreSQL 17.6. It used the tracked staff and grant read policies, with synthetic identities and SQL-seeded grants.

| Case | Observed result |
| --- | --- |
| Active Super Admin | Overview opened with all seven tabs visible. Analytics opened, then Overview opened again. |
| Restricted active staff | Analytics opened as the only permitted tab and restored on reload. PostgreSQL allowed the live Analytics grant and denied Overview, expired Finance and revoked People. |
| Suspended staff | The real Auth login returned a session, then Admin called logout and showed Staff access unavailable. Permission grants were never requested. |

Two runs passed all four backend and browser checks. The test used temporary local web dependencies and covered the shell and staff read policies. Admin data snapshots and installed-device behavior remain in the runtime queue. [Paired evidence and screenshot hashes](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_STAFF_VERIFICATION.json)

Operations → Business applications → application details → Approve uses the existing Operations grant and requires three verified documents. The approval dialog describes whether the action creates the applicant's first workspace or verifies an existing linked business. Applicant submission, staff document review, staff approval and applicant workspace opening passed against isolated Supabase. The approval part of that test used an authenticated Operations reviewer through the Admin RPCs. [Paired first-workspace evidence](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_BUSINESS_SPACE_ONBOARDING_VERIFICATION.json)

## Ecosystem and service workspace runtime trace

Chromium at 390 × 852 used signed-in local staff and the tracked Ecosystem dashboard snapshot RPC over PostgREST. The snapshot displayed one private synthetic business. An Ecosystem-only grant could read the Ecosystem snapshot. Finance and Operations snapshots were denied, and an Analytics-only grant could not read Ecosystem.

| Entry or state | Browser result |
| --- | --- |
| Ecosystem Grid, Table and global search | Each opened the same Stays service hub. Hub Back returned to the directory with its Stays filter. |
| Stays hub → Bookings | The generic workspace opened the Bookings module. Searching and clearing produced the expected empty states. The workspace’s Ecosystem control returned to the directory. |
| Potssy, Goodies and Konsoliss | Campaign approvals opened Potssy’s dedicated workspace and displayed its unavailable workflow state. Goodies Overview and Konsoliss Overview opened their dedicated workspaces. Konsoliss returned through its hub. |
| Ecosystem-only staff | Only the Ecosystem tab was visible. Konsoliss was absent from the directory and global search. Propose service and Export were hidden. The Stays Finance shortcut showed No access, and its recovery button opened Ecosystem. |

### Android staff role trace

The Android walk exposed React Native warnings from raw labels in the Ecosystem directory. The sort, export and Business records labels now use the existing text components. TypeScript, the fresh Admin web export, seven access contracts and 26 isolated browser and backend checks passed with that change.

Maestro signed in as synthetic Ecosystem staff on an Android 35 emulator. The flow filtered the directory to Stays, opened the hub, tapped Transactions matched, saw No access and returned to Ecosystem using the offered action. GoTrue and PostgREST ran against disposable PostgreSQL. All 27 paired checks passed, including 26 browser and backend scenarios. [Android role evidence](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_ANDROID_ROLE_VERIFICATION.json)

To repeat the device check, open the Admin development bundle in Expo Go on a local emulator. In a disposable source copy, point the backend at `http://127.0.0.1:5079` and disable monitoring. From the Consumer checkout, run `node scripts/test-goodies-local-api.cjs --native-bin <postgres-bin> --admin-browser-root <admin-export> --admin-repo ../tiss-admin --admin-android-serial <emulator-serial> --report <report-json>`. The driver generates the staff account and maps the emulator port to the disposable backend for the duration of the test. The verified device flow is [admin-ecosystem-expo-go.yaml](../tests/native/admin-ecosystem-expo-go.yaml).

The previous export closed the global search drawer without navigating to the selected service. It also exposed Konsoliss search results to Ecosystem-only staff and sent Finance access recovery to an unavailable Overview. The current navigation provider includes the drawers, service search applies the directory’s access rule, and recovery uses the first authorized tab. Analytics and transaction drawer service aliases still need populated snapshot walks. Native behavior and service data operations are outside this run. [Paired run and screenshot hashes](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_ECOSYSTEM_VERIFICATION.json)

## Business Records and Operations runtime trace

The local snapshot contained two businesses with the same displayed name. The northern workspace's pending application retained an older name. The pre-fix export displayed the southern workspace's application in the northern detail and reopened the stale detail from the Business Records control. The revised detail matches the canonical business ID, while the directory's Business Records controls open the list.

Selecting the northern workspace's application opened the Operations List filtered by its exact application ID. Opening that row showed the linked application drawer and its server-provided document metadata. Approval remained blocked with two required documents missing. Private file opening and a successful approval from the Admin drawer are separate checks. [Paired test and screenshot hashes](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_OPERATIONS_VERIFICATION.json)

## Finance and Analytics runtime trace

Finance Transactions (`inv`) and Finance Refunds (`rfd`) opened the same transaction drawer and displayed the same pending amount from the isolated snapshot. Arts & Lits linked to its directory hub, Analytics Stayz linked to Stays, and an unmapped Analytics service stayed in Analytics. Finance-only staff could read the transaction while the related service link was unavailable. The old drawer's local refund submission was removed. This run did not exercise the financial action queue, receipt data or native behavior. [Paired verification](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_FINANCE_NAVIGATION_VERIFICATION.json)

## Paired first-workspace approval

The applicant uploaded three synthetic documents in the Consumer web export. Staff acted through the Admin web export with explicitly seeded Operations edit, approval and Ecosystem view grants in the same test backend. View file fetched bytes that matched the uploaded fixture through a signed URL. Staff verified all three documents and approved the application. The Closed drawer opened the exact workspace profile, and Business Space read the same workspace through its member query. The baseline opened the list instead of the linked profile. The corrected drawer shows the profile link only for a linked business and an authorized viewer. [Evidence and screenshot hashes](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_PAIRED_APPROVAL_VERIFICATION.json)

## Content Studio editor runtime trace

Opening a saved Settings version keeps Settings selected. The editor returns to the Studio section that opened it. The Editor section restores its page selection. The Overview shortcut opens Home and returns to Overview.

Chromium used real local Auth sessions and the tracked CMS read policies. Content viewers could open the private Settings draft in preview mode. Content editors could start a local Settings draft with publishing disabled. Ecosystem-only staff received no private draft rows. The walk covered draft reads, editing controls and navigation. [Paired verification](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_CONTENT_VERIFICATION.json)

The dedicated Goodies and Konsoliss shortcuts open their own editors and return to Content Studio → Editor with the same service selected. An Ecosystem-only session following the Goodies shortcut reached the existing Content access denial and returned to Ecosystem. [Dedicated editor verification](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_DEDICATED_EDITORS_VERIFICATION.json)

## People staff and account restrictions runtime trace

The access matrix and employee list now open staff records by account ID. In the isolated browser run, Super Admin opened two records with the same displayed name and read each record's own grant in the access editor. The previous export read the same grant twice.

A People viewer could see their own staff record and a permitted restriction. Both Accounts and Restrictions opened the selected account. The drawer displayed the current suspension and the earlier lift, with protected actions unavailable to the viewer. [Paired verification](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_PEOPLE_VERIFICATION.json)

People → Businesses opens the selected application's linked workspace profile by ID. Its People button restores the Businesses section. An application awaiting a workspace opens the exact Operations queue record. [Paired browser evidence](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_PEOPLE_BUSINESS_VERIFICATION.json)

People → Audit log opened a persisted event and returned to the list. The audit RPC returned zero rows to the People viewer without an audit grant. No access and Account both direct signed-in staff to a Super Admin while the durable request workflow is pending. The previous submission showed success after creating only a temporary browser record. [Audit and access evidence](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_AUDIT_ACCESS_VERIFICATION.json)

## People Permissions runtime trace

People → Permissions reads Supabase staff grants under the existing Manage permissions gate. Chromium verified two staff records with the same name and different grant levels. Each row opened the corresponding UUID and displayed that person's grant in Edit access. Closing both drawers restored Permissions and the search. A People viewer lacked the Permissions and Requests tabs. The walk issued zero grant writes. Isolated GoTrue, PostgREST and PostgreSQL backed the run. [Paired verification](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_PERMISSIONS_VERIFICATION.json)

## People Customers runtime trace

The existing People snapshot supplies the customer list and its profile details. Chromium searched for the name shared by a synthetic buyer and vendor, opened the buyer UUID, returned to the same filter and verified the empty search result. Staff without the People grant and anonymous sessions could not read the snapshot. People-only staff could read the profile identity. Restriction status and history required the existing restriction grant. The drawer used the source-backed profile and omitted wallet and orders data that the snapshot cannot supply. Customer coverage is bounded by the existing 500-profile snapshot. [Paired verification](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_CUSTOMERS_VERIFICATION.json)

## Branding and identity runtime trace

Chromium followed Account → Settings → Branding & identity. With the saved record pending, the editor showed a loading state. After loading, Super Admin changed the name against isolated PostgreSQL, preserved the existing logo and wordmark paths and read back an audit event for the same actor. The Settings control reopened the drawer.

Staff with Settings view or edit could open Settings. The Branding entry stayed hidden for both grants. The tracked read RPC permitted active staff and rejected suspended and anonymous sessions. The save RPC rejected a Content editor. [Paired evidence](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/production-readiness/WP02_ADMIN_BRANDING_VERIFICATION.json)
