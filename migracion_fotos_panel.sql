-- =====================================================================
-- ESPACIO PARA LAS FOTOS QUE SE TOMAN EN EL PANEL (29-dic-2026, aprobado por Alan)
--
-- Qué pasaba: esas fotos se guardaban como texto dentro de cada producto. 54 así
-- pesaban 1.3 MB cada vez que alguien abría el panel, y la base tiene un tope de
-- 5 GB al mes.
--
-- Qué queda:
--   · Cada foto se ve con su enlace, igual que las de la tienda.
--   · Con sesión (panel): solo agregar fotos nuevas en este espacio. No cambiar,
--     no borrar, no enlistar, ni subir a los otros espacios.
--   · Sin sesión: nada más verlas con su enlace.
--   · Servidor (llave de servicio): igual que en los demás espacios.
--
-- OJO con el nombre: no puede contener «product-photos». La tienda pone a la venta
-- todo lo que tenga existencia y una foto de ahí (app/lib/productos.ts y
-- app/lib/productosTienda.ts), y estos productos no se venden en la tienda.
--
-- Se puede correr más de una vez. El regreso está al final.
-- =====================================================================
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-panel', 'fotos-panel', true, 1048576, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists fotos_panel_agrega on storage.objects;
create policy fotos_panel_agrega on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-panel');

commit;

-- ---------------------------------------------------------------------
-- REGRESO (las fotos ya subidas se siguen viendo; solo deja de poder agregar el panel):
--   drop policy if exists fotos_panel_agrega on storage.objects;
-- ---------------------------------------------------------------------
