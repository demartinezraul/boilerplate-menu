import { Types } from 'mongoose'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildMenuTree, MenuNode } from '../../src/services/menu'

function record(name: string, relatedId: Types.ObjectId | null = null) {
  return { _id: new Types.ObjectId(), name, relatedId }
}

describe('buildMenuTree', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns an empty list when there are no items', () => {
    expect(buildMenuTree([])).toEqual([])
  })

  it('returns roots in input order and leaves without a submenus key', () => {
    const a = record('A')
    const b = record('B')

    expect(buildMenuTree([a, b])).toStrictEqual([
      { id: a._id.toString(), name: 'A' },
      { id: b._id.toString(), name: 'B' },
    ])
  })

  it('nests children under their parent across several levels, keeping sibling order', () => {
    const root = record('Root')
    const first = record('First', root._id)
    const second = record('Second', root._id)
    const grandchild = record('Grandchild', first._id)

    expect(buildMenuTree([root, first, second, grandchild])).toStrictEqual([
      {
        id: root._id.toString(),
        name: 'Root',
        submenus: [
          {
            id: first._id.toString(),
            name: 'First',
            submenus: [{ id: grandchild._id.toString(), name: 'Grandchild' }],
          },
          { id: second._id.toString(), name: 'Second' },
        ],
      },
    ])
  })

  it('attaches a child even when it appears before its parent', () => {
    const parent = record('Parent')
    const child = record('Child', parent._id)

    expect(buildMenuTree([child, parent])).toStrictEqual([
      {
        id: parent._id.toString(),
        name: 'Parent',
        submenus: [{ id: child._id.toString(), name: 'Child' }],
      },
    ])
  })

  it('omits orphans and logs them', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const root = record('Root')
    const missingParent = new Types.ObjectId()
    const orphan = record('Orphan', missingParent)

    expect(buildMenuTree([root, orphan])).toStrictEqual([
      { id: root._id.toString(), name: 'Root' },
    ])
    expect(warn).toHaveBeenCalledWith(expect.any(String), {
      id: orphan._id.toString(),
      relatedId: missingParent.toString(),
    })
  })

  it('builds and serializes a 1,000-level chain', () => {
    const items = [record('level-1')]
    for (let level = 2; level <= 1000; level++) {
      items.push(record(`level-${level}`, items[items.length - 1]._id))
    }

    const tree = buildMenuTree(items)

    let depth = 0
    for (let node: MenuNode | undefined = tree[0]; node; node = node.submenus?.[0]) {
      depth++
      expect(node.name).toBe(`level-${depth}`)
    }
    expect(depth).toBe(1000)
    expect(() => JSON.stringify(tree)).not.toThrow()
  })
})
