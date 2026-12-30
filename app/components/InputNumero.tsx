"use client";
// Recuadro para escribir números que SÍ se puede dejar vacío.
// Antes, con <input type="number" value={n}>, al borrar aparecía un 0 que había
// que borrar cada vez (molesto en el celular). Aquí:
//  - se guarda el texto tal cual se escribe ("8." no se borra a medio teclear);
//  - vacío = 0 para quien lo usa (onChange recibe "" y su Number(...)||0 da 0);
//  - un 0 se muestra vacío con "—" de guía;
//  - selecciona todo al enfocar y saca el teclado de números en el celular;
//  - acepta coma como punto;
//  - si el valor cambia por fuera (botón, recálculo), se muestra el nuevo.
// Es reemplazo directo de <input type="number" ...>: recibe los mismos props.
import { forwardRef, useEffect, useRef, useState, type ChangeEvent, type FocusEvent, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  /** Solo enteros (cantidades, piezas): teclado sin punto. */
  entero?: boolean;
};

const aNumero = (v: unknown) => Number(v) || 0;
const aTexto = (v: unknown) => (v === null || v === undefined || v === "" || aNumero(v) === 0 ? "" : String(v));

const InputNumero = forwardRef<HTMLInputElement, Props>(function InputNumero(
  { value, onChange, onFocus, onBlur, entero, min, max, step, placeholder, inputMode, ...resto },
  ref,
) {
  // Los decimales solo se quitan si se pide `entero`: un step de 1 o de 50 no impide escribir 45.5, igual que antes.
  const soloEnteros = !!entero;
  const negativos = min === undefined || Number(min) < 0;
  const [texto, setTexto] = useState(() => aTexto(value));
  const enfocado = useRef(false);

  // Si el valor cambia por fuera mientras no se está escribiendo, se muestra el nuevo.
  useEffect(() => {
    if (enfocado.current) return;
    if (aNumero(texto) !== aNumero(value)) setTexto(aTexto(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  function limpiar(t: string) {
    let s = t.replace(/,/g, ".").replace(soloEnteros ? /[^0-9-]/g : /[^0-9.-]/g, "");
    const neg = negativos && s.startsWith("-");
    s = s.replace(/-/g, "");
    const p = s.indexOf(".");
    if (p >= 0) s = s.slice(0, p + 1) + s.slice(p + 1).replace(/\./g, "");
    return (neg ? "-" : "") + s;
  }

  return (
    <input
      {...resto}
      ref={ref}
      type="text"
      data-numero=""
      inputMode={inputMode ?? (soloEnteros ? "numeric" : "decimal")}
      placeholder={placeholder ?? "—"}
      value={texto}
      onFocus={(e: FocusEvent<HTMLInputElement>) => {
        enfocado.current = true;
        e.currentTarget.select();
        onFocus?.(e);
      }}
      onBlur={(e: FocusEvent<HTMLInputElement>) => {
        enfocado.current = false;
        if (aNumero(texto) !== aNumero(value)) setTexto(aTexto(value));
        onBlur?.(e);
      }}
      onChange={(e: ChangeEvent<HTMLInputElement>) => {
        const t = limpiar(e.target.value);
        setTexto(t);
        // A quien lo usa le llega un número válido o "" (vacío = 0), nunca "-" ni "." sueltos.
        const paraFuera = t === "-" || t === "." || t === "-." ? "" : t;
        if (e.target.value !== paraFuera) e.target.value = paraFuera;
        onChange?.(e);
      }}
    />
  );
});

export default InputNumero;
