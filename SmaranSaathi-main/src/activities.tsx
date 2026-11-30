import { useLanguage } from './i18n'
import { LiveActivity } from './live-activities'
import { usePatientVoice } from './voice-client'
import type { CatalogEntry } from './api-data'
import { usePatientLanguage } from './patient-language'
import { VoiceAnswer, VoicePreview } from './patient-voice'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigationType, useParams, useSearchParams } from 'react-router-dom'
import {
  activities, activityCategories, defaultActivitySettings, matchingDeck,
  type ActivityId, type ActivityPlay, type ActivitySettings,
} from './activity-data'
import type { DemoPatient } from './demo'
import { Badge, Brand, ButtonLink, Card, PageHeader } from './ui'
import { RecordList } from './workspace'

type ActivityOption = { id: ActivityId; name: string; description: string; tone: typeof activities[number]['tone'] }

function playableActivities(catalog?: CatalogEntry[]): ActivityOption[] {
  if (!catalog) return [...activities]
  return activities.flatMap(activity => {
    const entry = catalog.find(item => item.id === activity.id && item.enabled)
    return entry ? [{ ...activity, name: entry.name, description: entry.description }] : []
  })
}

export function CaregiverActivities({ patients, settings, history, catalog, onChange }: {
  patients: DemoPatient[]
  settings: Record<string, ActivitySettings>
  history: Record<string, ActivityPlay[]>
  catalog?: CatalogEntry[]
  onChange: (patientId: string, settings: ActivitySettings) => void
}) {
  const { t: tr } = useLanguage()
  const [params, setParams] = useSearchParams()
  const patient = patients.find(entry => entry.id === params.get('patient')) ?? patients[0]
  const preferences = patient ? settings[patient.id] ?? defaultActivitySettings : defaultActivitySettings

  return <>
    <PageHeader title={tr("Activities & Games")} description="Choose which activities an assigned patient can open and what topics to offer first." />
    {patient ? <>
      <div className="toolbar"><div className="field">
        <label htmlFor="activity-patient">Patient</label>
        <select id="activity-patient" value={patient.id} onChange={event => setParams({ patient: event.target.value })}>
          {patients.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
      </div></div>
      <Card className="panel">
        <h2>Activity choices</h2>
        <p>Favorites appear first when enabled.</p>
        <RecordList empty="No activities available.">
          {playableActivities(catalog).map(activity => <li className="record" key={activity.id}>
            <div><h3>{activity.name}</h3><p>{activity.description}</p></div>
            <div className="profile-checks">
              <label><input type="checkbox" checked={preferences.enabled[activity.id] !== false}
                aria-label={`Enable ${activity.name}`} onChange={event => onChange(patient.id, {
                  ...preferences, enabled: { ...preferences.enabled, [activity.id]: event.target.checked },
                })} /> Enabled</label>
              <label><input type="checkbox" checked={preferences.favorites[activity.id] === true}
                aria-label={`Favorite ${activity.name}`} onChange={event => onChange(patient.id, {
                  ...preferences, favorites: { ...preferences.favorites, [activity.id]: event.target.checked },
                })} /> Favorite</label>
            </div>
          </li>)}
        </RecordList>
      </Card>
      <Card className="panel">
        <fieldset>
          <legend className="activity-legend">Preferred categories</legend>
          <p>Relevant pictures and recall prompts use these preferences.</p>
          <div className="profile-checks">{activityCategories.map(category => <label key={category}>
            <input type="checkbox" checked={preferences.categories.includes(category)} onChange={event => onChange(patient.id, {
              ...preferences,
              categories: event.target.checked
                ? [...preferences.categories, category] : preferences.categories.filter(value => value !== category),
            })} /> {category}
          </label>)}</div>
        </fieldset>
      </Card>
      <Card className="panel">
        <h2>Activity history</h2>
        <p>Completed activities saved to this patient’s records.</p>
        <RecordList empty="No activities played yet.">
          {(history[patient.id] ?? []).map(play => <li className="record" key={play.id}>
            <div><h3>{catalog?.find(activity => activity.id === play.activity)?.name ?? activities.find(activity => activity.id === play.activity)?.name}</h3></div>
            <time dateTime={play.date}>{play.date}</time>
          </li>)}
        </RecordList>
      </Card>
    </> : <Card><p>There are no assigned patients to show.</p></Card>}
  </>
}

export function PatientActivities({ settings, catalog }: { settings: ActivitySettings; catalog?: CatalogEntry[] }) {
  const { t } = usePatientLanguage()
  const available = playableActivities(catalog).filter(activity => settings.enabled[activity.id] !== false)
    .sort((a, b) => Number(!!settings.favorites[b.id]) - Number(!!settings.favorites[a.id]))
  return <main className="container patient-family patient-activities">
    <Brand />
    <PageHeader title={t('Activities')} description={t('Choose something you’d like to try.')} />
    {available.length ? <ul className="activity-grid">{available.map(activity => <li key={activity.id}>
      <Link className={`card activity-link ${activity.tone}`} to={activity.id}>
        <h2>{t(activity.name)}</h2>
        <p>{t(activity.description)}</p>
        {settings.favorites[activity.id] && <Badge tone="sand">{t('Favorite')}</Badge>}
      </Link>
    </li>)}</ul> : <Card><p>{t('Nothing to choose right now.')}</p></Card>}
    <ButtonLink to="/patient" secondary>{t('Back to Patient Demo')}</ButtonLink>
  </main>
}

function Pictures({ settings, onFinish }: { settings: ActivitySettings; onFinish: () => void }) {
  const { t } = usePatientLanguage()
  const [deck] = useState(() => matchingDeck(settings.categories))
  const [matched, setMatched] = useState<number[]>([])
  const [open, setOpen] = useState<number[]>([])
  const [feedback, setFeedback] = useState('')

  function turn(index: number) {
    if (matched.includes(index) || (open.length !== 2 && open.includes(index))) return
    const first = open.length === 2 ? undefined : open[0]
    if (first === undefined) {
      setOpen([index])
      setFeedback(deck[index][0])
    } else if (deck[first][0] === deck[index][0]) {
      setMatched([...matched, first, index])
      setOpen([])
      setFeedback('You found a pair!')
    } else {
      setOpen([first, index])
      setFeedback('Choose another card when you’re ready.')
    }
  }

  return <>
    <VoicePreview label="Hear the prompt" text={t('Choose two cards and look for matching pictures.')} />
    <p>{t('Choose two cards and look for matching pictures.')}</p>
    <div className="picture-board" role="group" aria-label={t('Picture cards')}>
      {deck.map(([name, icon], index) => {
        const found = matched.includes(index)
        const shown = found || open.includes(index)
        return <button className={`picture-card${shown ? ' picture-visible' : ''}`} type="button" key={index}
          aria-label={`${t('Card')} ${index + 1}: ${shown ? t(name) : t('Turn over')}`}
          aria-disabled={found || (open.length !== 2 && shown)} onClick={() => turn(index)}>
          <span aria-hidden="true">{shown ? icon : '✿'}</span>
          <span aria-hidden="true">{t(shown ? name : 'Turn over')}</span>
        </button>
      })}
    </div>
    <p role="status">{t(feedback)}</p>
    {matched.length < deck.length && <VoiceAnswer response={() => {
      const first = deck.findIndex((_, index) => !matched.includes(index))
      const second = deck.findIndex(([name], index) => index !== first && name === deck[first][0])
      setMatched([...matched, first, second])
      setOpen([])
      setFeedback('')
      return t('You found a pair!')
    }} />}
    {matched.length === deck.length && <button type="button" className="button" onClick={onFinish}>{t('Finish activity')}</button>}
  </>
}

const storyChoices = [
  { label: 'Look at the flowers', result: 'They enjoyed the colours of the flowers.' },
  { label: 'Sit by the window', result: 'They enjoyed the light by the window.' },
  { label: 'Make a cup of tea', result: 'They made tea and sat down comfortably.' },
]

function Story({ onFinish }: { onFinish: () => void }) {
  const { t } = usePatientLanguage()
  const [ending, setEnding] = useState('')
  return <>
    <VoicePreview label="Hear the prompt" text={t('What could they do on a quiet afternoon?')} />
    <p>{t('What could they do on a quiet afternoon?')}</p>
    <VoiceAnswer response={() => {
      const choice = storyChoices.find(item => item.result !== ending) ?? storyChoices[0]
      setEnding(choice.result)
      return t(choice.result)
    }} />
    <div className="activity-choices">
      {storyChoices.map(choice => <button type="button" key={choice.label} className="button button-secondary"
        aria-pressed={ending === choice.result} onClick={() => setEnding(choice.result)}>{t(choice.label)}</button>)}
    </div>
    <p role="status">{ending && t(ending)}</p>
    {ending && <button type="button" className="button" onClick={onFinish}>{t('Finish activity')}</button>}
  </>
}

const everydayObjects = [
  { name: 'Cup', symbol: '☕', use: 'A cup can hold a drink.' },
  { name: 'Umbrella', symbol: '☂️', use: 'An umbrella shelters you from rain or sun.' },
  { name: 'Basket', symbol: '🧺', use: 'A basket can carry fruit or clothes.' },
]

function Objects({ onFinish }: { onFinish: () => void }) {
  const { t } = usePatientLanguage()
  const [selected, setSelected] = useState<typeof everydayObjects[number]>()
  return <>
    <VoicePreview label="Hear the prompt" text={t('Choose an object to see one way people use it.')} />
    <p>{t('Choose an object to see one way people use it.')}</p>
    <VoiceAnswer response={() => {
      const object = everydayObjects[(everydayObjects.indexOf(selected ?? everydayObjects[2]) + 1) % everydayObjects.length]
      setSelected(object)
      return t(object.use)
    }} />
    <div className="activity-choices">
      {everydayObjects.map(object => <button type="button" className="button button-secondary" key={object.name}
        aria-pressed={selected === object} onClick={() => setSelected(object)}>
        <span aria-hidden="true">{object.symbol}</span> {t(object.name)}
      </button>)}
    </div>
    <p role="status">{selected && t(selected.use)}</p>
    {selected && <button type="button" className="button" onClick={onFinish}>{t('Finish activity')}</button>}
  </>
}

function Recall({ settings, onFinish }: { settings: ActivitySettings; onFinish: () => void }) {
  const { t } = usePatientLanguage()
  const topics = [...settings.categories, ...activityCategories.filter(category => !settings.categories.includes(category))]
  const [index, setIndex] = useState(0)
  const prompt = `${t('Think about a familiar topic.')} ${t(topics[index])}`
  return <>
    <VoicePreview key={index} label="Hear the prompt" text={prompt} />
    <p role="status">{prompt}</p>
    <VoiceAnswer response={() => {
      setIndex(value => (value + 1) % topics.length)
      return t('Take your time')
    }} />
    <p>{t('Take your time')}</p>
    <div className="activity-choices">
      <button type="button" className="button" onClick={onFinish}>{t('Finish activity')}</button>
      <button type="button" className="button button-secondary" onClick={() => setIndex(value => (value + 1) % topics.length)}>{t('Next prompt')}</button>
      <button type="button" className="button button-secondary" onClick={onFinish}>{t('Skip')}</button>
    </div>
  </>
}

function ActivitySession({ activity, settings, onPlay, patientId, gentle, autoStart }: {
  activity: ActivityOption
  patientId?: string
  gentle: boolean
  autoStart: boolean
  settings: ActivitySettings
  onPlay: (activity: ActivityId) => void
}) {
  const { t } = usePatientLanguage()
  const [phase, setPhase] = useState<'ready' | 'playing' | 'finished'>('ready')
  const [round, setRound] = useState(0)
  const available = usePatientVoice(patientId)
  const [choices, setChoices] = useState(false)
  const live = patientId && available && !choices
  const panelTitle = useRef<HTMLHeadingElement>(null)
  const launched = useRef(false)
  useEffect(() => {
    if (autoStart && available === false && !launched.current) {
      launched.current = true
      setChoices(true)
      start()
    }
  }, [autoStart, available])
  useEffect(() => {
    if (phase !== 'ready') panelTitle.current?.focus()
  }, [phase])

  function finish() {
    setChoices(false)
    setPhase('finished')
  }
  function start() {
    setRound(value => value + 1)
    onPlay(activity.id)
    setPhase('playing')
  }

  return <main className="container patient-family patient-activities">
    <Brand />
    <PageHeader title={t(activity.name)} description={t(activity.description)} />
    <Card className="panel activity-panel">
      <h2 ref={panelTitle} tabIndex={-1}>{t(phase === 'ready' ? 'Ready when you are' : phase === 'finished' ? 'Thank you for playing' : 'Take your time')}</h2>
      {live && phase !== 'finished' && <LiveActivity activity={activity.id} patientId={patientId} gentle={gentle}
        autoStart={autoStart && !launched.current} onStart={() => { launched.current = true; start() }} onFinish={finish} useChoices={() => setChoices(true)} />}
      {!live && phase === 'ready' && <button type="button" className="button" onClick={() => { setChoices(true); start() }}>{t('Start activity')}</button>}
      {!live && phase === 'playing' && <div className="activity-play" key={round}>
        {activity.id === 'pictures' && <Pictures settings={settings} onFinish={finish} />}
        {activity.id === 'story' && <Story onFinish={finish} />}
        {activity.id === 'objects' && <Objects onFinish={finish} />}
        {activity.id === 'recall' && <Recall settings={settings} onFinish={finish} />}
        <button type="button" className="button button-secondary" onClick={finish}>{t('Stop activity')}</button>
      </div>}
      {phase === 'finished' && <button type="button" className="button" onClick={live ? () => setPhase('ready') : start}>{t('Play again')}</button>}
    </Card>
    <ButtonLink to="/patient/activities" secondary>{t('Choose an activity')}</ButtonLink>
  </main>
}

export function PatientActivity({ settings, onPlay, catalog, patientId, gentle = false }: {
  settings: ActivitySettings
  catalog?: CatalogEntry[]
  patientId?: string
  gentle?: boolean
  onPlay: (activity: ActivityId) => void
}) {
  const { activityId } = useParams()
  const location = useLocation()
  const navigation = useNavigationType()
  const activity = playableActivities(catalog).find(entry => entry.id === activityId)
  if (!activity || settings.enabled[activity.id] === false) return <Navigate to="/patient/activities" replace />
  return <ActivitySession key={`${patientId ?? 'demo'}-${activity.id}-${location.key}`} autoStart={navigation !== 'POP' && location.state?.agentLaunch === true} patientId={patientId} gentle={gentle} activity={activity} settings={settings} onPlay={onPlay} />
}
