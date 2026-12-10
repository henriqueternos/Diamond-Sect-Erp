// Guia de medidas: para trocar uma imagem, substitua o arquivo em src/assets/ajuda.
import img_busto from "../assets/ajuda/busto.webp";
import img_abaixo_busto from "../assets/ajuda/abaixo-busto.webp";
import img_cintura from "../assets/ajuda/cintura.webp";
import img_quadril from "../assets/ajuda/quadril.webp";
import img_quadril_baixo from "../assets/ajuda/quadril-baixo.webp";
import img_saia_frente from "../assets/ajuda/saia-frente.webp";
import img_saia_costas from "../assets/ajuda/saia-costas.webp";
import img_punho from "../assets/ajuda/punho.webp";
import img_sobra_forro from "../assets/ajuda/sobra-forro.webp";
import img_traseira_paleto from "../assets/ajuda/traseira-paleto.webp";
import img_barra from "../assets/ajuda/barra.webp";
import img_comprimento_calca from "../assets/ajuda/comprimento-calca.webp";
import img_cintura_calca from "../assets/ajuda/cintura-calca.webp";

export const GUIDE_GROUPS = [
  { group: "Vestido", guides: [
    { id: "busto", title: "Busto", image: img_busto },
    { id: "abaixo-busto", title: "Abaixo do busto", image: img_abaixo_busto },
    { id: "cintura", title: "Cintura", image: img_cintura },
    { id: "quadril", title: "Quadril", image: img_quadril },
    { id: "quadril-baixo", title: "Quadril baixo", image: img_quadril_baixo },
    { id: "saia-frente", title: "Altura da saia (frente)", image: img_saia_frente },
    { id: "saia-costas", title: "Altura da saia (costas)", image: img_saia_costas },
  ] },
  { group: "Paletó", guides: [
    { id: "punho", title: "Altura do punho", image: img_punho },
    { id: "sobra-forro", title: "Sobra interna e forro", image: img_sobra_forro },
    { id: "traseira-paleto", title: "Traseira do paletó", image: img_traseira_paleto },
  ] },
  { group: "Calça social", guides: [
    { id: "barra", title: "Altura da barra", image: img_barra },
    { id: "comprimento-calca", title: "Comprimento da calça", image: img_comprimento_calca },
    { id: "cintura-calca", title: "Medida da cintura", image: img_cintura_calca },
  ] },
];

/** Campo do pedido → guias que o botão "i" abre. Campos sem guia não mostram o botão. */
export const FIELD_GUIDES: Record<string, string[]> = {
  busto: ["busto"],
  abaixoBusto: ["abaixo-busto"],
  cintura: ["cintura"],
  quadril: ["quadril", "quadril-baixo"],
  saiaFrente: ["saia-frente"],
  saiaCostas: ["saia-costas"],
  punho: ["punho", "sobra-forro"],
  calcaAltura: ["comprimento-calca", "barra"],
  calcaCintura: ["cintura-calca"],
  backAdjust: ["traseira-paleto"],
};
