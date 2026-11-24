export function calculateRecipeCost(lines, ingredientsById) {
  let total = 0

  for (const line of lines) {
    const ingredient = ingredientsById.get(line.insumo_id)
    if (!ingredient || ingredient.costo_unitario == null) return null
    const quantity = Number(line.cantidad)
    const unitCost = Number(ingredient.costo_unitario)
    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitCost) || unitCost < 0) return null
    total += quantity * unitCost
  }

  return lines.length ? total : null
}
