import { useId } from 'react'

export function SummoningSeal({ ticket = false }: { ticket?: boolean }) {
  const id = useId()
  const gold = 'url(#' + id + ')'
  const shard = 'url(#' + id + '-gem)'
  return <svg viewBox="0 0 120 120" className="summoning-seal" aria-hidden="true" fill="none">
    <defs>
      <linearGradient id={id} x2=".28" y2="1">
        <stop stopColor="#ffe7a7"/><stop offset=".23" stopColor="#bd854c"/>
        <stop offset=".48" stopColor="#fff6ca"/><stop offset=".75" stopColor="#e9b766"/>
        <stop offset="1" stopColor="#ac6633"/>
      </linearGradient>
      <linearGradient id={id+'-gem'} x2=".55" y2="1">
        <stop stopColor="#ffffff"/><stop offset=".4" stopColor="#9bfeff"/>
        <stop offset="1" stopColor="#4790ff"/>
      </linearGradient>
    </defs>
    {ticket ? <g transform="rotate(-21 60 60)">
      <path fill="#143558" stroke={gold} strokeWidth="5" d="M7 25H113V49a11 11 0 0 0 0 22V95H7V71a11 11 0 0 0 0-22Z"/>
      <path stroke={gold} strokeWidth="3" strokeDasharray="6 4" d="M83 25V95"/>
      <path fill={gold} d="M45 31L53 52 75 60 53 68 45 89 37 68 15 60 37 52Z"/>
      <path fill={shard} d="M45 44L55 60 45 76 35 60Z"/>
    </g> : <>
      {[0,90,180,270].map(a=><g key={a} transform={'rotate('+a+' 60 60)'}>
        <path stroke={gold} strokeWidth="1.5" d="M32 29L60 1 88 29M32 34L60 6 88 34"/>
        <path fill={gold} d="M60 4L65 14 60 21 55 14Z"/>
        <path fill={shard} d="M60 9L62 14 60 17 58 14Z"/>
        <path stroke={gold} d="M33 32Q60 8 87 32L74 43M46 43L36 33"/>
      </g>)}
      <g className="seal-wheel" stroke={gold}>
        <circle cx="60" cy="60" r="36" strokeDasharray="1 3.712" strokeWidth="4"/>
        <circle cx="60" cy="60" r="31"/>
        <path d="M60 29L87 75H33ZM60 91L33 45H87Z"/>
      </g>
      <path fill="#071328" stroke={gold} strokeWidth="2" d="M60 22L71 49 98 60 71 71 60 98 49 71 22 60 49 49Z"/>
      <path fill={shard} d="M60 30L68 52 90 60 68 68 60 90 52 68 30 60 52 52Z"/>
      <path fill="#fff" d="M60 30V60L52 52ZM90 60H60L68 52ZM60 90V60L68 68ZM30 60H60L52 68Z"/>
    </>}
  </svg>
}
