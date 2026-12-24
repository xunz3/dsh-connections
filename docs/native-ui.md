# Native UI review

Reviewed on 2026-12-19 against the pinned 0.2.1-rc.5 SDK, 0.2.2-rc.5 and 0.3.0-rc.4 Hosts. This covers the working tree after 0.1.12, including the three View options groups and drag ordering. Those changes are absent from the published 0.1.12 archive. The earlier remote adapters have separate [compatibility checks](harness-compatibility.md). No alpha build is covered.

Latest Host review on 2026-12-19 covers [0.3.0-rc.4](#030-rc4-host). The inventory below describes the current implementation.

**Next review**

1. Check whether Workspace now accepts multiple sources or exports a controlled View options menu. Keep source identity through every action.
2. Recheck native menus, tooltips and confirmation dialogs for portal placement in Settings, keyboard ownership, focus restoration and busy locks.
3. Evaluate `workspace.picker` inside the selected Host for choosing existing projects. Its store and creation flow belong to that Host. Direct Add workspace still needs directory selection and caller-owned cancellation.

Both clients bundle selected 0.3.0-rc.4 primitives through `native-controls.js` with CSS Modules and shared React. Check source exports, transitive dependencies, peer ranges, theme variables, licenses and recorded digests on every bump. Keep 0.2.1-rc.5 artwork while older Hosts lack the newer theme sprite. Neither artifact should import the primitives package at runtime.

## How to read the inventory

**Native** means Harness renders the surface. **Mixed** identifies a native owner with plugin UI or routing. **Candidate** means an API matches some work, with integration still unverified. **Keep** identifies missing semantics or an intentional plugin responsibility. File names below are relative to `src/client/`. The `./ui` entry re-exports native primitives and adds plugin-specific adapters for menu dismissal, modal ownership and Host status.

### Workspace and sidebar

| Surface and implementation | Finding and action on upgrade |
| --- | --- |
| Sidebar, rail shell, global panels and local-only list · `workspaces.tsx` | **Native.** Without saved connections leave the original tree, shortcuts and extension slots mounted. Check first save, disconnect, last removal and plugin disable with an unsent draft. The unified rail search/add buttons are plugin controls. |
| Unified tree, pinned rows, paging and focus · `WorkspaceBrowser.tsx`, `workspace-catalog.ts`, `workspace-browser-view-model.ts` | **Keep.** The single `sidebar.workspaces` slot and exported props do not supply a multi-Host list. Inspect Workspace's client index, stores and tree each release. Prefer a source-aware provider or publicly renderable controlled list. Test duplicate IDs, nested paths, offline catalogs and selection beyond page one. |
| View options, toolbar, search and order · `WorkspaceBrowser.tsx` | **Mixed.** Native Menu with three independent selections, Tooltip and Input. Match the upstream 200 px menu floor, 36 px toolbar and 32 px rows. Grouping, ordering, archive filters, Pinned only, title search and local preferences remain source-aware. The upstream ViewOptionsMenu is private. |
| Session menu, hover actions, dots and labels · `WorkspaceBrowser.tsx` | **Mixed.** Native Menu, Tooltip, StateDot and MarqueeText. Hold long titles while a menu is open. Revoke callbacks on transport replacement. Host-bound leading, trailing, hover and action slots cannot consume remote IDs. |
| Drag feedback and transitions · `WorkspaceBrowser.tsx`, `workspace-browser.css.ts` | **Mixed.** Native useRowDragPreview and AnimatedRows handle the drag image and session transitions. The plugin maintains manual ordering and paging. Check clone cleanup, reduced motion, focus and large catalogs. |
| Rename, removal, archive confirmation and copy feedback · `WorkspaceBrowser.tsx` | **Mixed.** Native Input and Button for single-line editing and confirmation. Native Toast reports successful copies. Keep persistent clipboard denial feedback, explicit stop-before-archive, busy locks, IME and authority checks. RiskConfirmation requires a checkbox and owns a separate modal layer. |
| Choose computer and choose directory · `workspaces.tsx`, `embedded.tsx` | **Mixed.** HostChooser is a browser dialog with search. Use the native sidebar flow locally. The SSH profile disables the auto selector to avoid system dialogs on a server. On 0.3 use the native `directory.browser.web` factory directly. Older guests delegate the hero flow. 0.2.2 adds the `workspace.picker` factory and `workspace.picker.directoryFlow` child. Test empty and existing projects, cancellation and no local adoption of remote paths. |
| New Session and shortcuts · `workspaces.tsx`, `workspace-shortcuts.ts`, `native-shortcuts.ts` | **Native button, adapted commands.** New `sidebar.session.action` wraps children when creation is allowed. It could add a separate Host action. It does not change the button's target or supply a command interceptor. Recheck public resolver APIs before retaining private registry access. Verify local defaults and no action behind a guest modal. |

### Connections and common controls

| Surface and implementation | Finding and action on upgrade |
| --- | --- |
| Settings navigation and brand · `index.tsx`, `ConnectionsIcon.tsx`, `logo.ts` | **Mixed.** Native `settings.section` and optional `settings.section.icon` own placement. Keep the original mark and asset. New `sidebar.panel.icon` renders registered panel glyphs, not arbitrary settings icons. Verify the fallback on older Hosts. |
| SSH rows, enable switch, version, retry and action menu · `Panel.tsx` | **Mixed.** Native Switch, StateDot, Menu, Tooltip and action icons. The plugin maps managed updates, retry and offline states to labels and actions. |
| SSH discovery, batch selection and manual edit · `AddConnectionDialog.tsx`, `ConnectionForm.tsx` | **Mixed.** Native Checkbox, Input, Button and refresh icon. Keep discovery, mode selection, validation and duplicate prevention. Check refs, required fields, focus and password managers. |
| Diagnostics, update and removal · `Panel.tsx`, `ConnectionDialog.tsx` | **Keep logic.** Compare RiskConfirmation for simple confirmation only. Acknowledgement, sanitized receipts, busy locks and deletion scope must survive. Browser dialog top-layer behavior must work inside native Settings. |
| Menus and anchored overlays · `ui/Menu.tsx`, `ui/keyboard.ts` | **Mixed.** Native Menu and MenuSurface own rendering, keyboard navigation and focus. The adapter registers the active popup for page.close. Use body portals to escape sidebar clipping and inline menus inside browser-modal dialogs. Chromium covered Escape, Tab, dismissal, disabled rows, hit testing and focus restoration. |
| Dialogs and keyboard layers · `ui/Modal.tsx`, `ConnectionDialog.tsx`, `ui/keyboard.ts` | **Mixed.** Use the native Modal CSS module and artwork in the owned overlay. Keep the browser top layer for connection forms, plus foreground, IME and busy-close guards. A bundled useModalLayer has a separate registry from the Host. Chromium covered stacked layers in both orders. |
| Buttons, state dots, tooltip and time · `ui/misc.tsx`, `ui/index.tsx` | **Native primitives.** Button, StateDot, Tooltip and relativeTime come from published sources. HostDot maps connection phases while the caller supplies localized status. Keep small icon-only row targets sized to the native sidebar. |
| Artwork and CSS · `ui/icons.tsx`, `ui/UiStyles.tsx`, `ui/styles.ts`, `styles.ts`, `workspace-browser.css.ts` | **Mixed.** Use inline native Regular icons for both bundles, including menu checks and checkbox marks on pre-sprite Hosts. The Connections logo remains original. Verify currentColor, theme changes and build provenance. |

### Settings and remote documents

| Surface and implementation | Finding and action on upgrade |
| --- | --- |
| Host switcher and Settings title · `settings-host-menu.tsx` | **Mixed.** Local and embedded Settings each register a settings.action. Harness owns the title and Close. Native Menu shows search above eight choices. The plugin supplies filtered names, phase mapping, selection and failure recovery. Chromium covered no matches, keyboard selection, reopen and narrow width. |
| Remote Settings loading, failure and retry · `host-settings.tsx` | **Mixed.** Native shell.overlay hosts plugin status, selector and a guest. Check for a Host-aware Settings entry with presentation acknowledgement, retry and close. Verify no blank backdrop or double Escape. |
| Remote Settings sections and reopen UI · `embedded-settings.tsx`, `native-settings.ts`, `scripts/native-settings.mjs` (repository root) | **Mixed.** The adapted native Settings factory renders forms. Plugin sections delegate permission and session-log rows. Launcher, readiness and projection are custom. When native onboarding marks the document root inert, close the Settings portal without cancelling the guest. The native onboarding dialog then owns input until it releases the launcher. Prefer public per-section ownership and config projection. Verify General remains local and execution changes persist only remotely. |
| Sign-in and onboarding · `settings-native/account-slots.tsx`, `settings-native/account-login.ts`, `login-host.ts` | **Mixed.** Native Account owns operations. Plugin dialogs route browser authorization and copy to this computer. New settings.launcher.notifications is unrelated. Look for an official external-browser presenter. Test cancel, retry, API-key fallback and URL privacy. |
| Remote content frame and splitter · `embedded-layout.tsx` | **Mixed.** Plugin supplies layout, resizing, theme projection and a hidden Settings sidebar. Main, rightbar, bottom and overlays render native slots. Look for a supported content-only layout retaining Settings lifetime. Check one sidebar, resize, files, terminal and theme updates. |
| Remote loading and error states · `workspaces.tsx`, `embedded.tsx` | **Keep.** Plugin notices distinguish SSH, profile, protocol and presentation failures. Compare host-provided status components. A loaded frame alone does not acknowledge navigation. Exercise delayed readiness, timeout, retry and cancellation. |
| Desktop and Web guest · `desktop-guest.tsx`, `host-settings.tsx`, `workspaces.tsx` | **Mixed.** Native Desktop bridge acquires leases. Plugin mounts webview or iframe and handles lifecycle. Prefer a supported isolated guest surface with equivalent partition, release and popup behavior. Verify Desktop separately from Chromium. |

## 0.3.0-rc.4 Host

Compared published [Harness v0.3.0-rc.4](https://github.com/deepseek-ai/deepseek-harness/releases/tag/v0.3.0-rc.4) packages with 0.2.2-rc.5. The local range accepts 0.3 starting at rc.4 and stops before 0.4 prereleases. Remote admission adds exactly 0.3.0-rc.4 with its own Settings bootstrap. Older 0.2 Hosts retain their separate version checks.

### Host upgrade boundaries

| Affected surface | Evidence and decision | Required verification |
| --- | --- | --- |
| Remote permissions and upload consent · `embedded-settings.tsx` | `settings.general.item` still exists, but the Permission Presets and Session Log providers moved `permission` to `settings.general.group.display.item` and `session-log-deepseek` to `settings.general.group.data.item`. The adapter subscribes to the two groups independently and retains the original mapping for older guests. SlotCore tests cover withdrawal and replacement. | Exercise each provider arriving and disappearing independently, reconnect and verify both writes on the remote Host only. |
| Settings build checks · `scripts/native-contracts.mjs` | All three candidate bundles failed the original registration check in individual substitutions. Models still registers `settings.section/models`. The published JS uses backtick literals. The revised checker using TypeScript `isStringLiteralLike` for constants and fields plus the two new slot names passed all three together. Keep rejecting interpolated names and duplicate registrations. | Regression fixtures cover both versions, interpolation and duplicates. The unchanged `composeNativeSettings` transform accepted both Settings bundles. Build checks now run against the pinned baseline and all three grouped providers. The two-Host test verifies presentation ownership. |
| Bundled controls, CSS and SDK | Primitives moved from `src/` to `src/client/`, and SlotMap augmentation targets `@deepseek-ai/dsh-client-ui-slots/client`. Boot requires Cordis `~4.2.1`, now included in the plugin peer range. Primitives and Settings General develop against React 19, while our build uses React 18. | Check both bundles, shared React, refs, CSS variables, artwork and license inputs before changing pins. Test older Hosts separately. |

### Native options and limits

| Affected surface | Candidate evidence and decision | Required verification |
| --- | --- | --- |
| Clipped session titles · `WorkspaceBrowser.tsx` | **Adopted.** Workspace `rows/Rows.tsx` uses `MarqueeText` and `useHoverMarquee` with menu hold. The primitive only travels for overflow above 8 px. Preserve the accessible name, Host badge and touch access. | Compare long and short titles, open menu, rename, narrow rail, reduced motion and keyboard access. |
| Host selector, View options and action menus | **Adopted.** Primitives `Menu.tsx` adds controlled search and `maxVisibleRows`. Keep Host filtering, transport checks and busy state in the plugin. Multi-selection and focus return already existed. `Tooltip` supports inline rendering. Portaled Menu, MenuSurface backing and Modal still use the document body. Keep dialog ownership and risk confirmations. | Test many Hosts, IME, arrow keys, Escape, focus return, disconnect, clipping and stacked browser dialogs on every supported platform. |
| Settings sections, launcher and Account | Settings General `SettingsSectionView.tsx` filters by id and forwards close. Use `settings.section.view` for a single page inside its owning guest if needed. It supplies no Host selection, config projection or presentation acknowledgement. General now has display, interaction, notifications, data and updates item slots. Keep General local. Account contributes the single `settings.notice` when authorized. Avoid claiming it for connection status. `settings.plugins.tab` disappeared, with no plugin use found. | Verify native Models, account notices, sign-in handoff, retry and guest close. Account's `accountSignIn.open()` provides no parent browser callback. |
| Sidebar, tree, chooser and shortcuts | Sidebar `PanelTrailing.tsx` filters `sidebar.panellist.trailing` by panel id via `sidebar.panel.trailing` and passes wide/active. Suitable for a panel badge only. Workspace still owns a private ViewOptionsMenu and a single Host store. Keep the merged tree and source routing. Use `workspace.picker` only within the chosen Host for existing projects or creation. Shortcuts still lacks a public resolver interceptor. | Check duplicate IDs, offline catalogs, directory cancellation, permission changes and guest shortcut isolation. |
| Session actions, drag and archive | Workspace changed `contextMenuTarget` to `contextMenuOpener` in its contract. Native `application/x-dsh-session` carries only the session ID. Keep remote drags isolated. `DropZone` draws a target and cannot order rows. `workspace/sessions-archived` reports IDs after archive. Preserve source-specific stop and confirmation logic. | Check same-ID Hosts, stale menus, rejected cross-Host drops and running sessions. |
| Diagnostics, shared controls and guest layout | `InspectButton` is a process inspector trigger. Keep SSH receipts and retry states. No plugin use of removed `rankByName` found. Reviewed Layout and Remotes declarations expose no replacement for the guest lifecycle or content-only frame. | Recheck cancellation, splitter, lease release, popup routing and single window chrome on Desktop. |

## Repeat for each Harness update

1. Record old and candidate package versions, local SDK, local runtime, remote profile and platform separately. Start from this inventory even when semver admits the new Host. Review new TSX files and changed components within existing files.
2. Run `pnpm audit:native-ui` for filename coverage. For declaration comparison pass **two** directories containing the scoped packages. Example using disposable npm prefixes, with no live Host changes:

```sh
audit=$(mktemp -d)
for version in 0.2.2-rc.5 0.3.0-rc.4; do
  set --
  for ui in sidebar workspace layout settings settings-account slots sidebar-browser primitives; do
    set -- "$@" "@deepseek-ai/dsh-client-ui-$ui@$version"
  done
  npm install --prefix "$audit/$version" --ignore-scripts --no-audit --no-fund "$@"
done
pnpm audit:native-ui "$audit/0.2.2-rc.5/node_modules/@deepseek-ai" "$audit/0.3.0-rc.4/node_modules/@deepseek-ai"
```

3. Review every addition, removal and changed declaration against the rows above. The script compares string-literal SlotMap and SlotFactoryMap members and explicit named value re-exports in type entry files, excluding icons. It misses indirect changes to referenced types, wildcard exports, internal components, styling and behavior. Inspect actual render sites and public package exports. Check shortcuts and Host services separately. No diff is not proof of parity.
4. Prefer an existing public slot, service or factory, then a documented controlled component. Verify both bundles and CSS before replacing a control. Connections rejects external Harness Client imports at build time. A published primitive alone does not establish that the Host loader shares it. Avoid copying private stores or replacing native providers just to match appearance.
5. Compare a clean native profile with local-only and connected profiles. Exercise each changed row with supported older and new Hosts. Run the relevant tests in [development](development.md), package validation and [isolated native fixtures](development.md#acceptance-boundaries). Include current and older Desktop evidence when changing guests or chrome.
6. Update each affected row with the version, source or declaration, decision, blocker, acceptance case and result. Record untested combinations explicitly. Keep tested versions distinct from admitted versions. For an ordinary plugin release, check the changed surfaces and bring this document up to date.

### Review record

- **2026-12-19 · 0.3.0-rc.4 runtime.** Tested the packaged plugin on two isolated Web Hosts over loopback OpenSSH with Node 24.24.0. Verified a single sidebar, draft survival during hot disable and enable, the native directory factory, remote files, restart recovery, both permission and upload rows, local preference ownership and narrow dark Settings. Models now has a second button with the same label. Scope selection to navigation. Built-in plugin configuration moved from Settings to the native Plugins page. All five remote releases passed isolated installation, same-version repair, activation, native directory selection, session adoption and Settings projection. The 0.3 shortcut fixture supplies the synced stop-sequence setting and accepts the primitives client subpath. Verified the Windows Desktop runtime and its bundled CLI version plus HTTP startup of the standalone Windows CLI with a temporary profile. The installed Desktop profile kept its published plugin. Packaged Electron guest rendering, account authorization, actual permission and upload mutations, and production systemd upgrades remain unverified.

- **2026-12-19 · Web verification.** All 104 Chromium scenarios passed, including the simulated Desktop bridge. The packaged plugin passed all five isolated two-Host scenarios on 0.2.2-rc.5 with real loopback SSH. Three passed together. The workspace and Settings cases passed separately after locating the native portal outside the sidebar and awaiting the remote bundle inventory before checking the installed group. Verified draft preservation, restart recovery, remote files, narrow dark Settings and local preference ownership.

- **2026-12-19 · Native control migration.** Bundled the reviewed 0.3.0-rc.4 controls with shared React 18 and React DOM. No control imports Cordis at runtime. Both archives retain MIT attribution and input digests. The grouped Settings contract check passed against the three published providers. Host admission was checked separately. Chromium covered the native controls in light, dark, zoom and forced colors plus simulated guest leases. Packaged Electron remains unverified.

- **2026-12-19 · 0.3.0-rc.4.** Two-scope `pnpm audit:native-ui` completed across eight UI packages per version with no unlisted TSX files. Supplemented with provider source and bundle probes above. The follow-up runtime checks are recorded above.

- **2026-12-08 · 0.2.1-rc.5 → 0.2.2-rc.5.** Reviewed all rows above using package declarations and render sites. New slots and factories are accounted for in their respective rows. Migrated the Host action, connection controls, row previews and session transitions. The unified menu and multi-Host routing remain plugin-owned. Desktop verification remains open.
- **2026-12-08 · Web verification.** All five unified native scenarios passed with isolated local and SSH Hosts on 0.2.2-rc.5, including local restart, Settings Host selection and narrow dark mode. The subsequent rename focus correction targets the nearest session or project instead of assuming an HTML list item. All 97 Chromium cases passed after the fix, including the catalog and keyboard focus regressions. The 0.2.1-rc.5 SDK was type-checked, with no older live Host run. The 0.2.2 primitives package declares a Cordis 4.1 peer while the project uses 4.0.5. The selected control sources have no Cordis runtime dependency. Review this boundary before expanding the bundle.
