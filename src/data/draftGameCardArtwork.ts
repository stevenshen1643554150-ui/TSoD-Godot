export const draftGameCardFiles = import.meta.glob<string>(
  '../../美术/卡绘/{武林大会,阿瓦隆}/卡牌/**/*.{png,jpg,jpeg,webp,avif,PNG,JPG,JPEG,WEBP,AVIF}',
  { eager: true, query: '?url', import: 'default' },
)
