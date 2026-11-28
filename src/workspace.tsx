import type { ReactNode } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { Badge, Brand, Card } from './ui'

type Section = { path: string; title: string }

export function Workspace({ role, sections }: { role: 'admin' | 'caregiver'; sections: Section[] }) {
  const name = role === 'admin' ? 'Admin' : 'Caregiver'
  return <div className={`workspace workspace-${role}`}>
    <aside className="sidebar">
      <Brand />
      <p className="sidebar-role">{name} workspace</p>
      <nav aria-label={`${name} navigation`}>
        <NavLink to={`/${role}`} end>Overview</NavLink>
        {sections.map(({ path, title }) => <NavLink key={path} to={path}>{title}</NavLink>)}
      </nav>
      <Link className="sidebar-home" to="/">Back to home</Link>
    </aside>
    <main className="workspace-main">
      <div className="workspace-content">
        <div className="demo-notice">
          <Badge tone={role === 'admin' ? 'lavender' : 'sand'}>Demo mode</Badge>
          <p>Sample data. Changes reset when you reload.</p>
        </div>
        <Outlet />
      </div>
    </main>
  </div>
}

export function Metric({ label, value }: { label: string; value: number }) {
  return <Card className="metric"><p>{label}</p><strong>{value}</strong></Card>
}

export function RecordList({ children, empty }: { children: ReactNode[]; empty: string }) {
  if (!children.length) return <p className="empty-state">{empty}</p>
  return <ul className="record-list">{children}</ul>
}
