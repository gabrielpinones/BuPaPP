import {
  Bell,
  Bus,
  CalendarDays,
  Route,
  Settings,
  TriangleAlert,
  Users,
  type LucideIcon,
} from 'lucide-react-native';

export type AdminSection = {
  id: string;
  title: string;
  icon: LucideIcon;
  description: string;
  count?: 'drivers' | 'vehicles' | 'activeShifts' | 'openIncidents' | 'unreadNotices';
  countSuffix?: string;
};

export const ADMIN_SECTIONS: AdminSection[] = [
  {
    id: 'notices',
    title: 'Avisos',
    icon: Bell,
    description: 'Alertas de la operación.',
    count: 'unreadNotices',
    countSuffix: 'sin leer',
  },
  {
    id: 'drivers',
    title: 'Conductores',
    icon: Users,
    description: 'Cuentas y estado de los conductores.',
    count: 'drivers',
    countSuffix: 'registrados',
  },
  {
    id: 'vehicles',
    title: 'Vehículos',
    icon: Bus,
    description: 'Flota, patentes y estado operativo.',
    count: 'vehicles',
    countSuffix: 'registrados',
  },
  {
    id: 'shifts',
    title: 'Turnos y viajes',
    icon: CalendarDays,
    description: 'Asignaciones y cumplimiento.',
    count: 'activeShifts',
    countSuffix: 'en curso',
  },
  {
    id: 'network',
    title: 'Líneas y paraderos',
    icon: Route,
    description: 'Recorridos, horarios y paraderos.',
  },
  {
    id: 'incidents',
    title: 'Incidentes',
    icon: TriangleAlert,
    description: 'Reportes de conductores y su revisión.',
    count: 'openIncidents',
    countSuffix: 'abiertas',
  },
  {
    id: 'settings',
    title: 'Métricas y ajustes',
    icon: Settings,
    description: 'Indicadores y parámetros de operación.',
  },
];