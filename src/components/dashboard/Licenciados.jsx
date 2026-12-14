import { useCallback, useEffect, useState } from "react";
import api, { mensagemErro } from "../../services/api";
import { Badge, Button, Card, Input, MetricCard, Skeleton, Table, Td, Th, useToast } from "../ui";
import { data, lerNumero, moeda } from "../../utils/format";

// Pedidos de itens licenciados (pagamento em conta externa): o financeiro
// cadastra a comissão recebida (% sobre o total do pedido). Só a comissão
// entra como venda/entrada no Resumo, na Meta e nas demais abas.
function LinhaComissao({ pedido, onSalvo }) {
  const toast = useToast();
  const [texto, setTexto] = useState(pedido.comissaoPercentual != null ? String(pedido.comissaoPercentual).replace(".", ",") : "");
  const [salvando, setSalvando] = useState(false);
  const pct = texto.trim() === "" ? null : lerNumero(texto);
  const valor = pct != null ? Math.round(pedido.total * pct) / 100 : null;
  const mudou = (pct ?? null) !== (pedido.comissaoPercentual ?? null);

  const salvar = async () => {
    setSalvando(true);
    try {
      await api.put(`/pedidos/${pedido.id}/comissao`, { percentual: texto.trim() === "" ? "" : pct });
      toast({ titulo: `Comissão do pedido ${pedido.numeroFormatado} salva`, descricao: pct != null ? `${String(pct).replace(".", ",")}% = ${moeda(valor)}` : "Comissão removida." });
      onSalvo();
    } catch (error) {
      toast({ titulo: "Não foi possível salvar", descricao: mensagemErro(error), tipo: "erro" });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <tr>
      <Td className="font-medium">{pedido.numeroFormatado}</Td>
      <Td>{pedido.clienteNome}</Td>
      <Td>{data(pedido.createdAt)}</Td>
      <Td>{moeda(pedido.total)}</Td>
      <Td>
        <Badge variant={pedido.statusFinanceiro === "PAGO" ? "success" : "warning"}>{pedido.statusFinanceiro === "PAGO" ? "Pago" : "Aguardando pagamento"}</Badge>
      </Td>
      <Td>
        <div className="flex items-center gap-1">
          <Input className="h-8 w-20 text-right" inputMode="decimal" placeholder="0" value={texto} onChange={(e) => setTexto(e.target.value.replace(/[^\d,.]/g, ""))} />
          <span className="text-sm text-muted-foreground">%</span>
        </div>
      </Td>
      <Td className="font-semibold">{valor != null ? moeda(valor) : <span className="text-amber-700">Pendente</span>}</Td>
      <Td>
        <Button size="sm" variant={mudou ? "primary" : "outline"} disabled={!mudou || (pct != null && !(pct >= 0 && pct <= 100))} loading={salvando} onClick={salvar}>
          Salvar
        </Button>
      </Td>
    </tr>
  );
}

export default function Licenciados({ periodo }) {
  const toast = useToast();
  const [dados, setDados] = useState(null);

  const carregar = useCallback(
    () =>
      api
        .get("/dashboard/licenciados", { params: periodo })
        .then(({ data: d }) => setDados(d))
        .catch((e) => {
          toast({ titulo: "Erro ao carregar", descricao: mensagemErro(e), tipo: "erro" });
          setDados({ pedidos: [], pendentes: 0, totalVendido: 0, totalComissao: 0 });
        }),
    [periodo, toast],
  );
  useEffect(() => {
    carregar();
  }, [carregar]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <MetricCard titulo="Vendido em licenciados (conta externa)" valor={dados ? moeda(dados.totalVendido) : "..."} />
        <MetricCard titulo="Comissão cadastrada (entra no financeiro)" valor={dados ? moeda(dados.totalComissao) : "..."} destaque="text-emerald-600" />
        <MetricCard titulo="Pedidos sem comissão" valor={dados ? dados.pendentes : "..."} destaque={dados?.pendentes ? "text-amber-600" : undefined} />
      </div>
      <Card className="p-4 text-sm text-muted-foreground">
        Informe a comissão recebida de cada pedido de licenciados (% sobre o total do pedido). Até ser cadastrada, o pedido entra como R$ 0 nas vendas; depois, só o valor da
        comissão entra como venda e, quando o pedido estiver pago, como recebido. A lista mostra os pedidos do período e todos os que ainda estão sem comissão.
      </Card>
      {!dados ? (
        <Skeleton className="h-40" />
      ) : !dados.pedidos.length ? (
        <p className="py-10 text-center text-muted-foreground">Nenhum pedido de itens licenciados no período.</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Pedido</Th>
              <Th>Cliente</Th>
              <Th>Data</Th>
              <Th>Total do pedido</Th>
              <Th>Pagamento</Th>
              <Th>Comissão</Th>
              <Th>Valor da comissão</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {dados.pedidos.map((p) => (
              <LinhaComissao key={`${p.id}-${p.comissaoPercentual ?? "x"}`} pedido={p} onSalvo={carregar} />
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
