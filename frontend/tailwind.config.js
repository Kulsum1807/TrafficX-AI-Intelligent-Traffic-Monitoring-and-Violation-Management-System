/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#070B14",
          900: "#0B111E",
          850: "#101828",
          800: "#151F30",
          700: "#1D2A3F",
          600: "#2A3B54",
        },
        signal: {
          amber: "#F2A93B",
          cyan: "#3ED6D0",
          red: "#EF5B5B",
          green: "#43C98F",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"],
      },
      boxShadow: {
        panel: "0 0 0 1px rgba(255,255,255,0.04), 0 12px 30px -12px rgba(0,0,0,0.6)",
      },
    },
  },
  plugins: [],
};
