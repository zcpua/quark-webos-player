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
