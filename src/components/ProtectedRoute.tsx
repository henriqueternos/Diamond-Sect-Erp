import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { ModuleKey } from "../types";

export function ProtectedRoute({
  children,
  requiredModule,
  adminOnly,
}: {
  children: React.ReactNode;
  requiredModule?: ModuleKey;
  /** Só o perfil Administrador entra (ex.: Banco de dados). */
  adminOnly?: boolean;
}) {
  const { isAuthenticated, loading, can, isAdmin } = useAuth();

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-ink-900 text-mist-500">
        Carregando...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (adminOnly && !isAdmin) {
    return (
      <div className="h-screen flex items-center justify-center bg-ink-900 text-mist-500">
        Somente administradores podem acessar esta área.
      </div>
    );
  }

  if (requiredModule && !can(requiredModule, "view")) {
    return (
      <div className="h-screen flex items-center justify-center bg-ink-900 text-mist-500">
        Você não tem permissão para acessar este módulo.
      </div>
    );
  }

  return <>{children}</>;
}
