import { demoPatientId } from './demo'

export const albumCategories = ['Family', 'Celebrations', 'Everyday Moments', 'Trips', 'Custom'] as const

export type FamilyMember = {
  id: string
  name: string
  relationship: string
  preferredName: string
  photo: File | null
  hasPhoto?: boolean
  imageVersion?: string | null
  imageUrl?: string
  removeImage?: boolean
  description: string
  details: string
}

export type AlbumPhoto = {
  id: string
  storageRef?: string
  familyMemberId?: string | null
  album: typeof albumCategories[number]
  photo: File | null
  hasPhoto?: boolean
  imageVersion?: string | null
  imageUrl?: string
  removeImage?: boolean
  caption: string
  details: string
}

export type FamilyCollection = { members: FamilyMember[]; photos: AlbumPhoto[] }

export const emptyFamily: FamilyCollection = { members: [], photos: [] }

export const demoFamilies: Record<string, FamilyCollection> = {
  [demoPatientId]: {
    members: [
      { id: 'kavitha', name: 'Kavitha', relationship: 'Daughter', preferredName: 'Kavitha', photo: null, description: '', details: '' },
      { id: 'arjun', name: 'Arjun', relationship: 'Son', preferredName: 'Arjun', photo: null, description: '', details: '' },
    ],
    photos: [],
  },
}
