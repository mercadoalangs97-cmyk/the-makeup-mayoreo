/** La clienta pidió llamada o videollamada: un toque escoge el horario y el bot se lo escribe (Alan, 22-dic-2026). */
import { useEffect, useRef, useState } from "react";

export type Cita = { tipo: "llamada" | "videollamada"; pedida: string | null; en?: string; estado: "por-elegir" | "ofrecida" | "confirmada"; por?: string };
type Horario = { codigo: string; texto: string; pedida: boolean };

export default function ElegirCita({ canalId, tipo, pedir, elegir }: {
  canalId: string; tipo: Cita["tipo"];
  pedir: (b: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  elegir: (codigo: string) => Promise<unknown>;
}) {
  const [horarios, setHorarios] = useState<Horario[] | null>(null);
  const [mandando, setMandando] = useState(false);
  const ref = useRef(pedir);
  ref.current = pedir;
  useEffect(() => {
    let vivo = true;
    ref.current({ accion: "cita", canalId }).then((d) => { if (vivo) setHorarios((d?.horarios as Horario[]) ?? []); }, () => { if (vivo) setHorarios([]); });
    return () => { vivo = false; };
  }, [canalId]);
  return (
    <div className="pb-banda b2-temas">
      <b>📞 Pidió {tipo}. Escoge el horario y se le escribe:</b>
      {horarios === null && <span>Cargando horarios…</span>}
      {horarios?.length === 0 && <span>No hay horarios para mostrar; escríbele tú.</span>}
      {horarios?.map((h) => (
        <button key={h.codigo} disabled={mandando} style={h.pedida ? { fontWeight: 700 } : undefined}
          onClick={async () => { setMandando(true); try { await elegir(h.codigo); } finally { setMandando(false); } }}>
          {h.pedida ? "✅ " : ""}{h.texto}
        </button>
      ))}
    </div>
  );
}

export function CitaAgendada({ cita }: { cita?: Cita | null }) {
  if (!cita?.en || Date.parse(cita.en) < Date.now()) return null;
  const cuando = new Date(cita.en).toLocaleString("es-MX", { timeZone: "America/Mexico_City", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true });
  return <div className="pb-banda gris">📞 {cita.tipo === "videollamada" ? "Videollamada" : "Llamada"} {cita.estado === "confirmada" ? "confirmada" : "ofrecida (falta que acepte)"}: {cuando}</div>;
}
