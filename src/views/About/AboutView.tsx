import { DemoBanner } from '../../components/DemoBanner/DemoBanner'

const STAGES = [
  'Calibración del MQ-135 con patrón de referencia.',
  'Registro histórico en almacenamiento persistente.',
  'Asistente con IA basado en el Centro de conocimiento.',
]

export function AboutView() {
  return (
    <div>
      <h1>Acerca de AirSense</h1>
      <DemoBanner />
      <section aria-labelledby="about-project">
        <h2 id="about-project">Proyecto</h2>
        <p>
          AirSense es una aplicación educativa pensada para aulas. Apoya los Objetivos de Desarrollo
          Sostenible 3 (Salud y Bienestar) y 11 (Ciudades y Comunidades Sostenibles) al hacer
          visible el estado ambiental del aula y fomentar decisiones de ventilación.
        </p>
      </section>
      <section aria-labelledby="about-hardware">
        <h2 id="about-hardware">Hardware</h2>
        <p>
          El prototipo usa Arduino UNO R3, sensores MQ-135 y DHT11, pantalla LCD, indicadores LED y
          un zumbador. La fuente de datos se configura desde el entorno: por defecto se generan
          datos simulados en el navegador y, si se configura, se reciben lecturas reales desde el
          backend local.
        </p>
      </section>
      <section aria-labelledby="about-future">
        <h2 id="about-future">Futuras etapas</h2>
        <ul>
          {STAGES.map((stage) => (
            <li key={stage}>{stage}</li>
          ))}
        </ul>
      </section>
    </div>
  )
}
