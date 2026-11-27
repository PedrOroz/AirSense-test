import { NavLink } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import styles from './SidebarNavLink.module.css'

export interface SidebarNavLinkProps {
  to: string
  label: string
  icon: LucideIcon
  isCollapsed: boolean
}

export function SidebarNavLink({ to, label, icon: Icon, isCollapsed }: SidebarNavLinkProps) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        `${styles.link} ${isActive ? styles.active : ''} ${isCollapsed ? styles.collapsed : ''}`
      }
      title={isCollapsed ? label : undefined}
    >
      <Icon size={18} aria-hidden="true" />
      {!isCollapsed && <span>{label}</span>}
    </NavLink>
  )
}
