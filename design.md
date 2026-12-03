# 3. TOUCHFLOW DESIGN SYSTEM

Please map these design tokens to Tailwind CSS configuration (e.g., `tailwind.config.ts`) and apply them strictly across all components.



## Colors

- Primary (#3B82F6): Blue -- main actions, navigation active

- Secondary (#F97171): Coral -- accent highlights, notifications

- Tertiary (#34D399): Mint -- success, confirmations

- Background (#FFFFFF): Page background

- Surface (#F9FAFB): Cards, sheet backgrounds

- Success (#34D399): Completed actions, valid input

- Warning (#FBBF24): Cautionary alerts, pending

- Error (#EF4444): Form errors, destructive state

- Info (#3B82F6): Informational banners, tips



## Typography

- Headline Font: Figtree

- Body Font: DM Sans

- Mono Font: Roboto Mono

Configure these via Next.js `next/font/google` and map them to Tailwind sans and mono families. Ensure legible sizing on mobile (e.g., body 15px/24px line height).



## Spacing & Target Size

- Minimum touch target for all interactive elements (buttons, checkboxes, list rows) is 44px (minimum height 48px for inputs).

- Base unit: 6px scale (6/12/18/24/30/36/48/60/72).



## Border Radius

- Small (8px): Chips, small badges (Tailwind `rounded-lg`)

- Medium (12px): Inputs, small cards (Tailwind `rounded-xl`)

- Large (16px): Cards, sheets, modals (Tailwind `rounded-2xl`)

- XL (24px): Bottom sheets, large containers (Tailwind `rounded-3xl`)

- Full (9999px): FAB buttons, pill shapes (Tailwind `rounded-full`)



## Elevation & Shadows

- Subtle: Gentle 1px vertical, 3px blur, black at 6% opacity. Cards at rest.

- Medium: Moderate 4px vertical, 12px blur, black at 8% opacity. Elevated cards, FABs.

- Large: Pronounced 8px vertical, 24px blur, black at 12% opacity. Modals.



## Component Styling Directives

- **Buttons:** Primary (Blue fill, white text, no border), Secondary (Light gray fill, blue text), Ghost (Transparent fill, gray text), Destructive (Red fill, white text). All minimum 44px touch target.

- **Cards:** Default (Light surface #F9FAFB, 16px rounded, 18px padding, subtle shadow).

- **Inputs:** 48px height, 12px radius. Default border #E5E7EB, focus border #3B82F6 with 3px blue ring.

- **Lists:** Row min-height 52px, 1px #F3F4F6 divider. Active row gets light blue background and 3px blue left accent.
