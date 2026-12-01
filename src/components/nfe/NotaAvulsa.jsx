import { useEffect, useState } from "react";
import { FileText, Package, Plus, Trash2, Truck, UserRound, X } from "lucide-react";
import api, { mensagemErro } from "../../services/api";
import { Badge, Button, Checkbox, Dialog, Field, Input, Select, Spinner, Textarea, cx, useToast } from "../ui";
import ClienteBusca from "../ClienteBusca";
import { buscarCep, dataHora, lerNumero, mascaraCep, mascaraDocumento, mascaraTelefone, moeda, somenteDigitos } from "../../utils/format";

// NF-e avulsa (sem pedido do site): dados do destinatário, categorias da
// NF-e (produtos da NFeMail), peso, volumes, transporte e pagamento. Depois de
// emitir, recomenda gerar a etiqueta + declaração dos Correios com os mesmos
// dados (sem ligar a nenhum pedido nem rastreio de cliente).

const PAGAMENTOS = { 20: "PIX (à vista)", "03": "Cartão de crédito (a prazo)", 15: "Boleto bancário (a prazo)", 21: "Crédito em loja (a prazo / a definir)" };
const STATUS = {
  EMITIDA: { label: "Autorizada", variant: "success" },
  ENVIADA: { label: "Aguardando NFeMail", variant: "warning" },
  REJEITADA: { label: "Rejeitada", variant: "danger" },
};

const DESTINO_VAZIO = { documento: "", nome: "", email: "", telefone: "", cep: "", logradouro: "", numero: "", complemento: "", bairro: "", cidade: "", uf: "" };
const ITEM_VAZIO = () => ({ chave: Math.random().toString(36).slice(2), codigo: "", quantidade: "", valorUnitario: "" });

const baixarBase64 = (base64, nome, mime = "application/pdf") => {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
const baixarArquivos = (arquivos = []) => arquivos.forEach((a, i) => setTimeout(() => baixarBase64(a.base64, a.nome, a.mime), i * 400));

const valorUn = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

// ---------------------------------------------------------------------------
// Correios: etiqueta + declaração de conteúdo da nota avulsa
// ---------------------------------------------------------------------------
export function CorreiosNotaAvulsa({ nota, onFeito, recomendado = true }) {
  const toast = useToast();
  const [carga, setCarga] = useState(() => ({
    pesoGramas: nota.transporte?.pesoKg ? String(Math.round(Number(nota.transporte.pesoKg) * 1000)) : "",
    altura: "",
    largura: "",
    comprimento: "",
  }));
  const [servicos, setServicos] = useState(null);
  const [servicoId, setServicoId] = useState("");
  const [ocupado, setOcupado] = useState("");

  const corpoCarga = () => ({
    pesoGramas: lerNumero(carga.pesoGramas),
    altura: lerNumero(carga.altura),
    largura: lerNumero(carga.largura),
    comprimento: lerNumero(carga.comprimento),
  });

  const cotar = async () => {
    setOcupado("cotar");
    try {
      const { data } = await api.post(`/nfe/avulsas/${nota.id}/correios/cotacao`, { carga: corpoCarga() });
      setServicos(data.servicos || []);
      const melhor = (data.servicos || []).filter((s) => s.disponivel).sort((a, b) => a.valor - b.valor)[0];
      setServicoId(melhor?.id || "");
    } catch (error) {
      toast({ titulo: "Não foi possível cotar", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setOcupado("");
    }
  };

  const gerar = async () => {
    setOcupado("gerar");
    try {
      const { data } = await api.post(`/nfe/avulsas/${nota.id}/correios/postagem`, { carga: corpoCarga(), servicoId }, { timeout: 180000 });
      baixarArquivos(data.arquivos);
      toast({
        titulo: `Etiqueta gerada${data.etiqueta ? `: ${data.etiqueta}` : ""}`,
        descricao: data.errosPdf?.length ? `Alguns PDFs falharam: ${data.errosPdf.join(" | ")}. Use “Baixar PDFs” depois.` : "Etiqueta e declaração de conteúdo baixadas.",
      });
      onFeito?.(data.nota);
    } catch (error) {
      toast({ titulo: "Não foi possível gerar a etiqueta", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setOcupado("");
    }
  };

  if (nota.postagem?.idPrePostagem) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
        Etiqueta {nota.postagem.etiqueta || "gerada"} · {nota.postagem.servico}
        {nota.postagem.valorFrete ? ` · ${moeda(nota.postagem.valorFrete)}` : ""}
        <BaixarPdfsPostagem nota={nota} className="ml-2" />
      </div>
    );
  }

  return (
    <div className={cx("space-y-3 rounded-lg border p-4", recomendado ? "border-primary/40 bg-primary-soft/30" : "border-border")}>
      <div>
        <p className="flex items-center gap-2 font-semibold">
          <Truck className="h-4 w-4 text-primary" /> Enviar pelos Correios?
        </p>
        <p className="text-sm text-muted-foreground">
          Gera a etiqueta e a declaração de conteúdo com os dados desta nota ({nota.destino?.nome}, CEP {mascaraCep(nota.destino?.cep)}). A postagem não fica ligada a nenhum pedido.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["pesoGramas", "Peso (g)"],
          ["altura", "Altura (cm)"],
          ["largura", "Largura (cm)"],
          ["comprimento", "Comprimento (cm)"],
        ].map(([campo, rotulo]) => (
          <Field key={campo} label={rotulo}>
            <Input
              inputMode="decimal"
              value={carga[campo]}
              onChange={(e) => {
                setCarga({ ...carga, [campo]: e.target.value });
                setServicos(null);
              }}
            />
          </Field>
        ))}
      </div>
      <Button variant="outline" loading={ocupado === "cotar"} onClick={cotar}>
        Cotar nos Correios
      </Button>
      {servicos && (
        <div className="space-y-2">
          {servicos.map((s) => (
            <label
              key={s.id}
              className={cx(
                "flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3 text-sm",
                servicoId === s.id ? "border-primary bg-white" : "border-border bg-white/60",
                !s.disponivel && "cursor-not-allowed opacity-60",
              )}
            >
              <span className="flex items-center gap-2">
                <input type="radio" disabled={!s.disponivel} checked={servicoId === s.id} onChange={() => setServicoId(s.id)} />
                <strong>{s.nome}</strong>
                {s.disponivel ? (s.prazoDias ? `· ${s.prazoDias} dias úteis` : "") : <span className="text-red-600">· {s.erro}</span>}
              </span>
              {s.disponivel && <strong>{moeda(s.valor)}</strong>}
            </label>
          ))}
          <Button loading={ocupado === "gerar"} disabled={!servicoId} onClick={gerar}>
            <Package className="h-4 w-4" /> Gerar etiqueta e declaração
          </Button>
        </div>
      )}
    </div>
  );
}

function BaixarPdfsPostagem({ nota, className }) {
  const toast = useToast();
  const [baixando, setBaixando] = useState(false);
  return (
    <button
      type="button"
      disabled={baixando}
      className={cx("cursor-pointer text-sm font-semibold text-primary hover:underline disabled:opacity-50", className)}
      onClick={async () => {
        setBaixando(true);
        try {
          const { data } = await api.get(`/nfe/avulsas/${nota.id}/correios/pdfs`, { timeout: 180000 });
          baixarArquivos(data.arquivos);
        } catch (error) {
          toast({ titulo: "Não foi possível baixar os PDFs", descricao: mensagemErro(error), tipo: "erro" });
        } finally {
          setBaixando(false);
        }
      }}
    >
      {baixando ? "Baixando..." : "Baixar PDFs"}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Formulário da nota avulsa
// ---------------------------------------------------------------------------
export function NotaAvulsaDialog({ onFechar, onEmitida }) {
  const toast = useToast();
  const [cliente, setCliente] = useState(null); // cliente cadastrado escolhido
  const [salvarCliente, setSalvarCliente] = useState(true);
  const [destino, setDestino] = useState(DESTINO_VAZIO);
  const [itens, setItens] = useState([ITEM_VAZIO()]);
  const [transporte, setTransporte] = useState({ tipo: "CORREIOS", modFrete: "1", qVol: "1", pesoKg: "", transportadora: { nome: "", cnpj: "", uf: "" } });
  const [valorFrete, setValorFrete] = useState("");
  const [desconto, setDesconto] = useState("");
  const [tPag, setTPag] = useState("20");
  const [infCpl, setInfCpl] = useState("");
  const [previa, setPrevia] = useState(null);
  const [erroPrevia, setErroPrevia] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [emitindo, setEmitindo] = useState(false);
  const [resultado, setResultado] = useState(null); // depois de emitir

  const corpo = () => ({
    clienteId: cliente?.id || null,
    salvarCliente: !cliente && salvarCliente,
    destino,
    itens: itens.map(({ codigo, quantidade, valorUnitario }) => ({ codigo, quantidade, valorUnitario })),
    transporte,
    valorFrete,
    desconto,
    tPag,
    infCpl,
  });
  const chave = JSON.stringify(corpo());

  // Prévia ao vivo (o backend aplica as mesmas regras da nota do pedido).
  useEffect(() => {
    let ativo = true;
    const t = setTimeout(() => {
      setCarregando(true);
      api
        .post("/nfe/avulsas/previa", JSON.parse(chave))
        .then(({ data }) => {
          if (!ativo) return;
          setPrevia(data);
          setErroPrevia("");
        })
        .catch((e) => ativo && setErroPrevia(mensagemErro(e)))
        .finally(() => ativo && setCarregando(false));
    }, 500);
    return () => {
      ativo = false;
      clearTimeout(t);
    };
  }, [chave]);

  const mudarDestino = (campo, valor) => setDestino((d) => ({ ...d, [campo]: valor }));

  const preencherCep = async (valor) => {
    mudarDestino("cep", mascaraCep(valor));
    if (somenteDigitos(valor).length !== 8) return;
    const endereco = await buscarCep(valor);
    if (endereco)
      setDestino((d) => ({
        ...d,
        logradouro: endereco.rua || d.logradouro,
        bairro: endereco.bairro || d.bairro,
        cidade: endereco.cidade || d.cidade,
        uf: endereco.estado || d.uf,
      }));
  };

  const escolherCliente = (c) => {
    setCliente(c);
    setDestino({
      documento: mascaraDocumento(c.documento || ""),
      nome: c.nome || "",
      email: /sememail\.girakids/.test(c.email || "") ? "" : c.email || "",
      telefone: c.telefone ? mascaraTelefone(c.telefone) : "",
      cep: mascaraCep(c.cep || ""),
      logradouro: c.rua || "",
      numero: c.numero || "",
      complemento: c.complemento || "",
      bairro: c.bairro || "",
      cidade: c.cidade || "",
      uf: c.estado || "",
    });
  };

  const mudarItem = (chaveItem, mudanca) => setItens((lista) => lista.map((i) => (i.chave === chaveItem ? { ...i, ...mudanca } : i)));
  const produtos = previa?.produtosNFeMail || [];
  const porCodigo = Object.fromEntries(produtos.map((p) => [p.codigo, p]));

  const emitir = async () => {
    setEmitindo(true);
    try {
      const { data } = await api.post("/nfe/avulsas/emitir", corpo(), { timeout: 180000 });
      setResultado(data);
      if (data.danfe) baixarBase64(data.danfe, `DANFE-${data.nota.numeroNota}.pdf`);
      toast(
        data.emitida
          ? { titulo: `Nota ${data.nota.numeroNota} autorizada`, descricao: data.clienteCriado ? "Cliente salvo no cadastro para as próximas vezes." : "DANFE baixada." }
          : { titulo: "Nota enviada, mas não autorizada ainda", descricao: data.mensagem, tipo: "erro" },
      );
      onEmitida?.(data.nota);
    } catch (error) {
      toast({ titulo: "Não foi possível emitir", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setEmitindo(false);
    }
  };

  // ---- depois de emitir: recomenda etiqueta + declaração ----
  if (resultado) {
    const nota = resultado.nota;
    return (
      <Dialog aberto onFechar={onFechar} tamanho="lg" titulo={`Nota avulsa ${nota.referencia}`} rodape={<Button onClick={onFechar}>{nota.postagem ? "Concluir" : "Agora não, concluir"}</Button>}>
        <div className="space-y-4">
          {resultado.emitida ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
              <p className="font-semibold">NF-e {nota.numeroNota} autorizada · {moeda(nota.totais?.vNF)}</p>
              <p className="break-all text-xs">Chave {nota.chaveAcesso}</p>
              {resultado.erroDanfe && <p className="mt-1 text-amber-700">A DANFE não baixou agora ({resultado.erroDanfe}); baixe pela lista de notas avulsas.</p>}
              {resultado.clienteCriado && <p className="mt-1">Cliente {nota.clienteNome} salvo no cadastro.</p>}
            </div>
          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{resultado.mensagem}</div>
          )}
          <CorreiosNotaAvulsa nota={nota} recomendado={nota.transporte?.tipo === "CORREIOS"} onFeito={(n) => setResultado((r) => ({ ...r, nota: n }))} />
        </div>
      </Dialog>
    );
  }

  const t = previa?.totais;
  return (
    <Dialog
      aberto
      onFechar={onFechar}
      tamanho="xl"
      titulo="Nota fiscal avulsa (sem pedido)"
      descricao="Mesmas regras da nota do pedido (CFOP, ICMS, NFeMail). Depois de emitir, dá para gerar a etiqueta e a declaração dos Correios."
      rodape={
        <>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button loading={emitindo} disabled={carregando || !previa || previa.bloqueios?.length > 0} onClick={emitir}>
            <FileText className="h-4 w-4" /> Emitir nota
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Destinatário */}
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 font-semibold">
            <UserRound className="h-4 w-4 text-primary" /> Destinatário
          </h3>
          {cliente ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary-soft/30 px-3 py-2 text-sm">
              <span>
                Cliente cadastrado: <strong>{cliente.nome}</strong> (os dados abaixo podem ser ajustados só para esta nota)
              </span>
              <button type="button" className="cursor-pointer rounded p-1 hover:bg-white" title="Desvincular cliente" onClick={() => setCliente(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <ClienteBusca onEscolher={escolherCliente} placeholder="Usar cliente já cadastrado (opcional): nome, e-mail, telefone ou CPF/CNPJ..." />
          )}
          <div className="grid gap-3 sm:grid-cols-6">
            <Field label="CPF/CNPJ" className="sm:col-span-2">
              <Input value={destino.documento} inputMode="numeric" onChange={(e) => mudarDestino("documento", mascaraDocumento(e.target.value))} />
            </Field>
            <Field label="Nome / Razão social" className="sm:col-span-4">
              <Input value={destino.nome} maxLength={150} onChange={(e) => mudarDestino("nome", e.target.value)} />
            </Field>
            <Field label="E-mail (opcional)" className="sm:col-span-3">
              <Input type="email" value={destino.email} onChange={(e) => mudarDestino("email", e.target.value)} />
            </Field>
            <Field label="Telefone" className="sm:col-span-3">
              <Input value={destino.telefone} inputMode="tel" onChange={(e) => mudarDestino("telefone", mascaraTelefone(e.target.value))} />
            </Field>
            <Field label="CEP" className="sm:col-span-2">
              <Input value={destino.cep} inputMode="numeric" onChange={(e) => preencherCep(e.target.value)} />
            </Field>
            <Field label="Rua" className="sm:col-span-4">
              <Input value={destino.logradouro} onChange={(e) => mudarDestino("logradouro", e.target.value)} />
            </Field>
            <Field label="Número" className="sm:col-span-1">
              <Input value={destino.numero} onChange={(e) => mudarDestino("numero", e.target.value)} />
            </Field>
            <Field label="Complemento" className="sm:col-span-2">
              <Input value={destino.complemento} onChange={(e) => mudarDestino("complemento", e.target.value)} />
            </Field>
            <Field label="Bairro" className="sm:col-span-3">
              <Input value={destino.bairro} onChange={(e) => mudarDestino("bairro", e.target.value)} />
            </Field>
            <Field label="Cidade" className="sm:col-span-4">
              <Input value={destino.cidade} onChange={(e) => mudarDestino("cidade", e.target.value)} />
            </Field>
            <Field label="UF" className="sm:col-span-2">
              <Input value={destino.uf} maxLength={2} onChange={(e) => mudarDestino("uf", e.target.value.toUpperCase())} />
            </Field>
          </div>
          {!cliente && (
            <Checkbox
              checked={salvarCliente}
              onChange={() => setSalvarCliente((v) => !v)}
              label="Salvar como cliente (se ainda não existir)"
              descricao="Cria o cadastro com estes dados (ou completa o que já existe com o mesmo CPF/CNPJ ou e-mail), para usar de novo nas próximas notas e pedidos."
            />
          )}
        </section>

        {/* Itens */}
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 font-semibold">
            <Package className="h-4 w-4 text-primary" /> Itens da nota
          </h3>
          <div className="space-y-2">
            {itens.map((item) => {
              const p = porCodigo[item.codigo];
              return (
                <div key={item.chave} className="grid items-end gap-2 sm:grid-cols-[1fr_130px_160px_auto]">
                  <Field label="Categoria do item na NF-e (produto da NFeMail)">
                    <Select value={item.codigo} onChange={(e) => mudarItem(item.chave, { codigo: e.target.value })}>
                      <option value="">{produtos.length ? "Escolha..." : "Carregando..."}</option>
                      {produtos.map((op) => (
                        <option key={op.codigo} value={op.codigo}>
                          {op.nome}
                          {op.ncm ? ` · NCM ${op.ncm}` : ""}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={`Quantidade${p ? ` (${p.unidade})` : ""}`}>
                    <Input inputMode="decimal" value={item.quantidade} onChange={(e) => mudarItem(item.chave, { quantidade: e.target.value })} />
                  </Field>
                  <Field label="Valor unitário (R$)">
                    <Input
                      inputMode="decimal"
                      value={item.valorUnitario}
                      placeholder={p?.valor ? valorUn(p.valor) : "0,00"}
                      onChange={(e) => mudarItem(item.chave, { valorUnitario: e.target.value })}
                    />
                  </Field>
                  <button
                    type="button"
                    title="Tirar item"
                    disabled={itens.length === 1}
                    className="mb-1 cursor-pointer rounded p-2 text-muted-foreground hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                    onClick={() => setItens((lista) => lista.filter((i) => i.chave !== item.chave))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
          <Button size="sm" variant="outline" onClick={() => setItens((l) => [...l, ITEM_VAZIO()])}>
            <Plus className="h-4 w-4" /> Adicionar item
          </Button>
          <p className="text-xs text-muted-foreground">Valor unitário vazio = valor cadastrado na NFeMail (o mesmo usado nas notas dos pedidos).</p>
        </section>

        {/* Transporte e pagamento */}
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 font-semibold">
            <Truck className="h-4 w-4 text-primary" /> Transporte, volumes e pagamento
          </h3>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Envio">
              <Select value={transporte.tipo} onChange={(e) => setTransporte({ ...transporte, tipo: e.target.value })}>
                <option value="CORREIOS">Correios</option>
                <option value="TRANSPORTADORA">Transportadora</option>
                <option value="SEM">Sem transporte (retirada)</option>
              </Select>
            </Field>
            {transporte.tipo !== "SEM" && (
              <Field label="Frete por conta">
                <Select value={transporte.modFrete} onChange={(e) => setTransporte({ ...transporte, modFrete: e.target.value })}>
                  <option value="1">FOB (destinatário)</option>
                  <option value="0">CIF (remetente)</option>
                </Select>
              </Field>
            )}
            <Field label="Volumes">
              <Input inputMode="numeric" value={transporte.qVol} onChange={(e) => setTransporte({ ...transporte, qVol: e.target.value.replace(/\D/g, "") })} />
            </Field>
            <Field label="Peso (kg)">
              <Input inputMode="decimal" value={transporte.pesoKg} placeholder="Ex.: 2,5" onChange={(e) => setTransporte({ ...transporte, pesoKg: e.target.value })} />
            </Field>
          </div>
          {transporte.tipo === "TRANSPORTADORA" && (
            <div className="grid gap-3 sm:grid-cols-6">
              <Field label="Transportadora" className="sm:col-span-3">
                <Input value={transporte.transportadora.nome} onChange={(e) => setTransporte({ ...transporte, transportadora: { ...transporte.transportadora, nome: e.target.value } })} />
              </Field>
              <Field label="CNPJ" className="sm:col-span-2">
                <Input
                  value={transporte.transportadora.cnpj}
                  inputMode="numeric"
                  onChange={(e) => setTransporte({ ...transporte, transportadora: { ...transporte.transportadora, cnpj: mascaraDocumento(e.target.value) } })}
                />
              </Field>
              <Field label="UF" className="sm:col-span-1">
                <Input
                  value={transporte.transportadora.uf}
                  maxLength={2}
                  onChange={(e) => setTransporte({ ...transporte, transportadora: { ...transporte.transportadora, uf: e.target.value.toUpperCase() } })}
                />
              </Field>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Frete na nota (R$, opcional)">
              <Input inputMode="decimal" value={valorFrete} placeholder="0,00" onChange={(e) => setValorFrete(e.target.value)} />
            </Field>
            <Field label="Desconto (R$, opcional)">
              <Input inputMode="decimal" value={desconto} placeholder="0,00" onChange={(e) => setDesconto(e.target.value)} />
            </Field>
            <Field label="Pagamento" className="sm:col-span-2">
              <Select value={tPag} onChange={(e) => setTPag(e.target.value)}>
                {Object.entries(PAGAMENTOS).map(([v, r]) => (
                  <option key={v} value={v}>
                    {r}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Informações complementares (opcional)">
            <Textarea rows={2} value={infCpl} onChange={(e) => setInfCpl(e.target.value)} />
          </Field>
        </section>

        {/* Prévia */}
        <section className="space-y-2 rounded-lg bg-slate-50 p-4 text-sm">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Prévia da nota</h3>
            {carregando && <Spinner className="h-4 w-4" />}
          </div>
          {erroPrevia && <p className="text-red-600">{erroPrevia}</p>}
          {previa && (
            <>
              <p className="text-muted-foreground">
                CFOP {previa.cfop} · CSOSN {previa.csosn}
                {previa.destino?.contribuinte ? ` (contribuinte, crédito ${previa.aliquota}%)` : ""} · {previa.destino?.cadastradoNFeMail ? "cliente cadastrado na NFeMail" : "cliente não cadastrado na NFeMail"}
              </p>
              {previa.itens?.length > 0 && (
                <ul className="divide-y divide-border rounded border border-border bg-white">
                  {previa.itens.map((l) => (
                    <li key={l.codigoNFe} className="flex justify-between gap-2 px-3 py-1.5">
                      <span>
                        {l.xProd} · {l.qCom} {l.unidade} × R$ {valorUn(l.vUnCom)}
                      </span>
                      <strong>{moeda(l.vProd)}</strong>
                    </li>
                  ))}
                </ul>
              )}
              {t && (
                <p>
                  Produtos {moeda(t.vProd)}
                  {t.vFrete ? ` + frete ${moeda(t.vFrete)}` : ""}
                  {t.vDesc ? ` − desconto ${moeda(t.vDesc)}` : ""} = <strong>Total da nota {moeda(t.vNF)}</strong>
                </p>
              )}
              {previa.avisos?.map((a) => (
                <p key={a} className="text-amber-700">
                  ⚠ {a}
                </p>
              ))}
              {previa.bloqueios?.map((b) => (
                <p key={b} className="text-red-600">
                  • {b}
                </p>
              ))}
            </>
          )}
        </section>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Card da aba Pedidos e Notas Fiscais: botão + notas avulsas recentes
// ---------------------------------------------------------------------------
export function NotasAvulsasCard() {
  const toast = useToast();
  const [aberto, setAberto] = useState(false);
  const [notas, setNotas] = useState(null);
  const [correiosDe, setCorreiosDe] = useState(null);
  const [baixando, setBaixando] = useState(null);

  const carregar = () =>
    api
      .get("/nfe/avulsas")
      .then(({ data }) => setNotas(data))
      .catch(() => setNotas([]));

  useEffect(() => {
    carregar();
  }, []);

  const danfe = async (nota) => {
    setBaixando(nota.id);
    try {
      const { data } = await api.post(`/nfe/avulsas/${nota.id}/danfe`, {}, { timeout: 120000 });
      baixarBase64(data.danfe, `DANFE-${data.nota.numeroNota}.pdf`);
      carregar();
    } catch (error) {
      toast({ titulo: "Não foi possível baixar a DANFE", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setBaixando(null);
    }
  };

  return (
    <div className="card mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">🧾 Nota avulsa (sem pedido)</h2>
          <p className="text-sm text-gray-600">Preencha destinatário, categorias da NF-e, peso e volumes; depois gere etiqueta e declaração dos Correios se quiser.</p>
        </div>
        <Button onClick={() => setAberto(true)}>
          <Plus className="h-4 w-4" /> Emitir nota avulsa
        </Button>
      </div>

      {notas?.length > 0 && (
        <ul className="mt-4 divide-y divide-border rounded-lg border border-border text-sm">
          {notas.slice(0, 10).map((n) => {
            const st = STATUS[n.status] || STATUS.ENVIADA;
            return (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <p className="font-medium">
                    {n.numeroNota ? `NF ${n.numeroNota}` : n.referencia} · {n.clienteNome}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {dataHora(n.createdAt)} · {moeda(n.totais?.vNF)}
                    {n.postagem?.etiqueta ? ` · etiqueta ${n.postagem.etiqueta}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={st.variant}>{st.label}</Badge>
                  {n.status !== "REJEITADA" && (
                    <button type="button" disabled={baixando === n.id} className="cursor-pointer text-sm font-semibold text-primary hover:underline disabled:opacity-50" onClick={() => danfe(n)}>
                      {baixando === n.id ? "Baixando..." : "DANFE"}
                    </button>
                  )}
                  {n.postagem?.idPrePostagem ? (
                    <BaixarPdfsPostagem nota={n} />
                  ) : (
                    n.status !== "REJEITADA" && (
                      <button type="button" className="cursor-pointer text-sm font-semibold text-primary hover:underline" onClick={() => setCorreiosDe(n)}>
                        Etiqueta Correios
                      </button>
                    )
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {aberto && <NotaAvulsaDialog onFechar={() => setAberto(false)} onEmitida={carregar} />}
      {correiosDe && (
        <Dialog aberto onFechar={() => setCorreiosDe(null)} tamanho="lg" titulo={`Etiqueta dos Correios · ${correiosDe.numeroNota ? `NF ${correiosDe.numeroNota}` : correiosDe.referencia}`}>
          <CorreiosNotaAvulsa
            nota={correiosDe}
            onFeito={(n) => {
              setCorreiosDe(n);
              carregar();
            }}
          />
        </Dialog>
      )}
    </div>
  );
}
