import { useEffect, useState } from "react";

// Temporada e liga/desliga dos efeitos de Natal (ver components/Natal.jsx).
const CHAVE = "girakids_natal_desligado";

export const temporadaDeNatal = (hoje = new Date()) => {
  const mes = hoje.getMonth();
  const dia = hoje.getDate();
  return mes === 11 || (mes === 0 && dia <= 6);
};

const lerDesligado = () => {
  try {
    return localStorage.getItem(CHAVE) === "1";
  } catch {
    return false;
  }
};

export const reduzirMovimento = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Estado compartilhado (o botão do cabeçalho liga/desliga a neve e as luzes).
const ouvintes = new Set();
let desligado = lerDesligado();
const definirDesligado = (valor) => {
  desligado = valor;
  try {
    localStorage.setItem(CHAVE, valor ? "1" : "0");
  } catch {
    // sem armazenamento: vale só nesta visita
  }
  ouvintes.forEach((f) => f(valor));
};

export const useNatal = () => {
  const [off, setOff] = useState(desligado);
  useEffect(() => {
    ouvintes.add(setOff);
    return () => ouvintes.delete(setOff);
  }, []);
  return { ativo: temporadaDeNatal() && !off, temporada: temporadaDeNatal(), alternar: () => definirDesligado(!off) };
};

