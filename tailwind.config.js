/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // Tema claro. Os nomes dos tokens (ink/mist/diamond/champagne) foram
        // mantidos iguais para não precisar mexer em cada tela — só o valor
        // de cada um mudou, então a troca de tema acontece toda aqui.
        ink: {
          DEFAULT: "#F4F5F7",
          900: "#F4F5F7", // fundo da página
          800: "#FFFFFF", // fundo de cartões/menu
          700: "#F1F2F5", // fundo de campos e hover
          600: "#E2E4EA", // bordas
          500: "#C7CCD6", // bordas mais fortes / anel de foco
        },
        mist: {
          100: "#171A21", // texto principal
          300: "#3D4354", // rótulos e texto secundário forte
          500: "#646B7C", // texto secundário
          700: "#9AA0AD", // texto bem discreto / placeholder
        },
        // Marca RIKVEN: grafite + prata escovado (tirado do logotipo).
        // "diamond" = cor de ação/marca (botões, links, seleção) — grafite.
        diamond: {
          DEFAULT: "#2A2F37",
          soft: "#4A515D",
          dim: "#C9CDD4",
        },
        // "silver" = contornos e detalhes metálicos (antes dourados).
        silver: {
          DEFAULT: "#8C929C",
          soft: "#B9BEC6",
          dim: "#E8EAEE",
        },
        // "steel" = azul-aço, só para estados informativos (prova, confirmado…)
        // para que os selos de status continuem distinguíveis entre si.
        steel: {
          DEFAULT: "#2F6FA3",
          soft: "#4E8FC4",
          dim: "#BFD8EC",
        },
        // "champagne" = bronze, usado só como cor de destaque de status.
        champagne: {
          DEFAULT: "#9A6B2F",
          soft: "#B98A4E",
          dim: "#EBDCC3",
        },
        danger: "#D1435B",
        success: "#1E9A5A",
        warn: "#C3821A",
      },
      fontFamily: {
        // Fonte única, legível e de aparência profissional em todo o
        // sistema — inclusive nos títulos, que antes usavam uma serifada
        // decorativa (Cormorant Garamond).
        display: ["'Manrope'", "sans-serif"],
        body: ["'Manrope'", "sans-serif"],
      },
    },
  },
  plugins: [],
};

