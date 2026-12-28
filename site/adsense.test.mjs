// Run after building. Bun supplies HTMLRewriter, so no ad or network requests are needed.
import { test, expect } from 'bun:test'
import { readFileSync } from 'node:fs'
import worker from './adsense.mjs'

const config = {
  ADSENSE_ENABLED: 'true',
  ADSENSE_CLIENT: 'ca-pub-' + '1'.repeat(16),
  ADSENSE_SLOT: '2'.repeat(10)
}

function render(path, vars = {}, method = 'GET') {
  const request = new Request('https://site.test' + path, { method })
  return worker.fetch(request, {
    ...config, ...vars,
    ASSETS: {
      fetch() {
        const file = path === '/en/' ? 'en/index.html' : 'index.html'
        return new Response(method === 'HEAD' ? null : readFileSync(new URL('./public/' + file, import.meta.url)), {
          headers: { 'content-type': 'text/html', 'content-security-policy': "default-src 'self'", etag: '"static"' }
        })
      }
    }
  })
}

test('disabled, unconfigured, invalid or non-page requests preserve static CSP and never load AdSense', async () => {
  for (const [path, vars] of [['/', { ADSENSE_ENABLED: 'false' }], ['/', { ADSENSE_CLIENT: '' }],
    ['/en/', { ADSENSE_SLOT: 'bad' }], ['/renew.py', {}]]) {
    const response = await render(path, vars)
    expect(response.headers.get('content-security-policy')).toBe("default-src 'self'")
    expect(await response.text()).not.toContain('adsbygoogle')
  }
})

test('one localized banner per page with fresh nonces and privacy information', async () => {
  const nonces = new Set()
  for (const path of ['/', '/en/', '/']) {
    const response = await render(path)
    const html = await response.text()
    const nonce = response.headers.get('content-security-policy').match(/'nonce-([^']+)'/)[1]
    nonces.add(nonce)
    expect(response.headers.has('etag')).toBe(false)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(html.match(/data-ad-slot=/g)).toHaveLength(1)
    expect(html.match(/adsbygoogle\.js/g)).toHaveLength(1)
    expect(html).toContain(path === '/' ? '网站隐私与广告' : 'Website privacy and advertising')
    expect(html.indexOf('id="renew"')).toBeLessThan(html.indexOf('data-ad-slot='))
    expect(html.indexOf('data-ad-slot=')).toBeLessThan(html.indexOf('id="faq"'))
    for (const tag of html.match(/<script[^>]*>/g)) expect(tag).toContain('nonce="' + nonce + '"')
  }
  expect(nonces.size).toBe(3)
  expect((await render('/', {}, 'HEAD')).body).toBeNull()
})
