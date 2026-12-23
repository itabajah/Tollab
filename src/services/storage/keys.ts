/** localStorage keys for the v3 storage format. */
export const STORAGE_KEYS = {
  PROFILES: 'tollab:v3:profiles',
  ACTIVE: 'tollab:v3:active',
  CLIENT: 'tollab:v3:client',
  /** Radar snoozes (device-local UI state, not synced). */
  RADAR_SNOOZE: 'tollab:v3:radar-snooze',
  /** Safety copies of saved data that couldn't be read (device-local). */
  UNREADABLE: 'tollab:v3:unreadable',
} as const

export function profileKey(profileId: string): string {
  return `tollab:v3:profile:${profileId}`
}

/** The last cloud copy merged into this browser, per signed-in account. */
export function syncBaseKey(uid: string): string {
  return `tollab:v3:sync-base:${uid}`
}
