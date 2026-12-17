import { useId, type CSSProperties } from 'react'
import './utility-effects.css'
import { Repair } from './Repair'

export const skillRayColors = {
  'skill-rays-red': '#f74e50',
  'skill-rays-orange': '#ff964b',
  'skill-rays-yellow': '#ffd861',
  'skill-rays-green': '#70ef86',
  'skill-rays-blue': '#5bd7ff',
  'skill-rays-indigo': '#8589f7',
  'skill-rays-violet': '#cc89ff',
  'skill-rays-black': '#12121a',
  'skill-rays-white': '#fcfeff',
} as const
export type SkillRayEffect = keyof typeof skillRayColors
type UtilityStyle = SkillRayEffect | 'crystal-ball' | 'curse' | 'repair'

export function isSkillRayEffect(value: string | undefined): value is SkillRayEffect {
  return value !== undefined && Object.hasOwn(skillRayColors, value)
}

function CrystalBall() {
  const id = useId()
  return <g className="utility-crystal">
    <defs>
      <radialGradient id={id + '-glass'} cx=".38" cy=".29" r=".74">
        <stop stopColor="#f4fbff" stopOpacity=".93" />
        <stop offset=".22" stopColor="#6dcee9" stopOpacity=".55" />
        <stop offset=".51" stopColor="#4162aa" stopOpacity=".76" />
        <stop offset=".81" stopColor="#1f184c" stopOpacity=".96" />
        <stop offset=".95" stopColor="#79c9ff" />
        <stop offset="1" stopColor="#d2f3ff" />
      </radialGradient>
      <radialGradient id={id + '-cloud'}>
        <stop stopColor="#e9b9ff" stopOpacity=".92" />
        <stop offset="1" stopColor="#9687ff" stopOpacity="0" />
      </radialGradient>
      <clipPath id={id + '-sphere'}><circle cx="60" cy="55" r="32" /></clipPath>
    </defs>
    <ellipse className="utility-orbit" cx="60" cy="89" rx="40" ry="9" />
    <path d="M37 87q23 10 46 0l6 9q-29 12-58 0Z" fill="#152543" stroke="#90bfd2" />
    <path d="M38 95q22 9 44 0" fill="none" stroke="#d6e5f4" opacity=".8" />
    <circle cx="60" cy="55" r="32" fill={`url(#${id}-glass)`} stroke="#bce9fc" strokeWidth="1.15" />
    <g clipPath={`url(#${id}-sphere)`}>
      <ellipse cx="70" cy="61" rx="28" ry="21" fill={`url(#${id}-cloud)`} />
      <path d="M26 73c10-15 24-19 38-15s20-1 34-13c-12 17-28 25-43 21s-20 1-29 7Z" fill="#b5acff" opacity=".54" />
      <path d="M31 77c19-25 43 2 65-19" fill="none" stroke="#8fe9ff" strokeWidth="1.2" strokeOpacity=".7" />
      <path d="m60 50 2 5 5 2-5 2-2 5-2-5-5-2 5-2zM78 42l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="#fff3ff" />
      <path d="M37 47q3-13 17-17M36 53l1-2" stroke="#faffff" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity=".86" />
      <path d="M56 83q20-1 29-19" stroke="#a7eaff" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity=".65" />
    </g>
    <path d="m19 51 3 6 6 2-6 2-3 6-2-6-6-2 6-2zm76-18 2 4 4 1-4 1-2 4-1-4-4-1 4-1z" fill="#c6eaff" />
  </g>
}

function Curse() {
  return <>
    <path className="utility-curse-shadow" d="M60 14 95 39 95 82 60 105 24 82 24 39Z" />
    <g className="utility-curse-seal" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path className="utility-curse-rim" d="M80 17a47 47 0 0 1 27 53M98 85a47 47 0 0 1-57 20M24 96a47 47 0 0 1-11-55M23 27a47 47 0 0 1 42-14" />
      <path className="utility-curse-script" d="m28 47-8 6 9 4m15-29 4-8 4 9m26-4 5 8 8-2m10 33-9 5 1 7m-22 24-8-7-7 8m-23-9 6-5-5-8" />
      <path className="utility-curse-rim" d="M30 60c16-16 44-16 60 0-16 16-44 16-60 0Z" />
      <path className="utility-curse-pupil" d="M60 43c9 9 9 24 0 34-9-10-9-25 0-34Z" />
      <path className="utility-curse-script" d="M60 27v14m0 38v14m-12-58 5 8m14 36 6 9M76 33l-7 9m-17 36-8 9" />
    </g>
  </>
}

export function UtilityEffect({ effect, at, duration }: {
  effect: UtilityStyle
  at: { x: number; y: number; size: number }
  duration: number
}) {
  if (effect === 'repair') return <Repair at={at} duration={duration} />
  const rays = isSkillRayEffect(effect)
  return <svg viewBox="0 0 120 120" className="utility-vfx" data-effect={effect} aria-hidden="true"
    style={{ left: at.x, top: at.y, '--utility-size': at.size * (rays ? 1.8 : 1.55) + 'px',
      '--utility-life': duration + 'ms', '--skill-ray-color': rays ? skillRayColors[effect] : undefined } as CSSProperties}>
    {rays ? <g className="utility-skill-rays">
      {Array.from({ length: 7 }, (_, index) => <g key={index} transform={`rotate(${index * 360 / 7} 60 60)`}>
        <path className="utility-skill-ray-rim" d="M60 37V19" />
        <path className="utility-skill-ray-core" d="M60 37V19" />
      </g>)}
    </g> : effect === 'crystal-ball' ? <CrystalBall /> : <Curse />}
  </svg>
}
