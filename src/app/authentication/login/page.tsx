"use client";
import { Grid, Box, Card, Button } from "@mui/material";
import { IconLanguage } from "@tabler/icons-react";
// components
import PageContainer from "@/app/(DashboardLayout)/components/container/PageContainer";
import Logo from "@/app/(DashboardLayout)/layout/shared/logo/Logo";
import AuthLogin from "../auth/AuthLogin";
import { useLanguage } from "@/contexts/LanguageContext";

const Login2Content = () => {
  const { isEn, toggleLang, t } = useLanguage();

  return (
    <PageContainer
      title={t("Iniciar Sesión", "Login")}
      description={t("Acceso al panel administrativo de Lilo", "Lilo admin dashboard login")}
    >
      <Box
        sx={{
          position: "relative",
          "&:before": {
            content: '""',
            background: "radial-gradient(#d2f1df, #d3d7fa, #bad8f4)",
            backgroundSize: "400% 400%",
            animation: "gradient 15s ease infinite",
            position: "absolute",
            height: "100%",
            width: "100%",
            opacity: "0.3",
          },
        }}
      >
        <Button
          size="small"
          variant="outlined"
          startIcon={<IconLanguage size={18} />}
          onClick={toggleLang}
          sx={{
            position: "absolute",
            top: 16,
            right: 20,
            zIndex: 2,
            fontWeight: 700,
            borderRadius: 2,
            textTransform: "none",
            bgcolor: "background.paper",
          }}
        >
          {isEn ? "EN 🇺🇸 / ES" : "ES 🇸🇻 / EN"}
        </Button>
        <Grid
          container
          spacing={0}
          justifyContent="center"
          sx={{ height: "100vh" }}
        >
          <Grid
            display="flex"
            justifyContent="center"
            alignItems="center"
            size={{
              xs: 12,
              sm: 12,
              lg: 4,
              xl: 3
            }}>
            <Card
              elevation={9}
              sx={{ p: 4, zIndex: 1, width: "100%", maxWidth: "500px" }}
            >
              <Box display="flex" alignItems="center" justifyContent="center">
                <Logo />
              </Box>
              <AuthLogin />
            </Card>
          </Grid>
        </Grid>
      </Box>
    </PageContainer>
  );
};

const Login2 = () => {
  return <Login2Content />;
};
export default Login2;
