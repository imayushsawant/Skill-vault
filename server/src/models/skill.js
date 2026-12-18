import { Schema } from 'mongoose'
import { skillStatuses } from '../validation/skill.js'

const skillSchema = new Schema({
  ownerId: { type: String, required: true },
  name: { type: String, required: true },
  description: { type: String, default: '' },
  markdown: { type: String, required: true },
  category: { type: String, required: true },
  categoryKey: { type: String, required: true },
  tags: { type: [String], default: [] },
  sourceUrl: { type: String, default: null },
  repositoryUrl: { type: String, default: null },
  repositoryId: { type: Schema.Types.ObjectId, ref: 'Repository' },
  repositoryPath: String,
  status: { type: String, enum: skillStatuses, default: 'saved' },
}, {
  timestamps: true,
  versionKey: false,
  toJSON: {
    transform(_document, skill) {
      skill.id = skill._id.toString()
      delete skill._id
      delete skill.ownerId
      delete skill.categoryKey
      return skill
    },
  },
})

skillSchema.index({ ownerId: 1, updatedAt: -1 })
skillSchema.index({ ownerId: 1, repositoryId: 1, repositoryPath: 1 }, {
  unique: true,
  partialFilterExpression: { repositoryId: { $type: 'objectId' } },
})

export function createSkillModel(connection) {
  return connection.model('Skill', skillSchema)
}
