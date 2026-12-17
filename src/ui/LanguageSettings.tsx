import { setLanguage, useLanguage } from './language'

export function LanguageSettings({ login = false }: { login?: boolean }) {
  const language = useLanguage()
  return <section className={login ? 'login-language' : 'lobby-panel settings-panel'}>
    <label>{language === 'en' ? 'Language' : '语言'}
      <select value={language} onChange={event => setLanguage(event.currentTarget.value === 'en' ? 'en' : 'zh-CN')}>
        <option value="zh-CN" lang="zh-CN">简体中文</option>
        <option value="en" lang="en">English</option>
      </select>
    </label>
  </section>
}
