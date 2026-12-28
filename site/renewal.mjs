import { readFileSync } from 'node:fs'

function escape(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

// The README is the source for both guides. Only render the markup used by this section.
function paragraph(text) {
  return '<p>' + escape(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s"()]+)\)/g, '<a href="$2">$1</a>') + '</p>'
}

export function renewal(cn) {
  const readme = readFileSync(cn ? '../README.md' : '../README.en.md', 'utf8')
  const heading = cn ? '开发者模式自动续期' : 'Automatic Developer Mode renewal'
  const body = readme.split('## ' + heading + '\n')[1].split('\n## ')[0].trim()
  const [intro, ...steps] = body.split('\n### ')
  const html = steps.map(step => {
    const [title, ...blocks] = step.trim().split(/\n\n+/)
    const content = blocks.map(block => {
      if (!block.startsWith('```')) return paragraph(block)
      const lines = block.split('\n')
      const language = lines[0].slice(3)
      const code = escape(lines.slice(1,-1).join('\n'))
      return `<div class="snippet"><div><span>${language}</span><button type="button" hidden>${cn?'复制':'Copy'}</button></div><pre tabindex="0"><code>${code}</code></pre></div>`
    }).join('\n')
    return `<details><summary>${escape(title)}</summary>${content}</details>`
  }).join('\n')
  if (steps.length !== 5) throw new Error('Check the renewal guide headings in the README')
  return `<section id="renew" class="wrap split">
    <div><h2>${heading}</h2>${paragraph(intro)}
      <a href="/renew.py" download>${cn?'下载续期脚本':'Download renewal script'} ↓</a>
    </div>
    <div class="instructions">${html}</div>
  </section>`
}
