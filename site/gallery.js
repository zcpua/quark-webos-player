const dialog = document.querySelector('dialog')
const images = [...dialog.querySelectorAll('img')]
let current = 0

function show(index) {
  current = (index + images.length) % images.length
  const slide = images[current]
  if (!slide.src) slide.src = slide.dataset.src
  images.forEach(image => { image.hidden = image !== slide })
  dialog.querySelector('strong').textContent = slide.alt
  dialog.querySelector('output').textContent = (current + 1) + ' / ' + images.length
}

if (dialog.showModal) {
  document.querySelectorAll('[data-preview]').forEach(link => {
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      show(Number(link.dataset.preview))
      dialog.showModal()
    })
  })
  const [prev, next] = dialog.querySelectorAll('.controls button')
  prev.onclick = () => show(current - 1)
  next.onclick = () => show(current + 1)
  dialog.onkeydown = event => {
    if (event.key === 'ArrowLeft') prev.click()
    if (event.key === 'ArrowRight') next.click()
  }
  dialog.onclick = event => {
    if (event.target === dialog) dialog.close()
  }
}

if (navigator.clipboard) {
  const cn = document.documentElement.lang.startsWith('zh')
  document.querySelectorAll('.snippet button').forEach(button => {
    button.hidden = false
    const label = button.textContent
    const code = button.closest('.snippet').querySelector('code')
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(code.textContent)
        button.textContent = cn ? '已复制' : 'Copied'
      } catch {
        const range = document.createRange()
        range.selectNodeContents(code)
        const selection = window.getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
        button.textContent = cn ? '请手动复制' : 'Copy manually'
      }
      setTimeout(() => { button.textContent = label }, 2000)
    }
  })
}
