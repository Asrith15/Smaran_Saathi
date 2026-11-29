import type { ReactNode } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { Badge, Brand, Card } from './ui'

type Section = { path: string; title: string }

export function Workspace({ role, sections, connected, pending, error, blocked, onRetry, reloadRequired, onSignOut, signingOut, agent }: {
  role: 'admin' | 'caregiver'; sections: Section[]; connected?: boolean; pending?: boolean
  agent?: ReactNode; reloadRequired?: boolean; error?: string; blocked?: 'loading' | 'error'; onRetry?: () => void; onSignOut?: () => void; signingOut?: boolean
}) {
  const name = role === 'admin' ? 'Admin' : 'Caregiver'
  return <div className={`workspace workspace-${role}`}>
    <aside className="sidebar">
      <Brand />
      <p className="sidebar-role">{name} workspace</p>
      <nav aria-label={`${name} navigation`}>
        <NavLink to={`/${role}`} end>Overview</NavLink>
        {sections.map(({ path, title }) => <NavLink key={path} to={path}>{title}</NavLink>)}
      </nav>
      <div className="staff-sidebar-actions">
        <Link className="sidebar-home" to="/">Back to home</Link>
        {onSignOut && <button className="button button-secondary" type="button" disabled={pending || signingOut} onClick={onSignOut}>
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>}
      </div>
    </aside>
    <main className="workspace-main">
      <div className="workspace-content">
        <div className="demo-notice">
          <Badge tone={role === 'admin' ? 'lavender' : 'sand'}>{connected ? 'Local database' : 'Demo mode'}</Badge>
          <p>{connected ? (role === 'admin' ? 'Account and assignment changes are saved.' : 'Changes persist in PostgreSQL. Playback history is session-only.')
            : blocked ? 'Connecting to the local API.' : 'Sample data. Changes reset when you reload.'}</p>
        </div>
        {error && <p role="alert">{error}</p>}
        {reloadRequired && <button className="button button-secondary" type="button" onClick={() => window.location.reload()}>Reload records</button>}
        {pending && <p role="status">Saving changes…</p>}
        {blocked === 'loading' ? <Card><p role="status">Loading patient records…</p></Card>
          : blocked === 'error' ? <Card className="panel"><p role="alert">Patient records could not be loaded. Check the local API, database, and demo seed.</p>
            <button className="button button-secondary" type="button" onClick={onRetry}>Try again</button></Card>
          : <>{agent && <fieldset className="workspace-fields" disabled={pending || reloadRequired}>{agent}</fieldset>}<fieldset className="workspace-fields" disabled={pending || reloadRequired}><Outlet /></fieldset></>}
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
