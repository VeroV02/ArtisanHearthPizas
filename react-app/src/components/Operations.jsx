import { useCallback, useEffect, useMemo, useState } from 'react'
import { listIngredients } from '../services/inventory'
import {
  cancelOrder,
  createPurchase,
  createSale,
  getBusinessConfig,
  listActiveVariants,
  listOrders,
  listPurchases,
  listReportData,
  listSuppliers,
  listSupplierIngredients,
  receivePurchase,
  removeSupplierIngredient,
  saveBusinessConfig,
  saveSupplier,
  saveSupplierIngredient,
  updateOrderStatus,
} from '../services/operations'
import { toCsv } from '../utils/csv'

function PageHeader({ title, subtitle, action }) {
  return <header className="header-bar">
    <div><h1 className="main-title">{title}</h1><p className="main-subtitle">{subtitle}</p></div>
    {action && <div className="header-actions">{action}</div>}
  </header>
}

function DataTable({ headings, children, empty = 'No hay registros.' }) {
  return <div className="table-scroll"><table className="data-table">
    <thead><tr>{headings.map((heading) => <th key={heading}>{heading}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table>{children.length === 0 && <p className="cell-muted">{empty}</p>}</div>
}

function LoadingError({ loading, error, retry }) {
  if (loading) return <p role="status">Cargando datos…</p>
  if (error) return <div><p className="form-error" role="alert">{error}</p><button className="btn btn-secondary" onClick={retry}>Reintentar</button></div>
  return null
}

export function SupplierManagement({ profile, notify, openDialog }) {
  const [suppliers, setSuppliers] = useState([])
  const [query, setQuery] = useState('')
  const [ingredients, setIngredients] = useState([])
  const [supplierIngredients, setSupplierIngredients] = useState([])
  const [selectedSupplier, setSelectedSupplier] = useState(null)
  const [supplyError, setSupplyError] = useState('')
  const [supplySaving, setSupplySaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const canManage = ['admin', 'almacen'].includes(profile.rol)
  const reload = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true)
    try { setSuppliers(await listSuppliers()); setError('') }
    catch (loadError) { setError(`No se pudieron cargar proveedores: ${loadError.message}`) }
    finally { if (showLoading) setLoading(false) }
  }, [])
  useEffect(() => {
    let active = true
    listSuppliers()
      .then((result) => { if (active) { setSuppliers(result); setError('') } })
      .catch((loadError) => { if (active) setError(`No se pudieron cargar proveedores: ${loadError.message}`) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  function editSupplier(supplier = null) {
    openDialog({
      title: supplier ? `Editar proveedor: ${supplier.nombre}` : 'Nuevo proveedor',
      fields: [
        { name: 'nombre', label: 'Nombre del proveedor', required: true, value: supplier?.nombre || '' },
        { name: 'contacto', label: 'Persona de contacto', value: supplier?.contacto || '' },
        { name: 'telefono', label: 'Teléfono', value: supplier?.telefono || '' },
        { name: 'correo', label: 'Correo', type: 'email', value: supplier?.correo || '' },
        { name: 'direccion', label: 'Dirección', value: supplier?.direccion || '' },
      ],
      onSave: async (values) => {
        if (!values.nombre.trim()) throw new Error('El nombre es obligatorio.')
        await saveSupplier({ ...values, nombre: values.nombre.trim() }, supplier?.id || null)
        await reload()
        notify(supplier ? 'Proveedor actualizado.' : 'Proveedor registrado.')
      },
    })
  }

  function toggleSupplier(supplier) {
    openDialog({
      title: supplier.activo ? 'Desactivar proveedor' : 'Reactivar proveedor',
      fields: [{ name: 'confirmacion', label: `Escribe "${supplier.nombre}" para confirmar`, required: true }],
      onSave: async ({ confirmacion }) => {
        if (confirmacion.trim() !== supplier.nombre) throw new Error('La confirmación no coincide.')
        await saveSupplier({ ...supplier, activo: !supplier.activo }, supplier.id)
        await reload()
        notify(supplier.activo ? 'Proveedor desactivado; su historial permanece.' : 'Proveedor reactivado.')
      },
    })
  }

  const visible = suppliers.filter((supplier) =>
    `${supplier.nombre} ${supplier.contacto || ''} ${supplier.telefono || ''} ${supplier.correo || ''}`
      .toLocaleLowerCase().includes(query.toLocaleLowerCase()))

  async function manageIngredients(supplier) {
    setSelectedSupplier((current) => current?.id === supplier.id ? null : supplier)
    setSupplyError('')
    if (selectedSupplier?.id === supplier.id) return
    try {
      const [linked, available] = await Promise.all([listSupplierIngredients(supplier.id), listIngredients()])
      setSupplierIngredients(linked)
      setIngredients(available)
    } catch (loadError) { setSupplyError(`No se pudieron cargar los insumos del proveedor: ${loadError.message}`) }
  }

  async function linkIngredient(event) {
    event.preventDefault()
    if (!selectedSupplier) return
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const ingredientId = form.get('insumo_id')
    try {
      setSupplySaving(true)
      await saveSupplierIngredient(selectedSupplier.id, ingredientId, {
        codigo_proveedor: form.get('codigo_proveedor'),
        costo_referencial: form.get('costo_referencial'),
      })
      setSupplierIngredients(await listSupplierIngredients(selectedSupplier.id))
      formElement.reset()
      notify('Insumo asociado al proveedor.')
    } catch (saveError) { setSupplyError(`No se pudo asociar el insumo: ${saveError.message}`) }
    finally { setSupplySaving(false) }
  }

  async function unlinkIngredient(ingredientId) {
    try {
      await removeSupplierIngredient(selectedSupplier.id, ingredientId)
      setSupplierIngredients(await listSupplierIngredients(selectedSupplier.id))
      notify('Relación de suministro eliminada.')
    } catch (removeError) { setSupplyError(`No se pudo quitar el insumo: ${removeError.message}`) }
  }

  return <>
    <PageHeader title="Proveedores" subtitle="Contactos e historial operativo persistidos en Supabase."
      action={canManage && <button className="btn btn-primary" onClick={() => editSupplier()}>Nuevo proveedor</button>}/>
    <section className="card col-12">
      {error || loading ? <LoadingError loading={loading} error={error} retry={() => void reload()}/> : <>
        <div className="filter-bar"><input className="search-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por proveedor o contacto"/></div>
        <DataTable headings={['Proveedor', 'Contacto', 'Teléfono', 'Correo', 'Estado', 'Acciones']} empty="No hay proveedores registrados.">
          {visible.map((supplier) => <tr key={supplier.id}>
            <td><strong>{supplier.nombre}</strong></td><td>{supplier.contacto || '—'}</td><td>{supplier.telefono || '—'}</td>
            <td>{supplier.correo || '—'}</td><td>{supplier.activo ? 'Activo' : 'Inactivo'}</td>
            <td>{canManage ? <><button className="btn btn-secondary btn-sm" onClick={() => editSupplier(supplier)}>Editar</button>{' '}
              <button className="btn btn-secondary btn-sm" onClick={() => toggleSupplier(supplier)}>{supplier.activo ? 'Desactivar' : 'Reactivar'}</button>{' '}
              <button className="btn btn-ghost btn-sm" onClick={() => void manageIngredients(supplier)}>Insumos</button></> : 'Solo lectura'}</td>
          </tr>)}
        </DataTable>
        {selectedSupplier && <section className="supplier-supplies">
          <div className="card-header"><span>Insumos suministrados por {selectedSupplier.nombre}</span></div>
          {supplyError && <p className="form-error" role="alert">{supplyError}</p>}
          {canManage && <form className="operation-line supplier-link-form" onSubmit={linkIngredient}>
            <label>Insumo<select name="insumo_id" required defaultValue=""><option value="" disabled>Selecciona un insumo</option>{ingredients.map((item) => <option key={item.id} value={item.id}>{item.nombre} ({item.unidad})</option>)}</select></label>
            <label>Código del proveedor<input name="codigo_proveedor" maxLength="80"/></label>
            <label>Costo referencial<input name="costo_referencial" type="number" min="0" step="0.01"/></label>
            <button className="btn btn-primary btn-sm" type="submit" disabled={supplySaving}>{supplySaving ? 'Guardando…' : 'Asociar'}</button>
          </form>}
          <DataTable headings={['Insumo', 'Código', 'Costo referencial', 'Acción']} empty="No hay insumos asociados a este proveedor.">
            {supplierIngredients.map((item) => <tr key={item.insumo_id}><td>{item.insumos?.nombre} ({item.insumos?.unidad})</td>
              <td>{item.codigo_proveedor || '—'}</td><td>{item.costo_referencial == null ? '—' : `Bs ${Number(item.costo_referencial).toFixed(2)}`}</td>
              <td>{canManage && <button className="btn btn-ghost btn-sm" onClick={() => void unlinkIngredient(item.insumo_id)}>Quitar</button>}</td></tr>)}
          </DataTable>
        </section>}
      </>}
    </section>
  </>
}

export function PurchaseManagement({ profile, notify, openDialog }) {
  const [purchases, setPurchases] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [ingredients, setIngredients] = useState([])
  const [lines, setLines] = useState([{ insumo_id: '', cantidad: '', costo_unitario: '' }])
  const [providerId, setProviderId] = useState('')
  const [observation, setObservation] = useState('')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('todos')
  const [creating, setCreating] = useState(false)
  const [purchaseKey, setPurchaseKey] = useState(() => crypto.randomUUID())
  const [purchaseUncertain, setPurchaseUncertain] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const canManage = ['admin', 'almacen'].includes(profile.rol)

  const reload = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true)
    try {
      const [nextPurchases, nextSuppliers, nextIngredients] = await Promise.all([listPurchases(), listSuppliers(), listIngredients()])
      setPurchases(nextPurchases)
      setSuppliers(nextSuppliers)
      setIngredients(nextIngredients)
      setError('')
    } catch (loadError) { setError(`No se pudieron cargar compras: ${loadError.message}`) }
    finally { if (showLoading) setLoading(false) }
  }, [])
  useEffect(() => {
    let active = true
    Promise.all([listPurchases(), listSuppliers(), listIngredients()])
      .then(([nextPurchases, nextSuppliers, nextIngredients]) => {
        if (!active) return
        setPurchases(nextPurchases)
        setSuppliers(nextSuppliers)
        setIngredients(nextIngredients)
        setError('')
      })
      .catch((loadError) => { if (active) setError(`No se pudieron cargar compras: ${loadError.message}`) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const estimatedTotal = lines.reduce((sum, line) => sum + Number(line.cantidad || 0) * Number(line.costo_unitario || 0), 0)
  const visiblePurchases = purchases.filter((purchase) =>
    (statusFilter === 'todos' || purchase.estado === statusFilter) &&
    `${purchase.proveedores?.nombre || ''} ${purchase.observacion || ''} ${(purchase.detalle_compra || []).map((line) => line.insumos?.nombre || '').join(' ')}`
      .toLocaleLowerCase().includes(query.toLocaleLowerCase()))
  function updateLine(index, field, value) {
    setLines((current) => current.map((line, position) => position === index ? { ...line, [field]: value } : line))
  }
  async function submitPurchase(event) {
    event.preventDefault()
    setError('')
    const prepared = lines.map((line) => ({
      insumo_id: line.insumo_id,
      cantidad: Number(line.cantidad),
      costo_unitario: Number(line.costo_unitario),
    }))
    if (!providerId || prepared.some((line) => !line.insumo_id || !Number.isFinite(line.cantidad) ||
      line.cantidad <= 0 || !Number.isFinite(line.costo_unitario) || line.costo_unitario < 0)) {
      setError('Selecciona un proveedor e ingresa cantidades y costos válidos para cada insumo.')
      return
    }
    setCreating(true)
    try {
      await createPurchase(purchaseKey, providerId, prepared, observation)
      setLines([{ insumo_id: '', cantidad: '', costo_unitario: '' }])
      setObservation('')
      setPurchaseKey(crypto.randomUUID())
      setPurchaseUncertain(false)
      await reload()
      notify('Compra creada como borrador; todavía no modifica existencias.')
    } catch (createError) {
      if (createError.code) {
        setPurchaseKey(crypto.randomUUID())
        setPurchaseUncertain(false)
      } else setPurchaseUncertain(true)
      setError(`No se pudo confirmar la creación de la compra: ${createError.message}${createError.code ? '' : ' Reintenta sin cambiar los datos para evitar duplicados.'}`)
    }
    finally { setCreating(false) }
  }
  function receiveLine(purchase, line) {
    const pending = Number(line.cantidad_solicitada) - Number(line.cantidad_recibida)
    if (pending <= 0) return
    const idempotencyKey = crypto.randomUUID()
    openDialog({
      title: `Recibir ${line.insumos?.nombre || 'insumo'}`,
      fields: [
        { name: 'cantidad', label: `Pendiente: ${pending} ${line.insumos?.unidad || ''}`, type: 'number', min: '0.001', max: pending, step: '0.001', required: true, value: pending },
        { name: 'costo_unitario', label: 'Costo real por unidad', type: 'number', min: '0', step: '0.01', required: true, value: line.costo_unitario },
      ],
      onSave: async ({ cantidad, costo_unitario }) => {
        const quantity = Number(cantidad)
        const cost = Number(costo_unitario)
        if (quantity <= 0 || quantity > pending || !Number.isFinite(cost) || cost < 0) throw new Error('Cantidad o costo inválidos.')
        await receivePurchase(purchase.id, idempotencyKey, [{
          detalle_compra_id: line.id,
          cantidad: quantity,
          costo_unitario: cost,
        }])
        await reload()
        notify('Recepción confirmada; stock y movimiento se actualizaron en una transacción.')
      },
    })
  }

  return <>
    <PageHeader title="Compras y recepción" subtitle="Los borradores no alteran stock; la recepción se registra de forma transaccional."/>
    {error && <section className="card col-12"><p className="form-error" role="alert">{error}</p></section>}
    {canManage && <section className="card col-12">
      <div className="card-header"><span>Nueva orden de compra</span></div>
      <form onSubmit={submitPurchase}>
        <div className="form-row">
          <div className="form-group"><label htmlFor="purchase-provider">Proveedor</label><select id="purchase-provider" value={providerId} onChange={(event) => setProviderId(event.target.value)} required disabled={purchaseUncertain}>
            <option value="">Selecciona proveedor activo</option>{suppliers.filter((supplier) => supplier.activo).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.nombre}</option>)}
          </select></div>
          <div className="form-group"><label htmlFor="purchase-observation">Observación</label><input id="purchase-observation" value={observation} onChange={(event) => setObservation(event.target.value)} maxLength="500" disabled={purchaseUncertain}/></div>
        </div>
        {lines.map((line, index) => <div className="operation-line" key={index}>
          <label>Insumo<select value={line.insumo_id} onChange={(event) => updateLine(index, 'insumo_id', event.target.value)} required disabled={purchaseUncertain}>
            <option value="">Selecciona</option>{ingredients.map((item) => <option key={item.id} value={item.id}>{item.nombre} ({item.unidad})</option>)}
          </select></label>
          <label>Cantidad<input type="number" min="0.001" step="0.001" value={line.cantidad} onChange={(event) => updateLine(index, 'cantidad', event.target.value)} required disabled={purchaseUncertain}/></label>
          <label>Costo unitario<input type="number" min="0" step="0.01" value={line.costo_unitario} onChange={(event) => updateLine(index, 'costo_unitario', event.target.value)} required disabled={purchaseUncertain}/></label>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLines((current) => current.filter((_, position) => position !== index))} disabled={lines.length === 1 || purchaseUncertain}>Quitar</button>
        </div>)}
        <div className="operations-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setLines((current) => [...current, { insumo_id: '', cantidad: '', costo_unitario: '' }])} disabled={purchaseUncertain}>Añadir insumo</button>
          <strong>Total estimado: Bs {estimatedTotal.toFixed(2)}</strong>
          <button className="btn btn-primary" type="submit" disabled={creating || !suppliers.some((supplier) => supplier.activo) || !ingredients.length}>{creating ? 'Guardando…' : purchaseUncertain ? 'Reintentar mismo envío' : 'Crear borrador'}</button>
        </div>
      </form>
    </section>}
    <section className="card col-12">
      <div className="card-header"><span>Historial de compras</span></div>
      {loading ? <p role="status">Cargando compras…</p> : error ? <p className="cell-muted">Compras no disponibles.</p> : <>
        <div className="filter-bar">
          <input className="search-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar proveedor o insumo"/>
          <select aria-label="Filtrar compras por estado" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="todos">Todos los estados</option><option value="borrador">Borrador</option><option value="parcial">Parcial</option><option value="recibida">Recibida</option><option value="anulada">Anulada</option>
          </select>
        </div>
        {!visiblePurchases.length ? <p className="cell-muted">{purchases.length ? 'Sin resultados para el filtro.' : 'No hay compras registradas.'}</p> :
        <div className="purchase-list">{visiblePurchases.map((purchase) => <article className="purchase-card" key={purchase.id}>
          <div className="purchase-heading"><div><strong>{purchase.proveedores?.nombre || 'Proveedor'}</strong><span>{new Date(purchase.creado_en).toLocaleString()}</span></div><span className="badge badge-warning">{purchase.estado}</span></div>
          {purchase.observacion && <p>{purchase.observacion}</p>}
          <DataTable headings={['Insumo', 'Solicitado', 'Recibido', 'Costo', 'Acción']} empty="">
            {(purchase.detalle_compra || []).map((line) => {
              const remaining = Number(line.cantidad_solicitada) - Number(line.cantidad_recibida)
              return <tr key={line.id}><td>{line.insumos?.nombre || 'Insumo'}</td><td>{Number(line.cantidad_solicitada)} {line.insumos?.unidad}</td>
                <td>{Number(line.cantidad_recibida)}</td><td>Bs {Number(line.costo_unitario).toFixed(2)}</td>
                <td>{canManage && remaining > 0 && purchase.estado !== 'anulada'
                  ? <button className="btn btn-secondary btn-sm" onClick={() => receiveLine(purchase, line)}>Recibir</button>
                  : remaining > 0 ? 'Pendiente' : 'Completo'}</td></tr>
            })}
          </DataTable>
        </article>)}</div>}</>}
    </section>
  </>
}

export function OrderManagement({ profile, notify, openDialog }) {
  const [orders, setOrders] = useState([])
  const [variants, setVariants] = useState([])
  const [lines, setLines] = useState([])
  const [discount, setDiscount] = useState('0')
  const [discountReason, setDiscountReason] = useState('')
  const [saleKey, setSaleKey] = useState(() => crypto.randomUUID())
  const [saleUncertain, setSaleUncertain] = useState(false)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('todos')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const canSell = profile.rol === 'admin'
  const canPrepare = ['admin', 'cocina'].includes(profile.rol)

  const reload = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true)
    try {
      const [nextOrders, nextVariants] = await Promise.all([listOrders(), listActiveVariants()])
      setOrders(nextOrders)
      setVariants(nextVariants)
      setError('')
    } catch (loadError) { setError(`No se pudieron cargar pedidos: ${loadError.message}`) }
    finally { if (showLoading) setLoading(false) }
  }, [])
  useEffect(() => {
    let active = true
    Promise.all([listOrders(), listActiveVariants()])
      .then(([nextOrders, nextVariants]) => {
        if (!active) return
        setOrders(nextOrders)
        setVariants(nextVariants)
        setError('')
      })
      .catch((loadError) => { if (active) setError(`No se pudieron cargar pedidos: ${loadError.message}`) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const subtotal = useMemo(() => lines.reduce((sum, line) => {
    const variant = variants.find((item) => item.id === line.variante_id)
    return sum + (variant ? Number(variant.precio) * Number(line.cantidad || 0) : 0)
  }, 0), [lines, variants])
  const visibleOrders = orders.filter((order) =>
    (statusFilter === 'todos' || order.estado === statusFilter) &&
    `${order.id} ${order.estado} ${(order.detalle_pedido || []).map((line) => line.producto_nombre_snapshot).join(' ')}`
      .toLocaleLowerCase().includes(query.toLocaleLowerCase()))

  function addLine() {
    const first = variants[0]
    if (first) setLines((current) => [...current, { variante_id: first.id, cantidad: '1' }])
  }
  async function submitSale(event) {
    event.preventDefault()
    const prepared = lines.map((line) => ({ variante_id: line.variante_id, cantidad: Number(line.cantidad) }))
    if (!prepared.length || prepared.some((line) => !line.variante_id || !Number.isInteger(line.cantidad) || line.cantidad < 1 || line.cantidad > 100)) {
      setError('Agrega al menos una pizza e indica cantidades enteras válidas.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await createSale(saleKey, prepared, Number(discount), discountReason.trim())
      setLines([])
      setDiscount('0')
      setDiscountReason('')
      setSaleKey(crypto.randomUUID())
      setSaleUncertain(false)
      await reload()
      notify('Venta confirmada e ingredientes descontados transaccionalmente.')
    } catch (saleError) {
      if (saleError.code) {
        setSaleKey(crypto.randomUUID())
        setSaleUncertain(false)
      } else setSaleUncertain(true)
      setError(`No se pudo confirmar la venta: ${saleError.message}${saleError.code ? '' : ' Reintenta la misma solicitud; sus datos quedaron bloqueados para evitar duplicados.'}`)
    }
    finally { setSaving(false) }
  }
  function cancel(order) {
    openDialog({
      title: `Anular pedido ${order.id.slice(0, 8)}`,
      fields: [{ name: 'motivo', label: 'Motivo (mínimo 5 caracteres)', required: true }],
      onSave: async ({ motivo }) => {
        if (motivo.trim().length < 5) throw new Error('El motivo debe tener al menos 5 caracteres.')
        await cancelOrder(order.id, motivo.trim())
        await reload()
        notify('Pedido anulado; se revirtió el consumo porque aún no estaba en preparación.')
      },
    })
  }
  function printReceipt(order) {
    const printWindow = window.open('', '_blank')
    if (!printWindow) {
      notify('El navegador bloqueó el comprobante; permite ventanas emergentes para imprimir.')
      return
    }
    printWindow.opener = null
    const doc = printWindow.document
    doc.title = `Comprobante ${order.id.slice(0, 8)}`
    const heading = doc.createElement('h1')
    heading.textContent = 'Artisan Hearth · Comprobante'
    const identifier = doc.createElement('p')
    identifier.textContent = `Pedido: ${order.id}`
    const date = doc.createElement('p')
    date.textContent = new Date(order.creado_en).toLocaleString()
    const table = doc.createElement('table')
    table.border = '1'
    for (const line of order.detalle_pedido || []) {
      const row = table.insertRow()
      for (const value of [
        `${line.producto_nombre_snapshot} · ${line.variante_nombre_snapshot}`,
        line.cantidad,
        `Bs ${Number(line.precio_unitario_snapshot).toFixed(2)}`,
        `Bs ${Number(line.subtotal).toFixed(2)}`,
      ]) row.insertCell().textContent = String(value)
    }
    const total = doc.createElement('strong')
    total.textContent = `Total: Bs ${Number(order.total).toFixed(2)}`
    doc.body.append(heading, identifier, date, table, total)
    printWindow.focus()
    printWindow.print()
  }

  return <>
    <PageHeader title="Pedidos y ventas" subtitle="El servidor recalcula importes, valida stock y registra el consumo en una única transacción."/>
    {error && <section className="card col-12"><p className="form-error" role="alert">{error}</p><button className="btn btn-secondary" onClick={() => void reload()}>Reintentar</button></section>}
    {canSell && <section className="card col-12">
      <div className="card-header"><span>Registrar venta</span></div>
      {!variants.length && !loading && <p className="cell-muted">Configura productos, variantes activas y recetas completas antes de vender.</p>}
      <form onSubmit={submitSale}>
        {lines.map((line, index) => <div className="operation-line" key={index}>
          <label>Pizza / tamaño<select value={line.variante_id} onChange={(event) => setLines((current) => current.map((value, position) => position === index ? { ...value, variante_id: event.target.value } : value))} disabled={saleUncertain}>
            {variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.productos.nombre} · {variant.nombre} · Bs {Number(variant.precio).toFixed(2)}</option>)}
          </select></label>
          <label>Cantidad<input type="number" min="1" max="100" step="1" value={line.cantidad} onChange={(event) => setLines((current) => current.map((value, position) => position === index ? { ...value, cantidad: event.target.value } : value))} disabled={saleUncertain}/></label>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLines((current) => current.filter((_, position) => position !== index))} disabled={saleUncertain}>Quitar</button>
        </div>)}
        <div className="form-row">
          <div className="form-group"><label htmlFor="sale-discount">Descuento autorizado (Bs)</label><input id="sale-discount" type="number" min="0" max={subtotal} step="0.01" value={discount} onChange={(event) => setDiscount(event.target.value)} disabled={!lines.length || saleUncertain}/></div>
          <div className="form-group"><label htmlFor="sale-discount-reason">Justificación del descuento</label><input id="sale-discount-reason" value={discountReason} onChange={(event) => setDiscountReason(event.target.value)} minLength="5" disabled={Number(discount) <= 0 || saleUncertain}/></div>
        </div>
        <div className="operations-actions">
          <button type="button" className="btn btn-secondary" onClick={addLine} disabled={!variants.length || saleUncertain}>Añadir pizza</button>
          <strong>Total estimado: Bs {Math.max(0, subtotal - Number(discount || 0)).toFixed(2)}</strong>
          <button className="btn btn-primary" type="submit" disabled={saving || !lines.length}>{saving ? 'Confirmando…' : saleUncertain ? 'Reintentar misma venta' : 'Confirmar venta y descontar stock'}</button>
        </div>
      </form>
    </section>}
    <section className="card col-12">
      <div className="card-header"><span>Historial de pedidos</span></div>
      {loading ? <p role="status">Cargando pedidos…</p> : <>
        <div className="filter-bar">
          <input className="search-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar pedido, producto o estado"/>
          <select aria-label="Filtrar pedidos por estado" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="todos">Todos los estados</option><option value="confirmado">Confirmado</option><option value="preparando">Preparando</option><option value="listo">Listo</option><option value="anulado">Anulado</option>
          </select>
        </div>
        {!visibleOrders.length ? <p className="cell-muted">{orders.length ? 'Sin resultados para el filtro.' : 'No hay pedidos registrados.'}</p> :
        <DataTable headings={['Fecha', 'Pedido', 'Productos', 'Subtotal', 'Descuento', 'Total', 'Estado', 'Acciones']}>
          {visibleOrders.map((order) => <tr key={order.id}>
            <td>{new Date(order.creado_en).toLocaleString()}</td><td className="cell-mono">{order.id.slice(0, 8)}</td>
            <td>{(order.detalle_pedido || []).map((line) => `${line.cantidad} × ${line.producto_nombre_snapshot} ${line.variante_nombre_snapshot}`).join(', ')}</td>
            <td>Bs {Number(order.subtotal).toFixed(2)}</td><td>Bs {Number(order.descuento).toFixed(2)}</td><td>Bs {Number(order.total).toFixed(2)}</td>
            <td>{order.estado}</td><td className="operation-actions">
              <button className="btn btn-ghost btn-sm" onClick={() => printReceipt(order)}>Comprobante</button>
              {canPrepare && order.estado === 'confirmado' && <button className="btn btn-secondary btn-sm" onClick={async () => { try { await updateOrderStatus(order.id, 'preparando'); await reload() } catch (e) { notify(`No se pudo actualizar: ${e.message}`) } }}>Preparar</button>}
              {canPrepare && order.estado === 'preparando' && <button className="btn btn-secondary btn-sm" onClick={async () => { try { await updateOrderStatus(order.id, 'listo'); await reload() } catch (e) { notify(`No se pudo actualizar: ${e.message}`) } }}>Listo</button>}
              {canSell && order.estado === 'confirmado' && <button className="btn btn-secondary btn-sm" onClick={() => cancel(order)}>Anular</button>}
            </td>
          </tr>)}
        </DataTable>}
      </>}
    </section>
  </>
}

function saveCsv(filename, headers, rows) {
  const blob = new Blob([`\uFEFF${toCsv(headers, rows)}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function todayString() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function ReportsManagement({ profile }) {
  const [from, setFrom] = useState(todayString)
  const [to, setTo] = useState(todayString)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function load(event) {
    event?.preventDefault()
    setLoading(true)
    setError('')
    try { setData(await listReportData(from, to)) }
    catch (loadError) { setError(`No se pudieron generar los reportes: ${loadError.message}`) }
    finally { setLoading(false) }
  }
  const validOrders = useMemo(() => (data?.orders || []).filter((order) => order.estado !== 'anulado'), [data])
  const sales = validOrders.reduce((sum, order) => sum + Number(order.total), 0)
  const purchases = (data?.purchases || []).reduce((sum, purchase) =>
    sum + (purchase.detalle_compra || []).reduce((subtotal, line) =>
      subtotal + (line.detalle_recepcion_compra || []).reduce((lineTotal, receipt) =>
        lineTotal + Number(receipt.cantidad) * Number(receipt.costo_unitario), 0), 0), 0)
  const inventoryValue = (data?.ingredients || []).reduce((sum, ingredient) =>
    sum + Number(ingredient.stock) * Number(ingredient.costo_unitario || 0), 0)
  const costIsComplete = validOrders.every((order) => (order.detalle_pedido || []).every((line) => line.costo_unitario_snapshot != null))
  const productionCost = validOrders.reduce((sum, order) => sum + (order.detalle_pedido || [])
    .reduce((orderCost, line) => orderCost + Number(line.costo_unitario_snapshot || 0) * Number(line.cantidad), 0), 0)
  const ingredientUsage = new Map()
  for (const row of data?.ingredientUsage || []) {
    const name = row.insumos?.nombre || 'Insumo'
    ingredientUsage.set(name, (ingredientUsage.get(name) || 0) + Number(row.cantidad))
  }
  const topProducts = useMemo(() => {
    const totals = new Map()
    for (const order of validOrders) {
      for (const line of order.detalle_pedido || []) {
        const name = `${line.producto_nombre_snapshot} ${line.variante_nombre_snapshot}`
        totals.set(name, (totals.get(name) || 0) + Number(line.cantidad))
      }
    }
    return [...totals].sort((a, b) => b[1] - a[1]).slice(0, 10)
  }, [validOrders])

  return <>
    <PageHeader title="Reportes" subtitle="Consultas agregadas sobre pedidos, compras y existencias reales."/>
    <section className="card col-12">
      {profile.rol !== 'admin' ? <p className="cell-muted">Solo administración puede consultar reportes de ventas y consumo.</p> : <>
      <form className="report-filters" onSubmit={load}>
        <label>Desde<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} required/></label>
        <label>Hasta<input type="date" value={to} onChange={(event) => setTo(event.target.value)} required/></label>
        <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? 'Consultando…' : 'Generar reporte'}</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!data && !error && <p role="status">Selecciona un intervalo para consultar reportes.</p>}
      {data && <>
        <div className="kpi-row report-kpis">
          <article className="card kpi-card"><span className="kpi-label">Ventas netas</span><strong className="kpi-value">Bs {sales.toFixed(2)}</strong><span className="kpi-foot">{validOrders.length} pedidos, excluye anulados</span></article>
          <article className="card kpi-card"><span className="kpi-label">Compras recibidas</span><strong className="kpi-value">Bs {purchases.toFixed(2)}</strong><span className="kpi-foot">{data.purchases.length} órdenes del período</span></article>
          <article className="card kpi-card"><span className="kpi-label">Valor estimado de existencias</span><strong className="kpi-value">Bs {inventoryValue.toFixed(2)}</strong><span className="kpi-foot">Stock activo actual</span></article>
          <article className="card kpi-card"><span className="kpi-label">Margen estimado</span><strong className="kpi-value">{costIsComplete ? `Bs ${(sales - productionCost).toFixed(2)}` : 'Incompleto'}</strong><span className="kpi-foot">{costIsComplete ? 'Ventas netas menos costo capturado' : 'Faltan costos de receta en ventas'}</span></article>
          <article className="card kpi-card"><span className="kpi-label">Movimientos consultados</span><strong className="kpi-value">{data.movements.length}</strong><span className="kpi-foot">Máximo 1,000 en el período</span></article>
        </div>
        <div className="report-export">
          <button className="btn btn-secondary" onClick={() => saveCsv('reporte-ventas.csv', ['Pedido', 'Fecha', 'Estado', 'Subtotal', 'Descuento', 'Total'], data.orders.map((order) => [order.id, order.creado_en, order.estado, order.subtotal, order.descuento, order.total]))}>Exportar ventas CSV</button>
          <button className="btn btn-secondary" onClick={() => saveCsv('reporte-inventario.csv', ['Insumo', 'Unidad', 'Stock', 'Mínimo', 'Costo unitario'], data.ingredients.map((item) => [item.nombre, item.unidad, item.stock, item.stock_minimo, item.costo_unitario]))}>Exportar inventario CSV</button>
          <button className="btn btn-secondary" onClick={() => saveCsv('reporte-movimientos.csv', ['Fecha', 'Insumo', 'Tipo', 'Antes', 'Después', 'Motivo'], data.movements.map((item) => [item.creado_en, item.insumos?.nombre, item.tipo, item.cantidad_anterior, item.cantidad_nueva, item.motivo]))}>Exportar movimientos CSV</button>
        </div>
        <h2 className="section-title">Productos más vendidos</h2>
        {topProducts.length ? <ol>{topProducts.map(([name, count]) => <li key={name}>{name}: {count}</li>)}</ol> : <p className="cell-muted">No hay ventas en el intervalo seleccionado.</p>}
        <h2 className="section-title">Ingredientes más utilizados</h2>
        {ingredientUsage.size ? <ol>{[...ingredientUsage].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, quantity]) => <li key={name}>{name}: {quantity}</li>)}</ol> : <p className="cell-muted">No hay consumo registrado en el intervalo.</p>}
      </>}
      </>}
    </section>
  </>
}

export function BusinessSettings({ profile, notify }) {
  const [values, setValues] = useState({ nombre: '', telefono: '', direccion: '', moneda: 'BOB', zona_horaria: 'America/La_Paz' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (profile.rol !== 'admin') return undefined
    let active = true
    getBusinessConfig()
      .then((config) => { if (active && config) setValues({ nombre: config.nombre, telefono: config.telefono || '', direccion: config.direccion || '', moneda: config.moneda, zona_horaria: config.zona_horaria }) })
      .catch((loadError) => { if (active) setError(`No se pudo cargar la configuración: ${loadError.message}`) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [profile.rol])

  async function submit(event) {
    event.preventDefault()
    if (profile.rol !== 'admin') return
    setSaving(true)
    setError('')
    try {
      await saveBusinessConfig(values)
      notify('Configuración persistida.')
    } catch (saveError) { setError(`No se pudo guardar la configuración: ${saveError.message}`) }
    finally { setSaving(false) }
  }
  function update(field, value) { setValues((current) => ({ ...current, [field]: value })) }

  return <>
    <PageHeader title="Configuración" subtitle="Datos del negocio usados por los reportes; no contiene credenciales ni secretos."/>
    <section className="card col-12">
      {profile.rol !== 'admin' ? <p className="cell-muted">Solo un administrador puede consultar o cambiar la configuración.</p> : loading ? <p role="status">Cargando configuración…</p> : <>
        {error && <p className="form-error" role="alert">{error}</p>}
        <form onSubmit={submit}>
          <div className="form-row">
            <div className="form-group"><label htmlFor="business-name">Nombre del negocio</label><input id="business-name" value={values.nombre} onChange={(event) => update('nombre', event.target.value)} maxLength="120" required/></div>
            <div className="form-group"><label htmlFor="business-phone">Teléfono</label><input id="business-phone" value={values.telefono} onChange={(event) => update('telefono', event.target.value)}/></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label htmlFor="business-address">Dirección</label><input id="business-address" value={values.direccion} onChange={(event) => update('direccion', event.target.value)}/></div>
            <div className="form-group"><label htmlFor="business-currency">Moneda ISO</label><select id="business-currency" value={values.moneda} onChange={(event) => update('moneda', event.target.value)}><option value="BOB">BOB - Boliviano</option><option value="USD">USD - Dólar</option><option value="EUR">EUR - Euro</option></select></div>
          </div>
          <div className="form-group"><label htmlFor="business-timezone">Zona horaria</label><input id="business-timezone" value={values.zona_horaria} onChange={(event) => update('zona_horaria', event.target.value)} required/></div>
          <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar configuración'}</button>
        </form>
      </>}
    </section>
  </>
}

export function AccessInformation({ profile, email }) {
  return <>
    <PageHeader title="Usuarios y permisos" subtitle="El rol efectivo se valida en Supabase; no se asignan permisos desde el navegador."/>
    <section className="card col-12">
      <h2 className="section-title">Sesión actual</h2>
      <p><strong>Cuenta:</strong> {email}</p>
      <p><strong>Rol:</strong> {profile.rol}</p>
      <p><strong>Ajustes de inventario:</strong> {profile.puede_ajustar ? 'Permitidos' : 'No permitidos'}</p>
      <p className="card-subtext">La creación de cuentas y la asignación del primer administrador permanecen fuera del cliente público. Para evitar elevación de privilegios, este panel no crea usuarios ni cambia roles.</p>
    </section>
    <section className="card col-12">
      <h2 className="section-title">Permisos aplicados por módulo</h2>
      <ul className="permission-list">
        <li>Administración: catálogo, recetas, ventas, descuentos, anulaciones y configuración.</li>
        <li>Almacén: proveedores, compras, recepciones y ajustes autorizados.</li>
        <li>Cocina: lectura del menú y pedidos, con transiciones de preparación permitidas.</li>
      </ul>
    </section>
  </>
}
