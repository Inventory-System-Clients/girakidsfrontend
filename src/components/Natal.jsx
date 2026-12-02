import { useEffect, useRef, useState } from "react";
import { reduzirMovimento, useNatal } from "../utils/natal";
import { Snowflake } from "lucide-react";
import { cx } from "./ui";

// Clima de Natal discreto (1º/dez a 6/jan): neve fininha caindo e um cordão
// de luzinhas sob o cabeçalho, em todas as abas. Cada pessoa pode desligar no
// floquinho do cabeçalho (fica salvo no navegador). Quem pediu para reduzir
// animações no sistema não vê a neve nem o pisca-pisca.

// ---------------------------------------------------------------------------
// Neve: poucos flocos azul-gelo (visíveis no fundo branco), lentos e leves.
// ---------------------------------------------------------------------------
export function NeveSuave() {
  const { ativo } = useNatal();
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!ativo || reduzirMovimento()) return undefined;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx) return undefined;
    let largura = 0;
    let altura = 0;
    let quadro = 0;
    const escala = Math.min(2, window.devicePixelRatio || 1);
    const ajustar = () => {
      largura = window.innerWidth;
      altura = window.innerHeight;
      canvas.width = largura * escala;
      canvas.height = altura * escala;
      ctx.setTransform(escala, 0, 0, escala, 0, 0);
    };
    ajustar();
    // Menos flocos em tela pequena.
    const quantidade = largura < 640 ? 24 : 46;
    const novo = (topo) => ({
      x: Math.random() * largura,
      y: topo ? -10 - Math.random() * altura * 0.3 : Math.random() * altura,
      r: 1.6 + Math.random() * 2.4,
      vy: 0.25 + Math.random() * 0.45,
      fase: Math.random() * Math.PI * 2,
      balanco: 0.3 + Math.random() * 0.6,
      alfa: 0.5 + Math.random() * 0.35,
    });
    const flocos = Array.from({ length: quantidade }, () => novo(false));
    let anterior = performance.now();
    const desenhar = (agora) => {
      const dt = Math.min(3, (agora - anterior) / 16.7);
      anterior = agora;
      ctx.clearRect(0, 0, largura, altura);
      for (const f of flocos) {
        f.y += f.vy * dt;
        f.fase += 0.012 * dt;
        f.x += Math.sin(f.fase) * f.balanco * 0.4 * dt;
        if (f.y > altura + 10) Object.assign(f, novo(true));
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(125, 180, 245, ${f.alfa})`; // azul-gelo
        ctx.fill();
      }
      quadro = requestAnimationFrame(desenhar);
    };
    quadro = requestAnimationFrame(desenhar);
    // Aba escondida: para de desenhar (economiza bateria).
    const visibilidade = () => {
      cancelAnimationFrame(quadro);
      if (!document.hidden) {
        anterior = performance.now();
        quadro = requestAnimationFrame(desenhar);
      }
    };
    window.addEventListener("resize", ajustar);
    document.addEventListener("visibilitychange", visibilidade);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("resize", ajustar);
      document.removeEventListener("visibilitychange", visibilidade);
    };
  }, [ativo]);

  if (!ativo) return null;
  return <canvas ref={canvasRef} aria-hidden="true" className="no-print pointer-events-none fixed inset-0 z-30 h-full w-full" />;
}

// ---------------------------------------------------------------------------
// Cordão de luzinhas pendurado na borda de baixo do cabeçalho.
// ---------------------------------------------------------------------------
const CORES = ["#dc2626", "#f59e0b", "#16a34a", "#2563eb"];
const ESPACO = 38; // px entre as lâmpadas

export function LuzesNatal() {
  const { ativo } = useNatal();
  const [largura, setLargura] = useState(() => (typeof window !== "undefined" ? window.innerWidth : 1200));
  useEffect(() => {
    const r = () => setLargura(window.innerWidth);
    window.addEventListener("resize", r);
    return () => window.removeEventListener("resize", r);
  }, []);
  if (!ativo) return null;
  const n = Math.ceil(largura / ESPACO) + 1;
  // Fio em "guirlanda": arcos suaves entre as lâmpadas.
  const fio = Array.from({ length: n }, (_, i) => `Q ${i * ESPACO + ESPACO / 2} 7 ${(i + 1) * ESPACO} 1`).join(" ");
  return (
    <svg aria-hidden="true" className="natal-luzes no-print pointer-events-none absolute inset-x-0 top-full h-4 w-full overflow-visible" viewBox={`0 0 ${largura} 16`} preserveAspectRatio="none">
      <path d={`M 0 1 ${fio}`} fill="none" stroke="#475569" strokeOpacity="0.45" strokeWidth="1" />
      {Array.from({ length: n }, (_, i) => {
        const x = i * ESPACO + ESPACO / 2;
        return (
          <g key={i} className="natal-lampada" style={{ animationDelay: `${(i % 7) * 0.45}s` }}>
            <rect x={x - 1.5} y={3} width={3} height={2.5} rx={0.6} fill="#64748b" />
            <ellipse cx={x} cy={8.6} rx={2.6} ry={3.6} fill={CORES[i % CORES.length]} />
          </g>
        );
      })}
    </svg>
  );
}

// Floquinho no cabeçalho: liga/desliga os efeitos (só na temporada).
export function BotaoNatal({ className }) {
  const { ativo, temporada, alternar } = useNatal();
  if (!temporada) return null;
  return (
    <button
      type="button"
      onClick={alternar}
      title={ativo ? "Desligar os efeitos de Natal" : "Ligar os efeitos de Natal"}
      aria-label={ativo ? "Desligar os efeitos de Natal" : "Ligar os efeitos de Natal"}
      className={cx("cursor-pointer rounded-md p-2 transition hover:bg-muted", ativo ? "text-sky-500" : "text-muted-foreground/50", className)}
    >
      <Snowflake className="h-4 w-4" />
    </button>
  );
}
