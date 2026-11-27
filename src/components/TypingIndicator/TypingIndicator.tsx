import styles from './TypingIndicator.module.css'

export interface TypingIndicatorProps {
  isTyping: boolean
}

export function TypingIndicator({ isTyping }: TypingIndicatorProps) {
  if (!isTyping) return null

  return (
    <div className={styles.indicator} role="status" aria-label="El asistente está escribiendo">
      <span className={styles.dot} />
      <span className={styles.dot} />
      <span className={styles.dot} />
    </div>
  )
}
