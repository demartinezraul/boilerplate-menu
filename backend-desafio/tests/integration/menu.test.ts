import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../../src/app'
import { createMenu, deleteMenu, getMenuTree, postMenu } from '../helpers'

const MISSING_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa'

function expectError(response: request.Response, status: number, code: string) {
  expect(response.status).toBe(status)
  expect(response.headers['content-type']).toMatch(/application\/json/)
  expect(response.body).toStrictEqual({ error: { code, message: expect.any(String) } })
}

describe('POST /api/v1/menu', () => {
  it('creates a root item and returns its id as a string', async () => {
    const response = await postMenu({ name: 'Eletrodomésticos' })

    expect(response.status).toBe(201)
    expect(response.body).toStrictEqual({ id: expect.stringMatching(/^[0-9a-f]{24}$/) })
    expect(await getMenuTree()).toStrictEqual([
      { id: response.body.id, name: 'Eletrodomésticos' },
    ])
  })

  it('creates a child item under an existing parent', async () => {
    const parentId = await createMenu('Eletrodomésticos')
    const childId = await createMenu('Televisores', parentId)

    expect(await getMenuTree()).toStrictEqual([
      {
        id: parentId,
        name: 'Eletrodomésticos',
        submenus: [{ id: childId, name: 'Televisores' }],
      },
    ])
  })

  it('treats a null relatedId as a root item', async () => {
    const response = await postMenu({ name: 'Informática', relatedId: null })

    expect(response.status).toBe(201)
    expect(await getMenuTree()).toStrictEqual([
      { id: response.body.id, name: 'Informática' },
    ])
  })

  it('trims the name and ignores unknown fields', async () => {
    const id = (await postMenu({ name: '  Plasma  ', extra: 'ignored' })).body.id

    expect(await getMenuTree()).toStrictEqual([{ id, name: 'Plasma' }])
    expectError(await postMenu({ name: 'Plasma' }), 409, 'MENU_NAME_ALREADY_EXISTS')
  })

  it('accepts a name with exactly 100 characters', async () => {
    expect((await postMenu({ name: 'a'.repeat(100) })).status).toBe(201)
  })

  it('rejects a missing name', async () => {
    expectError(await postMenu({}), 400, 'INVALID_REQUEST')
  })

  it.each([
    ['a number', 123],
    ['a boolean', true],
    ['null', null],
    ['an empty string', ''],
    ['only spaces', '   '],
    ['longer than 100 characters', 'a'.repeat(101)],
  ])('rejects a name that is %s', async (_, name) => {
    expectError(await postMenu({ name }), 400, 'INVALID_REQUEST')
  })

  it.each([
    ['the number 1', 1],
    ['a 12-character string', 'abcdefghijkl'],
    ['a short numeric string', '1'],
    ['a 24-character non-hex string', 'z'.repeat(24)],
    ['an empty string', ''],
  ])('rejects a relatedId that is %s', async (_, relatedId) => {
    expectError(
      await postMenu({ name: 'Televisores', relatedId }),
      400,
      'INVALID_REQUEST',
    )
  })

  it('rejects a body that is not a JSON object', async () => {
    expectError(await postMenu([]), 400, 'INVALID_REQUEST')
    expectError(
      await request(app).post('/api/v1/menu').type('form').send('name=x'),
      400,
      'INVALID_REQUEST',
    )
  })

  it('returns 404 when the parent does not exist', async () => {
    expectError(
      await postMenu({ name: 'Televisores', relatedId: MISSING_ID }),
      404,
      'PARENT_NOT_FOUND',
    )
    expect(await getMenuTree()).toStrictEqual([])
  })

  it('returns 409 for a duplicate name, also across branches', async () => {
    const parentId = await createMenu('Eletrodomésticos')
    await createMenu('Acessórios', parentId)
    const otherParentId = await createMenu('Informática')

    expectError(
      await postMenu({ name: 'Eletrodomésticos' }),
      409,
      'MENU_NAME_ALREADY_EXISTS',
    )
    expectError(
      await postMenu({ name: 'Acessórios', relatedId: otherParentId }),
      409,
      'MENU_NAME_ALREADY_EXISTS',
    )
  })

  it('leaves the parent deletable after a failed child creation', async () => {
    const parentId = await createMenu('Eletrodomésticos')
    const childId = await createMenu('Televisores', parentId)

    expectError(
      await postMenu({ name: 'Televisores', relatedId: parentId }),
      409,
      'MENU_NAME_ALREADY_EXISTS',
    )

    expect((await deleteMenu(childId)).status).toBe(200)
    expect((await deleteMenu(parentId)).status).toBe(200)
  })

  it('returns 400 as JSON without a stack trace for malformed JSON', async () => {
    const response = await request(app)
      .post('/api/v1/menu')
      .set('Content-Type', 'application/json')
      .send('{"name":')

    expectError(response, 400, 'INVALID_REQUEST')
    expect(response.text).not.toMatch(/node_modules|at \w+ \(/)
  })

  it('returns 413 for a body larger than 10kb', async () => {
    expectError(await postMenu({ name: 'a'.repeat(20_000) }), 413, 'PAYLOAD_TOO_LARGE')
  })

  it.each([
    ['an unsupported charset', 'Content-Type', 'application/json; charset=latin1'],
    ['an unsupported content encoding', 'Content-Encoding', 'compress'],
  ])('returns 415 for %s', async (_, header, value) => {
    const response = await request(app)
      .post('/api/v1/menu')
      .set('Content-Type', 'application/json')
      .set(header, value)
      .send('{"name":"Televisores"}')

    expectError(response, 415, 'UNSUPPORTED_MEDIA_TYPE')
    expect(await getMenuTree()).toStrictEqual([])
  })
})

describe('GET /api/v1/menu', () => {
  it('returns an empty list when there are no items', async () => {
    const response = await request(app).get('/api/v1/menu')

    expect(response.status).toBe(200)
    expect(response.body).toStrictEqual([])
  })

  it('returns several roots in creation order', async () => {
    const ids = [await createMenu('C'), await createMenu('A'), await createMenu('B')]

    expect(await getMenuTree()).toStrictEqual([
      { id: ids[0], name: 'C' },
      { id: ids[1], name: 'A' },
      { id: ids[2], name: 'B' },
    ])
  })

  it('returns several levels of nesting', async () => {
    const a = await createMenu('A')
    const b = await createMenu('B', a)
    const c = await createMenu('C', b)
    const d = await createMenu('D', c)

    expect(await getMenuTree()).toStrictEqual([
      {
        id: a,
        name: 'A',
        submenus: [
          {
            id: b,
            name: 'B',
            submenus: [{ id: c, name: 'C', submenus: [{ id: d, name: 'D' }] }],
          },
        ],
      },
    ])
  })
})

describe('DELETE /api/v1/menu/:id', () => {
  it('deletes an existing item and returns its id', async () => {
    const keepId = await createMenu('Keep')
    const id = await createMenu('Remove')

    const response = await deleteMenu(id)

    expect(response.status).toBe(200)
    expect(response.body).toStrictEqual({ id })
    expect(await getMenuTree()).toStrictEqual([{ id: keepId, name: 'Keep' }])
  })

  it('returns 404 for an item that does not exist', async () => {
    expectError(await deleteMenu(MISSING_ID), 404, 'MENU_NOT_FOUND')
  })

  it.each(['1', 'abcdefghijkl', 'z'.repeat(24)])(
    'returns 400 for the id %s',
    async id => {
      expectError(await deleteMenu(id), 400, 'INVALID_REQUEST')
    },
  )

  it('returns 409 for an item that has children and keeps it', async () => {
    const parentId = await createMenu('Parent')
    const childId = await createMenu('Child', parentId)

    expectError(await deleteMenu(parentId), 409, 'MENU_HAS_CHILDREN')
    expect(await getMenuTree()).toStrictEqual([
      { id: parentId, name: 'Parent', submenus: [{ id: childId, name: 'Child' }] },
    ])
  })

  it('keeps the tree consistent as items are deleted bottom-up', async () => {
    const root = await createMenu('Root')
    const left = await createMenu('Left', root)
    const right = await createMenu('Right', root)
    const leaf = await createMenu('Leaf', left)

    expectError(await deleteMenu(left), 409, 'MENU_HAS_CHILDREN')
    expect((await deleteMenu(leaf)).status).toBe(200)
    expect(await getMenuTree()).toStrictEqual([
      {
        id: root,
        name: 'Root',
        submenus: [
          { id: left, name: 'Left' },
          { id: right, name: 'Right' },
        ],
      },
    ])

    expect((await deleteMenu(left)).status).toBe(200)
    expectError(await deleteMenu(root), 409, 'MENU_HAS_CHILDREN')
    expect((await deleteMenu(right)).status).toBe(200)
    expect((await deleteMenu(root)).status).toBe(200)
    expect(await getMenuTree()).toStrictEqual([])
  })
})

describe('unknown routes', () => {
  it('returns 404 as JSON', async () => {
    expectError(await request(app).get('/api/v1/unknown'), 404, 'NOT_FOUND')
  })
})
