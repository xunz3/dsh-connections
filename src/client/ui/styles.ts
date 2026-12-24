/** Preserve scrolling and focus inside the plugin-owned foreground layer. */
export const uiStyles = `
.dcui-modal{max-height:100%;min-width:0;overflow:auto;color:var(--dsw-alias-label-primary)}
.dcui-modal:focus{outline:none}
.dcui-modal button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
`
