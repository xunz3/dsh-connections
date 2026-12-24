/** Native controls share React with the Host. The plugin coordinates page.close and foreground ownership. */
export { Menu, type MenuEntry, type MenuItem, type MenuProps } from './Menu.js'
export { Modal, type ModalProps } from './Modal.js'
export { useModalLayer, ownedModalClose } from './keyboard.js'
export { Button, StateDot, Tooltip } from '../native-controls.js'
export { relativeTime } from '@deepseek-ai/dsh-client-ui-primitives'
export { UiStyles } from './UiStyles.js'
export { HostDot } from './misc.js'
export * from './icons.js'
