// The five emails about a workspace. Each says what happened, who did it, and
// has one button. Replying goes to the person who did it.

import { appLink, type Email } from '../_shared/email.ts'

/** A long workspace name doesn't fit on a button, so the button falls back to plain words. */
const fits = (name: string): boolean => name.length <= 24

/** Someone was invited by email. The code in the link is the only place it ever appears. */
export function invitedEmail(o: {
  to: string
  code: string
  inviteId: string
  workspace: string
  project: string | null
  by: string
  byEmail: string | null
}): Email {
  return {
    to: o.to,
    subject: `You're invited to ${o.workspace}`,
    title: `You're invited to ${o.workspace}`,
    lines: [
      o.project
        ? `${o.by} invited you to ${o.project} in ${o.workspace} on Whyspace.`
        : `${o.by} invited you to ${o.workspace} on Whyspace.`
    ],
    button: {
      label: fits(o.workspace) ? `Join ${o.workspace}` : 'Join the workspace',
      url: appLink(`/invite/${o.code}`)
    },
    footnote: `This invite is for ${o.to}. It works for 14 days.`,
    replyTo: o.byEmail ?? undefined,
    idempotencyKey: `invite/${o.inviteId}`
  }
}

/** Someone opened the join link and asked to join. Goes to the owner, once a day per person. */
export function askedEmail(o: {
  to: string
  workspaceId: string
  workspace: string
  askerId: string
  by: string
  byEmail: string
}): Email {
  return {
    to: o.to,
    subject: `${o.by} asked to join ${o.workspace}`,
    title: `${o.by} asked to join ${o.workspace}`,
    lines: [
      `${o.by} (${o.byEmail}) opened the join link and asked to join ${o.workspace}. You can let them in from Settings.`
    ],
    button: { label: 'See who asked', url: appLink('/settings/members', { w: o.workspaceId }) },
    replyTo: o.byEmail,
    // Asking, taking it back and asking again doesn't email the owner again the same day.
    idempotencyKey: `asked/${o.workspaceId}/${o.askerId}/${new Date().toISOString().slice(0, 10)}`
  }
}

/** The owner let them in. Goes to the person who asked. */
export function letInEmail(o: {
  to: string
  requestId: string
  workspaceId: string
  workspace: string
  /** The project the owner added them to, if they picked one. */
  project: string | null
  by: string
  byEmail: string | null
}): Email {
  return {
    to: o.to,
    subject: `You're in ${o.workspace}`,
    title: `You're in ${o.workspace}`,
    lines: [
      o.project
        ? `${o.by} let you into ${o.workspace} on Whyspace, and added you to ${o.project}.`
        : `${o.by} let you into ${o.workspace} on Whyspace.`
    ],
    button: {
      label: fits(o.workspace) ? `Open ${o.workspace}` : 'Open the workspace',
      url: appLink('/today', { w: o.workspaceId })
    },
    replyTo: o.byEmail ?? undefined,
    idempotencyKey: `let-in/${o.requestId}`
  }
}

/** The owner handed the workspace over. Goes to the new owner. */
export function ownerEmail(o: {
  to: string
  workspaceId: string
  workspace: string
  by: string
  byEmail: string | null
}): Email {
  return {
    to: o.to,
    subject: `You're now the owner of ${o.workspace}`,
    title: `You're now the owner of ${o.workspace}`,
    lines: [
      `${o.by} handed ${o.workspace} to you. You can rename it, let people in and delete it from Settings.`
    ],
    button: {
      label: 'Open workspace settings',
      url: appLink('/settings/workspace', { w: o.workspaceId })
    },
    replyTo: o.byEmail ?? undefined
  }
}

/** The owner deleted the workspace. Goes to everyone who was in it, the owner too. */
export function deletedEmail(o: {
  to: string
  workspace: string
  by: string
  byEmail: string | null
  /** The copy for whoever deleted it. */
  mine: boolean
}): Email {
  return {
    to: o.to,
    subject: `${o.workspace} was deleted`,
    title: `${o.workspace} was deleted`,
    lines: [
      o.mine
        ? `You deleted the workspace ${o.workspace}. Its projects, decisions and files are gone for everyone.`
        : `${o.by} deleted the workspace ${o.workspace}. Its projects, decisions and files are gone for everyone.`
    ],
    button: { label: 'Open Whyspace', url: appLink('/today') },
    replyTo: o.mine ? undefined : (o.byEmail ?? undefined)
  }
}
