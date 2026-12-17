import { describe, expect, it } from 'vitest'
import { compareSkinNames, loadSkinClassifications, matchesSkinGender, saveSkinClassifications, skinClassification } from './playerSkinClassification'

describe('player skin registration classifications', () => {
  it('includes a male and female duo in both groups and keeps nonhuman artwork separate', () => {
    const { gender } = skinClassification('暮雨朝云', {})
    expect(gender).toBe('mixed')
    expect(matchesSkinGender(gender, 'male')).toBe(true)
    expect(matchesSkinGender(gender, 'female')).toBe(true)
    expect(matchesSkinGender(gender, 'mixed')).toBe(true)
    expect(matchesSkinGender(gender, 'nonHuman')).toBe(false)
    expect(matchesSkinGender('nonHuman', 'nonHuman')).toBe(true)
    expect(matchesSkinGender('nonHuman', 'male')).toBe(false)
  })

  it('sorts Chinese display names by pinyin', () => {
    expect(['暮雨朝云', '史蒂文', '爱莎', '丹尼尔'].sort(compareSkinNames))
      .toEqual(['爱莎', '丹尼尔', '暮雨朝云', '史蒂文'])
  })

  it('preserves artwork edits across reloads and ignores invalid stored scores', () => {
    let contents = JSON.stringify({ 史蒂文: { gender: 'male', sexiness: 12 }, 卡车: { gender: 'nonHuman', sexiness: 1 } })
    const storage = {
      getItem: () => contents,
      setItem: (_key: string, value: string) => { contents = value },
    }
    saveSkinClassifications(storage, {
      暮雨朝云: { gender: 'mixed', sexiness: 10, englishName: '  Evening Rain & Morning Clouds  ' },
      以俊: { gender: 'male', sexiness: 3 },
    })
    const saved = loadSkinClassifications(storage)
    expect(skinClassification('史蒂文', saved)).toEqual({ gender: 'male', sexiness: 2, englishName: 'Steven' })
    expect(skinClassification('卡车', saved)).toEqual({ gender: 'nonHuman', sexiness: 1 })
    expect(skinClassification('暮雨朝云', saved)).toEqual({
      gender: 'mixed', sexiness: 10, englishName: 'Evening Rain & Morning Clouds',
    })
    expect(skinClassification('以俊', saved)).toEqual({ gender: 'male', sexiness: 3, englishName: 'Yi-jun' })
    saveSkinClassifications(storage, { 暮雨朝云: { gender: 'mixed', sexiness: 10, englishName: '' } })
    expect(skinClassification('暮雨朝云', loadSkinClassifications(storage))).toEqual({ gender: 'mixed', sexiness: 10, englishName: '' })
  })

  it('uses the supplied names for exact filenames and leaves unmatched artwork blank', () => {
    expect(skinClassification('暮雨朝云', {}).englishName).toBe('Evening Rain, Morning Clouds')
    expect(skinClassification('军官芙提雅', {}).englishName).toBe('Officer Future')
    expect(skinClassification('雫', {}).englishName).toBe('Shizuku')
    expect(skinClassification('既明', {}).englishName).toBe('Jiming')
    expect(skinClassification('湊', {}).englishName).toBe('Minato')
    expect(skinClassification('未登记原画', {}).englishName).toBeUndefined()
  })
})
