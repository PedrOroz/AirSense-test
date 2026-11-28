import { DemoBanner } from '../../components/DemoBanner/DemoBanner'
import { MessageInput } from '../../components/MessageInput/MessageInput'
import { SensorSidePanel } from '../../components/SensorSidePanel/SensorSidePanel'
import { ConversationPanel } from '../../components/ConversationPanel/ConversationPanel'
import { useChat } from '../../hooks/useChat'
import { useSensor } from '../../hooks/useSensor'
import { getChatSourceConfig } from '../../types/config'

const STALE_THRESHOLD_MS = 5 * 60 * 1000
const chatConfig = getChatSourceConfig()

export function AssistantView() {
  const { latestReading } = useSensor()
  const { messages, isTyping, submit, error } = useChat()

  return (
    <section aria-labelledby="assistant-title">
      <h1 id="assistant-title">Asistente</h1>
      <DemoBanner modelName={chatConfig.type === 'remote' ? chatConfig.modelName : undefined} />
      {error && (
        <p role="alert" className="chatError">
          {error.message}
        </p>
      )}
      <div className="assistantLayout">
        <SensorSidePanel reading={latestReading} staleThresholdMs={STALE_THRESHOLD_MS} />
        <ConversationPanel messages={messages} isTyping={isTyping} />
        <MessageInput onSubmit={submit} disabled={isTyping} />
      </div>
    </section>
  )
}
