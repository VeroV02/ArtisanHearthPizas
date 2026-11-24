create table if not exists public.categorias_producto (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique check (char_length(btrim(nombre)) between 1 and 80),
  descripcion text,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

create table if not exists public.productos (
  id uuid primary key default gen_random_uuid(),
  categoria_id uuid references public.categorias_producto(id) on delete set null,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 120),
  descripcion text,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (categoria_id, nombre)
);

create table if not exists public.variantes_producto (
  id uuid primary key default gen_random_uuid(),
  producto_id uuid not null references public.productos(id) on delete restrict,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 60),
  precio numeric(12,2) not null check (precio >= 0),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (producto_id, nombre)
);

create table if not exists public.recetas (
  id uuid primary key default gen_random_uuid(),
  variante_id uuid not null unique references public.variantes_producto(id) on delete restrict,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists public.receta_ingredientes (
  receta_id uuid not null references public.recetas(id) on delete cascade,
  insumo_id uuid not null references public.insumos(id) on delete restrict,
  cantidad numeric(12,3) not null check (cantidad > 0),
  primary key (receta_id, insumo_id)
);

create index if not exists productos_categoria_idx
  on public.productos(categoria_id);
create index if not exists variantes_producto_producto_idx
  on public.variantes_producto(producto_id);
create index if not exists receta_ingredientes_insumo_idx
  on public.receta_ingredientes(insumo_id);

alter table public.categorias_producto enable row level security;
alter table public.productos enable row level security;
alter table public.variantes_producto enable row level security;
alter table public.recetas enable row level security;
alter table public.receta_ingredientes enable row level security;

create policy categorias_producto_leer on public.categorias_producto
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen', 'cocina'));
create policy categorias_producto_admin on public.categorias_producto
  for all to authenticated
  using ((select public.rol_actual()) = 'admin')
  with check ((select public.rol_actual()) = 'admin');

create policy productos_leer on public.productos
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen', 'cocina'));
create policy productos_admin on public.productos
  for all to authenticated
  using ((select public.rol_actual()) = 'admin')
  with check ((select public.rol_actual()) = 'admin');

create policy variantes_producto_leer on public.variantes_producto
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen', 'cocina'));
create policy variantes_producto_admin on public.variantes_producto
  for all to authenticated
  using ((select public.rol_actual()) = 'admin')
  with check ((select public.rol_actual()) = 'admin');

create policy recetas_leer on public.recetas
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen', 'cocina'));
create policy recetas_admin on public.recetas
  for all to authenticated
  using ((select public.rol_actual()) = 'admin')
  with check ((select public.rol_actual()) = 'admin');

create policy receta_ingredientes_leer on public.receta_ingredientes
  for select to authenticated using ((select public.rol_actual()) in ('admin', 'almacen', 'cocina'));
create policy receta_ingredientes_admin on public.receta_ingredientes
  for all to authenticated
  using ((select public.rol_actual()) = 'admin')
  with check ((select public.rol_actual()) = 'admin');

revoke all on public.categorias_producto, public.productos, public.variantes_producto,
  public.recetas, public.receta_ingredientes from anon, authenticated;
grant select on public.categorias_producto, public.productos, public.variantes_producto,
  public.recetas, public.receta_ingredientes to authenticated;
grant insert, update on public.categorias_producto, public.productos,
  public.variantes_producto to authenticated;

create or replace function public.guardar_receta(p_variante_id uuid, p_ingredientes jsonb)
returns public.recetas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_receta public.recetas;
  v_linea jsonb;
  v_insumo_id uuid;
  v_cantidad numeric;
begin
  if (select auth.uid()) is null or (select public.rol_actual()) <> 'admin' then
    raise exception 'Solo administración puede modificar recetas' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.variantes_producto
    where id = p_variante_id and activo
  ) then
    raise exception 'La variante no existe o está inactiva' using errcode = 'P0002';
  end if;
  if p_ingredientes is null or jsonb_typeof(p_ingredientes) is distinct from 'array'
     or jsonb_array_length(p_ingredientes) = 0 then
    raise exception 'La receta debe contener al menos un ingrediente' using errcode = '22023';
  end if;
  if exists (
    select value->>'insumo_id'
    from jsonb_array_elements(p_ingredientes) as items(value)
    group by value->>'insumo_id'
    having count(*) > 1
  ) then
    raise exception 'La receta no puede repetir un ingrediente' using errcode = '22023';
  end if;

  for v_linea in select value from jsonb_array_elements(p_ingredientes) as items(value)
  loop
    begin
      v_insumo_id := (v_linea->>'insumo_id')::uuid;
      v_cantidad := (v_linea->>'cantidad')::numeric;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Ingrediente o cantidad inválidos' using errcode = '22023';
    end;
    if v_cantidad is null or v_cantidad <= 0 or v_cantidad > 999999999 then
      raise exception 'Cada cantidad debe ser mayor que cero y válida' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.insumos
      where id = v_insumo_id and activo
    ) then
      raise exception 'La receta contiene un insumo inexistente o inactivo' using errcode = '22023';
    end if;
  end loop;

  insert into public.recetas(variante_id)
    values (p_variante_id)
    on conflict (variante_id) do update set actualizado_en = now()
    returning * into v_receta;

  delete from public.receta_ingredientes where receta_id = v_receta.id;
  insert into public.receta_ingredientes(receta_id, insumo_id, cantidad)
    select v_receta.id, (value->>'insumo_id')::uuid, (value->>'cantidad')::numeric
    from jsonb_array_elements(p_ingredientes) as items(value);

  return v_receta;
end
$$;

create or replace view public.costos_receta
with (security_invoker = true)
as
select
  r.id as receta_id,
  r.variante_id,
  count(ri.insumo_id)::integer as cantidad_ingredientes,
  sum(ri.cantidad * i.costo_unitario) as costo_estimado,
  coalesce(bool_and(i.costo_unitario is not null), false) as costo_completo
from public.recetas r
left join public.receta_ingredientes ri on ri.receta_id = r.id
left join public.insumos i on i.id = ri.insumo_id
group by r.id, r.variante_id;

revoke all on public.costos_receta from anon, authenticated;
grant select on public.costos_receta to authenticated;
revoke all on function public.guardar_receta(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.guardar_receta(uuid, jsonb) to authenticated;
