import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createAdminSupabase } from "../../../lib/supabase";
import { compradorBloqueado, MENSAJE_BLOQUEO } from "../../../lib/antifraude";
import { crearCobro, stripeConfigurado } from "../../../lib/stripe";
import { itemsDeCotizacion, loteFisicoOcupado, resolverItems } from "../../../lib/cotItems";
import { lotesAgotados } from "../../../lib/disponibilidad";
import { entregaManoDe } from "../../../lib/entregaMano";
import { SITE_URL } from "../../../lib/site";
import { cargosFactura, facturaDisponible, facturaPedida } from "../../../lib/factura";

// La clienta abre su cotización y le da "Pagar": creamos la orden con los datos
// que YA capturamos (no tiene que llenar nada) y la mandamos a Mercado Pago.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!stripeConfigurado()) {
    return NextResponse.json(
      { error: "El pago con tarjeta no está disponible en este momento. Puedes pagar por transferencia con los datos de esta página." },
      { status: 500 }
    );
  }

  let body: { id?: string; datos?: Record<string, string>; device_id?: string; total?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const id = (body.id || "").trim().toUpperCase();
  if (!id) return NextResponse.json({ error: "Falta la cotización" }, { status: 400 });

  const sb = createAdminSupabase();
  const { data: cot } = await sb
    .from("cotizaciones")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!cot) {
    return NextResponse.json({ error: "Cotización no encontrada." }, { status: 404 });
  }

  // En mano no queda comprobante de una paquetería para defender un contracargo: se paga por transferencia.
  if (entregaManoDe(cot.envio)) {
    return NextResponse.json({ error: "Las entregas en persona se pagan por transferencia, con los datos de esta página." }, { status: 409 });
  }

  // Los precios SIEMPRE se recalculan del servidor (nunca se confía en el
  // cliente ni en lo que se guardó: si cambió un precio, manda el de hoy).
  const ocupado = await loteFisicoOcupado(cot);
  if (ocupado) {
    return NextResponse.json({ error: `${ocupado} Escríbenos por WhatsApp y te mostramos otro.` }, { status: 409 });
  }
  const resuelto = await resolverItems(itemsDeCotizacion(cot));
  if (resuelto.error) {
    return NextResponse.json({ error: resuelto.error }, { status: 409 });
  }
  // Un link viejo no debe poder comprar algo que ya se agoto. Se revisa aqui,
  // en el servidor, porque la pagina pudo haberse cargado antes de marcarlo.
  const agotados = await lotesAgotados();
  const loteAgot = resuelto.items.find(
    (i) => i.tipo === "lote" && agotados.includes(String(i.ref))
  );
  if (loteAgot) {
    return NextResponse.json(
      {
        error:
          "Se nos acaba de agotar el " +
          loteAgot.nombre +
          ". Escríbenos por WhatsApp y te decimos qué tenemos disponible.",
        agotado: true,
      },
      { status: 409 }
    );
  }

  const subtotal = resuelto.subtotal;
  // El descuento se toma de lo GUARDADO, nunca de lo que mande el navegador.
  const descuento = Math.min(
    Math.max(0, Math.round(Number(cot.descuento) || 0)),
    subtotal - 1
  );
  const subtotalConDescuento = subtotal - descuento;
  const envioCosto = Math.max(0, Math.round(Number(cot.envio_costo) || 0));
  const piezasRequeridas = resuelto.piezasLote;

  // Los productos SUELTOS se validan uno por uno: que ese SKU en concreto
  // tenga existencia. (Los lotes salen del surtido general, por eso van
  // contra el stock total.)
  const sinExistencia = resuelto.items.filter(
    (i) => i.tipo === "producto" && (i.stock ?? 0) < i.qty
  );
  if (sinExistencia.length) {
    return NextResponse.json(
      {
        error:
          "Ya no tenemos: " +
          sinExistencia.map((i) => i.nombre).join(", ") +
          ". Escríbenos por WhatsApp y lo resolvemos.",
      },
      { status: 409 }
    );
  }

  // Y para los lotes, que alcance el surtido.
  if (piezasRequeridas > 0) {
    const { data: stockRows } = await sb.from("productos").select("stock").gt("stock", 0);
    const stockTotal = (stockRows || []).reduce((s, r) => s + (r.stock ?? 0), 0);
    if (stockTotal < piezasRequeridas) {
      return NextResponse.json(
        { error: "En este momento no tenemos piezas suficientes. Escríbenos por WhatsApp." },
        { status: 409 }
      );
    }
  }

  // La cotización pudo crearse SOLO con el C.P. (para no pedirle el domicilio
  // por WhatsApp). Lo que falte lo completa la clienta aquí, y se valida antes
  // de cobrar: sin dirección completa no se puede generar la guía.
  const guardado = (cot.envio || {}) as Record<string, string>;
  const d = body.datos || {};
  const txt = (a: unknown, b: unknown) => String(a ?? b ?? "").trim();
  const env: Record<string, string> = {
    ...guardado,
    nombre: txt(d.nombre, guardado.nombre),
    telefono: txt(d.telefono, guardado.telefono).replace(/\D/g, ""),
    email: txt(d.email, guardado.email),
    calle: txt(d.calle, guardado.calle),
    numero: txt(d.numero, guardado.numero),
    colonia: txt(d.colonia, guardado.colonia),
    referencias: txt(d.referencias, guardado.referencias),
  };

  const faltan: string[] = [];
  if (env.nombre.length < 3) faltan.push("tu nombre completo");
  if (env.telefono.length !== 10) faltan.push("tu teléfono a 10 dígitos");
  if (!env.calle) faltan.push("tu calle");
  if (!env.numero) faltan.push("el número");
  if (!env.colonia) faltan.push("tu colonia");
  if (env.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.email)) {
    faltan.push("un correo bien escrito");
  }
  if (faltan.length) {
    return NextResponse.json(
      { error: "Nos falta " + faltan.join(", ") + ".", faltan },
      { status: 400 }
    );
  }
  if (await compradorBloqueado(env)) {
    return NextResponse.json({ error: MENSAJE_BLOQUEO }, { status: 403 });
  }

  const itemsOrden = resuelto.items.map((i, idx) => ({
    // "personalizado" se guarda como lote: el procesador de pagos ya sabe que
    // un lote no descuenta inventario y deja la orden "por preparar".
    tipo: i.tipo === "producto" ? ("producto" as const) : ("lote" as const),
    ref: i.ref,
    nombre: i.nombre.slice(0, 250),
    precio: i.precio,
    qty: i.qty,
    piezas: i.piezas,
    // El descuento se anota una sola vez, en el primer renglón.
    ...(idx === 0 && descuento > 0 ? { descuento } : {}),
  }));

  // Factura (18-dic-2026): más IVA y, por pagar con tarjeta, la comisión del banco sobre ese IVA.
  const conFactura = facturaPedida(cot) && facturaDisponible();
  const cargos = conFactura ? cargosFactura(subtotalConDescuento + envioCosto) : { iva: 0, recargoTarjeta: 0 };

  // Se cobra solo el total que ella tiene a la vista: si la cotización cambió con la página abierta, primero lo ve.
  const totalHoy = Math.round((subtotalConDescuento + envioCosto + cargos.iva) * 100) / 100;
  if (typeof body.total === "number" && Math.abs(body.total - totalHoy) > 0.01) {
    return NextResponse.json(
      { error: `Tu cotización cambió: el total ahora es $${totalHoy.toLocaleString("es-MX")}. Revísala y vuelve a tocar pagar.`, cambio: true },
      { status: 409 }
    );
  }

  const ordenId = randomUUID();
  const ahora = Date.now();

  const { error: insErr } = await sb.from("ordenes_web").insert({
    id: ordenId,
    items: itemsOrden,
    total: subtotalConDescuento,
    status: "pending",
    canal: "web",
    inventario_descontado: false,
    creado_en: ahora,
    envio: {
      ...env,
      modo: "cotizar",
      costo_cobrado: envioCosto,
      paqueteria: cot.envio_paqueteria || "",
      servicio: cot.envio_servicio || "",
      servicio_code: cot.envio_servicio_code || "",
      dias: cot.envio_dias ?? null,
      cotizacion: id,
      ...(conFactura ? { factura: { pedida: true, iva: cargos.iva, recargo_tarjeta: cargos.recargoTarjeta, forma: "tarjeta" } } : { factura: false }),
    },
    cliente: env.nombre || cot.cliente_nombre || "Cliente",
    email: env.email || null,
    wpp: env.telefono || null,
  });
  if (insErr) {
    return NextResponse.json(
      { error: "No se pudo crear la orden: " + insErr.message },
      { status: 500 }
    );
  }

  try {
    // Mercado Pago no admite renglones en negativo, así que el descuento va
    // aplicado en el precio: un solo renglón con el neto exacto.
    const titulo =
      resuelto.items
        .map((i) => (i.qty > 1 ? `${i.qty}× ${i.nombre}` : i.nombre))
        .join(" + ") + (descuento > 0 ? " (precio especial)" : "");
    // Si ya dejo apartado, aqui solo se cobra la DIFERENCIA. Mercado Pago no
    // acepta renglones negativos, asi que en vez de agregar "-anticipo" se
    // manda un solo renglon con el saldo y se dice en el titulo.
    const apartado = Math.max(0, Math.round(Number(cot.apartado_monto) || 0));
    const totalConEnvio = subtotalConDescuento + envioCosto;
    const mpItems =
      apartado > 0
        ? [
            {
              id: resuelto.items[0].ref,
              title: (titulo + " · saldo (ya apartaste $" + apartado.toLocaleString("es-MX") + ")").slice(0, 250),
              quantity: 1,
              unit_price: Math.max(1, totalConEnvio + cargos.iva - apartado),
              currency_id: "MXN",
            },
          ]
        : [
            {
              id: resuelto.items[0].ref,
              title: titulo.slice(0, 250),
              quantity: 1,
              unit_price: subtotalConDescuento,
              currency_id: "MXN",
            },
          ];
    if (conFactura) {
      if (apartado === 0) mpItems.push({ id: "iva", title: "IVA 16 % (factura)", quantity: 1, unit_price: cargos.iva, currency_id: "MXN" });
      if (cargos.recargoTarjeta > 0) mpItems.push({ id: "comision", title: "Comisión bancaria del IVA (pago con tarjeta)", quantity: 1, unit_price: cargos.recargoTarjeta, currency_id: "MXN" });
    }
    if (apartado === 0 && envioCosto > 0) {
      mpItems.push({
        id: "envio",
        title: "Envío",
        quantity: 1,
        unit_price: envioCosto,
        currency_id: "MXN",
      });
    }

    const cobro = await crearCobro({
      ref: ordenId,
      lineas: mpItems.map((x) => ({ nombre: x.title, precio: x.unit_price, qty: x.quantity })),
      email: env.email,
      exito: `${SITE_URL}/checkout/exito?orden=${ordenId}`,
      cancelar: `${SITE_URL}/cotizacion/${id}`,
      metadata: { cotizacion: id },
    });
    await sb
      .from("ordenes_web")
      .update({ mp_preference_id: cobro.id })
      .eq("id", ordenId);
    await sb
      .from("cotizaciones")
      .update({
        orden_id: ordenId,
        // vista_en lo marca /api/cotizacion/visto al abrir la página; aquí solo
        // registramos que llegó a darle al botón de pagar.
        pago_click_en: Date.now(),
        // Guardamos la dirección ya completa por la clienta
        envio: env,
        cliente_nombre: env.nombre || cot.cliente_nombre,
      })
      .eq("id", id);

    return NextResponse.json({ init_point: cobro.url, orden_id: ordenId });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await sb.from("ordenes_web").update({ status: "error_preferencia" }).eq("id", ordenId);
    return NextResponse.json({ error: "Error creando el pago: " + msg }, { status: 502 });
  }
}
