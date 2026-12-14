import { useEffect } from "react";
import { useCart } from "../contexts/CartContext";
import { useToast } from "./ui";

// Mostra o aviso quando alguém tenta misturar itens licenciados com outros no
// carrinho (o carrinho não aceita).
export default function AvisoCarrinho() {
  const { bloqueio } = useCart();
  const toast = useToast();
  useEffect(() => {
    if (bloqueio) toast({ titulo: bloqueio.titulo, descricao: bloqueio.descricao, tipo: "aviso", duracao: 7000 });
  }, [bloqueio, toast]);
  return null;
}
