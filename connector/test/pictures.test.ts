// Pictures in docs: what the connector stores, where the text points, and what it turns away.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { after, describe, it, mock } from 'node:test'
import { DatabaseSays, callTool, configure, startSupabase } from './helpers.js'

const supabase = await startSupabase()
configure(supabase)
const { default: connector } = await import('../api/mcp.js')
const { PROBLEMS } = await import('../src/words.js')
const { web, safeSvg, kindOf, isPublicAddress, publicLookup } = await import('../src/pictures.js')

const PROJECT = randomUUID()
const DOC = randomUUID()
const sha = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex')

const SVG =
  '<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="#2f5d46"/><circle cx="5" cy="5" r="2" fill="url(#g)"/></svg>'
const STORED_SVG = SVG.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
const PNG = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  Buffer.from('a tiny picture')
])
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.from('from the web')])

// What Whyspace has stored, as the database's reserve function sees it.
const stored = new Set<string>()
supabase.answer('connector_hello', () => ({ tool: 'Claude', name: 'Keller', email_owed: false }))
supabase.answer('connector_touch_project', () => null)
supabase.answer('connector_reserve_pictures', (args) => {
  const pictures = args.p_pictures as { sha: string; type: string; bytes: number }[]
  if (args.p_project_id !== PROJECT)
    throw new DatabaseSays(403, '42501', "That project isn't one of yours.")
  const ext = {
    'image/png': 'png',
    'image/svg+xml': 'svg',
    'image/gif': 'gif',
    'image/jpeg': 'jpg'
  } as const
  return {
    pictures: pictures.map((p) => {
      const path = `${PROJECT}/${p.sha}.${ext[p.type as keyof typeof ext]}`
      const was = stored.has(path)
      stored.add(path)
      return { sha: p.sha, path, stored: was }
    })
  }
})
const doc = (more: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: DOC,
  kind: 'doc',
  name: 'Case study deck',
  project_id: PROJECT,
  version: 1,
  ...more
})
supabase.answer('connector_save_artifact', (args) => ({
  saved: 'new',
  artifact: doc({ text: args.p_text })
}))
supabase.answer('connector_artifact', () => doc())
supabase.answer('connector_update_artifact', (args) => ({
  saved: 'updated',
  artifact: doc({ version: 2, text: args.p_text })
}))

after(() => supabase.close())

describe('pictures in docs', () => {
  it('stores an SVG and a PNG sent by name, and points the text at the stored copies', async () => {
    const token = supabase.token()
    const saved = await callTool(connector, token, 'save_artifact', {
      project_id: PROJECT,
      name: 'Case study deck',
      text: '# Deck\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n![The map](map.svg)\n\nAnd ![a shot](<shot.png> "Home")\n\n[Survey](https://stackoverflow.blog/)',
      pictures: [
        { name: 'map.svg', svg: SVG },
        { name: 'shot.png', base64: PNG.toString('base64') }
      ]
    })
    assert.equal(saved.failed, false, saved.text)
    const text = supabase.callsTo('connector_save_artifact', token)[0].args.p_text as string
    assert.equal(
      text,
      `# Deck\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n![The map](pictures/${PROJECT}/${sha(STORED_SVG)}.svg)\n\nAnd ![a shot](pictures/${PROJECT}/${sha(PNG)}.png "Home")\n\n[Survey](https://stackoverflow.blog/)`
    )
    assert.equal(saved.value.pictures, 2)
    const ups = supabase.uploads.filter((u) => u.token === token)
    assert.deepEqual(
      ups.map((u) => [u.path, u.type]).sort(),
      [
        [`${PROJECT}/${sha(PNG)}.png`, 'image/png'],
        [`${PROJECT}/${sha(STORED_SVG)}.svg`, 'image/svg+xml']
      ].sort()
    )
    assert.equal(ups.find((u) => u.type === 'image/svg+xml')?.bytes.toString(), STORED_SVG)
    assert.equal(ups[0].apikey, 'sb_publishable_test')
  })

  it('keeps pictures already stored as they are, and stores the same picture once', async () => {
    const token = supabase.token()
    const before = supabase.uploads.length
    const text = `![The map](pictures/${PROJECT}/${sha(STORED_SVG)}.svg)\n\n![Again](again.svg)`
    const updated = await callTool(connector, token, 'update_artifact', {
      artifact_id: DOC,
      text,
      based_on: 1,
      pictures: [{ name: 'again.svg', svg: SVG }]
    })
    assert.equal(updated.failed, false, updated.text)
    assert.equal(
      supabase.callsTo('connector_update_artifact', token)[0].args.p_text,
      `![The map](pictures/${PROJECT}/${sha(STORED_SVG)}.svg)\n\n![Again](pictures/${PROJECT}/${sha(STORED_SVG)}.svg)`
    )
    assert.equal(supabase.uploads.length, before, 'nothing new to upload')

    // A text with only stored pictures doesn't look the doc up or reserve anything.
    const plain = supabase.token()
    await callTool(connector, plain, 'update_artifact', {
      artifact_id: DOC,
      text,
      based_on: 1
    }).catch(() => null)
    assert.equal(supabase.callsTo('connector_reserve_pictures', plain).length, 0)
  })

  it('copies a picture on the web into Whyspace, and leaves one it cannot reach as a link', async () => {
    const token = supabase.token()
    const fetched: string[] = []
    const stub = mock.method(web, 'fetch', async (url: string) => {
      fetched.push(url)
      if (url === 'https://example.com/old.gif')
        return new Response(null, { status: 301, headers: { location: '/chart.gif' } })
      if (url === 'https://example.com/chart.gif')
        return new Response(new Uint8Array(GIF), { status: 200 })
      return new Response('nope', { status: 404 })
    })
    try {
      const saved = await callTool(connector, token, 'save_artifact', {
        project_id: PROJECT,
        name: 'Web pictures',
        text: '![Chart](https://example.com/old.gif) ![Gone](https://example.com/gone.png) ![Local](https://127.0.0.1/x.png)'
      })
      assert.equal(saved.failed, false, saved.text)
      assert.equal(
        supabase.callsTo('connector_save_artifact', token)[0].args.p_text,
        `![Chart](pictures/${PROJECT}/${sha(GIF)}.gif) ![Gone](https://example.com/gone.png) ![Local](https://127.0.0.1/x.png)`
      )
      assert.ok(!fetched.some((u) => u.includes('127.0.0.1')), 'never reaches a private address')
      assert.match(saved.value.next.at(-1), /couldn't copy these pictures from the web/)
    } finally {
      stub.mock.restore()
    }
  })

  it('takes a picture written into the text as a data link', async () => {
    const token = supabase.token()
    const saved = await callTool(connector, token, 'save_artifact', {
      project_id: PROJECT,
      name: 'Inline',
      text: `![Dot](data:image/png;base64,${PNG.toString('base64')})`
    })
    assert.equal(saved.failed, false, saved.text)
    assert.equal(
      supabase.callsTo('connector_save_artifact', token)[0].args.p_text,
      `![Dot](pictures/${PROJECT}/${sha(PNG)}.png)`
    )
  })

  it('turns away what it cannot keep, and saves nothing', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ text: '![x](map.svg)' }, PROBLEMS.pictureMissing('map.svg')],
      [
        { text: 'No picture here.', pictures: [{ name: 'map.svg', svg: SVG }] },
        PROBLEMS.pictureNotInText('map.svg')
      ],
      [
        {
          text: '![x](a.svg)',
          pictures: [
            { name: 'a.svg', svg: SVG },
            { name: 'a.svg', svg: SVG }
          ]
        },
        PROBLEMS.pictureTwice('a.svg')
      ],
      [
        { text: '![x](a.svg)', pictures: [{ name: 'a.svg', svg: SVG, base64: 'AAAA' }] },
        PROBLEMS.pictureSvgOrBase64('a.svg')
      ],
      [
        { text: '![x](a.svg)', pictures: [{ name: 'a.svg', svg: '<svg onload="x()"></svg>' }] },
        PROBLEMS.pictureSvg('a.svg')
      ],
      [
        {
          text: '![x](a.png)',
          pictures: [{ name: 'a.png', base64: Buffer.from('%PDF-1.4').toString('base64') }]
        },
        PROBLEMS.pictureKind('a.png')
      ]
    ]
    for (const [more, problem] of cases) {
      const token = supabase.token()
      const said = await callTool(connector, token, 'save_artifact', {
        project_id: PROJECT,
        name: 'Nope',
        ...more
      })
      assert.equal(said.failed, true, JSON.stringify(more))
      assert.equal(said.text, problem)
      assert.equal(supabase.callsTo('connector_save_artifact', token).length, 0)
    }
  })

  it('stops when the database says the project is not theirs', async () => {
    const token = supabase.token()
    const said = await callTool(connector, token, 'save_artifact', {
      project_id: randomUUID(),
      name: 'Elsewhere',
      text: '![x](a.svg)',
      pictures: [{ name: 'a.svg', svg: SVG }]
    })
    assert.equal(said.failed, true)
    assert.equal(said.text, "That project isn't one of yours.")
    assert.equal(supabase.callsTo('connector_save_artifact', token).length, 0)
  })
})

describe('what counts as a picture Whyspace keeps', () => {
  it('knows pictures by their first bytes', () => {
    assert.equal(kindOf(PNG), 'image/png')
    assert.equal(kindOf(GIF), 'image/gif')
    assert.equal(kindOf(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
    assert.equal(kindOf(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')), 'image/webp')
    assert.equal(
      kindOf(Buffer.from('<?xml version="1.0"?>\n<svg viewBox="0 0 1 1"></svg>')),
      'image/svg+xml'
    )
    assert.equal(kindOf(Buffer.from('<html><svg></svg></html>')), null)
  })

  it('keeps plain SVG drawings and turns away anything that runs or reaches elsewhere', () => {
    assert.equal(safeSvg(SVG), STORED_SVG)
    for (const bad of [
      '<svg><script>alert(1)</script></svg>',
      '<svg><a href="https://evil.example">x</a></svg>',
      '<svg><image xlink:href="https://evil.example/x.png"/></svg>',
      '<svg><rect style="fill:url(https://evil.example/x)"/></svg>',
      '<svg><foreignObject><div/></foreignObject></svg>',
      '<svg><rect ONCLICK="x()"/></svg>',
      '<!DOCTYPE svg [<!ENTITY x "y">]><svg></svg>',
      '<svg viewBox="0 0 1 1">'
    ])
      assert.equal(safeSvg(bad), null, bad)
    assert.ok(safeSvg('<svg><use href="#a"/></svg>'))
  })
})

describe('where a picture link really leads', () => {
  it('knows the public web from this machine, private networks and set-aside ranges', () => {
    for (const address of ['93.184.216.34', '1.1.1.1', '2606:4700:4700::1111', '::ffff:1.1.1.1'])
      assert.equal(isPublicAddress(address), true, address)
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '255.255.255.255',
      '::1',
      '::',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      '::ffff:7f00:1',
      '64:ff9b::7f00:1',
      'not an address'
    ])
      assert.equal(isPublicAddress(address), false, address)
  })

  // A name's addresses, as a stand-in for DNS.
  const dns =
    (...addresses: string[]) =>
    (_: string, __: unknown, done: (e: Error | null, a: unknown[]) => void): void =>
      done(
        null,
        addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }))
      )
  const look = (find: unknown, all = false): Promise<unknown> =>
    new Promise((resolve, reject) =>
      publicLookup(
        'pictures.example',
        { all },
        (error: Error | null, address: unknown) => (error ? reject(error) : resolve(address)),
        find as never
      )
    )

  it('connects to a name that leads to the public web', async () => {
    assert.equal(await look(dns('93.184.216.34')), '93.184.216.34')
    assert.deepEqual(await look(dns('93.184.216.34', '2606:4700:4700::1111'), true), [
      { address: '93.184.216.34', family: 4 },
      { address: '2606:4700:4700::1111', family: 6 }
    ])
  })

  it('turns away a public-looking name that leads somewhere private, even among public ones', async () => {
    await assert.rejects(look(dns('127.0.0.1')), /isn't on the public web/)
    await assert.rejects(look(dns('169.254.169.254')), /isn't on the public web/)
    await assert.rejects(look(dns('93.184.216.34', '10.0.0.5')), /isn't on the public web/)
    await assert.rejects(look(dns('::ffff:192.168.0.1'), true), /isn't on the public web/)
    await assert.rejects(look(dns()), /isn't on the public web/)
  })

  it('really asks DNS when nothing stands in: localhost is this machine', async () => {
    await assert.rejects(
      new Promise((resolve, reject) =>
        publicLookup('localhost', {}, (error: Error | null, address: unknown) =>
          error ? reject(error) : resolve(address)
        )
      ),
      /isn't on the public web/
    )
  })

  it('never reaches this machine through the real way out', async () => {
    await assert.rejects(
      web.fetch('https://localhost:9/x.png', {
        signal: AbortSignal.timeout(2000),
        headers: { Accept: 'image/*' }
      }),
      /isn't on the public web/
    )
  })
})
