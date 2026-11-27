import { BookOpen, Cpu, Thermometer, Wind } from 'lucide-react'
import { KnowledgeSection } from '../../components/KnowledgeSection/KnowledgeSection'
import type { Reference } from '../../components/KnowledgeSection/KnowledgeSection'
import { TableOfContents } from '../../components/TableOfContents/TableOfContents'
import styles from './KnowledgeCenterView.module.css'

const SECTIONS = [
  { id: 'mq135', title: 'Sensor MQ-135' },
  { id: 'dht11', title: 'Sensor DHT11' },
  { id: 'calidad-aire', title: 'Conceptos de calidad del aire interior' },
  { id: 'ventilacion', title: 'Ventilación en el aula' },
]

const REFERENCES: Record<string, Reference[]> = {
  mq135: [
    { author: 'Figaro Engineering Inc.', title: 'MQ-135 Gas Sensor Technical Data', year: 2017 },
  ],
  dht11: [
    { author: 'Aosong Electronics', title: 'DHT11 Digital Temperature and Humidity Sensor Datasheet', year: 2010 },
  ],
  'calidad-aire': [
    { author: 'World Health Organization', title: 'WHO Guidelines for Indoor Air Quality', year: 2010 },
    { author: 'ASHRAE', title: 'ASHRAE Standard 62.1: Ventilation for Acceptable Indoor Air Quality', year: 2022 },
  ],
  ventilacion: [
    { author: 'ASHRAE', title: 'ASHRAE Standard 62.1: Ventilation for Acceptable Indoor Air Quality', year: 2022 },
  ],
}

export function KnowledgeCenterView() {
  return (
    <div className={styles.knowledge}>
      <h1>Centro de conocimiento</h1>
      <TableOfContents sections={SECTIONS} />
      <KnowledgeSection
        id="mq135"
        title="Sensor MQ-135"
        icon={Cpu}
        references={REFERENCES.mq135}
        body={
          <p>
            El MQ-135 es un sensor de gas de óxido metálico semiconductor. Su salida analógica
            cambia con la concentración de gases y se lee como un índice digital convertido entre
            0 y 1023. No es selectivo: responde a amoniaco, sulfuros y compuestos orgánicos
            volátiles, y también varía con temperatura y humedad. Sin calibración de referencia,
            el valor se muestra como índice analógico crudo y no como concentración. Esta
            limitación evita interpretaciones incorrectas de los datos en el aula.
          </p>
        }
      />
      <KnowledgeSection
        id="dht11"
        title="Sensor DHT11"
        icon={Thermometer}
        references={REFERENCES.dht11}
        body={
          <p>
            El DHT11 mide temperatura y humedad relativa con un sensor digital interno. Su
            precisión típica es de ±2 °C para temperatura y de ±5 % de humedad relativa. El rango
            útil declarado va de 0 a 50 °C y de 20 a 90 % RH. En una instalación escolar conviene
            alejarlo de fuentes de calor, luz solar directa y corrientes de aire para que las
            lecturas representen el ambiente de la sala. Cuando una lectura no es válida, el valor
            se conserva como no disponible en lugar de mostrarse como cero.
          </p>
        }
      />
      <KnowledgeSection
        id="calidad-aire"
        title="Conceptos de calidad del aire interior"
        icon={Wind}
        references={REFERENCES['calidad-aire']}
        body={
          <p>
            El aire interior puede acumular dióxido de carbono exhalado por las personas,
            compuestos orgánicos volátiles de materiales y productos de limpieza, partículas y
            gases procedentes del exterior. Una ventilación insuficiente incrementa estas
            concentraciones y puede causar somnolencia, dolor de cabeza o reducción del
            rendimiento escolar. Las guías de organismos como la OMS y normas como ASHRAE 62.1
            recomiendan controlar la ventilación y mantener los contaminantes por debajo de
            umbrales de referencia.
          </p>
        }
      />
      <KnowledgeSection
        id="ventilacion"
        title="Ventilación en el aula"
        icon={BookOpen}
        references={REFERENCES.ventilacion}
        body={
          <p>
            La ventilación renovable el aire y reduce la acumulación de gases y humedad.             Como referencia general, las aulas necesitan caudal de aire exterior por alumno según el uso
            del espacio y la normativa local. Señales de ventilación deficitaria incluyen aire
            viciado, condensación en ventanas y aumento sostenido del índice del MQ-135. Las
            acciones correctivas son abrir ventanas, usar sistemas de extracción y revisar
            filtros y conductos en mantenimientos periódicos.
          </p>
        }
      />
    </div>
  )
}
