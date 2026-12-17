import path from 'node:path'
import { stat } from 'node:fs/promises'
import sharp from 'sharp'

const previewWidths = [256, 512, 768]
const artDirectory = '美术/卡绘/'
const isArtwork = file => file.startsWith(artDirectory) && /\.(avif|jpe?g|png|webp)$/i.test(file)
const thumbnail = (input, width) => sharp(input).autoOrient().resize(width, width, {
  fit: 'inside', withoutEnlargement: true,
}).webp({ quality: width === 768 ? 90 : width === 512 ? 88 : 86 }).toBuffer()

const previewSizes = files => files.some(file => file.includes('/随从/') ||
  (file.startsWith(`${artDirectory}十二星座/`) && !file.includes('/卡牌/'))) ? previewWidths : [256, 512]

export function artworkPreviews() {
  return {
    name: 'artwork-previews',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        if (request.method !== 'GET' && request.method !== 'HEAD') return next()
        const url = new URL(request.url, 'http://localhost')
        const width = Number(url.searchParams.get('art-preview'))
        if (!previewWidths.includes(width)) return next()
        try {
          const file = decodeURIComponent(url.pathname.slice(1))
          if (!isArtwork(file) || path.posix.normalize(file) !== file || file.includes('\\')) return next()
          const source = path.resolve(server.config.root, file)
          const info = await stat(source)
          if (!info.isFile()) return next()
          const etag = `W/"${info.size}-${info.mtimeMs}-${width}"`
          response.setHeader('ETag', etag)
          response.setHeader('Cache-Control', 'no-cache')
          if (request.headers['if-none-match'] === etag) {
            response.statusCode = 304
            return response.end()
          }
          const image = await thumbnail(source, width)
          response.setHeader('Content-Type', 'image/webp')
          response.end(request.method === 'HEAD' ? undefined : image)
        } catch { next() }
      })
    },
    async generateBundle(_options, bundle) {
      const inputs = Object.values(bundle).flatMap(asset => {
        if (asset.type !== 'asset') return []
        const files = asset.originalFileNames.map(name => name.replaceAll('\\', '/')).filter(isArtwork)
        return files.length ? [{ asset, sizes: previewSizes(files) }] : []
      })
      for (let index = 0; index < inputs.length; index += 2) {
        await Promise.all(inputs.slice(index, index + 2).flatMap(({ asset, sizes }) => sizes.map(async width => {
          try {
            this.emitFile({ type: 'asset', fileName: `${asset.fileName}.preview-${width}.webp`,
              source: await thumbnail(asset.source, width) })
          } catch {
            this.warn(`Could not create ${width}px preview for ${asset.fileName}. The original remains available.`)
          }
        })))
      }
    },
  }
}
