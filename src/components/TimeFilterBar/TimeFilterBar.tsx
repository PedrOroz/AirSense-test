import type { TimeWindow } from '../../types/config'

export interface TimeFilterBarProps {
  selected: TimeWindow
  onChange: (window: TimeWindow) => void
}

const OPTIONS: TimeWindow[] = ['10min', '30min', '1hour', 'session']

const LABELS: Record<TimeWindow, string> = {
  '10min': '10 min',
  '30min': '30 min',
  '1hour': '1 hora',
  session: 'Sesión',
}

export function TimeFilterBar({ selected, onChange }: TimeFilterBarProps) {
  return (
    <div role="group" aria-label="Filter by time window">
      {OPTIONS.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={selected === option}
          onClick={() => onChange(option)}
        >
          {LABELS[option]}
        </button>
      ))}
    </div>
  )
}
