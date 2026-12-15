"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { WPP, fmx, ENVIO_AMAREA_GRATIS_DESDE, calcularEnvio } from "./lotes";
import { conRefWpp } from "./origenCliente";
import {
  type Mayoreo,
  totalConMayoreo,
  familiasEnMayoreo,
  precioUnitario,
  ahorroMayoreo,
  avisosMayoreo,
  type AvisoMayoreo,
} from "./mayoreo";
import { gaAddToCart, gaLead } from "./analytics";

export type CartItem = {
  id: string; // "lote:mixto-50" | "prod:EL-040"
  tipo: "lote" | "producto";
  nombre: string;
  precio: number;
  foto: string | null;
  qty: number;
  max?: number; // tope de stock (solo productos individuales)
  sub?: string; // etiqueta corta (ej "10 piezas" o la marca)
  /** Tarifa por cantidad, si el producto la tiene. El total la aplica solo. */
  mayoreo?: Mayoreo | null;
};

type CartCtx = {
  items: CartItem[];
  count: number;
  total: number;
  /** Precio por pieza ya con el mayoreo aplicado, por id de renglón. */
  precioAplicado: (id: string) => number;
  /** Cuánto se está ahorrando el carrito contra el precio de pieza suelta. */
  ahorro: number;
  /** Por familia: si ya alcanzó el mayoreo o cuántas piezas le faltan. */
  avisos: AvisoMayoreo[];
  hayLotes: boolean;
  envioCobrado: number | null;
  faltaEnvioGratis: number;
  tieneEnvioGratis: boolean;
  progresoEnvio: number;
  add: (item: Omit<CartItem, "qty">, qty?: number) => void;
  changeQty: (id: string, delta: number) => void;
  remove: (id: string) => void;
  clear: () => void;
  hydrated: boolean;
  isOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  toast: string;
  showToast: (msg: string) => void;
  checkoutWPP: () => void;
  checkoutMP: () => void;
};

const Ctx = createContext<CartCtx | null>(null);
const STORAGE_KEY = "tmk_cart_v1";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cargar de localStorage al montar
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setItems(JSON.parse(raw));
    } catch {}
    setHydrated(true);
  }, []);

  // Guardar en localStorage cuando cambie
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {}
  }, [items, hydrated]);

  // Bloquear scroll del fondo con el carrito abierto
  useEffect(() => {
    document.body.style.overflow = isOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3000);
  }, []);

  const add = useCallback(
    (item: Omit<CartItem, "qty">, qty = 1) => {
      setItems((prev) => {
        const found = prev.find((it) => it.id === item.id);
        if (found) {
          const max = item.max ?? Infinity;
          const nuevaQty = Math.min(found.qty + qty, max);
          return prev.map((it) =>
            it.id === item.id ? { ...it, ...item, qty: nuevaQty } : it
          );
        }
        const max = item.max ?? Infinity;
        return [...prev, { ...item, qty: Math.min(qty, max) }];
      });
      showToast(item.nombre + " añadido al carrito");
      gaAddToCart(item, qty); // GA4: add_to_cart
    },
    [showToast]
  );

  const changeQty = useCallback((id: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((it) => {
          if (it.id !== id) return it;
          const max = it.max ?? Infinity;
          return { ...it, qty: Math.max(0, Math.min(it.qty + delta, max)) };
        })
        .filter((it) => it.qty > 0)
    );
  }, []);

  const remove = useCallback((id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  }, []);

  const clear = useCallback(() => setItems([]), []);
  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);

  const count = useMemo(
    () => items.reduce((a, it) => a + it.qty, 0),
    [items]
  );
  // El mayoreo se cuenta sobre TODO el carrito, así que el total no puede ser
  // una simple suma de renglones.
  const total = useMemo(() => totalConMayoreo(items), [items]);
  const ahorro = useMemo(() => ahorroMayoreo(items), [items]);
  const avisos = useMemo(() => avisosMayoreo(items), [items]);
  const precioAplicado = useCallback(
    (id: string) => {
      const it = items.find((x) => x.id === id);
      if (!it) return 0;
      return precioUnitario(it, familiasEnMayoreo(items));
    },
    [items]
  );
  const hayLotes = useMemo(() => items.some((it) => it.tipo === "lote"), [items]);
  const envioCobrado = useMemo(() => calcularEnvio(items), [items]);
  // Mecánica de "envío gratis" del carrito (umbral AMARÉA $599 para el consumidor).
  const faltaEnvioGratis = Math.max(0, ENVIO_AMAREA_GRATIS_DESDE - total);
  const tieneEnvioGratis = total >= ENVIO_AMAREA_GRATIS_DESDE && total > 0;
  const progresoEnvio = Math.min(100, (total / ENVIO_AMAREA_GRATIS_DESDE) * 100);

  const checkoutWPP = useCallback(() => {
    if (items.length === 0) {
      showToast("Tu carrito está vacío");
      return;
    }
    const lines = items.map(
      (it) =>
        "- " +
        it.nombre +
        " x" +
        it.qty +
        " = " +
        fmx(it.precio * it.qty) +
        " MXN"
    );
    const msg =
      "¡Hola! Quiero hacer el siguiente pedido:\n\n" +
      lines.join("\n") +
      "\n\nTotal: " +
      fmx(total) +
      " MXN\n\n¿Me confirma disponibilidad y datos de pago?";
    gaLead("whatsapp_carrito_lote"); // GA4: lead de mayoreo por WhatsApp
    window.open(
      conRefWpp("https://wa.me/" + WPP + "?text=" + encodeURIComponent(msg)),
      "_blank"
    );
    setIsOpen(false);
  }, [items, total, showToast]);

  // Lleva a la página de datos de envío (/checkout); el pago a MP se inicia ahí.
  const checkoutMP = useCallback(() => {
    if (items.length === 0) {
      showToast("Tu carrito está vacío");
      return;
    }
    setIsOpen(false);
    window.location.href = "/checkout";
  }, [items, showToast]);

  const value: CartCtx = {
    items,
    count,
    total,
    precioAplicado,
    ahorro,
    avisos,
    hayLotes,
    envioCobrado,
    faltaEnvioGratis,
    tieneEnvioGratis,
    progresoEnvio,
    add,
    changeQty,
    remove,
    clear,
    hydrated,
    isOpen,
    openCart,
    closeCart,
    toast,
    showToast,
    checkoutWPP,
    checkoutMP,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart(): CartCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCart debe usarse dentro de <CartProvider>");
  return ctx;
}
