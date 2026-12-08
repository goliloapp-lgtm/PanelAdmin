"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { auth, logout } from "@/utils/auth";
import { hasDashboardAccess } from "@/utils/adminCheck";
import { useLanguage } from "@/contexts/LanguageContext";
import toast from "react-hot-toast";

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [isAuth, setIsAuth] = useState(false);
  const router = useRouter();
  const { t } = useLanguage();

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(async (user) => {
      if (user) {
        try {
          await user.getIdToken(true);
          const adminStatus = await hasDashboardAccess(user.uid);
          if (adminStatus) {
            setIsAuth(true);
          } else {
            toast.error(
              t(
                "Acceso denegado: Se requieren permisos de administrador.",
                "Access denied: Administrator permissions are required."
              )
            );
            setIsAuth(false);
            await logout();
            router.replace("/authentication/login");
          }
        } catch (error) {
          console.error("Error al validar rol de administrador:", error);
          toast.error(
            t(
              "Ocurrió un error al verificar tus permisos.",
              "An error occurred while verifying your permissions."
            )
          );
          setIsAuth(false);
          await logout();
          router.replace("/authentication/login");
        }
      } else {
        setIsAuth(false);
        router.replace("/authentication/login");
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [router, t]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        {t("Cargando administrador...", "Loading administrator...")}
      </div>
    );
  }
  if (!isAuth) return null;

  return <>{children}</>;
}