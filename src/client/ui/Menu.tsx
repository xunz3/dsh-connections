import { useId, useLayoutEffect, useRef, type ComponentProps } from 'react'
import { Menu as NativeMenu } from '../native-controls.js'
import { registerOwnedLayer } from './keyboard.js'

export type { MenuEntry, MenuItem } from '../native-controls.js'
export type MenuProps = ComponentProps<typeof NativeMenu>

/** Native Menu owns placement, keyboard handling and focus. Bridge the Host's
 * page.close command to the specific popup, including a search popup. */
export function Menu(props: MenuProps) {
  const marker = 'dc-menu-' + useId().replace(/[^\w-]/g, '')
  const close = useRef(props.onClose)
  close.current = props.onClose
  useLayoutEffect(() => {
    if (!props.open) return
    const popup = document.querySelector<HTMLElement>('.' + marker)
    if (!popup) return
    return registerOwnedLayer(popup, () => close.current())
  }, [props.open, marker])
  return <NativeMenu {...props} listClassName={`${marker} dc-menu ${props.listClassName ?? ''}`} />
}
