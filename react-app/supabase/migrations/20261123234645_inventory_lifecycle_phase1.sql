-- Additive inventory lifecycle migration for the existing Artisan Hearth schema.
-- Keeps stock_minimo and all existing inventory rows intact.

alter table public.insumos
  add column if not exists activo boolean not null default true,
  add column if not exists desactivado_en timestamptz,
  add column if not exists desactivado_por uuid references auth.users(id),
  add column if not exists motivo_desactivacion text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.insumos'::regclass
      and conname = 'insumos_nombre_largo_check'
  ) then
    alter table public.insumos
      add constraint insumos_nombre_largo_check
      check (char_length(btrim(nombre)) between 1 and 120);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.insumos'::regclass
      and conname = 'insumos_unidad_largo_check'
  ) then
    alter table public.insumos
      add constraint insumos_unidad_largo_check
      check (char_length(btrim(unidad)) between 1 and 20);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.insumos'::regclass
      and conname = 'insumos_costo_no_negativo_check'
  ) then
    alter table public.insumos
      add constraint insumos_costo_no_negativo_check
      check (costo_unitario is null or costo_unitario >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.insumos'::regclass
      and conname = 'insumos_estado_desactivado_check'
  ) then
    alter table public.insumos
      add constraint insumos_estado_desactivado_check
      check (
        (activo and desactivado_en is null and desactivado_por is null and motivo_desactivacion is null)
        or (
          not activo and desactivado_en is not null and desactivado_por is not null
          and motivo_desactivacion is not null
          and char_length(btrim(motivo_desactivacion)) >= 5
        )
      );
  end if;
end
$$;

alter table public.insumos
  add column if not exists estado text generated always as (
    case
      when stock_minimo = 0 then 'optimo'
      when stock < stock_minimo then 'critico'
      when stock <= stock_minimo * 1.25 then 'moderado'
      else 'optimo'
    end
  ) stored;

alter table public.movimientos_inventario
  add column if not exists anulado_en timestamptz,
  add column if not exists anulado_por uuid references auth.users(id),
  add column if not exists motivo_anulacion text,
  add column if not exists anula_movimiento_id bigint references public.movimientos_inventario(id);

alter table public.movimientos_inventario
  drop constraint if exists movimientos_inventario_tipo_check;

alter table public.movimientos_inventario
  add constraint movimientos_inventario_tipo_check
  check (tipo in ('ajuste', 'correccion', 'anulacion'));

create unique index if not exists movimientos_inventario_anula_unico_idx
  on public.movimientos_inventario(anula_movimiento_id)
  where anula_movimiento_id is not null;
create index if not exists insumos_activos_nombre_idx
  on public.insumos(nombre) where activo;
create index if not exists movimientos_insumo_fecha_idx
  on public.movimientos_inventario(insumo_id, creado_en desc);
create index if not exists movimientos_corrige_idx
  on public.movimientos_inventario(corrige_movimiento_id)
  where corrige_movimiento_id is not null;

create or replace function public.marcar_insumo_actualizado()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.actualizado_en = now();
  return new;
end
$$;

drop trigger if exists insumos_marcar_actualizado on public.insumos;
create trigger insumos_marcar_actualizado
before update on public.insumos
for each row execute function public.marcar_insumo_actualizado();

create or replace function public.puede_gestionar_insumos()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select rol = 'admin' or (rol = 'almacen' and puede_ajustar)
      from public.perfiles
      where id = (select auth.uid())
    ),
    false
  )
$$;

drop policy if exists perfil_propio on public.perfiles;
create policy perfil_propio on public.perfiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists insumos_leer on public.insumos;
create policy insumos_leer on public.insumos
  for select to authenticated
  using (
    (select public.rol_actual()) in ('admin', 'almacen', 'cocina')
    and (activo or (select public.rol_actual()) = 'admin')
  );

drop policy if exists insumos_crear on public.insumos;
create policy insumos_crear on public.insumos
  for insert to authenticated
  with check ((select public.puede_gestionar_insumos()));

drop policy if exists insumos_actualizar on public.insumos;
create policy insumos_actualizar on public.insumos
  for update to authenticated
  using (activo and (select public.puede_gestionar_insumos()))
  with check ((select public.puede_gestionar_insumos()));

drop policy if exists movimientos_leer on public.movimientos_inventario;
create policy movimientos_leer on public.movimientos_inventario
  for select to authenticated
  using ((select public.rol_actual()) in ('admin', 'almacen'));

revoke all on public.insumos, public.movimientos_inventario, public.perfiles
  from anon, authenticated;
grant select on public.insumos, public.movimientos_inventario, public.perfiles
  to authenticated;
grant update (nombre, categoria, unidad, stock_minimo, costo_unitario, proveedor)
  on public.insumos to authenticated;

create or replace function public.crear_insumo(
  p_nombre text,
  p_categoria text,
  p_unidad text,
  p_stock_minimo numeric,
  p_stock_inicial numeric,
  p_costo_unitario numeric default null,
  p_proveedor text default null
)
returns public.insumos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_insumo public.insumos;
begin
  if (select auth.uid()) is null or not public.puede_gestionar_insumos() then
    raise exception 'No autorizado para crear insumos' using errcode = '42501';
  end if;
  if p_nombre is null or char_length(btrim(p_nombre)) not between 1 and 120
     or p_unidad is null or char_length(btrim(p_unidad)) not between 1 and 20 then
    raise exception 'Nombre (1-120) y unidad (1-20) son obligatorios' using errcode = '22023';
  end if;
  if p_stock_minimo is null or p_stock_minimo < 0
     or p_stock_inicial is null or p_stock_inicial < 0
     or (p_costo_unitario is not null and p_costo_unitario < 0) then
    raise exception 'Las cantidades y el costo deben ser mayores o iguales a cero' using errcode = '22023';
  end if;

  insert into public.insumos (
    nombre, categoria, unidad, stock, stock_minimo, costo_unitario, proveedor
  )
  values (
    btrim(p_nombre), nullif(btrim(p_categoria), ''), btrim(p_unidad), 0,
    p_stock_minimo, p_costo_unitario, nullif(btrim(p_proveedor), '')
  )
  returning * into v_insumo;

  if p_stock_inicial > 0 then
    update public.insumos
      set stock = p_stock_inicial
      where id = v_insumo.id
      returning * into v_insumo;

    insert into public.movimientos_inventario (
      insumo_id, tipo, cantidad_anterior, cantidad_nueva, motivo, usuario_id
    )
    values (
      v_insumo.id, 'ajuste', 0, p_stock_inicial, 'Stock inicial', (select auth.uid())
    );
  end if;

  return v_insumo;
end
$$;

create or replace function public.ajustar_stock(
  p_insumo_id uuid,
  p_nueva_cantidad numeric,
  p_motivo text,
  p_corrige_movimiento_id bigint default null
)
returns public.movimientos_inventario
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actual numeric;
  v_mov public.movimientos_inventario;
begin
  if (select auth.uid()) is null or not public.puede_gestionar_insumos() then
    raise exception 'No autorizado para ajustar existencias' using errcode = '42501';
  end if;
  if p_nueva_cantidad is null or p_nueva_cantidad < 0 then
    raise exception 'La cantidad debe ser un número mayor o igual a 0' using errcode = '22023';
  end if;
  if p_motivo is null or char_length(btrim(p_motivo)) < 5 then
    raise exception 'El motivo es obligatorio (mínimo 5 caracteres)' using errcode = '22023';
  end if;

  select stock into v_actual
    from public.insumos
    where id = p_insumo_id and activo
    for update;
  if not found then
    raise exception 'Insumo inexistente o desactivado' using errcode = 'P0002';
  end if;

  if p_corrige_movimiento_id is not null then
    if not exists (
      select 1 from public.movimientos_inventario
      where id = p_corrige_movimiento_id
        and insumo_id = p_insumo_id
        and tipo <> 'anulacion'
        and anulado_en is null
    ) then
      raise exception 'Movimiento que se desea corregir inválido' using errcode = '22023';
    end if;
    if exists (
      select 1 from public.movimientos_inventario
      where insumo_id = p_insumo_id
        and id > p_corrige_movimiento_id
        and tipo <> 'anulacion'
        and anulado_en is null
    ) then
      raise exception 'Solo se puede corregir el movimiento vigente más reciente' using errcode = '22023';
    end if;
  end if;

  update public.insumos set stock = p_nueva_cantidad where id = p_insumo_id;
  insert into public.movimientos_inventario (
    insumo_id, tipo, cantidad_anterior, cantidad_nueva, motivo, usuario_id, corrige_movimiento_id
  )
  values (
    p_insumo_id,
    case when p_corrige_movimiento_id is null then 'ajuste' else 'correccion' end,
    v_actual, p_nueva_cantidad, btrim(p_motivo), (select auth.uid()), p_corrige_movimiento_id
  )
  returning * into v_mov;

  return v_mov;
end
$$;

create or replace function public.desactivar_insumo(p_insumo_id uuid, p_motivo text)
returns public.insumos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_insumo public.insumos;
begin
  if (select auth.uid()) is null or (select public.rol_actual()) <> 'admin' then
    raise exception 'Solo administración puede desactivar insumos' using errcode = '42501';
  end if;
  if p_motivo is null or char_length(btrim(p_motivo)) < 5 then
    raise exception 'El motivo es obligatorio (mínimo 5 caracteres)' using errcode = '22023';
  end if;

  update public.insumos
    set activo = false,
        desactivado_en = now(),
        desactivado_por = (select auth.uid()),
        motivo_desactivacion = btrim(p_motivo)
    where id = p_insumo_id and activo
    returning * into v_insumo;

  if not found then
    raise exception 'Insumo inexistente o ya desactivado' using errcode = 'P0002';
  end if;
  return v_insumo;
end
$$;

create or replace function public.anular_movimiento(p_movimiento_id bigint, p_motivo text)
returns public.movimientos_inventario
language plpgsql
security definer
set search_path = public
as $$
declare
  v_original public.movimientos_inventario;
  v_stock numeric;
  v_anulacion public.movimientos_inventario;
begin
  if (select auth.uid()) is null or not public.puede_gestionar_insumos() then
    raise exception 'No autorizado para anular movimientos' using errcode = '42501';
  end if;
  if p_motivo is null or char_length(btrim(p_motivo)) < 5 then
    raise exception 'El motivo es obligatorio (mínimo 5 caracteres)' using errcode = '22023';
  end if;

  select * into v_original
    from public.movimientos_inventario
    where id = p_movimiento_id
    for update;
  if not found or v_original.tipo = 'anulacion' or v_original.anulado_en is not null then
    raise exception 'Movimiento inexistente o ya anulado' using errcode = 'P0002';
  end if;

  select stock into v_stock
    from public.insumos
    where id = v_original.insumo_id and activo
    for update;
  if not found then
    raise exception 'El insumo está desactivado' using errcode = 'P0002';
  end if;
  if v_stock <> v_original.cantidad_nueva or exists (
    select 1 from public.movimientos_inventario
    where insumo_id = v_original.insumo_id
      and id > v_original.id
      and tipo <> 'anulacion'
      and anulado_en is null
  ) then
    raise exception 'Hay movimientos posteriores; registre una corrección auditada' using errcode = '22023';
  end if;

  update public.insumos set stock = v_original.cantidad_anterior
    where id = v_original.insumo_id;
  update public.movimientos_inventario
    set anulado_en = now(),
        anulado_por = (select auth.uid()),
        motivo_anulacion = btrim(p_motivo)
    where id = v_original.id;

  insert into public.movimientos_inventario (
    insumo_id, tipo, cantidad_anterior, cantidad_nueva, motivo, usuario_id, anula_movimiento_id
  )
  values (
    v_original.insumo_id, 'anulacion', v_stock, v_original.cantidad_anterior,
    btrim(p_motivo), (select auth.uid()), v_original.id
  )
  returning * into v_anulacion;

  return v_anulacion;
end
$$;

revoke all on function public.rol_actual() from public, anon;
revoke all on function public.puede_ajustar_stock() from public, anon;
revoke all on function public.puede_gestionar_insumos() from public, anon;
revoke all on function public.rls_auto_enable() from public, anon, authenticated;
revoke all on function public.marcar_insumo_actualizado() from public, anon, authenticated;
revoke all on function public.ajustar_stock(uuid, numeric, text, bigint) from public, anon;
revoke all on function public.crear_insumo(text, text, text, numeric, numeric, numeric, text) from public, anon;
revoke all on function public.desactivar_insumo(uuid, text) from public, anon;
revoke all on function public.anular_movimiento(bigint, text) from public, anon;

grant execute on function public.rol_actual() to authenticated;
grant execute on function public.puede_ajustar_stock() to authenticated;
grant execute on function public.puede_gestionar_insumos() to authenticated;
grant execute on function public.ajustar_stock(uuid, numeric, text, bigint) to authenticated;
grant execute on function public.crear_insumo(text, text, text, numeric, numeric, numeric, text) to authenticated;
grant execute on function public.desactivar_insumo(uuid, text) to authenticated;
grant execute on function public.anular_movimiento(bigint, text) to authenticated;
