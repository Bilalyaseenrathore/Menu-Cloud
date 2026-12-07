import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Spinner } from "./Ui";

export function ProtectedRoute() {
  const { token, admin, ready } = useAuth();
  const location = useLocation();
  const storedToken = localStorage.getItem("menucloud_token");
  if (!ready) return <Spinner label="Verifying administrator session" />;
  if (!token || !storedToken) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return admin?.role === "SUPER_ADMIN" ? <Outlet /> : <Navigate to="/login" replace state={{ from: location.pathname }} />;
}
