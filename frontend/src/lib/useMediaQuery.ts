import { useCallback, useSyncExternalStore } from 'react'

/** Tracks a CSS media query. Use it only when the two layouts differ in structure, not just in styling. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia?.(query)
      media?.addEventListener('change', onChange)
      return () => media?.removeEventListener('change', onChange)
    },
    [query],
  )
  // Without matchMedia (tests) the wide layout is assumed.
  return useSyncExternalStore(subscribe, () => window.matchMedia?.(query).matches ?? true)
}

/**
 * False on phones (below Tailwind's `md`, 768px), where navigation moves to the
 * bottom bar, dialogs become bottom sheets and filters collapse behind a button.
 */
export function useIsWide(): boolean {
  return useMediaQuery('(min-width: 48rem)')
}
