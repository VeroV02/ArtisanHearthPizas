import { supabase } from '../lib/supabase'

function requireSupabase() {
  if (!supabase) throw new Error('La conexión con Supabase no está configurada.')
  return supabase
}

async function unwrap(query) {
  const { data, error } = await query
  if (error) throw error
  return data || []
}

export async function listCatalog() {
  const client = requireSupabase()
  const [categories, products, ingredients, costs, recipes] = await Promise.all([
    unwrap(client.from('categorias_producto').select('id,nombre,descripcion,activo').eq('activo', true).order('nombre')),
    unwrap(client.from('productos')
      .select('id,nombre,descripcion,activo,categoria_id,categorias_producto(nombre),variantes_producto(id,nombre,precio,activo)')
      .order('nombre')),
    unwrap(client.from('insumos').select('id,nombre,unidad,costo_unitario').eq('activo', true).order('nombre')),
    unwrap(client.from('costos_receta').select('receta_id,variante_id,cantidad_ingredientes,costo_estimado,costo_completo')),
    unwrap(client.from('recetas').select('id,variante_id,receta_ingredientes(insumo_id,cantidad)')),
  ])
  const recipesByVariant = new Map(recipes.map((recipe) => [recipe.variante_id, recipe]))
  return {
    categories,
    products,
    ingredients,
    costs: costs.map((cost) => ({
      ...cost,
      receta_ingredientes: recipesByVariant.get(cost.variante_id)?.receta_ingredientes || [],
    })),
  }
}

export async function createCategory(values) {
  const client = requireSupabase()
  const { data, error } = await client.from('categorias_producto').insert(values).select('id').single()
  if (error) throw error
  if (!data) throw new Error('Supabase no confirmó la creación de la categoría.')
}

export async function saveProduct(values, id = null) {
  const client = requireSupabase()
  const query = id
    ? client.from('productos').update(values).eq('id', id).select('id').single()
    : client.from('productos').insert(values).select('id').single()
  const { data, error } = await query
  if (error) throw error
  if (!data) throw new Error('Supabase no confirmó el guardado del producto.')
}

export async function saveVariant(values, id = null) {
  const client = requireSupabase()
  const query = id
    ? client.from('variantes_producto').update(values).eq('id', id).select('id').single()
    : client.from('variantes_producto').insert(values).select('id').single()
  const { data, error } = await query
  if (error) throw error
  if (!data) throw new Error('Supabase no confirmó el guardado de la variante.')
}

export async function saveRecipe(variantId, ingredients) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('guardar_receta', {
    p_variante_id: variantId,
    p_ingredientes: ingredients,
  })
  if (error) throw error
  if (!data) throw new Error('Supabase no confirmó el guardado de la receta.')
}
