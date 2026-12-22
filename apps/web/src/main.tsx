import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { Toaster } from "sonner";
import { ConfirmHost } from "./components/confirm";
import { AuthProvider } from "./utils/auth";
import Account, { TeamAccount } from "./pages/account";
import Admin from "./pages/admin";
import { AdminLook } from "./pages/admin-look";
import { AdminSla } from "./pages/admin-sla";
import { AdminCategories, AdminFeedback, AdminSnippets, AdminTeam } from "./pages/admin-tools";
import ArticlePage from "./pages/article";
import Home from "./pages/home";
import NotFound from "./pages/not-found";
import Redeem from "./pages/redeem";
import Report from "./pages/report";
import Request from "./pages/request";
import Requests from "./pages/requests";

// Public: help, report a problem, request through the personal link. Support team: inbox after signing in.
const router = createBrowserRouter([
  { path: "/", element: <Home /> },
  { path: "/artikel/:slug", element: <ArticlePage /> },
  { path: "/melden", element: <Report /> },
  { path: "/anfragen", element: <Requests /> },
  { path: "/anfragen/:id", element: <Request /> },
  { path: "/anfrage", element: <Request /> },
  { path: "/konto", element: <Account /> },
  { path: "/admin", element: <Admin /> },
  { path: "/admin/bausteine", element: <AdminSnippets /> },
  { path: "/admin/artikel", element: <AdminFeedback /> },
  { path: "/admin/kategorien", element: <AdminCategories /> },
  { path: "/admin/aussehen", element: <AdminLook /> },
  { path: "/admin/sla", element: <AdminSla /> },
  { path: "/admin/team", element: <AdminTeam /> },
  { path: "/admin/konto", element: <TeamAccount /> },
  { path: "/admin/:id", element: <Admin /> },
  { path: "/anmelden", element: <Redeem /> },
  { path: "*", element: <NotFound /> },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <RouterProvider router={router} />
      <Toaster position="bottom-center" />
      <ConfirmHost />
    </AuthProvider>
  </StrictMode>,
);
