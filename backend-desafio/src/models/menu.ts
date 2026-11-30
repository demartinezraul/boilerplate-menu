import { model, Schema } from 'mongoose'

export const MENU_NAME_MAX_LENGTH = 100

const schema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      unique: true,
      maxlength: MENU_NAME_MAX_LENGTH,
    },
    relatedId: { type: Schema.Types.ObjectId, default: null },
    childrenCount: { type: Number, default: 0 },
  },
  { versionKey: false },
)

export default model('Menu', schema, 'menus')
