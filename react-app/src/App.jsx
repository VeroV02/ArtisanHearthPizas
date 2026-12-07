import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import useAuth from './contexts/useAuth'
import LoginScreen from './components/LoginScreen'
import Catalog from './components/Catalog'
import { adjustIngredientStock, annulInventoryMovement, deactivateIngredient, listIngredients, listInventoryMovements, saveIngredient } from './services/inventory'
import { getDashboardSummary } from './services/operations'
import './legacy.css'
import './operations.css'

const SupplierManagement = lazy(() => import('./components/Operations').then((module) => ({ default: module.SupplierManagement })))
const PurchaseManagement = lazy(() => import('./components/Operations').then((module) => ({ default: module.PurchaseManagement })))
const OrderManagement = lazy(() => import('./components/Operations').then((module) => ({ default: module.OrderManagement })))
const ReportsManagement = lazy(() => import('./components/Operations').then((module) => ({ default: module.ReportsManagement })))
const BusinessSettings = lazy(() => import('./components/Operations').then((module) => ({ default: module.BusinessSettings })))
const AccessInformation = lazy(() => import('./components/Operations').then((module) => ({ default: module.AccessInformation })))

const pages = [
  { id: 'dashboard', label: 'Dashboard', icon: '📊', title: 'Panel de Control', href: '/' },
  { id: 'ventas', label: 'Menú y productos', icon: '🍕', title: 'Menú y productos', href: '/ventas' },
  { id: 'inventario', label: 'Inventario & Stock', icon: '📦', title: 'Inventario & Ingredientes', href: '/inventario' },
  { id: 'proveedores', label: 'Proveedores', icon: '🚚', title: 'Proveedores', href: '/proveedores' },
  { id: 'compras', label: 'Compras', icon: '🧾', title: 'Compras y recepción', href: '/compras' },
  { id: 'pedidos', label: 'Pedidos y ventas', icon: '🛒', title: 'Pedidos y ventas', href: '/pedidos' },
  { id: 'reportes', label: 'Reportes', icon: '📈', title: 'Reportes', href: '/reportes' },
  { id: 'personal', label: 'Usuarios y permisos', icon: '👥', title: 'Usuarios y permisos', href: '/personal' },
  { id: 'configuracion', label: 'Configuración', icon: '⚙️', title: 'Configuración', href: '/configuracion' },
]

function Button({ children, kind = 'secondary', small = false, ...props }) {
  const { className = '', ...buttonProps } = props
  return <button className={`btn btn-${kind}${small ? ' btn-sm' : ''}${className ? ` ${className}` : ''}`} {...buttonProps}>{children}</button>
}

function Badge({ children, kind = 'success' }) { return <span className={`badge badge-${kind}`}>{children}</span> }

function canAccessPage(pageId, role) {
  if (['proveedores', 'compras'].includes(pageId)) return ['admin', 'almacen'].includes(role)
  if (pageId === 'reportes' || pageId === 'configuracion') return role === 'admin'
  if (pageId === 'pedidos') return ['admin', 'almacen', 'cocina'].includes(role)
  return true
}

function Sidebar({ current, expanded, onToggle, onNavigate, email, role, onSignOut }) {
  const visiblePages = pages.filter((page) => canAccessPage(page.id, role))
  return <aside className={`sidebar${expanded ? ' expanded' : ''}`}>
    <div>
      <button className="sidebar-header" onClick={onToggle} aria-label="Fijar o liberar menú">
        <span className="logo-mark">AH</span><span className="brand-info"><span className="brand-title">Artisan Hearth</span><span className="brand-subtitle">Pizzeria Management</span></span>
      </button>
      <ul className="nav-list">{visiblePages.map((page) => <li key={page.id} className={`nav-item${current === page.id ? ' active' : ''}`}>
        <a href={page.href} aria-current={current === page.id ? 'page' : undefined} onClick={(event) => { event.preventDefault(); onNavigate(page.id) }}><span className="nav-icon">{page.icon}</span><span className="nav-text">{page.label}</span></a>
      </li>)}</ul>
    </div>
    <div className="badge-status"><span className="status-dot"/><span className="status-text">{email} · {role}</span><button className="btn btn-ghost btn-sm" onClick={onSignOut}>Salir</button></div>
  </aside>
}

function Header({ title, subtitle, children }) {
  return <header className="header-bar"><div><h1 className="main-title">{title}</h1><p className="main-subtitle">{subtitle}</p></div>{children && <div className="header-actions">{children}</div>}</header>
}

function Card({ children, className = '' }) { return <section className={`card ${className}`}>{children}</section> }
function CardHeading({ children, action }) { return <><div className="card-header"><span>{children}</span>{action}</div></> }
function Table({ headings, children }) { return <div className="table-scroll"><table className="data-table"><thead><tr>{headings.map((heading) => <th key={heading}>{heading}</th>)}</tr></thead><tbody>{children}</tbody></table></div> }
function KpiCard({ label, value, note, accent = 'var(--primary)', className = '', valueClassName = '' }) {
  return <Card className={`kpi-card ${className}`} style={{ '--kpi-accent': accent }}><span className="kpi-label">{label}</span><span className={`kpi-value ${valueClassName}`}>{value}</span><span className="kpi-foot">{note}</span></Card>
}
function Dashboard({ profile, onNavigate }) {
  const [ingredients, setIngredients] = useState([])
  const [movements, setMovements] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [business, setBusiness] = useState(null)
  const [businessLoading, setBusinessLoading] = useState(true)
  const [businessError, setBusinessError] = useState('')
  const canViewMovements = ['admin', 'almacen'].includes(profile.rol)

  useEffect(() => {
    let active = true
    Promise.all([
      listIngredients(),
      canViewMovements ? listInventoryMovements() : Promise.resolve([]),
    ])
      .then(([nextIngredients, nextMovements]) => {
        if (!active) return
        setIngredients(nextIngredients)
        setMovements(nextMovements)
      })
      .catch((loadError) => {
        if (active) setError(`No se pudo cargar el panel: ${loadError.message}`)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [canViewMovements])

  useEffect(() => {
    let active = true
    getDashboardSummary()
      .then((summary) => { if (active) setBusiness(summary) })
      .catch((loadError) => { if (active) setBusinessError(`Indicadores de ventas y compras no disponibles: ${loadError.message}`) })
      .finally(() => { if (active) setBusinessLoading(false) })
    return () => { active = false }
  }, [])

  const criticalIngredients = ingredients
    .filter((item) => inventoryStatus(Number(item.stock), Number(item.stock_minimo)).label === 'Crítico')
    .slice(0, 5)
  const criticalCount = ingredients
    .filter((item) => inventoryStatus(Number(item.stock), Number(item.stock_minimo)).label === 'Crítico').length
  const stockValue = ingredients.reduce((sum, item) => sum + Number(item.stock) * Number(item.costo_unitario || 0), 0)

  return <>
    <Header title="Panel de Control" subtitle="Indicadores de inventario consultados en Supabase; ventas y compras se muestran cuando el esquema operativo esté disponible."><Button onClick={() => onNavigate('inventario')}>📦 Abrir Inventario</Button></Header>
    {error && <Card className="col-12"><p className="form-error" role="alert">{error}</p></Card>}
    {businessError && <Card className="col-12"><p className="form-error" role="alert">{businessError}</p><p className="card-subtext">El resumen de operaciones requiere que el esquema operativo esté aplicado en Supabase.</p></Card>}
    <section className="kpi-row">
      <KpiCard label="Ventas de hoy" value={businessLoading ? '…' : business ? `Bs ${Number(business.ventas_hoy).toFixed(2)}` : '—'} note="Pedidos no anulados"/>
      <KpiCard label="Ventas semanales" value={businessLoading ? '…' : business ? `Bs ${Number(business.ventas_semana).toFixed(2)}` : '—'} note="Desde el lunes"/>
      <KpiCard label="Ventas mensuales" value={businessLoading ? '…' : business ? `Bs ${Number(business.ventas_mes).toFixed(2)}` : '—'} note="Mes calendario"/>
      <KpiCard label="Pedidos pendientes" value={businessLoading ? '…' : business ? business.pedidos_pendientes : '—'} note="Confirmados o preparando" accent="var(--tertiary)"/>
    </section>
    <div className="grid-container">
      <Card className="col-6"><CardHeading>Productos más vendidos del mes</CardHeading>
        {businessLoading ? <p role="status">Cargando resumen…</p> : (business?.productos_mas_vendidos || []).length
          ? <ol>{business.productos_mas_vendidos.map((item) => <li key={item.nombre}>{item.nombre}: {item.cantidad}</li>)}</ol>
          : <p className="cell-muted">No hay ventas registradas este mes.</p>}
      </Card>
      <Card className="col-6"><CardHeading>Compras recientes</CardHeading>
        {businessLoading ? <p role="status">Cargando compras…</p> : (business?.compras_recientes || []).length
          ? <ul>{business.compras_recientes.map((purchase) => <li key={purchase.id}>{purchase.proveedor} · {purchase.estado} · {new Date(purchase.creado_en).toLocaleDateString()}</li>)}</ul>
          : <p className="cell-muted">No hay compras registradas.</p>}
        <p className="card-subtext">Margen estimado del mes: {business?.margen_mes_estimado == null ? 'no disponible (faltan costos capturados o ventas)' : `Bs ${Number(business.margen_mes_estimado).toFixed(2)}`}</p>
      </Card>
    </div>
    <section className="kpi-row">
      <KpiCard label="Insumos activos" value={loading ? '…' : error ? '—' : ingredients.length} note="Existencias registradas"/>
      <KpiCard label="Insumos críticos" value={loading ? '…' : error ? '—' : criticalCount} note="Por debajo del stock mínimo" accent="var(--tertiary)"/>
      <KpiCard label="Valor estimado del inventario" value={loading ? '…' : error ? '—' : `Bs ${stockValue.toFixed(2)}`} note="Existencia × costo unitario" accent="var(--secondary)"/>
      <KpiCard label="Movimientos recientes" value={loading ? '…' : error ? '—' : canViewMovements ? movements.length : '—'} note={canViewMovements ? 'Máximo 100 consultados' : 'No disponible para este rol'}/>
    </section>
    <div className="grid-container">
      <Card className="col-7">
        <CardHeading>Alertas de existencias</CardHeading>
        <p className="card-subtext">Insumos cuyo stock está por debajo del mínimo configurado.</p>
        {loading ? <p role="status">Cargando existencias…</p> : error ? <p className="cell-muted">Existencias no disponibles.</p> : <Table headings={['Ingrediente', 'Existencia', 'Mínimo', 'Estado']}>
          {criticalIngredients.map((item) => <tr className="row-critical" key={item.id}>
            <td><strong>{item.nombre}</strong></td>
            <td className="cell-mono">{Number(item.stock)} {item.unidad}</td>
            <td className="cell-mono">{Number(item.stock_minimo)} {item.unidad}</td>
            <td><Badge kind="alert">Crítico</Badge></td>
          </tr>)}
          {!criticalIngredients.length && <tr><td colSpan="4" className="cell-muted">{ingredients.length ? 'No hay insumos bajo el mínimo.' : 'No hay insumos registrados.'}</td></tr>}
        </Table>}
      </Card>
      <Card className="col-5">
        <CardHeading>Actividad de inventario</CardHeading>
        {!canViewMovements ? <p className="cell-muted">El historial no está habilitado para este rol.</p> : error ? <p className="cell-muted">Historial no disponible.</p> : <Table headings={['Fecha', 'Insumo', 'Tipo']}>
          {movements.slice(0, 5).map((movement) => <tr key={movement.id}>
            <td>{new Date(movement.creado_en).toLocaleString()}</td>
            <td>{movement.insumos?.nombre || 'Insumo'}</td>
            <td>{movement.tipo}</td>
          </tr>)}
          {!loading && !movements.length && <tr><td colSpan="3" className="cell-muted">Todavía no hay movimientos.</td></tr>}
        </Table>}
      </Card>
      <Card className="col-12">
        <CardHeading>Operaciones disponibles</CardHeading>
        <p className="card-subtext">Catálogo, inventario, proveedores, compras, ventas y reportes consultan datos reales de Supabase.</p>
        <Button onClick={() => onNavigate('ventas')}>Abrir ventas y menú</Button>
      </Card>
    </div>
  </>
}

function FilterBar({ value, onSearch, items, active, onSelect, placeholder }) {
  return <div className="filter-bar"><input className="search-input" value={value} onChange={(event) => onSearch(event.target.value)} placeholder={placeholder}/><div className="category-pills">{items.map((item) => <button key={item} className={`pill${active === item ? ' active' : ''}`} onClick={() => onSelect(item)}>{item}</button>)}</div></div>
}

function inventoryStatus(stock, minimum) {
  if (minimum === 0 || stock > minimum * 1.25) return { label: 'Óptimo', kind: 'success', rowClass: '' }
  if (stock < minimum) return { label: 'Crítico', kind: 'alert', rowClass: 'row-critical' }
  return { label: 'Moderado', kind: 'warning', rowClass: '' }
}

function fetchInventoryData(canViewMovements) {
  return Promise.all([
    listIngredients(),
    canViewMovements ? listInventoryMovements() : Promise.resolve([]),
  ])
}

function Inventory({ notify, openDialog, profile }) {
  const [ingredients, setIngredients] = useState([])
  const [movements, setMovements] = useState([])
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('Todos')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const canManage = profile.rol === 'admin' || (profile.rol === 'almacen' && profile.puede_ajustar)
  const canViewMovements = ['admin', 'almacen'].includes(profile.rol)
  const categoriesForFilter = ['Todos', ...new Set(ingredients.map((item) => item.categoria).filter(Boolean))]

  const reload = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true)
    try {
      const [nextIngredients, nextMovements] = await fetchInventoryData(canViewMovements)
      setIngredients(nextIngredients)
      setMovements(nextMovements)
      setError('')
    } catch (loadError) {
      setError(`No se pudo cargar el inventario: ${loadError.message}`)
    } finally {
      if (showLoading) setLoading(false)
    }
  }, [canViewMovements])

  useEffect(() => {
    let active = true
    fetchInventoryData(canViewMovements)
      .then(([nextIngredients, nextMovements]) => {
        if (!active) return
        setIngredients(nextIngredients)
        setMovements(nextMovements)
        setError('')
      })
      .catch((loadError) => {
        if (active) setError(`No se pudo cargar el inventario: ${loadError.message}`)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [canViewMovements])

  function ingredientValues(data) {
    const nombre = data.nombre.trim()
    const unidad = data.unidad.trim()
    const stockMinimo = Number(data.stock_minimo)
    const stockInicial = data.stock_inicial === undefined ? 0 : Number(data.stock_inicial)
    const costo = data.costo_unitario.trim() === '' ? null : Number(data.costo_unitario)
    if (!nombre || !unidad || !Number.isFinite(stockMinimo) || stockMinimo < 0 ||
      !Number.isFinite(stockInicial) || stockInicial < 0 ||
      (costo !== null && (!Number.isFinite(costo) || costo < 0))) {
      throw new Error('Revisa el nombre, la unidad, las existencias, el stock mínimo y el costo.')
    }
    return {
      nombre,
      categoria: data.categoria.trim() || null,
      unidad,
      stock_minimo: stockMinimo,
      costo_unitario: costo,
      proveedor: data.proveedor.trim() || null,
      stockInicial,
    }
  }

  function editIngredient(item = null) {
    openDialog({
      title: item ? `Editar: ${item.nombre}` : 'Nuevo insumo',
      fields: [
        { name: 'nombre', label: 'Ingrediente', required: true, value: item?.nombre || '' },
        { name: 'categoria', label: 'Categoría', value: item?.categoria || '' },
        { name: 'unidad', label: 'Unidad de medida', required: true, value: item?.unidad || '' },
        ...(!item ? [{ name: 'stock_inicial', label: 'Stock inicial', type: 'number', min: '0', step: '0.001', required: true, value: 0 }] : []),
        { name: 'stock_minimo', label: 'Stock mínimo', type: 'number', min: '0', step: '0.001', required: true, value: item?.stock_minimo ?? 0 },
        { name: 'costo_unitario', label: 'Costo por unidad', type: 'number', min: '0', step: '0.01', value: item?.costo_unitario ?? '' },
        { name: 'proveedor', label: 'Proveedor', value: item?.proveedor || '' },
      ],
      onSave: async (data) => {
        const values = ingredientValues(data)
        const { stockInicial, ...ingredient } = values
        await saveIngredient(ingredient, item?.id || null, stockInicial)
        await reload()
        notify(item ? 'Insumo actualizado.' : 'Insumo creado; el stock inicial quedó registrado en el historial.')
      },
    })
  }

  function adjustStock(item) {
    openDialog({
      title: `Ajustar existencias: ${item.nombre}`,
      fields: [
        { name: 'cantidad', label: `Cantidad real (${item.unidad})`, type: 'number', min: '0', step: '0.001', required: true, value: item.stock },
        { name: 'motivo', label: 'Motivo (mínimo 5 caracteres)', required: true },
      ],
      onSave: async ({ cantidad, motivo }) => {
        const quantity = Number(cantidad)
        if (!Number.isFinite(quantity) || quantity < 0 || motivo.trim().length < 5) {
          throw new Error('La cantidad debe ser válida y el motivo debe tener al menos 5 caracteres.')
        }
        await adjustIngredientStock(item.id, quantity, motivo.trim())
        await reload()
        notify(`Existencias de ${item.nombre} ajustadas y auditadas.`)
      },
    })
  }

  function correctMovement(movement) {
    const item = ingredients.find((ingredient) => ingredient.id === movement.insumo_id)
    if (!item) {
      notify('No se puede corregir: el insumo ya no está activo.')
      return
    }
    openDialog({
      title: `Corregir movimiento: ${item.nombre}`,
      fields: [
        { name: 'cantidad', label: `Cantidad correcta (${item.unidad})`, type: 'number', min: '0', step: '0.001', required: true, value: item.stock },
        { name: 'motivo', label: 'Motivo (mínimo 5 caracteres)', required: true },
      ],
      onSave: async ({ cantidad, motivo }) => {
        const quantity = Number(cantidad)
        if (!Number.isFinite(quantity) || quantity < 0 || motivo.trim().length < 5) {
          throw new Error('La cantidad debe ser válida y el motivo debe tener al menos 5 caracteres.')
        }
        await adjustIngredientStock(item.id, quantity, motivo.trim(), movement.id)
        await reload()
        notify('Corrección registrada en el historial.')
      },
    })
  }

  function annulMovement(movement) {
    openDialog({
      title: `Anular movimiento #${movement.id}`,
      fields: [{ name: 'motivo', label: 'Motivo de anulación (mínimo 5 caracteres)', required: true }],
      onSave: async ({ motivo }) => {
        if (motivo.trim().length < 5) throw new Error('El motivo debe tener al menos 5 caracteres.')
        await annulInventoryMovement(movement.id, motivo.trim())
        await reload()
        notify('Movimiento anulado y existencias revertidas.')
      },
    })
  }

  function deactivate(item) {
    openDialog({
      title: `Desactivar insumo: ${item.nombre}`,
      fields: [{ name: 'motivo', label: 'Motivo de desactivación (mínimo 5 caracteres)', required: true }],
      onSave: async ({ motivo }) => {
        if (motivo.trim().length < 5) throw new Error('El motivo debe tener al menos 5 caracteres.')
        await deactivateIngredient(item.id, motivo.trim())
        await reload()
        notify('Insumo desactivado; su historial se conserva.')
      },
    })
  }

  const filtered = ingredients.filter((item) =>
    `${item.nombre} ${item.categoria || ''} ${item.proveedor || ''}`.toLowerCase().includes(query.toLowerCase()) &&
    (category === 'Todos' || item.categoria === category))
  const criticalCount = ingredients.filter((item) => inventoryStatus(Number(item.stock), Number(item.stock_minimo)).label === 'Crítico').length
  const moderateCount = ingredients.filter((item) => inventoryStatus(Number(item.stock), Number(item.stock_minimo)).label === 'Moderado').length
  const stockValue = ingredients.reduce((sum, item) => sum + Number(item.stock) * Number(item.costo_unitario || 0), 0)

  return <>
    <Header title="Inventario & Ingredientes" subtitle="Datos consultados en Supabase; los ajustes de stock quedan registrados en el historial.">
      {canManage && <Button kind="primary" onClick={() => editIngredient()}>➕ Nuevo insumo</Button>}
    </Header>
    {error && <Card className="col-12"><p className="form-error" role="alert">{error}</p><Button onClick={() => void reload()}>Reintentar</Button></Card>}
    <div className="grid-container">
      <KpiCard className="col-4" label="Insumos críticos" value={loading ? '…' : error ? '—' : criticalCount} note="Stock inferior al mínimo"/>
      <KpiCard className="col-4" label="Insumos moderados" value={loading ? '…' : error ? '—' : moderateCount} note="Dentro del margen preventivo" accent="var(--tertiary)"/>
      <KpiCard className="col-4" label="Valor estimado del stock" value={loading ? '…' : error ? '—' : `Bs ${stockValue.toFixed(2)}`} note="Calculado con costo unitario" accent="var(--secondary)"/>
      <Card className="col-12">
        <CardHeading>Existencias</CardHeading>
        <p className="card-subtext">Las altas registran su stock inicial de forma auditada. Compras y recepciones actualizan existencias transaccionalmente.</p>
        <FilterBar value={query} onSearch={setQuery} items={categoriesForFilter} active={category} onSelect={setCategory} placeholder="Buscar ingrediente, categoría o proveedor…"/>
        {loading ? <p role="status">Cargando inventario…</p> : error ? <p className="cell-muted">Inventario no disponible por el error indicado arriba.</p> : <Table headings={['Ingrediente', 'Categoría', 'Existencias', 'Mínimo', 'Costo', 'Proveedor', 'Estado', 'Acciones']}>
          {filtered.map((item) => {
            const status = inventoryStatus(Number(item.stock), Number(item.stock_minimo))
            return <tr className={status.rowClass} key={item.id}>
              <td><strong>{item.nombre}</strong></td>
              <td className="cell-muted">{item.categoria || '—'}</td>
              <td className="cell-mono">{Number(item.stock)} {item.unidad}</td>
              <td className="cell-mono">{Number(item.stock_minimo)} {item.unidad}</td>
              <td className="cell-mono">{item.costo_unitario == null ? '—' : `Bs ${Number(item.costo_unitario).toFixed(2)}`}</td>
              <td>{item.proveedor || '—'}</td>
              <td><Badge kind={status.kind}>{status.label}</Badge></td>
              <td>{canManage ? <><Button small onClick={() => editIngredient(item)}>Editar</Button>{' '}<Button small onClick={() => adjustStock(item)}>Ajustar</Button>{' '}{profile.rol === 'admin' && <Button small onClick={() => deactivate(item)}>Desactivar</Button>}</> : <span className="cell-muted">Solo lectura</span>}</td>
            </tr>
          })}
          {!filtered.length && <tr><td colSpan="8" className="cell-muted">{ingredients.length ? 'Sin resultados para el filtro.' : 'No hay insumos registrados.'}</td></tr>}
        </Table>}
      </Card>
      {canViewMovements && <Card className="col-12">
        <CardHeading>Historial de movimientos</CardHeading>
        <p className="card-subtext">Últimos 100 movimientos almacenados en Supabase.</p>
        {error ? <p className="cell-muted">Historial no disponible por el error indicado arriba.</p> :
        <Table headings={['Fecha', 'Ingrediente', 'Tipo', 'Antes', 'Después', 'Motivo', 'Usuario', 'Acciones']}>
          {movements.map((movement) => <tr key={movement.id}>
            <td>{new Date(movement.creado_en).toLocaleString()}</td>
            <td>{movement.insumos?.nombre || 'Insumo'}</td>
            <td>{movement.tipo}{movement.anulado_en ? ' · Anulado' : ''}</td>
            <td className="cell-mono">{Number(movement.cantidad_anterior)}</td>
            <td className="cell-mono">{Number(movement.cantidad_nueva)}</td>
            <td>{movement.motivo}{movement.motivo_anulacion ? ` · ${movement.motivo_anulacion}` : ''}</td>
            <td className="cell-mono">{movement.usuario_id.slice(0, 8)}</td>
            <td>{canManage && !movement.anulado_en && movement.tipo !== 'anulacion' ? <>
              <Button small onClick={() => correctMovement(movement)}>Corregir</Button>{' '}
              <Button small onClick={() => annulMovement(movement)}>Anular</Button>
            </> : '—'}</td>
          </tr>)}
          {!movements.length && <tr><td colSpan="8" className="cell-muted">Todavía no hay movimientos.</td></tr>}
        </Table>}
      </Card>}
    </div>
  </>
}

function Dialog({ dialog, onClose }) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  if (!dialog) return null
  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      const data = Object.fromEntries(new FormData(event.currentTarget))
      await dialog.onSave?.(data)
      onClose()
    } catch (saveError) {
      setError(`No se pudo guardar: ${saveError.message}`)
    } finally {
      setSaving(false)
    }
  }
  return <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div className="card-header" id="dialog-title">{dialog.title}<button className="dialog-close" onClick={onClose} aria-label="Cerrar" disabled={saving}>×</button></div><form onSubmit={submit}>{dialog.fields.map((field) => <div className="form-group" key={field.name}><label htmlFor={`dialog-${field.name}`}>{field.label}</label>{field.options ? <select id={`dialog-${field.name}`} name={field.name} defaultValue={field.value ?? (typeof field.options[0] === 'string' ? field.options[0] : field.options[0].value)} required={field.required}>{field.options.map((option) => { const value = typeof option === 'string' ? option : option.value; const label = typeof option === 'string' ? option : option.label; return <option key={value} value={value}>{label}</option> })}</select> : <input id={`dialog-${field.name}`} name={field.name} type={field.type || 'text'} defaultValue={field.value ?? ''} required={field.required} min={field.min} step={field.step}/>}</div>)}{error && <p className="form-error" role="alert">{error}</p>}<div className="dialog-actions"><Button type="button" onClick={onClose} disabled={saving}>Cancelar</Button><Button kind="primary" type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button></div></form></section></div>
}

function AdminApp({ profile, email, signOut }) {
  const getCurrentPage = () => pages.find((page) => page.href === window.location.pathname.replace(/\/$/, '') || page.href === `/${window.location.pathname.split('/').filter(Boolean).pop() || ''}`)?.id || 'dashboard'
  const [current, setCurrent] = useState(getCurrentPage)
  const [expanded, setExpanded] = useState(false); const [dialog, setDialog] = useState(null); const [toast, setToast] = useState('')
  useEffect(() => { const handlePopState = () => setCurrent(getCurrentPage()); window.addEventListener('popstate', handlePopState); return () => window.removeEventListener('popstate', handlePopState) }, [])
  const notify = (message) => { setToast(message); window.clearTimeout(notify.timer); notify.timer = window.setTimeout(() => setToast(''), 3500) }
  const navigate = (id) => { const page = pages.find((entry) => entry.id === id); if (!page || page.id === current) return; window.history.pushState({}, '', page.href); setCurrent(page.id) }
  let content
  if (current === 'ventas') content = <Catalog profile={profile} notify={notify} openDialog={setDialog}/>
  else if (current === 'inventario') content = <Inventory profile={profile} notify={notify} openDialog={setDialog}/>
  else if (current === 'proveedores') content = <SupplierManagement profile={profile} notify={notify} openDialog={setDialog}/>
  else if (current === 'compras') content = <PurchaseManagement profile={profile} notify={notify} openDialog={setDialog}/>
  else if (current === 'pedidos') content = <OrderManagement profile={profile} notify={notify} openDialog={setDialog}/>
  else if (current === 'reportes') content = <ReportsManagement profile={profile}/>
  else if (current === 'personal') content = <AccessInformation profile={profile} email={email}/>
  else if (current === 'configuracion') content = <BusinessSettings profile={profile} notify={notify}/>
  else content = <Dashboard profile={profile} onNavigate={navigate}/>
  if (!canAccessPage(current, profile.rol)) {
    content = <section className="card auth-card"><h1 className="main-title">Acceso restringido</h1><p className="main-subtitle">Tu rol no tiene permiso para abrir este módulo.</p></section>
  }
  const handleSignOut = async () => {
    try { await signOut() } catch (error) { notify(`No se pudo cerrar sesión: ${error.message}`) }
  }
  return <><Sidebar current={current} expanded={expanded} onToggle={() => setExpanded((value) => !value)} onNavigate={navigate} email={email} role={profile.rol} onSignOut={handleSignOut}/><main className={`main-content${expanded ? ' sidebar-locked' : ''}`}><Suspense fallback={<p role="status">Cargando módulo…</p>}>{content}</Suspense></main><Dialog dialog={dialog} onClose={() => setDialog(null)}/>{toast && <div className="toast" role="status">{toast}</div>}</>
}

function App() {
  const { session, loading, profile, profileLoading, profileError, sessionError, signOut } = useAuth()
  const [signOutError, setSignOutError] = useState('')
  if (loading || (session && profileLoading)) return <main className="main-content"><p role="status">Comprobando sesión…</p></main>
  if (!session) return <><LoginScreen/>{sessionError && <p className="form-error" role="alert">{sessionError}</p>}</>
  if (profileError || !profile) {
    return <main className="main-content"><section className="card auth-card">
      <h1 className="main-title">Acceso no disponible</h1>
      <p className="main-subtitle">{profileError || 'La cuenta autenticada no tiene un perfil de aplicación registrado.'}</p>
      <p>Un administrador debe provisionar un perfil antes de habilitar el acceso. No se asignan roles desde el navegador.</p>
      {signOutError && <p className="form-error" role="alert">{signOutError}</p>}
      <Button onClick={async () => { try { await signOut() } catch (error) { setSignOutError(error.message) } }}>Cerrar sesión</Button>
    </section></main>
  }
  return <AdminApp profile={profile} email={session.user.email} signOut={signOut}/>
}

export default App
