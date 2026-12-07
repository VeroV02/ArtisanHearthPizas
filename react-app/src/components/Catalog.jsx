import { useCallback, useEffect, useMemo, useState } from 'react'
import { createCategory, listCatalog, saveProduct, saveRecipe, saveVariant } from '../services/catalog'
import { calculateRecipeCost } from '../utils/recipeCost'

function Catalog({ notify, openDialog, profile }) {
  const [catalog, setCatalog] = useState({ categories: [], products: [], ingredients: [], costs: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [recipeVariant, setRecipeVariant] = useState(null)
  const canManage = profile.rol === 'admin'

  const reload = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true)
    try {
      setCatalog(await listCatalog())
      setError('')
    } catch (loadError) {
      setError(`No se pudo cargar el catálogo: ${loadError.message}`)
    } finally {
      if (showLoading) setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    listCatalog()
      .then((data) => {
        if (active) {
          setCatalog(data)
          setError('')
        }
      })
      .catch((loadError) => {
        if (active) setError(`No se pudo cargar el catálogo: ${loadError.message}`)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const costsByVariant = useMemo(
    () => new Map(catalog.costs.map((cost) => [cost.variante_id, cost])),
    [catalog.costs],
  )

  function addCategory() {
    openDialog({
      title: 'Nueva categoría de menú',
      fields: [
        { name: 'nombre', label: 'Nombre', required: true },
        { name: 'descripcion', label: 'Descripción' },
      ],
      onSave: async ({ nombre, descripcion }) => {
        if (!nombre.trim()) throw new Error('El nombre es obligatorio.')
        await createCategory({ nombre: nombre.trim(), descripcion: descripcion.trim() || null })
        await reload(false)
        notify('Categoría creada.')
      },
    })
  }

  function editProduct(product = null) {
    openDialog({
      title: product ? `Editar producto: ${product.nombre}` : 'Nuevo producto',
      fields: [
        { name: 'nombre', label: 'Nombre del producto', required: true, value: product?.nombre || '' },
        { name: 'descripcion', label: 'Descripción', value: product?.descripcion || '' },
        {
          name: 'categoria_id',
          label: 'Categoría',
          value: product?.categoria_id || '',
          options: [
            { value: '', label: 'Sin categoría' },
            ...catalog.categories.map((category) => ({ value: category.id, label: category.nombre })),
          ],
        },
      ],
      onSave: async ({ nombre, descripcion, categoria_id }) => {
        if (!nombre.trim()) throw new Error('El nombre es obligatorio.')
        await saveProduct({
          nombre: nombre.trim(),
          descripcion: descripcion.trim() || null,
          categoria_id: categoria_id || null,
        }, product?.id || null)
        await reload(false)
        notify(product ? 'Producto actualizado.' : 'Producto creado.')
      },
    })
  }

  function addVariant(product) {
    openDialog({
      title: `Nueva variante: ${product.nombre}`,
      fields: [
        { name: 'nombre', label: 'Tamaño o variante', required: true },
        { name: 'precio', label: 'Precio (Bs)', type: 'number', min: '0', step: '0.01', required: true, value: 0 },
      ],
      onSave: async ({ nombre, precio }) => {
        const amount = Number(precio)
        if (!nombre.trim() || !Number.isFinite(amount) || amount < 0) throw new Error('Revisa el nombre y el precio.')
        await saveVariant({ producto_id: product.id, nombre: nombre.trim(), precio: amount })
        await reload(false)
        notify('Variante creada.')
      },
    })
  }

  function editVariant(variant) {
    openDialog({
      title: `Editar variante: ${variant.nombre}`,
      fields: [
        { name: 'nombre', label: 'Tamaño o variante', required: true, value: variant.nombre },
        { name: 'precio', label: 'Precio (Bs)', type: 'number', min: '0', step: '0.01', required: true, value: variant.precio },
      ],
      onSave: async ({ nombre, precio }) => {
        const amount = Number(precio)
        if (!nombre.trim() || !Number.isFinite(amount) || amount < 0) throw new Error('Revisa el nombre y el precio.')
        await saveVariant({ nombre: nombre.trim(), precio: amount }, variant.id)
        await reload(false)
        notify('Variante actualizada.')
      },
    })
  }

  const activeIngredients = catalog.ingredients
  const activeVariantCost = recipeVariant ? costsByVariant.get(recipeVariant.id) : null

  return <>
    <header className="header-bar">
      <div>
        <h1 className="main-title">Menú y productos</h1>
        <p className="main-subtitle">Productos, tamaños y recetas persistidos en Supabase.</p>
      </div>
      {canManage && <div className="header-actions">
        <button className="btn btn-secondary" onClick={addCategory}>Nueva categoría</button>
        <button className="btn btn-primary" onClick={() => editProduct()}>Nuevo producto</button>
      </div>}
    </header>
    {error && <section className="card col-12"><p className="form-error" role="alert">{error}</p><button className="btn btn-secondary" onClick={() => void reload()}>Reintentar</button></section>}
    <section className="card col-12">
      <div className="card-header"><span>Catálogo</span></div>
      {loading ? <p role="status">Cargando catálogo…</p> : error ? <p className="cell-muted">El catálogo no está disponible por el error indicado arriba.</p> :
        catalog.products.length === 0 ? <p className="cell-muted">Todavía no hay productos registrados.</p> :
          <div className="catalog-grid">{catalog.products.map((product) => <article className="catalog-product" key={product.id}>
            <div className="catalog-product-heading">
              <div>
                <h2>{product.nombre}</h2>
                <p className="card-subtext">{product.categorias_producto?.nombre || 'Sin categoría'}{product.descripcion ? ` · ${product.descripcion}` : ''}</p>
                <span className={`badge ${product.activo ? 'badge-success' : 'badge-warning'}`}>{product.activo ? 'Activo' : 'Inactivo'}</span>
              </div>
              {canManage && <div className="catalog-actions">
                <button className="btn btn-secondary btn-sm" onClick={() => editProduct(product)}>Editar</button>
                <button className="btn btn-secondary btn-sm" onClick={async () => {
                  try {
                    await saveProduct({ activo: !product.activo }, product.id)
                    await reload(false)
                    notify(product.activo ? 'Producto desactivado.' : 'Producto activado.')
                  } catch (saveError) {
                    notify(`No se pudo cambiar el estado: ${saveError.message}`)
                  }
                }}>{product.activo ? 'Desactivar' : 'Activar'}</button>
              </div>}
            </div>
            <div className="catalog-variants">
              {(product.variantes_producto || []).map((variant) => {
                const recipeCost = costsByVariant.get(variant.id)
                return <div className="catalog-variant" key={variant.id}>
                  <div>
                    <strong>{variant.nombre}</strong>
                    <span className="cell-mono">Bs {Number(variant.precio).toFixed(2)}</span>
                    <span className={`badge ${variant.activo ? 'badge-success' : 'badge-warning'}`}>{variant.activo ? 'Disponible' : 'No disponible'}</span>
                    <span className="cell-muted">{recipeCost
                      ? recipeCost.costo_completo
                        ? `Costo estimado: Bs ${Number(recipeCost.costo_estimado).toFixed(2)}`
                        : 'Costo de receta incompleto'
                      : 'Sin receta'}</span>
                  </div>
                  {canManage && <div className="catalog-actions">
                    <button className="btn btn-secondary btn-sm" onClick={() => editVariant(variant)}>Precio</button>
                    <button className="btn btn-secondary btn-sm" onClick={() => setRecipeVariant(variant)} disabled={!variant.activo}>Receta</button>
                    <button className="btn btn-secondary btn-sm" onClick={async () => {
                      try {
                        await saveVariant({ activo: !variant.activo }, variant.id)
                        await reload(false)
                        notify(variant.activo ? 'Variante desactivada.' : 'Variante activada.')
                      } catch (saveError) {
                        notify(`No se pudo cambiar el estado: ${saveError.message}`)
                      }
                    }}>{variant.activo ? 'Desactivar' : 'Activar'}</button>
                  </div>}
                </div>
              })}
              {canManage && <button className="btn btn-ghost btn-sm" onClick={() => addVariant(product)}>+ Añadir tamaño</button>}
              {!product.variantes_producto?.length && <p className="cell-muted">Sin tamaños ni precios configurados.</p>}
            </div>
          </article>)}</div>}
    </section>
    {canManage && recipeVariant && <RecipeEditor
      variant={recipeVariant}
      ingredients={activeIngredients}
      initialCost={activeVariantCost}
      onClose={() => setRecipeVariant(null)}
      onSave={async (lines) => {
        await saveRecipe(recipeVariant.id, lines)
        await reload(false)
        setRecipeVariant(null)
        notify('Receta guardada y costo recalculado.')
      }}
    />}
  </>
}

function RecipeEditor({ variant, ingredients, initialCost, onClose, onSave }) {
  const [lines, setLines] = useState(() => initialCost?.receta_ingredientes?.length
    ? initialCost.receta_ingredientes.map((line) => ({ insumo_id: line.insumo_id, cantidad: String(line.cantidad) }))
    : [{ insumo_id: '', cantidad: '' }])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const ingredientsById = useMemo(() => new Map(ingredients.map((item) => [item.id, item])), [ingredients])
  const estimate = calculateRecipeCost(lines, ingredientsById)

  function updateLine(index, field, value) {
    setLines((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, [field]: value } : line))
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    const prepared = lines.map((line) => ({
      insumo_id: line.insumo_id,
      cantidad: Number(line.cantidad),
    }))
    if (prepared.some((line) => !line.insumo_id || !Number.isFinite(line.cantidad) || line.cantidad <= 0)) {
      setError('Selecciona cada insumo e ingresa una cantidad positiva en su unidad base.')
      return
    }
    if (new Set(prepared.map((line) => line.insumo_id)).size !== prepared.length) {
      setError('No repitas un ingrediente en la receta.')
      return
    }
    setSaving(true)
    try {
      await onSave(prepared)
    } catch (saveError) {
      setError(`No se pudo guardar la receta: ${saveError.message}`)
    } finally {
      setSaving(false)
    }
  }

  return <div className="dialog-backdrop" onMouseDown={(event) => {
    if (event.target === event.currentTarget && !saving) onClose()
  }}>
    <section className="dialog recipe-dialog" role="dialog" aria-modal="true" aria-labelledby="recipe-title">
      <div className="card-header" id="recipe-title">
        <span>Receta: {variant.nombre}</span>
        <button className="dialog-close" onClick={onClose} aria-label="Cerrar" disabled={saving}>×</button>
      </div>
      <p className="card-subtext">Las cantidades se guardan en la unidad base de cada insumo. Al confirmar una venta, el servidor registra el consumo y descuenta el stock.</p>
      <form onSubmit={submit}>
        {lines.map((line, index) => <div className="recipe-line" key={index}>
          <div className="form-group">
            <label htmlFor={`recipe-ingredient-${index}`}>Ingrediente</label>
            <select id={`recipe-ingredient-${index}`} value={line.insumo_id} onChange={(event) => updateLine(index, 'insumo_id', event.target.value)} required>
              <option value="">Selecciona un insumo</option>
              {ingredients.map((ingredient) => <option key={ingredient.id} value={ingredient.id}>{ingredient.nombre} ({ingredient.unidad})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor={`recipe-quantity-${index}`}>Cantidad</label>
            <input id={`recipe-quantity-${index}`} type="number" min="0.001" step="0.001" value={line.cantidad} onChange={(event) => updateLine(index, 'cantidad', event.target.value)} required/>
          </div>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => setLines((current) => current.filter((_, lineIndex) => lineIndex !== index))} disabled={lines.length === 1}>Quitar</button>
        </div>)}
        <button className="btn btn-secondary btn-sm" type="button" onClick={() => setLines((current) => [...current, { insumo_id: '', cantidad: '' }])} disabled={!ingredients.length}>+ Añadir ingrediente</button>
        <p className="card-subtext">Costo estimado: {estimate == null ? 'incompleto (verifica los costos unitarios)' : `Bs ${estimate.toFixed(2)}`}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="btn btn-primary" type="submit" disabled={saving || !ingredients.length}>{saving ? 'Guardando…' : 'Guardar receta'}</button>
        </div>
      </form>
    </section>
  </div>
}

export default Catalog
