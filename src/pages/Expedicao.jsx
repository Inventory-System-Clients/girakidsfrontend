import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, PackageOpen, Search, Truck } from "lucide-react";
import api, { mensagemErro } from "../services/api";
import { Button, Card, Checkbox, FiltroMulti, PageHeader, Paginacao, Skeleton, Table, Tabs, Td, Th, useConfirm, useToast } from "../components/ui";
import AcoesPedido from "../components/pedido/AcoesPedido";
import { CelulaData, CelulaEnvio, CelulaExpedicao, CelulaNumero, SeloRetirado } from "../components/pedido/StatusCelulas";
import { data } from "../utils/format";
import { METODOS_ENVIO } from "../utils/status";

const ABAS = [
  { value: "INICIAR", label: "Iniciar Montagem" },
  { value: "MONTAGEM", label: "Em montagem" },
  { value: "PRONTOS", label: "Prontos para expedir" },
  { value: "TODOS", label: "Todos" },
];

// Miniaturas dos itens do pedido (até 4 + contador).
function MiniaturasItens({ itens }) {
  const visiveis = itens.slice(0, 4);
  return (
    <span className="inline-flex items-center gap-1">
      {visiveis.map((i) => (
        <span key={i.id} className="h-9 w-9 overflow-hidden rounded-md border border-border bg-muted" title={i.nome}>
          {i.imagemUrl && <img src={i.imagemUrl} alt="" className="h-full w-full object-cover" />}
        </span>
      ))}
      {itens.length > 4 && <span className="text-xs text-muted-foreground">+{itens.length - 4}</span>}
    </span>
  );
}

// Dias inteiros desde a conclusão da montagem.
const diasDesde = (quando) => Math.floor((Date.now() - new Date(quando).getTime()) / 86_400_000);
const DIAS_PARADO = 2;
const estaParado = (p, dias = DIAS_PARADO) => p.montagemConcluidaEm && p.statusExpedicao !== "EXPEDIDO" && Date.now() - new Date(p.montagemConcluidaEm).getTime() > dias * 86_400_000;
const textoParado = (quando) => {
  const d = diasDesde(quando);
  return `montado há ${d} ${d === 1 ? "dia" : "dias"}`;
};

// Alerta no topo: pedidos montados e não expedidos há mais de 2 dias.
function AlertaParados({ parados, dias, onAbrir }) {
  if (!parados?.length) return null;
  return (
    <div role="alert" className="mb-4 rounded-xl border-2 border-red-300 bg-red-50 p-3 text-red-900">
      <p className="flex items-center gap-2 font-semibold">
        <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />
        {parados.length === 1 ? "1 pedido montado está parado" : `${parados.length} pedidos montados estão parados`} há mais de {dias} dias sem expedir
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {parados.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onAbrir(p)}
            className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-left text-sm hover:bg-red-100"
          >
            <b>Pedido {p.numeroFormatado}</b> · {p.clienteNome} · <span className="font-medium text-red-700">{textoParado(p.montagemConcluidaEm)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// Cliente já retirou na loja: não separa de novo, só dá baixa.
const soDarBaixa = (p) => Boolean(p.retiradoEm) && p.statusExpedicao !== "EXPEDIDO";

// Pronto para expedir (montado ou já retirado), ainda não expedido: entra na
// seleção para expedir vários de uma vez.
const podeExpedir = (p) => p.statusExpedicao !== "EXPEDIDO" && Boolean(p.montagemConcluidaEm || p.retiradoEm);

const CHAVE_ABA = "girakids_expedicao_aba";
const abaValida = (v) => (ABAS.some((a) => a.value === v) ? v : null);
const abaGuardada = () => {
  try {
    return abaValida(sessionStorage.getItem(CHAVE_ABA));
  } catch {
    return null;
  }
};

const textoBotao = (p) => (p.statusExpedicao === "EXPEDIDO" ? "Ver montagem" : soDarBaixa(p) ? "Dar baixa (já retirado)" : p.montagemConcluidaEm ? "Expedir" : p.checklist.conferidos ? "Continuar montagem" : "Montar pedido");

export default function Expedicao() {
  const toast = useToast();
  const confirmar = useConfirm();
  const navigate = useNavigate();
  // A aba fica no endereço (?aba=PRONTOS): ao voltar da montagem ou depois de
  // expedir, a tela continua na mesma lista.
  const [params, setParams] = useSearchParams();
  const aba = abaValida(params.get("aba")) || abaGuardada() || "INICIAR";
  const setAba = (v) => {
    try {
      sessionStorage.setItem(CHAVE_ABA, v);
    } catch {
      // sem armazenamento: fica só no endereço
    }
    setParams({ aba: v }, { replace: true });
  };
  const [selecionados, setSelecionados] = useState([]);
  const [expedindo, setExpedindo] = useState(false);
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [expedicao, setExpedicao] = useState([]);
  const [pagina, setPagina] = useState(1);
  const [limite, setLimite] = useState(30);
  const [dados, setDados] = useState(null);

  const carregar = useCallback(() => {
    api
      .get("/expedicao", { params: { aba, busca: buscaAplicada || undefined, expedicao: aba === "TODOS" && expedicao.length ? expedicao.join(",") : undefined, pagina, limite } })
      .then(({ data: d }) => {
        setDados(d);
        // Seleção só com pedidos que continuam na lista e prontos.
        setSelecionados((sel) => sel.filter((id) => d.itens.some((p) => p.id === id && podeExpedir(p))));
      })
      .catch((e) => {
        toast({ titulo: "Erro ao carregar", descricao: mensagemErro(e), tipo: "erro" });
        setDados({ itens: [], total: 0, pagina: 1, paginas: 1 });
      });
  }, [aba, buscaAplicada, expedicao, pagina, limite, toast]);

  useEffect(carregar, [carregar]);
  useEffect(() => {
    const t = setTimeout(() => {
      setBuscaAplicada(busca.trim());
      setPagina(1);
    }, 400);
    return () => clearTimeout(t);
  }, [busca]);

  const darBaixa = async (p) => {
    const ok = await confirmar({
      titulo: `Dar baixa no pedido ${p.numeroFormatado}?`,
      mensagem: `O cliente já retirou este pedido na loja${p.retiradoPor ? ` (marcado por ${p.retiradoPor})` : ""}. Não é preciso separar: o pedido será marcado como expedido.`,
      confirmar: "Dar baixa",
    });
    if (!ok) return;
    try {
      await api.post(`/expedicao/${p.id}/expedir`, {});
      toast({ titulo: "Baixa feita", descricao: `Pedido ${p.numeroFormatado} expedido (já retirado).` });
      carregar();
    } catch (error) {
      toast({ titulo: "Erro ao dar baixa", descricao: mensagemErro(error), tipo: "erro" });
    }
  };

  const abrir = (p) => (soDarBaixa(p) ? darBaixa(p) : navigate(`/expedicao/${p.id}?aba=${aba}`));

  const prontos = (dados?.itens || []).filter(podeExpedir);
  const marcar = (id) => setSelecionados((sel) => (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]));
  const todosMarcados = prontos.length > 0 && prontos.every((p) => selecionados.includes(p.id));
  const marcarTodos = () => setSelecionados(todosMarcados ? [] : prontos.map((p) => p.id));

  // Expede os pedidos marcados (um por vez, com as mesmas regras de expedir um).
  const expedirSelecionados = async () => {
    const lista = (dados?.itens || []).filter((p) => selecionados.includes(p.id));
    if (!lista.length) return;
    const ok = await confirmar({
      titulo: `Expedir ${lista.length} ${lista.length === 1 ? "pedido" : "pedidos"}?`,
      mensagem: `Pedidos: ${lista.map((p) => p.numeroFormatado).join(", ")}. Eles serão marcados como expedidos (com as fotos já anexadas na montagem) e o cliente recebe o aviso de envio.`,
      confirmar: "Expedir",
    });
    if (!ok) return;
    setExpedindo(true);
    const falhas = [];
    for (const p of lista) {
      try {
        await api.post(`/expedicao/${p.id}/expedir`, {});
      } catch (error) {
        falhas.push(`${p.numeroFormatado}: ${mensagemErro(error)}`);
      }
    }
    setExpedindo(false);
    const certos = lista.length - falhas.length;
    if (certos) toast({ titulo: `${certos} ${certos === 1 ? "pedido expedido" : "pedidos expedidos"}` });
    if (falhas.length) toast({ titulo: `${falhas.length} não ${falhas.length === 1 ? "foi expedido" : "foram expedidos"}`, descricao: falhas.join(" · "), tipo: "erro" });
    setSelecionados([]);
    carregar();
  };

  return (
    <div className="container-app py-6">
      <PageHeader
        titulo="Time de expedição"
        subtitulo="Toque no pedido para montar: confira cada item, conclua a montagem e expeça com as fotos."
        extra={dados?.pendentes != null && <p className="mt-1 text-sm font-medium text-primary">{dados.pendentes} pedidos aguardando expedição</p>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs
          abas={ABAS.map((a) => ({ ...a, contador: dados?.contadores?.[a.value] }))}
          ativa={aba}
          onChange={(v) => {
            setAba(v);
            setPagina(1);
            setSelecionados([]);
          }}
        />
        <div className="relative w-full sm:w-64">
          <Search className="absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
          <input className="input h-9 pl-9" placeholder="Buscar pedido ou cliente..." value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        {aba === "TODOS" && (
          <FiltroMulti titulo="Time Expedição" opcoes={{ NAO_INICIADO: "Não iniciado", MONTAGEM: "Em montagem", EXPEDIDO: "Expedido" }} valores={expedicao} onChange={setExpedicao} />
        )}
      </div>
      {prontos.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
          <Checkbox checked={todosMarcados} onChange={marcarTodos} label={`Selecionar todos prontos (${prontos.length})`} />
          <Button variant="success" size="sm" disabled={!selecionados.length} loading={expedindo} onClick={expedirSelecionados}>
            <Truck className="h-4 w-4" /> Expedir selecionados{selecionados.length ? ` (${selecionados.length})` : ""}
          </Button>
        </div>
      )}
      <AlertaParados parados={dados?.parados} dias={dados?.diasParado ?? DIAS_PARADO} onAbrir={abrir} />

      {/* Celular: cartões grandes, fáceis de tocar no estoque. */}
      <div className="space-y-3 md:hidden">
        {!dados && <Skeleton className="h-40" />}
        {dados?.itens.map((p) => (
          <Card
            key={p.id}
            className={p.statusExpedicao === "EXPEDIDO" ? "border-emerald-200! bg-emerald-50! p-4" : estaParado(p, dados.diasParado) ? "border-red-300! bg-red-50! p-4" : "p-4"}
            onClick={() => abrir(p)}
          >
            <div className="flex items-start justify-between gap-2">
              {podeExpedir(p) && (
                <span className="pt-0.5" onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" className="h-5 w-5 cursor-pointer accent-emerald-600" aria-label={`Selecionar pedido ${p.numeroFormatado}`} checked={selecionados.includes(p.id)} onChange={() => marcar(p.id)} />
                </span>
              )}
              <div className="flex-1">
                <p className="font-semibold">
                  Pedido {p.numeroFormatado} · {p.clienteNome}
                </p>
                <p className="text-xs text-muted-foreground">
                  {data(p.createdAt)} · {METODOS_ENVIO[p.metodoEnvio] || "Entrega a definir"}
                  {p.transportadoraNome && <span className="font-medium text-sky-700"> · {p.transportadoraNome}</span>}
                </p>
                <SeloRetirado pedido={p} className="mt-1" />
                {estaParado(p, dados.diasParado) && (
                  <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-red-700">
                    <AlertTriangle className="h-3.5 w-3.5" /> Parado: {textoParado(p.montagemConcluidaEm)}
                  </p>
                )}
              </div>
              <span onClick={(e) => e.stopPropagation()}>
                <AcoesPedido pedido={p} contexto="expedicao" onAtualizado={carregar} />
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2">
              <MiniaturasItens itens={p.itens} />
              <span className={p.checklist.completo ? "text-sm font-semibold text-emerald-600" : "text-sm"}>
                {p.checklist.conferidos}/{p.checklist.total} itens
              </span>
            </div>
            <Button className="mt-3 w-full" variant={(p.montagemConcluidaEm || soDarBaixa(p)) && p.statusExpedicao !== "EXPEDIDO" ? "success" : "primary"}>
              <PackageOpen className="h-4 w-4" /> {textoBotao(p)}
            </Button>
          </Card>
        ))}
        {dados && !dados.itens.length && <p className="py-10 text-center text-muted-foreground">Nenhum pedido nesta etapa.</p>}
      </div>

      <div className="hidden md:block">
        <Table>
          <thead>
            <tr>
              <Th className="w-8" />
              <Th>Número</Th>
              <Th>Cliente</Th>
              <Th>Data</Th>
              <Th>Itens</Th>
              <Th>Montagem</Th>
              <Th>Método de entrega</Th>
              <Th>Time Expedição</Th>
              <Th />
              <Th>Ações</Th>
            </tr>
          </thead>
          <tbody>
            {!dados && (
              <tr>
                <td colSpan={10} className="p-3">
                  <Skeleton className="h-24" />
                </td>
              </tr>
            )}
            {dados?.itens.map((p) => (
              <tr
                key={p.id}
                className={
                  p.statusExpedicao === "EXPEDIDO"
                    ? "cursor-pointer bg-emerald-50 hover:bg-emerald-100/70"
                    : estaParado(p, dados.diasParado)
                      ? "cursor-pointer bg-red-50 hover:bg-red-100/70"
                      : "cursor-pointer hover:bg-muted/40"
                }
                onClick={() => abrir(p)}
              >
                <Td onClick={(e) => e.stopPropagation()}>
                  {podeExpedir(p) && (
                    <input type="checkbox" className="h-4 w-4 cursor-pointer accent-emerald-600" aria-label={`Selecionar pedido ${p.numeroFormatado}`} checked={selecionados.includes(p.id)} onChange={() => marcar(p.id)} />
                  )}
                </Td>
                <Td>
                  <CelulaNumero pedido={p} />
                </Td>
                <Td>{p.clienteNome}</Td>
                <Td>
                  <CelulaData pedido={p} />
                </Td>
                <Td>
                  <MiniaturasItens itens={p.itens} />
                </Td>
                <Td>
                  <span className={p.checklist.completo ? "font-semibold text-emerald-600" : ""}>
                    {p.checklist.conferidos}/{p.checklist.total}
                  </span>
                </Td>
                <Td>
                  <CelulaEnvio pedido={p} />
                </Td>
                <Td>
                  <CelulaExpedicao pedido={p} />
                  {estaParado(p, dados.diasParado) && (
                    <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-red-700">
                      <AlertTriangle className="h-3.5 w-3.5" /> Parado: {textoParado(p.montagemConcluidaEm)}
                    </span>
                  )}
                </Td>
                <Td>
                  <Button size="sm" variant={(p.montagemConcluidaEm || soDarBaixa(p)) && p.statusExpedicao !== "EXPEDIDO" ? "success" : "outline"}>
                    {textoBotao(p)}
                  </Button>
                </Td>
                <Td onClick={(e) => e.stopPropagation()}>
                  <AcoesPedido pedido={p} contexto="expedicao" onAtualizado={carregar} />
                </Td>
              </tr>
            ))}
            {dados && !dados.itens.length && (
              <tr>
                <td colSpan={10} className="py-12 text-center text-muted-foreground">
                  Nenhum pedido nesta etapa.
                </td>
              </tr>
            )}
          </tbody>
        </Table>
      </div>
      {dados && <Paginacao pagina={dados.pagina} paginas={dados.paginas} total={dados.total} onChange={setPagina} limite={limite} onLimite={setLimite} />}
    </div>
  );
}
