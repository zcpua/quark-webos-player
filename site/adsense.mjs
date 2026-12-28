// Optional deployment only. Default builds serve the static files unchanged.
function privacy(cn) {
  const title = cn ? '网站隐私与广告' : 'Website privacy and advertising'
  const text = cn
    ? '本站通过 Cloudflare 提供网页，使用 Google AdSense 展示广告。Google 及其广告合作伙伴可能通过 Cookie、设备标识符和 IP 地址投放及衡量广告，并根据你在本站和其他网站的活动提供个性化广告，具体取决于你的选择和适用地区。电视登录令牌和续期脚本保存在本机的令牌不会提交给本站。'
    : 'Cloudflare delivers this website. We use Google AdSense to show ads. Google and its advertising partners may use cookies, device identifiers and IP addresses to deliver and measure ads. Depending on your choices and region, they may personalize ads based on visits to this and other websites. This site does not receive sign-in tokens from the TV or tokens saved by the local renewal script.'
  return `<details id="privacy"><summary>${title}</summary><p>${text}</p>
    <p><a href="https://policies.google.com/technologies/partner-sites">${cn?'Google 如何使用数据':'How Google uses data'}</a> ·
    <a href="https://myadcenter.google.com/">${cn?'管理个性化广告':'Manage ad personalization'}</a> ·
    <a href="https://optout.aboutads.info/">${cn?'其他广告商的退出选项':'Other ad opt-outs'}</a></p></details>`
}

function banner(cn, client, slot, nonce) {
  const label = cn ? '广告' : 'Advertisements'
  return `<aside class="wrap sponsor" aria-label="${label}">
    <span>${label}</span>
    <ins class="adsbygoogle" style="display:block" data-ad-client="${client}"
      data-ad-slot="${slot}" data-ad-format="horizontal" data-full-width-responsive="false"></ins>
    <script nonce="${nonce}">(window.adsbygoogle = window.adsbygoogle || []).push({});</script>
  </aside>`
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname
    const { ADSENSE_ENABLED, ADSENSE_CLIENT: client, ADSENSE_SLOT: slot } = env
    if (ADSENSE_ENABLED !== 'true' || !/^ca-pub-\d{16}$/.test(client) || !/^\d{10}$/.test(slot)
      || !['/', '/en/'].includes(path) || !['GET', 'HEAD'].includes(request.method)) {
      return env.ASSETS.fetch(request)
    }

    // A cached page must not reuse the nonce from a different response.
    const asset = new Request(request)
    for (const header of ['If-None-Match','If-Modified-Since','Range']) asset.headers.delete(header)
    const page = await env.ASSETS.fetch(asset)
    if (page.status !== 200 || !page.headers.get('content-type')?.startsWith('text/html')) return page

    const cn = path === '/'
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))
    const response = new Response(page.body, page)
    response.headers.delete('ETag')
    response.headers.delete('Content-Length')
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('Content-Security-Policy',
      `script-src 'nonce-${nonce}' 'strict-dynamic'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`)
    if (request.method === 'HEAD') return response

    const google = `<script nonce="${nonce}" async crossorigin="anonymous" src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}"></script>`
    return new HTMLRewriter()
      .on('script', { element(el) { el.setAttribute('nonce', nonce) } })
      .on('head', { element(el) { el.append(google, { html: true }) } })
      .on('#faq', { element(el) { el.before(banner(cn, client, slot, nonce), { html: true }) } })
      .on('footer', { element(el) { el.after(privacy(cn), { html: true }) } })
      .transform(response)
  }
}
