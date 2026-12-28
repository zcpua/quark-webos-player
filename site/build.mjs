import { renewal } from './renewal.mjs'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { zh, en } from './content.mjs'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const { version } = JSON.parse(readFileSync('../package.json', 'utf8'))
const base = 'https://webos-player.calvino.top'
const repo = 'https://github.com/zcpua/quark-webos-player'
const release = repo + '/releases/tag/v' + version
const download = repo + '/releases/download/v' + version + '/com.quarktv.player_' + version + '_all.ipk'
const slides = ['home', 'menu', 'subtitles', 'quality', 'drive']
const icons = {
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  preview: '<rect x="2" y="4" width="20" height="16" rx="3"/><path fill="currentColor" stroke="none" d="M10 8v8l6-4z"/>',
  arrow: '<path d="M5 19 19 5M6 5h13v13"/>',
  tv: '<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8"/>',
  resume: '<path d="M2 5v6h6M2.4 11A9.5 9.5 0 1 1 4 17"/><path d="M12 7v5l3 2"/>',
  subs: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M6 12h5m3 0h4M6 16h2m3 0h7"/>',
  quality: '<rect x="1" y="4" width="22" height="16" rx="3"/><path d="M5 9v4h5m-1-4v7m5-7v7m4-7-4 4 4 3"/>',
  remote: '<rect x="6" y="1" width="12" height="22" rx="4"/><circle cx="12" cy="8" r="3"/><path d="M10 15h.1m3.9 0h.1M10 18h.1m3.9 0h.1"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  back: '<path d="m15 5-7 7 7 7"/>', next: '<path d="m9 5 7 7-7 7"/>'
}
function icon(name) {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`
}

function page(t, other) {
  const cn = t === zh
  const url = base + t.path
  const guide = repo + (cn ? '#开启开发者模式' : '/blob/main/README.en.md#enable-developer-mode')
  const schema = {
    '@context': 'https://schema.org', '@type': 'SoftwareApplication',
    name: 'webOS Player', alternateName: 'Calvino.top', url, description: t.description, operatingSystem: 'LG webOS TV',
    applicationCategory: 'MultimediaApplication', softwareVersion: version, downloadUrl: download,
    screenshot: base + '/player.jpg', inLanguage: ['zh-Hans', 'en'],
    license: repo + '/blob/main/LICENSE', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
  }
  return `<!doctype html>
<html lang="${t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${t.title.replaceAll('&', '&amp;')}</title>
<meta name="description" content="${t.description}">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="zh-Hans" href="${base}/">
<link rel="alternate" hreflang="en" href="${base}/en/">
<link rel="alternate" hreflang="x-default" href="${base}/">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${t.title.replaceAll('&', '&amp;')}">
<meta property="og:description" content="${t.description}">
<meta property="og:locale" content="${t.locale}">
<meta property="og:locale:alternate" content="${other.locale}">
<meta property="og:image" content="${base}/player.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/mark.svg">
<link rel="preload" as="image" href="/ridge.jpg">
<link rel="stylesheet" href="/site.css">
<script type="application/ld+json">${JSON.stringify(schema)}</script>
<script defer src="/gallery.js"></script>
</head>
<body>
<header>
  <div class="wrap bar">
    <a class="brand" href="${t.path}"><img src="/mark.svg" alt="" width="34" height="34">webOS Player</a>
    <nav>${t.nav.map((item,i)=>`<a href="#${['features','install','renew','faq'][i]}">${item}</a>`).join('')}</nav>
    <div class="links">
      <a href="${other.path}" lang="${other.lang}" hreflang="${other.lang}">${icon('globe')}${cn?'English':'简体中文'}</a>
      <a href="${repo}">GitHub ${icon('arrow')}</a>
    </div>
  </div>
</header>
<main>
  <section class="hero">
    <div class="wrap stage">
      <div class="copy">
        <div class="platform">${icon('tv')} LG webOS TV <a href="${release}">v${version}</a></div>
        <h1>${t.heading[0]}<br>${t.heading[1]}<span>.</span></h1>
        <p>${t.intro}</p>
        <div class="actions">
          <a class="btn primary" href="${download}">${icon('download')}${t.download}</a>
          <a class="btn" href="/home.jpg" data-preview="0" aria-haspopup="dialog">${icon('preview')}${t.preview}</a>
        </div>
      </div>
      <div class="subtitles" aria-hidden="true">越过山脊，是一片云海。<small>Beyond the ridge lies a sea of clouds.</small></div>
    </div>
    <div class="progress" aria-hidden="true"></div>
  </section>
  <section class="wrap features" id="features" aria-label="${t.nav[0]}">
    ${t.features.map(([title, desc],i)=>{
      const index = [0,2,3,1][i]
      return `<a href="/${slides[index]}.jpg" data-preview="${index}" aria-haspopup="dialog">
        ${icon(['resume','subs','quality','remote'][i])}
        <h2>${title}${icon('arrow')}</h2><p>${desc}</p>
      </a>`
    }).join('\n    ')}
  </section>
  <section class="wrap split" id="install">
    <div><h2>${t.nav[1]}</h2><p>${t.requirements}</p>
      <a href="${guide}">${t.guide} ${icon('arrow')}</a>
    </div>
    <ol>${t.steps.map(([title,desc])=>`<li><h3>${title}</h3><p>${desc}</p></li>`).join('\n')}</ol>
  </section>
  ${renewal(cn)}
  <section class="wrap split" id="faq">
    <h2>${t.nav[3]}</h2>
    <div>${t.faq.map(([q,a])=>`<details><summary>${q}</summary><p>${a}</p></details>`).join('\n')}</div>
  </section>
</main>
<footer class="wrap">
  <div><b>webOS Player</b> · <a href="${repo}/blob/main/LICENSE">MIT</a> · <a href="${repo}/issues">${t.issues}</a><p>${t.notice}</p></div>
  <div>${t.thanks} <a href="https://github.com/OpenListTeam/OpenList">OpenList</a> &amp; <a href="https://github.com/pengstem/NetdiskGo">NetdiskGo</a></div>
</footer>
<dialog aria-label="${t.preview}">
  <form method="dialog"><strong aria-live="polite"></strong><button aria-label="${t.close}">${icon('close')}</button></form>
  <div class="frame">${slides.map((id,i)=>`<img hidden data-src="/${id}.jpg" alt="${t.slides[i]}" width="1920" height="1080">`).join('')}</div>
  <div class="controls">
    <button aria-label="${cn?'上一张':'Previous'}">${icon('back')}</button>
    <output></output>
    <button aria-label="${cn?'下一张':'Next'}">${icon('next')}</button>
  </div>
</dialog>
</body>
</html>\n`
}

rmSync('public', { recursive: true, force: true })
mkdirSync('public/en', { recursive: true })
for (const file of ['site.css','gallery.js','mark.svg','_headers','robots.txt']) copyFileSync(file,'public/'+file)
for (const id of [...slides, 'player']) copyFileSync('../preview/'+id+'.jpg','public/'+id+'.jpg')
copyFileSync('../tools/renew.py','public/renew.py')
copyFileSync('../web/ridge.jpg','public/ridge.jpg')
copyFileSync('robots.txt','public/crawler-policy.txt')
writeFileSync('public/index.html', page(zh,en))
writeFileSync('public/en/index.html', page(en,zh))
writeFileSync('public/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${base}/</loc></url>
  <url><loc>${base}/en/</loc></url>
</urlset>\n`)
