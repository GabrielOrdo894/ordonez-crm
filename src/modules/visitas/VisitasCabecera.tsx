import { useMemo } from 'react';
import { NavLink } from 'react-router-dom';
import { CalendarDays, List, Plus } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { hoyLocalIso } from '../../lib/fechas';
import { confirmacionCliente, estadoVisible, lunesDe, rangoSemana, resumenSemana } from './semanaVisitas';
import type { Visita } from './types';

const MESES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

type Props = {
  visitas: Visita[];
  /** Lunes de la semana que resumen los KPI (la del calendario; en la tabla, la actual). */
  lunes?: string;
  onNuevaVisita: () => void;
};

// Cabecera común de Visitas y Calendario (propuesta 9): título, selector Tabla / Calendario, botón de
// nueva visita y franja de KPI con el reparto FR / ES de la semana.
export function VisitasCabecera({ visitas, lunes, onNuevaVisita }: Props) {
  const hoy = hoyLocalIso();
  const lunesActual = lunesDe(hoy);
  const semana = lunes ?? lunesActual;

  const kpi = useMemo(() => {
    const conFecha = visitas.filter((v) => v.fecha_visita);
    const pendientes = conFecha.filter((v) => estadoVisible(v.estado) === 'Pendiente');
    return {
      hoy: conFecha.filter((v) => v.fecha_visita === hoy && estadoVisible(v.estado) !== 'Cancelada').length,
      semana: resumenSemana(conFecha, semana),
      pendientes: pendientes.length,
      conConfirmacion: pendientes.filter((v) => confirmacionCliente(v).tipo === 'enviada').length,
      programadas: pendientes.filter((v) => confirmacionCliente(v).tipo === 'programada').length,
    };
  }, [visitas, hoy, semana]);

  const pestana = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-1.5 px-4 py-1.5 rounded-sm text-sm font-medium ${isActive ? 'bg-brand text-white' : 'text-gray-600 hover:text-gray-900'}`;

  return (
    <div className="mb-4">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <h2 className="text-2xl font-semibold tracking-tight text-gray-900">
          Visitas <span className="font-normal text-gray-400">· {MESES_LARGO[new Date(`${hoy}T00:00:00`).getMonth()]}</span>
        </h2>
        <div className="flex items-center gap-2.5 flex-wrap">
          <nav className="inline-flex gap-1 rounded-sm border border-gray-200 bg-surface p-1" aria-label="Vista de visitas">
            <NavLink to="/visitas" end className={pestana}>
              <List size={15} /> Tabla
            </NavLink>
            <NavLink to="/calendario" className={pestana}>
              <CalendarDays size={15} /> Calendario
            </NavLink>
          </nav>
          <Button onClick={onNuevaVisita} className="flex items-center gap-1.5">
            <Plus size={15} /> Nueva visita
          </Button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 md:grid-cols-4 rounded-sm border border-gray-200 bg-surface">
        <Celda etiqueta="Hoy" valor={kpi.hoy} detalle="visitas" />
        <Celda
          etiqueta={semana === lunesActual ? 'Esta semana' : `Semana ${rangoSemana(semana)}`}
          valor={kpi.semana.total}
          detalle={`${kpi.semana.fr} en francés · ${kpi.semana.es} en español`}
        />
        <Celda etiqueta="Pendientes" valor={kpi.pendientes} detalle={`${kpi.conConfirmacion} con confirmación enviada`} />
        <Celda etiqueta="Confirmación programada" valor={kpi.programadas} detalle="sale en horario 08:00–18:30" />
      </div>
    </div>
  );
}

function Celda({ etiqueta, valor, detalle }: { etiqueta: string; valor: number; detalle: string }) {
  return (
    <div className="px-4 py-3 border-gray-200 [&:not(:first-child)]:border-l max-md:[&:nth-child(3)]:border-l-0 max-md:[&:nth-child(n+3)]:border-t">
      <p className="text-[10.5px] uppercase tracking-wide text-gray-400">{etiqueta}</p>
      <p className="mt-0.5">
        <span className="text-2xl font-semibold tabular-nums text-gray-900">{valor}</span>
        <span className="ml-1.5 text-xs text-gray-600">{detalle}</span>
      </p>
    </div>
  );
}
