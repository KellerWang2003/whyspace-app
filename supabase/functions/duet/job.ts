// What the duet function's door hands a job, and what a job is.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'

export interface Call {
  req: Request
  /** The request's JSON body, `job` included. */
  body: Record<string, unknown>
  /** The caller's token, checked by Supabase. */
  token: string
  /** A Supabase client that carries that token, so the access rules decide what it reads and writes. */
  db: SupabaseClient
  /** The caller's sign-in. */
  userId: string
  /** The connected AI tool, when it's a tool's token. Only a job that says `tools` ever sees one. */
  clientId: string | null
}

export interface Job {
  /**
   * An AI tool's token may call this job. The door turns such a token away from every other job.
   * A job that says so checks the tool itself, through one of the connector's database functions.
   */
  tools?: boolean
  run(call: Call): Promise<Response>
}
