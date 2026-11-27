import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export interface Reference {
  author: string
  title: string
  year: number
  url?: string
}

export interface KnowledgeSectionProps {
  id: string
  title: string
  body: ReactNode
  icon: LucideIcon
  references?: Reference[]
}

export function KnowledgeSection({ id, title, body, icon: Icon, references }: KnowledgeSectionProps) {
  return (
    <section id={id} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>
        <Icon size={20} aria-hidden="true" /> {title}
      </h2>
      {body}
      {references && references.length > 0 && (
        <div role="group" aria-label={`Referencias de ${title}`}>
          <h3>Referencias</h3>
          <ul>
            {references.map((reference) => (
              <li key={`${reference.author}-${reference.title}`}>
                {reference.author} ({reference.year}). {reference.title}.
                {reference.url && (
                  <>
                    {' '}
                    <a href={reference.url}>{reference.url}</a>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
