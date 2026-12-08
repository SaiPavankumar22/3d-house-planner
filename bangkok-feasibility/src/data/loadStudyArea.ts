import type { StudyAreaBounds } from '../types/rules'

export async function loadStudyArea(): Promise<StudyAreaBounds> {
  const res = await fetch('/data/study-area-bounds.json')
  if (!res.ok) {
    throw new Error(`Failed to load study-area-bounds.json: ${res.status}`)
  }
  return (await res.json()) as StudyAreaBounds
}
