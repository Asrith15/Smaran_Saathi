import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

type Tone = 'sage' | 'sand' | 'lavender'

export function ButtonLink({ to, children, secondary = false }: {
  to: string
  children: ReactNode
  secondary?: boolean
}) {
  return <Link className={secondary ? 'button button-secondary' : 'button'} to={to}>{children}</Link>
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>
}

export function Badge({ children, tone = 'sage' }: { children: ReactNode; tone?: Tone }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

export function PageHeader({ title, description }: { title: string; description: string }) {
  return <div className="page-heading"><h1>{title}</h1><p>{description}</p></div>
}

export function Brand() {
  return <Link to="/" className="brand"><span className="brand-mark" aria-hidden="true">✿</span>SmaranSaathi</Link>
}
