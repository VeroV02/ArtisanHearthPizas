create index if not exists insumos_desactivado_por_idx
  on public.insumos(desactivado_por)
  where desactivado_por is not null;

create index if not exists movimientos_anulado_por_idx
  on public.movimientos_inventario(anulado_por)
  where anulado_por is not null;
