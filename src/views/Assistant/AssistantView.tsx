import { DemoBanner } from '../../components/DemoBanner/DemoBanner'
import { MessageInput } from '../../components/MessageInput/MessageInput'
import { SensorSidePanel } from '../../components/SensorSidePanel/SensorSidePanel'
import { ConversationPanel } from '../../components/ConversationPanel/ConversationPanel'
import { useChat } from '../../hooks/useChat'
import { useSensor } from '../../hooks/useSensor'

const STALE_THRESHOLD_MS = 5 * 60 * 1000

export function AssistantView() {
  const { latestReading } = useSensor()
  const { messages, isTyping, submit } = useChat()

  return (
    <section aria-labelledby="assistant-title">
      <h1 id="assistant-title">Asistente</h1>
      <DemoBanner />
      <div className="assistantLayout">
        <SensorSidePanel reading={latestReading} staleThresholdMs={STALE_THRESHOLD_MS} />
        <ConversationPanel messages={messages} isTyping={isTyping} />
        <MessageInput onSubmit={submit} />
      </div>
    </section>
  )
}
