import { BANNER_ICONS, Banner, type BannerVariant } from '@/components/ui';

interface AuthBannerProps {
  variant?: BannerVariant;
  title: string;
  message?: string;
}

/** Banner de las pantallas de acceso con el ícono estándar de cada variante. */
export function AuthBanner({ variant = 'error', title, message }: AuthBannerProps) {
  return <Banner variant={variant} icon={BANNER_ICONS[variant]} title={title} message={message} />;
}
