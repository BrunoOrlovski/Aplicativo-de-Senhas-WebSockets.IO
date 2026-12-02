/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      keyframes: {
        'call-pulse': {
          '0%, 100%': { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(16, 185, 129, 0.7)' },
          '50%': { transform: 'scale(1.015)', boxShadow: '0 0 40px 10px rgba(16, 185, 129, 0.35)' },
        },
      },
      animation: {
        'call-pulse': 'call-pulse 1.2s ease-in-out 3',
      },
    },
  },
  plugins: [],
};
