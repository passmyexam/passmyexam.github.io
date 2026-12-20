// Keep the workspace and its account API on the same origin. The Pages
// document handles navigation only. File contents and sessions stay in the app.
const link = document.getElementById('workspace')
const app = new URL(link.href)
if (['#login', '#register', '#cloud'].includes(location.hash)) app.hash = location.hash
link.href = app.href

const frame = document.createElement('iframe')
frame.title = 'AI4Examination 复习工作台'
frame.referrerPolicy = 'no-referrer'
frame.hidden = true

// Browsers also fire iframe load for a network error. Check a small public
// asset in parallel and decide once, before the user can start a study session.
const icon = new Image()
icon.referrerPolicy = 'no-referrer'
const loaded = element => new Promise((resolve, reject) => {
  element.onload = resolve
  element.onerror = reject
})
const timeout = new Promise((_, reject) => setTimeout(reject, 12000))
Promise.race([Promise.all([loaded(frame), loaded(icon)]), timeout]).then(() => {
  document.querySelector('main').hidden = true
  frame.hidden = false
}, () => location.replace('./local/'))

icon.src = new URL('mark.svg', app).href
frame.src = app.href
document.body.append(frame)
