// The three emails about a workspace. Each says what happened in its title, adds a
// line only when it says something new, has one button when there's something to do
// (the two notices have none), and says in the footer why it came. Replying goes to the person who did it.

import { appLink, type Email } from '../_shared/email.ts'
import { plainName } from '../_shared/names.ts'

// The names in these emails are ones people typed, and the emails go to other people: each is
// made plain first, and one with a link in it gives way to plain words.
const person = (name: string): string => plainName(name, 'Someone')
const workspaceName = (name: string): string => plainName(name, 'a workspace')
const projectName = (name: string): string => plainName(name, 'a project')

/** A long name doesn't fit on a button, so the button falls back to plain words. */
const fits = (name: string): boolean => name.length <= 24

/** Who already works there, as faces and a line, like "Trevor, Christine and 2 others are already in." */
export type Already = { names: string[]; total: number }

function joinNames(names: string[], total: number): string {
  const others = total - names.length
  if (others > 0) return `${names.join(', ')} and ${others} ${others === 1 ? 'other' : 'others'}`
  if (names.length === 1) return names[0]
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** Someone was invited by email. The code in the link is the only place it ever appears. */
export function invitedEmail(o: {
  to: string
  code: string
  inviteId: string
  workspace: string
  project: string | null
  by: string
  byEmail: string | null
  /** Who is already in the workspace, or in the project for an invite to one project. */
  already?: Already
}): Email {
  o = {
    ...o,
    workspace: workspaceName(o.workspace),
    project: o.project === null ? null : projectName(o.project),
    by: person(o.by),
    already: o.already && { ...o.already, names: o.already.names.map(person) }
  }
  const place = o.project ?? o.workspace
  const shown = o.already?.names.slice(0, 2) ?? []
  const people =
    o.already && shown.length
      ? {
          names: o.already.names.slice(0, 4),
          line: o.project
            ? `${joinNames(shown, o.already.total)} ${o.already.total === 1 ? 'works' : 'work'} on ${o.project}.`
            : `${joinNames(shown, o.already.total)} ${o.already.total === 1 ? 'is' : 'are'} already in.`
        }
      : undefined
  return {
    to: o.to,
    subject: `${o.by} invited you to ${place}`,
    art: o.project ? 'invited-project' : 'invited',
    title: `${o.by} invited you to ${place}`,
    lines: [
      o.project
        ? `You'll see this project in ${o.workspace} and the people in it.`
        : 'Come see what the team decided, and why.'
    ],
    people,
    button: {
      label: fits(place) ? `Join ${place}` : o.project ? 'Join the project' : 'Join the workspace',
      url: appLink(`/invite/${o.code}`)
    },
    footnote: 'The invite works once, for 14 days.',
    why: `${o.by} sent this to ${o.to}.${o.byEmail ? ` Replies go to ${o.by}.` : ''}`,
    replyTo: o.byEmail ?? undefined,
    idempotencyKey: `invite/${o.inviteId}`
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
  o = { ...o, workspace: workspaceName(o.workspace), by: person(o.by) }
  return {
    to: o.to,
    subject: `${o.workspace} is yours now`,
    art: 'new-owner',
    title: `${o.workspace} is yours now`,
    lines: [`${o.by} handed it to you. You can rename it, manage people or delete it in Settings.`],
    // A notice, so no button: "Settings" links there.
    link: {
      words: 'Settings',
      label: 'Open workspace settings',
      url: appLink('/settings/workspace', { w: o.workspaceId })
    },
    why: `${o.by} made you the owner of ${o.workspace}.${o.byEmail ? ` Replies go to ${o.by}.` : ''}`,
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
  o = { ...o, workspace: workspaceName(o.workspace), by: person(o.by) }
  const replies = !o.mine && o.byEmail
  return {
    to: o.to,
    subject: `${o.workspace} was deleted`,
    art: 'deleted',
    title: `${o.workspace} was deleted`,
    lines: [
      o.mine
        ? 'You deleted it, with its projects, decisions and files.'
        : `${o.by} deleted it, with its projects, decisions and files.`
    ],
    why: `Sent to everyone who was in ${o.workspace}.${replies ? ` Replies go to ${o.by}.` : ''}`,
    replyTo: replies ? (o.byEmail ?? undefined) : undefined
  }
}
