import { Link } from 'react-router-dom'

export function NotFoundView() {
  return (
    <section aria-labelledby="not-found-title">
      <h1 id="not-found-title">Página no encontrada</h1>
      <p>La ruta solicitada no existe.</p>
      <Link to="/">Volver al dashboard</Link>
    </section>
  )
}
