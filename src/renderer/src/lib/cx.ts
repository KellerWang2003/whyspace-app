// Joins class names, skipping the ones that are off: cx('button', open && 'is-open').
export const cx = (...names: (string | false | null | undefined)[]): string =>
  names.filter(Boolean).join(' ')
