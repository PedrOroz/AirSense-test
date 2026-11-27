import { useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { RouteConfig } from '../../types/config'
import { SidebarNavLink } from '../SidebarNavLink/SidebarNavLink'
import styles from './Sidebar.module.css'

export interface SidebarProps {
  routes: RouteConfig[]
  isCollapsed: boolean
  onToggle: () => void
  isMobileOpen: boolean
  onCloseMobile: () => void
}

export function Sidebar({
  routes,
  isCollapsed,
  onToggle,
  isMobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const sidebarRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!isMobileOpen) return
    const element = sidebarRef.current
    element?.querySelector<HTMLElement>('a, button')?.focus()

    function trapFocus(event: KeyboardEvent) {
      if (event.key !== 'Tab' || !element) return
      const focusable = element.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', trapFocus)
    return () => document.removeEventListener('keydown', trapFocus)
  }, [isMobileOpen])

  return (
    <>
      {isMobileOpen && (
        <button
          type="button"
          className={styles.overlay}
          aria-label="Cerrar navegación"
          onClick={onCloseMobile}
        />
      )}
      <aside
        id="sidebar"
        ref={sidebarRef}
        className={`${styles.sidebar} ${isCollapsed ? styles.collapsed : ''} ${
          isMobileOpen ? styles.mobileOpen : ''
        }`}
        role={isMobileOpen ? 'dialog' : undefined}
        aria-modal={isMobileOpen ? true : undefined}
        aria-label="Navegación principal"
      >
        <button
          type="button"
          className={styles.toggle}
          aria-label={isCollapsed ? 'Expandir navegación' : 'Contraer navegación'}
          aria-expanded={!isCollapsed}
          aria-controls="sidebar"
          onClick={onToggle}
        >
          {isCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>
        <nav aria-label="Vistas" className={styles.nav}>
          <ul className={styles.list}>
            {routes.map((route) => (
              <li key={route.path}>
                <SidebarNavLink
                  to={route.path}
                  label={route.label}
                  icon={route.icon}
                  isCollapsed={isCollapsed}
                />
              </li>
            ))}
          </ul>
        </nav>
      </aside>
    </>
  )
}
