// What a workspace's AI switch and credits let a job spend, for every AI call: Claude's (claude.ts)
// and Jev's (jev.ts). One rule, so the two can't drift apart.

/**
 * How much of this month's AI credits the workspace has left (the migration ai_credits). fine: under
 * 90% used. low: 90% or more. out: all of it, so answers pause. stopped: 25% over, so the record
 * keeping pauses too. busy: nothing to do with the month's credits. Free workspaces have used the
 * day's credits between them, or this person has made too many calls this hour (the migration
 * free_ai_credits_per_owner), so the call waits like one Claude couldn't take.
 */
export type Room = 'fine' | 'low' | 'out' | 'stopped' | 'busy'

// The jobs that keep the team's record whole: they go on past the month's credits, up to 25% over.
// Every other job answers someone, and pauses once the credits are used.
export const RECORD_JOBS = new Set(['clash', 'log', 'context', 'meetings', 'docs'])

/** Whether a job may spend in this room: yes, not with the credits left, or not right now (busy). */
export function spends(room: Room, job: string): 'yes' | 'no-credits' | 'busy' {
  if (room === 'stopped' || (room === 'out' && !RECORD_JOBS.has(job))) return 'no-credits'
  if (room === 'busy') return 'busy'
  return 'yes'
}
