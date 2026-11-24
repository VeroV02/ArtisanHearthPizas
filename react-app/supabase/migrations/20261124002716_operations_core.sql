create table if not exists public.proveedores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 120),
  contacto text,
  telefono text,
  correo text,
  direccion text,
  activo boolean not null default true,
  creado_por uuid not null references auth.users(id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (nombre)
);

create table if not exists public.proveedor_insumos (
  proveedor_id uuid not null references public.proveedores(id) on delete restrict,
  insumo_id uuid not null references public.insumos(id) on delete restrict,
  codigo_proveedor text,
  costo_referencial numeric(12,2) check (costo_referencial is null or costo_referencial >= 0),
  actualizado_en timestamptz not null default now(),
  primary key (proveedor_id, insumo_id)
);

create table if not exists public.compras (
  id uuid primary key default gen_random_uuid(),
  clave_idempotencia uuid not null unique,
  proveedor_id uuid not null references public.proveedores(id) on delete restrict,
  estado text not null default 'borrador'
    check (estado in ('borrador', 'parcial', 'recibida', 'anulada')),
  observacion text,
  creado_por uuid not null references auth.users(id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists public.detalle_compra (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references public.compras(id) on delete restrict,
  insumo_id uuid not null references public.insumos(id) on delete restrict,
  cantidad_solicitada numeric(12,3) not null check (cantidad_solicitada > 0),
  cantidad_recibida numeric(12,3) not null default 0
    check (cantidad_recibida >= 0 and cantidad_recibida <= cantidad_solicitada),
  costo_unitario numeric(12,2) not null check (costo_unitario >= 0),
  creado_en timestamptz not null default now(),
  unique (compra_id, insumo_id)
);

create table if not exists public.recepciones_compra (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references public.compras(id) on delete restrict,
  clave_idempotencia uuid not null,
  recibido_por uuid not null references auth.users(id),
  creado_en timestamptz not null default now(),
  unique (compra_id, clave_idempotencia)
);

create table if not exists public.detalle_recepcion_compra (
  id uuid primary key default gen_random_uuid(),
  recepcion_id uuid not null references public.recepciones_compra(id) on delete restrict,
  detalle_compra_id uuid not null references public.detalle_compra(id) on delete restrict,
  cantidad numeric(12,3) not null check (cantidad > 0),
  costo_unitario numeric(12,2) not null check (costo_unitario >= 0),
  unique (recepcion_id, detalle_compra_id)
);

create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid(),
  clave_idempotencia uuid not null unique,
  estado text not null default 'confirmado'
    check (estado in ('confirmado', 'preparando', 'listo', 'anulado')),
  subtotal numeric(12,2) not null check (subtotal >= 0),
  descuento numeric(12,2) not null default 0 check (descuento >= 0),
  motivo_descuento text,
  total numeric(12,2) generated always as (subtotal - descuento) stored,
  creado_por uuid not null references auth.users(id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (descuento <= subtotal),
  check (descuento = 0 or char_length(btrim(coalesce(motivo_descuento, ''))) >= 5)
);

create table if not exists public.detalle_pedido (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos(id) on delete restrict,
  variante_id uuid not null references public.variantes_producto(id) on delete restrict,
  producto_nombre_snapshot text not null,
  variante_nombre_snapshot text not null,
  cantidad integer not null check (cantidad > 0 and cantidad <= 100),
  precio_unitario_snapshot numeric(12,2) not null check (precio_unitario_snapshot >= 0),
  costo_unitario_snapshot numeric(12,2),
  subtotal numeric(12,2) generated always as (cantidad * precio_unitario_snapshot) stored
);

create table if not exists public.consumos_pedido (
  pedido_id uuid not null references public.pedidos(id) on delete restrict,
  insumo_id uuid not null references public.insumos(id) on delete restrict,
  cantidad numeric(12,3) not null check (cantidad > 0),
  primary key (pedido_id, insumo_id)
);

create table if not exists public.historial_pedido (
  id bigint generated always as identity primary key,
  pedido_id uuid not null references public.pedidos(id) on delete restrict,
  estado_anterior text,
  estado_nuevo text not null,
  motivo text,
  usuario_id uuid not null references auth.users(id),
  creado_en timestamptz not null default now()
);

create table if not exists public.reversiones_pedido (
  pedido_id uuid primary key references public.pedidos(id) on delete restrict,
  motivo text not null check (char_length(btrim(motivo)) >= 5),
  usuario_id uuid not null references auth.users(id),
  creado_en timestamptz not null default now()
);

create table if not exists public.configuracion_negocio (
  id boolean primary key default true check (id),
  nombre text not null default 'Artisan Hearth' check (char_length(btrim(nombre)) between 1 and 120),
  telefono text,
  direccion text,
  moneda text not null default 'BOB' check (moneda ~ '^[A-Z]{3}$'),
  zona_horaria text not null default 'America/La_Paz',
  actualizado_por uuid not null references auth.users(id),
  actualizado_en timestamptz not null default now()
);

create index if not exists compras_proveedor_fecha_idx on public.compras(proveedor_id, creado_en desc);
create index if not exists compras_estado_fecha_idx on public.compras(estado, creado_en desc);
create index if not exists detalle_compra_insumo_idx on public.detalle_compra(insumo_id);
create index if not exists pedidos_estado_fecha_idx on public.pedidos(estado, creado_en desc);
create index if not exists detalle_pedido_variante_idx on public.detalle_pedido(variante_id);
create index if not exists historial_pedido_fecha_idx on public.historial_pedido(pedido_id, creado_en desc);

alter table public.movimientos_inventario
  drop constraint if exists movimientos_inventario_tipo_check;
alter table public.movimientos_inventario
  add constraint movimientos_inventario_tipo_check
  check (tipo in ('ajuste', 'correccion', 'anulacion', 'compra', 'venta', 'devolucion'));

alter table public.proveedores enable row level security;
alter table public.proveedor_insumos enable row level security;
alter table public.compras enable row level security;
alter table public.detalle_compra enable row level security;
alter table public.recepciones_compra enable row level security;
alter table public.detalle_recepcion_compra enable row level security;
alter table public.pedidos enable row level security;
alter table public.detalle_pedido enable row level security;
alter table public.consumos_pedido enable row level security;
alter table public.historial_pedido enable row level security;
alter table public.reversiones_pedido enable row level security;
alter table public.configuracion_negocio enable row level security;

drop policy if exists proveedores_lectura_operativa on public.proveedores;
create policy proveedores_lectura_operativa on public.proveedores
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen'));
drop policy if exists proveedores_gestion_operativa on public.proveedores;
create policy proveedores_gestion_operativa on public.proveedores
  for all to authenticated
  using ((select public.rol_actual()) in ('admin', 'almacen'))
  with check ((select public.rol_actual()) in ('admin', 'almacen'));
drop policy if exists proveedor_insumos_lectura_operativa on public.proveedor_insumos;
create policy proveedor_insumos_lectura_operativa on public.proveedor_insumos
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen'));
drop policy if exists proveedor_insumos_gestion_operativa on public.proveedor_insumos;
create policy proveedor_insumos_gestion_operativa on public.proveedor_insumos
  for all to authenticated
  using ((select public.rol_actual()) in ('admin', 'almacen'))
  with check ((select public.rol_actual()) in ('admin', 'almacen'));

drop policy if exists compras_lectura_operativa on public.compras;
create policy compras_lectura_operativa on public.compras
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen'));
drop policy if exists detalle_compra_lectura_operativa on public.detalle_compra;
create policy detalle_compra_lectura_operativa on public.detalle_compra
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen'));
drop policy if exists recepciones_lectura_operativa on public.recepciones_compra;
create policy recepciones_lectura_operativa on public.recepciones_compra
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen'));
drop policy if exists detalle_recepcion_lectura_operativa on public.detalle_recepcion_compra;
create policy detalle_recepcion_lectura_operativa on public.detalle_recepcion_compra
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen'));

drop policy if exists pedidos_lectura_operativa on public.pedidos;
create policy pedidos_lectura_operativa on public.pedidos
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen', 'cocina'));
drop policy if exists detalle_pedido_lectura_operativa on public.detalle_pedido;
create policy detalle_pedido_lectura_operativa on public.detalle_pedido
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen', 'cocina'));
drop policy if exists consumos_pedido_lectura_admin on public.consumos_pedido;
create policy consumos_pedido_lectura_admin on public.consumos_pedido
  for select to authenticated using ((select public.rol_actual()) = 'admin');
drop policy if exists historial_pedido_lectura_operativa on public.historial_pedido;
create policy historial_pedido_lectura_operativa on public.historial_pedido
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen', 'cocina'));
drop policy if exists reversiones_pedido_lectura_admin on public.reversiones_pedido;
create policy reversiones_pedido_lectura_admin on public.reversiones_pedido
  for select to authenticated using ((select public.rol_actual()) = 'admin');
drop policy if exists configuracion_negocio_lectura on public.configuracion_negocio;
create policy configuracion_negocio_lectura on public.configuracion_negocio
  for select to authenticated using ((select public.rol_actual()) = 'admin');
drop policy if exists configuracion_negocio_gestion on public.configuracion_negocio;
create policy configuracion_negocio_gestion on public.configuracion_negocio
  for all to authenticated
  using ((select public.rol_actual()) = 'admin')
  with check ((select public.rol_actual()) = 'admin');

revoke all on public.proveedores, public.compras, public.detalle_compra,
  public.recepciones_compra, public.detalle_recepcion_compra, public.pedidos,
  public.detalle_pedido, public.consumos_pedido, public.historial_pedido,
  public.reversiones_pedido, public.configuracion_negocio, public.proveedor_insumos from anon, authenticated;
grant select on public.proveedores, public.compras, public.detalle_compra,
  public.recepciones_compra, public.detalle_recepcion_compra, public.pedidos,
  public.detalle_pedido, public.consumos_pedido, public.historial_pedido,
  public.reversiones_pedido, public.configuracion_negocio to authenticated;
grant select, insert, update, delete on public.proveedor_insumos to authenticated;

create or replace function public.crear_compra(
  p_clave_idempotencia uuid, p_proveedor_id uuid, p_lineas jsonb, p_observacion text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_compra_id uuid;
  v_line jsonb;
  v_insumo_id uuid;
  v_cantidad numeric;
  v_costo numeric;
begin
  if (select auth.uid()) is null or (select public.rol_actual()) not in ('admin', 'almacen') then
    raise exception 'No autorizado para crear compras' using errcode = '42501';
  end if;
  if p_clave_idempotencia is null then
    raise exception 'Clave de operación obligatoria' using errcode = '22023';
  end if;
  select id into v_compra_id from public.compras where clave_idempotencia = p_clave_idempotencia;
  if found then return v_compra_id; end if;
  if not exists (select 1 from public.proveedores where id = p_proveedor_id and activo) then
    raise exception 'Proveedor inexistente o inactivo' using errcode = 'P0002';
  end if;
  if p_lineas is null or jsonb_typeof(p_lineas) is distinct from 'array' or jsonb_array_length(p_lineas) = 0 then
    raise exception 'La compra debe incluir al menos un insumo' using errcode = '22023';
  end if;
  if exists (
    select value->>'insumo_id' from jsonb_array_elements(p_lineas) as item(value)
    group by value->>'insumo_id' having count(*) > 1
  ) then
    raise exception 'No repitas insumos en la compra' using errcode = '22023';
  end if;

  insert into public.compras(clave_idempotencia, proveedor_id, observacion, creado_por)
    values (p_clave_idempotencia, p_proveedor_id, nullif(btrim(p_observacion), ''), (select auth.uid()))
    on conflict (clave_idempotencia) do nothing
    returning id into v_compra_id;
  if v_compra_id is null then
    select id into v_compra_id from public.compras where clave_idempotencia = p_clave_idempotencia;
    return v_compra_id;
  end if;

  for v_line in select value from jsonb_array_elements(p_lineas) as item(value)
  loop
    begin
      v_insumo_id := (v_line->>'insumo_id')::uuid;
      v_cantidad := (v_line->>'cantidad')::numeric;
      v_costo := (v_line->>'costo_unitario')::numeric;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Insumo, cantidad o costo inválidos' using errcode = '22023';
    end;
    if v_cantidad is null or v_cantidad <= 0 or v_costo is null or v_costo < 0 then
      raise exception 'La cantidad debe ser positiva y el costo no negativo' using errcode = '22023';
    end if;
    if not exists (select 1 from public.insumos where id = v_insumo_id and activo) then
      raise exception 'La compra contiene un insumo inexistente o inactivo' using errcode = '22023';
    end if;
    insert into public.detalle_compra(compra_id, insumo_id, cantidad_solicitada, costo_unitario)
      values (v_compra_id, v_insumo_id, v_cantidad, v_costo);
  end loop;
  return v_compra_id;
end
$$;

create or replace function public.guardar_proveedor(
  p_id uuid, p_nombre text, p_contacto text, p_telefono text, p_correo text, p_direccion text, p_activo boolean
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if (select auth.uid()) is null or (select public.rol_actual()) not in ('admin', 'almacen') then
    raise exception 'No autorizado para gestionar proveedores' using errcode = '42501';
  end if;
  if p_nombre is null or char_length(btrim(p_nombre)) not between 1 and 120 then
    raise exception 'El nombre del proveedor es obligatorio' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.proveedores(nombre, contacto, telefono, correo, direccion, activo, creado_por)
      values (btrim(p_nombre), nullif(btrim(p_contacto), ''), nullif(btrim(p_telefono), ''),
        nullif(btrim(p_correo), ''), nullif(btrim(p_direccion), ''), coalesce(p_activo, true), (select auth.uid()))
      returning id into v_id;
  else
    update public.proveedores set nombre = btrim(p_nombre), contacto = nullif(btrim(p_contacto), ''),
      telefono = nullif(btrim(p_telefono), ''), correo = nullif(btrim(p_correo), ''),
      direccion = nullif(btrim(p_direccion), ''), activo = coalesce(p_activo, activo), actualizado_en = now()
      where id = p_id returning id into v_id;
    if not found then raise exception 'Proveedor inexistente' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end
$$;

create or replace function public.recibir_compra(
  p_compra_id uuid, p_clave_idempotencia uuid, p_lineas jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_recepcion_id uuid;
  v_estado text;
  v_line jsonb;
  v_detalle_id uuid;
  v_insumo_id uuid;
  v_cantidad numeric;
  v_costo numeric;
  v_solicitada numeric;
  v_recibida numeric;
  v_stock numeric;
  v_costo_actual numeric;
begin
  if (select auth.uid()) is null or (select public.rol_actual()) not in ('admin', 'almacen') then
    raise exception 'No autorizado para recibir compras' using errcode = '42501';
  end if;
  if p_clave_idempotencia is null or p_lineas is null or jsonb_typeof(p_lineas) is distinct from 'array'
     or jsonb_array_length(p_lineas) = 0 then
    raise exception 'Clave de operación y líneas de recepción obligatorias' using errcode = '22023';
  end if;
  if exists (
    select value->>'detalle_compra_id' from jsonb_array_elements(p_lineas) as item(value)
    group by value->>'detalle_compra_id' having count(*) > 1
  ) or exists (
    select 1 from jsonb_array_elements(p_lineas) as item(value)
    where not exists (
      select 1 from public.detalle_compra d
      where d.id = (item.value->>'detalle_compra_id')::uuid and d.compra_id = p_compra_id
    )
  ) then
    raise exception 'La recepción contiene líneas duplicadas o ajenas a la compra' using errcode = '22023';
  end if;
  select estado into v_estado from public.compras where id = p_compra_id for update;
  if not found then raise exception 'Compra inexistente' using errcode = 'P0002'; end if;
  select id into v_recepcion_id from public.recepciones_compra
    where compra_id = p_compra_id and clave_idempotencia = p_clave_idempotencia;
  if found then return v_recepcion_id; end if;
  if v_estado in ('recibida', 'anulada') then
    raise exception 'Compra cerrada' using errcode = 'P0002';
  end if;
  insert into public.recepciones_compra(compra_id, clave_idempotencia, recibido_por)
    values (p_compra_id, p_clave_idempotencia, (select auth.uid()))
    returning id into v_recepcion_id;

  for v_line in
    select item.value from jsonb_array_elements(p_lineas) as item(value)
    join public.detalle_compra d on d.id = (item.value->>'detalle_compra_id')::uuid
      and d.compra_id = p_compra_id
    order by d.insumo_id
  loop
    begin
      v_detalle_id := (v_line->>'detalle_compra_id')::uuid;
      v_cantidad := (v_line->>'cantidad')::numeric;
      v_costo := (v_line->>'costo_unitario')::numeric;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Línea de recepción inválida' using errcode = '22023';
    end;
    if v_cantidad is null or v_cantidad <= 0 or v_costo is null or v_costo < 0 then
      raise exception 'Cantidad positiva y costo no negativo requeridos' using errcode = '22023';
    end if;
    select insumo_id, cantidad_solicitada, cantidad_recibida
      into v_insumo_id, v_solicitada, v_recibida
      from public.detalle_compra
      where id = v_detalle_id and compra_id = p_compra_id
      for update;
    if not found or v_cantidad > v_solicitada - v_recibida then
      raise exception 'Cantidad excede lo pendiente en la compra' using errcode = '22023';
    end if;
    select stock, costo_unitario into v_stock, v_costo_actual
      from public.insumos where id = v_insumo_id and activo for update;
    if not found then raise exception 'Insumo inexistente o inactivo' using errcode = 'P0002'; end if;

    update public.insumos
      set stock = v_stock + v_cantidad,
          costo_unitario = case
            when v_costo_actual is null then v_costo
            when v_stock + v_cantidad = 0 then v_costo
            else round(((v_stock * v_costo_actual) + (v_cantidad * v_costo)) / (v_stock + v_cantidad), 2)
          end
      where id = v_insumo_id;
    update public.detalle_compra set cantidad_recibida = cantidad_recibida + v_cantidad where id = v_detalle_id;
    insert into public.detalle_recepcion_compra(recepcion_id, detalle_compra_id, cantidad, costo_unitario)
      values (v_recepcion_id, v_detalle_id, v_cantidad, v_costo);
    insert into public.movimientos_inventario(insumo_id, tipo, cantidad_anterior, cantidad_nueva, motivo, usuario_id)
      values (v_insumo_id, 'compra', v_stock, v_stock + v_cantidad,
        'Recepción de compra ' || p_compra_id::text, (select auth.uid()));
  end loop;

  update public.compras c
    set estado = case
      when not exists (
        select 1 from public.detalle_compra d
        where d.compra_id = c.id and d.cantidad_recibida < d.cantidad_solicitada
      ) then 'recibida'
      else 'parcial'
    end,
    actualizado_en = now()
    where c.id = p_compra_id;
  return v_recepcion_id;
end
$$;

create or replace function public.crear_venta(
  p_clave_idempotencia uuid, p_lineas jsonb, p_descuento numeric default 0, p_motivo_descuento text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pedido_id uuid;
  v_subtotal numeric(12,2);
  v_variante record;
  v_line record;
  v_requisito record;
  v_stock numeric;
  v_insumo_nombre text;
begin
  if (select auth.uid()) is null or (select public.rol_actual()) <> 'admin' then
    raise exception 'Solo administración puede confirmar ventas' using errcode = '42501';
  end if;
  if p_clave_idempotencia is null or p_lineas is null or jsonb_typeof(p_lineas) is distinct from 'array'
     or jsonb_array_length(p_lineas) = 0 then
    raise exception 'Clave de operación y líneas de pedido obligatorias' using errcode = '22023';
  end if;
  if p_descuento is null or p_descuento < 0 or
     (p_descuento > 0 and char_length(btrim(coalesce(p_motivo_descuento, ''))) < 5) then
    raise exception 'Descuento inválido o sin justificación' using errcode = '22023';
  end if;
  select id into v_pedido_id from public.pedidos where clave_idempotencia = p_clave_idempotencia;
  if found then return v_pedido_id; end if;
  if exists (
    select value->>'variante_id' from jsonb_array_elements(p_lineas) as item(value)
    group by value->>'variante_id' having count(*) > 1
  ) then raise exception 'No repitas variantes en el pedido' using errcode = '22023'; end if;

  for v_line in
    select (value->>'variante_id')::uuid as variante_id, (value->>'cantidad')::integer as cantidad
    from jsonb_array_elements(p_lineas) as item(value)
  loop
    if v_line.cantidad is null or v_line.cantidad not between 1 and 100 then
      raise exception 'Cantidad de pedido inválida' using errcode = '22023';
    end if;
    select v.id, v.nombre as variante_nombre, v.precio, p.nombre as producto_nombre
      into v_variante
      from public.variantes_producto v join public.productos p on p.id = v.producto_id
      where v.id = v_line.variante_id and v.activo and p.activo;
    if not found or not exists (select 1 from public.recetas r where r.variante_id = v_line.variante_id)
      or not exists (
        select 1 from public.receta_ingredientes ri
        join public.insumos i on i.id = ri.insumo_id and i.activo
        join public.recetas r on r.id = ri.receta_id
        where r.variante_id = v_line.variante_id
      ) then
      raise exception 'Producto inactivo o receta incompleta para una variante' using errcode = '22023';
    end if;
    perform 1 from public.recetas where variante_id = v_line.variante_id for share;
    perform 1 from public.variantes_producto v
      join public.productos p on p.id = v.producto_id
      where v.id = v_line.variante_id for share of v, p;
  end loop;

  select round(sum((value->>'cantidad')::integer * v.precio), 2)
    into v_subtotal
    from jsonb_array_elements(p_lineas) as item(value)
    join public.variantes_producto v on v.id = (value->>'variante_id')::uuid
    join public.productos p on p.id = v.producto_id
    where v.activo and p.activo;
  if p_descuento > v_subtotal then raise exception 'El descuento supera el subtotal' using errcode = '22023'; end if;

  insert into public.pedidos(clave_idempotencia, subtotal, descuento, motivo_descuento, creado_por)
    values (p_clave_idempotencia, v_subtotal, p_descuento, nullif(btrim(p_motivo_descuento), ''), (select auth.uid()))
    on conflict (clave_idempotencia) do nothing
    returning id into v_pedido_id;
  if v_pedido_id is null then
    select id into v_pedido_id from public.pedidos where clave_idempotencia = p_clave_idempotencia;
    return v_pedido_id;
  end if;

  for v_requisito in
    select ri.insumo_id, sum(ri.cantidad * (item.value->>'cantidad')::integer) as cantidad
    from jsonb_array_elements(p_lineas) as item(value)
    join public.recetas r on r.variante_id = (item.value->>'variante_id')::uuid
    join public.receta_ingredientes ri on ri.receta_id = r.id
    group by ri.insumo_id
    order by ri.insumo_id
  loop
    select stock, nombre into v_stock, v_insumo_nombre
      from public.insumos where id = v_requisito.insumo_id and activo for update;
    if not found or v_stock < v_requisito.cantidad then
      raise exception 'Existencia insuficiente de %', coalesce(v_insumo_nombre, v_requisito.insumo_id::text)
        using errcode = '22023';
    end if;
    update public.insumos set stock = v_stock - v_requisito.cantidad where id = v_requisito.insumo_id;
    insert into public.consumos_pedido(pedido_id, insumo_id, cantidad)
      values (v_pedido_id, v_requisito.insumo_id, v_requisito.cantidad);
    insert into public.movimientos_inventario(insumo_id, tipo, cantidad_anterior, cantidad_nueva, motivo, usuario_id)
      values (v_requisito.insumo_id, 'venta', v_stock, v_stock - v_requisito.cantidad,
        'Consumo pedido ' || v_pedido_id::text, (select auth.uid()));
  end loop;

  for v_line in
    select (value->>'variante_id')::uuid as variante_id, (value->>'cantidad')::integer as cantidad
    from jsonb_array_elements(p_lineas) as item(value)
  loop
    select v.nombre as variante_nombre, v.precio, p.nombre as producto_nombre,
      (select case when bool_and(i.costo_unitario is not null)
         then sum(ri.cantidad * i.costo_unitario) else null end
       from public.recetas r join public.receta_ingredientes ri on ri.receta_id = r.id
       join public.insumos i on i.id = ri.insumo_id
       where r.variante_id = v.id) as costo_unitario
      into v_variante
      from public.variantes_producto v join public.productos p on p.id = v.producto_id
      where v.id = v_line.variante_id;
    insert into public.detalle_pedido(
      pedido_id, variante_id, producto_nombre_snapshot, variante_nombre_snapshot, cantidad,
      precio_unitario_snapshot, costo_unitario_snapshot
    ) values (
      v_pedido_id, v_line.variante_id, v_variante.producto_nombre, v_variante.variante_nombre,
      v_line.cantidad, v_variante.precio, v_variante.costo_unitario
    );
  end loop;
  insert into public.historial_pedido(pedido_id, estado_nuevo, usuario_id)
    values (v_pedido_id, 'confirmado', (select auth.uid()));
  return v_pedido_id;
end
$$;

create or replace function public.cambiar_estado_pedido(p_pedido_id uuid, p_nuevo_estado text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_estado text;
begin
  if (select auth.uid()) is null or (select public.rol_actual()) not in ('admin', 'cocina') then
    raise exception 'No autorizado para cambiar pedidos' using errcode = '42501';
  end if;
  if p_nuevo_estado not in ('preparando', 'listo') then
    raise exception 'Estado de pedido no permitido' using errcode = '22023';
  end if;
  select estado into v_estado from public.pedidos where id = p_pedido_id for update;
  if not found or not ((v_estado = 'confirmado' and p_nuevo_estado = 'preparando')
    or (v_estado = 'preparando' and p_nuevo_estado = 'listo')) then
    raise exception 'Transición de estado inválida' using errcode = '22023';
  end if;
  update public.pedidos set estado = p_nuevo_estado, actualizado_en = now() where id = p_pedido_id;
  insert into public.historial_pedido(pedido_id, estado_anterior, estado_nuevo, usuario_id)
    values (p_pedido_id, v_estado, p_nuevo_estado, (select auth.uid()));
end
$$;

create or replace function public.anular_pedido(p_pedido_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_estado text;
  v_consumo record;
  v_stock numeric;
begin
  if (select auth.uid()) is null or (select public.rol_actual()) <> 'admin' then
    raise exception 'Solo administración puede anular pedidos' using errcode = '42501';
  end if;
  if p_motivo is null or char_length(btrim(p_motivo)) < 5 then
    raise exception 'El motivo de anulación es obligatorio' using errcode = '22023';
  end if;
  select estado into v_estado from public.pedidos where id = p_pedido_id for update;
  if not found then raise exception 'Pedido inexistente' using errcode = 'P0002'; end if;
  if v_estado = 'anulado' then return; end if;
  if v_estado <> 'confirmado' then
    raise exception 'Solo se anulan pedidos antes de iniciar la preparación' using errcode = '22023';
  end if;
  insert into public.reversiones_pedido(pedido_id, motivo, usuario_id)
    values (p_pedido_id, btrim(p_motivo), (select auth.uid()));
  for v_consumo in
    select insumo_id, cantidad from public.consumos_pedido
    where pedido_id = p_pedido_id order by insumo_id
  loop
    select stock into v_stock from public.insumos where id = v_consumo.insumo_id for update;
    if not found then raise exception 'No se pudo revertir un insumo' using errcode = 'P0002'; end if;
    update public.insumos set stock = v_stock + v_consumo.cantidad where id = v_consumo.insumo_id;
    insert into public.movimientos_inventario(insumo_id, tipo, cantidad_anterior, cantidad_nueva, motivo, usuario_id)
      values (v_consumo.insumo_id, 'devolucion', v_stock, v_stock + v_consumo.cantidad,
        'Reversión pedido ' || p_pedido_id::text, (select auth.uid()));
  end loop;
  update public.pedidos set estado = 'anulado', actualizado_en = now() where id = p_pedido_id;
  insert into public.historial_pedido(pedido_id, estado_anterior, estado_nuevo, motivo, usuario_id)
    values (p_pedido_id, v_estado, 'anulado', btrim(p_motivo), (select auth.uid()));
end
$$;

create or replace function public.guardar_configuracion(
  p_nombre text, p_telefono text, p_direccion text, p_moneda text, p_zona_horaria text
)
returns public.configuracion_negocio
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_config public.configuracion_negocio;
begin
  if (select auth.uid()) is null or (select public.rol_actual()) <> 'admin' then
    raise exception 'Solo administración puede modificar la configuración' using errcode = '42501';
  end if;
  if p_nombre is null or char_length(btrim(p_nombre)) not between 1 and 120
    or p_moneda !~ '^[A-Z]{3}$' or not exists (
      select 1 from pg_timezone_names where name = p_zona_horaria
    ) then
    raise exception 'Nombre, moneda o zona horaria inválidos' using errcode = '22023';
  end if;
  insert into public.configuracion_negocio(id, nombre, telefono, direccion, moneda, zona_horaria, actualizado_por)
    values (true, btrim(p_nombre), nullif(btrim(p_telefono), ''), nullif(btrim(p_direccion), ''),
      p_moneda, p_zona_horaria, (select auth.uid()))
  on conflict (id) do update set
    nombre = excluded.nombre, telefono = excluded.telefono, direccion = excluded.direccion,
    moneda = excluded.moneda, zona_horaria = excluded.zona_horaria,
    actualizado_por = excluded.actualizado_por, actualizado_en = now()
  returning * into v_config;
  return v_config;
end
$$;

create or replace function public.resumen_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_hoy date;
  v_zona text;
  v_inicio_dia timestamptz;
  v_inicio_semana timestamptz;
  v_inicio_mes timestamptz;
  v_result jsonb;
begin
  if (select auth.uid()) is null or (select public.rol_actual()) not in ('admin', 'almacen', 'cocina') then
    raise exception 'No autorizado para consultar el panel' using errcode = '42501';
  end if;
  select zona_horaria into v_zona from public.configuracion_negocio where id = true;
  v_zona := coalesce(v_zona, 'America/La_Paz');
  v_hoy := timezone(v_zona, now())::date;
  v_inicio_dia := v_hoy::timestamp at time zone v_zona;
  v_inicio_semana := date_trunc('week', v_hoy)::timestamp at time zone v_zona;
  v_inicio_mes := date_trunc('month', v_hoy)::timestamp at time zone v_zona;
  select jsonb_build_object(
    'ventas_hoy', (select coalesce(sum(p.total), 0) from public.pedidos p
      where p.estado <> 'anulado' and p.creado_en >= v_inicio_dia),
    'ventas_semana', (select coalesce(sum(p.total), 0) from public.pedidos p
      where p.estado <> 'anulado' and p.creado_en >= v_inicio_semana),
    'ventas_mes', (select coalesce(sum(p.total), 0) from public.pedidos p
      where p.estado <> 'anulado' and p.creado_en >= v_inicio_mes),
    'pedidos_pendientes', (select count(*) from public.pedidos p
      where p.estado in ('confirmado', 'preparando')),
    'margen_mes_estimado', (
      select case when coalesce(bool_and(o.costo_completo), false)
        then coalesce(sum(o.total - o.costo), 0) else null end
      from (
        select p.id, p.total, bool_and(d.costo_unitario_snapshot is not null) as costo_completo,
          coalesce(sum(d.cantidad * d.costo_unitario_snapshot), 0) as costo
        from public.pedidos p join public.detalle_pedido d on d.pedido_id = p.id
        where p.estado <> 'anulado' and p.creado_en >= v_inicio_mes
        group by p.id, p.total
      ) o
    ),
    'alertas_stock', (select count(*) from public.insumos i where i.activo and i.stock < i.stock_minimo),
    'productos_mas_vendidos', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', ranked.nombre, 'cantidad', ranked.cantidad))
      from (
        select dp.producto_nombre_snapshot || ' ' || dp.variante_nombre_snapshot as nombre,
          sum(dp.cantidad)::integer as cantidad
        from public.pedidos p join public.detalle_pedido dp on dp.pedido_id = p.id
        where p.estado <> 'anulado' and p.creado_en >= v_inicio_mes
        group by dp.producto_nombre_snapshot, dp.variante_nombre_snapshot
        order by sum(dp.cantidad) desc
        limit 5
      ) ranked
    ), '[]'::jsonb),
    'compras_recientes', coalesce((
      select jsonb_agg(jsonb_build_object('id', ranked.id, 'proveedor', ranked.proveedor,
        'estado', ranked.estado, 'creado_en', ranked.creado_en))
      from (
        select c.id, pr.nombre as proveedor, c.estado, c.creado_en
        from public.compras c join public.proveedores pr on pr.id = c.proveedor_id
        order by c.creado_en desc limit 5
      ) ranked
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end
$$;

revoke all on function public.crear_compra(uuid, uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.guardar_proveedor(uuid, text, text, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.recibir_compra(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.crear_venta(uuid, jsonb, numeric, text) from public, anon, authenticated;
revoke all on function public.cambiar_estado_pedido(uuid, text) from public, anon, authenticated;
revoke all on function public.anular_pedido(uuid, text) from public, anon, authenticated;
revoke all on function public.guardar_configuracion(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.resumen_dashboard() from public, anon, authenticated;
grant execute on function public.crear_compra(uuid, uuid, jsonb, text) to authenticated;
grant execute on function public.guardar_proveedor(uuid, text, text, text, text, text, boolean) to authenticated;
grant execute on function public.recibir_compra(uuid, uuid, jsonb) to authenticated;
grant execute on function public.crear_venta(uuid, jsonb, numeric, text) to authenticated;
grant execute on function public.cambiar_estado_pedido(uuid, text) to authenticated;
grant execute on function public.anular_pedido(uuid, text) to authenticated;
grant execute on function public.guardar_configuracion(text, text, text, text, text) to authenticated;
grant execute on function public.resumen_dashboard() to authenticated;
