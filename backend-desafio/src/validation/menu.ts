import { NextFunction, Request, Response } from 'express'
import { InferType, object, string } from 'yup'
import { AppError } from '../errors/app-error'
import { MENU_NAME_MAX_LENGTH } from '../models/menu'

const OBJECT_ID = /^[0-9a-fA-F]{24}$/

const createMenuSchema = object({
  name: string()
    .required()
    .test({
      name: 'trimmed-length',
      message: `name must have between 1 and ${MENU_NAME_MAX_LENGTH} characters, ignoring surrounding spaces`,
      skipAbsent: true,
      test: name => {
        const { length } = name.trim()
        return length > 0 && length <= MENU_NAME_MAX_LENGTH
      },
    }),
  relatedId: string()
    .nullable()
    .matches(OBJECT_ID, 'relatedId must be a 24-character hexadecimal id'),
}).required('request body must be a JSON object')

export type CreateMenuInput = InferType<typeof createMenuSchema>

export default {
  create: async (req: Request, _res: Response, next: NextFunction) => {
    await createMenuSchema.validate(req.body, { strict: true, abortEarly: false })
    next()
  },
  id: (req: Request<{ id: string }>, _res: Response, next: NextFunction) => {
    if (!OBJECT_ID.test(req.params.id)) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        'id must be a 24-character hexadecimal id',
      )
    }
    next()
  },
}
