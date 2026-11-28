export type AdminSection = {
  id: string;
  title: string;
  req?: string;
  icon: string;
  description: string;
  count?: 'drivers' | 'vehicles' | 'activeShifts';
  countSuffix?: string;
  planned: string[];
};

export const ADMIN_SECTIONS: AdminSection[] = [
  {
    id: 'drivers',
    title: 'Conductores',
    req: 'ADM-02',
    icon: '👥',
    description: 'Cuentas y estado de los conductores.',
    count: 'drivers',
    countSuffix: 'registrados',
    planned: [
      'Listado de conductores con su estado',
      'Crear conductor y reenviar el enlace de activación',
      'Habilitar o deshabilitar cuentas',
      'Restablecer la verificación en dos pasos',
    ],
  },
  {
    id: 'vehicles',
    title: 'Vehículos',
    req: 'ADM-02',
    icon: '🚌',
    description: 'Flota, patentes y estado operativo.',
    count: 'vehicles',
    countSuffix: 'registrados',
    planned: [
      'Listado de vehículos con su estado',
      'Crear y editar vehículos',
      'Cambiar el estado (mantenimiento u operativo)',
      'Regenerar el código de vínculo',
      'Historial de cambios de estado',
    ],
  },
  {
    id: 'shifts',
    title: 'Turnos y viajes',
    req: 'ADM-03',
    icon: '🗓️',
    description: 'Asignaciones y cumplimiento.',
    count: 'activeShifts',
    countSuffix: 'en curso',
    planned: [
      'Listado de turnos',
      'Crear y modificar turnos',
      'Agregar y editar viajes',
      'Reasignar el vehículo de un turno',
      'Cancelar turnos y viajes',
    ],
  },
  {
    id: 'network',
    title: 'Líneas y paraderos',
    req: 'ADM-01',
    icon: '🛣️',
    description: 'Recorridos, horarios y paraderos.',
    planned: [
      'Líneas: crear, editar, suspender, desactivar y reactivar',
      'Paraderos: crear, editar y eliminar',
      'Recorridos: paraderos ordenados, horarios y recálculo del trazado',
    ],
  },
  {
    id: 'incidents',
    title: 'Incidentes',
    req: 'ADM-02',
    icon: '⚠️',
    description: 'Reportes de conductores y su revisión.',
    planned: [
      'Listado de incidencias',
      'Marcar como revisada o resuelta',
      'Avisar a conductores y pasajeros',
      'Paraderos sin registro pendientes de revisión',
    ],
  },
  {
    id: 'settings',
    title: 'Métricas y ajustes',
    req: 'ADM-03',
    icon: '📊',
    description: 'Indicadores y parámetros de operación.',
    planned: [
      'Métricas de la operación',
      'Tolerancia de atrasos y umbrales de ubicación',
    ],
  },
];