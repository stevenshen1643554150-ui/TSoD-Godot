const beijing = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

export function releaseVersion(time = new Date()) {
  const parts = Object.fromEntries(beijing.formatToParts(time).map(({ type, value }) => [type, value]))
  return parts.year + parts.month + parts.day + parts.hour + parts.minute + parts.second
}
