import {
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
  req?: string;
  icon: LucideIcon;
  description: string;
  count?: 'drivers' | 'vehicles' | 'activeShifts';
  countSuffix?: string;
};

export const ADMIN_SECTIONS: AdminSection[] = [
  {
    id: 'drivers',
    title: 'Conductores',
    req: 'ADM-02',
    icon: Users,
    description: 'Cuentas y estado de los conductores.',
    count: 'drivers',
    countSuffix: 'registrados',
  },
  {
    id: 'vehicles',
    title: 'Vehículos',
    req: 'ADM-02',
    icon: Bus,
    description: 'Flota, patentes y estado operativo.',
    count: 'vehicles',
    countSuffix: 'registrados',
  },
  {
    id: 'shifts',
    title: 'Turnos y viajes',
    req: 'ADM-03',
    icon: CalendarDays,
    description: 'Asignaciones y cumplimiento.',
    count: 'activeShifts',
    countSuffix: 'en curso',
  },
  {
    id: 'network',
    title: 'Líneas y paraderos',
    req: 'ADM-01',
    icon: Route,
    description: 'Recorridos, horarios y paraderos.',
  },
  {
    id: 'incidents',
    title: 'Incidentes',
    req: 'ADM-02',
    icon: TriangleAlert,
    description: 'Reportes de conductores y su revisión.',
  },
  {
    id: 'settings',
    title: 'Métricas y ajustes',
    req: 'ADM-03',
    icon: Settings,
    description: 'Indicadores y parámetros de operación.',
  },
];