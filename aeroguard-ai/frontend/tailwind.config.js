/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#000000",
        neon: "#CCFF00",
      },
      fontFamily: {
        inter: ["Inter", "sans-serif"],
      },
      boxShadow: {
        neon: "0 0 15px #CCFF0055",
        "neon-strong": "0 0 30px #CCFF0080",
      },
      backdropBlur: {
        glass: "20px",
      },
      keyframes: {
        pulseRing: {
          "0%, 100%": { transform: "scale(1)", opacity: "0.55" },
          "50%": { transform: "scale(1.06)", opacity: "1" },
        },
        spinSlow: {
          from: { transform: "rotate(0deg)" },
          to: { transform: "rotate(360deg)" },
        },
      },
      animation: {
        "pulse-ring": "pulseRing 2.2s ease-in-out infinite",
        "spin-slow": "spinSlow 7s linear infinite",
      },
    },
  },
  corePlugins: {
    preflight: false,
  },
  plugins: [],
};
