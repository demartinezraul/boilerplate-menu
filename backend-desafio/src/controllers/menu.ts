import { Request, Response } from 'express'
import * as menuService from '../services/menu'
import { CreateMenuInput } from '../validation/menu'

export default {
  create: async (req: Request, res: Response) => {
    const { name, relatedId } = req.body as CreateMenuInput
    const id = await menuService.createMenu(name, relatedId)
    res.status(201).json({ id })
  },
  getTree: async (_req: Request, res: Response) => {
    res.json(await menuService.getMenuTree())
  },
  delete: async (req: Request<{ id: string }>, res: Response) => {
    const { id } = req.params
    await menuService.deleteMenu(id)
    res.json({ id })
  },
}
