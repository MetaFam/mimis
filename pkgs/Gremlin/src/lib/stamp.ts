/** The ISO time `at` for people, in their own zone: `2026/01/02@03:04:05`. */
export const stampOf = (at: string) => (
  new Date(at).toLocaleString('sv-SE').replace(/-/g, '/').replace(' ', '@')
)
