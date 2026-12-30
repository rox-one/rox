/** Catch common mistakes without normalizing the exact bytes sent for review.
 * The service still validates each field, operation and quota. */
export function personalRecipeProblem(recipe: string) {
  if (recipe.length > 8192 || new TextEncoder().encode(recipe).length > 8192)
    return 'size';

  try {
    const value: unknown = JSON.parse(recipe);
    if (
      !value ||
      typeof value !== 'object' ||
      !('version' in value) ||
      value.version !== 'v1' ||
      !('fields' in value) ||
      !Array.isArray(value.fields) ||
      value.fields.length === 0 ||
      value.fields.length > 16
    )
      return 'schema';
  } catch {
    return 'syntax';
  }
}
