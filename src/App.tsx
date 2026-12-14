import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { useAuth } from './hooks/useAuth';
import { supabase } from './lib/supabase';
import LoginPage from './modules/auth/LoginPage';
import NuevaContrasenaPage from './modules/auth/NuevaContrasenaPage';
import { AppLayout } from './components/layout/AppLayout';
import { ErrorBoundary } from './components/layout/ErrorBoundary';
import { useEsMobil } from './hooks/useEsMobil';
import { quiereCrmCompletoEnMovil } from './lib/crmCompletoMovil';
import { esTelefono } from './lib/sesionTelefono';
import { huellaActivada, MINUTOS_SIN_BLOQUEO } from './lib/bloqueoHuella';
import PantallaBloqueo from './modules/auth/PantallaBloqueo';

const CLAVE_FECHA_SESION = 'crm_sesion_fecha';

// En móvil la pantalla principal es la de acciones rápidas (/rapido), no la Home del CRM
// (Gabriel, 2026-09-25) — salvo que se haya pulsado "Ir al CRM completo" (ver crmCompletoMovil.ts).
function InicioSegunDispositivo() {
  const esMobil = useEsMobil();
  if (esMobil && !quiereCrmCompletoEnMovil()) return <Navigate to="/rapido" replace />;
  return <InicioPage />;
}

function fechaLocalHoy() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function msHastaProximaMedianoche() {
  const ahora = new Date();
  const medianoche = new Date(
    ahora.getFullYear(),
    ahora.getMonth(),
    ahora.getDate() + 1,
    0,
    0,
    0,
    0,
  );
  return medianoche.getTime() - ahora.getTime();
}

const InicioPage = lazy(() => import('./modules/visitas/InicioPage'));
const RapidoPage = lazy(() => import('./modules/rapido/RapidoPage'));
const VisitasPage = lazy(() => import('./modules/visitas/VisitasPage'));
const SolicitudesPage = lazy(() => import('./modules/solicitudes/SolicitudesPage'));
const CalendarioPage = lazy(() => import('./modules/visitas/CalendarioPage'));
const VisitaDetallePage = lazy(() => import('./modules/visitas/VisitaDetallePage'));
const VisitaReprogramarPage = lazy(() => import('./modules/visitas/VisitaReprogramarPage'));
const ClientesPage = lazy(() => import('./modules/clientes/ClientesPage'));
const ClienteDetallePage = lazy(() => import('./modules/clientes/ClienteDetallePage'));
const PipelinePage = lazy(() => import('./modules/pipeline/PipelinePage'));
const PlanningObraPage = lazy(() => import('./modules/planning/PlanningObraPage'));
const GaleriaPage = lazy(() => import('./modules/galeria/GaleriaPage'));
const GaleriaDetallePage = lazy(() => import('./modules/galeria/GaleriaDetallePage'));
const GaleriaNuevaPage = lazy(() => import('./modules/galeria/GaleriaNuevaPage'));
const PresupuestosPage = lazy(() => import('./modules/finanzas/presupuestos/PresupuestosPage'));
const FacturasPage = lazy(() => import('./modules/finanzas/facturas/FacturasPage'));
const GastosPage = lazy(() => import('./modules/finanzas/gastos/GastosPage'));
const ProveedoresPage = lazy(() => import('./modules/finanzas/proveedores/ProveedoresPage'));
const LibroIngresosPage = lazy(() => import('./modules/contabilidad/LibroIngresosPage'));
const ComisionesPage = lazy(() => import('./modules/contabilidad/ComisionesPage'));
const ResultadoPage = lazy(() => import('./modules/contabilidad/ResultadoPage'));
const BancoPage = lazy(() => import('./modules/contabilidad/BancoPage'));
const LibroDiarioPage = lazy(() => import('./modules/contabilidad/LibroDiarioPage'));
const LibroMayorPage = lazy(() => import('./modules/contabilidad/LibroMayorPage'));
const OperacionesDiversasPage = lazy(() => import('./modules/contabilidad/OperacionesDiversasPage'));
const CierreMensualPage = lazy(() => import('./modules/contabilidad/CierreMensualPage'));
const ContabilidadLayout = lazy(() => import('./modules/contabilidad/ContabilidadLayout'));
const FiscalidadPage = lazy(() => import('./modules/fiscalidad/FiscalidadPage'));
const ConfiguracionPage = lazy(() => import('./modules/configuracion/ConfiguracionPage'));
const ConstructorPlantillasPage = lazy(
  () => import('./modules/configuracion/ConstructorPlantillasPage'),
);
const ConstructorPlanningPage = lazy(
  () => import('./modules/configuracion/ConstructorPlanningPage'),
);
const ConstructorPortadaPage = lazy(() => import('./modules/configuracion/ConstructorPortadaPage'));
const DashboardHubPage = lazy(() => import('./modules/dashboard/DashboardHubPage'));
const PapeleraPage = lazy(() => import('./modules/papelera/PapeleraPage'));
const PerfilPage = lazy(() => import('./modules/perfil/PerfilPage'));
const AvatarGaleriaPage = lazy(() => import('./modules/perfil/AvatarGaleriaPage'));
const MensajeriaPage = lazy(() => import('./modules/mensajeria/MensajeriaPage'));

// La antigua página de medios de la galería (/galeria/:id/media) se fundió en la ficha (v2, 2026-10-10).
function RedirigirAFichaGaleria() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/galeria/${id}`} replace />;
}

export default function App() {
  const { session, loading, recuperandoContrasena, contrasenaActualizada } = useAuth();

  // Cierre de sesión forzado a medianoche (hora local) — Gabriel no quiere sesiones abiertas de
  // forma indefinida. Comprueba al cargar (si la fecha guardada ya no es hoy, expulsa al momento —
  // cubre el caso de un dispositivo cerrado que pasó la medianoche sin la app abierta) y programa
  // además un cierre en cuanto llegue la próxima medianoche si la pestaña sigue abierta.
  // En el teléfono no se aplica: allí la sesión queda abierta (ver sesionTelefono.ts).
  // scope 'local': cierra solo ESTE dispositivo. Sin él, supabase-js revoca todas las sesiones del
  // usuario y el cierre de medianoche del ordenador tumbaba también la del teléfono (auditoría
  // 2026-10-01).
  useEffect(() => {
    if (!session || esTelefono()) return;
    const hoy = fechaLocalHoy();
    const fechaGuardada = localStorage.getItem(CLAVE_FECHA_SESION);
    if (fechaGuardada && fechaGuardada !== hoy) {
      localStorage.removeItem(CLAVE_FECHA_SESION);
      void supabase.auth.signOut({ scope: 'local' });
      return;
    }
    localStorage.setItem(CLAVE_FECHA_SESION, hoy);

    const timeoutId = setTimeout(() => {
      localStorage.removeItem(CLAVE_FECHA_SESION);
      void supabase.auth.signOut({ scope: 'local' });
    }, msHastaProximaMedianoche());

    return () => clearTimeout(timeoutId);
  }, [session]);

  // Desbloqueo con huella en el teléfono (ver bloqueoHuella.ts): al abrir la app y al volver tras más
  // de MINUTOS_SIN_BLOQUEO en segundo plano. Tras un login con contraseña no se pide.
  const [bloqueado, setBloqueado] = useState(() => esTelefono() && huellaActivada());
  useEffect(() => {
    if (!loading && !session) setBloqueado(false);
  }, [loading, session]);
  useEffect(() => {
    if (!esTelefono()) return;
    let ocultaDesde: number | null = null;
    const alCambiarVisibilidad = () => {
      if (document.visibilityState === 'hidden') {
        ocultaDesde = Date.now();
        return;
      }
      if (
        ocultaDesde !== null &&
        Date.now() - ocultaDesde > MINUTOS_SIN_BLOQUEO * 60_000 &&
        huellaActivada()
      ) {
        setBloqueado(true);
      }
      ocultaDesde = null;
    };
    document.addEventListener('visibilitychange', alCambiarVisibilidad);
    return () => document.removeEventListener('visibilitychange', alCambiarVisibilidad);
  }, []);

  if (loading) return null;

  if (recuperandoContrasena) return <NuevaContrasenaPage onListo={contrasenaActualizada} />;

  if (!session) return <LoginPage />;

  // La pantalla de bloqueo va como capa encima de la app, no en su lugar: así un formulario a medio
  // rellenar no se pierde al salir a otra app más de 5 minutos (auditoría 2026-10-01).
  return (
    <>
      {bloqueado && (
        <div className="fixed inset-0 z-[1000] overflow-auto">
          <PantallaBloqueo onDesbloqueado={() => setBloqueado(false)} />
        </div>
      )}
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          {/* Fuera de AppLayout a propósito: en el móvil es la pantalla principal, sin menú lateral ni
            barra superior del CRM — solo sus acciones y un botón para ir al CRM completo. */}
          {/* Suspense + ErrorBoundary propios: al estar fuera de AppLayout no tenía ninguno, y un fallo
            al cargar su código (típico justo después de un despliegue) dejaba el móvil en blanco. */}
          <Route
            path="/rapido"
            element={
              <ErrorBoundary>
                <Suspense fallback={<div className="min-h-screen bg-[#f4f4f2]" />}>
                  <RapidoPage />
                </Suspense>
              </ErrorBoundary>
            }
          />
          <Route element={<AppLayout />}>
            <Route path="/" element={<InicioSegunDispositivo />} />
            <Route path="/visitas" element={<VisitasPage />} />
            <Route path="/solicitudes" element={<Navigate to="/solicitudes/hoy" replace />} />
            <Route path="/solicitudes/:tab" element={<SolicitudesPage />} />
            <Route path="/calendario" element={<CalendarioPage />} />
            <Route path="/visitas/:id" element={<VisitaDetallePage />} />
            <Route path="/visitas/:id/reprogramar" element={<VisitaReprogramarPage />} />
            <Route path="/clientes" element={<ClientesPage />} />
            <Route path="/clientes/:id" element={<ClienteDetallePage />} />
            <Route path="/pipeline" element={<PipelinePage />} />
            <Route path="/planning-obra" element={<PlanningObraPage />} />
            <Route path="/galeria" element={<GaleriaPage />} />
            <Route path="/galeria/nueva" element={<GaleriaNuevaPage />} />
            <Route path="/galeria/:id" element={<GaleriaDetallePage />} />
            <Route path="/galeria/:id/media" element={<RedirigirAFichaGaleria />} />
            <Route path="/finanzas/presupuestos" element={<PresupuestosPage />} />
            <Route path="/finanzas/facturas" element={<FacturasPage />} />
            <Route path="/finanzas/proveedores" element={<ProveedoresPage />} />
            <Route element={<ContabilidadLayout />}>
              <Route path="/contabilidad/ingresos" element={<LibroIngresosPage />} />
              <Route path="/contabilidad/comisiones" element={<ComisionesPage />} />
              <Route path="/contabilidad/gastos" element={<GastosPage />} />
              <Route path="/contabilidad/resultado" element={<ResultadoPage />} />
              <Route path="/contabilidad/banco" element={<BancoPage />} />
              <Route path="/contabilidad/diario" element={<LibroDiarioPage />} />
              <Route path="/contabilidad/mayor" element={<LibroMayorPage />} />
              <Route path="/contabilidad/operaciones" element={<OperacionesDiversasPage />} />
              <Route path="/contabilidad/cierre-mensual" element={<CierreMensualPage />} />
            </Route>
            <Route path="/fiscalidad" element={<Navigate to="/fiscalidad/inicio" replace />} />
            <Route path="/contabilidad/asistente-iva" element={<Navigate to="/fiscalidad/tva" replace />} />
            <Route path="/fiscalidad/:tab" element={<FiscalidadPage />} />
            <Route path="/dashboard" element={<DashboardHubPage />} />
            <Route path="/papelera" element={<PapeleraPage />} />
            <Route path="/configuracion" element={<ConfiguracionPage />} />
            <Route path="/configuracion/plantillas" element={<ConstructorPlantillasPage />} />
            <Route path="/configuracion/planning" element={<ConstructorPlanningPage />} />
            <Route path="/configuracion/portada" element={<ConstructorPortadaPage />} />
            <Route path="/perfil" element={<PerfilPage />} />
            <Route path="/perfil/avatares" element={<AvatarGaleriaPage />} />
            <Route path="/mensajeria" element={<MensajeriaPage />} />
            {/* Red de seguridad: una ruta que no existe dejaba la pantalla entera en blanco (caso real
              2026-09-26: la notificación de gastos apuntaba a /finanzas/gastos, que nunca existió). */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </>
  );
}
