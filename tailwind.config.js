module.exports = {
  darkMode: 'class',
  content: [
    "./src/**/*.{html,ts}",
    "./projects/**/*.{html,ts}",
    "./src/app/shared/**/*.{html,ts}",
  ],
  theme: {
    extend: {
      colors: {
        dashui: {
          primary: '#8b61f3',
        }
      },
      boxShadow: {
        'toast-lg': '0 4px 10px rgba(0,0,0,0.1)',
      },
      keyframes: {
        slideIn: {
          '0%': { opacity: '0', transform: 'translateX(30px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        fadeOut: {
          '0%': { opacity: '1', transform: 'translateX(0)' },
          '100%': { opacity: '0', transform: 'translateX(30px)' },
        }
      },
      animation: {
        // animation 'toast' combine slideIn (0.3s) + fadeOut (starts at 3s)
        toast: 'slideIn 0.3s ease, fadeOut 0.3s ease 3s forwards',
      },
    }
  },
  plugins: [
    require('@tailwindcss/forms'),
  ],
}
