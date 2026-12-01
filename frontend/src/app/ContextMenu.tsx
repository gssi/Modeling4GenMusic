import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface MenuItem {
  label: string
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
  /** A line above this item, to set a group apart. */
  separated?: boolean
}

interface ContextMenuProps {
  /** What the menu is about, for who does not see where it opened. */
  label: string
  /** Where it opens, in the coordinates of the window. */
  x: number
  y: number
  items: MenuItem[]
  onClose: () => void
}

/** A menu that opens at a point and stays within the window. Arrows move, Escape closes. */
export function ContextMenu({ label, x, y, items, onClose }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState({ left: x, top: y })

  useLayoutEffect(() => {
    const menu = ref.current
    if (!menu) return
    const margin = 8
    const { width, height } = menu.getBoundingClientRect()
    setPlace({
      left: Math.max(margin, Math.min(x, window.innerWidth - width - margin)),
      top: Math.max(margin, Math.min(y, window.innerHeight - height - margin)),
    })
  }, [x, y])

  useEffect(() => {
    const menu = ref.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    menu?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const outside = (e: Event) => {
      if (menu && e.target instanceof Node && !menu.contains(e.target)) onClose()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('scroll', outside, true)
    window.addEventListener('resize', onClose)
    window.addEventListener('blur', onClose)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('scroll', outside, true)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('blur', onClose)
      // Back where the person was, unless the choice has already moved the focus elsewhere.
      if (previous?.isConnected && (!document.activeElement || document.activeElement === document.body)) previous.focus()
    }
  }, [onClose])

  const move = (step: number) => {
    const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
    if (buttons.length === 0) return
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
    buttons[(current + step + buttons.length) % buttons.length].focus()
  }

  return (
    <div
      ref={ref}
      className="menu-popup"
      role="menu"
      aria-label={label}
      style={place}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || e.key === 'Tab') {
          e.preventDefault()
          e.stopPropagation()
          onClose()
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          move(e.key === 'ArrowDown' ? 1 : -1)
        }
      }}
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          className={[item.danger && 'is-danger', item.separated && 'is-separated'].filter(Boolean).join(' ') || undefined}
          disabled={item.disabled}
          onClick={() => {
            onClose()
            item.onSelect()
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
