import { coinSet } from '../lib/collections'
import { emblems } from '../lib/emblems'
import type { CoinStyle } from '../lib/skins'

/** Every motif fits the same coin silhouette and has identical game behavior. */
export function CoinArt({ kind }: { kind: CoinStyle }) {
  if (kind === 'classic') return null
  const set=coinSet(kind)
  if(set) return <svg className="coin-art" viewBox="-12 -12 24 24" aria-hidden="true">
    <path d={emblems[set.id]} fill="currentColor" fillRule="evenodd"/>
  </svg>
  return <svg className={`coin-art motif-${kind}`} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === 'animal' && <><path d="M7 13 5 5l8 5a12 12 0 0 1 6 0l8-5-2 8c5 13-23 17-18 0Z"/><path d="m5 19-4-1m5 5-4 1m24-5 5-1m-5 5 4 1M14 22l2 2 2-2"/><circle cx="11" cy="16" r="1" fill="currentColor"/><circle cx="21" cy="16" r="1" fill="currentColor"/></>}
    {kind === 'robot' && <><rect x="5" y="8" width="22" height="19" rx="5"/><path d="M16 8V3m-2 0h4M5 17H2m25 0h3M11 22h10"/><g className="robot-eyes"><circle cx="11" cy="15" r="2" fill="currentColor"/><circle cx="21" cy="15" r="2" fill="currentColor"/></g></>}
    {kind === 'human' && <><circle cx="16" cy="10" r="6"/><path d="M5 29v-3a11 11 0 0 1 22 0v3M11 9c3 0 5-2 6-4 1 2 3 3 5 3M13 12h.01M19 12h.01M14 15h4"/></>}
    {kind === 'skull' && <><path d="M7 21C-1 5 7 2 16 2s17 3 9 19l-4 1v7H11v-7Z"/><circle cx="10.5" cy="13" r="3.5" fill="currentColor"/><circle cx="21.5" cy="13" r="3.5" fill="currentColor"/><path d="m16 17-2 4h4Z" fill="currentColor"/><path d="M14 25v4m4-4v4m-7-5h10"/></>}
    {kind === 'bird' && <><path d="M5 22c0-8 7-8 9-12 1-5 10-6 11 0l5 3-5 2c-2 12-15 13-23 11l7-5"/><path className="bird-wing" d="M8 20c5-6 10-4 10-4-1 7-7 8-10 4Z"/><circle cx="21" cy="10" r="1" fill="currentColor"/><path d="m14 27-1 3m6-4 1 3"/></>}
  </svg>
}
