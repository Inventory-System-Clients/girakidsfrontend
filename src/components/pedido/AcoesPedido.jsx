import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CalendarDays,
  Ban,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Eye,
  FileDown,
  FileText,
  HandCoins,
  ListChecks,
  Pencil,
  Plus,
  Truck,
  Undo2,
  Upload,
  Send,
  Smartphone,
  Copy,
  Link2,
  Share2,
  PackageSearch,
  PackageCheck,
  Clock,
  Trash2,
} from "lucide-react";
import QRCode from "qrcode";
import api, { enviarArquivo, mensagemErro } from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";
import { Badge, Button, Checkbox, Dialog, Field, Input, RowMenu, Select, Textarea, cx, useConfirm, useToast } from "../ui";
import PedidoDetalhes from "./PedidoDetalhes";
import EmitirNotaDialog from "./EmitirNotaDialog";
import SeletorTransportadora from "../checkout/SeletorTransportadora";
import { FotosUpload } from "./Fotos";
import { NovoCustoDialog } from "../../pages/comercial/CustosPosVenda";
import { EditorBoletos, EditorMescla, boletoPadrao, dadosReabertura, itensDoPedido, mesclaParaEnvio } from "../../pages/Checkout";
import SelectBanco from "./SelectBanco";
import LinkRedeDialog, { aceitaLinkRede } from "./LinkRedeDialog";
import { useCart } from "../../contexts/CartContext";
import { data, hojeISO, lerNumero, moeda } from "../../utils/format";
import { FORMAS_PAGAMENTO, METODOS_ENVIO, nomeForma } from "../../utils/status";
import { gerarPdfPedido } from "../../utils/pdf";

const FORMAS = Object.keys(FORMAS_PAGAMENTO);

const SelectForma = ({ value, onChange, incluirMescla = false }) => (
  <Select value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">Selecione o método</option>
    {FORMAS.filter((f) => incluirMescla || f !== "MESCLA").map((f) => (
      <option key={f} value={f}>
        {FORMAS_PAGAMENTO[f].label}
      </option>
    ))}
  </Select>
);

// Liberar para expedição / confirmar pagamento / quitar pendência.
function LiberarDialog({ pedido, modo, bancoInicial = "", onFechar, onFeito }) {
  const [observacao, setObservacao] = useState("");
  const [metodo, setMetodo] = useState(pedido.formaPagamento === "A_DEFINIR" ? "" : pedido.formaPagamento);
  const [dataRec, setDataRec] = useState(hojeISO());
  const [banco, setBanco] = useState(bancoInicial);
  const [enviando, setEnviando] = useState(false);
  const toast = useToast();
  const liberar = modo === "liberar";
  const quitar = pedido.pendenciaStatus === "ABERTA";

  const enviar = async () => {
    setEnviando(true);
    try {
      const { data: d } = liberar
        ? await api.post(`/pedidos/${pedido.id}/liberar`, { observacao })
        : await api.post(`/pedidos/${pedido.id}/confirmar-pagamento`, { observacao, metodo: metodo || undefined, data: dataRec, banco: banco || undefined });
      toast({ titulo: liberar ? "Pedido liberado para expedição" : quitar ? "Pendência quitada" : "Pagamento confirmado" });
      onFeito(d);
    } catch (error) {
      toast({ titulo: "Não foi possível concluir", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog
      aberto
      onFechar={onFechar}
      titulo={`${liberar ? "Liberar para expedição" : quitar ? "Quitar pendência" : "Confirmar pagamento"} · Pedido ${pedido.numeroFormatado}`}
      rodape={
        <>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button variant={liberar ? "info" : "success"} loading={enviando} onClick={enviar}>
            {liberar ? "Liberar para expedição" : quitar ? "Quitar pendência" : "Confirmar pagamento"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-border p-3 text-sm">
          <p>
            <span className="text-muted-foreground">Entrega: </span>
            <strong>{METODOS_ENVIO[pedido.metodoEnvio] || "A definir"}</strong>
            {pedido.metodoEnvio === "TRANSPORTADORA" && (
              <>
                {" · "}
                <strong className="text-sky-700">{pedido.transportadoraNome || "transportadora ainda não escolhida"}</strong>
              </>
            )}
          </p>
          {(pedido.transportadoraCotacao || pedido.transportadoraCotacaoCom) && (
            <p className="text-xs text-muted-foreground">
              Cotação{pedido.transportadoraCotacao && ` nº ${pedido.transportadoraCotacao}`}
              {pedido.transportadoraCotacaoCom && ` com ${pedido.transportadoraCotacaoCom}`}
            </p>
          )}
          {pedido.transportadoraObs && <p className="text-xs text-muted-foreground">Obs.: {pedido.transportadoraObs}</p>}
        </div>
        <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-sm">
          <span className="text-muted-foreground">Total do pedido</span>
          <span className="text-right font-semibold">{moeda(pedido.total)}</span>
          <span className="text-muted-foreground">Já recebido</span>
          <span className="text-right">{moeda(pedido.totalRecebido)}</span>
          <span className="text-muted-foreground">Saldo em aberto</span>
          <span className="text-right font-semibold text-primary">{moeda(pedido.total - pedido.totalRecebido)}</span>
        </div>
        <p className="text-sm text-muted-foreground">
          {liberar
            ? pedido.statusFinanceiro === "PAGO"
              ? "O estoque será reservado agora e o pedido ficará disponível para montagem pela expedição."
              : "O estoque será reservado agora e o pedido ficará disponível para montagem pela expedição. O saldo fica como recebimento manual em aberto para o Time Financeiro."
            : pedido.statusVendas === "AGUARDANDO"
              ? "Ao confirmar, o pagamento é registrado e o pedido é liberado para a expedição (o estoque é reservado)."
              : quitar
                ? "A reserva de estoque já foi feita; agora será quitada apenas a pendência financeira."
                : "Ao confirmar, apenas o status financeiro do pedido será atualizado. A expedição não será alterada."}
        </p>
        {!liberar && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Método recebido">
              <SelectForma value={metodo} onChange={setMetodo} />
            </Field>
            <Field label="Data do recebimento">
              <Input type="date" value={dataRec} onChange={(e) => setDataRec(e.target.value)} />
            </Field>
            <Field label="Banco que recebeu" className="sm:col-span-2" dica="Use o + para cadastrar outro banco">
              <SelectBanco value={banco} onChange={setBanco} />
            </Field>
          </div>
        )}
        <Field label={`${liberar ? "Observação da liberação" : "Observação da quitação"} (opcional)`} dica="Pode deixar em branco">
          <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

function RecebimentoDialog({ pedido, onFechar, onFeito }) {
  const [valor, setValor] = useState("");
  const [metodo, setMetodo] = useState("");
  const [dataRec, setDataRec] = useState(hojeISO());
  const [observacao, setObservacao] = useState("");
  const [banco, setBanco] = useState("");
  const [enviando, setEnviando] = useState(false);
  const toast = useToast();
  const saldo = pedido.total - pedido.totalRecebido;
  const abertas = pedido.parcelas.some((p) => p.status === "ABERTA");

  const enviar = async () => {
    setEnviando(true);
    try {
      const { data: d } = await api.post(`/pedidos/${pedido.id}/recebimentos`, { valor: lerNumero(valor), metodo, data: dataRec, observacao, banco: banco || undefined });
      toast({ titulo: "Recebimento registrado" });
      onFeito(d);
    } catch (error) {
      toast({ titulo: "Erro ao registrar", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog
      aberto
      onFechar={onFechar}
      titulo={`Registrar recebimento · Pedido ${pedido.numeroFormatado}`}
      descricao="Lance apenas o valor que o cliente pagou agora. O sistema acumula os recebimentos e mantém o valor-alvo do pedido separado das parcelas."
      rodape={
        <>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button loading={enviando} disabled={abertas || saldo <= 0 || !metodo || lerNumero(valor) <= 0} onClick={enviar}>
            Registrar recebimento
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-sm">
          <span className="text-muted-foreground">Já recebido</span>
          <span className="text-right">{moeda(pedido.totalRecebido)}</span>
          <span className="text-muted-foreground">Saldo em aberto</span>
          <span className="text-right font-semibold">{moeda(saldo)}</span>
        </div>
        {abertas && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">Este pedido possui parcelas em aberto. Confirme a próxima parcela no fluxo de parcelas para não contar o mesmo pagamento duas vezes.</p>}
        {saldo <= 0 && <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">O valor-alvo já foi alcançado. Não há saldo para novo lançamento.</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Valor recebido agora">
            <Input value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
          </Field>
          <Field label="Método usado">
            <SelectForma value={metodo} onChange={setMetodo} />
          </Field>
          <Field label="Data do recebimento">
            <Input type="date" value={dataRec} onChange={(e) => setDataRec(e.target.value)} />
          </Field>
        </div>
        <Field label="Banco que recebeu" dica="Use o + para cadastrar outro banco">
          <SelectBanco value={banco} onChange={setBanco} />
        </Field>
        <Field label="Observação (opcional)">
          <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: pagamento referente à primeira parcela" />
        </Field>
      </div>
    </Dialog>
  );
}

function ParcelasDialog({ pedido: inicial, onFechar, onFeito }) {
  const [pedido, setPedido] = useState(inicial);
  const [nova, setNova] = useState(null);
  const [confirmando, setConfirmando] = useState(null);
  const toast = useToast();
  const comprometido = pedido.parcelas.filter((p) => p.status !== "CANCELADA").reduce((s, p) => s + p.valor, 0);
  const disponivel = pedido.total - comprometido;

  const executar = async (fn, sucesso) => {
    try {
      const { data: d } = await fn();
      setPedido(d);
      onFeito(d, false);
      toast({ titulo: sucesso });
      return true;
    } catch (error) {
      toast({ titulo: "Erro", descricao: mensagemErro(error), tipo: "erro" });
      return false;
    }
  };

  return (
    <Dialog aberto onFechar={onFechar} tamanho="lg" titulo={`Controle de parcelas · Pedido ${pedido.numeroFormatado}`} descricao="O valor-alvo é o limite do pedido; parcelas abertas apenas reservam a parte que ainda será recebida.">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Total do pedido", pedido.total],
            ["Total recebido", pedido.totalRecebido],
            ["Saldo em aberto", pedido.total - pedido.totalRecebido],
            ["Disponível para novas parcelas", disponivel],
          ].map(([r, v]) => (
            <div key={r} className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-muted-foreground">{r}</p>
              <p className="font-semibold">{moeda(v)}</p>
            </div>
          ))}
        </div>
        <div className="space-y-2">
          {pedido.parcelas.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3 text-sm">
              <span className="font-semibold">Parcela {p.numero}</span>
              <span>{moeda(p.valor)}</span>
              <span className="text-muted-foreground">
                {nomeForma(p.metodoRecebido || p.metodoPrevisto)} · venc. {data(p.vencimento)}
                {p.bancoRecebedor && ` · ${p.bancoRecebedor}`}
              </span>
              <Badge variant={p.status === "RECEBIDA" ? "success" : p.status === "CANCELADA" ? "default" : "warning"}>
                {p.status === "RECEBIDA" ? `Recebida em ${data(p.recebidaEm)}` : p.status === "CANCELADA" ? "Cancelada" : "Em aberto"}
              </Badge>
              {p.status === "ABERTA" && (
                <span className="ml-auto flex gap-2">
                  <Button size="sm" variant="success" onClick={() => setConfirmando({ parcela: p, metodo: p.metodoPrevisto || "", data: hojeISO() })}>
                    Confirmar parcela
                  </Button>
                  <Button size="sm" variant="danger-outline" onClick={() => executar(() => api.put(`/pedidos/${pedido.id}/parcelas/${p.id}`, { acao: "CANCELAR" }), "Parcela cancelada")}>
                    Cancelar
                  </Button>
                </span>
              )}
            </div>
          ))}
          {!pedido.parcelas.length && <p className="text-sm text-muted-foreground">Nenhuma parcela cadastrada.</p>}
        </div>
        {confirmando && (
          <div className="grid gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 sm:grid-cols-[1fr_10rem_1fr_auto]">
            <Field label={`Método recebido (parcela ${confirmando.parcela.numero})`}>
              <SelectForma value={confirmando.metodo} onChange={(m) => setConfirmando({ ...confirmando, metodo: m })} />
            </Field>
            <Field label="Data do recebimento">
              <Input type="date" value={confirmando.data} onChange={(e) => setConfirmando({ ...confirmando, data: e.target.value })} />
            </Field>
            <Field label="Banco que recebeu">
              <SelectBanco value={confirmando.banco} onChange={(b) => setConfirmando({ ...confirmando, banco: b })} />
            </Field>
            <div className="flex items-end gap-2">
              <Button variant="outline" onClick={() => setConfirmando(null)}>
                Voltar
              </Button>
              <Button
                variant="success"
                onClick={async () => {
                  const ok = await executar(
                    () => api.put(`/pedidos/${pedido.id}/parcelas/${confirmando.parcela.id}`, { acao: "CONFIRMAR", metodoRecebido: confirmando.metodo, recebidaEm: confirmando.data, banco: confirmando.banco || undefined }),
                    "Parcela confirmada",
                  );
                  if (ok) setConfirmando(null);
                }}
              >
                Confirmar
              </Button>
            </div>
          </div>
        )}
        {nova ? (
          <div className="grid gap-3 rounded-lg border border-border bg-slate-50 p-3 sm:grid-cols-4">
            <Field label="Valor da parcela" dica={`Você pode distribuir até ${moeda(disponivel)}`}>
              <Input value={nova.valor} onChange={(e) => setNova({ ...nova, valor: e.target.value })} />
            </Field>
            <Field label="Método previsto">
              <SelectForma value={nova.metodoPrevisto} onChange={(m) => setNova({ ...nova, metodoPrevisto: m })} />
            </Field>
            <Field label="Vencimento">
              <Input type="date" value={nova.vencimento} onChange={(e) => setNova({ ...nova, vencimento: e.target.value })} />
            </Field>
            <div className="flex items-end gap-2">
              <Button variant="outline" onClick={() => setNova(null)}>
                Cancelar inclusão
              </Button>
              <Button
                onClick={async () => {
                  const ok = await executar(() => api.post(`/pedidos/${pedido.id}/parcelas`, { ...nova, valor: lerNumero(nova.valor) }), "Parcela adicionada");
                  if (ok) setNova(null);
                }}
              >
                Salvar
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="outline" disabled={disponivel <= 0.009 || pedido.statusVendas === "CANCELADO"} onClick={() => setNova({ valor: disponivel.toFixed(2).replace(".", ","), metodoPrevisto: "BOLETO", vencimento: hojeISO() })}>
            <Plus className="h-4 w-4" /> {disponivel <= 0.009 ? "O valor-alvo já está totalmente distribuído" : "Adicionar parcela"}
          </Button>
        )}
      </div>
    </Dialog>
  );
}

// Boletos de um pedido em boleto: data do primeiro e quantidade (30 em 30
// dias). Troca os boletos ainda não pagos; os pagos ficam.
function BoletosDialog({ pedido, onFechar, onFeito }) {
  const [config, setConfig] = useState(() => pedido.boletoConfig || boletoPadrao());
  const [enviando, setEnviando] = useState(false);
  const toast = useToast();
  const pagos = pedido.parcelas.filter((p) => p.status === "RECEBIDA");
  const outrasAbertas = pedido.formaPagamento === "BOLETO" ? [] : pedido.parcelas.filter((p) => p.status === "ABERTA" && p.metodoPrevisto !== "BOLETO");
  const restante = Math.max(0, Math.round((pedido.total - pagos.reduce((s, p) => s + p.valor, 0) - outrasAbertas.reduce((s, p) => s + p.valor, 0)) * 100) / 100);
  const abertos = pedido.parcelas.filter((p) => p.status === "ABERTA" && (p.metodoPrevisto === "BOLETO" || pedido.formaPagamento === "BOLETO"));

  const salvar = async () => {
    setEnviando(true);
    try {
      const { data: d } = await api.put(`/pedidos/${pedido.id}/boletos`, config);
      toast({ titulo: "Boletos gerados", descricao: `${config.quantidade} ${config.quantidade === 1 ? "boleto" : "boletos"} de 30 em 30 dias` });
      onFeito(d);
    } catch (error) {
      toast({ titulo: "Não foi possível gerar os boletos", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog
      aberto
      onFechar={onFechar}
      tamanho="lg"
      titulo={`Boletos · Pedido ${pedido.numeroFormatado}`}
      descricao="Escolha o vencimento do primeiro boleto e a quantidade; os seguintes vencem de 30 em 30 dias."
      rodape={
        <>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button loading={enviando} disabled={restante <= 0} onClick={salvar}>
            {abertos.length ? "Refazer boletos" : "Gerar boletos"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-3 text-sm">
          {[
            ["Total do pedido", pedido.total],
            ["Já recebido", pedido.totalRecebido],
            ["Dividir em boletos", restante],
          ].map(([r, v]) => (
            <div key={r} className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-muted-foreground">{r}</p>
              <p className="font-semibold">{moeda(v)}</p>
            </div>
          ))}
        </div>
        {abertos.length > 0 && (
          <div className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
            <p className="font-medium">Boletos em aberto hoje (serão substituídos):</p>
            {abertos.map((p) => (
              <p key={p.id}>
                Parcela {p.numero}: {moeda(p.valor)} · vence {data(p.vencimento)}
              </p>
            ))}
          </div>
        )}
        <EditorBoletos config={config} onChange={setConfig} valor={restante} />
      </div>
    </Dialog>
  );
}

function FormaPagamentoDialog({ pedido, onFechar, onFeito }) {
  const [forma, setForma] = useState(pedido.formaPagamento);
  const [parcelas, setParcelas] = useState(pedido.parcelasCartao || 1);
  const [mescla, setMescla] = useState(
    pedido.composicaoPagamento?.map((l) => ({ ...l, valor: String(l.valor).replace(".", ",") })) || [{ metodo: "PIX_PRESENCIAL", valor: "", vencimento: hojeISO() }],
  );
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [salvo, setSalvo] = useState(null);
  const [boleto, setBoleto] = useState(() => pedido.boletoConfig || boletoPadrao());
  // Valor cobrado à mão (em vez do total calculado pelas taxas da forma).
  const [manual, setManual] = useState(false);
  const [valorManual, setValorManual] = useState(() => Number(pedido.total || 0).toFixed(2).replace(".", ","));
  const usarManual = manual && forma !== "MESCLA";
  const freteTotal = Number(pedido.frete || 0) + Number(pedido.freteAdicional || 0);
  // Taxas do cartão (para a parte no cartão da mescla).
  const [opcoesCheckout, setOpcoesCheckout] = useState(null);
  useEffect(() => {
    api.get("/checkout/opcoes").then(({ data }) => setOpcoesCheckout(data)).catch(() => {});
  }, []);
  // Valor do pedido sem as taxas da forma atual: é ele que se divide na mescla.
  const base = Math.round((Number(pedido.total) - Number(pedido.taxas || 0)) * 100) / 100;
  const toast = useToast();
  const cartao = ["CREDITO_ONLINE", "CREDITO_LINK", "LINK_PAGAMENTO", "MAQUININHA"].includes(forma);

  const enviar = async () => {
    setEnviando(true);
    try {
      const { data: d } = await api.put(`/pedidos/${pedido.id}/forma-pagamento`, {
        formaPagamento: forma,
        parcelasCartao: cartao ? parcelas : null,
        composicaoPagamento: forma === "MESCLA" ? mesclaParaEnvio(mescla, opcoesCheckout) : null,
        boleto: forma === "BOLETO" ? boleto : null,
        valorManual: usarManual ? lerNumero(valorManual) : null,
        motivo,
      });
      toast({ titulo: "Forma de pagamento alterada", descricao: `Novo total: ${moeda(d.total)}` });
      // PIX/cartão online ou maquininha em pedido não pago: cobra ali mesmo.
      if (d.statusFinanceiro !== "PAGO" && (ONLINE.includes(forma) || forma === "MAQUININHA")) setSalvo(d);
      else onFeito(d);
    } catch (error) {
      toast({ titulo: "Erro ao alterar", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setEnviando(false);
    }
  };

  if (salvo?.formaPagamento === "MAQUININHA") return <MaquininhaDialog pedido={salvo} onFechar={() => onFeito(salvo)} onFeito={onFeito} />;
  if (salvo) return <CobrancaOnlineDialog pedido={salvo} onFeito={onFeito} />;

  return (
    <Dialog
      aberto
      onFechar={onFechar}
      tamanho="lg"
      titulo={`Alterar forma de pagamento · Pedido ${pedido.numeroFormatado}`}
      descricao="Esta alteração não confirma o recebimento nem altera a expedição. Taxas são recalculadas pela nova forma (ou use o valor cobrado manual)."
      rodape={
        <>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button loading={enviando} disabled={!forma || (usarManual && !(lerNumero(valorManual) > 0))} onClick={enviar}>
            Salvar correção
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm">
          Método atual: <strong>{nomeForma(pedido.formaPagamento)}</strong> · Total atual: <strong>{moeda(pedido.total)}</strong>
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Novo método">
            <SelectForma value={forma} onChange={setForma} incluirMescla />
          </Field>
          {cartao && (
            <Field label="Parcelas">
              <Select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "À vista" : `${n}x`}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
        {forma !== "MESCLA" && (
          <div className="space-y-3 rounded-lg border border-border p-3">
            <Checkbox
              checked={manual}
              onChange={() => setManual((v) => !v)}
              label="Definir o valor cobrado manualmente"
              descricao={`Em vez das taxas do sistema. Sem taxas, o pedido fica em ${moeda(base)}: acima disso a diferença entra como taxa/acréscimo; abaixo, vira desconto.`}
            />
            {manual && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Valor cobrado (total do pedido)">
                  <Input inputMode="decimal" value={valorManual} onChange={(e) => setValorManual(e.target.value)} placeholder="0,00" autoFocus />
                </Field>
                <div className="flex items-end pb-2 text-sm">
                  {lerNumero(valorManual) > 0 &&
                    (lerNumero(valorManual) >= base ? (
                      <span>
                        Acréscimo sobre o valor sem taxas: <strong>{moeda(lerNumero(valorManual) - base)}</strong>
                      </span>
                    ) : lerNumero(valorManual) < freteTotal ? (
                      <span className="text-red-600">Não pode ser menor que o frete ({moeda(freteTotal)}).</span>
                    ) : (
                      <span>
                        Desconto a mais: <strong>{moeda(base - lerNumero(valorManual))}</strong>
                      </span>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}
        {forma === "BOLETO" && pedido.statusFinanceiro !== "PAGO" && (
          <>
            <p className="text-sm text-muted-foreground">
              Boletos do que falta receber ({moeda((usarManual && lerNumero(valorManual) > 0 ? lerNumero(valorManual) : base) - (pedido.totalRecebido || 0))}). Os boletos em aberto do pedido são trocados por estes.
            </p>
            <EditorBoletos config={boleto} onChange={setBoleto} valor={Math.max(0, (usarManual && lerNumero(valorManual) > 0 ? lerNumero(valorManual) : base) - (pedido.totalRecebido || 0))} />
          </>
        )}
        {forma === "MESCLA" && (
          <>
            <p className="text-sm text-muted-foreground">
              Informe como o valor de {moeda(base)} (sem taxas) será dividido. Cada forma pode ter seu próprio vencimento; a parte no cartão (maquininha, link) ganha a taxa das parcelas escolhidas.
            </p>
            <EditorMescla linhas={mescla} onChange={setMescla} total={base} formas={FORMAS} opcoes={opcoesCheckout} />
          </>
        )}
        <Field label="Motivo (opcional)">
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

const ONLINE = ["PIX_ONLINE", "CREDITO_ONLINE", "DEBITO_ONLINE"];

// Depois de trocar para PIX/cartão online: gera a cobrança com o novo total,
// mostra o QR Code (ou o link) e espera o banco confirmar.
function CobrancaOnlineDialog({ pedido: inicial, onFeito }) {
  const toast = useToast();
  const [pedido, setPedido] = useState(inicial);
  const [gerando, setGerando] = useState(true);
  const [erro, setErro] = useState("");
  const [qrImagem, setQrImagem] = useState("");
  const pago = pedido.statusFinanceiro === "PAGO";
  const pix = pedido.formaPagamento === "PIX_ONLINE";

  const gerar = async () => {
    setGerando(true);
    setErro("");
    try {
      const { data: d } = await api.post(`/pagamentos/pedidos/${pedido.id}/cobranca`);
      setPedido(d);
    } catch (error) {
      setErro(mensagemErro(error));
    } finally {
      setGerando(false);
    }
  };

  useEffect(() => {
    gerar();
  }, []);

  useEffect(() => {
    if (!pedido.pagamentoQrCode) return setQrImagem("");
    QRCode.toDataURL(pedido.pagamentoQrCode, { width: 280, margin: 1 })
      .then(setQrImagem)
      .catch(() => setQrImagem(""));
  }, [pedido.pagamentoQrCode]);

  useEffect(() => {
    if (gerando || erro || pago || !pedido.pagamentoReferencia) return undefined;
    const t = setInterval(async () => {
      try {
        const { data: d } = await api.post(`/pagamentos/pedidos/${pedido.id}/consultar`);
        setPedido(d);
        if (d.statusFinanceiro === "PAGO") toast({ titulo: "Pagamento aprovado!", descricao: `Pedido ${d.numeroFormatado} pago e liberado.` });
      } catch {
        /* tenta de novo no próximo ciclo */
      }
    }, 8000);
    return () => clearInterval(t);
  }, [gerando, erro, pago, pedido.id, pedido.pagamentoReferencia, toast]);

  return (
    <Dialog
      aberto
      onFechar={() => onFeito(pedido)}
      titulo={`${pix ? "PIX" : "Pagamento online"} · Pedido ${pedido.numeroFormatado}`}
      descricao={`Valor: ${moeda(pedido.total)}`}
      rodape={
        <>
          {!pago && !gerando && (
            <Button variant="outline" onClick={gerar}>
              Gerar {pix ? "novo PIX" : "novo link"}
            </Button>
          )}
          <Button onClick={() => onFeito(pedido)}>{pago ? "Fechar" : "Fechar (continua aguardando)"}</Button>
        </>
      }
    >
      {pago ? (
        <p className="flex items-center gap-2 font-semibold text-emerald-700">
          <CheckCircle2 className="h-5 w-5" /> Pagamento aprovado. Pedido liberado para a expedição.
        </p>
      ) : gerando ? (
        <p className="text-sm text-muted-foreground">Gerando a cobrança...</p>
      ) : erro ? (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">Não foi possível gerar a cobrança: {erro}</p>
      ) : (
        <div className="space-y-3 text-center">
          {pedido.pagamentoQrCode && (
            <>
              <p className="text-sm font-medium">Peça para o cliente pagar com o QR Code ou o copia e cola:</p>
              {qrImagem && <img src={qrImagem} alt="QR Code PIX" className="mx-auto h-60 w-60 rounded-lg border border-border bg-white p-2" />}
              <textarea readOnly className="input h-20 font-mono text-xs" value={pedido.pagamentoQrCode} />
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigator.clipboard.writeText(pedido.pagamentoQrCode).then(() => toast({ titulo: "Código copiado" }))}
              >
                <Copy className="h-4 w-4" /> Copiar código
              </Button>
            </>
          )}
          {pedido.pagamentoLink && (
            <div className="flex flex-wrap justify-center gap-2">
              <a href={pedido.pagamentoLink} target="_blank" rel="noreferrer">
                <Button variant="outline" size="sm">
                  <CreditCard className="h-4 w-4" /> Abrir {pix ? "PIX no banco" : "link de pagamento"}
                </Button>
              </a>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigator.clipboard.writeText(pedido.pagamentoLink).then(() => toast({ titulo: "Link copiado" }))}
              >
                <Copy className="h-4 w-4" /> Copiar link
              </Button>
            </div>
          )}
          <p className="text-xs text-muted-foreground">Assim que o banco confirmar, o pedido fica pago e é liberado sozinho.</p>
        </div>
      )}
    </Dialog>
  );
}

// Escolhe/troca a transportadora com as mesmas sugestões do checkout (as que
// atendem a UF do cliente), mais nº da cotação e com quem foi cotado.
// Status dos pagamentos integrados (lido uma vez por sessão).
let statusPagamentosCache = null;
const useStatusPagamentos = () => {
  const [status, setStatus] = useState(statusPagamentosCache);
  useEffect(() => {
    if (statusPagamentosCache) return;
    api
      .get("/pagamentos/status")
      .then(({ data: d }) => {
        statusPagamentosCache = d;
        setStatus(d);
      })
      .catch(() => {});
  }, []);
  return status;
};

// Envia a cobrança para a tela da maquininha e espera o banco confirmar.
function MaquininhaDialog({ pedido: inicial, onFechar, onFeito }) {
  const toast = useToast();
  const [pedido, setPedido] = useState(inicial);
  const [maquininhas, setMaquininhas] = useState(null);
  const [escolhida, setEscolhida] = useState("");
  const [enviando, setEnviando] = useState(false);
  const aguardando = /^(point|reader|stone):/.test(pedido.pagamentoReferencia || "") && pedido.statusFinanceiro !== "PAGO";
  const pago = pedido.statusFinanceiro === "PAGO";

  useEffect(() => {
    api.get("/pagamentos/maquininhas").then(({ data: d }) => {
      setMaquininhas(d);
      if (d.length === 1) setEscolhida(d[0].id);
    });
  }, []);

  useEffect(() => {
    if (!aguardando) return undefined;
    const t = setInterval(async () => {
      try {
        const { data: d } = await api.post(`/pagamentos/pedidos/${pedido.id}/consultar`);
        setPedido(d);
        if (d.statusFinanceiro === "PAGO") {
          toast({ titulo: "Pagamento aprovado na maquininha!", descricao: `Pedido ${d.numeroFormatado} pago e liberado.` });
          onFeito(d);
        }
      } catch {
        /* tenta de novo no próximo ciclo */
      }
    }, 4000);
    return () => clearInterval(t);
  }, [aguardando, pedido.id, toast, onFeito]);

  const enviar = async () => {
    setEnviando(true);
    try {
      const { data: d } = await api.post(`/pagamentos/pedidos/${pedido.id}/maquininha`, { maquininhaId: escolhida });
      setPedido(d);
      toast({ titulo: "Cobrança enviada", descricao: "Peça para o cliente pagar na maquininha." });
    } catch (error) {
      toast({ titulo: "Não foi possível enviar", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setEnviando(false);
    }
  };

  const cancelar = async () => {
    setEnviando(true);
    try {
      const { data: d } = await api.post(`/pagamentos/pedidos/${pedido.id}/maquininha/cancelar`);
      setPedido(d);
      toast({ titulo: "Cobrança retirada da maquininha" });
    } catch (error) {
      toast({ titulo: "Erro", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog
      aberto
      onFechar={onFechar}
      titulo={`Cobrar na maquininha · Pedido ${pedido.numeroFormatado}`}
      descricao={`Valor: ${moeda(pedido.total)}`}
      rodape={
        pago ? (
          <Button onClick={onFechar}>Fechar</Button>
        ) : aguardando ? (
          <>
            <Button variant="danger-outline" loading={enviando} onClick={cancelar}>
              Cancelar cobrança
            </Button>
            <Button variant="outline" onClick={onFechar}>
              Fechar (continua aguardando)
            </Button>
          </>
        ) : (
          <>
            <Button variant="outline" onClick={onFechar}>
              Cancelar
            </Button>
            <Button variant="info" loading={enviando} disabled={!escolhida} onClick={enviar}>
              <Smartphone className="h-4 w-4" /> Enviar para a maquininha
            </Button>
          </>
        )
      }
    >
      {pago ? (
        <p className="flex items-center gap-2 font-semibold text-emerald-700">
          <CheckCircle2 className="h-5 w-5" /> Pagamento aprovado. Pedido liberado para a expedição.
        </p>
      ) : aguardando ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <Smartphone className="h-10 w-10 animate-pulse text-blue-600" />
          <p className="font-semibold">Aguardando o pagamento na maquininha...</p>
          <p className="text-sm text-muted-foreground">Assim que o banco aprovar, o pedido fica pago e é liberado sozinho.</p>
        </div>
      ) : !maquininhas ? (
        <p className="text-sm text-muted-foreground">Carregando maquininhas...</p>
      ) : !maquininhas.length ? (
        <p className="text-sm text-muted-foreground">Nenhuma maquininha cadastrada. O administrador cadastra em Administração → Pagamentos.</p>
      ) : (
        <Field label="Maquininha">
          <Select value={escolhida} onChange={(e) => setEscolhida(e.target.value)}>
            <option value="">Selecione</option>
            {maquininhas.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </Dialog>
  );
}

function TransportadoraDialog({ pedido, onFechar, onFeito }) {
  const [metodo, setMetodo] = useState(pedido.metodoEnvio || "");
  const [selecionada, setSelecionada] = useState(pedido.transportadoraId ? { id: pedido.transportadoraId, nome: pedido.transportadoraNome } : null);
  const [obs, setObs] = useState(pedido.transportadoraObs || "");
  const [cotacao, setCotacao] = useState({ numero: pedido.transportadoraCotacao || "", com: pedido.transportadoraCotacaoCom || "" });
  const [salvando, setSalvando] = useState(false);
  const toast = useToast();
  const salvar = async () => {
    setSalvando(true);
    try {
      const { data: d } = await api.put(`/pedidos/${pedido.id}/transportadora`, {
        metodoEnvio: metodo || undefined,
        transportadora: metodo === "TRANSPORTADORA" ? selecionada : null,
        observacoes: obs,
        cotacao: cotacao.numero,
        cotacaoCom: cotacao.com,
      });
      toast({
        titulo:
          metodo !== "TRANSPORTADORA"
            ? `Entrega alterada para ${METODOS_ENVIO[metodo] || "a definir"}`
            : selecionada
              ? "Transportadora atualizada"
              : "Entrega por transportadora (a definir)",
      });
      onFeito(d);
    } catch (error) {
      toast({ titulo: "Erro", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setSalvando(false);
    }
  };
  return (
    <Dialog
      aberto
      onFechar={onFechar}
      tamanho="lg"
      titulo={`Entrega / transportadora · Pedido ${pedido.numeroFormatado}`}
      descricao="Escolha como o pedido será entregue. Para transportadora, escolha qual (nº da cotação e contato são opcionais)."
      rodape={
        <>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button loading={salvando} onClick={salvar} disabled={!metodo}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="mb-3">
        <p className="label">Método de entrega</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {Object.entries(METODOS_ENVIO).map(([valor, rotulo]) => (
            <button
              key={valor}
              type="button"
              onClick={() => setMetodo(valor)}
              className={cx(
                "rounded-lg border p-2.5 text-sm font-medium transition",
                metodo === valor ? "border-primary bg-primary-soft text-primary ring-2 ring-primary/20" : "border-border bg-white hover:border-primary/40",
              )}
            >
              {rotulo}
            </button>
          ))}
        </div>
        {metodo !== pedido.metodoEnvio && Number(pedido.frete) === 0 && metodo !== "RETIRAR_LOCAL" && (
          <p className="mt-2 text-xs text-amber-700">O valor do frete do pedido não muda aqui: se precisar cobrar frete, ajuste em Editar pedido.</p>
        )}
      </div>
      {metodo === "TRANSPORTADORA" && (
        <SeletorTransportadora
          uf={pedido.estado}
          cidade={pedido.cidade}
          pesoGramas={pedido.pesoTotalGramas}
          selecionada={selecionada}
          onSelecionar={setSelecionada}
          observacao={obs}
          onObservacao={setObs}
          cotacao={cotacao}
          onCotacao={setCotacao}
        />
      )}
    </Dialog>
  );
}

function NotaFiscalDialog({ pedido, onFechar, onFeito }) {
  const [numero, setNumero] = useState(pedido.notaFiscalNumero || "");
  const [url, setUrl] = useState(pedido.notaFiscalUrl || "");
  const [enviando, setEnviando] = useState(false);
  const toast = useToast();
  const anexar = async (arquivo) => {
    if (!arquivo) return;
    setEnviando(true);
    try {
      setUrl(await enviarArquivo(arquivo, "notas"));
    } catch (error) {
      toast({ titulo: "Erro ao enviar arquivo", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setEnviando(false);
    }
  };
  const salvar = async () => {
    try {
      const { data: d } = await api.put(`/pedidos/${pedido.id}/nota-fiscal`, { numero, url });
      toast({ titulo: "Nota fiscal salva" });
      onFeito(d);
    } catch (error) {
      toast({ titulo: "Erro", descricao: mensagemErro(error), tipo: "erro" });
    }
  };
  return (
    <Dialog
      aberto
      onFechar={onFechar}
      titulo={`Nota fiscal · Pedido ${pedido.numeroFormatado}`}
      rodape={
        <>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClick={salvar} disabled={enviando}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Número da nota">
          <Input value={numero} onChange={(e) => setNumero(e.target.value)} />
        </Field>
        <Field label="Arquivo (PDF ou imagem)">
          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-border p-3 text-sm hover:bg-muted">
            <Upload className="h-4 w-4" /> {enviando ? "Enviando..." : url ? "Substituir arquivo" : "Selecionar arquivo"}
            <input type="file" className="hidden" accept="application/pdf,image/*" onChange={(e) => anexar(e.target.files?.[0])} />
          </label>
        </Field>
        {url && (
          <a className="text-sm text-primary underline" href={url} target="_blank" rel="noreferrer">
            Abrir arquivo anexado
          </a>
        )}
      </div>
    </Dialog>
  );
}

// Etiqueta dos Correios feita por fora do site: associa o código ao pedido
// para aparecer no acompanhamento do cliente (com o rastreio em tempo real).
const CORREIOS = ["PAC", "SEDEX"];
const limparCodigo = (texto) => texto.replace(/\s+/g, "").toUpperCase();
const codigoValido = (texto) => /^[A-Z]{2}\d{9}[A-Z]{2}$/.test(texto);

function RastreioDialog({ pedido, onFechar, onFeito }) {
  const [codigo, setCodigo] = useState(pedido.codigoRastreio || "");
  const [metodo, setMetodo] = useState(CORREIOS.includes(pedido.metodoEnvio) ? pedido.metodoEnvio : "");
  const [salvando, setSalvando] = useState(false);
  const toast = useToast();
  const confirmar = useConfirm();
  const limpo = limparCodigo(codigo);
  const precisaMetodo = !CORREIOS.includes(pedido.metodoEnvio);
  const erroCodigo = limpo && !codigoValido(limpo) ? "Formato dos Correios: 2 letras, 9 números e 2 letras (ex.: AB123456789BR)." : "";

  const salvar = async (valor) => {
    setSalvando(true);
    try {
      const { data: d } = await api.put(`/pedidos/${pedido.id}/codigo-rastreio`, { codigo: valor, metodoEnvio: precisaMetodo ? metodo : undefined });
      toast({ titulo: valor ? "Código de rastreio associado" : "Código de rastreio removido", descricao: valor ? "O cliente já vê o rastreio no acompanhamento do pedido." : undefined });
      onFeito(d);
    } catch (error) {
      toast({ titulo: "Erro", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setSalvando(false);
    }
  };
  const remover = async () => {
    const ok = await confirmar({ titulo: "Remover código de rastreio?", mensagem: `O código ${pedido.codigoRastreio} deixa de aparecer no acompanhamento do cliente.`, confirmar: "Remover", perigo: true });
    if (ok) salvar(null);
  };

  return (
    <Dialog
      aberto
      onFechar={onFechar}
      titulo={`Rastreio dos Correios · Pedido ${pedido.numeroFormatado}`}
      rodape={
        <>
          {pedido.codigoRastreio && (
            <Button variant="ghost" className="mr-auto text-red-700" onClick={remover} disabled={salvando}>
              Remover código
            </Button>
          )}
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClick={() => salvar(limpo)} loading={salvando} disabled={!codigoValido(limpo) || (precisaMetodo && !metodo) || limpo === pedido.codigoRastreio}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Use quando a etiqueta dos Correios foi feita por fora do site. O código aparece no acompanhamento do pedido do cliente, com o rastreio em tempo real.
        </p>
        <Field label="Código de rastreio" erro={erroCodigo}>
          <Input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase())}
            placeholder="AB123456789BR"
            maxLength={20}
            autoFocus
            className="font-mono uppercase"
          />
        </Field>
        {precisaMetodo && (
          <Field label="Enviado por">
            <Select value={metodo} onChange={(e) => setMetodo(e.target.value)}>
              <option value="">Escolha PAC ou SEDEX</option>
              <option value="PAC">PAC - Correios</option>
              <option value="SEDEX">SEDEX - Correios</option>
            </Select>
            <p className="mt-1 text-xs text-muted-foreground">
              O pedido está como {METODOS_ENVIO[pedido.metodoEnvio] || "entrega a definir"}{pedido.transportadoraNome ? ` (${pedido.transportadoraNome})` : ""} e passa a ser envio pelos Correios.
            </p>
          </Field>
        )}
      </div>
    </Dialog>
  );
}

function ExpedirDialog({ pedido, onFechar, onFeito }) {
  const [fotosPedido, setFotosPedido] = useState(pedido.imagensExpedicao || []);
  const [fotosTransportadora, setFotosTransportadora] = useState(pedido.imagensTransportadora || []);
  const [obs, setObs] = useState(pedido.observacoesExpedicao || "");
  const [enviando, setEnviando] = useState(false);
  const toast = useToast();
  const confirmar = async () => {
    setEnviando(true);
    try {
      const { data: d } = await api.post(`/expedicao/${pedido.id}/expedir`, {
        imagensExpedicao: fotosPedido,
        imagensTransportadora: fotosTransportadora,
        observacoes: obs,
      });
      toast({ titulo: "Pedido expedido com sucesso" });
      onFeito(d);
    } catch (error) {
      toast({ titulo: "Erro ao expedir pedido", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setEnviando(false);
    }
  };
  return (
    <Dialog
      aberto
      onFechar={onFechar}
      tamanho="lg"
      titulo={pedido.retiradoEm ? `Dar baixa no pedido ${pedido.numeroFormatado}` : `Expedir pedido ${pedido.numeroFormatado}`}
      descricao={
        pedido.retiradoEm
          ? "O cliente já retirou este pedido na loja: não é preciso separar nem montar. As fotos são opcionais."
          : "Anexe as fotos do pedido e da transportadora (câmera ou galeria, várias de cada) e as observações da expedição."
      }
      rodape={
        <>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button variant="success" loading={enviando} onClick={confirmar}>
            {pedido.retiradoEm ? "Confirmar baixa" : "Confirmar Expedição"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <FotosUpload titulo="Fotos do pedido" descricao="Pedido montado/embalado." fotos={fotosPedido} onChange={setFotosPedido} />
        <FotosUpload titulo="Fotos da transportadora" descricao="Coleta, entrega na transportadora ou comprovante." fotos={fotosTransportadora} onChange={setFotosTransportadora} />
        <Field label="Observações da expedição">
          <Textarea value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observações sobre a expedição..." />
        </Field>
      </div>
    </Dialog>
  );
}

function EditarPedidoDialog({ pedido, onFechar, onFeito }) {
  const [itens, setItens] = useState(pedido.itens.map((i) => ({ produtoId: i.produtoId, nome: i.nome, quantidade: i.quantidade, precoUnitario: String(i.precoUnitario).replace(".", ","), unidades: i.unidadesPacote })));
  const [desconto, setDesconto] = useState(String(pedido.desconto).replace(".", ","));
  const [frete, setFrete] = useState(String(pedido.frete).replace(".", ","));
  const [adicional, setAdicional] = useState(String(pedido.freteAdicional).replace(".", ","));
  const [obs, setObs] = useState(pedido.observacoes || "");
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState([]);
  const [enviando, setEnviando] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (busca.length < 2) return setResultados([]);
    const t = setTimeout(() => api.get("/produtos/busca", { params: { busca } }).then(({ data: d }) => setResultados(d)), 300);
    return () => clearTimeout(t);
  }, [busca]);

  const salvar = async () => {
    setEnviando(true);
    try {
      const { data: d } = await api.put(`/pedidos/${pedido.id}`, {
        itens: itens.filter((i) => i.produtoId && Number(i.quantidade) > 0).map((i) => ({ produtoId: i.produtoId, quantidade: Number(i.quantidade), precoUnitario: lerNumero(i.precoUnitario) })),
        desconto: lerNumero(desconto),
        frete: lerNumero(frete),
        freteAdicional: lerNumero(adicional),
        observacoes: obs,
      });
      toast({ titulo: "Pedido atualizado", descricao: `Novo total: ${moeda(d.total)}` });
      onFeito(d);
    } catch (error) {
      toast({ titulo: "Erro ao editar pedido", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog
      aberto
      onFechar={onFechar}
      tamanho="lg"
      titulo={`Editar pedido ${pedido.numeroFormatado}`}
      descricao={pedido.estoqueBaixado ? "O estoque reservado será ajustado automaticamente." : undefined}
      rodape={
        <>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button loading={enviando} onClick={salvar}>
            Salvar alterações
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground uppercase">
            <tr>
              <th className="text-left">Produto</th>
              <th>Emb.</th>
              <th>Preço un.</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {itens.map((i, idx) => (
              <tr key={idx} className="border-t border-border/60">
                <td className="py-2">{i.nome}</td>
                <td className="w-20">
                  <Input className="h-8 text-center" value={i.quantidade} onChange={(e) => setItens(itens.map((x, j) => (j === idx ? { ...x, quantidade: e.target.value.replace(/\D/g, "") } : x)))} />
                </td>
                <td className="w-28">
                  <Input className="h-8 text-right" value={i.precoUnitario} onChange={(e) => setItens(itens.map((x, j) => (j === idx ? { ...x, precoUnitario: e.target.value } : x)))} />
                </td>
                <td className="w-10 text-right">
                  <Button variant="ghost" size="icon" onClick={() => setItens(itens.filter((_, j) => j !== idx))} aria-label="Remover">
                    ×
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="relative">
          <Input placeholder="Adicionar produto: buscar por nome ou SKU..." value={busca} onChange={(e) => setBusca(e.target.value)} />
          {resultados.length > 0 && (
            <div className="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-border bg-white shadow-lg">
              {resultados.map((p) => (
                <button
                  key={p.id}
                  className="block w-full px-3 py-2 text-left text-sm hover:bg-muted"
                  onClick={() => {
                    setItens([...itens, { produtoId: p.id, nome: p.nome, quantidade: 1, precoUnitario: String(p.precoVenda).replace(".", ","), unidades: p.unidadesPacote }]);
                    setBusca("");
                  }}
                >
                  {p.nome} <span className="text-muted-foreground">· SKU {p.sku} · estoque {p.estoque}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Desconto">
            <Input value={desconto} onChange={(e) => setDesconto(e.target.value)} />
          </Field>
          <Field label="Frete">
            <Input value={frete} onChange={(e) => setFrete(e.target.value)} />
          </Field>
          <Field label="Custo adicional">
            <Input value={adicional} onChange={(e) => setAdicional(e.target.value)} />
          </Field>
        </div>
        <Field label="Observações">
          <Textarea value={obs} onChange={(e) => setObs(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

// Menu de ações da linha + diálogos. contexto: "vendas" | "orcamento" |
// "expedicao" | "leitura".
export default function AcoesPedido({ pedido, contexto = "vendas", onAtualizado }) {
  const { pode, usuario } = useAuth();
  const admin = usuario?.role === "ADMIN";
  const navigate = useNavigate();
  const confirmar = useConfirm();
  const toast = useToast();
  const [dialogo, setDialogo] = useState(null);
  const [verId, setVerId] = useState(null);
  const statusPag = useStatusPagamentos();
  const { itens: carrinho, reabrirPedido } = useCart();

  const feito = (d, fechar = true) => {
    onAtualizado?.(d);
    if (fechar) setDialogo(null);
  };

  // Link para o cliente acompanhar o pedido (abre sem login).
  const copiarAcompanhamento = async () => {
    try {
      const { data: d } = await api.get(`/pedidos/${pedido.id}/link-acompanhamento`);
      const url = `${window.location.origin}${d.caminho}`;
      try {
        await navigator.clipboard.writeText(url);
        toast({ titulo: "Link de acompanhamento copiado", descricao: "Cole na conversa com o cliente." });
      } catch {
        await confirmar({ titulo: "Link de acompanhamento", mensagem: url, confirmar: "Fechar", cancelar: "Voltar" });
      }
    } catch (error) {
      toast({ titulo: "Não foi possível gerar o link", descricao: mensagemErro(error), tipo: "erro" });
    }
  };

  const baixarPdf = async () => {
    const { data: d } = await api.get(`/pedidos/${pedido.id}`);
    gerarPdfPedido(d);
  };

  const comCompleto = async (nome) => {
    const { data: d } = await api.get(`/pedidos/${pedido.id}`);
    setDialogo({ nome, pedido: d });
  };

  // Pedido amarelo (aguardando, sem pagamento recebido) volta inteiro para o
  // carrinho; os demais continuam na edição simples.
  const editar = async () => {
    try {
      const { data: d } = await api.get(`/pedidos/${pedido.id}`);
      const recebido = d.statusFinanceiro === "PAGO" || (d.parcelas || []).some((p) => p.status === "RECEBIDA");
      if (d.statusVendas !== "AGUARDANDO" || d.estoqueBaixado || recebido) return setDialogo({ nome: "editar", pedido: d });
      if (carrinho.length) {
        const ok = await confirmar({ titulo: `Reabrir pedido ${d.numeroFormatado}?`, mensagem: "Os itens que estão no carrinho agora serão trocados pelos deste pedido.", confirmar: "Reabrir pedido" });
        if (!ok) return;
      }
      reabrirPedido(dadosReabertura(d), await itensDoPedido(d, { manterPreco: true }));
      toast({ titulo: `Reabrindo pedido ${d.numeroFormatado}`, descricao: "Edite no carrinho e finalize para atualizar o pedido." });
      navigate("/checkout");
    } catch (error) {
      toast({ titulo: "Erro ao reabrir pedido", descricao: mensagemErro(error), tipo: "erro" });
    }
  };

  const cancelar = async () => {
    const motivo = await confirmar({
      titulo: `Cancelar pedido ${pedido.numeroFormatado}?`,
      mensagem: "O pedido será cancelado e o estoque reservado será devolvido.",
      confirmar: "Cancelar Pedido",
      cancelar: "Voltar",
      perigo: true,
      campo: { label: "Motivo do cancelamento (opcional)" },
    });
    if (motivo === false) return;
    try {
      const { data: d } = await api.post(`/pedidos/${pedido.id}/cancelar`, { motivo: typeof motivo === "string" ? motivo : "" });
      toast({ titulo: "Pedido cancelado com sucesso", descricao: "O pedido foi cancelado e o estoque foi restaurado quando necessário." });
      feito(d);
    } catch (error) {
      toast({ titulo: "Erro ao cancelar o pedido", descricao: mensagemErro(error), tipo: "erro" });
    }
  };

  // Excluir de vez (só ADMIN), em qualquer situação, inclusive expedido.
  const excluir = async () => {
    const nome = pedido.tipo === "ORCAMENTO" ? "orçamento" : "pedido";
    const motivo = await confirmar({
      titulo: `Excluir o ${nome} ${pedido.numeroFormatado} de vez?`,
      mensagem: `O ${nome} some do sistema (itens, parcelas, recebimentos, cheques, custos e etiqueta ligados a ele). Isso não pode ser desfeito. Um resumo fica guardado no log de atividades.`,
      confirmar: "Excluir de vez",
      cancelar: "Voltar",
      perigo: true,
      campo: { label: "Motivo (opcional)" },
    });
    if (motivo === false) return;
    // Estoque já baixado e pedido não cancelado: pergunta se os produtos voltam.
    let devolverEstoque = false;
    if (pedido.estoqueBaixado && pedido.statusVendas !== "CANCELADO") {
      devolverEstoque = await confirmar({
        titulo: "Devolver os produtos ao estoque?",
        mensagem:
          pedido.statusExpedicao === "EXPEDIDO"
            ? "Este pedido já foi expedido: normalmente a mercadoria saiu e NÃO volta ao estoque. Devolva só se os produtos estão de volta na loja."
            : "Os produtos deste pedido foram baixados do estoque. Devolver soma as quantidades de volta.",
        confirmar: "Devolver ao estoque",
        cancelar: "Não devolver",
      });
    }
    try {
      await api.delete(`/pedidos/${pedido.id}`, { data: { motivo: typeof motivo === "string" ? motivo : "", devolverEstoque: devolverEstoque === true } });
      toast({ titulo: `${nome === "pedido" ? "Pedido" : "Orçamento"} ${pedido.numeroFormatado} excluído`, descricao: devolverEstoque === true ? "Os produtos voltaram ao estoque." : undefined });
      setVerId(null);
      onAtualizado?.();
    } catch (error) {
      toast({ titulo: "Erro ao excluir", descricao: mensagemErro(error), tipo: "erro" });
    }
  };

  const gerarPedido = async () => {
    const ok = await confirmar({ titulo: `Gerar pedido do orçamento ${pedido.numeroFormatado}?`, mensagem: "Um novo pedido será criado com os mesmos itens, cliente, entrega e pagamento." });
    if (!ok) return;
    try {
      const { data: d } = await api.post(`/orcamentos/${pedido.id}/gerar-pedido`);
      toast({ titulo: "Pedido gerado", descricao: `Pedido ${d.numeroFormatado} criado a partir do orçamento.` });
      feito(d);
    } catch (error) {
      toast({ titulo: "Erro ao gerar pedido", descricao: mensagemErro(error), tipo: "erro" });
    }
  };

  // Retirada na loja: cliente já levou o pedido (sem WhatsApp de "pronto" e a
  // expedição só dá baixa).
  const marcarRetirado = async (retirado) => {
    const ok = await confirmar(
      retirado
        ? {
            titulo: `Pedido ${pedido.numeroFormatado} já foi retirado?`,
            mensagem: "O cliente não vai receber a mensagem de \"pronto para retirada\" no WhatsApp, e o time de expedição verá que o pedido já foi retirado, podendo dar baixa direto, sem separar.",
            confirmar: "Marcar como retirado",
          }
        : { titulo: "Desfazer retirada?", mensagem: "O pedido volta a aguardar retirada na loja.", confirmar: "Desfazer" },
    );
    if (!ok) return;
    try {
      const { data: d } = await api.post(`/pedidos/${pedido.id}/retirado`, { retirado });
      toast({ titulo: retirado ? "Pedido marcado como retirado" : "Retirada desfeita" });
      feito(d);
    } catch (error) {
      toast({ titulo: "Erro ao marcar retirada", descricao: mensagemErro(error), tipo: "erro" });
    }
  };

  // Reserva: pedido aguardando chegar estoque (sai da lista normal e da
  // expedição até "Produto chegou"). Financeiro segue normal.
  const alterarReserva = async (reserva) => {
    const ok = await confirmar(
      reserva
        ? {
            titulo: `Colocar o pedido ${pedido.numeroFormatado} em reserva?`,
            mensagem: "Ele sai da lista de pedidos e da expedição até alguém clicar em \"Produto chegou\" na aba Em reserva. Valores, financeiro e pagamentos continuam normais.",
            confirmar: "Colocar em reserva",
          }
        : { titulo: "O produto chegou?", mensagem: "O pedido volta para a lista de pedidos e aparece de novo para o time de expedição.", confirmar: "Produto chegou" },
    );
    if (!ok) return;
    try {
      const { data: d } = await api.post(`/pedidos/${pedido.id}/reserva`, { reserva });
      toast({ titulo: reserva ? "Pedido colocado em reserva" : "Pedido voltou para a lista de pedidos" });
      feito(d);
    } catch (error) {
      toast({ titulo: "Erro ao alterar reserva", descricao: mensagemErro(error), tipo: "erro" });
    }
  };

  const desfazer = async () => {
    const ok = await confirmar({ titulo: "Desfazer montagem?", mensagem: "Todos os itens voltam para não conferidos e o pedido volta para 'Iniciar Montagem'.", perigo: true, confirmar: "Desfazer" });
    if (!ok) return;
    try {
      const { data: d } = await api.post(`/expedicao/${pedido.id}/desfazer`);
      toast({ titulo: "Montagem desfeita" });
      feito(d);
    } catch (error) {
      toast({ titulo: "Erro", descricao: mensagemErro(error), tipo: "erro" });
    }
  };

  const ativo = pedido.statusVendas !== "CANCELADO";
  const expedido = pedido.statusExpedicao === "EXPEDIDO";
  const financeiro = pode("VENDAS", "FINANCEIRO");
  const itens =
    contexto === "orcamento"
      ? [
          { label: "Ver orçamento", icone: Eye, onClick: () => setVerId(pedido.id) },
          { label: "Baixar PDF", icone: FileDown, onClick: baixarPdf },
          pode("VENDAS") && !pedido.pedidoGeradoId && { label: "Gerar pedido", icone: Send, onClick: gerarPedido },
        ]
      : contexto === "expedicao"
        ? [
            { label: "Ver pedido", icone: Eye, onClick: () => setVerId(pedido.id) },
            { label: "Baixar PDF", icone: FileDown, onClick: baixarPdf },
            { label: expedido ? "Ver montagem e fotos" : "Montar pedido", icone: ListChecks, onClick: () => navigate(`/expedicao/${pedido.id}`) },
            { label: "Copiar link de acompanhamento", icone: Share2, onClick: copiarAcompanhamento },
            ativo && { label: pedido.codigoRastreio ? "Código de rastreio (Correios)" : "Associar rastreio dos Correios", icone: PackageSearch, onClick: () => comCompleto("rastreio") },
            pedido.checklist?.conferidos > 0 && !expedido && { label: "Desfazer montagem", icone: Undo2, onClick: desfazer },
            !expedido && pedido.retiradoEm && { label: "Dar baixa (já retirado)", icone: PackageCheck, cor: "font-semibold text-emerald-700 hover:bg-emerald-50", onClick: () => comCompleto("expedir") },
            !expedido && !pedido.retiradoEm && { label: "Expedir", icone: Truck, disabled: !pedido.checklist?.completo, onClick: () => comCompleto("expedir") },
            { label: "Alterar entrega / transportadora", icone: Truck, onClick: () => comCompleto("transportadora") },
            { label: "Nota fiscal", icone: FileText, onClick: () => comCompleto("nota") },
          ]
        : [
            { label: "Ver pedido", icone: Eye, onClick: () => setVerId(pedido.id) },
            { label: "Baixar PDF", icone: FileDown, onClick: baixarPdf },
            { label: "Copiar link de acompanhamento", icone: Share2, onClick: copiarAcompanhamento },
            contexto === "vendas" && ativo && !expedido && pode("VENDAS") && { label: "Editar pedido", icone: Pencil, onClick: editar },
            contexto === "vendas" && ativo && pedido.statusVendas === "AGUARDANDO" && financeiro && { label: "Liberar para expedição", icone: ClipboardCheck, cor: "font-semibold text-blue-700 hover:bg-blue-50", onClick: () => comCompleto("liberar") },
            contexto === "vendas" && ativo && pedido.statusFinanceiro === "AGUARDANDO_PAGAMENTO" && financeiro && {
              label: pedido.pendenciaStatus === "ABERTA" ? "Quitar pendência" : "Confirmar pagamento",
              icone: CheckCircle2,
              cor: "font-semibold text-emerald-700 hover:bg-emerald-50",
              onClick: () => comCompleto("pagar"),
            },
            contexto === "vendas" && ativo && pedido.statusFinanceiro === "AGUARDANDO_PAGAMENTO" && financeiro && aceitaLinkRede(pedido) && {
              label: pedido.pagamentoLink ? "Link de pagamento Rede" : "Gerar link na Rede",
              icone: Link2,
              cor: "font-semibold text-blue-700 hover:bg-blue-50",
              onClick: () => comCompleto("linkRede"),
            },
            contexto === "vendas" && ativo && pedido.statusFinanceiro === "AGUARDANDO_PAGAMENTO" && financeiro && { label: "Registrar recebimento", icone: HandCoins, onClick: () => comCompleto("recebimento") },
            contexto === "vendas" && ativo && financeiro && { label: "Controle de parcelas", icone: ListChecks, onClick: () => comCompleto("parcelas") },
            contexto === "vendas" && ativo && financeiro && pedido.formaPagamento === "BOLETO" && pedido.statusFinanceiro !== "PAGO" && { label: "Boletos (vencimentos)", icone: CalendarDays, onClick: () => comCompleto("boletos") },
            contexto === "vendas" && ativo && financeiro && { label: "Alterar forma de pagamento", icone: CreditCard, onClick: () => comCompleto("forma") },
            contexto === "vendas" && ativo && pedido.statusFinanceiro !== "PAGO" && statusPag?.maquininha?.habilitado && pode("VENDAS", "FINANCEIRO", "CHECKOUT") && {
              label: "Cobrar na maquininha",
              icone: Smartphone,
              cor: "font-semibold text-blue-700 hover:bg-blue-50",
              onClick: () => comCompleto("maquininha"),
            },
            contexto === "vendas" && ativo && !expedido && pedido.tipo === "PEDIDO" && pedido.metodoEnvio === "RETIRAR_LOCAL" && pode("VENDAS", "FINANCEIRO", "COMERCIAL") &&
              (pedido.retiradoEm
                ? { label: "Desfazer \"já retirado\"", icone: Undo2, onClick: () => marcarRetirado(false) }
                : { label: "Marcar como já retirado", icone: PackageCheck, cor: "font-semibold text-emerald-700 hover:bg-emerald-50", onClick: () => marcarRetirado(true) }),
            contexto === "vendas" && pedido.tipo === "PEDIDO" && pode("VENDAS") && (pedido.reservaEm
              ? { label: "Produto chegou (sair da reserva)", icone: PackageCheck, cor: "font-semibold text-emerald-700 hover:bg-emerald-50", onClick: () => alterarReserva(false) }
              : ativo && !expedido && { label: "Colocar em reserva (aguardando estoque)", icone: Clock, onClick: () => alterarReserva(true) }),
            contexto === "vendas" && ativo && { label: "Alterar entrega / transportadora", icone: Truck, onClick: () => comCompleto("transportadora") },
            contexto === "vendas" && ativo && pode("VENDAS", "FINANCEIRO", "COMERCIAL", "EXPEDICAO") && {
              label: pedido.codigoRastreio ? "Código de rastreio (Correios)" : "Associar rastreio dos Correios",
              icone: PackageSearch,
              onClick: () => comCompleto("rastreio"),
            },
            contexto === "vendas" && ativo && pode("VENDAS", "FINANCEIRO", "COMERCIAL") && { label: "Emitir nota fiscal (NF-e)", icone: FileText, cor: "font-semibold text-blue-700 hover:bg-blue-50", onClick: () => setDialogo({ nome: "emitirNfe", pedido }) },
            contexto === "vendas" && ativo && { label: "Nota fiscal", icone: FileText, onClick: () => comCompleto("nota") },
            contexto === "vendas" && ativo && pode("COMERCIAL", "FINANCEIRO", "VENDAS") && { label: "Custo pós-venda", icone: HandCoins, onClick: () => setDialogo({ nome: "custo", pedido }) },
            contexto === "vendas" && ativo && !expedido && pode("VENDAS") && { label: "Cancelar Pedido", icone: Ban, perigo: true, onClick: cancelar },
            contexto === "vendas" && admin && { label: "Excluir pedido", icone: Trash2, perigo: true, onClick: excluir },
          ];

  const props = { pedido: dialogo?.pedido, onFechar: () => setDialogo(null), onFeito: feito };
  return (
    <>
      <RowMenu itens={itens} />
      <PedidoDetalhes pedidoId={verId} onFechar={() => setVerId(null)} />
      {dialogo?.nome === "liberar" && <LiberarDialog {...props} modo="liberar" />}
      {dialogo?.nome === "pagar" && <LiberarDialog {...props} modo="pagar" bancoInicial={dialogo.banco} />}
      {dialogo?.nome === "linkRede" && (
        <LinkRedeDialog {...props} onConfirmarPagamento={(d) => setDialogo({ nome: "pagar", pedido: d, banco: "Rede parceiro Itau" })} />
      )}
      {dialogo?.nome === "maquininha" && <MaquininhaDialog {...props} />}
      {dialogo?.nome === "recebimento" && <RecebimentoDialog {...props} />}
      {dialogo?.nome === "parcelas" && <ParcelasDialog {...props} />}
      {dialogo?.nome === "forma" && <FormaPagamentoDialog {...props} />}
      {dialogo?.nome === "boletos" && <BoletosDialog {...props} />}
      {dialogo?.nome === "transportadora" && <TransportadoraDialog {...props} />}
      {dialogo?.nome === "nota" && <NotaFiscalDialog {...props} />}
      {dialogo?.nome === "rastreio" && <RastreioDialog {...props} />}
      {dialogo?.nome === "expedir" && <ExpedirDialog {...props} />}
      {dialogo?.nome === "editar" && <EditarPedidoDialog {...props} />}
      {dialogo?.nome === "emitirNfe" && <EmitirNotaDialog pedidoId={dialogo.pedido.id} onFechar={() => setDialogo(null)} onEmitida={() => onAtualizado?.()} />}
      {dialogo?.nome === "custo" && <NovoCustoDialog pedido={dialogo.pedido} onFechar={() => setDialogo(null)} onSalvo={() => setDialogo(null)} />}
    </>
  );
}
