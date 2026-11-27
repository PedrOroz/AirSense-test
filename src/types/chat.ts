import type { ServiceResult } from './service'
import type { SensorReading } from './sensor'

export type MessageAuthor = 'user' | 'assistant'

export interface ChatMessage {
  id: string
  author: MessageAuthor
  text: string
  timestamp: string
}

export type ChatTopic = 'air-quality' | 'temperature' | 'humidity' | 'sensor-status'

export interface ResponseTemplate {
  id: string
  keywords: string[]
  responseText: string
  topics: ChatTopic[]
}

export interface FallbackResponse {
  responseText: string
}

export interface ChatServiceAdapter {
  submitMessage(text: string, context?: SensorReading | null): Promise<ServiceResult<ChatMessage>>
}
