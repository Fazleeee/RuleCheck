/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      screens: {
        xs: '390px',
      },
      colors: {
        canvas: 'var(--color-bg-canvas)',
        surface: 'var(--color-bg-surface)',
        elevated: 'var(--color-bg-elevated)',
        muted: 'var(--color-bg-muted)',
        overlay: 'var(--color-bg-overlay)',
        subtle: 'var(--color-border-subtle)',
        strong: 'var(--color-border-strong)',
        fg: {
          primary: 'var(--color-fg-primary)',
          secondary: 'var(--color-fg-secondary)',
          muted: 'var(--color-fg-muted)',
          inverse: 'var(--color-fg-inverse)',
        },
        primary: {
          DEFAULT: 'var(--color-primary)',
          hover: 'var(--color-primary-hover)',
          subtle: 'var(--color-primary-subtle)',
          border: 'var(--color-primary-border)',
          fg: 'var(--color-on-primary)',
        },
        accent: {
          DEFAULT: 'var(--color-accent)',
          hover: 'var(--color-accent-hover)',
          subtle: 'var(--color-accent-subtle)',
          border: 'var(--color-accent-border)',
          fg: 'var(--color-on-accent)',
        },
        profit: {
          DEFAULT: 'var(--color-profit)',
          strong: 'var(--color-profit-strong)',
          bg: 'var(--color-profit-bg)',
          border: 'var(--color-profit-border)',
        },
        loss: {
          DEFAULT: 'var(--color-loss)',
          strong: 'var(--color-loss-strong)',
          bg: 'var(--color-loss-bg)',
          border: 'var(--color-loss-border)',
        },
        warning: {
          DEFAULT: 'var(--color-warning)',
          bg: 'var(--color-warning-bg)',
          border: 'var(--color-warning-border)',
        },
        info: {
          DEFAULT: 'var(--color-info)',
          bg: 'var(--color-info-bg)',
          border: 'var(--color-info-border)',
        },
        ring: 'var(--color-focus-ring)',
      },
      fontFamily: {
        sans: ['var(--font-sans)'],
        mono: ['var(--font-mono)'],
      },
      borderRadius: {
        xs: 'var(--radius-xs)',
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
        pill: 'var(--radius-pill)',
      },
      boxShadow: {
        sm: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        xl: 'var(--shadow-xl)',
      },
      maxWidth: {
        shell: 'var(--layout-max-width)',
      },
      height: {
        'chart-price': 'var(--chart-price-height)',
        'chart-equity': 'var(--chart-equity-height)',
      },
      maxHeight: {
        'trades-table': 'var(--table-max-height)',
      },
    },
  },
  plugins: [],
};
