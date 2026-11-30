import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

/**
 * PrimeNG preset aligned with the CSS design tokens in tailwind.css:
 * indigo accent, zinc neutrals, restrained radii. All PrimeNG customisation
 * happens here instead of global CSS overrides.
 */
export const CareerPilotPreset = definePreset(Aura, {
  primitive: {
    borderRadius: { none: '0', xs: '3px', sm: '5px', md: '7px', lg: '10px', xl: '14px' },
  },
  semantic: {
    primary: {
      50: '{indigo.50}',
      100: '{indigo.100}',
      200: '{indigo.200}',
      300: '{indigo.300}',
      400: '{indigo.400}',
      500: '{indigo.500}',
      600: '{indigo.600}',
      700: '{indigo.700}',
      800: '{indigo.800}',
      900: '{indigo.900}',
      950: '{indigo.950}',
    },
    focusRing: { width: '2px', style: 'solid', color: '{primary.color}', offset: '2px' },
    formField: { paddingX: '0.7rem', paddingY: '0.5rem', borderRadius: '{border.radius.md}' },
    colorScheme: {
      light: {
        surface: {
          0: '#ffffff',
          50: '#f7f7f8',
          100: '#f0f0f3',
          200: '#e6e6ea',
          300: '#d4d4da',
          400: '#a1a1aa',
          500: '#71717a',
          600: '#52525b',
          700: '#3f3f46',
          800: '#27272a',
          900: '#18181b',
          950: '#09090b',
        },
        primary: { color: '{indigo.600}', contrastColor: '#ffffff', hoverColor: '{indigo.700}', activeColor: '{indigo.800}' },
        formField: { borderColor: '{surface.200}', hoverBorderColor: '{surface.300}' },
      },
      dark: {
        surface: {
          0: '#ffffff',
          50: '#ededf0',
          100: '#c6c6ce',
          200: '#8f8f9b',
          300: '#64646f',
          400: '#45454f',
          500: '#34343e',
          600: '#26262e',
          700: '#202027',
          800: '#1b1b21',
          900: '#141418',
          950: '#0d0d10',
        },
        primary: { color: '{indigo.400}', contrastColor: '{surface.950}', hoverColor: '{indigo.300}', activeColor: '{indigo.200}' },
        formField: { background: '{surface.900}', borderColor: '{surface.600}', hoverBorderColor: '{surface.500}' },
      },
    },
  },
});
