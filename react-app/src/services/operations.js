import { supabase } from '../lib/supabase'

function client() {
  if (!supabase) throw new Error('La conexión con Supabase no está configurada.')
  return supabase
}

async function unwrap(query) {
  const { data, error } = await query
  if (error) throw error
  return data || []
}

export async function listSuppliers() {
  return unwrap(client().from('proveedores')
    .select('id,nombre,contacto,telefono,correo,direccion,activo,creado_en')
    .order('nombre'))
}

export async function saveSupplier(values, id = null) {
  const { data, error } = await client().rpc('guardar_proveedor', {
    p_id: id,
    p_nombre: values.nombre,
    p_contacto: values.contacto || null,
    p_telefono: values.telefono || null,
    p_correo: values.correo || null,
    p_direccion: values.direccion || null,
    p_activo: values.activo ?? true,
  })
  if (error) throw error
  if (!data) throw new Error('Supabase no confirmó el proveedor.')
}

export async function listSupplierIngredients(supplierId) {
  return unwrap(client().from('proveedor_insumos')
    .select('insumo_id,codigo_proveedor,costo_referencial,insumos(nombre,unidad)')
    .eq('proveedor_id', supplierId))
}

export async function saveSupplierIngredient(supplierId, ingredientId, values) {
  const { error } = await client().from('proveedor_insumos').upsert({
    proveedor_id: supplierId,
    insumo_id: ingredientId,
    codigo_proveedor: values.codigo_proveedor || null,
    costo_referencial: values.costo_referencial === '' ? null : Number(values.costo_referencial),
    actualizado_en: new Date().toISOString(),
  }, { onConflict: 'proveedor_id,insumo_id' })
  if (error) throw error
}

export async function removeSupplierIngredient(supplierId, ingredientId) {
  const { error } = await client().from('proveedor_insumos')
    .delete()
    .eq('proveedor_id', supplierId)
    .eq('insumo_id', ingredientId)
  if (error) throw error
}

export async function listPurchases() {
  return unwrap(client().from('compras')
    .select('id,estado,observacion,creado_en,proveedores(nombre),detalle_compra(id,insumo_id,cantidad_solicitada,cantidad_recibida,costo_unitario,insumos(nombre,unidad))')
    .order('creado_en', { ascending: false }))
}

export async function createPurchase(idempotencyKey, proveedorId, lines, observation) {
  const { data, error } = await client().rpc('crear_compra', {
    p_clave_idempotencia: idempotencyKey,
    p_proveedor_id: proveedorId,
    p_lineas: lines,
    p_observacion: observation || null,
  })
  if (error) throw error
  if (!data) throw new Error('Supabase no confirmó la orden de compra.')
  return data
}

export async function receivePurchase(purchaseId, idempotencyKey, lines) {
  const { data, error } = await client().rpc('recibir_compra', {
    p_compra_id: purchaseId,
    p_clave_idempotencia: idempotencyKey,
    p_lineas: lines,
  })
  if (error) throw error
  if (!data) throw new Error('Supabase no confirmó la recepción.')
  return data
}

export async function listActiveVariants() {
  return unwrap(client().from('variantes_producto')
    .select('id,nombre,precio,productos!inner(id,nombre,activo)')
    .eq('activo', true)
    .eq('productos.activo', true)
    .order('nombre'))
}

export async function listOrders() {
  return unwrap(client().from('pedidos')
    .select('id,estado,subtotal,descuento,total,motivo_descuento,creado_en,detalle_pedido(id,producto_nombre_snapshot,variante_nombre_snapshot,cantidad,precio_unitario_snapshot,subtotal)')
    .order('creado_en', { ascending: false })
    .limit(200))
}

export async function createSale(idempotencyKey, lines, discount = 0, discountReason = '') {
  const { data, error } = await client().rpc('crear_venta', {
    p_clave_idempotencia: idempotencyKey,
    p_lineas: lines,
    p_descuento: Number(discount),
    p_motivo_descuento: discountReason || null,
  })
  if (error) throw error
  if (!data) throw new Error('Supabase no confirmó la venta.')
  return data
}

export async function updateOrderStatus(orderId, status) {
  const { error } = await client().rpc('cambiar_estado_pedido', {
    p_pedido_id: orderId,
    p_nuevo_estado: status,
  })
  if (error) throw error
}

export async function cancelOrder(orderId, reason) {
  const { error } = await client().rpc('anular_pedido', {
    p_pedido_id: orderId,
    p_motivo: reason,
  })
  if (error) throw error
}

export async function listReportData(from, to) {
  const start = new Date(`${from}T00:00:00`)
  const end = new Date(`${to}T23:59:59.999`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    throw new Error('El intervalo de fechas no es válido.')
  }
  const startIso = start.toISOString()
  const endIso = end.toISOString()
  const db = client()
  const [orders, purchases, movements, ingredients, ingredientUsage] = await Promise.all([
    unwrap(db.from('pedidos')
      .select('id,estado,subtotal,descuento,total,creado_en,detalle_pedido(producto_nombre_snapshot,variante_nombre_snapshot,cantidad,precio_unitario_snapshot,costo_unitario_snapshot,subtotal)')
      .gte('creado_en', startIso).lte('creado_en', endIso).order('creado_en', { ascending: false })),
    unwrap(db.from('compras')
      .select('id,estado,creado_en,proveedores(nombre),detalle_compra(detalle_recepcion_compra(cantidad,costo_unitario))')
      .gte('creado_en', startIso).lte('creado_en', endIso).order('creado_en', { ascending: false })),
    unwrap(db.from('movimientos_inventario')
      .select('id,tipo,cantidad_anterior,cantidad_nueva,motivo,creado_en,insumos(nombre,unidad)')
      .gte('creado_en', startIso).lte('creado_en', endIso).order('creado_en', { ascending: false }).limit(1000)),
    unwrap(db.from('insumos').select('id,nombre,unidad,stock,stock_minimo,costo_unitario').eq('activo', true).order('nombre')),
    unwrap(db.from('consumos_pedido')
      .select('cantidad,insumos(nombre,unidad),pedidos!inner(estado,creado_en)')
      .neq('pedidos.estado', 'anulado')
      .gte('pedidos.creado_en', startIso).lte('pedidos.creado_en', endIso)),
  ])
  return { orders, purchases, movements, ingredients, ingredientUsage }
}

export async function getBusinessConfig() {
  const { data, error } = await client().from('configuracion_negocio').select('*').eq('id', true).maybeSingle()
  if (error) throw error
  return data
}

export async function getDashboardSummary() {
  const { data, error } = await client().rpc('resumen_dashboard')
  if (error) throw error
  if (!data) throw new Error('Supabase no devolvió el resumen del panel.')
  return data
}

export async function saveBusinessConfig(values) {
  const { data, error } = await client().rpc('guardar_configuracion', {
    p_nombre: values.nombre,
    p_telefono: values.telefono || null,
    p_direccion: values.direccion || null,
    p_moneda: values.moneda,
    p_zona_horaria: values.zona_horaria,
  })
  if (error) throw error
  if (!data) throw new Error('Supabase no confirmó la configuración.')
}
