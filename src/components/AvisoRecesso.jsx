import { useState } from "react";
import { Gift } from "lucide-react";
import { Button } from "./ui";
import { emRecesso, RECESSO } from "../utils/recesso";

// Recesso de fim de ano: ao abrir o site (uma vez por visita), aviso na frente
// da tela com o fundo embaçado. Some sozinho depois do período.
const CHAVE = "girakids_aviso_recesso_visto";

const jaViu = () => {
  try {
    return sessionStorage.getItem(CHAVE) === RECESSO.id;
  } catch {
    return false;
  }
};

export default function AvisoRecesso() {
  const [aberto, setAberto] = useState(() => emRecesso() && !jaViu());
  if (!aberto) return null;

  const fechar = () => {
    try {
      sessionStorage.setItem(CHAVE, RECESSO.id);
    } catch {
      // sem armazenamento: volta a aparecer ao recarregar
    }
    setAberto(false);
  };

  return (
    <div
      className="no-print fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-recesso"
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-2xl bg-white text-center shadow-2xl">
        <div className="h-1.5 bg-gradient-to-r from-red-600 via-amber-400 to-emerald-600" />
        <div className="px-6 pt-7 pb-6 sm:px-8">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-600">
            <Gift className="h-7 w-7" />
          </span>
          <h2 id="titulo-recesso" className="text-2xl font-bold tracking-tight text-slate-900">
            Estamos em recesso
          </h2>
          <p className="mt-2 text-slate-600">
            A equipe Gira Kids deseja a você e sua família <strong className="text-slate-900">Boas Festas</strong> e um Feliz Ano Novo!
          </p>
          <div className="mt-5 space-y-2 rounded-xl bg-slate-50 p-4 text-left text-sm text-slate-700">
            <p>
              🗓️ Voltamos ao atendimento no dia <strong className="text-slate-900">{RECESSO.voltaTexto}</strong>.
            </p>
            <p>
              📦 <strong className="text-slate-900">Todas as encomendas feitas a partir de {RECESSO.corteTexto}</strong> só serão enviadas a partir de{" "}
              <strong className="text-slate-900">{RECESSO.voltaTexto}</strong>.
            </p>
            <p className="text-slate-500">Você pode continuar fazendo seu pedido normalmente pelo site.</p>
          </div>
          <Button className="mt-6 w-full" size="lg" onClick={fechar} autoFocus>
            Entendi, continuar
          </Button>
        </div>
      </div>
    </div>
  );
}
