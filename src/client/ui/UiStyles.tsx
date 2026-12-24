import { uiStyles } from './styles.js'

declare const __CONNECTIONS_CONTROL_CSS__: string
// The standalone browser fixtures load the CSS through their own stylesheet.
const nativeCss = typeof __CONNECTIONS_CONTROL_CSS__ === 'string' ? __CONNECTIONS_CONTROL_CSS__ : ''

/** Mount once at a plugin view boundary, never once per row or low-level atom. */
export function UiStyles() { return <style data-connections-ui="">{nativeCss}{uiStyles}</style> }
