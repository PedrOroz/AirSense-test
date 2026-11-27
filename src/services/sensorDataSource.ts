import type { DataSourceType } from '../types/config'
import type { SensorReading } from '../types/sensor'
import type { ServiceResult, Subscription, SubscriptionCallback } from '../types/service'

export interface SensorDataSource {
  readonly kind: DataSourceType
  subscribe(callback: SubscriptionCallback<SensorReading>): Subscription
  getLatest(): ServiceResult<SensorReading>
  getHistory(): ServiceResult<SensorReading[]>
  isConnected(): boolean
}
