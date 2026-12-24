/**
 * Source-aware browser layout using the native sidebar's public theme tokens.
 * Keep the small row/header layout here; icons, state indicators, menus and
 * tooltips come from ui-primitives and retain their own styling.
 */
export const workspaceBrowserCss = `
.dcw {
  --dcw-edge-inset: var(--dsh-sidebar-inline-padding, 12px);
  --dcw-scrollbar-width: 5px;
  --dcw-scrollbar-offset: 2px;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  height: 100%;
  padding-right: var(--dcw-edge-inset);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 20px;
}
.dcw[data-section-scroller] { flex: none; height: auto; max-height: 100cqh; }
.dcw[data-section-scroller="search"] { height: 100cqh; }
.dcw, .dcw * { box-sizing: border-box; }
:where(.dcw) :where(button, input) { font: inherit; color: inherit; }
:where(.dcw button) { border: 0; background: transparent; cursor: pointer; }
.dcw button:is(:disabled, [aria-disabled=true]) { opacity: .5; cursor: default; }
.dcw :is(button, input, .dcw-scroll):focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: -2px;
}
.dcw svg { display: block; flex: none; }
.dcw ul { list-style: none; margin: 0; padding: 0; }
.dcw-sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.dcw-header {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  height: 36px;
  margin: 2px -4px 4px 0;
  padding-left: var(--dsh-sidebar-row-padding, 4px);
  color: var(--dsw-alias-label-tertiary);
}
.dcw-header h2 {
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font: inherit;
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dcw-view-options.dc-menu { min-width: min(200px, calc(100vw - 24px)); }
.dcw-header-actions { display: flex; flex: none; align-items: center; gap: 4px; }
.dcw .dcw-icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: var(--dsw-radius-sm, 6px);
  color: var(--dsw-alias-label-secondary);
}
.dcw .dcw-icon:hover, .dcw .dcw-icon[data-active] {
  background: var(--dsw-alias-interactive-bg-hover);
}

.dcw.dcw-rail { align-items: center; gap: 12px; padding: 0; }
.dcw-rail .dcw-icon { width: 36px; height: 36px; border-radius: var(--dsw-radius-md, 8px); }
.dcw-rail .dcw-icon svg { width: 18px; height: 18px; }
.dcw-search { flex: 1; min-width: 0; }
.dcw-search > span:first-child, .dcw-rename > span { box-sizing: border-box; width: 100%; }

/* The shell already supplies the left inset. Only reserve its right edge for
   the scrollbar, as the native workspace browser does. */
.dcw-scroll {
  flex: 1;
  min-height: 0;
  margin-left: -4px;
  margin-right: calc(var(--dcw-scrollbar-offset) - var(--dcw-edge-inset));
  padding: 0 calc(var(--dcw-edge-inset) - var(--dcw-scrollbar-width) - var(--dcw-scrollbar-offset)) 16px 4px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
}
.dcw-scroll::-webkit-scrollbar { width: var(--dcw-scrollbar-width); }
.dcw-movement { position: relative; }
.dcw-drag-preview { background: var(--dsw-specific-sidebar-fill); border-radius: var(--dsw-radius-md, 8px); }
.dcw-drag-preview .dcw-open { display: flex; align-items: center; gap: 6px; border: none; background: transparent; text-align: start; font: inherit; }
.dcw-drag-preview .dcw-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dcw-source { min-width: 0; }
.dcw-source + .dcw-source, .dcw-project + .dcw-project { margin-top: 4px; }
.dcw-project .dcw-sessions { margin-top: 2px; }
.dcw-session + .dcw-session { margin-top: 2px; }
.dcw .dcw-loose { margin-top: 4px; }
.dcw-row {
  position: relative;
  display: flex;
  align-items: center;
  min-width: 0;
  padding: 0 8px;
  padding-inline-start: calc(var(--dsh-sidebar-row-padding, 8px) - var(--dsh-sidebar-paint-inset, 0px));
  border-inline: var(--dsh-sidebar-paint-inset, 0px) solid transparent;
  background-clip: padding-box;
  user-select: none;
  border-radius: var(--dsw-radius-md, 8px);
}
.dcw-row:hover, .dcw-row[data-selected], .dcw-row:has(.dcw-action-trigger[aria-expanded=true]) {
  background: var(--dsw-alias-interactive-bg-hover);
}
.dcw-project-row { height: 32px; gap: var(--dsh-sidebar-label-gap, 6px); }
.dcw-session-row { height: 32px; gap: 0; }
.dcw .dcw-open[data-drop] { background: var(--dsw-alias-interactive-bg-hover); outline: 1px solid var(--dsw-alias-state-business-primary, currentColor); }
.dcw-row[data-archived] .dcw-title { color: var(--dsw-alias-label-caption); }
.dcw .dcw-open {
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
  height: 100%;
  padding: 0;
  text-align: left;
}
.dcw-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 14px;
  line-height: 20px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dcw-session-row .dcw-title { margin: 0 12px 0 var(--dsh-sidebar-label-gap, 4px); }
.dcw .dcw-fold {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 20px;
  padding: 0;
  border-radius: var(--dsw-radius-xs, 4px);
  color: var(--dsw-alias-label-tertiary);
}
.dcw-project-row[data-active] .dcw-folder { color: var(--dsw-alias-state-business-primary); }
.dcw-chevron { display: none; color: var(--dsw-alias-label-caption); }
.dcw-project-row:is(:hover, :focus-within) .dcw-chevron { display: inline-flex; }
.dcw-project-row:is(:hover, :focus-within) .dcw-folder { display: none; }
.dcw-chevron svg { transition: transform .15s var(--ds-ease-in-out, ease-in-out); }
.dcw-chevron[data-expanded=true] svg { transform: rotate(90deg); }
.dcw-session-mark {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 20px;
  color: var(--dsw-alias-label-tertiary);
}

/* Both alternatives size this cell so revealing actions never shifts a title.
   Opacity keeps commands in the keyboard tab order; focus-within reveals them. */
.dcw-row-end { display: grid; flex: none; align-items: center; justify-items: end; }
.dcw-metadata, .dcw-row-actions { grid-area: 1 / 1; display: flex; align-items: center; }
.dcw-metadata {
  gap: 6px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  line-height: 16px;
  white-space: nowrap;
  pointer-events: none;
}
.dcw-metadata svg { color: var(--dsw-alias-label-caption); }
.dcw-row-actions { gap: 15px; opacity: 0; }
.dcw-session-row .dcw-row-actions { gap: 4px; }
.dcw-actions { display: inline-flex; flex: none; align-items: center; }
.dcw .dcw-quick, .dcw .dcw-action-trigger, .dcw .dcw-new-session {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border-radius: var(--dsw-radius-xs, 4px);
  color: var(--dsw-alias-label-tertiary);
}
.dcw .dcw-quick:hover, .dcw .dcw-action-trigger:hover, .dcw .dcw-new-session:hover { color: var(--dsw-alias-label-primary); }
.dcw-row:where(:hover, :focus-within, :has(.dcw-action-trigger[aria-expanded=true])) .dcw-row-actions { opacity: 1; }
.dcw-row:where(:hover, :focus-within, :has(.dcw-action-trigger[aria-expanded=true])) .dcw-metadata { opacity: 0; }

.dcw-host {
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  gap: 5px;
  min-width: 0;
  max-width: 37%;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  white-space: nowrap;
}
.dcw-session-row .dcw-host { margin-right: 6px; }
.dcw-host > span { overflow: hidden; text-overflow: ellipsis; }
.dcw-host > [role=img] { display: inline-flex; flex: none; }

.dcw-rename, .dcw-confirm { padding: 6px 8px; }
.dcw-rename > div, .dcw-confirm > div { display: flex; justify-content: flex-end; gap: 12px; margin-top: 6px; }
.dcw-source-state button { padding: 3px 0; font-size: 12px; }
.dcw-source-state button:hover { text-decoration: underline; }
.dcw-confirm p { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dcw-no-chats { margin: 2px 0 4px; padding: 0 28px; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.dcw-empty { margin: 36px 12px; color: var(--dsw-alias-label-tertiary); font-size: 13px; text-align: center; }
.dcw-source-state { display: flex; align-items: center; gap: 6px; padding: 7px 8px; color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dcw-source-state > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dcw-source-state button { flex: none; }
.dcw-error { display: flex; flex: none; align-items: flex-start; gap: 4px; margin: 0 4px 8px; font-size: 12px; }
.dcw-error { color: var(--dsw-alias-state-error-primary); }
.dcw-error > span { flex: 1; overflow-wrap: anywhere; }
.dcw-error .dcw-icon { width: 22px; height: 22px; }
.dcw .dcw-more { display: block; width: 100%; padding: 4px 8px 4px 28px; border-radius: var(--dsw-radius-sm, 6px); color: var(--dsw-alias-label-tertiary); font-size: 12px; text-align: left; }
.dcw .dcw-more:hover { color: var(--dsw-alias-label-secondary); }

@media (hover: none) {
  .dcw-row-end { display: flex; gap: 8px; }
  .dcw-row .dcw-row-end .dcw-row-actions,
  .dcw-row .dcw-row-end .dcw-metadata { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .dcw-chevron svg { transition: none; }
}
`
