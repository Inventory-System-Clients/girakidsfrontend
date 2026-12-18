import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Copy, Download, FileDown, Package, Plus, ShoppingCart, Sparkles, Trash2, Truck, Wallet } from "lucide-react";
import api, { mensagemErro } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import { useCart } from "../contexts/CartContext";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Popover,
  Select,
  Spinner,
  Textarea,
  cx,
  useToast,
} from "../components/ui";
import EnderecoCampos from "../components/EnderecoCampos";
import ClienteBusca from "../components/ClienteBusca";
import { ClienteSelecionado, HistoricoCliente, MontarComIA } from "../components/checkout/Assistente";
import { lerEscolhasGiraldo } from "../components/Giraldo";
import SeletorTransportadora from "../components/checkout/SeletorTransportadora";
import { buscarCep, hojeISO, lerNumero, moeda, moedaUnitaria, somenteDigitos } from "../utils/format";
import { avisarResultadoGiraldo, ouvirComandosGiraldo, publicarCheckout } from "../utils/giraldoPonte";
import { FORMAS_PAGAMENTO } from "../utils/status";
import { RECESSO, emRecesso } from "../utils/recesso";
import { linkWhatsapp, mensagemLicenciado, useWhatsappComercial } from "../components/Whatsapp";
import { gerarPdfPedido } from "../utils/pdf";

const TAXAS_CARTAO = { 1: 3.15, 2: 4.39, 3: 5.19, 4: 5.99, 5: 6.79, 6: 7.59, 7: 8.39, 8: 9.19, 9: 9.99, 10: 10.79, 11: 11.59, 12: 12.39 };

const dadosDoUsuario = (u) => ({
  nome: u?.nome || "",
  email: u?.email || "",
  telefone: u?.telefone || "",
  documento: u?.documento || "",
  documentoTipo: u?.documentoTipo || "CPF",
  cep: u?.cep || "",
  rua: u?.rua || "",
  numero: u?.numero || "",
  complemento: u?.complemento || "",
  bairro: u?.bairro || "",
  cidade: u?.cidade || "",
  estado: u?.estado || "",
});

// Itens de um pedido/orçamento no formato do carrinho. manterPreco: reabertura
// (preço combinado e liberação sem estoque continuam).
// eslint-disable-next-line react-refresh/only-export-components
export const itensDoPedido = async (pedido, { manterPreco = false } = {}) => {
  const { data: produtos } = await api.get("/produtos/busca", { params: { limite: 200, busca: "" } }).catch(() => ({ data: [] }));
  const porId = new Map(produtos.map((p) => [p.id, p]));
  return pedido.itens
    .filter((i) => i.produtoId)
    .map((i) => {
      const produto = porId.get(i.produtoId) || {
        id: i.produtoId,
        nome: i.nome,
        sku: i.sku,
        categoria: i.categoria,
        imagemUrl: i.imagemUrl,
        unidadesPacote: i.unidadesPacote,
        precoVenda: i.precoUnitario,
      };
      const precoCombinado = manterPreco && Number(i.precoUnitario) !== Number(produto.precoVenda);
      return {
        produto,
        quantidade: i.quantidade,
        precoUnitario: precoCombinado ? String(i.precoUnitario).replace(".", ",") : null,
        ...(manterPreco && i.liberadoSemEstoque ? { liberado: true } : {}),
      };
    });
};

const valorCampo = (v) => (Number(v) > 0 ? String(Number(v)).replace(".", ",") : "");

// Braspress (admin): uma linha por tamanho de caixa; vazio = calculado.
const LINHA_CAIXA_VAZIA = { volumes: "", altura: "", largura: "", comprimento: "" };
const braspressVazio = (calculadas) => ({ pesoKg: "", caixas: (calculadas?.length ? calculadas : [null]).map(() => ({ ...LINHA_CAIXA_VAZIA })) });

// Tudo que o checkout precisa para reabrir o pedido como ele estava.
// eslint-disable-next-line react-refresh/only-export-components
export const dadosReabertura = (p) => {
  const cliente = {
    nome: p.clienteNome || "",
    email: p.clienteEmail || "",
    telefone: p.clienteTelefone || "",
    documento: p.documento || "",
    documentoTipo: p.documentoTipo || "CPF",
    cep: p.cep || "",
    rua: p.rua || "",
    numero: p.numeroEndereco || "",
    complemento: p.complemento || "",
    bairro: p.bairro || "",
    cidade: p.cidade || "",
    estado: p.estado || "",
  };
  return {
    pedidoId: p.id,
    numeroFormatado: p.numeroFormatado,
    clienteId: p.clienteId || null,
    clienteUsuario: p.clienteId ? { id: p.clienteId, ...cliente, nome: cliente.nome } : null,
    cliente,
    metodoEnvio: p.metodoEnvio || "",
    formaPagamento: p.formaPagamento || "",
    parcelasCartao: p.parcelasCartao || 1,
    composicaoPagamento: (p.composicaoPagamento || []).map((l) => ({ ...l, valor: valorCampo(l.valor) })),
    boletoConfig: p.boletoConfig || null,
    usarCredito: Number(p.creditoUsado) > 0,
    desconto: valorCampo(p.desconto),
    freteAdicional: valorCampo(p.freteAdicional),
    observacoes: p.observacoes || "",
    transportadora: p.transportadoraId ? { id: p.transportadoraId, nome: p.transportadoraNome } : null,
    transportadoraObs: p.transportadoraObs || "",
    cotacao: { numero: p.transportadoraCotacao || "", com: p.transportadoraCotacaoCom || "" },
  };
};

function CarregarPedido({ onCarregado }) {
  const { carregar } = useCart();
  const toast = useToast();
  const [codigo, setCodigo] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [resultados, setResultados] = useState(null);
  const termo = codigo.trim();
  const porNome = termo.length >= 2 && !/^\d+$/.test(termo);

  // Nome do cliente: lista os pedidos dele para escolher.
  useEffect(() => {
    if (!porNome) return undefined;
    let ativo = true;
    const t = setTimeout(() => {
      api
        .get("/pedidos/carregar", { params: { busca: termo } })
        .then(({ data }) => ativo && setResultados(data))
        .catch(() => ativo && setResultados([]));
    }, 300);
    return () => {
      ativo = false;
      clearTimeout(t);
    };
  }, [termo, porNome]);

  const buscar = async (id) => {
    if (!id && (!termo || porNome)) return false;
    setCarregando(true);
    try {
      const { data: pedido } = await api.get(id ? `/pedidos/${id}` : `/pedidos/codigo/${termo}`);
      if (!pedido.itens.length) throw new Error("Este pedido não possui itens.");
      const disponiveis = await itensDoPedido(pedido);
      if (!disponiveis.length) throw new Error("Nenhum item deste pedido está disponível no momento.");
      carregar(disponiveis);
      onCarregado?.(pedido);
      toast({
        titulo: disponiveis.length < pedido.itens.length ? "Pedido parcialmente carregado" : "Pedido carregado com sucesso",
        descricao: `${disponiveis.length} item(ns) do ${pedido.tipo === "ORCAMENTO" ? "orçamento" : "pedido"} ${pedido.numeroFormatado}.`,
      });
      return true;
    } catch (error) {
      toast({ titulo: "Erro ao carregar pedido", descricao: mensagemErro(error), tipo: "erro" });
      return false;
    } finally {
      setCarregando(false);
    }
  };

  return (
    <Popover
      alinhamento="end"
      gatilho={
        <Button variant="outline" size="sm">
          <Download className="h-4 w-4" /> Carregar Pedido
        </Button>
      }
    >
      {(fechar) => (
        <div className="w-80 p-2">
          <p className="mb-2 text-sm text-muted-foreground">Digite o código ou o nome do cliente de um pedido anterior para replicar os itens no carrinho.</p>
          <div className="flex gap-2">
            <Input autoFocus value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Ex.: 63037, 0065 ou Maria" onKeyDown={(e) => e.key === "Enter" && buscar().then((ok) => ok && fechar())} />
            <Button loading={carregando} disabled={porNome} onClick={() => buscar().then((ok) => ok && fechar())}>
              Carregar
            </Button>
          </div>
          {porNome && (
            <div className="mt-2 max-h-72 overflow-y-auto rounded-md border border-border">
              {resultados == null ? (
                <p className="p-3 text-center text-xs text-muted-foreground">Buscando...</p>
              ) : !resultados.length ? (
                <p className="p-3 text-center text-xs text-muted-foreground">Nenhum pedido encontrado para esse nome.</p>
              ) : (
                resultados.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    disabled={carregando}
                    className="block w-full border-b border-border px-3 py-2 text-left text-sm last:border-0 hover:bg-muted disabled:opacity-50"
                    onClick={() => buscar(r.id).then((ok) => ok && fechar())}
                  >
                    <span className="flex justify-between gap-2">
                      <span className="font-semibold">
                        {r.tipo === "ORCAMENTO" ? "Orçamento" : "Pedido"} {r.numeroFormatado}
                      </span>
                      <span className="font-medium">{moeda(r.total)}</span>
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {r.clienteNome || "Sem cliente"} · {new Date(r.createdAt).toLocaleDateString("pt-BR")} · {r.quantidadeItens} item(ns){r.statusVendas === "CANCELADO" ? " · cancelado" : ""}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </Popover>
  );
}

// Boletos: data do primeiro e quantidade; os seguintes vencem de 30 em 30
// dias contando do primeiro. Divide o valor em partes iguais (o último acerta
// os centavos), igual ao servidor.
const somarDias = (iso, dias) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};
export const boletoPadrao = () => ({ primeiroVencimento: somarDias(hojeISO(), 30), quantidade: 1 });
export const montarBoletos = (valor, config) => {
  const qtd = Math.max(1, Number(config?.quantidade) || 1);
  if (!config?.primeiroVencimento) return [];
  const base = Math.floor((valor / qtd) * 100) / 100;
  return Array.from({ length: qtd }, (_, i) => ({
    valor: i === qtd - 1 ? Math.round((valor - base * (qtd - 1)) * 100) / 100 : base,
    vencimento: somarDias(config.primeiroVencimento, 30 * i),
  }));
};
export function EditorBoletos({ config, onChange, valor }) {
  const boletos = montarBoletos(valor, config);
  return (
    <div className="space-y-3 rounded-lg border border-border bg-slate-50 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Vencimento do 1º boleto">
          <Input type="date" value={config.primeiroVencimento} onChange={(e) => onChange({ ...config, primeiroVencimento: e.target.value })} />
        </Field>
        <Field label="Quantidade de boletos" dica="De 30 em 30 dias a partir do primeiro">
          <Select value={config.quantidade} onChange={(e) => onChange({ ...config, quantidade: Number(e.target.value) })}>
            {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "boleto" : "boletos"}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {boletos.length > 0 && valor > 0 && (
        <div className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {boletos.map((b, i) => (
            <div key={i} className="flex justify-between border-b border-border py-1">
              <span className="text-muted-foreground">
                {i + 1}º · vence {new Date(`${b.vencimento}T12:00:00`).toLocaleDateString("pt-BR")}
              </span>
              <span className="font-medium">{moeda(b.valor)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Mescla: a parte no cartão (maquininha, link, crédito) ganha a mesma taxa
// que o pedido inteiro teria nessa forma e parcelas; as outras formas, a taxa
// delas (PIX, boleto... sem taxa). Igual ao cálculo do servidor.
const CARTOES = ["CREDITO_ONLINE", "CREDITO_LINK", "LINK_PAGAMENTO", "MAQUININHA"];
const ehCartao = (metodo, opcoes) => CARTOES.includes(metodo) || Boolean(opcoes?.formas?.find((f) => f.codigo === metodo)?.cartao);
export const calcularMescla = (linhas, opcoes) =>
  linhas.map((l) => {
    const valor = lerNumero(l.valor);
    const cartao = ehCartao(l.metodo, opcoes);
    const parcelas = cartao ? Number(l.parcelas) || 1 : null;
    const percentual = cartao ? Number((opcoes?.taxasCartao || TAXAS_CARTAO)[parcelas] || 0) : Number(opcoes?.formas?.find((f) => f.codigo === l.metodo)?.taxa || 0);
    const taxa = Math.round(valor * percentual) / 100;
    return { ...l, valor, parcelas, cartao, percentual, taxa, valorCobrado: Math.round((valor + taxa) * 100) / 100 };
  });
// O que vai para o servidor (parcelas sempre informadas nas linhas de cartão).
export const mesclaParaEnvio = (linhas, opcoes) =>
  calcularMescla(linhas, opcoes).map(({ metodo, valor, vencimento, parcelas }) => ({ metodo, valor, vencimento, parcelas }));

// Mescla de pagamentos: divide o valor (sem taxas) entre formas com
// vencimentos próprios; a parte no cartão mostra a taxa e quanto será cobrado.
export function EditorMescla({ linhas, onChange, total, formas, opcoes }) {
  const calculadas = calcularMescla(linhas, opcoes);
  const soma = calculadas.reduce((s, l) => s + l.valor, 0);
  const taxas = calculadas.reduce((s, l) => s + l.taxa, 0);
  const tabela = opcoes?.taxasCartao || TAXAS_CARTAO;
  const alterar = (i, campos) => onChange(linhas.map((x, j) => (j === i ? { ...x, ...campos } : x)));
  return (
    <div className="space-y-2 rounded-lg border border-border bg-slate-50 p-3">
      {linhas.map((l, i) => (
        <div key={i} className="space-y-1">
        <div className="grid grid-cols-[1fr_7rem_9rem_auto] gap-2">
          <Select value={l.metodo} onChange={(e) => alterar(i, { metodo: e.target.value, parcelas: ehCartao(e.target.value, opcoes) ? l.parcelas || 1 : null })}>
            {formas.filter((f) => f !== "MESCLA").map((f) => (
              <option key={f} value={f}>
                {FORMAS_PAGAMENTO[f]?.label || f}
              </option>
            ))}
          </Select>
          <Input placeholder="0,00" value={l.valor} onChange={(e) => onChange(linhas.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} />
          <Input type="date" value={l.vencimento} onChange={(e) => onChange(linhas.map((x, j) => (j === i ? { ...x, vencimento: e.target.value } : x)))} />
          <Button variant="ghost" size="icon" onClick={() => onChange(linhas.filter((_, j) => j !== i))} aria-label="Remover">
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
        {calculadas[i].cartao && (
          <div className="flex flex-wrap items-center gap-2 pl-1 text-xs text-muted-foreground">
            <Select className="h-8 w-40 text-xs" value={calculadas[i].parcelas} onChange={(e) => alterar(i, { parcelas: Number(e.target.value) })}>
              {Object.keys(tabela).map((n) => (
                <option key={n} value={n}>
                  {n === "1" ? "À vista" : `${n}x`} (+{String(tabela[n]).replace(".", ",")}%)
                </option>
              ))}
            </Select>
            {calculadas[i].valor > 0 && (
              <span>
                + taxa {moeda(calculadas[i].taxa)} → cobrar <b className="text-foreground">{moeda(calculadas[i].valorCobrado)}</b> nessa forma
              </span>
            )}
          </div>
        )}
        </div>
      ))}
      <div className="flex items-center justify-between text-sm">
        <Button variant="outline" size="sm" onClick={() => onChange([...linhas, { metodo: "PIX_PRESENCIAL", valor: "", vencimento: hojeISO() }])}>
          <Plus className="h-4 w-4" /> Adicionar forma
        </Button>
        <span className={cx("text-right", Math.abs(soma - total) > 0.01 ? "text-amber-700" : "text-emerald-700")}>
          Informado {moeda(soma)} de {moeda(total)}
          {taxas > 0 && <span className="block text-xs text-muted-foreground">+ {moeda(taxas)} de taxa do cartão = {moeda(soma + taxas)}</span>}
        </span>
      </div>
    </div>
  );
}

// Aviso de pedido reaberto, com opção de desistir (o pedido fica como estava).
function AvisoReabertura({ reabertura, onDesistir }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
      <div>
        <p className="font-semibold text-amber-900">Reabrindo pedido {reabertura.numeroFormatado}</p>
        <p className="text-sm text-amber-800">Altere cliente, produtos, entrega e pagamento. Ao finalizar, o mesmo pedido é atualizado (mantém o número).</p>
      </div>
      <Button variant="outline" size="sm" onClick={onDesistir}>
        Desistir da reabertura
      </Button>
    </div>
  );
}

export default function Checkout({ modo = "pedido" }) {
  const orcamento = modo === "orcamento";
  const { usuario, interno, showroom, tiraPedido, atualizarUsuario } = useAuth();
  const { itens, definirQuantidade, definirPreco, limpar, subtotal, reabertura, encerrarReabertura } = useCart();
  const whatsappComercial = useWhatsappComercial();
  const navigate = useNavigate();
  const toast = useToast();
  // Pedido amarelo reaberto pela equipe: a tela abre como ele estava e
  // finalizar atualiza o mesmo pedido.
  const reab = !orcamento && tiraPedido ? reabertura : null;

  // Equipe: cliente escolhido fica guardado na aba enquanto monta o carrinho
  // pelo catálogo (sessionStorage).
  const chaveCliente = `girakids_checkout_cliente_${modo}`;
  const [clienteSelecionado, setClienteSelecionado] = useState(() => {
    if (!tiraPedido) return null;
    if (reab) return reab.clienteUsuario || null;
    try {
      return JSON.parse(sessionStorage.getItem(chaveCliente) || "null");
    } catch {
      return null;
    }
  });
  const [cliente, setCliente] = useState(() => (reab ? reab.cliente : tiraPedido ? dadosDoUsuario(clienteSelecionado || {}) : dadosDoUsuario(usuario)));
  const [clienteId, setClienteId] = useState(() => (reab ? reab.clienteId : clienteSelecionado?.id || null));
  const [mostrarIA, setMostrarIA] = useState(false);
  const [transportadora, setTransportadora] = useState(() => reab?.transportadora || null);
  const [transportadoraObs, setTransportadoraObs] = useState(() => reab?.transportadoraObs || "");
  const [cotacao, setCotacao] = useState(() => reab?.cotacao || { numero: "", com: "" });

  const escolherCliente = (u) => {
    setClienteSelecionado(u);
    setClienteId(u?.id || null);
    setCliente(dadosDoUsuario(u || {}));
    try {
      if (u) sessionStorage.setItem(chaveCliente, JSON.stringify(u));
      else sessionStorage.removeItem(chaveCliente);
    } catch {
      // sem armazenamento: vale só nesta tela
    }
  };
  const desistirReabertura = () => {
    limpar();
    encerrarReabertura();
    escolherCliente(null);
    toast({ titulo: "Reabertura cancelada", descricao: "O pedido continua como estava." });
  };
  const [observacoes, setObservacoes] = useState(() => reab?.observacoes || "");
  const [desconto, setDesconto] = useState(() => reab?.desconto || "");
  const [freteAdicional, setFreteAdicional] = useState(() => reab?.freteAdicional || "");
  // Cliente que veio do Giraldo já chega com entrega/pagamento escolhidos.
  const escolhasGiraldo = interno ? {} : lerEscolhasGiraldo();
  const [metodoEnvio, setMetodoEnvio] = useState(reab?.metodoEnvio || escolhasGiraldo.metodoEnvio || "");
  const [frete, setFrete] = useState(null);
  // Admin: volumes/peso usados na cotação da Braspress (vazio = calculado pelo sistema).
  const admin = usuario?.role === "ADMIN";
  const [braspressAjuste, setBraspressAjuste] = useState(null);
  const [editandoBraspress, setEditandoBraspress] = useState(braspressVazio());
  const [cotando, setCotando] = useState(false);
  const [opcoes, setOpcoes] = useState(null);
  const [formaEscolhida, setForma] = useState(reab?.formaPagamento || (interno ? "A_DEFINIR" : escolhasGiraldo.formaPagamento || ""));
  // Carrinho de itens licenciados: a única forma é combinar com o comercial
  // (pagamento por fora); carrinho comum não usa essa forma.
  const carrinhoLicenciado = itens.some((i) => i.produto.licenciado);
  const forma = carrinhoLicenciado ? "LICENCIADO" : formaEscolhida === "LICENCIADO" ? "" : formaEscolhida;
  const [parcelas, setParcelas] = useState(reab?.parcelasCartao || 1);
  const [mescla, setMescla] = useState(reab?.composicaoPagamento || []);
  const [boleto, setBoleto] = useState(() => reab?.boletoConfig || boletoPadrao());
  const [usarCredito, setUsarCredito] = useState(Boolean(reab?.usarCredito));
  const [enviando, setEnviando] = useState(false);
  // Banco/maquininha recusou a cobrança: o pedido não foi salvo e a tela
  // pergunta se tenta de novo ou troca a forma de pagamento.
  const [falhaPagamento, setFalhaPagamento] = useState(null);
  const [orcamentoGerado, setOrcamentoGerado] = useState(null);

  useEffect(() => {
    api.get("/checkout/opcoes").then(({ data }) => setOpcoes(data)).catch(() => setOpcoes({ formas: [] }));
  }, []);

  const itensApi = useMemo(() => itens.map((i) => ({ produtoId: i.produto.id, quantidade: i.quantidade })), [itens]);
  const chaveItens = JSON.stringify(itensApi);

  // Cotação de frete só com CEP completo (como a loja original).
  useEffect(() => {
    if (!itens.length) return undefined;
    const cep = somenteDigitos(cliente.cep);
    const t = setTimeout(async () => {
      setCotando(true);
      try {
        const { data } = await api.post("/checkout/frete", { cep, uf: cliente.estado, itens: itensApi, documento: cliente.documento, braspressAjuste: admin ? braspressAjuste : null });
        setFrete(data);
      } catch {
        setFrete(null);
      } finally {
        setCotando(false);
      }
    }, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cliente.cep, cliente.estado, cliente.documento, chaveItens, JSON.stringify(braspressAjuste)]);

  const opcaoEnvio = frete?.opcoes?.find((o) => o.metodo === metodoEnvio);
  // Sem ajuste manual, o quadro abre com uma linha por tamanho calculado.
  const qtdCalculadas = opcaoEnvio?.calculadas?.length || 0;
  useEffect(() => {
    if (!braspressAjuste) setEditandoBraspress(braspressVazio(opcaoEnvio?.calculadas));
  }, [qtdCalculadas]);
  const valorFrete = opcaoEnvio?.disponivel ? Number(opcaoEnvio.valor || 0) : 0;
  const descontoNum = interno ? Math.min(subtotal, lerNumero(desconto)) : 0;
  const adicionalNum = interno ? lerNumero(freteAdicional) : 0;
  const creditoDisponivel = Number(usuario?.credito || 0);
  const creditoUsado = usarCredito ? Math.min(creditoDisponivel, subtotal - descontoNum) : 0;
  const base = Math.max(0, subtotal - descontoNum - creditoUsado) + valorFrete + adicionalNum;
  const config = opcoes?.formas?.find((f) => f.codigo === forma);
  // Maquininha integrada (SumUp, Stone ou Point): a equipe escolhe qual e o
  // pedido vai direto para a tela dela ao finalizar.
  const maquininhaIntegrada = tiraPedido && !orcamento && forma === "MAQUININHA" && opcoes?.pagamentosOnline?.maquininha?.habilitado;
  const [maquininhas, setMaquininhas] = useState(null);
  const [maquininhaId, setMaquininhaId] = useState("");
  useEffect(() => {
    if (!maquininhaIntegrada || maquininhas) return;
    api
      .get("/pagamentos/maquininhas")
      .then(({ data }) => {
        setMaquininhas(data);
        if (data.length === 1) setMaquininhaId(data[0].id);
      })
      .catch(() => setMaquininhas([]));
  }, [maquininhaIntegrada, maquininhas]);
  const percentual = config?.cartao ? (opcoes?.taxasCartao || TAXAS_CARTAO)[parcelas] || 0 : config?.taxa || 0;
  // Mescla: só a parte no cartão paga taxa (a de cada linha).
  const taxas = forma === "MESCLA" ? calcularMescla(mescla, opcoes).reduce((s, l) => s + l.taxa, 0) : Math.round(base * percentual) / 100;
  const total = base + taxas;

  // pedidoPeloGiraldo: o resultado volta para a conversa do Giraldo.
  const enviar = async (pedidoPeloGiraldo = false) => {
    const recusar = (titulo, descricao) => {
      toast({ titulo, descricao, tipo: "aviso" });
      if (pedidoPeloGiraldo) avisarResultadoGiraldo({ ok: false, motivo: [titulo, descricao].filter(Boolean).join(" — ") });
    };
    if (!itens.length) return recusar("O carrinho está vazio");
    // Entrega escolhida ficou indisponível (ex.: carrinho passou de 30 kg nos Correios).
    if (opcaoEnvio && !opcaoEnvio.disponivel) return recusar(`${opcaoEnvio.nome} indisponível`, opcaoEnvio.motivo || "Escolha outra opção de entrega.");
    if (!orcamento && !metodoEnvio) return recusar("Selecione uma opção de entrega");
    if (!orcamento && !forma) return recusar("Selecione a forma de pagamento");
    if (!cliente.nome) return recusar("Campos obrigatórios", tiraPedido ? "Escolha o cliente ou preencha os dados dele." : "Preencha os seus dados.");
    // Maquininha: garante a lista carregada e escolhe sozinha se só houver uma.
    let maquininhaEscolhida = maquininhaId;
    if (maquininhaIntegrada && !maquininhaEscolhida) {
      let lista = maquininhas;
      if (!lista) {
        lista = await api.get("/pagamentos/maquininhas").then(({ data }) => data).catch(() => []);
        setMaquininhas(lista);
      }
      if (lista.length === 1) {
        maquininhaEscolhida = lista[0].id;
        setMaquininhaId(maquininhaEscolhida);
      } else if (lista.length > 1) {
        return recusar("Escolha a maquininha", "O pedido vai para a tela dela ao finalizar.");
      }
    }
    setEnviando(true);
    try {
      const corpo = {
        clienteId,
        cliente,
        itens: itens.map((i) => ({ produtoId: i.produto.id, quantidade: i.quantidade, precoUnitario: i.precoUnitario, liberadoSemEstoque: Boolean(i.liberado) })),
        metodoEnvio: metodoEnvio || null,
        braspressAjuste: admin && metodoEnvio === "BRASPRESS" ? braspressAjuste : null,
        desconto: descontoNum,
        freteAdicional: adicionalNum,
        formaPagamento: forma || "A_DEFINIR",
        parcelasCartao: config?.cartao ? parcelas : null,
        composicaoPagamento: forma === "MESCLA" ? mesclaParaEnvio(mescla, opcoes) : null,
        boleto: forma === "BOLETO" ? boleto : null,
        usarCredito,
        transportadora:
          metodoEnvio === "TRANSPORTADORA" && transportadora
            ? { id: transportadora.id, nome: transportadora.nome, telefone: transportadora.whatsapp || transportadora.telefone, cidade: transportadora.cidadeBase, observacao: transportadora.observacao }
            : null,
        transportadoraObs: metodoEnvio === "TRANSPORTADORA" ? transportadoraObs : null,
        transportadoraCotacao: metodoEnvio === "TRANSPORTADORA" ? cotacao.numero : null,
        transportadoraCotacaoCom: metodoEnvio === "TRANSPORTADORA" ? cotacao.com : null,
        observacoes,
        maquininhaId: maquininhaIntegrada ? maquininhaEscolhida || null : null,
      };
      // Cliente novo: a conta é criada com os dados do pedido (senha padrão).
      const avisarCadastro = (data) => {
        const c = data.clienteCadastro;
        if (!c?.criado) return;
        toast({
          titulo: "Cliente cadastrado ✅",
          descricao: c.emailGerado
            ? "Os dados ficaram salvos para os próximos pedidos (sem e-mail informado, o cliente não entra no site)."
            : !c.senhaPadrao
              ? "Os dados ficaram salvos para os próximos pedidos."
              : `Login: ${c.email} · senha provisória: ${c.senhaPadrao} (o cliente troca no primeiro acesso). Anote: ela não aparece de novo.`,
          duracao: c.senhaPadrao ? 30000 : 4500,
        });
      };
      if (orcamento) {
        const { data } = await api.post("/orcamentos", corpo);
        avisarCadastro(data);
        setOrcamentoGerado(data);
        await gerarPdfPedido(data).catch(() => toast({ titulo: "Orçamento salvo sem PDF", tipo: "aviso" }));
        limpar();
        escolherCliente(null);
      } else {
        const { data } = reab ? await api.put(`/pedidos/${reab.pedidoId}/reabrir`, corpo) : await api.post("/pedidos", corpo);
        if (tiraPedido) avisarCadastro(data);
        if (reab) {
          encerrarReabertura();
          toast({ titulo: `Pedido ${data.numeroFormatado} atualizado`, descricao: "As alterações substituíram o pedido reaberto." });
        }
        // A cobrança já foi para a maquininha junto com o pedido.
        if (maquininhaIntegrada && maquininhaEscolhida) {
          toast({ titulo: "Cobrança enviada para a maquininha", descricao: "Peça para o cliente pagar nela; o pedido é confirmado sozinho." });
        }
        limpar();
        if (tiraPedido) escolherCliente(null);
        if (usarCredito) api.get("/auth/perfil").then(({ data: u }) => atualizarUsuario(u)).catch(() => {});
        if (pedidoPeloGiraldo) avisarResultadoGiraldo({ ok: true, pedido: { id: data.id, numero: data.numeroFormatado, total: data.total, formaPagamento: data.formaPagamento } });
        // Licenciados: o pagamento é com o comercial, já abre o WhatsApp com os dados.
        if (data.formaPagamento === "LICENCIADO" && !interno) {
          window.open(linkWhatsapp(whatsappComercial, mensagemLicenciado(data)), "_blank", "noopener");
        }
        navigate(`/pagamento/${data.id}`);
      }
    } catch (error) {
      if (!orcamento && error.response?.status === 402) setFalhaPagamento(mensagemErro(error));
      else toast({ titulo: orcamento ? "Erro ao criar orçamento" : "Erro ao finalizar pedido", descricao: mensagemErro(error), tipo: "erro" });
      if (pedidoPeloGiraldo) avisarResultadoGiraldo({ ok: false, motivo: mensagemErro(error) });
    } finally {
      setEnviando(false);
    }
  };

  // --- Giraldo: o assistente vê o carrinho e preenche a tela ao vivo ---
  const enviarRef = useRef(null);
  useEffect(() => {
    enviarRef.current = enviar;
  });
  const CAMPOS_OBRIGATORIOS = { nome: "nome", telefone: "telefone", documento: "CPF/CNPJ", cep: "CEP", rua: "rua", numero: "número", cidade: "cidade", estado: "estado" };
  const faltando = Object.entries(CAMPOS_OBRIGATORIOS)
    .filter(([campo]) => !String(cliente[campo] || "").trim())
    .map(([, rotulo]) => rotulo);
  useEffect(() => {
    if (orcamento) return;
    publicarCheckout({
      metodoEnvio: metodoEnvio || null,
      formaPagamento: forma || null,
      parcelas: config?.cartao ? parcelas : null,
      cep: somenteDigitos(cliente.cep) || null,
      opcoesEntrega: (frete?.opcoes || []).map((o) => ({ metodo: o.metodo, disponivel: o.disponivel, valor: o.valor, prazoDias: o.prazoDias })),
      formasDisponiveis: (opcoes?.formas || []).filter((f) => f.disponivel !== false).map((f) => ({ codigo: f.codigo, nome: f.nome, somenteEnvios: f.somenteEnvios || null })),
      subtotal,
      frete: valorFrete,
      total,
      dadosFaltando: [
        ...faltando,
        ...(maquininhaIntegrada && maquininhas?.length > 1 && !maquininhaId ? ["escolher a maquininha na tela"] : []),
      ],
      equipe: tiraPedido,
      clienteEscolhido: tiraPedido ? Boolean(clienteId) : true,
      observacoes,
    });
  });
  useEffect(() => {
    if (orcamento) return undefined;
    return ouvirComandosGiraldo(async (c) => {
      if (c.tipo === "cliente" && c.cliente && tiraPedido) escolherCliente(c.cliente);
      else if (c.tipo === "entrega") setMetodoEnvio(c.metodoEnvio);
      else if (c.tipo === "pagamento") setForma(c.formaPagamento);
      else if (c.tipo === "parcelas") setParcelas(Math.min(12, Math.max(1, Number(c.parcelas) || 1)));
      else if (c.tipo === "observacao") setObservacoes(String(c.texto || "").slice(0, 500));
      else if (c.tipo === "dados") setCliente((atual) => ({ ...atual, [c.campo]: c.valor }));
      else if (c.tipo === "cep") {
        const cep = somenteDigitos(c.cep);
        setCliente((atual) => ({ ...atual, cep }));
        const endereco = await buscarCep(cep);
        if (endereco) setCliente((atual) => ({ ...atual, cep, rua: endereco.rua || atual.rua, bairro: endereco.bairro || atual.bairro, cidade: endereco.cidade || atual.cidade, estado: endereco.estado || atual.estado }));
      } else if (c.tipo === "finalizar") {
        // Dá tempo das escolhas acima entrarem na tela antes de finalizar.
        setTimeout(() => enviarRef.current?.(true), 400);
      }
    });
  }, [orcamento]);

  if (orcamentoGerado) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <Card className="p-8 text-center">
          <FileDown className="mx-auto h-12 w-12 text-primary" />
          <h1 className="mt-3 text-2xl font-bold">Orçamento gerado</h1>
          <p className="mt-1 text-sm text-muted-foreground">Use o código abaixo para reenviar o PDF ao cliente ou carregar esse orçamento novamente.</p>
          <p className="mt-6 text-sm text-muted-foreground">Código do orçamento</p>
          <p className="text-4xl font-bold tracking-widest text-primary">{orcamentoGerado.numeroFormatado}</p>
          {orcamentoGerado.clienteCadastro?.criado && !orcamentoGerado.clienteCadastro.emailGerado && (
            <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
              Cliente cadastrado — login <strong>{orcamentoGerado.clienteCadastro.email}</strong>, senha provisória <strong>{orcamentoGerado.clienteCadastro.senhaPadrao}</strong> (trocada no primeiro acesso; anote, ela não aparece de novo).
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button variant="outline" onClick={() => navigator.clipboard.writeText(orcamentoGerado.numeroFormatado).then(() => toast({ titulo: "Código copiado" }))}>
              <Copy className="h-4 w-4" /> Copiar código
            </Button>
            <Button variant="outline" onClick={() => gerarPdfPedido(orcamentoGerado)}>
              <FileDown className="h-4 w-4" /> Baixar PDF novamente
            </Button>
            <Button variant="outline" onClick={() => navigate("/historico-pedidos?aba=ORCAMENTOS")}>
              Ver no histórico
            </Button>
            <Button onClick={() => setOrcamentoGerado(null)}>Novo orçamento</Button>
          </div>
        </Card>
      </div>
    );
  }

  // Equipe com carrinho vazio: começa pelo cliente (copiar último pedido,
  // itens frequentes ou IA a partir da mensagem dele).
  if (!itens.length && interno) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <PageHeader titulo={orcamento ? "Geração de Orçamentos" : "Checkout"} subtitulo="Comece pelo cliente: copie o último pedido dele, adicione o que ele costuma comprar ou cole a mensagem para a IA montar.">
          <CarregarPedido />
        </PageHeader>
        {reab && <AvisoReabertura reabertura={reab} onDesistir={desistirReabertura} />}
        <Card className="space-y-5 p-5">
          <div>
            <p className="mb-2 text-sm font-semibold">1. Cliente</p>
            {clienteSelecionado ? (
              <ClienteSelecionado cliente={clienteSelecionado} onTrocar={() => escolherCliente(null)} onAtualizar={escolherCliente} />
            ) : (
              <ClienteBusca autoFocus onEscolher={escolherCliente} />
            )}
          </div>
          {clienteSelecionado && (
            <div>
              <p className="mb-2 text-sm font-semibold">2. Itens</p>
              <HistoricoCliente clienteId={clienteSelecionado.id} />
            </div>
          )}
          <MontarComIA />
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Link to="/">
              <Button variant="outline">
                <ShoppingCart className="h-4 w-4" /> Escolher no catálogo
              </Button>
            </Link>
            {!clienteSelecionado && <span className="self-center text-xs text-muted-foreground">Também dá para montar sem cliente e preencher os dados depois.</span>}
          </div>
        </Card>
      </div>
    );
  }

  if (!itens.length) {
    return (
      <div className="container-app py-8">
        <PageHeader titulo={orcamento ? "Geração de Orçamentos" : "Checkout"} subtitulo={orcamento ? "Monte pedidos administrativos, gere o PDF e salve o código para reaproveitar no checkout." : "Revise seu pedido e finalize a compra"}>
          {!showroom && <CarregarPedido />}
        </PageHeader>
        <Card>
          <EmptyState
            icon={ShoppingCart}
            titulo="Carrinho vazio"
            descricao={orcamento ? "Monte o orçamento pelo catálogo ou carregue um pedido existente para testar outro cenário." : "Seu carrinho está vazio. Adicione produtos para continuar ou carregue um pedido anterior."}
          >
            <Link to="/">
              <Button className="mt-3">Voltar ao catálogo</Button>
            </Link>
          </EmptyState>
        </Card>
      </div>
    );
  }

  const formasVisiveis = (opcoes?.formas || []).filter((f) => (carrinhoLicenciado ? f.codigo === "LICENCIADO" : f.codigo !== "LICENCIADO" && (f.codigo !== "MESCLA" || tiraPedido)));

  return (
    <div className="container-app py-8">
      <Dialog
        aberto={Boolean(falhaPagamento)}
        onFechar={() => setFalhaPagamento(null)}
        titulo="O pagamento não deu certo"
        descricao="O pedido ainda não foi salvo e o carrinho continua igual."
        tamanho="sm"
        rodape={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setFalhaPagamento(null);
                document.getElementById("forma-pagamento")?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
            >
              Alterar forma de pagamento
            </Button>
            <Button
              loading={enviando}
              onClick={() => {
                setFalhaPagamento(null);
                enviar();
              }}
            >
              Tentar novamente
            </Button>
          </>
        }
      >
        <p className="text-sm">
          Não foi possível gerar a cobrança{config?.nome ? ` em ${config.nome}` : ""}. Deseja tentar novamente ou escolher outra forma de pagamento?
        </p>
        <p className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-700">{falhaPagamento}</p>
      </Dialog>

      <PageHeader titulo={orcamento ? "Geração de Orçamentos" : "Checkout"} subtitulo={orcamento ? "Monte pedidos administrativos, gere o PDF e salve o código para reaproveitar no checkout." : "Revise seu pedido e finalize a compra"} />
      {reab && <AvisoReabertura reabertura={reab} onDesistir={desistirReabertura} />}

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <Package className="h-5 w-5 text-primary" /> Revisar Pedido <Badge>{itens.length} produtos</Badge>
              </h2>
              <div className="flex flex-wrap gap-2">
                {interno && (
                  <Button variant="outline" size="sm" onClick={() => setMostrarIA(!mostrarIA)}>
                    <Sparkles className="h-4 w-4" /> Adicionar com IA
                  </Button>
                )}
                {!showroom && <CarregarPedido onCarregado={(p) => p.observacoes && setObservacoes(p.observacoes)} />}
              </div>
            </div>
            {interno && mostrarIA && (
              <div className="mb-4">
                <MontarComIA onAdicionado={() => setMostrarIA(false)} />
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs uppercase text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="py-2 text-left">Produto</th>
                    <th>Qtd</th>
                    <th className="text-right">Preço</th>
                    {interno && <th className="text-right">Novo valor</th>}
                    <th className="text-right">Total</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {itens.map(({ produto, quantidade, precoUnitario, liberado }) => {
                    const preco = precoUnitario != null && precoUnitario !== "" ? lerNumero(precoUnitario) : produto.precoVenda;
                    return (
                      <tr key={produto.id} className="border-b border-border/60">
                        <td className="py-3">
                          <p className="font-medium">{produto.nome}</p>
                          <p className="text-xs text-muted-foreground">{produto.categoria}</p>
                          {liberado && <p className="text-xs font-medium text-amber-700">Lançado sem estoque (fica negativo até chegar)</p>}
                        </td>
                        <td className="text-center">
                          <input className="input h-8 w-16 text-center" value={quantidade} onChange={(e) => definirQuantidade(produto, e.target.value.replace(/\D/g, "") || 0)} />
                          <p className="mt-0.5 text-[11px] text-muted-foreground">{produto.unidadesPacote > 1 ? `${quantidade} pct · ${quantidade * produto.unidadesPacote} un` : "un"}</p>
                        </td>
                        <td className="text-right">{moedaUnitaria(produto.precoVenda)}</td>
                        {interno && (
                          <td className="text-right">
                            <input className="input ml-auto h-8 w-24 text-right" placeholder="—" value={precoUnitario ?? ""} onChange={(e) => definirPreco(produto.id, e.target.value === "" ? null : e.target.value)} />
                          </td>
                        )}
                        <td className="text-right font-semibold">{moeda(preco * (produto.unidadesPacote || 1) * quantidade)}</td>
                        <td className="text-right">
                          <Button variant="ghost" size="icon" onClick={() => definirQuantidade(produto, 0)} aria-label="Remover">
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
              {interno ? (
                <Field label="Desconto no subtotal" className="w-44">
                  <Input placeholder="0,00" value={desconto} onChange={(e) => setDesconto(e.target.value)} />
                </Field>
              ) : (
                <span />
              )}
              <p className="text-right">
                <span className="text-sm text-muted-foreground">Subtotal </span>
                <span className="text-lg font-bold">{moeda(subtotal)}</span>
              </p>
            </div>
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Informações de entrega</h2>
              <div className="flex flex-wrap gap-2">
                {!showroom && (
                  <Button variant="outline" size="sm" onClick={() => setCliente(dadosDoUsuario(usuario))}>
                    Preencher automaticamente
                  </Button>
                )}
              </div>
            </div>
            {tiraPedido && (
              <div className="mb-4">
                {clienteSelecionado ? (
                  <ClienteSelecionado cliente={clienteSelecionado} simples={showroom} onTrocar={() => escolherCliente(null)} onAtualizar={escolherCliente} />
                ) : (
                  <ClienteBusca onEscolher={escolherCliente} semRecentes={showroom} placeholder="Buscar cliente cadastrado (nome, e-mail, telefone ou CPF/CNPJ)..." />
                )}
                {showroom && !clienteSelecionado && <p className="mt-1 text-xs text-muted-foreground">Cliente sem cadastro: preencha os dados abaixo que o cadastro é criado ao finalizar.</p>}
              </div>
            )}
            <EnderecoCampos valor={cliente} onChange={setCliente} obrigatorio={!orcamento} />
            <Field label="Observações do pedido" className="mt-4">
              <Textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
            </Field>
          </Card>

          <Card className="p-5">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
              <Truck className="h-5 w-5 text-primary" /> Opções de Entrega {cotando && <Spinner className="h-4 w-4" />}
            </h2>
            {interno && (
              <div className="mb-4 rounded-lg border border-dashed border-primary/40 bg-primary-soft/50 p-3">
                <p className="text-sm font-medium">Custo adicional</p>
                <p className="mb-2 text-xs text-muted-foreground">Use sozinho sem CEP em pedidos manuais, ou some ao frete selecionado. Ex.: Uber ou transportadora. Visível apenas para administradores.</p>
                <Input className="w-44" placeholder="Valor do custo adicional" value={freteAdicional} onChange={(e) => setFreteAdicional(e.target.value)} />
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              {(frete?.opcoes || [
                { metodo: "RETIRAR_LOCAL", nome: "Retirar no local", descricao: "Retire em nossa loja", valor: 0, disponivel: true },
                { metodo: "TRANSPORTADORA", nome: "Outra transportadora", descricao: "O time de vendas entrará em contato", disponivel: true },
              ]).map((o) => (
                <button
                  key={o.metodo}
                  disabled={!o.disponivel}
                  onClick={() => setMetodoEnvio(o.metodo)}
                  className={cx(
                    "rounded-lg border p-3 text-left transition disabled:opacity-50",
                    metodoEnvio === o.metodo ? "border-primary bg-primary-soft ring-2 ring-primary/20" : "border-border hover:border-primary/40",
                  )}
                >
                  <p className="font-medium">{o.nome}</p>
                  <p className="text-xs text-muted-foreground">{o.descricao}</p>
                  <p className="mt-1 text-sm font-semibold">
                    {!o.disponivel
                      ? o.motivo
                      : o.metodo === "RETIRAR_LOCAL"
                        ? "Grátis · Retirada imediata"
                        : o.metodo === "TRANSPORTADORA"
                          ? "A combinar"
                          : `${moeda(o.valor)} · ${o.prazoDias} dias úteis${o.estimado ? " (estimado)" : ""}`}
                  </p>
                  {o.metodo === "BRASPRESS" && o.disponivel && (
                    <p className="text-xs text-muted-foreground">
                      {o.volumes} {o.volumes === 1 ? "volume" : "volumes"} · {String(o.pesoKg).replace(".", ",")} kg
                      {o.caixas?.length > 0 &&
                        ` · ${o.caixas
                          .map((c) => `${c.volumes}× ${["altura", "largura", "comprimento"].map((m) => String(c[m]).replace(".", ",")).join(" × ")}`)
                          .join(" + ")} cm (A × L × C)`}
                      {o.ajustado ? " (ajustado)" : ""}
                    </p>
                  )}
                </button>
              ))}
            </div>
            {admin && metodoEnvio === "BRASPRESS" && (
              <div className="mt-4 rounded-lg border border-dashed border-primary/40 bg-primary-soft/50 p-3">
                <p className="text-sm font-medium">Cotar a Braspress com outros volumes, medidas ou peso</p>
                <p className="mb-2 text-xs text-muted-foreground">
                  Uma linha por tamanho de caixa: quantos volumes têm aquela medida (A × L × C, em cm). Use + para outro tamanho. Campo em branco usa o
                  calculado pelo sistema. Visível apenas para administradores.
                </p>
                <div className="space-y-2">
                  {editandoBraspress.caixas.map((linha, n) => {
                    const calculada = opcaoEnvio?.calculadas?.[n];
                    const mudar = (campo, valor) =>
                      setEditandoBraspress((a) => ({ ...a, caixas: a.caixas.map((l, i) => (i === n ? { ...l, [campo]: valor } : l)) }));
                    return (
                      <div key={n} className="flex flex-wrap items-end gap-2">
                        <Field label={n === 0 ? "Volumes" : ""}>
                          <Input
                            className="w-20"
                            inputMode="numeric"
                            placeholder={String(calculada?.volumes ?? 1)}
                            value={linha.volumes}
                            onChange={(e) => mudar("volumes", e.target.value.replace(/\D/g, ""))}
                          />
                        </Field>
                        {[
                          ["altura", "Altura (cm)"],
                          ["largura", "Largura (cm)"],
                          ["comprimento", "Compr. (cm)"],
                        ].map(([campo, rotulo]) => (
                          <Field key={campo} label={n === 0 ? rotulo : ""}>
                            <Input
                              className="w-24"
                              inputMode="decimal"
                              placeholder={String((calculada || opcaoEnvio?.calculadas?.[0])?.[campo] ?? "").replace(".", ",")}
                              value={linha[campo]}
                              onChange={(e) => mudar(campo, e.target.value.replace(/[^\d,.]/g, ""))}
                            />
                          </Field>
                        ))}
                        {editandoBraspress.caixas.length > 1 && (
                          <Button
                            size="sm"
                            variant="outline"
                            title="Remover este tamanho"
                            onClick={() => setEditandoBraspress((a) => ({ ...a, caixas: a.caixas.filter((_, i) => i !== n) }))}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    );
                  })}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setEditandoBraspress((a) => ({ ...a, caixas: [...a.caixas, { ...LINHA_CAIXA_VAZIA }] }))}
                  >
                    <Plus className="h-4 w-4" /> Outro tamanho de caixa
                  </Button>
                </div>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <Field label="Peso total (kg)">
                    <Input
                      className="w-28"
                      inputMode="decimal"
                      placeholder={String(opcaoEnvio?.pesoKg ?? "").replace(".", ",")}
                      value={editandoBraspress.pesoKg}
                      onChange={(e) => setEditandoBraspress((a) => ({ ...a, pesoKg: e.target.value.replace(/[^\d,.]/g, "") }))}
                    />
                  </Field>
                  <Button
                    size="sm"
                    loading={cotando}
                    onClick={() =>
                      setBraspressAjuste({
                        pesoKg: editandoBraspress.pesoKg || null,
                        caixas: editandoBraspress.caixas.map((l) => Object.fromEntries(Object.entries(l).map(([c, v]) => [c, v || null]))),
                      })
                    }
                  >
                    Cotar de novo
                  </Button>
                  {braspressAjuste && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setBraspressAjuste(null);
                        setEditandoBraspress(braspressVazio(opcaoEnvio?.calculadas));
                      }}
                    >
                      Usar o calculado
                    </Button>
                  )}
                </div>
              </div>
            )}
            {interno && metodoEnvio === "TRANSPORTADORA" && (
              <div className="mt-4">
                <SeletorTransportadora
                  uf={cliente.estado}
                  cidade={cliente.cidade}
                  pesoGramas={frete?.pesoGramas}
                  selecionada={transportadora}
                  onSelecionar={setTransportadora}
                  observacao={transportadoraObs}
                  onObservacao={setTransportadoraObs}
                  cotacao={cotacao}
                  onCotacao={setCotacao}
                />
              </div>
            )}
          </Card>

          {emRecesso() && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              🎄 <strong>Recesso de fim de ano:</strong> encomendas feitas a partir de {RECESSO.corteTexto} só serão enviadas a partir de {RECESSO.voltaTexto}.
            </div>
          )}
          <Card id="forma-pagamento" className="p-5">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
              <Wallet className="h-5 w-5 text-primary" /> Forma de Pagamento
            </h2>
            {!opcoes && <Spinner />}
            <div className="grid gap-2 sm:grid-cols-2">
              {formasVisiveis.map((f) => {
                const Icone = FORMAS_PAGAMENTO[f.codigo]?.icone || Wallet;
                return (
                  <button
                    key={f.codigo}
                    disabled={!f.disponivel || (f.somenteEnvios && !f.somenteEnvios.includes(metodoEnvio))}
                    onClick={() => {
                      setForma(f.codigo);
                      if (f.codigo === "MESCLA" && !mescla.length) setMescla([{ metodo: "PIX_PRESENCIAL", valor: "", vencimento: hojeISO() }]);
                    }}
                    className={cx(
                      "flex items-center gap-3 rounded-lg border p-3 text-left transition disabled:opacity-50",
                      forma === f.codigo ? "border-primary bg-primary-soft ring-2 ring-primary/20" : "border-border hover:border-primary/40",
                    )}
                  >
                    <Icone className="h-5 w-5 text-primary" />
                    <span className="flex-1">
                      <span className="block text-sm font-medium">{f.nome}</span>
                      <span className="text-xs text-muted-foreground">
                        {f.licenciado
                          ? "Itens licenciados: pagamento direto com o comercial (abrimos o WhatsApp ao finalizar)"
                          : f.contatoComercial
                          ? "O comercial envia o link do cartão"
                          : f.combinar
                          ? f.somenteEnvios
                            ? "Para retirada ou transportadora"
                            : "O comercial envia a forma de pagamento"
                          : f.cartao
                            ? "Taxas variáveis"
                            : f.taxa
                              ? `+ ${String(f.taxa).replace(".", ",")}%`
                              : "Sem taxa"}
                      </span>
                    </span>
                    {f.admin && interno && <Badge variant="outline">ADM</Badge>}
                  </button>
                );
              })}
            </div>
            {config?.aviso && <p className="mt-3 rounded-md bg-blue-50 p-3 text-sm font-medium text-blue-900">{config.aviso}</p>}
            {maquininhaIntegrada && (
              <div className="mt-3 rounded-md border border-blue-200 bg-blue-50 p-3">
                {!maquininhas ? (
                  <p className="text-sm text-blue-900">Carregando maquininhas...</p>
                ) : !maquininhas.length ? (
                  <p className="text-sm text-blue-900">Nenhuma maquininha ativa cadastrada em Pagamentos (bancos). O pedido fica como maquininha sem integração.</p>
                ) : (
                  <Field label={`Enviar para a maquininha (${opcoes.pagamentosOnline.maquininha.provedorRotulo})`} dica="Ao finalizar, a cobrança aparece na tela da maquininha e o pedido é confirmado sozinho quando o cliente pagar.">
                    <Select value={maquininhaId} onChange={(e) => setMaquininhaId(e.target.value)}>
                      <option value="">Selecione</option>
                      {maquininhas.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nome}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
              </div>
            )}
            {opcoes && !opcoes.pagamentosOnline?.habilitado && (
              <p className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-800">Pagamentos online (PIX QR Code e cartão) estão desabilitados no momento. Use outra forma ou fale com o time de vendas.</p>
            )}
            {config?.cartao && (
              <Field label="Parcelas" className="mt-4 w-56">
                <Select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
                  {Object.keys(opcoes?.taxasCartao || TAXAS_CARTAO).map((n) => (
                    <option key={n} value={n}>
                      {n === "1" ? "À vista" : `${n}x`} (+{String((opcoes?.taxasCartao || TAXAS_CARTAO)[n]).replace(".", ",")}%)
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {forma === "BOLETO" && (
              <div className="mt-4">
                <EditorBoletos config={boleto} onChange={setBoleto} valor={total} />
              </div>
            )}
            {forma === "MESCLA" && (
              <div className="mt-4">
                <EditorMescla linhas={mescla} onChange={setMescla} total={base} formas={formasVisiveis.map((f) => f.codigo)} opcoes={opcoes} />
              </div>
            )}
            {creditoDisponivel > 0 && (
              <Checkbox className="mt-4" checked={usarCredito} onChange={setUsarCredito} label={`Usar crédito disponível (${moeda(creditoDisponivel)})`} />
            )}
          </Card>
        </div>

        <aside>
          <Card className="space-y-2 p-5 lg:sticky lg:top-20">
            <h2 className="mb-2 text-lg font-semibold">Resumo</h2>
            <Linha rotulo="Subtotal dos produtos" valor={moeda(subtotal)} />
            {descontoNum > 0 && <Linha rotulo="Desconto" valor={`- ${moeda(descontoNum)}`} />}
            {creditoUsado > 0 && <Linha rotulo="Crédito" valor={`- ${moeda(creditoUsado)}`} />}
            <Linha rotulo="Frete" valor={!metodoEnvio ? "A definir" : metodoEnvio === "RETIRAR_LOCAL" ? "Grátis" : metodoEnvio === "TRANSPORTADORA" ? "A combinar" : moeda(valorFrete)} />
            {adicionalNum > 0 && <Linha rotulo="Custo adicional" valor={moeda(adicionalNum)} />}
            {taxas > 0 && <Linha rotulo={forma === "MESCLA" ? "Taxas (parte no cartão)" : `Taxas (${String(percentual).replace(".", ",")}%)`} valor={moeda(taxas)} />}
            <div className="flex justify-between border-t border-border pt-3 text-lg font-bold">
              <span>Total</span>
              <span className="text-primary">{moeda(total)}</span>
            </div>
            <Button variant={orcamento ? "primary" : "success"} size="lg" className="mt-3 w-full" loading={enviando} onClick={() => enviar()}>
              {orcamento ? (enviando ? "Salvando orçamento..." : "Salvar orçamento e gerar PDF") : "Finalizar Pedido"}
            </Button>
            {!orcamento && !metodoEnvio && <p className="text-center text-xs text-muted-foreground">Selecione uma opção de entrega</p>}
            {orcamento && (
              <Button variant="outline" className="w-full" onClick={limpar}>
                Limpar orçamento
              </Button>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}

const Linha = ({ rotulo, valor }) => (
  <div className="flex justify-between text-sm">
    <span className="text-muted-foreground">{rotulo}</span>
    <span className="font-medium">{valor}</span>
  </div>
);

