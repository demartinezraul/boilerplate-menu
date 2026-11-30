import request from 'supertest'
import { expect, it } from 'vitest'
import app from '../../src/app'
import { MenuNode } from '../../src/services/menu'
import { pdfMenuTree } from '../fixtures/pdf-menu'

async function createFromPdf(
  nodes: MenuNode[],
  realIds: Map<string, string>,
  relatedId?: string,
) {
  for (const node of nodes) {
    const response = await request(app)
      .post('/api/v1/menu')
      .send({ name: node.name, relatedId })

    expect(response.status).toBe(201)
    expect(Object.keys(response.body)).toEqual(['id'])
    expect(typeof response.body.id).toBe('string')

    realIds.set(node.id, response.body.id)
    await createFromPdf(node.submenus ?? [], realIds, response.body.id)
  }
}

function withRealIds(nodes: MenuNode[], realIds: Map<string, string>): MenuNode[] {
  return nodes.map(({ id, name, submenus }) => ({
    id: realIds.get(id)!,
    name,
    ...(submenus && { submenus: withRealIds(submenus, realIds) }),
  }))
}

it('returns the PDF example tree with the same keys, types, order and leaves', async () => {
  const realIds = new Map<string, string>()
  await createFromPdf(pdfMenuTree, realIds)
  expect(realIds.size).toBe(12)

  const response = await request(app).get('/api/v1/menu')

  expect(response.status).toBe(200)
  expect(response.headers['content-type']).toMatch(/application\/json/)
  expect(response.text).toBe(JSON.stringify(withRealIds(pdfMenuTree, realIds)))
})
