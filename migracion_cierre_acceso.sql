-- =====================================================================
-- CERRAR LA BASE A QUIEN NO TIENE SESIÓN (29-dic-2026, aprobado por Alan)
--
-- Qué pasaba: la llave pública de la base va escrita en la página de la tienda
-- y en la del panel, a la vista de cualquiera. Con esa sola llave se podían
-- ver, cambiar y borrar productos, movimientos, notas, gastos y usuarios, ver
-- lo que cuesta cada producto y enlistar las fotos que mandan las clientas.
--
-- Qué queda:
--   · Sin sesión: solo leer el catálogo, y solo las columnas que enseña la
--     tienda (app/lib/productos.ts, COLS_PRODUCTO). Ni costo ni lote de origen.
--     Si la tienda necesita otra columna con la llave pública, se agrega abajo.
--   · Con sesión (panel): todo igual, menos dar de alta, cambiar de rol o
--     quitar usuarios. Eso lo hace la tienda en /api/panel/usuarios, y solo si
--     quien pide es administrador.
--   · Servidor (tienda y bot, llave de servicio): igual que antes.
--
-- Van dos candados: los permisos y las reglas por renglón (RLS). Con uno solo,
-- un «grant all» corrido por error volvería a abrir todo.
--
-- Se puede correr más de una vez. El regreso está al final.
-- =====================================================================
begin;

-- 1) Tablas del panel
revoke all on public.productos, public.movimientos, public.notas, public.gastos,
              public.tmk_usuarios, public.tmk_config_global from anon;
grant select (sku, nombre, nombre_seo, marca, categoria, variante, precio_mxn, stock, stock_min, foto, notas, barcode,
              mayoreo_precio, mayoreo_desde, mayoreo_familia, mayoreo_nota) on public.productos to anon;
revoke insert, update, delete on public.tmk_usuarios from authenticated;

do $$
declare t text;
begin
  foreach t in array array['productos','movimientos','notas','gastos','tmk_usuarios','tmk_config_global'] loop
    execute format('drop policy if exists auth_only on public.%I', t);
    execute format('drop policy if exists con_sesion on public.%I', t);
    execute format('create policy con_sesion on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
drop policy if exists tienda_lee_catalogo on public.productos;
create policy tienda_lee_catalogo on public.productos for select to anon using (true);

-- 2) Tablero de mercadotecnia (centro de comando): nadie lo usa desde el 26-jul-2026
do $$
declare t text;
begin
  foreach t in array array['mkt_negocios','mkt_campanas','mkt_campana_metricas','mkt_contenidos','mkt_ventas_mensuales','mkt_decisiones_ia'] loop
    if to_regclass('public.'||t) is not null then
      execute format('revoke all on public.%I from anon', t);
      execute format('drop policy if exists acceso_total on public.%I', t);
      execute format('drop policy if exists con_sesion on public.%I', t);
      execute format('create policy con_sesion on public.%I for all to authenticated using (true) with check (true)', t);
    end if;
  end loop;
end $$;

-- 3) Funciones que solo llama el servidor (cobrar un pedido, descontar un lote, limpiar)
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname in ('procesar_pago_web','descontar_inventario_lote','mk_limpiar') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- 4) Fotos: cada una se sigue viendo con su enlace; lo que se quita es poder enlistarlas todas
drop policy if exists "Public Access" on storage.objects;

commit;

-- ---------------------------------------------------------------------
-- REGRESO, solo si algo deja de funcionar (vuelve a abrir la base):
--   alter table public.productos disable row level security;   -- y las otras cinco
--   grant select, insert, update, delete on public.productos, public.movimientos, public.notas, public.gastos,
--     public.tmk_usuarios to anon, authenticated;
--   create policy "Public Access" on storage.objects for select to public using (bucket_id = 'lotes-fotos');
-- ---------------------------------------------------------------------
