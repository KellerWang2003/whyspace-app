// Names people typed, made safe to put in an email Whyspace sends to someone else. A workspace's
// name, a project's and a person's go on the subject line and in the title of an invite, and
// anyone can create an account, so a name must not carry a link or a paragraph to a stranger.

const LINK = /[a-z][a-z0-9+.-]*:\/\/|\bwww\.|[\p{L}\p{N}]\.[\p{L}]{2,}\//iu
const LONGEST = 60

/**
 * A name on one line, with nothing invisible, at most 60 characters. A name with a link in it gives
 * way to `instead`, like "a workspace".
 */
export function plainName(name: unknown, instead: string): string {
  const text =
    typeof name === 'string' ? name.replace(/\s+/g, ' ').replace(/\p{C}/gu, '').trim() : ''
  if (!text || LINK.test(text)) return instead
  return text.length > LONGEST ? `${text.slice(0, LONGEST - 1).trimEnd()}…` : text
}
