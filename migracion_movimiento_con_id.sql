-- =====================================================================
-- CANDADO: NINGÚN MOVIMIENTO DEL PANEL ENTRA SIN IDENTIFICADOR (29-dic-2026)
-- y permiso para leer los códigos que cambiaron de nombre (lo pide el conteo)
--
-- Qué pasó: el 21-dic un lote de 19 piezas quedó anotado en el historial pero
-- NO se descontó del inventario, y el panel dijo "guardado". Sus movimientos
-- llegaron sin client_id, y la base (migracion_inventario_libro.sql) anota esos
-- sin tocar el stock, porque así llegan los de la venta web, que descuenta sola.
--
-- Qué hace esto: si un movimiento llega desde el PANEL (sesión iniciada en el
-- navegador) sin client_id, la base lo RECHAZA en vez de anotarlo a medias.
-- El panel lo deja pendiente, le pone su id y lo vuelve a mandar solo.
--
-- No cambia ningún dato ni ningún stock. La venta web (procesar_pago_web) y el
-- bot no se tocan: no corren con la sesión del navegador.
-- Se puede correr dos veces sin romper nada.
-- Para quitarlo:  drop trigger if exists mk_mov_00_id on movimientos;
-- =====================================================================

create or replace function mk_mov_exige_id() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Sin "security definer" a propósito: current_user debe ser quien inserta.
  if new.client_id is null and current_user in ('authenticated','anon') then
    raise exception 'MK_SIN_ID: el movimiento de % llegó sin identificador; no se anotó', new.sku
      using errcode = '22023',
            hint = 'Recarga el panel (Cmd + R). El movimiento se vuelve a mandar solo.';
  end if;
  return new;
end $$;

-- El nombre importa: los triggers corren en orden alfabético y este va ANTES
-- de mk_mov_antes.
drop trigger if exists mk_mov_00_id on movimientos;
create trigger mk_mov_00_id before insert on movimientos
  for each row execute function mk_mov_exige_id();

-- El panel lee aquí qué códigos cambiaron de nombre (lo usa el conteo físico para
-- no dejar en 0 un producto que cambió de SKU a medio conteo). La regla de
-- lectura ya existía en migracion_inventario_libro.sql, pero faltaba el permiso
-- de la tabla y la base contestaba "permission denied". Solo lectura.
grant select on sku_renombrados to authenticated;

-- Comprobación: debe regresar UNA fila:
--   mk_mov_00_id, mk_mov_antes, mk_mov_despues | true
select string_agg(tgname, ', ' order by tgname) as disparadores,
       has_table_privilege('authenticated', 'public.sku_renombrados', 'select') as lee_codigos
from pg_trigger
where tgrelid = 'public.movimientos'::regclass and not tgisinternal;
