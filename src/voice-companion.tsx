import { useEffect, useState } from 'react'
import type { DemoPatient } from './demo'
import { Badge, ButtonLink } from './ui'

type Phase = 'Ready' | 'Listening' | 'Thinking' | 'Speaking'

const demoTurns = {
  Tamil: [
    { prompt: 'வணக்கம்!', reply: 'வணக்கம்! உங்களுடன் பேசுவதில் மகிழ்ச்சி. நிதானமாகப் பேசலாம்.' },
    { prompt: 'சிறிது நேரம் பேசலாமா?', reply: 'நிச்சயமாக. நாம் அமைதியாகச் சிறிது நேரம் பேசலாம்.' },
    { prompt: 'சிறிது ஓய்வு எடுக்கலாமா?', reply: 'சரி. அவசரம் இல்லை. நீங்கள் விரும்பும்போது மீண்டும் பேசலாம்.' },
  ],
  English: [
    { prompt: 'Hello!', reply: 'Hello! It’s lovely to talk with you. We can take our time.' },
    { prompt: 'Can we chat for a little while?', reply: 'Of course. I’m here for a quiet chat whenever you’re ready.' },
    { prompt: 'Can we take a little break?', reply: 'Of course. Take your time. We can talk again whenever you like.' },
  ],
}

type Turn = typeof demoTurns.English[number]

const phaseHelp: Record<Phase, string> = {
  Ready: 'Tap the button when you’re ready to try a demo turn.',
  Listening: 'Tap again to use an example prompt.',
  Thinking: 'The companion is preparing a demo reply.',
  Speaking: 'The demo reply is shown in the conversation.',
}

export function VoiceCompanion({ patient }: { patient?: DemoPatient }) {
  const [phase, setPhase] = useState<Phase>('Ready')
  const [turns, setTurns] = useState<Turn[]>([])
  const [nextTurn, setNextTurn] = useState(0)
  const [slow, setSlow] = useState(patient?.profile?.voiceSpeed === 'Slow')
  const [feedback, setFeedback] = useState('')
  const [repeating, setRepeating] = useState(false)
  const language = patient?.profile?.primaryLanguage ?? 'Tamil'
  const demoLanguage = language === 'Tamil' ? 'Tamil' : 'English'
  const examples = demoTurns[demoLanguage]
  const transcriptLanguage = demoLanguage === 'Tamil' ? 'ta' : 'en'

  useEffect(() => {
    if (phase === 'Thinking') {
      const timer = window.setTimeout(() => {
        const turn = examples[nextTurn % examples.length]
        setTurns(previous => [...previous.slice(-2), turn])
        setNextTurn(index => index + 1)
        setPhase('Speaking')
      }, 850)
      return () => window.clearTimeout(timer)
    }
    if (phase === 'Speaking') {
      const timer = window.setTimeout(() => {
        setRepeating(false)
        setPhase('Ready')
      }, slow ? 7500 : 4800)
      return () => window.clearTimeout(timer)
    }
  }, [phase, nextTurn, slow, examples])

  function talk() {
    if (phase !== 'Ready' && phase !== 'Listening') return
    setFeedback('')
    setPhase(phase === 'Ready' ? 'Listening' : 'Thinking')
  }

  return <main className="voice-companion">
    <div className="voice-header">
      <Badge>Voice demo</Badge>
      <ButtonLink to="/patient" secondary>Exit to Patient Home</ButtonLink>
    </div>
    <header className="voice-heading">
      <h1>Voice Companion</h1>
      <p>Language: <strong>{language}</strong></p>
      {language !== demoLanguage && <p>Example replies are shown in English.</p>}
      <p>Try a sample conversation without microphone or audio.</p>
    </header>

    <section className="voice-interaction" aria-label="Voice controls">
      <div className={`voice-orb voice-${phase.toLowerCase()}`} aria-hidden="true">
        <span /><span /><span /><span /><span />
      </div>
      <p className="voice-state" role="status">{phase}{repeating && ' · Repeating response'}</p>
      <p>{phaseHelp[phase]}</p>
      <button className="button voice-talk" type="button" aria-pressed={phase === 'Listening'}
        aria-disabled={phase === 'Thinking' || phase === 'Speaking'} onClick={talk}>
        {phase === 'Listening' ? 'Stop listening' : 'Tap to talk'}
      </button>
      <div className="action-row voice-actions">
        <button className="button button-secondary" type="button" aria-disabled={!turns.length || phase !== 'Ready'} onClick={() => {
          if (!turns.length || phase !== 'Ready') return
          setFeedback('The latest reply is being repeated in this demo.')
          setRepeating(true)
          setPhase('Speaking')
        }}>Repeat response</button>
        <button className="button button-secondary" type="button" aria-pressed={slow} onClick={() => {
          setSlow(!slow)
          setFeedback(slow ? 'Normal demo pace selected.' : 'Slower demo pace selected.')
        }}>Speak slower</button>
        <button className="button button-secondary" type="button" aria-disabled={phase !== 'Speaking'} onClick={() => {
          if (phase !== 'Speaking') return
          setRepeating(false)
          setPhase('Ready')
          setFeedback('Speaking stopped.')
        }}>Stop speaking</button>
      </div>
      <p className="voice-feedback" role="status">{feedback}</p>
    </section>

    <section className="card voice-transcript" aria-labelledby="voice-transcript-heading">
      <h2 id="voice-transcript-heading">Conversation</h2>
      <p>Example prompts and replies</p>
      <div role="log" aria-label="Conversation transcript" aria-relevant="additions">
        {!turns.length && <p>Your demo conversation will appear here.</p>}
        {turns.map((turn, index) => <div className="voice-turn" key={nextTurn - turns.length + index}>
          <div className="voice-prompt"><strong>Example prompt</strong><p lang={transcriptLanguage}>{turn.prompt}</p></div>
          <div className="voice-reply"><strong>Companion</strong><p lang={transcriptLanguage}>{turn.reply}</p></div>
        </div>)}
      </div>
    </section>
  </main>
}
