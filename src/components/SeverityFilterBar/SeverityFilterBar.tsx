import type { Severity } from '../../types/alert'

export type SeveritySelection = Severity | 'ALL'

export interface SeverityFilterBarProps {
  selected: SeveritySelection
  onChange: (selection: SeveritySelection) => void
}

const OPTIONS: SeveritySelection[] = ['ALL', 'Info', 'Warning', 'Critical']

export function SeverityFilterBar({ selected, onChange }: SeverityFilterBarProps) {
  return (
    <div role="group" aria-label="Filter by severity">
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
