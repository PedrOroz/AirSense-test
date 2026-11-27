import type { FallbackResponse, ResponseTemplate } from '../types/chat'

export const RESPONSE_TEMPLATES: ResponseTemplate[] = [
  {
    id: 'air-quality',
    keywords: ['calidad del aire', 'aire', 'mq135', 'adc', 'indice', 'índice'],
    responseText:
      'El sensor MQ-135 entrega un índice analógico experimental (0–1023), no una concentración exacta.',
    topics: ['air-quality'],
  },
  {
    id: 'ventilation',
    keywords: ['ventilacion', 'ventilación', 'ventanas', 'aire fresco', 'renovar'],
    responseText:
      'Ventilar el aula ayuda a renovar el aire y a reducir la acumulación de contaminantes interiores.',
    topics: ['air-quality'],
  },
  {
    id: 'temperature',
    keywords: ['temperatura', 'grados', 'calor', 'frio', 'frío'],
    responseText:
      'La temperatura se muestra en grados Celsius con una cifra decimal y se actualiza con cada lectura.',
    topics: ['temperature'],
  },
  {
    id: 'humidity',
    keywords: ['humedad', 'humidade', 'humedad relativa'],
    responseText:
      'La humedad relativa se muestra en porcentaje; valores muy altos pueden favorecer condensaciones.',
    topics: ['humidity'],
  },
  {
    id: 'sensor-status',
    keywords: ['sensor', 'sensores', 'estado', 'conectado', 'simulado', 'datos'],
    responseText:
      'Los sensores están en modo simulado en esta etapa: las lecturas se generan en el navegador.',
    topics: ['sensor-status'],
  },
]

export const FALLBACK_RESPONSE: FallbackResponse = {
  responseText:
    'No reconozco esa pregunta. Puedes preguntar sobre el índice analógico, temperatura, humedad o estado de los sensores.',
}
