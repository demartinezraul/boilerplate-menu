import { Types } from 'mongoose'
import { AppError } from '../errors/app-error'
import Menu from '../models/menu'

export type MenuNode = { id: string; name: string; submenus?: MenuNode[] }

type MenuRecord = { _id: Types.ObjectId; name: string; relatedId?: Types.ObjectId | null }

export async function createMenu(
  name: string,
  relatedId?: string | null,
): Promise<string> {
  if (relatedId) {
    const { matchedCount } = await Menu.updateOne(
      { _id: relatedId },
      { $inc: { childrenCount: 1 } },
    )
    if (matchedCount === 0) {
      throw new AppError(404, 'PARENT_NOT_FOUND', 'Parent menu item not found.')
    }
  }

  try {
    const menu = await Menu.create({ name, relatedId })
    return menu._id.toString()
  } catch (error) {
    if (relatedId) {
      await Menu.updateOne({ _id: relatedId }, { $inc: { childrenCount: -1 } })
    }
    throw error
  }
}

export async function deleteMenu(id: string): Promise<void> {
  const deleted = await Menu.findOneAndDelete({ _id: id, childrenCount: 0 }).lean()

  if (deleted) {
    if (deleted.relatedId) {
      await Menu.updateOne({ _id: deleted.relatedId }, { $inc: { childrenCount: -1 } })
    }
    return
  }

  if (await Menu.exists({ _id: id })) {
    throw new AppError(
      409,
      'MENU_HAS_CHILDREN',
      'Cannot delete a menu item that has children.',
    )
  }
  throw new AppError(404, 'MENU_NOT_FOUND', 'Menu item not found.')
}

export async function getMenuTree(): Promise<MenuNode[]> {
  const items = await Menu.find({}, { name: 1, relatedId: 1 }).sort({ _id: 1 }).lean()
  return buildMenuTree(items)
}

export function buildMenuTree(items: MenuRecord[]): MenuNode[] {
  const nodes = new Map<string, MenuNode>()
  for (const item of items) {
    const id = item._id.toString()
    nodes.set(id, { id, name: item.name })
  }

  const roots: MenuNode[] = []
  for (const item of items) {
    const node = nodes.get(item._id.toString())!

    if (!item.relatedId) {
      roots.push(node)
      continue
    }

    const parent = nodes.get(item.relatedId.toString())
    if (!parent) {
      console.warn('Orphan menu item omitted from tree', {
        id: node.id,
        relatedId: item.relatedId.toString(),
      })
      continue
    }

    ;(parent.submenus ??= []).push(node)
  }

  return roots
}
