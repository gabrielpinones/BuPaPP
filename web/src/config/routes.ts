export const publicRoutes = [
  { path: "/", priority: 1, changeFrequency: "monthly" },
  { path: "/soporte", priority: 0.7, changeFrequency: "monthly" },
  { path: "/eliminar-cuenta", priority: 0.5, changeFrequency: "yearly" },
  { path: "/privacidad", priority: 0.4, changeFrequency: "yearly" },
  { path: "/terminos", priority: 0.4, changeFrequency: "yearly" },
] as const;

export const adminPath = "/admin";
