import logo from '../assets/logo-octopus.png';

interface LogoProps {
  compact?: boolean;
}

export function Logo({ compact = false }: LogoProps) {
  if (compact) {
    return (
      <img
        src={logo}
        alt="Octopus"
        className="h-10 w-auto max-w-[52px] object-contain"
      />
    );
  }

  return (
    <img
      src={logo}
      alt="Octopus · Inteligencia omnicanal"
      className="h-[72px] w-[150px] object-contain"
    />
  );
}
