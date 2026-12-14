import { useLocation } from 'react-router-dom';
import { Menu, Moon, Search, Sun } from 'lucide-react';
import { useTema } from '../../hooks/useTema';

const TITULOS: Record<string, string> = {
  '/': 'Inicio',
  '/visitas': 'Visitas',
  '/calendario': 'Calendario',
  '/clientes': 'Clientes',
  '/pipeline': 'Pipeline',
  '/planning-obra': 'Planning de obra',
  '/galeria': 'Galería',
  '/solicitudes/hoy': 'Solicitudes · Hoy',
  '/solicitudes/entrantes': 'Solicitud de presupuesto',
  '/solicitudes/seguimiento': 'Solicitudes · Seguimiento',
  '/solicitudes/pendientes': 'Pendientes de enviar',
  '/solicitudes/avisos': 'Solicitudes · Avisos',
  '/solicitudes/manual': 'Entrada manual',
  '/solicitudes/asistente': 'Solicitudes · Asistente web',
  '/solicitudes/webs': 'Solicitudes · Webs filiales',
  '/finanzas/presupuestos': 'Presupuestos',
  '/finanzas/facturas': 'Facturas',
  '/finanzas/proveedores': 'Proveedores',
  '/contabilidad/ingresos': 'Libro de Ingresos',
  '/contabilidad/comisiones': 'Comisiones',
  '/contabilidad/gastos': 'Libro de Gastos',
  '/contabilidad/resultado': 'Resultado',
  '/fiscalidad/inicio': 'Fiscalidad · Inicio',
  '/fiscalidad/tva': 'Fiscalidad · TVA',
  '/fiscalidad/resultado': 'Fiscalidad · Resultado e IS',
  '/fiscalidad/sueldo': 'Fiscalidad · Sueldo y URSSAF',
  '/fiscalidad/apartar': 'Fiscalidad · Apartar',
  '/fiscalidad/renta': 'Fiscalidad · Renta del hogar',
  '/fiscalidad/calendario': 'Fiscalidad · Calendario',
  '/fiscalidad/documentos': 'Fiscalidad · Documentos',
  '/dashboard': 'Dashboard',
  '/configuracion': 'Configuración',
  '/configuracion/plantillas': 'Constructor de plantillas',
  '/perfil': 'Mi perfil',
  '/mensajeria': 'Mensajería',
};

type TopbarProps = {
  onAbrirMenu: () => void;
  onAbrirBusqueda: () => void;
};

function BotonModo() {
  const { modoEfectivo, alternarModo } = useTema();
  return (
    <button
      onClick={alternarModo}
      title={modoEfectivo === 'claro' ? 'Activar modo oscuro' : 'Activar modo claro'}
      className="ml-auto shrink-0 text-gray-500 hover:text-gray-800"
    >
      {modoEfectivo === 'claro' ? <Moon size={17} /> : <Sun size={17} />}
    </button>
  );
}

function BotonBusqueda({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      title="Buscar (Ctrl/Cmd+K)"
      className="shrink-0 text-gray-500 hover:text-gray-800"
    >
      <Search size={17} />
    </button>
  );
}

export function Topbar({ onAbrirMenu, onAbrirBusqueda }: TopbarProps) {
  const location = useLocation();

  if (location.pathname === '/') {
    return (
      <header className="md:hidden bg-surface border-b border-gray-200 px-3 py-3 flex items-center gap-3">
        <button onClick={onAbrirMenu} className="text-gray-500 hover:text-gray-800">
          <Menu size={20} />
        </button>
        <BotonBusqueda onClick={onAbrirBusqueda} />
        <BotonModo />
      </header>
    );
  }

  const titulo = TITULOS[location.pathname] ?? '';

  return (
    <header className="bg-surface border-b border-gray-200 px-3 sm:px-6 py-3 flex items-center gap-3">
      <button onClick={onAbrirMenu} className="md:hidden text-gray-500 hover:text-gray-800 shrink-0">
        <Menu size={20} />
      </button>
      <h1 className="text-sm font-semibold text-gray-900 truncate">{titulo}</h1>
      <BotonBusqueda onClick={onAbrirBusqueda} />
      <BotonModo />
    </header>
  );
}
