export const activities = [
  { id: 'pictures', name: 'Picture Matching', description: 'Find pairs of familiar pictures.', tone: 'sage' },
  { id: 'story', name: 'Story Completion', description: 'Choose what happens next in a short story.', tone: 'sand' },
  { id: 'objects', name: 'Everyday Objects', description: 'Explore familiar things and how people use them.', tone: 'lavender' },
  { id: 'recall', name: 'Gentle Recall', description: 'Take a moment with a familiar topic.', tone: 'sage' },
] as const

export type ActivityId = typeof activities[number]['id']
export const activityCategories = ['Flowers', 'Fruits', 'Family', 'Music', 'Everyday objects', 'Gardening', 'Food', 'Festivals'] as const
type ActivityCategory = typeof activityCategories[number]

export type ActivitySettings = {
  enabled: Partial<Record<ActivityId, boolean>>
  favorites: Partial<Record<ActivityId, boolean>>
  categories: ActivityCategory[]
}

export type ActivityPlay = { id: string; activity: ActivityId; date: string }

export const defaultActivitySettings: ActivitySettings = { enabled: {}, favorites: {}, categories: [] }

const fruitPictures = [['Mango', '🥭'], ['Banana', '🍌'], ['Orange', '🍊']] as const
const flowerPictures = [['Sunflower', '🌻'], ['Rose', '🌹'], ['Hibiscus', '🌺']] as const
const objectPictures = [['Cup', '☕'], ['Umbrella', '☂️'], ['Basket', '🧺']] as const

export function matchingDeck(categories: ActivityCategory[]) {
  const preferred = categories.find(category => category === 'Flowers' || category === 'Everyday objects' || category === 'Fruits')
  const pictures = preferred === 'Flowers' ? flowerPictures : preferred === 'Everyday objects' ? objectPictures : fruitPictures
  const remaining = [...pictures, ...pictures]
  const deck: (typeof remaining)[number][] = []
  while (remaining.length) {
    deck.push(...remaining.splice(Math.floor(Math.random() * remaining.length), 1))
  }
  return deck
}

export const recallPrompts: Record<ActivityCategory, string> = {
  Flowers: 'Would you like to think about a flower you enjoy, or look at this topic for a moment?',
  Fruits: 'Is there a fruit you enjoy thinking about?',
  Family: 'Would you like a quiet moment to think about someone familiar?',
  Music: 'Would you like a moment to think about an old Tamil song or any music you enjoy?',
  'Everyday objects': 'Would you like to look around for an everyday object that feels familiar?',
  Gardening: 'Would you like to think about a plant you enjoy?',
  Food: 'Is there a familiar food you would enjoy thinking about?',
  Festivals: 'Would you like to think about the sights or sounds of a festival?',
}
