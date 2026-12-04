import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("profile", "routes/profile.tsx", [
    index("routes/profile.index.tsx"),
    route("account", "routes/profile.account.tsx"),
    route("appearance", "routes/profile.appearance.tsx"),
    route("preferences", "routes/profile.preferences.tsx"),
  ]),
  route("library/:mode", "routes/library.tsx"),
  route("services", "routes/services.tsx"),
  route("login", "routes/login.tsx"),
  route("reset-password", "routes/reset-password.tsx"),
  route("about", "routes/about.tsx"),
  route("title/:id", "routes/title.tsx"),
  route("request", "routes/request.tsx"),
  route("api/titles", "routes/api.titles.ts"),
  route("api/search/semantic", "routes/api.search.semantic.ts"),
  route("api/auth/*", "routes/api.auth.ts"),
  route("api/profile", "routes/api.profile.ts"),
] satisfies RouteConfig;
