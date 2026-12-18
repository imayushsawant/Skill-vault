export function readInput(schema, value, response) {
  const result = schema.safeParse(value)
  if (result.success) return result.data

  response.status(400).json({
    error: 'The request contains invalid input.',
    issues: result.error.issues.map(({ path, message }) => ({ field: path.join('.'), message })),
  })
  return null
}
