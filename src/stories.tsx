import { demoStoryEdition } from '../server/demo-story-editions'
import { useLanguage } from './i18n'
import { LiveStory } from './live-story'
import { usePatientVoice } from './voice-client'
import { usePatientLanguage } from './patient-language'
import { VoiceAnswer } from './patient-voice'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigationType, useParams, useSearchParams } from 'react-router-dom'
import { languages, type DemoPatient } from './demo'
import { defaultLibrary, libraryStories, storyCategories, type Story, type StoryLibrary } from './story-data'
import { Badge, Brand, ButtonLink, Card, PageHeader } from './ui'
import { RecordList } from './workspace'

function toggleValue<T>(values: T[], value: T) {
  return values.includes(value) ? values.filter(entry => entry !== value) : [...values, value]
}

function StoryMetadata({ story }: { story: Story }) {
  return <>
    <p>{story.language} · {story.category} · About {story.minutes} min</p>
    {story.sample && <Badge>Fictional sample</Badge>}
    {!story.sample && story.category === 'Family-themed Fiction' && <Badge>Fiction</Badge>}
  </>
}

function StoryForm({ story, onSave, onCancel, connected }: {
  story?: Story
  connected: boolean
  onSave: (story: Story) => Promise<void>
  onCancel: () => void
}) {
  const { t: tr } = useLanguage()
  const [error, setError] = useState('')
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const read = (name: string) => String(data.get(name) ?? '').trim()
    const title = read('title')
    const content = read('content')
    const language = languages.find(value => value === read('language'))
    const category = storyCategories.find(value => value === read('category'))
    const minutes = Number(read('minutes'))
    if (!title || !content || !language || !category || !Number.isInteger(minutes) || minutes < 1 || minutes > 60) {
      setError('Enter a title, story text, language, category, and duration from 1 to 60 minutes.')
      return
    }
    onSave({ id: story?.id ?? crypto.randomUUID(), title, content, language, category, minutes, illustration: data.has('illustration'), enabled: story?.enabled })
  }

  return <Card className="panel">
    <h2>{story ? 'Edit custom story' : 'Add custom story'}</h2>
    <form className="demo-form story-form" onSubmit={save}>
      <div className="profile-fields">
        <label>Title<input name="title" autoFocus required maxLength={120} defaultValue={story?.title} /></label>
        <label>Estimated duration (minutes)<input name="minutes" type="number" min={1} max={60} step={1} required defaultValue={story?.minutes ?? 3} /></label>
        <div className="profile-field"><label htmlFor="story-language">{tr("Language")}</label>
          <select id="story-language" name="language" defaultValue={story?.language ?? 'English'}>{languages.map(language => <option key={language}>{language}</option>)}</select>
        </div>
        <div className="profile-field"><label htmlFor="story-category">Category</label>
          <select id="story-category" name="category" defaultValue={story?.category}>{storyCategories.map(category => <option key={category}>{category}</option>)}</select>
        </div>
        <label className="profile-wide">Story text<textarea name="content" rows={6} required maxLength={12000} defaultValue={story?.content} /></label>
        <div className="profile-checks profile-wide">
          <label><input type="checkbox" name="illustration" defaultChecked={story?.illustration ?? true} /> Show an illustration placeholder</label>
        </div>
      </div>
      <p>Use fictional content for family-themed stories.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="action-row">
        <button className="button">{connected ? 'Save story' : 'Save demo story'}</button>
        <button type="button" className="button button-secondary" onClick={onCancel}>{tr("Cancel")}</button>
      </div>
    </form>
  </Card>
}

function LibraryManager({ library, onChange, connected }: { library: StoryLibrary; onChange: (library: StoryLibrary) => Promise<boolean>; connected: boolean }) {
  const { t: tr } = useLanguage()
  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState('')
  const [category, setCategory] = useState('')
  const [editor, setEditor] = useState<{ story?: Story } | null>(null)
  const [removal, setRemoval] = useState<Story | null>(null)
  const [status, setStatus] = useState('')
  const locked = !!editor || !!removal
  const stories = libraryStories(library)
  const visible = stories.filter(story => (!language || story.language === language)
    && (!category || story.category === category)
    && story.title.toLowerCase().includes(query.trim().toLowerCase()))

  async function save(story: Story) {
    const custom = editor?.story ? library.custom.map(entry => entry.id === story.id ? story : entry) : [...library.custom, story]
    if (!await onChange({ ...library, custom })) return
    setEditor(null)
    setStatus(connected ? 'Story saved.' : 'Story saved for this demo session.')
  }

  return <>
    <p>Sample stories are available in Tamil and English. The samples are for demonstration and have no professional translation review.</p>
    <div className="toolbar">
      <label>Search stories<input type="search" placeholder="Story title" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <div className="field"><label htmlFor="language-filter">Filter by language</label>
        <select id="language-filter" value={language} onChange={event => setLanguage(event.target.value)}>
          <option value="">All languages</option>{languages.map(value => <option key={value}>{value}</option>)}
        </select>
      </div>
      <div className="field"><label htmlFor="category-filter">Filter by category</label>
        <select id="category-filter" value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">All categories</option>{storyCategories.map(value => <option key={value}>{value}</option>)}
        </select>
      </div>
      <button className="button schedule-action" type="button" disabled={locked} onClick={() => setEditor({})}>Add custom story</button>
    </div>
    <p role="status" className="feedback">{status}</p>
    {editor && <StoryForm connected={connected} story={editor.story} onSave={save} onCancel={() => setEditor(null)} />}
    {removal && <Card className="panel">
      <h2>Remove {removal.title}?</h2>
      <div className="action-row">
        <button className="button" type="button" onClick={async () => {
          if (!await onChange({ ...library, custom: library.custom.filter(story => story.id !== removal.id),
            disabled: library.disabled.filter(id => id !== removal.id), favorites: library.favorites.filter(id => id !== removal.id) })) return
          setRemoval(null)
          setStatus(connected ? 'Story removed.' : 'Story removed from this demo session.')
        }}>Confirm removal</button>
        <button className="button button-secondary" type="button" onClick={() => setRemoval(null)}>Cancel removal</button>
      </div>
    </Card>}
    <Card className="panel">
      <h2>Story library</h2>
      <RecordList empty={language && !stories.some(story => story.language === language)
        ? `No ${language} stories are available in this demo library.` : 'No stories match your search.'}>
        {visible.map(story => <li className="record story-record" key={story.id}>
          <div><h3 lang={languageTags[story.language]}>{story.title}</h3><StoryMetadata story={story} />
            <details><summary>Read story text</summary><StoryText story={story} /></details>
          </div>
          <div className="profile-checks">
            <label><input type="checkbox" checked={story.enabled !== false && !library.disabled.includes(story.id)} disabled={locked || story.enabled === false} aria-label={`Enable ${story.title}`}
              onChange={() => onChange({ ...library, disabled: toggleValue(library.disabled, story.id) })} /> Enabled</label>
            <label><input type="checkbox" checked={library.favorites.includes(story.id)} disabled={locked} aria-label={`Favorite ${story.title}`}
              onChange={() => onChange({ ...library, favorites: toggleValue(library.favorites, story.id) })} /> Favorite</label>
          </div>
          {!story.sample && <div className="action-row">
            <button className="button button-secondary schedule-action" type="button" disabled={locked} aria-label={`Edit ${story.title}`} onClick={() => setEditor({ story })}>{tr("Edit")}</button>
            <button className="button button-secondary schedule-action" type="button" disabled={locked} aria-label={`Remove ${story.title}`} onClick={() => setRemoval(story)}>{tr("Remove")}</button>
          </div>}
        </li>)}
      </RecordList>
    </Card>
    <Card className="panel">
      <h2>Story preferences</h2>
      <p>Favorites and preferred languages and categories appear first in Patient Demo.</p>
      <fieldset disabled={locked}><legend>Preferred languages</legend><div className="profile-checks">
        {languages.map(value => <label key={value}>
          <input type="checkbox" checked={library.languages.includes(value)}
            onChange={() => onChange({ ...library, languages: toggleValue(library.languages, value) })} /> {value}
        </label>)}
      </div></fieldset>
      <fieldset disabled={locked}><legend>Preferred categories</legend><div className="profile-checks">
        {storyCategories.map(value => <label key={value}>
          <input type="checkbox" checked={library.categories.includes(value)}
            onChange={() => onChange({ ...library, categories: toggleValue(library.categories, value) })} /> {value}
        </label>)}
      </div></fieldset>
    </Card>
    <Card className="panel">
      <h2>Story history</h2>
      <p>Stories played in this demo session.</p>
      <RecordList empty="No stories played yet.">
        {library.history.map(play => <li className="record" key={play.id}>{play.title}</li>)}
      </RecordList>
    </Card>
  </>
}

export function CaregiverStories({ patients, libraries, onChange, connected }: {
  patients: DemoPatient[]
  libraries: Record<string, StoryLibrary>
  connected: boolean
  onChange: (id: string, library: StoryLibrary) => Promise<boolean>
}) {
  const { t: tr } = useLanguage()
  const [params, setParams] = useSearchParams()
  const patient = patients.find(entry => entry.id === params.get('patient')) ?? patients[0]
  return <>
    <PageHeader title={tr("Stories")} description="Manage stories and listening preferences for an assigned patient." />
    {patient ? <>
      <div className="toolbar"><div className="field">
        <label htmlFor="story-patient">Patient</label>
        <select id="story-patient" value={patient.id} onChange={event => setParams({ patient: event.target.value })}>
          {patients.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
      </div></div>
      <LibraryManager connected={connected} key={patient.id} library={libraries[patient.id] ?? defaultLibrary} onChange={library => onChange(patient.id, library)} />
    </> : <Card><p>There are no assigned patients to show.</p></Card>}
  </>
}

const languageTags = { Tamil: 'ta', English: 'en', Hindi: 'hi', Kannada: 'kn', Telugu: 'te', Malayalam: 'ml', Bengali: 'bn' }

function StoryText({ story }: { story: Story }) {
  return <div lang={languageTags[story.language]} className="story-text">
    {story.content.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
  </div>
}

function patientStoryEdition(story: Story, language: Story['language']): Story {
  const edition = story.sample && demoStoryEdition(story.id, story.title, language)
  return edition ? { ...story, ...edition, language, localizedEdition: true } : story
}

function PatientStoryMetadata({ story }: { story: Story }) {
  const { t, locale } = usePatientLanguage()
  const friendlyLanguage = new Intl.DisplayNames([locale], { type: 'language' }).of(languageTags[story.language])
  return <><p>{friendlyLanguage} · {t(story.category)} · {new Intl.NumberFormat(locale).format(story.minutes)} {t('min')}</p>
    {story.sample && <Badge>{t('Fictional sample')}</Badge>}
    {!story.sample && story.category === 'Family-themed Fiction' && <Badge>{t('Fiction')}</Badge>}
  </>
}

function PatientStoryIllustration({ story }: { story: Story }) {
  const { t } = usePatientLanguage()
  return <div className="story-illustration"><span aria-hidden="true">❧</span>
    {t(story.illustration ? 'Illustration placeholder' : 'No illustration')}
  </div>
}

export function PatientStories({ library }: { library: StoryLibrary }) {
  const { t, language } = usePatientLanguage()
  function priority(story: Story) {
    return Number(library.favorites.includes(story.id)) * 4
      + Number(library.languages.includes(story.language)) * 2
      + Number(library.categories.includes(story.category))
  }
  const stories = libraryStories(library).filter(story => story.enabled !== false && !library.disabled.includes(story.id))
    .sort((a, b) => priority(b) - priority(a)).map(story => patientStoryEdition(story, language))
  return <main className="container patient-family patient-stories">
    <Brand />
    <PageHeader title={t('Stories')} description={t('Choose a story to listen to or read.')} />
    {stories.length ? <ul className="family-grid">{stories.map(story => <li className="card family-card" key={story.id}>
      <Link className="story-card-link" to={story.id}>
        <PatientStoryIllustration story={story} />
        <div className="family-card-content">
          <h2 lang={languageTags[story.language]}>{story.title}</h2>
          <PatientStoryMetadata story={story} />
          {library.favorites.includes(story.id) && <Badge tone="sand">{t('Favorite')}</Badge>}
        </div>
      </Link>
    </li>)}</ul> : <Card><p>{t('Nothing to choose right now.')}</p></Card>}
    <ButtonLink to="/patient" secondary>{t('Back to Patient Demo')}</ButtonLink>
  </main>
}

function StoryPlayer({ story, onPlay, patientId, gentle, autoStart }: { autoStart: boolean; story: Story; onPlay: (story: Story) => void; patientId?: string; gentle: boolean }) {
  const { t, language } = usePatientLanguage()
  const available = usePatientVoice(patientId)
  const live = available && patientId
  const sections = story.content.split(/\n\s*\n/)
  const [section, setSection] = useState(0)
  const [slow, setSlow] = useState(false)
  const [state, setState] = useState<'ready' | 'playing' | 'paused' | 'stopped'>('ready')
  const [replay, setReplay] = useState(0)
  const playButton = useRef<HTMLButtonElement>(null)
  const pauseButton = useRef<HTMLButtonElement>(null)
  const moveFocus = useRef(false)
  const launched = useRef(false)
  useEffect(() => {
    if (autoStart && available === false && !launched.current) {
      launched.current = true
      onPlay(story)
      changeState('playing')
    }
  }, [autoStart, available])

  useEffect(() => {
    if (moveFocus.current) {
      const target = state === 'playing' ? pauseButton : playButton
      target.current?.focus()
      moveFocus.current = false
    }
  }, [state])

  useEffect(() => {
    if (state !== 'playing') return
    const duration = Math.max(8000, story.minutes * 60000 / sections.length) * (slow ? 1.5 : 1)
    const timer = window.setTimeout(() => {
      if (section < sections.length - 1) setSection(index => index + 1)
      else setState('stopped')
    }, duration)
    return () => window.clearTimeout(timer)
  }, [state, story.minutes, sections.length, slow, section, replay])

  function changeState(next: typeof state) {
    moveFocus.current = true
    setState(next)
  }

  return <main className="container patient-family patient-stories">
    <Brand />
    <div className="page-heading"><h1 lang={languageTags[story.language]}>{story.title}</h1><PatientStoryMetadata story={story} /></div>
    {story.language !== language && <p>{t('This story is available in its original language.')}</p>}
    <Card className="panel story-player">
      <PatientStoryIllustration story={story} />
      <h2>{t('Story player')}</h2>
      {live ? <LiveStory autoStart={autoStart} story={story} patientId={patientId} gentle={gentle} onPlay={onPlay} />
        : available === null ? <p role="status">{t('Loading story')}</p> : <>
          <Badge>{t('Voice demo')}</Badge>
          <div className="action-row">
            <button ref={playButton} type="button" className="button schedule-action" disabled={state === 'playing'} onClick={() => {
              if (state !== 'paused') {
                onPlay(story)
                setSection(0)
              }
              setReplay(0)
              changeState('playing')
            }}>{t(state === 'paused' ? 'Resume' : 'Play')}</button>
            <button ref={pauseButton} type="button" className="button button-secondary schedule-action" disabled={state !== 'playing'} onClick={() => changeState('paused')}>{t('Pause')}</button>
            <button type="button" className="button button-secondary schedule-action" disabled={state === 'ready'} onClick={() => {
              if (state === 'stopped') onPlay(story)
              setReplay(value => value + 1)
              setState('playing')
            }}>{t('Repeat')}</button>
            <button type="button" className="button button-secondary" aria-pressed={slow} onClick={() => setSlow(value => !value)}>{t('Speak slower')}</button>
            <button type="button" className="button button-secondary schedule-action" disabled={state === 'ready' || state === 'stopped'} onClick={() => {
              setReplay(0)
              setSection(0)
              changeState('stopped')
            }}>{t('Stop')}</button>
          </div>
          <p role="status"><span key={replay}>{t(state === 'playing' ? (replay ? 'Repeat' : 'Narration preview') : state === 'paused' ? 'Paused' : state === 'stopped' ? 'Stop' : 'Ready when you are')}</span></p>
          {state === 'playing' || state === 'paused' ? <div className="patient-voice-stack">
            <p>{t('Narration preview')}{slow ? ` · ${t('Slow pace')}` : ''}</p>
            <p className="story-narration" lang={languageTags[story.language]}>{sections[section]}</p>
            {section < sections.length - 1 && <button type="button" className="button button-secondary" onClick={() => {
              setSection(value => value + 1)
              setReplay(0)
            }}>{t('Next section')}</button>}
          </div> : null}
      </>}
    </Card>
    <Card className="panel story-reading"><details><summary>{t('Read story text')}</summary><StoryText story={story} /></details></Card>
    {available === false && <Card className="panel patient-voice-stack">
      <h2>{t('Talk about the story')}</h2>
      <VoiceAnswer label="Ask about this story" response={() => t('Take your time')} />
    </Card>}
    <ButtonLink to="/patient/stories" secondary>{t('Choose another story')}</ButtonLink>
    <ButtonLink to="/patient" secondary>{t('Back to Patient Demo')}</ButtonLink>
  </main>
}

export function PatientStory({ library, onPlay, patientId, gentle = false }: { library: StoryLibrary; onPlay: (story: Story) => void; patientId?: string; gentle?: boolean }) {
  const { language } = usePatientLanguage()
  const { storyId } = useParams()
  const location = useLocation()
  const navigation = useNavigationType()
  const story = libraryStories(library).find(entry => entry.id === storyId)
  if (!story || story.enabled === false || library.disabled.includes(story.id)) return <Navigate to="/patient/stories" replace />
  return <StoryPlayer key={`${patientId ?? 'demo'}-${story.id}-${location.key}-${language}`} autoStart={navigation !== 'POP' && location.state?.agentLaunch === true} patientId={patientId} gentle={gentle} story={patientStoryEdition(story, language)} onPlay={() => onPlay(story)} />
}
