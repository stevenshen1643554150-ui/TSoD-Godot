import { useId } from 'react'

export const spotlightPadding = 3

export function BattleSpotlight({ openings }: { openings: readonly DOMRect[] }) {
  const mask = useId()
  if (!openings.length) return null
  return <>
    <mask id={mask}>
      <rect width="100%" height="100%" fill="white" />
      {openings.map((box, index) => <rect key={index} x={box.x - spotlightPadding} y={box.y - spotlightPadding}
        width={box.width + 2 * spotlightPadding} height={box.height + 2 * spotlightPadding} rx="6" fill="black" />)}
    </mask>
    <rect width="100%" height="100%" fill="#020913" opacity=".62" mask={`url(#${mask})`} />
  </>
}
