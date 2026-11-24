# Progreso del proyecto

Actualizado: 24 de noviembre de 2026  
Aplicación principal: `react-app`  
Matriz: [REQUISITOS_Y_CRITERIOS_DE_ACEPTACION.md](./REQUISITOS_Y_CRITERIOS_DE_ACEPTACION.md)

## Avance ponderado

- Requisitos: 47.
- Peso total: 232.
- Puntos acreditados por estado: 149.25.
- Avance: **64.3 %**.
- Factores: verificado 1.0; implementado sin verificar 0.75; parcial 0.4; pendiente/bloqueado 0.

El avance actualizado incorpora el despliegue remoto de esquema/RLS/RPC y la verificación de su presencia y ACL. Las operaciones de negocio aún no se han probado con una cuenta autorizada ni con datos aislados. El sistema no está al 100 % ni listo para operar en producción.

## Trabajo incorporado

### Operaciones administrativas

- Migración [20261124002716_operations_core.sql](./react-app/supabase/migrations/20261124002716_operations_core.sql) aplicada al proyecto Supabase `kphngzpvpuzvkwoochbg` como DDL/RLS/RPC, sin fixtures. La versión local coincide con la versión remota registrada.
- Supabase confirmó que las tablas operativas existen, tienen RLS habilitado y las relaciones esperadas; la consulta de catálogo también confirmó las ocho RPC nuevas con `SECURITY DEFINER`, `search_path` fijo, ejecución permitida a `authenticated` (con validación de rol en cada operación) y denegada a `anon`.
- Recepción: bloquea compra y filas de insumos, acepta cantidades pendientes, actualiza stock/costo promedio, añade movimiento y guarda clave idempotente en una sola transacción.
- Venta: valida rol admin, productos/variantes activos, recetas y existencia; captura nombre/precio/costo; descuenta insumos y crea movimientos en una transacción. Incluye idempotencia y bloqueo de existencias por orden de ingrediente. La anulación restituye stock solo antes del estado “preparando”; después se rechaza para no reponer alimentos ya elaborados.
- Estados de pedido restringidos a `confirmado → preparando → listo`; descuentos requieren motivo y el total se calcula en servidor.
- Pantallas nuevas en [Operations.jsx](./react-app/src/components/Operations.jsx): proveedores y suministros asociados, compras/recepción, pedidos/ventas, reportes CSV, configuración persistente e información de roles.
- Servicios Supabase en [operations.js](./react-app/src/services/operations.js); exportación CSV con protección contra fórmulas en [csv.js](./react-app/src/utils/csv.js).
- Se retiraron las pantallas ficticias de personal/ajustes; no se crean cuentas ni se asignan roles desde el frontend.
- El dashboard agrega consulta RPC para ventas diarias/semanales/mensuales, pendientes, top productos, compras recientes, alertas y margen cuando los costos están completos.

### Límites de datos, permisos y seguridad

- Antes de aplicar la migración, una consulta SQL de solo lectura confirmó 3 filas en `insumos`, 0 en `movimientos_inventario` y 0 en `productos`; esas filas no están marcadas DEMO y no se usaron como fixtures. No se insertaron ni modificaron datos.
- La migración está aplicada y aparece en el historial remoto como `20261124002716 / operations_core`. La verificación posterior confirma tablas y políticas RLS. No se ejecutó ninguna RPC que escriba datos.
- `list_branches` devolvió cero ramas. Se intentó solicitar `pizza-demo-validation`; Supabase respondió que branching requiere plan Pro o superior. No se creó rama ni se generó un cargo.
- El navegador local ya tenía una sesión activa y pudo mostrar el inventario existente, pero no se enviaron credenciales, no se cambió de rol y no se probó ningún CRUD. No hay cuenta aislada de prueba. La creación/gestión del primer administrador sigue bloqueada a un operador Supabase autorizado.
- `DEV-02` (devoluciones monetarias/operativas) sigue pendiente; no se repone stock automáticamente tras empezar preparación.
- No se añadieron datos DEMO porque no existe una rama aislada disponible y se prohíbe insertar fixtures en datos reales.
- El historial remoto conserva las cinco entradas `SELECT` accidentales descritas en auditorías previas; no se borraron ni modificaron.

## Validación ejecutada

| Comando / comprobación | Resultado | Alcance |
|---|---|---|
| `npm run lint` | Correcto | Código local, repetido después de la migración. |
| `npm run build` | Correcto | Vite produce bundle y chunk de operaciones separado. |
| `npm test` | 5 pruebas aprobadas | Tres de costos de receta; dos de CSV y mitigación de fórmulas. No prueba RPC. |
| `npm audit` | 0 vulnerabilidades | Lockfile de la aplicación en esta ejecución. |
| Navegador, 320/360/390/768/1024/1366 px | Vista autenticada de inventario sin desbordamiento horizontal tras corregir el ancho intrínseco del contenedor flex | No se ejecutaron escrituras; login fresco, módulos nuevos y accesibilidad sin validar. |
| Servidor Vite local | HTTP 200 | Solo comprobación del documento principal. |
| Supabase: esquema y RLS | Tablas de proveedores, compras/recepción, pedidos/consumo, historial y configuración presentes; RLS habilitado y políticas consultables | Catálogo de tablas y consulta de políticas de solo lectura. |
| Supabase: funciones | 8 RPC operativas presentes; `SECURITY DEFINER`, `search_path` fijo y ACL sin `anon` | Catálogo de PostgreSQL verificado; no se probaron operaciones con un usuario. |
| Supabase: migraciones | `20261124002716 / operations_core` registrada junto con las migraciones anteriores | Confirmado con el listado remoto; no se insertaron datos. |
| Supabase: asesores | Advertencia de protección de contraseñas filtradas deshabilitada; avisos de índices FK y políticas permisivas duplicadas | Requiere revisión de configuración Auth y, para optimizaciones de esquema, una migración posterior revisada. |

## Archivos cambiados

- `react-app/supabase/migrations/20261124002716_operations_core.sql`
- `react-app/src/App.jsx`
- `react-app/src/components/Operations.jsx`
- `react-app/src/operations.css`
- `react-app/src/legacy.css`
- `react-app/src/services/operations.js`
- `react-app/src/utils/csv.js`
- `react-app/tests/csv.test.js`
- `REQUISITOS_Y_CRITERIOS_DE_ACEPTACION.md`
- `PROGRESO_PROYECTO.md`

## Errores y bloqueos pendientes

1. No hay entorno aislado. La rama de desarrollo está bloqueada por el plan Free; para preparar datos DEMO y ejecutar pruebas integrales se necesita un proyecto de pruebas/plan que soporte branching. No cargar fixtures en el proyecto con datos actuales.
2. Falta una cuenta admin y usuarios de cada rol en entorno aislado para validar Auth, CRUD, permisos, recepción, concurrencia, idempotencia, rollback y anulaciones.
4. No se implementó flujo de devolución operativa/monetaria, mantenimiento de usuarios desde un backend seguro, health check/despliegue, ni E2E autenticado.
5. El margen solo se expresa cuando todas las líneas de venta tienen costo snapshot. El reporte de movimientos tiene límite de 1,000 y debe paginarse para volúmenes mayores.
6. La protección de contraseñas filtradas sigue deshabilitada según la auditoría previa del proveedor.

## Siguiente tarea exacta

Obtener un proyecto/entorno aislado y cuentas de prueba autorizadas para cada rol. Luego probar autenticación/RLS, CRUD de proveedores, creación y recepción parcial/idempotente de compras, venta con consumo transaccional, concurrencia, rollback, anulaciones y persistencia. No cargar fixtures ni ejecutar operaciones de escritura sobre el proyecto compartido. Revisar la advertencia de protección de contraseñas filtradas en Auth; evaluar índices y políticas señaladas por asesores antes de una migración de optimización. Actualizar estados solo con evidencia.
