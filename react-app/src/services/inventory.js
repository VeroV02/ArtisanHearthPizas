import { supabase } from '../lib/supabase'

function requireSupabase() {
  if (!supabase) throw new Error('La conexión con Supabase no está configurada.')
  return supabase
}

export async function listIngredients() {
  const client = requireSupabase()
  const { data, error } = await client
    .from('insumos')
    .select('id,nombre,categoria,unidad,stock,stock_minimo,costo_unitario,proveedor,actualizado_en,estado')
    .eq('activo', true)
    .order('nombre')

  if (error) throw error
  return data || []
}

export async function listInventoryMovements() {
  const client = requireSupabase()
  const { data, error } = await client
    .from('movimientos_inventario')
    .select('id,insumo_id,tipo,cantidad_anterior,cantidad_nueva,motivo,usuario_id,creado_en,anulado_en,motivo_anulacion,anula_movimiento_id,corrige_movimiento_id,insumos(nombre)')
    .order('creado_en', { ascending: false })
    .limit(100)

  if (error) throw error
  return data || []
}

export async function saveIngredient(values, id = null, initialStock = 0) {
  const client = requireSupabase()
  const { data, error } = id
    ? await client.from('insumos').update(values).eq('id', id).select('id').single()
    : await client.rpc('crear_insumo', {
      p_nombre: values.nombre,
      p_categoria: values.categoria,
      p_unidad: values.unidad,
      p_stock_minimo: values.stock_minimo,
      p_stock_inicial: initialStock,
      p_costo_unitario: values.costo_unitario,
      p_proveedor: values.proveedor,
    })

  if (error) throw error
  if (!data) throw new Error('Supabase no confirmó el guardado del insumo.')
}

export async function adjustIngredientStock(id, quantity, reason, correctedMovementId = null) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('ajustar_stock', {
    p_insumo_id: id,
    p_nueva_cantidad: quantity,
    p_motivo: reason,
    p_corrige_movimiento_id: correctedMovementId,
  })

  if (error) throw error
  if (!data) throw new Error('Supabase no confirmó el ajuste de existencias.')
}

export async function deactivateIngredient(id, reason) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('desactivar_insumo', {
    p_insumo_id: id,
    p_motivo: reason,
  })

  if (error) throw error
  if (!data) throw new Error('Supabase no confirmó la desactivación del insumo.')
}

export async function annulInventoryMovement(id, reason) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('anular_movimiento', {
    p_movimiento_id: id,
    p_motivo: reason,
  })

  if (error) throw error
  if (!data) throw new Error('Supabase no confirmó la anulación del movimiento.')
}
