import { Schema } from 'mongoose'

const repositorySchema = new Schema({
  ownerId: { type: String, required: true },
  githubId: { type: String, required: true },
  fullName: { type: String, required: true },
  url: { type: String, required: true },
  defaultBranch: { type: String, required: true },
}, { timestamps: true, versionKey: false })

repositorySchema.index({ ownerId: 1, githubId: 1 }, { unique: true })

export function createRepositoryModel(connection) {
  return connection.model('Repository', repositorySchema)
}
