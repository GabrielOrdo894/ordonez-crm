import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { NavLink } from 'react-router-dom';
import { Building2, Pencil, Copy, Eye, EyeOff, Check, AlertTriangle, FileText, ChevronRight } from 'lucide-react';
import { useToast } from '../../hooks/useToast';
import { useAuth } from '../../hooks/useAuth';
import { guardarConfigDatos } from '../../lib/empresaConfig';
import { notificarCambioConfig } from '../../lib/notificaciones';
import { registrarCambiosConfig, type ParCampo } from '../../lib/registroCambiosConfig';
import { Button } from '../../components/ui/Button';
import {
  BLOQUES,
  CAMPOS,
  ENTIDAD_VACIA,
  PAIS,
  claveDe,
  enmascarar,
  etiquetaLarga,
  type CampoEmpresa,
  type EntidadPais,
  type IdBloque,
  type Pais,
} from './datosEmpresa';
import '../../styles/animaciones-contabilidad-ajustes-clientes.css';

// «Datos de empresa» como ficha de identidad (propuesta 9, 2026-12-13): se lee primero y se edita por bloque
// (Editar → Guardar/Cancelar). Los campos son los mismos de siempre en empresa_config.datos.es / .fr.

function TagPais({ pais }: { pais: Pais }) {
  return (
    <span
      className={`inline-grid place-items-center min-w-[26px] h-5 px-1.5 rounded-[5px] text-[11px] font-bold tracking-wide shrink-0 ${
        pais === 'fr' ? 'bg-brand-dark text-white' : 'bg-surface text-brand-dark ring-[1.5px] ring-inset ring-brand-dark'
      }`}
    >
      {PAIS[pais].tag}
    </span>
  );
}

type Props = {
  es: EntidadPais;
  fr: EntidadPais;
  logoUrl: string;
};

export function DatosEmpresaFicha({ es, fr, logoUrl }: Props) {
  const toast = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [editando, setEditando] = useState<IdBloque | null>(null);
  const [borrador, setBorrador] = useState<{ es: EntidadPais; fr: EntidadPais }>({ es, fr });
  const [visibles, setVisibles] = useState<Record<string, boolean>>({});
  const [guardadoReciente, setGuardadoReciente] = useState<IdBloque | null>(null);
  const raiz = useRef<HTMLElement>(null);

  const datos = { es, fr };
  const valor = (c: CampoEmpresa) => (datos[c.pais][c.clave] ?? '').trim();
  const obligatorios = CAMPOS.filter((c) => !c.opcional);
  const faltan = obligatorios.filter((c) => !valor(c));

  const empezarEdicion = (b: IdBloque, campo?: CampoEmpresa) => {
    setBorrador({ es: { ...es }, fr: { ...fr } });
    setEditando(b);
    setGuardadoReciente(null);
    requestAnimationFrame(() => {
      const sel = campo ? `#in-${claveDe(campo).replace(/\./g, '-')}` : `[data-blq="${b}"] input`;
      const input = raiz.current?.querySelector<HTMLInputElement>(sel);
      input?.focus({ preventScroll: true });
      input?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };

  const guardar = useMutation({
    mutationFn: async (b: IdBloque) => {
      const campos = CAMPOS.filter((c) => c.bloque === b);
      const paises = [...new Set(campos.map((c) => c.pais))];
      const cambiosPais = (p: Pais) =>
        Object.fromEntries(campos.filter((c) => c.pais === p).map((c) => [c.clave, borrador[p][c.clave].trim()]));
      // Merge por campo sobre los datos frescos: guardar el bloque de Contacto no pisa el IBAN que otro
      // usuario acabe de cambiar en Cuentas bancarias.
      await guardarConfigDatos((actuales) =>
        Object.fromEntries(
          paises.map((p) => [p, { ...ENTIDAD_VACIA, ...((actuales[p] ?? {}) as Partial<EntidadPais>), ...cambiosPais(p) }]),
        ),
      );
      const pares: ParCampo[] = campos.map((c) => ({
        ajuste: etiquetaLarga(c),
        antes: datos[c.pais][c.clave],
        despues: borrador[c.pais][c.clave].trim(),
        tipo: c.iban ? 'iban' : undefined,
      }));
      await registrarCambiosConfig(user, 'bloque-datos', pares);
      return b;
    },
    onSuccess: (b) => {
      queryClient.invalidateQueries({ queryKey: ['empresa_config'] });
      queryClient.invalidateQueries({ queryKey: ['config_cambios'] });
      toast.success(`${BLOQUES[b].titulo}: datos guardados`);
      notificarCambioConfig(user, `actualizó los datos de empresa (${BLOQUES[b].titulo.toLowerCase()}) en Configuración.`);
      setEditando(null);
      setGuardadoReciente(b);
      window.setTimeout(() => setGuardadoReciente((g) => (g === b ? null : g)), 1800);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const copiar = (texto: string, etiqueta: string) => {
    navigator.clipboard.writeText(texto).then(
      () => toast.success(`${etiqueta} copiado`),
      () => toast.error('No se pudo copiar al portapapeles'),
    );
  };

  const renderDato = (c: CampoEmpresa) => {
    const k = claveDe(c);
    const idInput = `in-${k.replace(/\./g, '-')}`;
    const cls = `grid gap-1 content-start min-w-0 ${c.ancho ? 'sm:col-span-2' : ''}`;
    if (editando === c.bloque) {
      return (
        <div key={k} className={cls} data-ajuste={k}>
          <label htmlFor={idInput} className="text-xs text-gray-600">
            {c.etiqueta} {c.opcional && <em className="not-italic text-gray-400">(opcional)</em>}
          </label>
          <input
            id={idInput}
            value={borrador[c.pais][c.clave]}
            type={c.clave === 'email' ? 'email' : 'text'}
            onChange={(e) => setBorrador((d) => ({ ...d, [c.pais]: { ...d[c.pais], [c.clave]: e.target.value } }))}
            className="w-full border border-gray-200 rounded-sm px-2.5 py-1.5 text-sm bg-surface focus:border-brand focus:outline-none"
          />
          {c.ayuda && <p className="text-xs text-gray-400">{c.ayuda}</p>}
        </div>
      );
    }
    const v = valor(c);
    const visible = !!visibles[k];
    return (
      <div key={k} className={cls} data-ajuste={k}>
        <span className="text-xs text-gray-500">{c.etiqueta}</span>
        <span className="flex items-center flex-wrap gap-x-2 gap-y-1 min-h-6 min-w-0">
          {!v ? (
            c.opcional ? (
              <span className="text-sm text-gray-400">Sin rellenar (opcional)</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-800 bg-amber-50 rounded px-2 py-0.5">
                <AlertTriangle size={13} /> Falta este dato
              </span>
            )
          ) : (
            <>
              <span className="text-sm font-medium text-gray-900 break-words min-w-0">{c.iban && !visible ? enmascarar(v) : v}</span>
              {c.iban && (
                <button
                  type="button"
                  onClick={() => setVisibles((s) => ({ ...s, [k]: !visible }))}
                  aria-pressed={visible}
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand rounded px-1.5 py-0.5 hover:bg-brand-light"
                >
                  {visible ? <EyeOff size={13} /> : <Eye size={13} />}
                  {visible ? 'Ocultar' : 'Mostrar'}
                </button>
              )}
              {(c.copiable || c.iban) && (
                <button
                  type="button"
                  onClick={() => copiar(v, c.etiqueta)}
                  title="Copiar"
                  aria-label={`Copiar ${etiquetaLarga(c)}`}
                  className="text-gray-400 hover:text-brand rounded p-0.5"
                >
                  <Copy size={13} />
                </button>
              )}
            </>
          )}
        </span>
      </div>
    );
  };

  const renderBloque = (b: IdBloque) => {
    const B = BLOQUES[b];
    const campos = CAMPOS.filter((c) => c.bloque === b);
    const nFaltan = campos.filter((c) => !c.opcional && !valor(c)).length;
    const enEdicion = editando === b;
    const Icono = B.icon;
    const esPais = b === 'fr' || b === 'es';
    return (
      <section
        data-blq={b}
        className={`bg-surface border rounded-sm p-4 sm:px-5 min-w-0 transition-[border-color,box-shadow] ${
          enEdicion ? 'border-brand ring-[3px] ring-brand/10' : 'border-gray-200'
        }`}
      >
        <header className="flex items-center gap-2.5 min-h-[30px]">
          {esPais ? (
            <TagPais pais={b} />
          ) : (
            Icono && (
              <span className="w-7 h-7 rounded-sm bg-brand-light text-brand grid place-items-center shrink-0">
                <Icono size={15} />
              </span>
            )
          )}
          <h3 className="text-[15px] font-semibold text-gray-900 min-w-0">
            {B.titulo} {B.sub && <span className="font-medium text-gray-500">· {B.sub}</span>}
          </h3>
          <span className="ml-auto flex items-center gap-2">
            {guardadoReciente === b ? (
              <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium bg-brand-light text-brand anim-aparece">
                <Check size={12} /> Guardado
              </span>
            ) : (
              nFaltan > 0 &&
              !enEdicion && (
                <span className="rounded-full px-2 py-0.5 text-xs font-medium bg-amber-50 text-amber-800 whitespace-nowrap">Falta {nFaltan}</span>
              )
            )}
            {!enEdicion && (
              <Button size="sm" variant="secondary" onClick={() => empezarEdicion(b)} aria-label={`Editar ${B.titulo}`} disabled={editando !== null}>
                <span className="flex items-center gap-1.5">
                  <Pencil size={12} /> Editar
                </span>
              </Button>
            )}
          </span>
        </header>
        <p className="flex items-center gap-1.5 text-xs text-gray-500 mt-1.5 mb-4">
          <FileText size={13} className="text-gray-400 shrink-0" /> Sale en: {B.saleEn}
        </p>
        {esPais ? (
          <div className={`grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3.5 ${enEdicion ? 'anim-editando' : ''}`}>{campos.map(renderDato)}</div>
        ) : (
          (['fr', 'es'] as Pais[]).map((p, i) => (
            <div key={p} className={i > 0 ? 'border-t border-gray-100 mt-3.5 pt-3.5' : ''}>
              <p className="flex items-center gap-2 text-sm font-semibold text-gray-900 mb-2.5">
                <TagPais pais={p} /> {PAIS[p].nombre} <span className="font-medium text-gray-500">· {PAIS[p].forma}</span>
              </p>
              <div className={`grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3.5 ${enEdicion ? 'anim-editando' : ''}`}>
                {campos.filter((c) => c.pais === p).map(renderDato)}
              </div>
            </div>
          ))
        )}
        {enEdicion && (
          <footer className="flex justify-end gap-2 mt-4 pt-3.5 border-t border-gray-100">
            <Button variant="secondary" onClick={() => setEditando(null)} disabled={guardar.isPending}>
              Cancelar
            </Button>
            <Button onClick={() => guardar.mutate(b)} disabled={guardar.isPending}>
              {guardar.isPending ? 'Guardando...' : 'Guardar'}
            </Button>
          </footer>
        )}
      </section>
    );
  };

  return (
    <section ref={raiz} className="grid gap-4">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] lg:grid-cols-[auto_minmax(0,1fr)_auto] gap-4 sm:gap-5 items-center bg-surface border border-gray-200 rounded-sm p-4 sm:p-5">
        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-sm bg-brand-light grid place-items-center overflow-hidden shrink-0">
          {logoUrl ? (
            <img src={logoUrl} alt="Logo" className="max-w-full max-h-full object-contain" />
          ) : (
            <Building2 size={26} className="text-brand" />
          )}
        </div>
        <div className="min-w-0">
          <h3 className="text-lg sm:text-xl font-semibold text-gray-900 tracking-tight">Reformas Ordoñez</h3>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-gray-900">
            <span className="inline-flex items-center gap-2 min-w-0">
              <TagPais pais="fr" /> {fr.razon_social || '—'}
            </span>
            <span className="hidden sm:inline-block w-px h-3.5 bg-gray-200 mx-1.5" />
            <span className="inline-flex items-center gap-2 min-w-0">
              <TagPais pais="es" /> {es.razon_social || '—'} <span className="text-gray-500">· autónomo</span>
            </span>
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500">
            Cada documento toma los datos del país de la obra.
            <NavLink to="/configuracion/portada" className="inline-flex items-center gap-0.5 text-brand font-medium hover:underline">
              Logo de los documentos <ChevronRight size={13} />
            </NavLink>
          </p>
        </div>
        <div className="col-span-2 lg:col-span-1 border-t lg:border-t-0 lg:border-l border-gray-200 pt-3.5 lg:pt-0 lg:pl-5 lg:min-w-[230px] lg:max-w-[300px]">
          {faltan.length > 0 ? (
            <>
              <span className="flex items-baseline gap-1.5 text-[26px] leading-tight font-semibold text-gray-900">
                {obligatorios.length - faltan.length} <small className="text-sm font-medium text-gray-500">de {obligatorios.length} datos</small>
              </span>
              <p className="mt-1.5 text-sm text-amber-800 leading-snug">
                {faltan.length > 1 ? 'Faltan: ' : 'Falta: '}
                {faltan.map((c, i) => (
                  <span key={claveDe(c)}>
                    {i > 0 && ', '}
                    <button
                      type="button"
                      onClick={() => empezarEdicion(c.bloque, c)}
                      disabled={editando !== null}
                      className="underline underline-offset-2 hover:text-amber-900"
                    >
                      {etiquetaLarga(c)}
                    </button>
                  </span>
                ))}
              </p>
            </>
          ) : (
            <>
              <span className="flex items-center gap-1.5 text-xl font-semibold text-brand">
                <Check size={20} /> Completos
              </span>
              <p className="mt-1.5 text-sm text-gray-500">Los {obligatorios.length} datos obligatorios están rellenos.</p>
            </>
          )}
        </div>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        {renderBloque('fr')}
        {renderBloque('es')}
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        {renderBloque('banco')}
        {renderBloque('contacto')}
      </div>
    </section>
  );
}

