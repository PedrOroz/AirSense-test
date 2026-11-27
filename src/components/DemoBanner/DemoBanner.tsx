import { Info } from 'lucide-react'

export function DemoBanner() {
  return (
    <div role="note" className="demoBanner">
      <Info size={16} aria-hidden="true" /> Demo — not connected to AI
    </div>
  )
}
