import { lerNumero } from "../utils/format";
import { createContext, useContext, useEffect, useMemo, useState } from "react";

// Carrinho salvo no navegador. Quantidade em pacotes; "precoUnitario" é o
// "Novo valor" que a equipe pode definir no checkout.
const CartContext = createContext({});
const CHAVE = "girakids_carrinho";
// Pedido "Aguardando" reaberto no carrinho pela equipe (finalizar atualiza ele).
const CHAVE_REABERTURA = "girakids_reabertura";

// Máximo de pacotes que cabem no estoque (por encomenda não tem limite). O
// servidor reconfere o estoque ao finalizar o pedido.
// eslint-disable-next-line react-refresh/only-export-components
export const limitePacotes = (produto) => {
  if (produto?.modoVenda === "ENCOMENDA" || produto?.estoque == null) return Infinity;
  return Math.floor(Math.max(0, Number(produto.estoque)) / Math.max(1, Number(produto.unidadesPacote || 1)));
};

const ler = (chave = CHAVE, padrao = "[]") => {
  try {
    return JSON.parse(localStorage.getItem(chave) || padrao);
  } catch {
    return JSON.parse(padrao);
  }
};

export function CartProvider({ children }) {
  const [itens, setItens] = useState(() => ler());
  const [reabertura, setReabertura] = useState(() => ler(CHAVE_REABERTURA, "null"));
  // Tentativa de misturar licenciados com outros itens (o aviso aparece na tela).
  const [bloqueio, setBloqueio] = useState(null);
  const misturaria = (produto) => itens.length > 0 && !itens.some((i) => i.produto.id === produto.id) && itens.some((i) => Boolean(i.produto.licenciado) !== Boolean(produto.licenciado));
  const avisarMistura = (produto) =>
    setBloqueio({
      em: Date.now(),
      titulo: produto.licenciado ? "Item licenciado vai em pedido separado" : "Seu carrinho tem itens licenciados",
      descricao: produto.licenciado
        ? "Itens licenciados só podem ser comprados com outros licenciados. Finalize ou esvazie o carrinho atual antes."
        : "Itens licenciados não podem ser comprados junto com outros itens. Finalize o pedido dos licenciados ou esvazie o carrinho antes.",
    });

  useEffect(() => {
    try {
      localStorage.setItem(CHAVE, JSON.stringify(itens));
    } catch {
      // Sem armazenamento: o carrinho vale só nesta aba.
    }
  }, [itens]);

  useEffect(() => {
    try {
      if (reabertura) localStorage.setItem(CHAVE_REABERTURA, JSON.stringify(reabertura));
      else localStorage.removeItem(CHAVE_REABERTURA);
    } catch {
      // Sem armazenamento: a reabertura vale só nesta aba.
    }
  }, [reabertura]);

  const reabrirPedido = (dados, novosItens) => {
    setItens(novosItens);
    setReabertura(dados);
  };
  const encerrarReabertura = () => setReabertura(null);

  // Item "liberado" (admin lançou sem estoque) não tem limite: o estoque fica
  // negativo até a mercadoria chegar.
  const definirQuantidade = (produto, quantidade) => {
    if (Math.round(Number(quantidade) || 0) > 0 && misturaria(produto)) return avisarMistura(produto);
    setItens((atuais) => {
      const existente = atuais.find((i) => i.produto.id === produto.id);
      const limite = existente?.liberado ? Infinity : limitePacotes(produto);
      const q = Math.min(limite, Math.max(0, Math.round(Number(quantidade) || 0)));
      if (!q) return atuais.filter((i) => i.produto.id !== produto.id);
      if (existente) {
        return atuais.map((i) => (i.produto.id === produto.id ? { ...i, quantidade: q } : i));
      }
      return [...atuais, { produto, quantidade: q, precoUnitario: null }];
    });
  };

  const liberarSemEstoque = (produto, quantidade) => {
    if (misturaria(produto)) return avisarMistura(produto);
    const q = Math.max(1, Math.round(Number(quantidade) || 0));
    setItens((atuais) =>
      atuais.some((i) => i.produto.id === produto.id)
        ? atuais.map((i) => (i.produto.id === produto.id ? { ...i, quantidade: q, liberado: true } : i))
        : [...atuais, { produto, quantidade: q, precoUnitario: null, liberado: true }],
    );
  };

  const liberadoDe = (produtoId) => Boolean(itens.find((i) => i.produto.id === produtoId)?.liberado);

  const definirPreco = (produtoId, precoUnitario) =>
    setItens((atuais) => atuais.map((i) => (i.produto.id === produtoId ? { ...i, precoUnitario } : i)));

  const quantidadeDe = (produtoId) => itens.find((i) => i.produto.id === produtoId)?.quantidade || 0;

  const limpar = () => setItens([]);

  // Substitui o carrinho pelos itens de um pedido/orçamento carregado.
  const carregar = (novos) => setItens(novos);

  const resumo = useMemo(() => {
    const subtotal = itens.reduce((soma, i) => {
      const preco = i.precoUnitario != null && i.precoUnitario !== "" ? lerNumero(i.precoUnitario) : i.produto.precoVenda;
      return soma + preco * (i.produto.unidadesPacote || 1) * i.quantidade;
    }, 0);
    return { subtotal, quantidade: itens.length, licenciado: itens.some((i) => i.produto.licenciado) };
  }, [itens]);

  return (
    <CartContext.Provider
      value={{ itens, bloqueio, definirQuantidade, liberarSemEstoque, liberadoDe, definirPreco, quantidadeDe, limpar, carregar, reabertura, reabrirPedido, encerrarReabertura, ...resumo }}
    >
      {children}
    </CartContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useCart = () => useContext(CartContext);
