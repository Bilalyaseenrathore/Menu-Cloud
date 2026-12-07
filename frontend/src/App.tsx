import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { Layout } from "./components/Layout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { RestaurantsPage } from "./pages/RestaurantsPage";
import { CreateRestaurantPage } from "./pages/CreateRestaurantPage";
import { RestaurantDetailsPage } from "./pages/RestaurantDetailsPage";
import { MenuManagementPage } from "./pages/MenuManagementPage";
import { ProfilePage } from "./pages/ProfilePage";
import { PublicMenuPage } from "./pages/PublicMenuPage";
import { ToastProvider } from "./components/Toast";
import { ThemeProvider } from "./components/ThemeContext";

export default function App() {
  return <ThemeProvider><ToastProvider><AuthProvider><BrowserRouter><Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/menu/:slug" element={<PublicMenuPage />} />
    <Route element={<ProtectedRoute />}><Route element={<Layout />}>
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/restaurants" element={<RestaurantsPage />} />
      <Route path="/restaurants/new" element={<CreateRestaurantPage />} />
      <Route path="/restaurants/:id" element={<RestaurantDetailsPage />} />
      <Route path="/menus" element={<MenuManagementPage />} />
      <Route path="/profile" element={<ProfilePage />} />
    </Route></Route>
    <Route path="/" element={<Navigate to="/dashboard" replace />} />
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes></BrowserRouter></AuthProvider></ToastProvider></ThemeProvider>;
}
