// The public half of the key that signs small updates (./package.ts). The private half is only in Keller's keychain:
// `npm run screens:key` makes the pair and writes this line. Empty means there's no key yet, and the app takes no
// small updates at all. A new key needs a full release, since apps out there only know the old one.
export const SCREENS_KEY = 'MCowBQYDK2VwAyEA+z70XgtHzfnBHq70DsDBgoJSWr/lZqnXkfCpGtDUxm0='
