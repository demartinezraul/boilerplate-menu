import { describe, expect, it, vi } from 'vitest'
import { countNodes, createMenu, deleteMenu, getMenuTree, postMenu } from '../helpers'

describe('concurrency', () => {
  it('creates exactly one item when the same name is posted in parallel', async () => {
    const statuses = (
      await Promise.all(Array.from({ length: 20 }, () => postMenu({ name: 'Same name' })))
    ).map(response => response.status)

    expect(statuses.filter(status => status === 201)).toHaveLength(1)
    expect(statuses.filter(status => status === 409)).toHaveLength(19)
    expect(countNodes(await getMenuTree())).toBe(1)
  })

  it('never leaves an orphan when a parent is deleted while a child is created', async () => {
    const warn = vi.spyOn(console, 'warn')
    const rounds = 300
    let expectedItems = 0

    for (let round = 0; round < rounds; round++) {
      const parentId = await createMenu(`parent-${round}`)
      const remove = deleteMenu(parentId)
      const create = postMenu({ name: `child-${round}`, relatedId: parentId })
      const [deleted, created] =
        round % 2 === 0
          ? await Promise.all([remove, create])
          : await Promise.all([create, remove]).then(([c, d]) => [d, c])

      const outcome = `${deleted.status}/${created.status}`
      expect(['200/404', '409/201']).toContain(outcome)
      if (outcome === '409/201') expectedItems += 2
    }

    expect(countNodes(await getMenuTree())).toBe(expectedItems)
    expect(warn).not.toHaveBeenCalled()
  }, 120_000)

  it('keeps the parent counter equal to its real children under parallel creation', async () => {
    const parentId = await createMenu('Parent')
    const names = [
      ...Array.from({ length: 10 }, (_, index) => `child-${index}`),
      ...Array.from({ length: 10 }, () => 'duplicate'),
    ]

    const responses = await Promise.all(
      names.map(name => postMenu({ name, relatedId: parentId })),
    )
    const childIds = responses
      .filter(response => response.status === 201)
      .map(response => response.body.id)

    expect(childIds).toHaveLength(11)
    for (const childId of childIds) {
      expect((await deleteMenu(parentId)).status).toBe(409)
      expect((await deleteMenu(childId)).status).toBe(200)
    }
    expect((await deleteMenu(parentId)).status).toBe(200)
  })
})
