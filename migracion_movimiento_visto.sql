-- =====================================================================
-- A QUÉ HORA SE ESCANEÓ CADA PIEZA (29-dic-2026)
--
-- Qué resuelve: si alguien arma un pedido mientras otra persona cuenta, o una
-- venta hecha sin internet sube cuando ya se contó, esas piezas se restaban DOS
-- veces: el conteo ya no las vio y luego el movimiento las volvía a quitar.
-- "fecha" es cuándo se guardó; "visto" es cuándo se escaneó la pieza (o se
-- contó). Comparando las dos, el panel sabe qué ya venía incluido en el conteo.
--
-- Solo agrega una columna, vacía para todo lo anterior. No cambia ningún dato,
-- ningún stock ni ninguna regla de la base. La tienda y el bot no la usan.
-- Se puede correr dos veces sin romper nada.
-- Correr ANTES de publicar el panel del 29-dic-2026 (mesa v2).
-- Para quitarla (solo si antes se regresa el panel a la versión anterior):
--   alter table movimientos drop column if exists visto;
-- =====================================================================

alter table movimientos add column if not exists visto bigint;
comment on column movimientos.visto is 'Hora (ms) en que se escaneó o contó la pieza. Vacío = igual que fecha.';

-- Que la API la vea de inmediato.
notify pgrst, 'reload schema';

-- Comprobación: debe regresar UNA fila:  bigint | true | 0
select data_type as tipo,
       has_column_privilege('authenticated', 'public.movimientos', 'visto', 'insert') as panel_puede,
       (select count(*) from movimientos where visto is not null) as con_dato
from information_schema.columns
where table_schema = 'public' and table_name = 'movimientos' and column_name = 'visto';
