// Recesso de fim de ano (datas no fuso de Brasília). Fora do período nada
// aparece; para o próximo ano é só trocar as datas aqui.
export const RECESSO = {
  id: "2026-2027",
  inicio: "2026-12-18", // aviso aparece a partir deste dia
  fim: "2027-01-05", // último dia do aviso (dia da volta)
  corteTexto: "17/12",
  voltaTexto: "05/01/2027",
};

const hojeBrasilia = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export const emRecesso = () => {
  const hoje = hojeBrasilia();
  return hoje >= RECESSO.inicio && hoje <= RECESSO.fim;
};
