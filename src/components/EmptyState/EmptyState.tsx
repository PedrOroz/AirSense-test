import { Inbox } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface EmptyStateProps {
  message: string
  icon?: LucideIcon
}

export function EmptyState({ message, icon: Icon = Inbox }: EmptyStateProps) {
  return (
    <div role="status" className="emptyState">
      <Icon size={32} aria-hidden="true" />
      <p>{message}</p>
    </div>
  )
}
