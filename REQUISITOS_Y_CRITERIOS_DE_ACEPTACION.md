# Requisitos y criterios de aceptación

**Sistema:** Artisan Hearth, administración de pizzería  
**Aplicación principal:** `react-app` (React 19 + Vite)  
**Persistencia y seguridad:** Supabase / PostgreSQL  
**Línea base:** 23 de noviembre de 2026  
**Alcance:** administración interna de catálogo, recetas, existencias, compras, pedidos y reportes. No incluye reparto, aplicación móvil ni pasarelas de pago; no son necesarios para el alcance administrativo inicial.

## Cómo se define el 100 %

El sistema alcanza el 100 % cuando **todos los requisitos de esta matriz** están implementados en la aplicación principal, protegidos en el servidor, probados con los roles y datos correspondientes, y el despliegue tiene una comprobación de funcionamiento. Una pantalla, un prototipo local o una migración sin pruebas de extremo a extremo no bastan.

Ponderación de cada requisito: importancia operativa y complejidad técnica, en una escala de 1 a 10. Se usa el peso indicado en la matriz. Los estados aportan al avance: `COMPLETADO Y VERIFICADO = 1`, `IMPLEMENTADO SIN VERIFICAR = 0.75`, `PARCIAL = 0.40`, `PENDIENTE = 0`, `BLOQUEADO = 0`. Los bloqueos permanecen en el denominador para que dependencias externas no inflen el porcentaje.

`Avance = suma(peso × factor del estado) / suma de todos los pesos × 100`.

Los requisitos individuales pueden abarcar varias operaciones. Un requisito solo sube de estado cuando cumple todos sus criterios y se documentan sus pruebas. Los permisos mencionados son controles de UI además de controles obligatorios RLS/RPC del servidor.

## Supuestos y modelo confirmado

- En el esquema remoto verificado existen `perfiles`, `insumos` y `movimientos_inventario`. El modelo de compras, catálogo, recetas y ventas descrito abajo es **requerido, no preexistente**.
- Las migraciones `inventory_lifecycle_phase1` e `inventory_audit_fk_indexes` están registradas en el proyecto remoto. El inventario conserva `stock_minimo`; no se debe aplicar la migración antigua que lo renombra.
- `stock` es la unidad base que declara cada insumo. El MVP no convierte unidades automáticamente: una receta solo puede consumir cantidades expresadas en la unidad base del insumo.
- Ninguna operación de venta o compra puede escribirse directamente desde React si altera stock. Debe llamar una función transaccional del servidor.
- No se crea una cuenta administradora desde el navegador. La provisión inicial necesita un administrador autorizado o un proceso de operación seguro.

## Requisitos funcionales y criterios de aceptación

En cada fila se especifican propósito, datos, operaciones, tablas existentes o requeridas, permisos, resultado, prueba mínima y condición de término. `* requerida` indica una tabla que se debe crear mediante migración antes de usar la funcionalidad.

### 1. Autenticación y usuarios

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| AUT-01 | Configurar un único cliente con URL y clave publicable desde variables locales; nunca incluir secreto de servicio. | Configuración de Vite; sin tabla. | Lectura pública del endpoint; los datos quedan sujetos a RLS. | La app informa configuración faltante sin romper el build; inspección del bundle/código confirma que no contiene `service_role`. Aceptar con build y revisión de secretos. |
| AUT-02 | Iniciar sesión con correo y contraseña, recuperar sesión, cerrar sesión y comunicar errores. | `auth.users` administrada por Supabase. | Supabase Auth; sesión del usuario. | Credenciales válidas abren la app; inválidas no crean sesión; cerrar sesión revoca la sesión local. Probar los tres escenarios en navegador. |
| AUT-03 | Leer perfil y rol del usuario; bloquear el panel si no hay perfil o si falla la lectura. | `perfiles`. | `authenticated`, solo lectura de perfil propio. | Sin perfil no se habilita navegación protegida; cambio de sesión actualiza el perfil. Probar admin, almacén autorizado/no autorizado y cocina. |
| AUT-04 | Aprovisionar, deshabilitar y mantener usuarios/roles de forma controlada, sin permitir autoasignación de privilegios. | `auth.users`, `perfiles`. | Solo administrador mediante proceso seguro del servidor/proveedor. | La creación/cambio de roles queda auditada y una cuenta no puede elevarse a admin. Bloqueado hasta acordar/probar el mecanismo de primer administrador. |

### 2. Dashboard

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| DASH-01 | Resumir existencias, alertas bajo mínimo, valor aproximado de inventario y actividad de movimientos. | `insumos`, `movimientos_inventario`. | Lectura por sesión; historial según rol. | Indicadores coinciden con consultas de referencia; error de red no se muestra como cero. Probar conjunto vacío, stock bajo y fallo de servicio. |
| DASH-02 | Mostrar ventas e ingresos por período, pedidos pendientes y productos vendidos. | `pedidos`, `detalle_pedido`, `productos`, `variantes_producto` (*requeridas). | Lectura autenticada con RLS. | Totales y conteos coinciden con pedidos del período y excluyen anulados. Probar límites de fecha y ausencia de ventas. |
| DASH-03 | Mostrar actividad reciente y alertas accionables, con carga, error y estado vacío. | Movimientos y tablas de ventas/compras (*requeridas). | Según permisos de los recursos fuente. | Cada evento corresponde a una transacción confirmada; nunca usa valores ficticios. Verificar los enlaces a detalle del registro. |

### 3. Inventario

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| INV-01 | Listar insumos activos; buscar por nombre/proveedor y filtrar por categoría; mostrar unidades y estados. | `insumos`. | Lectura autenticada con RLS. | Resultados reflejan Supabase y respetan permisos. Probar lista vacía, filtros y carga/error. |
| INV-02 | Crear y editar nombre, categoría, unidad, stock mínimo, costo y proveedor. | `insumos`, `movimientos_inventario`. | Admin o almacén autorizado; validación final en servidor. | Alta con stock inicial crea insumo y movimiento atómicamente; edición no cambia stock. Probar duplicación/error y límites. |
| INV-03 | Ajustar existencias por conteo con motivo y registrar corrección auditable. | `insumos`, `movimientos_inventario`. | Admin o almacén con permiso de ajuste; RPC transaccional. | Stock y movimiento anterior/nuevo cambian juntos; motivo inválido o fila inexistente rechazan la operación. Probar concurrencia y rollback. |
| INV-04 | Consultar historial paginado, corregir el movimiento vigente y anularlo sin borrar evidencia. | `movimientos_inventario`, `insumos`. | Admin o almacén autorizado; servidor verifica que no haya movimientos posteriores. | Anulación revierte stock solo si sigue siendo segura, marca el original y crea movimiento de anulación. Probar doble anulación y movimiento posterior. |
| INV-05 | Desactivar/restaurar la disponibilidad de insumo sin borrado físico; conservar movimientos. | `insumos`, `movimientos_inventario`. | Desactivación: admin; consulta histórica según rol. | Insumo inactivo desaparece de operación normal, mantiene referencias e historial; la operación registra actor, hora y motivo. Probar relaciones existentes. |
| INV-06 | Calcular estado stock crítico/moderado/óptimo y valor de existencias desde valores persistidos. | `insumos`. | Lectura autenticada. | Cero, umbral y 125 % siguen la regla documentada; costo nulo se trata como desconocido/cero solo en la valorización identificada como estimada. Probar bordes decimales. |
| INV-07 | Recibir entradas, registrar salidas autorizadas y proteger el stock contra negativos. | Movimientos y compras/ventas (*requeridas). | RPC de recepción/consumo; permisos por rol. | Cada entrada/salida produce su documento fuente y movimiento en una transacción. Probar stock insuficiente, duplicado e idempotencia. |

### 4. Ingredientes y materias primas

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| ING-01 | Mantener unidad base, costo, proveedor preferido y stock mínimo por insumo. | `insumos`. | Admin/almacén según privilegios. | Valores validados (no negativos, precisión definida) y usados de forma consistente en recetas/compras. Probar cada campo y límites. |
| ING-02 | Aplicar validación de referencias y conservar identidad histórica al desactivar un insumo usado. | `insumos`, `movimientos_inventario`, detalles de recetas/compras (*requeridos). | Admin; integridad en FK/servidor. | No se borran ni se cambian retroactivamente movimientos/documentos que refieren al insumo. Probar desactivación con referencias. |

### 5. Productos y categorías

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| PRO-01 | Mantener categorías activas, nombre único y orden opcional. | `categorias_producto` (*requerida). | Lectura autenticada; escritura admin. | No hay categorías duplicadas; productos conservan categoría histórica o nula según regla. Probar duplicados y desactivación. |
| PRO-02 | Crear/editar productos de menú con descripción, categoría y disponibilidad. | `productos`, `categorias_producto` (*requeridas). | Admin. | Solo productos activos se ofrecen para nuevos pedidos; pedidos previos conservan snapshot. Probar edición y producto inactivo. |

### 6. Tamaños y variantes

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| VAR-01 | Definir variantes/tamaños por producto con precio, disponibilidad y orden. | `variantes_producto` (*requerida). | Admin; lectura para roles de operación. | Precio no negativo y variante asociada al producto correcto; se impide vender variante inactiva. Probar límites y cambios de precio. |
| VAR-02 | Preservar el precio y nombre vendidos como snapshot en el detalle del pedido. | `detalle_pedido`, `variantes_producto` (*requeridas). | RPC de creación/confirmación de pedido. | Ediciones futuras del menú no alteran pedidos históricos. Comparar detalle antes/después de editar precio. |

### 7. Recetas

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| REC-01 | Definir una receta por variante con relación a insumos y cantidad positiva en unidad base. | `recetas`, `receta_ingredientes`, `variantes_producto`, `insumos` (*requeridas salvo insumos). | Admin; lectura para roles operativos. | No se aceptan cantidades nulas/negativas, ingrediente inactivo ni duplicación de la misma línea. Probar FK y validación. |
| REC-02 | Ver ingredientes, cantidades y costo actual de la receta; versionar/capturar snapshot de costo en venta. | `recetas`, `receta_ingredientes`, `insumos`, detalle de pedido (*requeridas). | Admin; costo conforme a rol. | El costo se calcula como suma de cantidad × costo unitario; cambio de costo no reescribe ventas pasadas. Verificar cálculo manual. |

### 8. Costos de producción

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| COS-01 | Calcular costo unitario por variante, margen estimado y costo faltante. | Recetas, variantes, insumos (*requeridas). | Admin. | Un costo incompleto se identifica como desconocido, no como margen real cero; resultado redondeado según moneda configurada. Probar costo nulo y precisión. |

### 9. Proveedores

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| SUP-01 | Registrar y actualizar nombre, contacto y estado del proveedor. | `proveedores` (*requerida). | Admin/almacén autorizado. | Datos validados; desactivar no elimina compras históricas. Probar búsqueda y duplicados. |

### 10. Compras y recepción

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| PUR-01 | Crear orden en borrador con proveedor, líneas, cantidades, costo esperado y estados. | `compras`, `detalle_compra`, `proveedores`, `insumos` (*requeridas). | Admin/almacén autorizado. | Borrador no modifica existencias; totales se calculan en servidor. Probar orden vacía, líneas inválidas y total. |
| PUR-02 | Confirmar recepción total/parcial una sola vez por cantidad aceptada y registrar costo real. | Compras, detalle y movimientos (*requeridas salvo movimientos). | Admin/almacén autorizado, RPC transaccional. | Stock solo aumenta al recibir; reintento con clave idempotente no duplica cantidades; rechazo revierte todo. Probar parcial, doble envío y fallo. |

### 11. Ventas y pedidos

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| VEN-01 | Crear pedido interno con líneas, cantidades, variante, descuento justificado y snapshots de precio/costo. | `pedidos`, `detalle_pedido`, variantes y productos (*requeridas). | Caja/admin según rol; transacción de servidor. | Subtotal/total recalculados en servidor y no confiados al navegador. Probar cantidad, precio manipulado y pedido vacío. |
| VEN-02 | Cambiar estado con transiciones válidas y registrar método/estado de pago interno si el negocio lo necesita. | `pedidos`, `historial_pedido` (*requeridas). | Roles operativos según transición. | No hay saltos de estado ilegales; no integra pasarelas. Probar transiciones y duplicidad de solicitud. |
| VEN-03 | Consultar pedidos e historial filtrado por fecha, estado e identificador. | Pedidos y detalle (*requeridas). | RLS por rol. | Filtros respetan zona horaria acordada y excluyen/categorizan anulados explícitamente. Probar intervalos y estados. |

### 12. Consumo automático de ingredientes

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| CON-01 | Consumir cantidades de receta al confirmar una venta elegible, en la misma transacción del cambio de estado. | Pedidos, recetas, insumos y movimientos (*requeridas salvo insumos/movimientos). | RPC; rol de venta autorizado; RLS no se sustituye por UI. | Débito y confirmación se confirman juntos; receta inexistente/unidad incompatible/stock insuficiente abortan la transacción. Probar resultado y rollback. |
| CON-02 | Hacer idempotente el consumo por pedido/versión y serializar competencia de stock. | `consumos_pedido` o clave única equivalente, movimientos, insumos (*requeridas). | Solo RPC de servidor. | Reintentar la confirmación no vuelve a descontar; pedidos concurrentes no producen stock negativo. Probar repetición y concurrencia. |

### 13. Anulaciones y devoluciones

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| DEV-01 | Anular pedido con actor, fecha y motivo; compensar consumo según estado de preparación. | Pedidos, historial, movimientos y registro de reversión (*requeridas salvo movimientos). | Admin/supervisor, RPC. | No se borra venta; cada consumo se revierte como máximo una vez y solo conforme a política del negocio. Probar antes/después de preparación y reintento. |
| DEV-02 | Registrar devolución monetaria/operativa y decidir reposición física de ingredientes explícitamente. | Pedido, devolución y movimientos (*requeridas). | Admin/supervisor. | No se repone stock automáticamente si el alimento no es reutilizable; todo ajuste queda motivado y auditado. Probar ambas decisiones. |

### 14. Reportes

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| REP-01 | Ventas por intervalo, estado y producto; totales netos/brutos claramente definidos. | Pedidos, detalle y productos (*requeridas). | Admin; otros roles según política. | Informe coincide con suma de documentos no anulados y fija fecha/zona horaria. Probar límites y devolución. |
| REP-02 | Existencias, stock bajo, valorización estimada y movimientos por ingrediente/fecha. | Insumos, movimientos. | Admin/almacén. | Reporte coincide con inventario y explicita costos faltantes. Probar filtros y conciliación. |
| REP-03 | Productos más vendidos, costos/márgenes estimados y compras por proveedor/fecha. | Recetas, ventas, compras (*requeridas). | Admin. | Totales se derivan de snapshots y transacciones reales; sin datos ficticios. Conciliar con detalle origen. |

### 15. Configuración

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| CFG-01 | Guardar nombre del negocio, moneda/zona horaria y preferencias administrativas acordadas. | `configuracion_negocio` (*requerida). | Admin. | Persistencia tras recargar; valores validados y usados en reportes. Probar lectura/escritura y restricciones. |

### 16. Seguridad y permisos

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| SEG-01 | RLS activa para cada tabla expuesta; rol, propietario y transición se comprueban en servidor. | Todas las tablas. | Mínimo privilegio. | Pruebas anónimas y por rol demuestran aislamiento; manipular llamadas directas no eleva permisos. No se desactiva RLS. |
| SEG-02 | Ninguna clave de servicio en React, bundle, repositorio o logs. | Configuración de entorno. | Clave publicable en cliente. | Búsqueda de secretos y revisión de build; la clave privilegiada, si existe, queda exclusivamente en backend gestionado. |
| SEG-03 | Evitar exposición de detalles privados; exigir contraseña robusta y protección de contraseñas filtradas si el plan permite. | Supabase Auth. | Admin autorizado del proyecto. | Configuración del proveedor y casos de credenciales probados. Si requiere consola/plan externo, debe constar BLOQUEADO hasta intervención. |
| SEG-04 | Auditar cambios de stock, compras, ventas, ajustes, anulaciones y roles; limitar RPC `SECURITY DEFINER`. | Tablas operativas e historial (*requeridas). | Ejecución solo a roles explícitos; `search_path` fijo. | ACL verificada: anónimo no ejecuta operaciones; cada RPC valida actor, parámetros y estado previo. Probar privilegios y rollback. |

### 17. Pruebas

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| QA-01 | Lint, build y revisión de dependencias automatizados. | No aplica. | Entorno de desarrollo/CI. | Comandos reproducibles pasan; fallos no se silencian. |
| QA-02 | Pruebas unitarias de cálculo de importes, costos, umbrales, validación e idempotencia. | Fixtures aislados. | Sin acceso a datos reales. | Casos normales y límites cubiertos con resultados esperados explícitos. |
| QA-03 | Pruebas de integración Auth/RLS/RPC con usuarios/roles autorizados y no autorizados. | Esquema de pruebas aislado. | No usar cuentas/datos de producción para pruebas destructivas. | Se comprueban lecturas, denegaciones, transacciones y rollback sin alterar registros reales. |
| QA-04 | Pruebas de extremo a extremo responsive y accesibilidad básica. | Entorno de prueba. | Cuentas de prueba. | Login, navegación, formularios, errores y estados vacíos funcionan en resoluciones acordadas. |

### 18. Despliegue

| ID | Funcionalidad, datos y operaciones | Tablas | Permisos | Resultado, prueba y aceptación |
|---|---|---|---|---|
| DEP-01 | Separar variables por entorno, aplicar migraciones versionadas con revisión y desplegar React. | Supabase por entorno. | Operador autorizado. | Build reproducible, migraciones conciliadas y secretos fuera del bundle. Probar despliegue de staging primero. |
| DEP-02 | Health check, smoke test, monitoreo de errores y plan de recuperación. | Servicio desplegado y base. | Admin técnico. | La versión desplegada permite autenticación y operaciones de prueba; el rollback está documentado y probado. |

## Matriz de cumplimiento actualizada

Antes de desplegar operaciones, una consulta SQL de solo lectura confirmó 3 filas en `insumos`, 0 en `movimientos_inventario` y 0 en `productos`; ninguna fila existente estaba etiquetada DEMO. Se aplicó `20261124002716_operations_core` al proyecto remoto sin insertar fixtures. La verificación posterior confirma la presencia de las tablas operativas, sus claves foráneas, RLS/políticas y RPC. No se ejecutaron operaciones CRUD ni transacciones de negocio contra los datos compartidos.

| ID | Peso | Estado | Evidencia / condición pendiente |
|---|---:|---|---|
| AUT-01 | 3 | COMPLETADO Y VERIFICADO | Cliente publicable y configuración local; `npm run build`, pantalla de acceso y revisión de código. |
| AUT-02 | 5 | IMPLEMENTADO SIN VERIFICAR | Login, recuperación de sesión y cierre; falta probar con cuenta autorizada. |
| AUT-03 | 5 | IMPLEMENTADO SIN VERIFICAR | Lectura `perfiles` y bloqueo sin perfil; falta matriz de roles real. |
| AUT-04 | 5 | BLOQUEADO | Falta mecanismo y operador autorizado para alta de usuarios/perfiles. |
| DASH-01 | 4 | IMPLEMENTADO SIN VERIFICAR | Dashboard consume inventario/movimientos; falta sesión real y conciliación de datos. |
| DASH-02 | 5 | IMPLEMENTADO SIN VERIFICAR | RPC de resumen desplegada y métricas conectadas en UI; falta invocación autenticada y conciliación con operaciones reales. |
| DASH-03 | 4 | IMPLEMENTADO SIN VERIFICAR | RPC desplegada con productos vendidos y compras recientes; falta comprobación con datos de negocio. |
| INV-01 | 3 | IMPLEMENTADO SIN VERIFICAR | Lista, filtros y estados; falta prueba autenticada con datos confiables. |
| INV-02 | 5 | IMPLEMENTADO SIN VERIFICAR | UI usa `crear_insumo` atómico y edición por tabla; falta prueba CRUD con rol permitido. |
| INV-03 | 5 | IMPLEMENTADO SIN VERIFICAR | RPC de ajuste/corrección en remoto y UI; faltan casos de concurrencia/rollback. |
| INV-04 | 6 | IMPLEMENTADO SIN VERIFICAR | Historial, corrección y anulación implementados; faltan pruebas con registros reales controlados. |
| INV-05 | 4 | IMPLEMENTADO SIN VERIFICAR | Baja lógica remota y UI solo admin; falta probar preservación de referencias. |
| INV-06 | 4 | IMPLEMENTADO SIN VERIFICAR | Umbrales y valor estimado visibles; falta validación de bordes con datos de prueba. |
| INV-07 | 6 | IMPLEMENTADO SIN VERIFICAR | Recepción y consumo transaccionales desplegados como RPC; faltan pruebas aisladas de stock, movimientos, concurrencia y rollback. |
| ING-01 | 4 | IMPLEMENTADO SIN VERIFICAR | Campos base existentes; falta prueba y normalización de unidades. |
| ING-02 | 3 | IMPLEMENTADO SIN VERIFICAR | Baja lógica sin borrado; falta prueba de relaciones referenciadas. |
| PRO-01 | 4 | PARCIAL | Categorías se pueden crear/listar; faltan edición y baja lógica en UI. |
| PRO-02 | 5 | IMPLEMENTADO SIN VERIFICAR | CRUD remoto y disponibilidad admin; falta prueba autenticada. |
| VAR-01 | 5 | IMPLEMENTADO SIN VERIFICAR | Variantes/precios y disponibilidad persisten; falta prueba autenticada. |
| VAR-02 | 4 | IMPLEMENTADO SIN VERIFICAR | Pedido conserva snapshots de producto, variante, precio y costo; esquema desplegado, falta validar una venta controlada. |
| REC-01 | 7 | IMPLEMENTADO SIN VERIFICAR | RPC reemplaza composición completa en una transacción y exige cantidades positivas; falta prueba autenticada. |
| REC-02 | 6 | IMPLEMENTADO SIN VERIFICAR | Vista de costo remoto y edición de ingredientes; cálculo unitario tiene pruebas, falta prueba integrada. |
| COS-01 | 5 | PARCIAL | Costo de receta estimado disponible; margen comercial aún no se presenta. |
| SUP-01 | 4 | IMPLEMENTADO SIN VERIFICAR | CRUD administrativo, historial de compras y vínculo proveedor-insumo integrados y desplegados; falta prueba con una sesión autorizada. |
| PUR-01 | 5 | IMPLEMENTADO SIN VERIFICAR | Creación de compra, líneas y clave idempotente desplegadas; falta validar persistencia y permisos con datos aislados. |
| PUR-02 | 7 | IMPLEMENTADO SIN VERIFICAR | Recepción parcial transaccional, costo promedio e idempotencia desplegados; faltan pruebas de concurrencia, rollback y repetición. |
| VEN-01 | 6 | IMPLEMENTADO SIN VERIFICAR | Creación de pedidos, precios y snapshots desplegados en PostgreSQL y conectados en UI; falta prueba con rol permitido. |
| VEN-02 | 5 | IMPLEMENTADO SIN VERIFICAR | Transiciones y anulación previa a preparación desplegadas; falta probar permisos y estados con una cuenta autorizada. |
| VEN-03 | 3 | IMPLEMENTADO SIN VERIFICAR | Historial y filtros temporales incorporados; falta validar zona horaria y paginación con sesión autenticada. |
| CON-01 | 10 | IMPLEMENTADO SIN VERIFICAR | Débito de receta, validación de stock y movimiento atómico desplegados; falta probar persistencia/rollback en un entorno aislado. |
| CON-02 | 8 | IMPLEMENTADO SIN VERIFICAR | Idempotencia, bloqueos de filas ordenados y restricciones únicas desplegados; faltan pruebas de concurrencia y reintento. |
| DEV-01 | 6 | IMPLEMENTADO SIN VERIFICAR | Reversión con motivo/actor desplegada solo antes de preparar; falta comprobar restitución e idempotencia de anulación. |
| DEV-02 | 5 | PENDIENTE | No hay devoluciones. |
| REP-01 | 5 | IMPLEMENTADO SIN VERIFICAR | Consulta por fechas, ventas netas y CSV incorporados; falta conciliar resultados con ventas de prueba autorizadas. |
| REP-02 | 3 | PARCIAL | Existencias/movimientos y exportación CSV añadidos; falta conciliación autenticada y paginación más allá del límite documentado. |
| REP-03 | 6 | IMPLEMENTADO SIN VERIFICAR | Resumen de compras, consumo y margen estimado con costo faltante explícito; falta conciliación con datos de negocio. |
| CFG-01 | 3 | IMPLEMENTADO SIN VERIFICAR | Formulario persistente y RPC para moneda/zona horaria desplegados; falta probar lectura/escritura autorizada. |
| SEG-01 | 7 | IMPLEMENTADO SIN VERIFICAR | RLS habilitado y políticas remotas verificadas en tablas operativas; falta una matriz de acceso con usuarios de cada rol. |
| SEG-02 | 4 | COMPLETADO Y VERIFICADO | No hay `service_role` en `react-app/src`; cliente usa variable publicable. |
| SEG-03 | 3 | BLOQUEADO | Protección contra contraseña filtrada está deshabilitada; requiere ajuste del proveedor Supabase. |
| SEG-04 | 6 | IMPLEMENTADO SIN VERIFICAR | RPC verificadas remotamente con `SECURITY DEFINER`, `search_path` fijo y ACL sin `anon`; falta probar denegaciones/operaciones por rol. |
| QA-01 | 4 | COMPLETADO Y VERIFICADO | `npm run lint`, `npm run build`, `npm audit`: éxito; 0 vulnerabilidades en la auditoría ejecutada. |
| QA-02 | 5 | PARCIAL | Cinco pruebas unitarias cubren cálculo de costo y CSV seguro; faltan reglas transaccionales, validaciones de negocio y reintentos. |
| QA-03 | 8 | BLOQUEADO | Se requiere entorno/cuentas de prueba autorizadas; no se harán escrituras de prueba sobre datos compartidos. |
| QA-04 | 4 | PARCIAL | Vista autenticada de inventario comprobada en 320, 360, 390, 768, 1024 y 1366 px sin desbordamiento horizontal; login fresco, módulos nuevos y accesibilidad siguen sin validar. |
| DEP-01 | 4 | PARCIAL | Migración versionada aplicada al proyecto objetivo y build local correcto; no hay entorno de staging ni despliegue frontend configurado. |
| DEP-02 | 4 | PENDIENTE | No hay health check ni smoke test desplegado. |

### Porcentaje actualizado

Suma de pesos: **232**. Puntos acreditados por estado: **149.25**.  
**Cumplimiento ponderado actual: 64.3 %** (149.25 / 232 × 100).

Este porcentaje mide el estado de implementación documentado y no porcentaje de pantallas. Los bloqueos permanecen en el denominador. El aumento refleja únicamente criterios antes parciales cuyo esquema/RPC ahora está desplegado y verificado; se mantienen como IMPLEMENTADO SIN VERIFICAR porque no se probaron transacciones ni permisos de negocio con sesiones autorizadas. No se insertaron fixtures.

## Reglas de negocio y casos de error globales

1. Stock solo cambia por una transacción auditada: ajuste, recepción, consumo o reversión. No permitir negativos salvo una política explícita aprobada, que actualmente no existe.
2. Confirmar venta descuenta receta una sola vez; confirmar recepción suma solo cantidades recibidas. Reintentos deben ser idempotentes.
3. Si cualquier línea del documento falla validación, toda la operación se revierte. No dejar encabezados “confirmados” con movimientos incompletos.
4. No borrar movimientos, compras o ventas confirmadas. Corregir con contramovimiento y actor/motivo.
5. Capturar precio/costo al vender; cambios posteriores del menú no reescriben historial.
6. Recetas consumen la unidad base del ingrediente. Conversión requiere un modelo explícito y pruebas; no asumir equivalencias entre kg/g, l/ml o piezas.
7. Datos inválidos, falta de permiso, sesión expirada, fila concurrentemente cambiada, stock insuficiente, proveedor/variante inactivos y fallo de red deben producir error explícito y no notificación de éxito.
8. RLS se mantiene habilitado. Toda operación crítica valida identidad, rol y estado en PostgreSQL/RPC, sin confiar en el cliente.
9. No incluir reparto ni integración de pagos externos en el MVP. El pedido debe permitir registrar el método/estado interno acordado sin cobrar a través de un gateway.
10. Datos de producción/compartidos no se usan como fixtures. Pruebas que cambien filas requieren un proyecto aislado y cuentas de prueba.

## Hoja de ruta por dependencias

1. Obtener un proyecto/entorno aislado y cuentas de cada rol; verificar matriz RLS/RPC sin tocar datos compartidos.
2. Completar inventario con pruebas autenticadas de altas, ajustes, correcciones y anulaciones.
3. Verificar con sesión autorizada categorías, productos, variantes, recetas y cálculo de costos; corregir diferencias.
4. Probar proveedores, órdenes y recepción transaccional desplegados; completar los casos límite.
5. Probar pedidos y estados, consumo transaccional con concurrencia/idempotencia; desarrollar devoluciones pendientes.
6. Sustituir cifras ficticias restantes; completar reportes y configuración persistida.
7. Completar pruebas unitarias/integración/E2E, configurar staging, desplegar y ejecutar smoke test.

**Siguiente tarea exacta:** habilitar y verificar una cuenta administrativa de prueba en un entorno autorizado; ejecutar pruebas de catálogo, receta e inventario con datos de prueba aislados. Después diseñar proveedores/compras y recepción atómica. No habilitar consumo de stock hasta diseñar y probar conjuntamente receta, venta, idempotencia y rollback.
