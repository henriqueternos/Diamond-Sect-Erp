/** @type {import('tailwindcss').Config} */

// Cada cor aponta para uma variável CSS (definida em src/index.css, uma vez
// para o tema claro e outra para o escuro). Os nomes dos tokens
// (ink/mist/diamond/silver/steel/champagne) continuam os mesmos de antes —
// por isso nenhuma tela precisou trocar de classe: só o VALOR de cada token
// muda quando o tema muda. O "<alpha-value>" mantém funcionando as classes
// com transparência, como bg-diamond/10 ou border-silver-soft/60.
const token = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: token("ink-900"),
          900: token("ink-900"), // fundo da página
          800: token("ink-800"), // fundo de cartões/menu
          700: token("ink-700"), // fundo de campos e hover
          600: token("ink-600"), // bordas
          500: token("ink-500"), // bordas mais fortes / anel de foco
        },
        mist: {
          100: token("mist-100"), // texto principal
          300: token("mist-300"), // rótulos e texto secundário forte
          500: token("mist-500"), // texto secundário
          700: token("mist-700"), // texto bem discreto / placeholder
        },
        // "diamond" = cor de ação/marca (botões, links, seleção).
        // No claro é grafite; no escuro vira prata clara.
        diamond: {
          DEFAULT: token("diamond"),
          soft: token("diamond-soft"),
          dim: token("diamond-dim"),
        },
        // Texto que fica POR CIMA de bg-diamond (branco no claro, grafite no escuro).
        "on-diamond": token("on-diamond"),
        silver: {
          DEFAULT: token("silver"),
          soft: token("silver-soft"),
          dim: token("silver-dim"),
        },
        // "steel" = azul-aço, usado em estados informativos e como destaque.
        steel: {
          DEFAULT: token("steel"),
          soft: token("steel-soft"),
          dim: token("steel-dim"),
        },
        champagne: {
          DEFAULT: token("champagne"),
          soft: token("champagne-soft"),
          dim: token("champagne-dim"),
        },
        danger: token("danger"),
        success: token("success"),
        warn: token("warn"),
      },
      fontFamily: {
        display: ["'Manrope'", "sans-serif"],
        body: ["'Manrope'", "sans-serif"],
        marca: ["'Sora'", "'Manrope'", "sans-serif"],
      },
      boxShadow: {
        card: "var(--shadow-card)",
        pop: "var(--shadow-pop)",
      },
    },
  },
  plugins: [],
};
