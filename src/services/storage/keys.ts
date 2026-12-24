/** localStorage keys for the v3 storage format. */
export const STORAGE_KEYS = {
  PROFILES: 'tollab:v3:profiles',
  ACTIVE: 'tollab:v3:active',
  CLIENT: 'tollab:v3:client',
  /** The semester last open in each profile (device-local UI state, not synced). */
  SELECTED_SEMESTER: 'tollab:v3:selected-semester',
  /** The study session being timed (device-local). */
  STUDY_TIMER: 'tollab:v3:study-timer',
  /** 'small' or 'wide', once the side menu was shrunk or widened (device-local). */
  SIDE_MENU: 'tollab:v3:side-menu',
  /** The chat with the assistant, and whether it is on (device-local). */
  ASSISTANT: 'tollab:v3:assistant',
  /** The language of the interface (device-local). */
  LANGUAGE: 'tollab:v3:language',
  /** The style the interface is drawn in (device-local). */
  STYLE: 'tollab:v3:style',
  /**
   * What this version last saved in each profile. An older app in another tab
   * saves over the profiles without the fields it doesn't know.
   */
  LAST_SAVED: 'tollab:v3:last-saved',
  /** Safety copies of saved data that couldn't be read (device-local). */
  UNREADABLE: 'tollab:v3:unreadable',
  /** The account the profiles in this browser belong to. */
  SYNC_OWNER: 'tollab:v3:sync-owner',
  /** '1' or '0': whether someone was signed in when the app last checked. */
  SIGNED_IN: 'tollab:v3:signed-in',
} as const

export function profileKey(profileId: string): string {
  return `tollab:v3:profile:${profileId}`
}

/** The last cloud copy merged into this browser, per signed-in account. */
export function syncBaseKey(uid: string): string {
  return `tollab:v3:sync-base:${uid}`
}

/** Everything that belonged to an account while another one is using this browser. */
export function accountStashKey(uid: string): string {
  return `tollab:v3:account:${uid}`
}
