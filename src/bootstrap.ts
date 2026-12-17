void import('./main').then(() => {
  window.dispatchEvent(new Event('tsod:startup-ready'))
}).catch(error => {
  console.error('Game startup failed', error)
  window.dispatchEvent(new CustomEvent('tsod:startup-failed', {
    detail: import.meta.env.DEV && import.meta.env.MODE !== 'online',
  }))
})
