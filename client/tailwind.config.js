/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cinema: {
          black: '#050507',
          bg: '#09090D',
          surface: '#111117',
          elevated: '#181820',
          border: 'rgba(255, 255, 255, 0.09)',
          red: '#E50914',
          'red-deep': '#B20710',
          'red-glow': '#FF2934',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        display: ['Outfit', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        'red-glow': '0 0 40px -8px rgba(229, 9, 20, 0.45)',
        'red-sm': '0 0 18px -4px rgba(229, 9, 20, 0.4)',
        'card': '0 24px 60px -20px rgba(0, 0, 0, 0.85)',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fadeInFast: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        pulseSlow: {
          '0%, 100%': { opacity: '0.45', transform: 'scale(1)' },
          '50%': { opacity: '0.75', transform: 'scale(1.06)' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(18px) scale(0.98)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        reactionFloat: {
          '0%': { opacity: '0', transform: 'translateY(10px) scale(0.75)' },
          '20%': { opacity: '1', transform: 'translateY(-10px) scale(1.15)' },
          '100%': { opacity: '0', transform: 'translateY(-130px) scale(0.95)' },
        },
      },
      animation: {
        'fade-in': 'fadeIn 0.55s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'fade-in-fast': 'fadeInFast 0.25s ease-out forwards',
        'pulse-slow': 'pulseSlow 7s ease-in-out infinite',
        'slide-up': 'slideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'reaction-float': 'reactionFloat 1.9s cubic-bezier(0.22, 1, 0.36, 1) forwards',
      },
    },
  },
  plugins: [],
};
