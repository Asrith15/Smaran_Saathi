import { languages } from './demo'

export const storyCategories = [
  'Nature & Gardens', 'Animals & Birds', 'Everyday Life', 'Festivals & Culture',
  'Gentle Folk Tales', 'Family-themed Fiction', 'Relaxing Bedtime Stories',
] as const
export type StoryCategory = typeof storyCategories[number]
export type StoryLanguage = typeof languages[number]

export type Story = {
  id: string
  title: string
  content: string
  language: StoryLanguage
  category: StoryCategory
  minutes: number
  illustration: boolean
  sample?: boolean
  localizedEdition?: boolean
  enabled?: boolean
}

export type StoryLibrary = {
  custom: Story[]
  samples?: Story[]
  disabled: string[]
  favorites: string[]
  categories: StoryCategory[]
  languages: StoryLanguage[]
  history: { id: string; title: string }[]
}

export const defaultLibrary: StoryLibrary = {
  custom: [], disabled: [], favorites: [], categories: [], languages: [], history: [],
}

export const sampleStories: Story[] = [
  {
    id: 'jasmine',
    title: 'மல்லிகை மலர்ந்த காலை',
    language: 'Tamil',
    category: 'Nature & Gardens',
    minutes: 3,
    illustration: true,
    sample: true,
    content: `காலை நேரம். மழை ஓய்ந்திருந்தது. வீட்டின் வாசலில் ஒரு சிறிய மல்லிகைச் செடி இருந்தது. அதன் இலைகளில் தண்ணீர்த் துளிகள் மின்னின.

செல்வி ஒரு கோப்பை தேநீருடன் வாசலுக்கு வந்தாள். மல்லிகைச் செடியில் இரண்டு வெள்ளைப் பூக்கள் மலர்ந்திருந்தன. அவள் செடியின் அருகில் அமர்ந்தாள். பூக்களின் மணம் மெதுவாகக் காற்றில் பரவியது.

ஒரு சிட்டுக்குருவி சுவரின் மீது வந்தமர்ந்தது. அது சிறிது நேரம் சுற்றிப் பார்த்தது. பிறகு மண்ணில் இறங்கி இரண்டு அடிகள் துள்ளியது. செல்வி அசையாமல் இருந்தாள். குருவி தன் போக்கில் நடந்துவிட்டு பறந்தது.

வாசலுக்கு அருகே ஒரு காலியான மண் கிண்ணம் இருந்தது. செல்வி அதில் கொஞ்சம் தண்ணீர் ஊற்றினாள். கிண்ணத்தை நிழலில் வைத்தாள். பிறகு தன் நாற்காலியில் மீண்டும் அமர்ந்தாள்.

சூரிய ஒளி வாசலில் படர்ந்தது. காற்றில் இலைகள் மெதுவாக அசைந்தன. செல்வி தேநீரைப் பருகினாள். அவள் எழுந்து போக அவசரப்படவில்லை. அந்தக் காலை, மல்லிகையின் மணத்தோடு அமைதியாகத் தொடர்ந்தது.`,
  },
  {
    id: 'paper-boats',
    title: 'Two Paper Boats',
    language: 'English',
    category: 'Family-themed Fiction',
    minutes: 2,
    illustration: true,
    sample: true,
    content: `After the rain, a little puddle lay beside the front step. A child sat by the door with a square of paper. Her aunt pulled up a chair beside her. “Would you like to fold a boat?” she asked.

They folded the paper together. The first boat leaned a little to one side, so the child called it the sleepy boat. The second boat had a wide, flat bottom. They carried both outside, one in each hand.

The sleepy boat drifted toward a leaf. The wide boat stayed close to the step. The child blew across the water, very softly. The two boats turned until their pointed ends were facing each other.

“Perhaps they’re saying hello,” her aunt said. The child smiled and whispered hello back.

When the puddle grew still, they lifted the boats onto the step to dry. The aunt brought out two stools, and they sat together in the fresh air. They left the leaf just where it was.`,
  },
  {
    id: 'lantern',
    title: 'The Lantern by the Courtyard',
    language: 'English',
    category: 'Festivals & Culture',
    minutes: 6,
    illustration: true,
    sample: true,
    content: `One evening a small lane was getting ready for a festival. The sun had dropped behind the rooftops. A few people were sweeping their front steps. A shopkeeper was closing his shutters slowly, stopping to greet each person who passed. At the end of the lane stood a house with a wide courtyard and a wooden bench.

At that house, Mira set a small lantern by the doorway. It was made of paper with a simple pattern of leaves. She had cut the leaves from green paper and pasted them on one by one. One leaf pointed in a different direction from the others. She liked the way it looked, as if it had turned toward a patch of sunlight.

Mira took a shallow bowl of flower petals outside. She made a circle on the courtyard floor. When there were a few petals left, she scattered them beside the circle. A neighbour paused at the doorway. “Would you like a chair?” Mira asked. He said he would enjoy sitting for a little while. She brought another chair out and placed it beside the bench.

They sat without saying much. Somewhere down the lane, someone was making tea. The warm smell of cardamom drifted from an open window. A bicycle went by. Its rider rang the bell once to greet a friend, then rolled around the corner. The evening became quiet again.

Soon another neighbour arrived with a small plate of sweets. She put it on the bench and sat down with them. Each person took a piece. Mira poured water from a jug into three cups. The cups were different colours, and each person chose the one they liked.

When the sky grew darker, the lantern cast a soft patch of light on the floor. One of the paper leaves made a small shadow on the wall. Mira could see the leaf that pointed a different way. It moved a little whenever the evening air came through the doorway.

The neighbours shared a few words about the cool weather and the smell of fresh tea. Between their words were long, comfortable pauses. A cat walked along the far wall and sat where the last bit of daylight touched the bricks. No one called to it. After a while it stood up, stretched, and slipped away.

The three neighbours stayed until the lane was nearly empty. They folded the spare chair and brought the cups inside. Mira left the petals on the floor for the morning. She took one last look across the courtyard. The lantern gave enough light to see the step, the bench, and the circle of petals. That was enough for the evening.`,
  },
]

export function libraryStories(library: StoryLibrary) {
  return [...(library.samples ?? sampleStories), ...library.custom]
}
