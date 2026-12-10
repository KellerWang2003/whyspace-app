import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// type-<role> (styles/globals.css) sets family, size, line height, tracking and weight together,
// so a later type-* class replaces any earlier text size, font, leading or tracking class.
// The theme's own radii (rounded-sheet, rounded-card, …) are listed too, so they replace an earlier rounded-* class.
const twMerge = extendTailwindMerge<'type'>({
  extend: {
    theme: {
      radius: [
        'window',
        'sheet',
        'tray',
        'tray-inner',
        'tour-media',
        'card',
        'card-inner',
        'picture',
        'overlay',
        'overlay-card',
        'composer',
        'composer-inner',
        'dialog',
        'settings-close',
        'menu',
        'menu-item',
        'artifact-panel',
        'artifact-panel-row',
        'thumb-page',
        'nav-tray-inner',
        'artifact-preview',
        'artifact-row',
        'side-inner',
        'side-row'
      ]
    },
    classGroups: {
      type: [
        {
          type: [
            'display',
            'title',
            'heading',
            'subhead',
            'section',
            'prose',
            'body',
            'label',
            'caption'
          ]
        }
      ]
    },
    conflictingClassGroups: {
      type: ['font-size', 'font-weight', 'font-family', 'leading', 'tracking']
    }
  }
})

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
