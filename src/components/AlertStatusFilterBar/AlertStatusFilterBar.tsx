import type { AlertStatus } from '../../types/alert'

export type AlertStatusSelection = AlertStatus | 'ALL'

export interface AlertStatusFilterBarProps {
  selected: AlertStatusSelection
  onChange: (selection: AlertStatusSelection) => void
}

const OPTIONS: AlertStatusSelection[] = ['ALL', 'Active', 'Acknowledged', 'Recovered']

export function AlertStatusFilterBar({ selected, onChange }: AlertStatusFilterBarProps) {
  return (
    <div role="group" aria-label="Filter by status">
      {OPTIONS.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={selected === option}
          onClick={() => onChange(option)}
        >
          {option}
        </button>
      ))}
    </div>
  )
}
