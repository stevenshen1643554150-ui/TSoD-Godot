/** Shared silhouette for the title seal, loading screen and match result. */
export function Spark() {
  return <svg className="dimension-spark" viewBox="0 0 100 100" fill="none" aria-hidden="true" focusable="false">
    <g fill="currentColor">
      <path d="M50 1 97 48 78 39 50 11 22 39 3 48Z M50 99 3 52 22 61 50 89 78 61 97 52Z"/>
      <path opacity=".58" d="M50 15 85 50 60 41ZM50 85 15 50 40 59Z"/>
      <path d="M50 22 56 44 79 50 56 56 50 78 44 56 21 50 44 44Z"/>
    </g>
    <path d="M50 42 57 50 50 58 43 50Z" fill="var(--bar-base)"/>
    <path d="M50 46 53 50 50 54 47 50Z" fill="currentColor"/>
  </svg>
}
