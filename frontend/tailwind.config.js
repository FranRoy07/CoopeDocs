/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    './index.html',
    './src/**/*.{html,tsx,js}',
  ],
  theme: {
    extend: {
      colors: {
        coope: {
          950: '#0b0d17',
          900: '#121621',
          800: '#1e2332',
          700: '#2a3142',
          600: '#363d53',
          500: '#424a60',
          400: '#4e5670',
          300: '#5a6380',
          200: '#667094',
          100: '#727da4',
          50: '#7e89b0',
        }
      }
    },
  },
  plugins: [],
}
