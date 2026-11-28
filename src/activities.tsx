import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import {
  activities, activityCategories, defaultActivitySettings, matchingDeck, recallPrompts,
  type ActivityId, type ActivityPlay, type ActivitySettings,
} from './activity-data'
import type { DemoPatient } from './demo'
import { Badge, Brand, ButtonLink, Card, PageHeader } from './ui'
import { RecordList } from './workspace'

export function CaregiverActivities({ patients, settings, history, onChange }: {
  patients: DemoPatient[]
  settings: Record<string, ActivitySettings>
  history: Record<string, ActivityPlay[]>
  onChange: (patientId: string, settings: ActivitySettings) => void
}) {
  const [params, setParams] = useSearchParams()
  const patient = patients.find(entry => entry.id === params.get('patient')) ?? patients[0]
  const preferences = patient ? settings[patient.id] ?? defaultActivitySettings : defaultActivitySettings

  return <>
    <PageHeader title="Activities & Games" description="Choose which activities an assigned patient can open and what topics to offer first." />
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
          {activities.map(activity => <li className="record" key={activity.id}>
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
        <p>Activity names and dates from this demo session.</p>
        <RecordList empty="No activities played yet.">
          {(history[patient.id] ?? []).map(play => <li className="record" key={play.id}>
            <div><h3>{activities.find(activity => activity.id === play.activity)?.name}</h3></div>
            <time dateTime={play.date}>{play.date}</time>
          </li>)}
        </RecordList>
      </Card>
    </> : <Card><p>There are no assigned patients to show.</p></Card>}
  </>
}

export function PatientActivities({ settings }: { settings: ActivitySettings }) {
  const available = activities.filter(activity => settings.enabled[activity.id] !== false)
    .sort((a, b) => Number(!!settings.favorites[b.id]) - Number(!!settings.favorites[a.id]))
  return <main className="container patient-family patient-activities">
    <Brand />
    <PageHeader title="Activities" description="Choose something you’d like to try." />
    {available.length ? <ul className="activity-grid">{available.map(activity => <li key={activity.id}>
      <Link className={`card activity-link ${activity.tone}`} to={activity.id}>
        <h2>{activity.name}</h2>
        <p>{activity.description}</p>
        {settings.favorites[activity.id] && <Badge tone="sand">Favorite</Badge>}
      </Link>
    </li>)}</ul> : <Card><p>There are no activities to choose from right now.</p></Card>}
    <ButtonLink to="/patient" secondary>Back to Patient Demo</ButtonLink>
  </main>
}

function Pictures({ settings, onFinish }: { settings: ActivitySettings; onFinish: () => void }) {
  const [deck] = useState(() => matchingDeck(settings.categories))
  const [matched, setMatched] = useState<number[]>([])
  const [open, setOpen] = useState<number[]>([])
  const [feedback, setFeedback] = useState('')
  const firstCard = useRef<HTMLButtonElement>(null)

  function turn(index: number) {
    if (open.length === 2 || open.includes(index) || matched.includes(index)) return
    const first = open[0]
    if (first === undefined) {
      setOpen([index])
      setFeedback(deck[index][0])
    } else if (deck[first][0] === deck[index][0]) {
      setMatched([...matched, first, index])
      setOpen([])
      setFeedback(`Lovely! You found two ${deck[index][0].toLowerCase()} pictures.`)
    } else {
      setOpen([first, index])
      setFeedback(`You turned over ${deck[first][0].toLowerCase()} and ${deck[index][0].toLowerCase()}. Let’s look again when you’re ready.`)
    }
  }

  return <>
    <p>Turn over two cards and look for matching pictures.</p>
    <div className="picture-board" role="group" aria-label="Picture cards">
      {deck.map(([name, icon], index) => {
        const found = matched.includes(index)
        const shown = found || open.includes(index)
        return <button className={`picture-card${shown ? ' picture-visible' : ''}`} type="button" key={index}
          ref={index === deck.findIndex((_, position) => !matched.includes(position)) ? firstCard : undefined}
          aria-label={`Card ${index + 1}: ${shown ? name + (found ? ', paired' : '') : 'face down'}`}
          aria-disabled={found || shown || open.length === 2} onClick={() => turn(index)}>
          <span aria-hidden="true">{shown ? icon : '✿'}</span>
          <span aria-hidden="true">{shown ? name : 'Turn over'}</span>
        </button>
      })}
    </div>
    <p role="status">{feedback}</p>
    {open.length === 2 && <button type="button" className="button" onClick={() => {
      setOpen([])
      setFeedback('Choose any two cards when you’re ready.')
      firstCard.current?.focus()
    }}>Look again</button>}
    {matched.length === deck.length && <button type="button" className="button" onClick={onFinish}>Finish activity</button>}
  </>
}

const storyChoices = [
  { label: 'Look at the flowers', result: 'They took a moment to look at the flowers and enjoy their colours.' },
  { label: 'Sit by the window', result: 'They pulled up a chair and enjoyed the light by the window.' },
  { label: 'Make a cup of tea', result: 'They made a cup of tea and sat somewhere comfortable.' },
]

function Story({ onFinish }: { onFinish: () => void }) {
  const [ending, setEnding] = useState('')
  return <>
    <p>In this little story, someone opened the door on a quiet afternoon. A soft breeze came in. What could they do next?</p>
    <div className="activity-choices">
      {storyChoices.map(choice => <button type="button" key={choice.label} className="button button-secondary"
        aria-pressed={ending === choice.result} onClick={() => setEnding(choice.result)}>{choice.label}</button>)}
    </div>
    <p role="status">{ending && `Lovely! ${ending}`}</p>
    {ending && <button type="button" className="button" onClick={onFinish}>Finish activity</button>}
  </>
}

const everydayObjects = [
  { name: 'Cup', symbol: '☕', use: 'A cup can hold water, tea, or another drink.' },
  { name: 'Umbrella', symbol: '☂️', use: 'An umbrella can give shelter from the rain or shade from the sun.' },
  { name: 'Basket', symbol: '🧺', use: 'A basket can carry things like fruit or folded clothes.' },
]

function Objects({ onFinish }: { onFinish: () => void }) {
  const [selected, setSelected] = useState<typeof everydayObjects[number]>()
  return <>
    <p>Choose an object to see one way people use it.</p>
    <div className="activity-choices">
      {everydayObjects.map(object => <button type="button" className="button button-secondary" key={object.name}
        aria-pressed={selected === object} onClick={() => setSelected(object)}>
        <span aria-hidden="true">{object.symbol}</span> {object.name}
      </button>)}
    </div>
    <p role="status">{selected?.use}</p>
    {selected && <button type="button" className="button" onClick={onFinish}>Finish activity</button>}
  </>
}

function Recall({ settings, onFinish }: { settings: ActivitySettings; onFinish: () => void }) {
  const topics = [...settings.categories, ...activityCategories.filter(category => !settings.categories.includes(category))]
  const [index, setIndex] = useState(0)
  return <>
    <p role="status">{recallPrompts[topics[index]]}</p>
    <p>You can take a moment, choose another topic, or stop here.</p>
    <div className="activity-choices">
      <button type="button" className="button" onClick={onFinish}>Finish activity</button>
      <button type="button" className="button button-secondary" onClick={() => setIndex(value => (value + 1) % topics.length)}>Let’s do another</button>
      <button type="button" className="button button-secondary" onClick={onFinish}>Skip</button>
    </div>
  </>
}

function ActivitySession({ activity, settings, onPlay }: {
  activity: typeof activities[number]
  settings: ActivitySettings
  onPlay: (activity: ActivityId) => void
}) {
  const [phase, setPhase] = useState<'ready' | 'playing' | 'finished'>('ready')
  const [round, setRound] = useState(0)
  const panelTitle = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (phase !== 'ready') panelTitle.current?.focus()
  }, [phase])

  function finish() {
    setPhase('finished')
  }
  function start() {
    setRound(value => value + 1)
    onPlay(activity.id)
    setPhase('playing')
  }

  return <main className="container patient-family patient-activities">
    <Brand />
    <PageHeader title={activity.name} description={activity.description} />
    <Card className="panel activity-panel">
      <h2 ref={panelTitle} tabIndex={-1}>{phase === 'ready' ? 'Ready when you are' : phase === 'finished' ? 'Thank you for playing' : 'Take your time'}</h2>
      {phase === 'ready' && <button type="button" className="button" onClick={start}>Start activity</button>}
      {phase === 'playing' && <div className="activity-play" key={round}>
        {activity.id === 'pictures' && <Pictures settings={settings} onFinish={finish} />}
        {activity.id === 'story' && <Story onFinish={finish} />}
        {activity.id === 'objects' && <Objects onFinish={finish} />}
        {activity.id === 'recall' && <Recall settings={settings} onFinish={finish} />}
        <button type="button" className="button button-secondary" onClick={finish}>Stop activity</button>
      </div>}
      {phase === 'finished' && <button type="button" className="button" onClick={start}>Play again</button>}
    </Card>
    <ButtonLink to="/patient/activities" secondary>Choose an activity</ButtonLink>
  </main>
}

export function PatientActivity({ settings, onPlay }: {
  settings: ActivitySettings
  onPlay: (activity: ActivityId) => void
}) {
  const { activityId } = useParams()
  const activity = activities.find(entry => entry.id === activityId)
  if (!activity || settings.enabled[activity.id] === false) return <Navigate to="/patient/activities" replace />
  return <ActivitySession key={activity.id} activity={activity} settings={settings} onPlay={onPlay} />
}
