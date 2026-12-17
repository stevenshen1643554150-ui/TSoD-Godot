export type ForecastMilestones = { underdog?: true; favorite?: true }

export function noteForecast(milestones: ForecastMilestones, chance: number) {
  if (chance < 20) milestones.underdog = true
  if (chance > 80) milestones.favorite = true
}
