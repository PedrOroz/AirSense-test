import { Info } from 'lucide-react'

export function DemoBanner({ modelName }: { modelName?: string }) {
  return (
    <div role="note" className="demoBanner">
      <Info size={16} aria-hidden="true" />
      {modelName ? `Asistente conectado a ${modelName}` : 'Demo — not connected to AI'}
    </div>
  )
}
