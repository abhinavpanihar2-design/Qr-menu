/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Plus Jakarta Sans Variable"', 'system-ui', 'sans-serif'] },
      colors: {
        ink: '#09090a', panel: '#131315', panel2: '#1a1a1d', line: '#27272b', mute: '#9a9aa2',
        lime: { DEFAULT: '#e6f53c', dim: '#c9d82f', ink: '#14160a' },
      },
      boxShadow: { glow: '0 0 0 1px rgba(230,245,60,.35), 0 8px 30px -8px rgba(230,245,60,.35)' },
    },
  },
  plugins: [],
};
