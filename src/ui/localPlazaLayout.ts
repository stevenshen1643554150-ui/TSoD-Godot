import { defaultPlazaLayout, validPlazaLayout, type PlazaLayout } from '../data/plazaLayout'
import { requestOnlinePublisher } from './requestOnlinePublisher'

// Starting the local room service commits its table list. Never start it
// with placeholder tables while an existing draft may still be loading.
export async function loadLocalPlazaLayout(isClosed: () => boolean) {
  for (const timeoutMs of [5000, 15000]) {
    if (isClosed()) return
    try {
      const { layout } = await requestOnlinePublisher<{ layout?: PlazaLayout }>({ command: 'plaza-draft' }, { timeoutMs })
      if (layout === undefined) return defaultPlazaLayout
      if (validPlazaLayout(layout)) return layout
    } catch {
      // Retry once for slow local startup or a dropped response.
    }
  }
  throw new Error('plaza-draft unavailable')
}
