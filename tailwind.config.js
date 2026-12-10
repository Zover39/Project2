/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        slate: {
          50: '#f7f9f6',
          100: '#edf2ed',
          200: '#dce5dd',
          300: '#c4d1c7',
          400: '#91a397',
          500: '#687b70',
          600: '#4d6054',
          700: '#36483e',
          800: '#25362d',
          900: '#192820',
          950: '#101a15'
        },
        indigo: {
          50: '#eff8f5',
          100: '#d9eee8',
          200: '#b7dfd3',
          300: '#8ac8b5',
          400: '#5aa990',
          500: '#328a71',
          600: '#1c745f',
          700: '#145e50',
          800: '#104d43',
          900: '#0c3f37',
          950: '#082d28'
        }
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
