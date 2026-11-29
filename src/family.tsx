import { useLanguage } from './i18n'
import { LiveFamilyVoice, type FamilyVoiceSelection } from './live-family-voice'
import { usePatientVoice } from './voice-client'
import { usePatientLanguage } from './patient-language'
import { VoiceAnswer, VoicePreview } from './patient-voice'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { albumCategories, emptyFamily, type AlbumPhoto, type FamilyCollection, type FamilyMember } from './family-data'
import type { DemoPatient } from './demo'
import { Badge, Brand, ButtonLink, Card, PageHeader } from './ui'

const imageTypes = ['image/jpeg', 'image/png', 'image/webp']

function Photo({ file, stored, t = text => text }: { file: File | null; stored?: string; t?: (text: string) => string }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  return <div className="family-photo">
    {(file ? src : stored) ? <img src={file ? src : stored} alt={t('Caregiver-provided photo')} /> : <span>{t('Photo unavailable')}</span>}
  </div>
}

function MemberInfo({ member, simple = false, t = text => text }: { member: FamilyMember; simple?: boolean; t?: (text: string) => string }) {
  const details = <dl className="family-details">
    <div><dt>{t('Preferred name')}</dt><dd>{member.preferredName || t('Not provided')}</dd></div>
    <div><dt>{t('Description')}</dt><dd>{member.description || t('Not provided')}</dd></div>
    <div><dt>{t('Details and topics')}</dt><dd>{member.details || t('Not provided')}</dd></div>
  </dl>
  return <div className="family-card-content">
    <h3>{member.name}</h3>
    <p>{member.relationship ? t(member.relationship) : simple ? t('Not provided') : 'Relationship not provided'}</p>
    {simple ? <details><summary>{t('More details')} · {member.name}</summary>{details}</details> : details}
  </div>
}

type Editor = { kind: 'member'; entry?: FamilyMember } | { kind: 'photo'; entry?: AlbumPhoto }

function FamilyForm({ editor, onSave, onCancel, connected, members }: {
  editor: Editor
  onSave: (entry: FamilyMember | AlbumPhoto) => Promise<void>
  connected: boolean
  members: FamilyMember[]
  onCancel: () => void
}) {
  const { t: tr } = useLanguage()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const alive = useRef(false)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])
  const member = editor.kind === 'member' ? editor.entry : undefined
  const galleryPhoto = editor.kind === 'photo' ? editor.entry : undefined
  const currentPhoto = editor.entry?.photo

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError('')
    const data = new FormData(event.currentTarget)
    const value = (key: string) => String(data.get(key) ?? '').trim()
    const name = value('name')
    const relationship = value('relationship')
    if (editor.kind === 'member' && (!name || !relationship)) {
      setError('Enter a name and relationship.')
      return
    }

    const picked = data.get('photo')
    let photo = data.has('removePhoto') ? null : currentPhoto ?? null
    if (picked instanceof File && picked.name) {
      if (!imageTypes.includes(picked.type) || picked.size > 5 * 1024 * 1024) {
        setError('Choose a JPEG, PNG, or WebP image up to 5 MB.')
        return
      }
      setPending(true)
      try {
        const bitmap = await createImageBitmap(picked)
        bitmap.close()
      } catch {
        if (!alive.current) return
        setError('This image could not be opened. Choose another image.')
        setPending(false)
        return
      }
      if (!alive.current) return
      photo = picked
    }

    const id = editor.entry?.id ?? crypto.randomUUID()
    const details = value('details')
    if (editor.kind === 'member') {
      await onSave({ id, name, relationship, preferredName: value('preferredName'), description: value('description'), details, photo, removeImage: data.has('removePhoto') })
      setPending(false)
      return
    }
    const album = albumCategories.find(category => category === value('album'))
    if (album) await onSave({
      id, album, caption: value('caption'), details, photo, removeImage: data.has('removePhoto'),
      storageRef: value('storageRef'), familyMemberId: value('familyMemberId') || null,
    })
    setPending(false)
  }

  return <Card className="panel">
    <h2>{editor.entry ? 'Edit' : 'Add'} {editor.kind === 'member' ? 'family member' : 'album photo'}</h2>
    <form className="demo-form family-form" onSubmit={save}>
      <fieldset disabled={pending}>
        {editor.kind === 'member' ? <>
          <label>{tr("Name")}<input name="name" autoFocus required maxLength={100} defaultValue={member?.name} /></label>
          <label>{tr("Relationship")}<input name="relationship" required maxLength={100} defaultValue={member?.relationship} /></label>
          <label>Preferred name<input name="preferredName" maxLength={100} defaultValue={member?.preferredName} /></label>
          <label>Short description<textarea name="description" maxLength={300} defaultValue={member?.description} /></label>
        </> : <>
          <div className="field">
            <label htmlFor="photo-album">Album</label>
            <select id="photo-album" name="album" autoFocus defaultValue={galleryPhoto?.album}>
              {albumCategories.map(category => <option key={category}>{category}</option>)}
            </select>
          </div>
          <label>Caption<input name="caption" maxLength={160} defaultValue={galleryPhoto?.caption} /></label>
        </>}
        <label>Details{editor.kind === 'member' ? ' and topics' : ''} (optional)<textarea name="details" maxLength={1000} defaultValue={editor.entry?.details} /></label>
        {connected && editor.kind === 'photo' && <>
          <label>Storage reference (optional)<input name="storageRef" maxLength={500} defaultValue={galleryPhoto?.storageRef} /></label>
          <div className="field"><label htmlFor="photo-member">Linked family member (optional)</label>
            <select id="photo-member" name="familyMemberId" defaultValue={galleryPhoto?.familyMemberId ?? ''}>
              <option value="">None</option>
              {members.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </div>
        </>}
        <label>Photo (optional)<input type="file" name="photo" accept={imageTypes.join(',')} aria-describedby="family-photo-help" /></label>
        <p id="family-photo-help">JPEG, PNG, or WebP up to 5 MB. {connected ? 'Photos are saved to this patient’s records.' : 'Selected images stay in this browser session.'}</p>
        {(currentPhoto || editor.entry?.imageUrl) && <div className="profile-checks"><label><input type="checkbox" name="removePhoto" /> Remove existing image</label></div>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="action-row">
          <button className="button">{pending ? 'Checking photo…' : connected ? 'Save changes' : 'Save demo changes'}</button>
          <button type="button" className="button button-secondary" onClick={onCancel}>{tr("Cancel")}</button>
        </div>
      </fieldset>
    </form>
  </Card>
}

function FamilyManager({ family, onChange, connected, requestedPhoto }: { family: FamilyCollection; connected: boolean; requestedPhoto?: string | null; onChange: (family: FamilyCollection) => Promise<boolean> }) {
  const { t: tr } = useLanguage()
  const [editor, setEditor] = useState<Editor | null>(null)
  const opened = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!requestedPhoto || opened.current === requestedPhoto) return
    if (requestedPhoto === 'photos:new') {
      setEditor({ kind: 'photo' })
      opened.current = requestedPhoto
      return
    }
    const [resource, id] = requestedPhoto.split(':')
    const member = resource === 'family' && family.members.find(entry => entry.id === id)
    const photo = resource === 'photos' && family.photos.find(entry => entry.id === id)
    if (member || photo) {
      setEditor(member ? { kind: 'member', entry: member } : { kind: 'photo', entry: photo || undefined })
      opened.current = requestedPhoto
    }
  }, [requestedPhoto, family])
  const [removal, setRemoval] = useState<Editor | null>(null)
  const [query, setQuery] = useState('')
  const [album, setAlbum] = useState('all')
  const [status, setStatus] = useState('')
  const search = query.trim().toLowerCase()
  const members = family.members.filter(member => [member.name, member.relationship, member.preferredName]
    .some(value => value.toLowerCase().includes(search)))
  const photos = family.photos.filter(photo => album === 'all' || photo.album === album)

  async function save(entry: FamilyMember | AlbumPhoto) {
    const updated = 'name' in entry
      ? { ...family, members: editor?.entry ? family.members.map(member => member.id === entry.id ? entry : member) : [...family.members, entry] }
      : { ...family, photos: editor?.entry ? family.photos.map(photo => photo.id === entry.id ? entry : photo) : [...family.photos, entry] }
    if (!await onChange(updated)) return
    setStatus(connected ? 'Changes saved.' : editor?.entry ? 'Demo changes saved.' : 'Added to this demo session.')
    setEditor(null)
  }

  async function remove() {
    if (!removal?.entry) return
    const id = removal.entry.id
    if (!await onChange(removal.kind === 'member'
      ? { ...family, members: family.members.filter(member => member.id !== id) }
      : { ...family, photos: family.photos.filter(photo => photo.id !== id) })) return
    setStatus(connected ? 'Record removed.' : 'Removed from this demo session.')
    setRemoval(null)
  }

  return <>
    <p role="status" className="feedback">{status}</p>
    {editor && <FamilyForm connected={connected} members={family.members} editor={editor} onSave={save} onCancel={() => setEditor(null)} />}
    {removal && <Card className="panel">
      <h2>Remove {removal.kind === 'member' ? removal.entry?.name : 'this album photo'}?</h2>
      <p>{connected ? 'This removes the saved record.' : 'This removes the entry from the current demo session.'}</p>
      <div className="action-row">
        <button className="button" type="button" onClick={remove}>Confirm removal</button>
        <button className="button button-secondary" type="button" onClick={() => setRemoval(null)}>Cancel removal</button>
      </div>
    </Card>}
    <section className="family-section" aria-labelledby="members-heading">
      <h2 id="members-heading">Family members</h2>
      <div className="toolbar">
        <label>Search family<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name or relationship" /></label>
        <button className="button" type="button" disabled={!!editor || !!removal} onClick={() => setEditor({ kind: 'member' })}>Add family member</button>
      </div>
      {members.length ? <ul className="family-grid">{members.map(member => <li className="card family-card" key={member.id}>
        <Photo file={member.photo} stored={member.imageUrl} />
        <MemberInfo member={member} />
        <div className="action-row family-card-content">
          <button type="button" className="button button-secondary" disabled={!!editor || !!removal} aria-label={`Edit ${member.name}`} onClick={() => setEditor({ kind: 'member', entry: member })}>{tr("Edit")}</button>
          <button type="button" className="button button-secondary" disabled={!!editor || !!removal} aria-label={`Remove ${member.name}`} onClick={() => setRemoval({ kind: 'member', entry: member })}>{tr("Remove")}</button>
        </div>
      </li>)}</ul> : <Card><p>{search ? 'No family members match your search.' : 'No family members have been added.'}</p></Card>}
    </section>
    <section className="family-section" aria-labelledby="albums-heading">
      <h2 id="albums-heading">{tr("Photo albums")}</h2>
      <div className="toolbar">
        <div className="field"><label htmlFor="album-filter">Filter by album</label><select id="album-filter" value={album} onChange={event => setAlbum(event.target.value)}>
          <option value="all">All albums</option>
          {albumCategories.map(category => <option key={category}>{category}</option>)}
        </select></div>
        <button className="button" type="button" disabled={!!editor || !!removal} onClick={() => setEditor({ kind: 'photo' })}>Add album photo</button>
      </div>
      {photos.length ? <ul className="family-grid">{photos.map(photo => <li className="card family-card" key={photo.id}>
        <Photo file={photo.photo} stored={photo.imageUrl} />
        <div className="family-card-content">
          <Badge>{photo.album}</Badge>
          {connected && photo.storageRef && <p>Storage reference: {photo.storageRef}</p>}
          <h3>{photo.caption || 'Caption not provided'}</h3>
          <p>{photo.details || 'Details not provided'}</p>
          <div className="action-row">
            <button className="button button-secondary" type="button" disabled={!!editor || !!removal} onClick={() => setEditor({ kind: 'photo', entry: photo })}>Edit photo</button>
            <button className="button button-secondary" type="button" disabled={!!editor || !!removal} onClick={() => setRemoval({ kind: 'photo', entry: photo })}>Remove photo</button>
          </div>
        </div>
      </li>)}</ul> : <Card><p>No photos have been added to {album === 'all' ? 'the albums' : album}.</p></Card>}
    </section>
  </>
}

export function CaregiverFamily({ patients, families, onChange, connected }: {
  patients: DemoPatient[]
  families: Record<string, FamilyCollection>
  connected: boolean
  onChange: (patientId: string, family: FamilyCollection) => Promise<boolean>
}) {
  const { t: tr } = useLanguage()
  const [params, setParams] = useSearchParams()
  const patient = patients.find(entry => entry.id === params.get('patient')) ?? patients[0]
  return <>
    <PageHeader title={tr("Family & Photos")} description="Manage family members and photo albums for an assigned patient." />
    {patient ? <>
      <div className="toolbar"><div className="field">
        <label htmlFor="family-patient">Patient</label>
        <select id="family-patient" value={patient.id} onChange={event => setParams({ patient: event.target.value })}>
          {patients.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
      </div></div>
      <FamilyManager connected={connected} key={patient.id + ':' + (params.get('photo') ?? '')} requestedPhoto={params.get('photo')} family={families[patient.id] ?? emptyFamily} onChange={family => onChange(patient.id, family)} />
    </> : <Card><p>There are no assigned patients to show.</p></Card>}
  </>
}

export function PatientFamily({ family, patientId, gentle = false }: { family: FamilyCollection; patientId?: string; gentle?: boolean }) {
  const { t } = usePatientLanguage()
  const [params] = useSearchParams()
  const person = family.members.find(member => member.id === params.get('person'))
  const members = person ? [person] : family.members
  const photos = person ? family.photos.filter(photo => photo.familyMemberId === person.id) : family.photos
  const photoText = (photo: AlbumPhoto, value: string) =>
    photo.id === '31000000-0000-4000-8000-000000000001' ? t(value) : value
  const available = usePatientVoice(patientId)
  const [selected, setSelected] = useState<FamilyVoiceSelection>()
  function voice(entry: FamilyVoiceSelection, name: string) {
    return patientId && available && (selected?.type === entry.type && selected.id === entry.id
      ? <LiveFamilyVoice key={`${entry.type}-${entry.id}`} entry={entry} patientId={patientId} gentle={gentle} close={() => setSelected(undefined)} />
      : <button className="button" type="button" onClick={() => setSelected(entry)}>
        {t('Open voice details')}<span className="sr-only"> {name}</span>
      </button>)
  }
  return <main className="container patient-family">
    <Brand />
    <PageHeader title={t('My family')} description={t('Your family members and their photos.')} />
    {person && <ButtonLink to="/patient/family" secondary>{t('My family')}</ButtonLink>}
    {members.length ? <ul className="family-grid">{members.map(member => <li className="card family-card" key={member.id}>
      <Photo file={member.photo} stored={member.imageUrl} t={t} />
      <MemberInfo member={member} simple t={t} />
      <div className="family-card-content patient-voice-stack">
        {available ? voice({ type: 'member', id: member.id }, member.name) : available === false && <>
          <VoicePreview label="Hear family details" text={[member.name, t(member.relationship), member.preferredName, member.description, member.details].filter(Boolean).join(' · ')} />
          <VoiceAnswer label="Ask about this person" response={() => [member.name, t(member.relationship), member.details || member.description || t('Not provided')].filter(Boolean).join(' · ')} />
        </>}
      </div>
    </li>)}</ul> : <Card><p>{t('No family members to show.')}</p></Card>}
    {photos.length > 0 && <section className="family-section" aria-label={t('Photo albums')}>
      <h2>{t('Photo albums')}</h2>
      <ul className="family-grid">{photos.map(photo => <li className="card family-card" key={photo.id}>
        <Photo file={photo.photo} stored={photo.imageUrl} t={t} />
        <div className="family-card-content patient-voice-stack">
          <h3>{photoText(photo, photo.caption) || t('Not provided')}</h3>
          {photo.details && <p>{photoText(photo, photo.details)}</p>}
          {available ? voice({ type: 'photo', id: photo.id }, photoText(photo, photo.caption) || t('Photo albums')) : available === false && <>
            <VoicePreview label="Hear photo details" text={[photoText(photo, photo.caption), photoText(photo, photo.details)].filter(Boolean).join(' · ') || t('Not provided')} />
            <VoiceAnswer label="Ask about this photo" response={() => photoText(photo, photo.details || photo.caption) || t('Not provided')} />
          </>}
        </div>
      </li>)}</ul>
    </section>}
    <ButtonLink to="/patient" secondary>{t('Back to Patient Demo')}</ButtonLink>
  </main>
}
