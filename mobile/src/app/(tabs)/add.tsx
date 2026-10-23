import { Redirect } from 'expo-router'

/** The middle tab is a button that opens the transaction form (see `_layout.tsx`); a link straight here goes there too. */
export default function AddTab() {
  return <Redirect href="/transaction" />
}
